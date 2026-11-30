<?php

declare(strict_types=1);
if (PHP_SAPI !== 'cli' && (!defined('CIEL_APP_ROOT') || realpath(CIEL_APP_ROOT) !== __DIR__)) {
    http_response_code(403);
    exit;
}

function local_setup_enabled(): bool
{
    $c = config();
    return $c['app_env'] === 'development' && ($c['local_install_enabled'] ?? false) === true && ($c['setup_enabled'] ?? false) === true;
}

function local_setup_guard(): void
{
    if (!local_setup_enabled() || !in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)) {
        throw new CupError('ORIGIN_REJECTED');
    }

    enforce_origin();
}

function local_php_ready(): bool
{
    return cup_runtime_issues() === [];
}

function local_mysql(): PDO
{
    $c = config()['database'];
    return new PDO('mysql:host=' . $c['host'] . ';port=' . $c['port'] . ';charset=utf8mb4', $c['user'], $c['password'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false]);
}

function local_db_status(PDO $pdo): string
{
    $name = config()['database']['name'];
    $q = $pdo->prepare('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=?');
    $q->execute([$name]);
    if (!$q->fetchColumn()) {
        return 'missing';
    }

    $q = $pdo->prepare('SELECT TABLE_NAME,TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA=?');
    $q->execute([$name]);
    $rows = $q->fetchAll();
    $core = ['rc_state', 'rc_admins', 'rc_registrations', 'rc_player_claims', 'rc_messages', 'rc_limits', 'rc_audit', 'rc_members'];
    $expected = array_merge($core, ['rc_push_settings', 'rc_push_subscriptions', 'rc_push_events', 'rc_push_queue']);
    foreach ($rows as $row) {
        if (!in_array($row['TABLE_NAME'], $expected, true) || $row['TABLE_TYPE'] !== 'BASE TABLE') {
            return 'foreign';
        }
    }

    $tables = array_column($rows, 'TABLE_NAME');
    foreach (['rc_state', 'rc_admins', 'rc_registrations', 'rc_player_claims', 'rc_messages', 'rc_members'] as $table) {
        if (!in_array($table, $tables, true)) {
            continue;
        }

        if ((int)$pdo->query('SELECT COUNT(*) FROM `' . $name . '`.`' . $table . '`')->fetchColumn() > 0) {
            if ($table === 'rc_admins' && in_array('rc_state', $tables, true) && (int)$pdo->query('SELECT COUNT(*) FROM `' . $name . '`.`rc_state`')->fetchColumn() > 0) {
                return 'installed';
            }

            // rc_state can be present together with an installed administrator.
            if ($table === 'rc_state' && in_array('rc_admins', $tables, true) && (int)$pdo->query('SELECT COUNT(*) FROM `' . $name . '`.`rc_admins`')->fetchColumn() > 0) {
                return 'installed';
            }

            return 'occupied';
        }
    }

    if (in_array('rc_admins', $tables, true)) {
        $q = $pdo->prepare('SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND COLUMN_NAME=?');
        $q->execute([$name, 'rc_admins', 'auth_version']);
        if (!$q->fetchColumn()) {
            return 'upgrade';
        }
    }

    return count(array_intersect($tables, $core)) === count($core) ? 'ready' : 'empty';
}

function local_initial_cup(string $mode): array
{
    $cup = json_decode(file_get_contents(dirname(__DIR__) . '/database/seed.json'), true, 64, JSON_THROW_ON_ERROR);
    unset($cup['presentation'],$cup['generatedAt']);
    if ($mode === 'empty') {
        $cup['teams'] = [];
        $cup['settings']['demo'] = false;
        $cup['settings']['registrationEnabled'] = false;
        $cup['settings']['registrationOpen'] = now_iso();
        $cup['settings']['registrationClose'] = gmdate('Y-m-d\TH:i:s.000\Z', time() + 90 * 86400);
        $cup['awards'] = ['goalkeeper' => '', 'mvp' => '', 'team' => ''];
        foreach ($cup['matches'] as $i => &$m) {
            $m['home'] = $m['away'] = $m['winnerId'] = null;
            $m['homeScore'] = $m['awayScore'] = $m['homePenalties'] = $m['awayPenalties'] = null;
            $m['status'] = 'scheduled';
            $m['validated'] = false;
            $m['livePublished'] = false;
            $m['liveUpdatedAt'] = null;
            $m['events'] = [];
            $m['date'] = gmdate('Y-m-d\TH:i:s.000\Z', time() + (7 + $i) * 86400);
        }
        unset($m);
    }

    return $cup;
}

function local_prepare_schema(PDO $pdo): void
{
    $name = config()['database']['name'];
    $pdo->exec('CREATE DATABASE IF NOT EXISTS `' . $name . '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    $pdo->exec('USE `' . $name . '`');
    $sql = file_get_contents(dirname(__DIR__) . '/database/schema.sql');
    if ($sql === false) {
        throw new CupError('Le schéma SQL fourni est introuvable. Extrayez de nouveau le ZIP complet.');
    }

    $sql = preg_replace('/^--[^\r\n]*/m', '', $sql);
    foreach (explode(';', $sql) as $statement) {
        if (trim($statement) !== '') {
            $pdo->exec(trim($statement));
        }
    }
}

function local_startup(): void
{
    local_setup_guard();
    if (!local_php_ready()) {
        redirect_to('/installation');
    }

    try {
        $pdo = local_mysql();
        $status = local_db_status($pdo);
    } catch (PDOException) {
        redirect_to('/installation');
    }

    if ($status !== 'installed') {
        redirect_to('/installation');
    }
}

function local_installation_page(): void
{
    local_setup_guard();
    if (!local_php_ready()) {
        cup_runtime_page();
    }

    start_session();
    $error = '';
    try {
        $pdo = local_mysql();
        $status = local_db_status($pdo);
    } catch (PDOException $e) {
        log_exception($e);
        error_page('Démarrez MySQL dans XAMPP', 'Cliquez Start pour MySQL dans XAMPP Control Panel, puis actualisez cette page. Si votre port ou mot de passe MySQL est différent, modifiez le fichier privé C:/xampp/htdocs/ramadan_cup/config.php.');
    }

    if ($status === 'installed') {
        error_page('Installation terminée', 'Votre tournoi et votre compte existent déjà. Ouvrez /ramadan_cup/admin/connexion pour vous connecter. Vos données sont conservées.', 403);
    }

    if (in_array($status, ['foreign', 'occupied', 'upgrade'], true)) {
        error_page('Base existante à conserver', 'La base configurée contient déjà des données ou un ancien schéma. L’installation automatique est arrêtée pour les conserver. Consultez docs/MISE-A-JOUR-1.2.md ou utilisez une base vide réservée au projet.', 409);
    }

    $installed = false;
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        try {
            form_body(['csrf', 'name', 'email', 'password', 'confirmation', 'mode']);
            check_csrf($_POST['csrf'] ?? '');
            $name = text_value($_POST['name'] ?? null, 2, 100);
            $email = mb_strtolower(text_value($_POST['email'] ?? null, 3, 180));
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                invalid();
            }

            $password = checked_password($_POST['password'] ?? null);
            if (!hash_equals($password, (string)($_POST['confirmation'] ?? ''))) {
                throw new CupError('Les mots de passe ne correspondent pas.');
            }

            $mode = choice($_POST['mode'] ?? null, ['empty', 'demo']);
            $lock = 'ciel-local:' . substr(hash('sha256', config()['database']['name']), 0, 40);
            $q = $pdo->prepare('SELECT GET_LOCK(?,5)');
            $q->execute([$lock]);
            if ((int)$q->fetchColumn() !== 1) {
                throw new CupError('Une installation est déjà en cours. Actualisez la page dans quelques secondes.');
            }

            try {
                if (!in_array(local_db_status($pdo), ['missing', 'empty', 'ready'], true)) {
                    throw new CupError('La base a été modifiée. Actualisez la page ; aucune donnée existante ne sera remplacée.');
                }

                local_prepare_schema($pdo);
                rate_limit('setup', 10);
                $cup = local_initial_cup($mode);
                db()->beginTransaction();
                try {
                    query('INSERT INTO rc_admins (id,email,name,password_hash,created_at) VALUES (1,?,?,?,?)', [$email, $name, password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]), now_iso()]);
                    query('INSERT INTO rc_state (id,revision,data) VALUES (?,?,?)', ['main', 1, json_encode($cup, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)]);
                    audit('auth.installed', 1);
                    db()->commit();
                    $installed = true;
                } catch (Throwable $e) {
                    if (db()->inTransaction()) {
                        db()->rollBack();
                    }
                    throw $e;
                }
            } finally {
                $q = $pdo->prepare('SELECT RELEASE_LOCK(?)');
                $q->execute([$lock]);
            }
        } catch (CupError $e) {
            $error = $e->getMessage() === 'INVALID_FIELDS' ? 'Vérifiez le nom, l’adresse e-mail et les champs du formulaire.' : $e->getMessage();
        } catch (Throwable $e) {
            log_exception($e);
            $error = 'Installation impossible. Vérifiez MySQL et les paramètres du fichier privé config.php. Les données déjà présentes ne sont pas remplacées.';
        }
    }

    if ($installed) {
        sign_in(['id' => 1, 'auth_version' => 1]);
        redirect_to('/administration');
    }

    page_start('Installer sur localhost');
    echo '<p>PHP Apache : <strong>' . h(PHP_VERSION) . '</strong> · Édition compatible PHP 8.0 et supérieur.</p>';
    echo '<p>Tout le projet est fourni. Créez votre compte administrateur ; la base <strong>' . h(config()['database']['name']) . '</strong> et ses tables seront préparées automatiquement après validation. Aucun import SQL manuel n’est nécessaire avec les réglages XAMPP habituels.</p>';
    if ($error) {
        echo '<p class="access-error" role="alert">' . h($error) . '</p>';
    }

    echo '<form method="post" action="' . h(site_url('/installation')) . '">' . token_input() . field('name', 'Nom de l’administrateur', 'text', 'autocomplete="name" maxlength="100"') . field('email', 'Adresse e-mail', 'email', 'autocomplete="username" maxlength="180"') . field('password', 'Mot de passe (12 caractères minimum)', 'password', 'autocomplete="new-password" minlength="12"') . field('confirmation', 'Confirmer le mot de passe', 'password', 'autocomplete="new-password" minlength="12"') . '<h3>Données initiales</h3><label class="setup-choice"><input type="radio" name="mode" value="empty" checked>Tournoi vide : ajoutez vos équipes et remplissez le tableau.</label><label class="setup-choice"><input type="radio" name="mode" value="demo">Démonstration : tester avec des équipes et résultats fictifs.</label><button class="btn btn-red">Créer la base et ouvrir l’administration →</button></form><p>L’installation se verrouille automatiquement après la création du compte. La configuration se trouve dans C:/xampp/htdocs/ramadan_cup/config.php.</p>';
    page_end();
}

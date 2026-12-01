<?php

declare(strict_types=1);
if (PHP_SAPI !== 'cli' && (!defined('CIEL_APP_ROOT') || realpath(CIEL_APP_ROOT) !== __DIR__)) {
    http_response_code(403);
    exit;
}

function page_start(string $title, string $lang = 'fr'): void
{
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-CIEL-Private: 1');
    echo '<!doctype html><html lang="' . h($lang) . '" dir="' . ($lang === 'ar' ? 'rtl' : 'ltr') . '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#171d32"><title>' . h($title) . ' — Ramadan Cup CIEL</title><link rel="icon" href="' . h(site_url('/favicon.svg')) . '"><script src="' . h(site_url('/assets/theme.js')) . '"></script><link rel="stylesheet" href="' . h(site_url('/assets/application-v2.0.0.css')) . '"><link rel="stylesheet" href="' . h(site_url('/assets/access.css')) . '"></head><body><button type="button" class="access-theme-toggle" data-theme-toggle aria-label="Changer le thème / Change theme / تغيير المظهر"><span class="theme-icon-sun" aria-hidden="true">☀</span><span class="theme-icon-moon" aria-hidden="true">☾</span></button><main class="access-page"><section class="access-box"><a class="access-brand" href="' . h(site_url('/')) . '" aria-label="Accueil"><img class="logo-light" src="' . h(site_url('/assets/ciel.png')) . '" alt="Institut CIEL"><img class="logo-dark" src="' . h(site_url('/assets/ciel-white.png')) . '" alt="Institut CIEL"><img class="access-accredite" src="' . h(site_url('/assets/accredite.png')) . '" alt="Établissement accrédité"></a><span class="eyebrow">RAMADAN CUP · INSTITUT CIEL</span><h1>' . h($title) . '</h1>';
}

function page_end(string $lang = 'fr'): void
{
    echo '<div class="access-footer"><a href="' . h(site_url('/')) . '">' . h(['fr' => 'Retour au site', 'en' => 'Back to website', 'ar' => 'العودة إلى الموقع'][$lang] ?? 'Retour au site') . '</a><a href="https://institut-ciel.ma/" target="_blank" rel="noopener noreferrer">Institut CIEL ↗</a></div></section></main></body></html>';
    exit;
}

function error_page(string $title, string $message, int $status = 503): void
{
    http_response_code($status);
    page_start($title);
    echo '<p>' . h($message) . '</p>';
    page_end();
}

function token_input(): string
{
    return '<input type="hidden" name="csrf" value="' . h(csrf()) . '">';
}

function field(string $name, string $label, string $type = 'text', string $attrs = ''): string
{
    return '<label class="field"><span>' . h($label) . '</span><input name="' . h($name) . '" type="' . h($type) . '" required ' . $attrs . '></label>';
}

function installation_page(): void
{
    try {
        if (cup_runtime_issues() !== []) {
            cup_runtime_page();
        }

        $c = config();
        if ((int)query('SELECT COUNT(*) FROM rc_admins')->fetchColumn() > 0) {
            error_page('Installation terminée', 'Le compte administrateur existe déjà. Connectez-vous depuis la page de connexion.', 403);
        }

        if (($c['setup_enabled'] ?? false) !== true) {
            error_page('Installation fermée', 'L’installateur est désactivé. Consultez le guide pour l’activer temporairement.', 403);
        }

        start_session();
        $error = '';
        if ($_SERVER['REQUEST_METHOD'] === 'POST') {
            try {
                form_body(['csrf', 'setup_key', 'name', 'email', 'password', 'confirmation', 'mode']);
                check_csrf($_POST['csrf'] ?? '');
                rate_limit('setup', 10);
                $key = (string)($c['setup_key'] ?? '');
                if (strlen($key) < 32 || str_starts_with($key, 'REMPLACER_') || !hash_equals($key, (string)($_POST['setup_key'] ?? ''))) {
                    throw new CupError('Clé d’installation incorrecte. Vérifiez votre fichier de configuration.');
                }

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
                $cup = json_decode(file_get_contents(dirname(__DIR__) . '/database/seed.json'), true, 64, JSON_THROW_ON_ERROR);
                unset($cup['presentation'],$cup['generatedAt']);
                if ($mode === 'empty') {
                    $cup['teams'] = [];
                    $cup['settings']['demo'] = false;
                    $cup['settings']['registrationEnabled'] = false;
                    $cup['settings']['registrationOpen'] = now_iso();
                    $cup['settings']['registrationClose'] = gmdate('Y-m-d\TH:i:s.000\Z', time() + 90 * 86400);
                    foreach ($cup['matches'] as $i => &$m) {
                        $m['home'] = $m['away'] = $m['winnerId'] = null;
                        $m['homeScore'] = $m['awayScore'] = $m['homePenalties'] = $m['awayPenalties'] = null;
                        $m['status'] = 'scheduled';
                        $m['validated'] = false;
                        $m['events'] = [];
                        $m['date'] = gmdate('Y-m-d\TH:i:s.000\Z', time() + (7 + $i) * 86400);
                    }
                    unset($m);
                }

                db()->beginTransaction();
                try {
                    query('INSERT INTO rc_admins (id,email,name,password_hash,created_at) VALUES (1,?,?,?,?)', [$email, $name, password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]), now_iso()]);
                    query('INSERT INTO rc_state (id,revision,data) VALUES (?,?,?)', ['main', 1, json_encode($cup, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)]);
                    audit('auth.installed', 1);
                    db()->commit();
                } catch (Throwable $e) {
                    if (db()->inTransaction()) {
                        db()->rollBack();
                    }
                    throw $e;
                }

                sign_in(['id' => 1, 'auth_version' => 1]);
                redirect_to('/administration');
            } catch (CupError $e) {
                $error = $e->getMessage();
            } catch (Throwable $e) {
                log_exception($e);
                $error = 'Installation impossible. Vérifiez que le schéma SQL a été importé et que cette base est réservée au projet.';
            }
        }

        page_start('Installer le tournoi');
        echo '<p>Créez votre compte administrateur. Cette installation ne peut être effectuée qu’une seule fois.</p>';
        if ($error) {
            echo '<p class="access-error" role="alert">' . h($error) . '</p>';
        }

        echo '<form method="post" action="' . h(site_url('/installation')) . '">' . token_input() . field('setup_key', 'Clé d’installation', 'password', 'autocomplete="off" minlength="32"') . field('name', 'Nom de l’administrateur', 'text', 'autocomplete="name" maxlength="100"') . field('email', 'Adresse e-mail', 'email', 'autocomplete="username" maxlength="180"') . field('password', 'Mot de passe (12 caractères minimum)', 'password', 'autocomplete="new-password" minlength="12"') . field('confirmation', 'Confirmer le mot de passe', 'password', 'autocomplete="new-password" minlength="12"') . '<h3>Données initiales</h3><label class="setup-choice"><input type="radio" name="mode" value="empty" checked>Tournoi vide : tableau de 8 équipes prêt à compléter, inscriptions fermées.</label><label class="setup-choice"><input type="radio" name="mode" value="demo">Démonstration : équipes et résultats fictifs pour tester.</label><button class="btn btn-red">Installer et ouvrir l’administration →</button></form>';
        page_end();
    } catch (CupError $e) {
        if (in_array($e->getMessage(), ['NOT_CONFIGURED', 'HTTPS_REQUIRED'], true)) {
            error_page('Configuration requise', 'Vérifiez ramadan_cup_app/config.php et les paramètres MySQL. Consultez LIRE-MOI-HOSTINGER.txt.');
        }
        throw $e;
    } catch (PDOException $e) {
        log_exception($e);
        error_page('Base de données à préparer', 'Vérifiez les paramètres MySQL dans config.php et importez SQL/INSTALLATION-NEUVE.sql dans la base sélectionnée avec phpMyAdmin.');
    }
}

function admin_login_page(): void
{
    start_session();
    if (admin_identity()) {
        redirect_to('/administration');
    }
    $error = '';
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        try {
            form_body(['csrf', 'email', 'password']);
            check_csrf($_POST['csrf'] ?? '');
            rate_limit('login', 20, 900);
            $email = mb_strtolower(text_value($_POST['email'] ?? null, 3, 180));
            rate_limit('login.' . hash('sha256', $email), 5, 900);
            $password = (string)($_POST['password'] ?? '');
            if (strlen($password) > 72) {
                throw new CupError('Adresse e-mail ou mot de passe incorrect.');
            }

            $a = query('SELECT * FROM rc_admins WHERE email=?', [$email])->fetch();
            $dummy = '$2y$12$0csYdkKJZlwFvaYNUk0JouzleMdsOuoQc3vdq/SIrizVkM00Issv6';
            if (!password_verify($password, $a['password_hash'] ?? $dummy) || !$a) {
                audit('auth.failed', null, hash('sha256', $email));
                throw new CupError('Adresse e-mail ou mot de passe incorrect.');
            }

            if (password_needs_rehash($a['password_hash'], PASSWORD_BCRYPT, ['cost' => 12])) {
                query('UPDATE rc_admins SET password_hash=? WHERE id=?', [password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]), $a['id']]);
            }

            // En local, l’authentification admin autorise l’ajout non destructif des comptes.
            if (local_setup_enabled() && !members_storage_ready()) {
                try {
                    prepare_members_storage();
                } catch (Throwable $e) {
                    // Une permission CREATE manquante ne doit pas bloquer l’admin.
                    log_exception($e);
                }
            }
            audit('auth.login', (int)$a['id']);
            sign_in($a);
            redirect_to('/administration');
        } catch (CupError $e) {
            $error = $e->getMessage() === 'RATE_LIMIT' ? 'Trop de tentatives. Réessayez dans 15 minutes.' : ($e->getMessage() === 'INVALID_FIELDS' ? 'Vérifiez votre adresse e-mail.' : $e->getMessage());
        }
    }

    page_start('Connexion administrateur');
    echo '<p>Gérez les équipes, les rencontres, les résultats et l’historique du tournoi.</p>';
    if ($error) {
        echo '<p class="access-error" role="alert">' . h($error) . '</p>';
    }

    echo '<form method="post" action="' . h(site_url('/admin/connexion')) . '">' . token_input() . field('email', 'Adresse e-mail', 'email', 'autocomplete="username" maxlength="180"') . field('password', 'Mot de passe', 'password', 'autocomplete="current-password"') . '<button class="btn btn-navy">Se connecter →</button></form>';
    page_end();
}

function logout_page(): void
{
    start_session();
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        form_body(['csrf']);
        check_csrf($_POST['csrf'] ?? '');
        $a = admin_identity();
        if ($a) {
            audit('auth.logout', (int)$a['id']);
        }
        end_session();
        redirect_to('/');
    }

    page_start('Se déconnecter');
    echo '<p>Confirmez la déconnexion de cet appareil.</p><form method="post" action="' . h(site_url('/deconnexion')) . '">' . token_input() . '<button class="btn btn-navy">Confirmer la déconnexion</button></form>';
    page_end();
}

function account_page(): void
{
    $a = admin_identity();
    if (!$a) {
        redirect_to('/admin/connexion');
    }
    $error = '';
    $success = '';
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        try {
            form_body(['csrf', 'current_password', 'password', 'confirmation']);
            check_csrf($_POST['csrf'] ?? '');
            rate_limit('password', 8, 900);
            $new = checked_password($_POST['password'] ?? null);
            if (!hash_equals($new, $_POST['confirmation'] ?? '')) {
                throw new CupError('Les mots de passe ne correspondent pas.');
            }

            db()->beginTransaction();
            try {
                $row = query('SELECT * FROM rc_admins WHERE id=? FOR UPDATE', [$a['id']])->fetch();
                if (!$row || !password_verify($_POST['current_password'] ?? '', $row['password_hash'])) {
                    throw new CupError('Mot de passe actuel incorrect.');
                }

                if (password_verify($new, $row['password_hash'])) {
                    throw new CupError('Choisissez un mot de passe différent du précédent.');
                }

                query('UPDATE rc_admins SET password_hash=?,auth_version=auth_version+1 WHERE id=?', [password_hash($new, PASSWORD_BCRYPT, ['cost' => 12]), $a['id']]);
                audit('auth.password_changed', (int)$a['id']);
                db()->commit();
            } catch (Throwable $e) {
                if (db()->inTransaction()) {
                    db()->rollBack();
                }
                throw $e;
            }

            $a['auth_version'] = (int)$row['auth_version'] + 1;
            sign_in($a);
            $success = 'Mot de passe modifié. Les autres sessions ont été invalidées.';
        } catch (CupError $e) {
            $error = $e->getMessage();
        }
    }

    page_start('Sécurité du compte');
    echo '<p>Connecté : ' . h($a['email']) . '</p>';
    if ($error) {
        echo '<p class="access-error" role="alert">' . h($error) . '</p>';
    }
    if ($success) {
        echo '<p role="status">' . h($success) . '</p>';
    }

    echo '<section class="admin-access-link"><h2>Votre lien administrateur</h2><p>Gardez cette adresse dans vos favoris pour accéder à votre espace.</p><input aria-label="Lien administrateur" type="url" readonly value="' . h(config()['app_url'] . '/admin/connexion') . '"><p><a href="' . h(site_url('/admin/connexion')) . '">Ouvrir la connexion administrateur</a></p></section>';

    echo '<form method="post" action="' . h(site_url('/compte')) . '">' . token_input() . field('current_password', 'Mot de passe actuel', 'password', 'autocomplete="current-password"') . field('password', 'Nouveau mot de passe', 'password', 'autocomplete="new-password" minlength="12"') . field('confirmation', 'Confirmer le nouveau mot de passe', 'password', 'autocomplete="new-password" minlength="12"') . '<button class="btn btn-navy">Modifier le mot de passe</button></form><h2>Activité récente</h2><table class="audit-table"><thead><tr><th>Date (UTC)</th><th>Action</th><th>Référence</th></tr></thead><tbody>';
    foreach (query('SELECT action,created_at,request_id FROM rc_audit ORDER BY id DESC LIMIT 20')->fetchAll() as $entry) {
        echo '<tr><td>' . h($entry['created_at']) . '</td><td>' . h($entry['action']) . '</td><td>' . h($entry['request_id']) . '</td></tr>';
    }

    echo '</tbody></table><p><a href="' . h(site_url('/administration')) . '">Retour à l’administration</a></p>';
    page_end();
}

function app_page(array $c, int $status = 200): void
{
    $a = admin_identity();
    $token = $a ? csrf() : '';
    if ($a) {
        header('X-CIEL-Private: 1');
    }
    header('Cache-Control: no-store');
    http_response_code($status);
    header('Content-Type: text/html; charset=utf-8');
    $boot = json_encode(public_cup($c), JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    echo '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#171d32"><meta name="description" content="Ramadan Cup de l’Institut CIEL : tournoi, équipes, matchs, règlement intérieur, résultats et buteurs. Français, arabe et anglais."><meta name="csrf-token" content="' . h($token) . '"><meta name="app-base" content="' . h(config()['base_path']) . '"><meta name="apple-mobile-web-app-capable" content="yes"><title>Ramadan Cup — Institut CIEL</title><link rel="manifest" href="' . h(site_url('/manifest.webmanifest')) . '"><link rel="icon" href="' . h(site_url('/favicon.svg')) . '"><link rel="apple-touch-icon" href="' . h(site_url('/assets/icon-192.png')) . '"><script src="' . h(site_url('/assets/theme.js')) . '"></script><link rel="stylesheet" href="' . h(site_url('/assets/application-v2.0.0.css')) . '"></head><body><noscript><p>Activez JavaScript pour consulter le tableau et gérer le tournoi.</p></noscript><div id="root"></div><script id="cup-bootstrap" type="application/json">' . $boot . '</script><script type="module" src="' . h(site_url('/assets/application-v2.0.0.js')) . '"></script></body></html>';
    exit;
}

<?php

declare(strict_types=1);
if (PHP_SAPI !== 'cli' && (!defined('CIEL_APP_ROOT') || realpath(CIEL_APP_ROOT) !== __DIR__)) {
    http_response_code(403);
    exit;
}

// Comptes visiteurs : table et session distinctes du compte administrateur.
function members_storage_ready(): bool
{
    $columns = query('SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?', ['rc_members'])->fetchAll(PDO::FETCH_COLUMN);
    return array_diff(['id', 'email', 'name', 'password_hash', 'auth_version', 'created_at'], $columns) === [];
}

function prepare_members_storage(): void
{
    // Appelé uniquement après vérification du mot de passe administrateur en local.
    // Le script ne contient qu’un CREATE TABLE IF NOT EXISTS : aucun effacement.
    load_cup();
    db()->exec(file_get_contents(dirname(__DIR__) . '/database/upgrade-1.3-to-1.4.sql'));
    if (!members_storage_ready()) {
        throw new CupError('MEMBERS_SCHEMA_REQUIRED');
    }
}

function member_identity(): ?array
{
    if (session_status() !== PHP_SESSION_ACTIVE && !isset($_COOKIE[session_cookie_name()])) {
        return null;
    }
    start_session();
    if (!empty($_SESSION['admin_id']) || empty($_SESSION['member_id'])) {
        return null;
    }
    if (time() - ($_SESSION['member_last_active'] ?? 0) > 1800 || time() - ($_SESSION['member_signed_in'] ?? 0) > 28800) {
        end_session();
        return null;
    }
    $member = query('SELECT id,email,name,auth_version FROM rc_members WHERE id=?', [$_SESSION['member_id']])->fetch();
    if (!$member || (int)$member['auth_version'] !== ($_SESSION['member_auth_version'] ?? 0)) {
        end_session();
        return null;
    }
    $_SESSION['member_last_active'] = time();
    return $member;
}

function sign_in_member(array $member): void
{
    start_session();
    session_regenerate_id(true);
    // Remplacer la session empêche de conserver un ancien rôle administrateur.
    $_SESSION = [
        'member_id' => (int)$member['id'],
        'member_auth_version' => (int)$member['auth_version'],
        'member_signed_in' => time(),
        'member_last_active' => time(),
        'csrf' => bin2hex(random_bytes(32)),
    ];
}

function member_language(): string
{
    $lang = $_POST['lang'] ?? $_GET['lang'] ?? 'fr';
    return is_string($lang) && in_array($lang, ['fr', 'en', 'ar'], true) ? $lang : 'fr';
}

function member_labels(string $lang): array
{
    $labels = [
        'fr' => [
            'login' => 'Connexion', 'signup' => 'Créer un compte', 'account' => 'Mon compte',
            'intro' => 'Connectez-vous à votre compte visiteur Ramadan Cup.',
            'signupIntro' => 'Créez votre compte visiteur pour retrouver le tournoi. L’inscription de votre équipe reste un formulaire séparé.',
            'name' => 'Nom complet', 'email' => 'Adresse e-mail', 'password' => 'Mot de passe',
            'newPassword' => 'Nouveau mot de passe (12 caractères minimum)', 'passwordHelp' => 'Mot de passe : 12 caractères minimum, 72 octets maximum.',
            'confirmation' => 'Confirmer le mot de passe', 'submitLogin' => 'Se connecter', 'submitSignup' => 'Créer mon compte',
            'already' => 'Déjà un compte ? Se connecter', 'noAccount' => 'Pas encore de compte ? S’inscrire',
            'team' => 'Inscrire mon équipe', 'logout' => 'Se déconnecter', 'follow' => 'Suivre le tournoi',
            'profileIntro' => 'Votre compte visiteur est connecté. Retrouvez le tournoi ou inscrivez votre équipe.',
            'security' => 'Changer mon mot de passe', 'current' => 'Mot de passe actuel', 'change' => 'Enregistrer le nouveau mot de passe',
            'changed' => 'Mot de passe modifié. Les autres sessions ont été déconnectées.',
            'INVALID_FIELDS' => 'Vérifiez les champs du formulaire et votre adresse e-mail.',
            'INVALID_PASSWORD' => 'Choisissez un mot de passe de 12 caractères minimum (72 octets maximum).',
            'PASSWORD_MISMATCH' => 'Les mots de passe ne correspondent pas.',
            'LOGIN_FAILED' => 'Adresse e-mail ou mot de passe incorrect.',
            'CURRENT_PASSWORD_FAILED' => 'Mot de passe actuel incorrect.',
            'SAME_PASSWORD' => 'Choisissez un mot de passe différent du précédent.',
            'MEMBER_EXISTS' => 'Un compte utilise déjà cette adresse e-mail. Connectez-vous avec ce compte.',
            'RATE_LIMIT' => 'Trop de tentatives. Réessayez dans 15 minutes.',
            'CSRF_REJECTED' => 'Le formulaire a expiré. Rechargez cette page et réessayez.',
            'ORIGIN_REJECTED' => 'Ouvrez ce formulaire depuis l’adresse du site.',
            'UNAVAILABLE' => 'Le service est temporairement indisponible. Réessayez plus tard.',
            'notReady' => 'Les comptes visiteurs ne sont pas encore activés. L’administrateur doit se connecter à son espace pour terminer la mise à jour.',
        ],
        'en' => [
            'login' => 'Log in', 'signup' => 'Create an account', 'account' => 'My account',
            'intro' => 'Log in to your Ramadan Cup visitor account.',
            'signupIntro' => 'Create your visitor account to follow the tournament. Team registration remains a separate form.',
            'name' => 'Full name', 'email' => 'Email address', 'password' => 'Password',
            'newPassword' => 'New password (at least 12 characters)', 'passwordHelp' => 'Password: at least 12 characters, at most 72 bytes.',
            'confirmation' => 'Confirm password', 'submitLogin' => 'Log in', 'submitSignup' => 'Create my account',
            'already' => 'Already have an account? Log in', 'noAccount' => 'No account yet? Register',
            'team' => 'Register my team', 'logout' => 'Log out', 'follow' => 'Follow the tournament',
            'profileIntro' => 'You are logged in to your visitor account. Follow the tournament or register your team.',
            'security' => 'Change my password', 'current' => 'Current password', 'change' => 'Save new password',
            'changed' => 'Password changed. Your other sessions have been signed out.',
            'INVALID_FIELDS' => 'Check the form fields and your email address.',
            'INVALID_PASSWORD' => 'Choose a password with at least 12 characters and at most 72 bytes.',
            'PASSWORD_MISMATCH' => 'The passwords do not match.', 'LOGIN_FAILED' => 'Incorrect email address or password.',
            'CURRENT_PASSWORD_FAILED' => 'Incorrect current password.', 'SAME_PASSWORD' => 'Choose a different password.',
            'MEMBER_EXISTS' => 'An account already uses this email address. Log in with that account.',
            'RATE_LIMIT' => 'Too many attempts. Try again in 15 minutes.',
            'CSRF_REJECTED' => 'This form has expired. Reload the page and try again.',
            'ORIGIN_REJECTED' => 'Open this form from the website address.',
            'UNAVAILABLE' => 'The service is temporarily unavailable. Please try again later.',
            'notReady' => 'Visitor accounts are not enabled yet. The administrator needs to log in to finish the update.',
        ],
        'ar' => [
            'login' => 'تسجيل الدخول', 'signup' => 'إنشاء حساب', 'account' => 'حسابي',
            'intro' => 'سجّل الدخول إلى حسابك في كأس رمضان.',
            'signupIntro' => 'أنشئ حساب زائر لمتابعة البطولة. تسجيل الفريق له استمارة مستقلة.',
            'name' => 'الاسم الكامل', 'email' => 'البريد الإلكتروني', 'password' => 'كلمة المرور',
            'newPassword' => 'كلمة المرور الجديدة (12 حرفاً على الأقل)', 'passwordHelp' => 'كلمة المرور: 12 حرفاً على الأقل و72 بايت كحد أقصى.',
            'confirmation' => 'تأكيد كلمة المرور', 'submitLogin' => 'دخول', 'submitSignup' => 'إنشاء حسابي',
            'already' => 'لديك حساب؟ سجّل الدخول', 'noAccount' => 'ليس لديك حساب؟ سجّل الآن',
            'team' => 'تسجيل فريقي', 'logout' => 'تسجيل الخروج', 'follow' => 'متابعة البطولة',
            'profileIntro' => 'أنت متصل بحساب الزائر. يمكنك متابعة البطولة أو تسجيل فريقك.',
            'security' => 'تغيير كلمة المرور', 'current' => 'كلمة المرور الحالية', 'change' => 'حفظ كلمة المرور الجديدة',
            'changed' => 'تم تغيير كلمة المرور وتسجيل الخروج من الجلسات الأخرى.',
            'INVALID_FIELDS' => 'تحقق من حقول الاستمارة والبريد الإلكتروني.',
            'INVALID_PASSWORD' => 'اختر كلمة مرور من 12 حرفاً على الأقل و72 بايت كحد أقصى.',
            'PASSWORD_MISMATCH' => 'كلمتا المرور غير متطابقتين.', 'LOGIN_FAILED' => 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
            'CURRENT_PASSWORD_FAILED' => 'كلمة المرور الحالية غير صحيحة.', 'SAME_PASSWORD' => 'اختر كلمة مرور مختلفة.',
            'MEMBER_EXISTS' => 'يوجد حساب بهذا البريد الإلكتروني. سجّل الدخول إلى حسابك.',
            'RATE_LIMIT' => 'محاولات كثيرة. حاول مجدداً بعد 15 دقيقة.',
            'CSRF_REJECTED' => 'انتهت صلاحية الاستمارة. حدّث الصفحة وحاول مجدداً.',
            'ORIGIN_REJECTED' => 'افتح الاستمارة من عنوان الموقع.',
            'UNAVAILABLE' => 'الخدمة غير متاحة مؤقتاً. حاول لاحقاً.',
            'notReady' => 'حسابات الزوار لم تُفعّل بعد. على المشرف تسجيل الدخول لإتمام التحديث.',
        ],
    ];
    return $labels[$lang];
}

function member_language_links(string $path, string $lang): void
{
    echo '<nav class="account-languages" aria-label="Language">';
    foreach (['fr', 'ar', 'en'] as $option) {
        echo '<a lang="' . $option . '" href="' . h(site_url($path . '?lang=' . $option)) . '"' . ($lang === $option ? ' aria-current="page"' : '') . '>' . strtoupper($option) . '</a>';
    }
    echo '</nav>';
}

function member_password(mixed $value): string
{
    try {
        return checked_password($value);
    } catch (CupError) {
        throw new CupError('INVALID_PASSWORD');
    }
}

function member_error_status(Throwable $e): int
{
    if (!$e instanceof CupError) {
        return 503;
    }
    return ['CSRF_REJECTED' => 403, 'ORIGIN_REJECTED' => 403, 'RATE_LIMIT' => 429, 'LOGIN_FAILED' => 401, 'MEMBER_EXISTS' => 409][$e->getMessage()] ?? 400;
}

function member_access_page(bool $register): void
{
    load_cup();
    if (admin_identity()) {
        redirect_to('/administration');
    }
    $lang = member_language();
    $t = member_labels($lang);
    if (member_identity()) {
        redirect_to('/mon-compte?lang=' . $lang);
    }
    if (!members_storage_ready()) {
        http_response_code(503);
        page_start($t[$register ? 'signup' : 'login'], $lang);
        echo '<p role="alert">' . h($t['notReady']) . '</p>';
        page_end($lang);
    }
    start_session();
    $error = '';
    $name = $email = '';
    $path = $register ? '/creer-compte' : '/connexion';
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        try {
            form_body($register ? ['csrf', 'lang', 'name', 'email', 'password', 'confirmation'] : ['csrf', 'lang', 'email', 'password']);
            check_csrf($_POST['csrf'] ?? '');
            rate_limit($register ? 'member.signup' : 'member.login', $register ? 8 : 20, 900);
            $email = mb_strtolower(text_value($_POST['email'] ?? null, 3, 180));
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                invalid();
            }
            if ($register) {
                $name = text_value($_POST['name'] ?? null, 2, 100);
                $password = member_password($_POST['password'] ?? null);
                if (!hash_equals($password, $_POST['confirmation'] ?? '')) {
                    throw new CupError('PASSWORD_MISMATCH');
                }
                try {
                    query('INSERT INTO rc_members (email,name,password_hash,created_at) VALUES (?,?,?,?)', [$email, $name, password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]), now_iso()]);
                } catch (PDOException $e) {
                    if (($e->errorInfo[1] ?? null) === 1062) {
                        throw new CupError('MEMBER_EXISTS');
                    }
                    throw $e;
                }
                $member = ['id' => (int)db()->lastInsertId(), 'auth_version' => 1];
            } else {
                rate_limit('member.login.' . hash('sha256', $email), 5, 900);
                $password = $_POST['password'] ?? '';
                if (strlen($password) > 72) {
                    throw new CupError('LOGIN_FAILED');
                }
                $member = query('SELECT * FROM rc_members WHERE email=?', [$email])->fetch();
                $dummy = '$2y$12$0csYdkKJZlwFvaYNUk0JouzleMdsOuoQc3vdq/SIrizVkM00Issv6';
                if (!password_verify($password, $member['password_hash'] ?? $dummy) || !$member) {
                    throw new CupError('LOGIN_FAILED');
                }
                // Les connexions réussies réinitialisent les échecs de cette adresse.
                query('DELETE FROM rc_limits WHERE limit_key=?', [hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? 'local') . ':member.login.' . hash('sha256', $email))]);
                if (password_needs_rehash($member['password_hash'], PASSWORD_BCRYPT, ['cost' => 12])) {
                    query('UPDATE rc_members SET password_hash=? WHERE id=?', [password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]), $member['id']]);
                }
            }
            sign_in_member($member);
            redirect_to('/mon-compte?lang=' . $lang);
        } catch (Throwable $e) {
            http_response_code(member_error_status($e));
            $error = $t[$e->getMessage()] ?? $t['INVALID_FIELDS'];
            if (!$e instanceof CupError) {
                log_exception($e);
                $error = $t['UNAVAILABLE'];
            }
        }
    }
    page_start($t[$register ? 'signup' : 'login'], $lang);
    member_language_links($path, $lang);
    echo '<p>' . h($t[$register ? 'signupIntro' : 'intro']) . '</p>';
    if ($error !== '') {
        echo '<p class="access-error" role="alert">' . h($error) . '</p>';
    }
    echo '<form method="post" action="' . h(site_url($path . '?lang=' . $lang)) . '">' . token_input() . '<input type="hidden" name="lang" value="' . $lang . '">';
    if ($register) {
        echo field('name', $t['name'], 'text', 'autocomplete="name" minlength="2" maxlength="100" value="' . h($name) . '"');
    }
    echo field('email', $t['email'], 'email', 'autocomplete="username" maxlength="180" value="' . h($email) . '"') . field('password', $t['password'], 'password', 'autocomplete="' . ($register ? 'new-password' : 'current-password') . '"' . ($register ? ' minlength="12"' : ''));
    if ($register) {
        echo '<p class="access-help">' . h($t['passwordHelp']) . '</p>' . field('confirmation', $t['confirmation'], 'password', 'autocomplete="new-password" minlength="12"');
    }
    echo '<button class="btn btn-navy" type="submit">' . h($t[$register ? 'submitSignup' : 'submitLogin']) . '</button></form><div class="account-links"><a href="' . h(site_url(($register ? '/connexion' : '/creer-compte') . '?lang=' . $lang)) . '">' . h($t[$register ? 'already' : 'noAccount']) . '</a><a href="' . h(site_url('/inscription')) . '">' . h($t['team']) . '</a></div>';
    page_end($lang);
}

function member_account_page(): void
{
    $lang = member_language();
    $t = member_labels($lang);
    $member = member_identity();
    if (!$member) {
        redirect_to('/connexion?lang=' . $lang);
    }
    $error = '';
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        try {
            form_body(['csrf', 'lang', 'current_password', 'password', 'confirmation']);
            check_csrf($_POST['csrf'] ?? '');
            rate_limit('member.password.' . $member['id'], 8, 900);
            $password = member_password($_POST['password'] ?? null);
            if (!hash_equals($password, $_POST['confirmation'] ?? '')) {
                throw new CupError('PASSWORD_MISMATCH');
            }
            db()->beginTransaction();
            try {
                $row = query('SELECT * FROM rc_members WHERE id=? FOR UPDATE', [$member['id']])->fetch();
                if (!$row || (int)$row['auth_version'] !== (int)$member['auth_version'] || !password_verify($_POST['current_password'] ?? '', $row['password_hash'])) {
                    throw new CupError('CURRENT_PASSWORD_FAILED');
                }
                if (password_verify($password, $row['password_hash'])) {
                    throw new CupError('SAME_PASSWORD');
                }
                query('UPDATE rc_members SET password_hash=?,auth_version=auth_version+1 WHERE id=?', [password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]), $member['id']]);
                db()->commit();
            } catch (Throwable $e) {
                if (db()->inTransaction()) {
                    db()->rollBack();
                }
                throw $e;
            }
            $member['auth_version'] = (int)$member['auth_version'] + 1;
            sign_in_member($member);
            redirect_to('/mon-compte?lang=' . $lang . '&updated=1');
        } catch (Throwable $e) {
            http_response_code(member_error_status($e));
            $error = $t[$e->getMessage()] ?? $t['INVALID_FIELDS'];
            if (!$e instanceof CupError) {
                log_exception($e);
                $error = $t['UNAVAILABLE'];
            }
        }
    }
    page_start($t['account'], $lang);
    member_language_links('/mon-compte', $lang);
    echo '<h2>' . h($member['name']) . '</h2><p>' . h($member['email']) . '</p><p>' . h($t['profileIntro']) . '</p><div class="account-actions"><a class="btn btn-navy" href="' . h(site_url('/tournoi')) . '">' . h($t['follow']) . '</a><a class="btn btn-red" href="' . h(site_url('/inscription')) . '">' . h($t['team']) . '</a></div>';
    if ($error !== '') {
        echo '<p class="access-error" role="alert">' . h($error) . '</p>';
    }
    if (($_GET['updated'] ?? '') === '1') {
        echo '<p class="access-success" role="status">' . h($t['changed']) . '</p>';
    }
    echo '<h2>' . h($t['security']) . '</h2><form method="post" action="' . h(site_url('/mon-compte?lang=' . $lang)) . '">' . token_input() . '<input type="hidden" name="lang" value="' . $lang . '">' . field('current_password', $t['current'], 'password', 'autocomplete="current-password"') . field('password', $t['newPassword'], 'password', 'autocomplete="new-password" minlength="12"') . field('confirmation', $t['confirmation'], 'password', 'autocomplete="new-password" minlength="12"') . '<button class="btn btn-navy" type="submit">' . h($t['change']) . '</button></form><form class="account-logout" method="post" action="' . h(site_url('/deconnexion')) . '">' . token_input() . '<button class="btn btn-ghost" type="submit">' . h($t['logout']) . '</button></form>';
    page_end($lang);
}

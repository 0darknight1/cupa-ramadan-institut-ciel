<?php

declare(strict_types=1);
if (PHP_SAPI !== 'cli' && (!defined('CIEL_APP_ROOT') || realpath(CIEL_APP_ROOT) !== __DIR__)) {
    http_response_code(403);
    exit;
}

function security_headers(): void
{
    header_remove('X-Powered-By');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: same-origin');
    header('X-Frame-Options: DENY');
    header('Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    header('Cross-Origin-Resource-Policy: same-origin');
    header('Cross-Origin-Opener-Policy: same-origin');
    header('X-Request-ID: ' . request_id());
    header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data: https:; media-src 'self'; connect-src 'self'; font-src 'self'; worker-src 'self'; manifest-src 'self'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'");
    if (config()['app_env'] === 'production' && native_https()) {
        header('Strict-Transport-Security: max-age=15552000');
    }
}

function enforce_origin(): void
{
    $c = config();
    if ($c['app_env'] === 'development' && !in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)) {
        throw new CupError('ORIGIN_REJECTED');
    }
    $parts = parse_url($c['app_url']);
    $host = strtolower($parts['host'] . (isset($parts['port']) ? ':' . $parts['port'] : ''));
    $requestHost = strtolower($_SERVER['HTTP_HOST'] ?? '');
    $https = native_https();
    $wantsHttps = $parts['scheme'] === 'https';
    if (!hash_equals($host, $requestHost) || $https !== $wantsHttps) {
        if (!in_array($_SERVER['REQUEST_METHOD'] ?? 'GET', ['GET', 'HEAD'], true)) {
            throw new CupError('ORIGIN_REJECTED');
        }

        $uri = $_SERVER['REQUEST_URI'] ?? '/';
        if (!str_starts_with($uri, '/') || preg_match('/[\x00-\x20\x7f]/', $uri)) {
            throw new CupError('INVALID_PATH');
        }

        header('Cache-Control: no-store');
        header('Location: ' . $c['app_origin'] . $uri, true, 308);
        exit;
    }
}

function dispatch_request(): void
{
    $path = rawurldecode(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?? '/');
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    try {
        config();
        private_runtime();
        security_headers();
        enforce_origin();
        $base = config()['base_path'];
        if ($base !== '' && $path === $base) {
            redirect_to('/', 308);
        }
        if ($base !== '' && !str_starts_with($path, $base . '/')) {
            error_page('Page introuvable', 'Cette adresse ne correspond pas au site.', 404);
        }
        if ($base !== '') {
            $path = substr($path, strlen($base));
        }

        if (preg_match('~(?:^|/)(?:_private|app|_app|source|database|tests|tools|storage|vendor|node_modules|backups|\.)(?:/|$)~i', $path) || str_contains($path, '..') || str_contains($path, '\\') || preg_match('/[\x00-\x1f\x7f]/', $path)) {
            error_page('Accès refusé', 'Cette ressource est privée.', 403);
        }

        if (str_starts_with($path, '/api/')) {
            handle_api($path);
        }

        // Public account creation, public visitor login, and public team registration are disabled.
        if (in_array($path, ['/connexion', '/creer-compte', '/mon-compte', '/inscription'], true)) {
            error_page('Accès désactivé', 'Les inscriptions publiques et comptes visiteurs sont fermés. Les équipes et joueurs sont enregistrés directement par l’organisation.', 403);
        }

        if (!in_array($method, ['GET', 'HEAD'], true) && !($method === 'POST' && in_array($path, ['/installation', '/admin/connexion', '/deconnexion', '/compte'], true))) {
            header('Allow: GET, HEAD' . (in_array($path, ['/installation', '/admin/connexion', '/deconnexion', '/compte'], true) ? ', POST' : ''));
            error_page('Méthode indisponible', 'Cette méthode n’est pas autorisée.', 405);
        }

        $aliases = [
            '/admin' => '/administration',
            '/a-propos' => '/histoire',
            '/notre-histoire' => '/histoire',
            '/history' => '/histoire',
            '/rules' => '/reglement',
            '/reglement-interieur' => '/reglement',
            '/matches' => '/matchs',
            '/index.php' => '/',
        ];
        if (isset($aliases[$path])) {
            redirect_to($aliases[$path], 302);
        }

        if ($path === '/installation') {
            if (local_setup_enabled()) {
                local_installation_page();
            }
            installation_page();
        }

        if ($path === '/' && local_setup_enabled()) {
            local_startup();
        }

        if ($path === '/admin/connexion') {
            admin_login_page();
        }
        if ($path === '/administration' && !admin_identity()) {
            redirect_to('/admin/connexion');
        }
        if ($path === '/deconnexion') {
            logout_page();
        }
        if ($path === '/compte') {
            account_page();
        }

        $c = load_cup();
        $routes = ['/', '/tournoi', '/equipes', '/matchs', '/reglement', '/live', '/planning', '/direct', '/resultats', '/goleador', '/recompenses', '/histoire', '/contact', '/notifications', '/administration'];
        $known = in_array($path, $routes, true);
        if (preg_match('~^/equipes/([^/]+)$~D', $path, $m)) {
            $known = (bool)find_by_id($c['teams'], $m[1]);
        }

        if (!$known) {
            error_page('Page introuvable', 'Cette page n’existe pas. Revenez à l’accueil pour consulter le tournoi.', 404);
        }

        app_page($c);
    } catch (Throwable $e) {
        if (str_starts_with($path, '/api/')) {
            api_error($e);
        }

        if ($e instanceof CupError && $e->getMessage() === 'INSTALL_REQUIRED' && (config()['setup_enabled'] ?? false) === true && in_array($method, ['GET', 'HEAD'], true)) {
            redirect_to('/installation');
        }

        if ($e instanceof CupError && in_array($e->getMessage(), ['NOT_CONFIGURED', 'INSTALL_REQUIRED', 'HTTPS_REQUIRED'], true)) {
            error_page('Installation requise', 'Vérifiez ramadan_cup_app/config.php et consultez le guide d’installation.');
        }

        if ($e instanceof CupError && in_array($e->getMessage(), ['ORIGIN_REJECTED', 'CSRF_REJECTED'], true)) {
            error_page('Accès refusé', 'Ouvrez le site depuis son adresse configurée et réessayez.', 403);
        }

        log_exception($e);
        error_page('Service indisponible', 'Le service est temporairement indisponible. Référence : ' . request_id());
    }
}

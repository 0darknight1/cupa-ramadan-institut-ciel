<?php

declare(strict_types=1);
if (PHP_SAPI !== 'cli' && (!defined('CIEL_APP_ROOT') || realpath(CIEL_APP_ROOT) !== __DIR__)) {
    http_response_code(403);
    exit;
}

final class CupError extends RuntimeException
{
}

function request_id(): string
{
    static $id;
    return $id ??= bin2hex(random_bytes(8));
}

function config(): array
{
    static $config;
    if ($config !== null) {
        return $config;
    }

    $path = dirname(__DIR__) . '/config.php';
    if (!is_file($path)) {
        throw new CupError('NOT_CONFIGURED');
    }
    $c = require $path;
    if (!is_array($c)) {
        throw new CupError('NOT_CONFIGURED');
    }

    // Les clés MySQL simples correspondent à la configuration habituelle de VETO-GC.
    // L’ancien tableau database est aussi accepté lors d’une mise à jour.
    if (!isset($c['database'])) {
        $c['database'] = ['host' => $c['db_host'] ?? null, 'port' => $c['db_port'] ?? 3306, 'name' => $c['db_name'] ?? null, 'user' => $c['db_user'] ?? null, 'password' => $c['db_password'] ?? null];
    }

    $url = rtrim((string)($c['app_url'] ?? ''), '/');
    $parts = parse_url($url);
    $env = $c['app_env'] ?? 'production';
    if (!in_array($env, ['production', 'development'], true) || !filter_var($url, FILTER_VALIDATE_URL) || !$parts || !isset($parts['host']) || !in_array($parts['scheme'] ?? '', ['https', 'http'], true) || isset($parts['user']) || isset($parts['pass']) || isset($parts['query']) || isset($parts['fragment'])) {
        throw new CupError('NOT_CONFIGURED');
    }

    $base = rtrim($parts['path'] ?? '', '/');
    if ($base !== '' && !preg_match('~^/[a-zA-Z0-9_-]+(?:/[a-zA-Z0-9_-]+)*$~D', $base)) {
        throw new CupError('NOT_CONFIGURED');
    }

    $local = in_array(strtolower($parts['host']), ['localhost', '127.0.0.1', '[::1]'], true);
    if (($env === 'production' && $parts['scheme'] !== 'https') || ($env === 'development' && !$local)) {
        throw new CupError('HTTPS_REQUIRED');
    }

    $c['app_env'] = $env;
    $c['app_url'] = $url;
    $c['base_path'] = $base;
    $c['app_origin'] = $parts['scheme'] . '://' . $parts['host'] . (isset($parts['port']) ? ':' . $parts['port'] : '');
    $d = $c['database'] ?? [];
    foreach (['host', 'name', 'user', 'password'] as $key) {
        if (!isset($d[$key]) || !is_string($d[$key]) || str_contains($d[$key], "\0")) {
            throw new CupError('NOT_CONFIGURED');
        }
    }

    if (!preg_match('/^[a-zA-Z0-9_.:-]+$/D', $d['host']) || !preg_match('/^[a-zA-Z0-9_-]{1,64}$/D', $d['name']) || $d['user'] === '' || str_contains($d['host'], ';')) {
        throw new CupError('NOT_CONFIGURED');
    }

    if ($env === 'production' && ($d['password'] === '' || str_starts_with($d['password'], 'REMPLACER_') || str_starts_with($d['user'], 'REMPLACER_'))) {
        throw new CupError('NOT_CONFIGURED');
    }

    if ($env === 'development' && !in_array(strtolower($d['host']), ['localhost', '127.0.0.1', '::1'], true)) {
        throw new CupError('NOT_CONFIGURED');
    }

    $port = $d['port'] ?? 3306;
    if (!is_int($port) || $port < 1 || $port > 65535) {
        throw new CupError('NOT_CONFIGURED');
    }
    $c['database']['port'] = $port;
    return $config = $c;
}

function site_url(string $path = '/'): string
{
    try {
        $base = config()['base_path'];
    } catch (Throwable) {
        $base = defined('CIEL_BASE_HINT') ? CIEL_BASE_HINT : '';
    }
    return $base . ($path === '/' ? '/' : $path);
}

function redirect_to(string $path, int $status = 303): void
{
    header('Cache-Control: no-store');
    header('Location: ' . site_url($path), true, $status);
    exit;
}

function native_https(): bool
{
    return isset($_SERVER['HTTPS']) && in_array(strtolower((string)$_SERVER['HTTPS']), ['on', '1'], true);
}

function private_runtime(): void
{
    static $ready = false;
    if ($ready) {
        return;
    }

    foreach (['storage', 'storage/sessions', 'storage/logs'] as $dir) {
        $p = dirname(__DIR__) . '/' . $dir;
        if (!is_dir($p) && !mkdir($p, 0700, true) && !is_dir($p)) {
            throw new CupError('STORAGE_UNAVAILABLE');
        }
        if (!is_writable($p)) {
            throw new CupError('STORAGE_UNAVAILABLE');
        }
    }

    ini_set('display_errors', '0');
    ini_set('display_startup_errors', '0');
    ini_set('log_errors', '1');
    ini_set('error_log', dirname(__DIR__) . '/storage/logs/application.log');
    $ready = true;
}

function log_exception(Throwable $e): void
{
    error_log('CIEL [' . request_id() . '] ' . get_class($e) . ' code=' . (string)$e->getCode());
}

function db(): PDO
{
    static $pdo;
    if ($pdo) {
        return $pdo;
    }
    $c = config()['database'];
    $pdo = new PDO('mysql:host=' . $c['host'] . ';port=' . $c['port'] . ';dbname=' . $c['name'] . ';charset=utf8mb4', $c['user'], $c['password'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false, PDO::ATTR_PERSISTENT => true]);
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    return $pdo;
}

function query(string $sql, array $values = []): PDOStatement
{
    $s = db()->prepare($sql);
    $s->execute($values);
    return $s;
}

function json_response(mixed $data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    exit;
}

function same_origin(): void
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $fetch = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? '';
    if (($origin !== '' && $origin !== config()['app_origin']) || in_array($fetch, ['cross-site', 'same-site'], true)) {
        throw new CupError('ORIGIN_REJECTED');
    }

    if ($origin === '' && isset($_SERVER['HTTP_REFERER'])) {
        $p = parse_url($_SERVER['HTTP_REFERER']);
        $ref = ($p['scheme'] ?? '') . '://' . ($p['host'] ?? '') . (isset($p['port']) ? ':' . $p['port'] : '');
        if ($ref !== config()['app_origin']) {
            throw new CupError('ORIGIN_REJECTED');
        }
    }
}

function json_body(): array
{
    same_origin();
    if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json') {
        throw new CupError('JSON_REQUIRED');
    }

    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 512000) {
        throw new CupError('PAYLOAD_TOO_LARGE');
    }
    $raw = file_get_contents('php://input', false, null, 0, 512001);
    if ($raw === false || strlen($raw) > 512000) {
        throw new CupError('PAYLOAD_TOO_LARGE');
    }

    try {
        $v = json_decode($raw, true, 64, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        throw new CupError('INVALID_FIELDS');
    }
    if (!is_array($v) || array_is_list($v)) {
        throw new CupError('INVALID_FIELDS');
    }
    return $v;
}

function form_body(array $keys): array
{
    same_origin();
    if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/x-www-form-urlencoded') {
        throw new CupError('FORM_REQUIRED');
    }
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 8192) {
        throw new CupError('PAYLOAD_TOO_LARGE');
    }

    if (array_diff(array_keys($_POST), $keys)) {
        throw new CupError('INVALID_FIELDS');
    }
    foreach ($_POST as $v) {
        if (!is_string($v) || strlen($v) > 4096 || str_contains($v, "\0")) {
            throw new CupError('INVALID_FIELDS');
        }
    }
    return $_POST;
}

function session_cookie_name(): string
{
    return (config()['app_env'] === 'production' ? '__Host-CIEL_' : 'CIEL_LOCAL_') . substr(hash('sha256', config()['app_url']), 0, 12);
}

function start_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    private_runtime();
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.use_trans_sid', '0');
    ini_set('session.gc_maxlifetime', '28800');
    ini_set('session.cookie_domain', '');
    session_save_path(dirname(__DIR__) . '/storage/sessions');
    session_name(session_cookie_name());
    session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => config()['app_env'] === 'production' || native_https(), 'httponly' => true, 'samesite' => 'Lax']);
    if (!session_start()) {
        throw new CupError('STORAGE_UNAVAILABLE');
    }
}

function csrf(): string
{
    start_session();
    return $_SESSION['csrf'] ??= bin2hex(random_bytes(32));
}

function check_csrf(mixed $provided = null): void
{
    start_session();
    $provided ??= $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($provided) || strlen($provided) !== 64 || empty($_SESSION['csrf']) || !hash_equals($_SESSION['csrf'], $provided)) {
        throw new CupError('CSRF_REJECTED');
    }
}

function end_session(): void
{
    start_session();
    $_SESSION = [];
    session_destroy();
    setcookie(session_cookie_name(), '', ['expires' => time() - 3600, 'path' => '/', 'secure' => config()['app_env'] === 'production' || native_https(), 'httponly' => true, 'samesite' => 'Lax']);
}

function sign_in(array $a): void
{
    start_session();
    session_regenerate_id(true);
    $_SESSION = ['admin_id' => (int)$a['id'], 'auth_version' => (int)$a['auth_version'], 'signed_in' => time(), 'last_active' => time(), 'csrf' => bin2hex(random_bytes(32))];
}

function admin_identity(): ?array
{
    static $loaded = false,$identity = null;
    if ($loaded) {
        return $identity;
    }
    $loaded = true;
    if (session_status() !== PHP_SESSION_ACTIVE && !isset($_COOKIE[session_cookie_name()])) {
        return null;
    }
    start_session();
    if (empty($_SESSION['admin_id'])) {
        return null;
    }

    if (time() - ($_SESSION['last_active'] ?? 0) > 1800 || time() - ($_SESSION['signed_in'] ?? 0) > 28800) {
        end_session();
        return null;
    }

    $a = query('SELECT id,email,name,auth_version FROM rc_admins WHERE id=?', [$_SESSION['admin_id']])->fetch();
    if (!$a || (int)$a['auth_version'] !== ($_SESSION['auth_version'] ?? 0)) {
        end_session();
        return null;
    }
    $_SESSION['last_active'] = time();
    return $identity = $a;
}

function rate_limit(string $kind, int $maximum = 20, int $window = 3600): void
{
    $key = hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? 'local') . ':' . $kind);
    $now = time();
    $own = !db()->inTransaction();
    if ($own) {
        db()->beginTransaction();
    }

    try {
        query('INSERT INTO rc_limits (limit_key,counter,expires_at) VALUES (?,1,?) ON DUPLICATE KEY UPDATE counter=IF(expires_at<=?,1,counter+1),expires_at=IF(expires_at<=?,?,expires_at)', [$key, $now + $window, $now, $now, $now + $window]);
        $n = (int)query('SELECT counter FROM rc_limits WHERE limit_key=? FOR UPDATE', [$key])->fetchColumn();
        if ($own) {
            db()->commit();
        }
        if ($n > $maximum) {
            throw new CupError('RATE_LIMIT');
        }
    } catch (Throwable $e) {
        if ($own && db()->inTransaction()) {
            db()->rollBack();
        }
        throw $e;
    }
}

function audit(string $action, ?int $adminId = null, string $entity = ''): void
{
    query('INSERT INTO rc_audit (admin_id,action,entity_id,ip_hash,request_id,created_at) VALUES (?,?,?,?,?,?)', [$adminId, $action, $entity, hash('sha256', $_SERVER['REMOTE_ADDR'] ?? 'local'), request_id(), now_iso()]);
}

function checked_password(mixed $password): string
{
    if (!is_string($password) || str_contains($password, "\0") || mb_strlen($password) < 12 || strlen($password) > 72) {
        throw new CupError('Choisissez un mot de passe de 12 caractères minimum (72 octets maximum).');
    }
    return $password;
}

function uuid(): string
{
    $h = bin2hex(random_bytes(16));
    return substr($h, 0, 8) . '-' . substr($h, 8, 4) . '-4' . substr($h, 13, 3) . '-' . dechex((hexdec($h[16]) & 3) | 8) . substr($h, 17, 3) . '-' . substr($h, 20);
}

function now_iso(): string
{
    return gmdate('Y-m-d\TH:i:s.000\Z');
}

function load_cup(bool $lock = false): array
{
    $row = query('SELECT revision,data FROM rc_state WHERE id=?' . ($lock ? ' FOR UPDATE' : ''), ['main'])->fetch();
    if (!$row) {
        throw new CupError('INSTALL_REQUIRED');
    }
    $c = json_decode($row['data'], true, 64, JSON_THROW_ON_ERROR);
    $c['revision'] = (int)$row['revision'];
    normalize_loaded_cup($c);
    return $c;
}

function save_cup(array &$c, int $revision): void
{
    $c['revision'] = $revision + 1;
    unset($c['presentation'],$c['generatedAt']);
    if (query('UPDATE rc_state SET revision=revision+1,data=? WHERE id=? AND revision=?', [json_encode($c, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), 'main', $revision])->rowCount() !== 1) {
        throw new CupError('CONFLICT');
    }
}

function present_cup(array $c, array $extra = []): array
{
    $eventDates = [];
    foreach ($c['matches'] as $match) {
        if (!empty($match['liveUpdatedAt'])) {
            $eventDates[] = $match['liveUpdatedAt'];
        }
        foreach ($match['events'] as $event) {
            if (!empty($event['occurredAt'])) {
                $eventDates[] = $event['occurredAt'];
            }
            if (!empty($event['recordedAt'])) {
                $eventDates[] = $event['recordedAt'];
            }
        }
    }

    $dates = array_unique(array_merge([$c['settings']['registrationOpen'], $c['settings']['registrationClose']], array_column($c['matches'], 'date'), $extra, $eventDates));
    $out = [];
    foreach ($dates as $date) {
        $d = new DateTimeImmutable($date);
        foreach (['fr', 'en', 'ar'] as $lang) {
            $out[$date][$lang] = cup_date_labels($d, $lang);
        }
    }

    $c['presentation'] = $out;
    $c['generatedAt'] = (int)floor(microtime(true) * 1000);
    return $c;
}

function public_cup(array $c): array
{
    foreach ($c['matches'] as &$m) {
        $live = $m['status'] === 'live' && ($m['livePublished'] ?? false) === true;
        if (!$m['validated'] && !$live) {
            $m['homeScore'] = $m['awayScore'] = $m['homePenalties'] = $m['awayPenalties'] = $m['winnerId'] = null;
            $m['events'] = [];
            if ($m['status'] === 'live') {
                $m['status'] = 'scheduled';
            }
        }

        foreach ($m['events'] as &$e) {
            $e['recordedAt'] = null;
        }
        unset($e);
    }
    unset($m);
    return present_cup($c);
}

function api_error(Throwable $e): void
{
    $known = ['PUSH_SUBSCRIPTION_NOT_OWNED' => 403, 'PUSH_ENDPOINT_REJECTED' => 400, 'PUSH_DISABLED' => 503, 'PUSH_RUNTIME_MISSING' => 503, 'PUSH_MIGRATION_REQUIRED' => 503, 'UNAUTHORIZED' => 401, 'PUBLIC_REGISTRATION_DISABLED' => 403, 'RATE_LIMIT' => 429, 'CONFLICT' => 409, 'DOWNSTREAM_REVIEW_REQUIRED' => 409, 'CSRF_REJECTED' => 403, 'ORIGIN_REJECTED' => 403, 'INVALID_FIELDS' => 400, 'REGISTRATION_CLOSED' => 400, 'DUPLICATE_TEAM' => 400, 'DUPLICATE_PLAYER' => 400, 'JSON_REQUIRED' => 415, 'PAYLOAD_TOO_LARGE' => 413];
    if ($e instanceof CupError) {
        json_response(['error' => $e->getMessage(), 'requestId' => request_id()], $known[$e->getMessage()] ?? 400);
    }
    log_exception($e);
    json_response(['error' => 'STORAGE_ERROR', 'requestId' => request_id()], 503);
}

function h(string $s): string
{
    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

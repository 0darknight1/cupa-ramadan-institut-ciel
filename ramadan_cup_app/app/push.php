<?php

declare(strict_types=1);
if (PHP_SAPI !== 'cli' && (!defined('CIEL_APP_ROOT') || realpath(CIEL_APP_ROOT) !== __DIR__)) {
    http_response_code(403);
    exit;
}

function push_tables_ready(): bool
{
    $names = query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('rc_push_settings','rc_push_subscriptions','rc_push_events','rc_push_queue')")->fetchAll(PDO::FETCH_COLUMN);
    return count($names) === 4;
}

function push_runtime_issues(): array
{
    $issues = PHP_VERSION_ID < 80200 ? ['PHP 8.2+'] : [];
    foreach (['curl', 'openssl', 'mbstring'] as $extension) {
        if (!extension_loaded($extension)) {
            $issues[] = $extension;
        }
    }
    if (!is_file(dirname(__DIR__) . '/vendor/push/vendor/autoload.php')) {
        $issues[] = 'vendor/push';
    }
    return $issues;
}

function push_library(): void
{
    if (push_runtime_issues() !== []) {
        throw new CupError('PUSH_RUNTIME_MISSING');
    }
    require_once dirname(__DIR__) . '/vendor/push/vendor/autoload.php';
}

function push_enabled(): bool
{
    return (int)query('SELECT enabled FROM rc_push_settings WHERE id=1')->fetchColumn() === 1;
}

function push_install(): void
{
    push_library();
    if (!push_tables_ready()) {
        try {
            $sql = file_get_contents(dirname(__DIR__) . '/database/upgrade-1.4-to-1.5.sql');
            foreach (preg_split('/;\s*(?:\r?\n|$)/', $sql) as $statement) {
                if (trim($statement) !== '') {
                    db()->exec($statement);
                }
            }
        } catch (PDOException $e) {
            log_exception($e);
            throw new CupError('PUSH_MIGRATION_REQUIRED');
        }
    }
    query('INSERT IGNORE INTO rc_push_settings (id,created_at,updated_at) VALUES (1,?,?)', [now_iso(), now_iso()]);
    db()->beginTransaction();
    try {
        $settings = query('SELECT * FROM rc_push_settings WHERE id=1 FOR UPDATE')->fetch();
        if ($settings['public_key'] === '' || $settings['private_key'] === '') {
            $keys = \Minishlink\WebPush\VAPID::createVapidKeys();
            query('UPDATE rc_push_settings SET public_key=?,private_key=? WHERE id=1', [$keys['publicKey'], $keys['privateKey']]);
        }
        query('UPDATE rc_push_settings SET enabled=1,updated_at=? WHERE id=1', [now_iso()]);
        audit('push.enabled', (int)admin_identity()['id']);
        db()->commit();
    } catch (Throwable $e) {
        if (db()->inTransaction()) {
            db()->rollBack();
        }
        throw $e;
    }
}

function push_status(bool $admin = false): array
{
    $ready = push_tables_ready();
    $settings = $ready ? query('SELECT enabled,public_key FROM rc_push_settings WHERE id=1')->fetch() : false;
    $runtime = push_runtime_issues();
    $enabled = $ready && $settings && (int)$settings['enabled'] === 1 && $runtime === [];
    $out = ['enabled' => (bool)$enabled, 'publicKey' => $enabled ? $settings['public_key'] : '', 'csrf' => csrf()];
    if ($admin) {
        $out['installed'] = $ready;
        $out['runtimeIssues'] = $runtime;
        $out['subscribers'] = $ready ? (int)query('SELECT COUNT(*) FROM rc_push_subscriptions')->fetchColumn() : 0;
        $out['pending'] = $ready ? (int)query('SELECT COUNT(*) FROM rc_push_queue WHERE status=0')->fetchColumn() : 0;
        $out['sent'] = $ready ? (int)query('SELECT COUNT(*) FROM rc_push_queue WHERE status=1')->fetchColumn() : 0;
        $out['failed'] = $ready ? (int)query('SELECT COUNT(*) FROM rc_push_queue WHERE status=2')->fetchColumn() : 0;
        $out['workerPath'] = dirname(__DIR__) . '/bin/send-push.php';
    }
    return $out;
}

function push_decode_key(mixed $value, int $length): string
{
    if (!is_string($value) || !preg_match('/^[A-Za-z0-9_-]+={0,2}$/D', $value) || strlen($value) > 120) {
        invalid();
    }
    $raw = base64_decode(strtr($value, '-_', '+/'), true);
    if ($raw === false || strlen($raw) !== $length) {
        invalid();
    }
    return $raw;
}

function push_endpoint(mixed $value): string
{
    $endpoint = text_value($value, 20, 2048);
    $parts = parse_url($endpoint);
    if (!$parts || !filter_var($endpoint, FILTER_VALIDATE_URL) || ($parts['scheme'] ?? '') !== 'https' || isset($parts['user']) || isset($parts['pass']) || isset($parts['fragment']) || (isset($parts['port']) && $parts['port'] !== 443) || !preg_match('/^[\x21-\x7e]+$/D', $endpoint)) {
        invalid();
    }
    $host = strtolower($parts['host'] ?? '');
    $allowed = $host === 'fcm.googleapis.com' || $host === 'updates.push.services.mozilla.com' || str_ends_with($host, '.push.services.mozilla.com') || str_ends_with($host, '.notify.windows.com') || str_ends_with($host, '.push.apple.com');
    if (!$allowed || empty($parts['path']) || $parts['path'] === '/') {
        throw new CupError('PUSH_ENDPOINT_REJECTED');
    }
    return 'https://' . $host . $parts['path'] . (isset($parts['query']) ? '?' . $parts['query'] : '');
}

function push_token(mixed $value): string
{
    $raw = push_decode_key($value, 32);
    return hash('sha256', $raw);
}

function push_owned(array $body): array
{
    $endpoint = push_endpoint($body['endpoint'] ?? null);
    $token = push_token($body['token'] ?? null);
    $row = query('SELECT * FROM rc_push_subscriptions WHERE id=?', [hash('sha256', $endpoint)])->fetch();
    if (!$row || !hash_equals($row['token_hash'], $token)) {
        throw new CupError('PUSH_SUBSCRIPTION_NOT_OWNED');
    }
    return $row;
}

function push_subscribe(array $body): void
{
    if (array_diff(array_keys($body), ['subscription', 'token', 'lang'])) {
        invalid();
    }
    $subscription = obj($body['subscription'] ?? null, ['endpoint', 'keys']);
    $keys = obj($subscription['keys'] ?? null, ['p256dh', 'auth']);
    $endpoint = push_endpoint($subscription['endpoint'] ?? null);
    $publicKey = push_decode_key($keys['p256dh'] ?? null, 65);
    $pem = "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode(hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200') . $publicKey), 64, "\n") . "-----END PUBLIC KEY-----\n";
    if ($publicKey[0] !== "\x04" || openssl_pkey_get_public($pem) === false) {
        invalid();
    }
    push_decode_key($keys['auth'] ?? null, 16);
    $token = push_token($body['token'] ?? null);
    $language = choice($body['lang'] ?? null, ['fr', 'en', 'ar']);
    rate_limit('push.subscribe', 120, 900);
    $id = hash('sha256', $endpoint);
    db()->beginTransaction();
    try {
        $old = query('SELECT token_hash FROM rc_push_subscriptions WHERE id=? FOR UPDATE', [$id])->fetch();
        if ($old && !hash_equals($old['token_hash'], $token)) {
            throw new CupError('PUSH_SUBSCRIPTION_NOT_OWNED');
        }
        if ($old) {
            query('UPDATE rc_push_subscriptions SET public_key=?,auth_secret=?,language=?,updated_at=? WHERE id=?', [$keys['p256dh'], $keys['auth'], $language, now_iso(), $id]);
        } else {
            if ((int)query('SELECT COUNT(*) FROM rc_push_subscriptions')->fetchColumn() >= 10000) {
                throw new CupError('PUSH_CAPACITY');
            }
            query('INSERT INTO rc_push_subscriptions (id,endpoint,public_key,auth_secret,token_hash,language,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)', [$id, $endpoint, $keys['p256dh'], $keys['auth'], $token, $language, now_iso(), now_iso()]);
        }
        db()->commit();
    } catch (Throwable $e) {
        if (db()->inTransaction()) {
            db()->rollBack();
        }
        throw $e;
    }
    json_response(['ok' => true]);
}

function push_webpush(array $keys, ?\Psr\Http\Client\ClientInterface $client = null): \Minishlink\WebPush\WebPush
{
    push_library();
    $client ??= new \GuzzleHttp\Client(['timeout' => 3.5, 'connect_timeout' => 2, 'allow_redirects' => false, 'verify' => true, 'http_errors' => false]);
    $async = $client instanceof \GuzzleHttp\ClientInterface ? new \Http\Adapter\Guzzle7\Client($client) : null;
    return new \Minishlink\WebPush\WebPush(['VAPID' => ['subject' => config()['push_subject'] ?? (config()['app_env'] === 'development' ? 'https://institut-ciel.ma/' : config()['app_url']), 'publicKey' => $keys['public_key'], 'privateKey' => $keys['private_key']]], ['TTL' => 300, 'urgency' => 'high'], $client, asyncClient: $async);
}

function push_send_one(array $row, array $keys): array
{
    push_library();
    $event = json_decode($row['data'], true, 64, JSON_THROW_ON_ERROR);
    $subscription = \Minishlink\WebPush\Subscription::create(['endpoint' => push_endpoint($row['endpoint']), 'contentEncoding' => 'aes128gcm', 'keys' => ['p256dh' => $row['public_key'], 'auth' => $row['auth_secret']]]);
    $sender = push_webpush($keys);
    $report = $sender->sendOneNotification($subscription, json_encode(push_payload($event, $row['language'], $row['event_id']), JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
    $code = $report->getResponse()?->getStatusCode() ?? 0;
    return ['success' => $report->isSuccess(), 'expired' => $report->isSubscriptionExpired(), 'retry' => $code === 0 || $code === 429 || $code >= 500, 'error' => 'HTTP_' . $code];
}

// Chaque lot est limité à huit requêtes réseau simultanées.
function push_send_batch(array $rows, array $keys, ?\Psr\Http\Client\ClientInterface $client = null): array
{
    $sender = push_webpush($keys, $client);
    $sender->setReuseVAPIDHeaders(true);
    $byRequest = [];
    $reports = [];
    foreach ($rows as $row) {
        $topic = substr($row['event_id'], 0, 32);
        $key = $row['event_id'] . ':' . $row['subscription_id'];
        try {
            $event = json_decode($row['data'], true, 64, JSON_THROW_ON_ERROR);
            $subscription = \Minishlink\WebPush\Subscription::create(['endpoint' => push_endpoint($row['endpoint']), 'contentEncoding' => 'aes128gcm', 'keys' => ['p256dh' => $row['public_key'], 'auth' => $row['auth_secret']]]);
            $sender->queueNotification($subscription, json_encode(push_payload($event, $row['language'], $row['event_id']), JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), ['topic' => $topic]);
            $byRequest[$row['endpoint'] . ':' . $topic] = $key;
        } catch (Throwable $e) {
            log_exception($e);
            $reports[$key] = ['success' => false, 'expired' => false, 'retry' => false, 'error' => 'INVALID_SUBSCRIPTION'];
        }
    }
    try {
        $sender->flushPooled(static function ($report) use (&$reports, $byRequest): void {
            $request = $report->getRequest();
            $key = $byRequest[$report->getEndpoint() . ':' . $request->getHeaderLine('Topic')] ?? null;
            if ($key === null) {
                return;
            }
            $code = $report->getResponse()?->getStatusCode() ?? 0;
            $reports[$key] = ['success' => $report->isSuccess(), 'expired' => $report->isSubscriptionExpired(), 'retry' => $code === 0 || $code === 429 || $code >= 500, 'error' => 'HTTP_' . $code];
        }, 8, 8);
    } catch (Throwable $e) {
        log_exception($e);
    }
    return $reports;
}

// Le worker CLI et la fin des requêtes admin utilisent la même file transactionnelle.
// Le callback sert aux tests locaux : aucune route HTTP ne permet de le choisir.
function push_process_queue(int $limit = 30, float $seconds = 8, ?callable $send = null): array
{
    $result = ['sent' => 0, 'failed' => 0, 'retried' => 0];
    if (!push_tables_ready() || !push_enabled()) {
        return $result;
    }
    push_library();
    $lock = 'ciel-push:' . substr(hash('sha256', config()['database']['name']), 0, 40);
    if ((int)query('SELECT GET_LOCK(?,0)', [$lock])->fetchColumn() !== 1) {
        return $result;
    }
    $until = microtime(true) + $seconds;
    try {
        $keys = query('SELECT public_key,private_key FROM rc_push_settings WHERE id=1')->fetch();
        query('UPDATE rc_push_queue q JOIN rc_push_events e ON e.id=q.event_id SET q.status=2,q.last_error=? WHERE q.status=0 AND e.created_at<?', ['EXPIRED', time() - 300]);
        $rows = query('SELECT q.event_id,q.subscription_id,q.attempts,e.data,s.endpoint,s.public_key,s.auth_secret,s.language FROM rc_push_queue q JOIN rc_push_events e ON e.id=q.event_id JOIN rc_push_subscriptions s ON s.id=q.subscription_id WHERE q.status=0 AND q.available_at<=? ORDER BY e.created_at,q.event_id LIMIT ' . max(1, min($limit, 500)), [time()])->fetchAll();
        foreach (array_chunk($rows, 8) as $batch) {
            if (microtime(true) >= $until || !push_enabled()) {
                break;
            }
            $pending = [];
            foreach ($batch as $row) {
                if (query('UPDATE rc_push_queue SET attempts=attempts+1 WHERE event_id=? AND subscription_id=? AND status=0', [$row['event_id'], $row['subscription_id']])->rowCount() === 1) {
                    $pending[] = $row;
                }
            }
            $reports = [];
            if (!$send) {
                try {
                    $reports = push_send_batch($pending, $keys);
                } catch (Throwable $e) {
                    log_exception($e);
                }
            }
            foreach ($pending as $row) {
                try {
                    $report = $send ? $send($row, $keys) : ($reports[$row['event_id'] . ':' . $row['subscription_id']] ?? ['success' => false, 'expired' => false, 'retry' => true, 'error' => 'TRANSPORT_ERROR']);
                } catch (Throwable $e) {
                    log_exception($e);
                    $report = ['success' => false, 'expired' => false, 'retry' => true, 'error' => 'TRANSPORT_ERROR'];
                }
                if ($report['expired']) {
                    query('DELETE FROM rc_push_subscriptions WHERE id=?', [$row['subscription_id']]);
                    $result['failed']++;
                } elseif ($report['success']) {
                    query('UPDATE rc_push_queue SET status=1,sent_at=?,last_error=? WHERE event_id=? AND subscription_id=?', [time(), '', $row['event_id'], $row['subscription_id']]);
                    $result['sent']++;
                } elseif ($report['retry'] && (int)$row['attempts'] < 3) {
                    query('UPDATE rc_push_queue SET available_at=?,last_error=? WHERE event_id=? AND subscription_id=?', [time() + 30 * (2 ** (int)$row['attempts']), substr($report['error'], 0, 80), $row['event_id'], $row['subscription_id']]);
                    $result['retried']++;
                } else {
                    query('UPDATE rc_push_queue SET status=2,last_error=? WHERE event_id=? AND subscription_id=?', [substr($report['error'], 0, 80), $row['event_id'], $row['subscription_id']]);
                    $result['failed']++;
                }
            }
        }
        query('DELETE FROM rc_push_events WHERE created_at<?', [time() - 7 * 86400]);
    } finally {
        query('SELECT RELEASE_LOCK(?)', [$lock]);
    }
    return $result;
}

function push_schedule_delivery(): void
{
    if (getenv('CIEL_PUSH_AUTORUN') === '0') {
        return;
    }
    register_shutdown_function(static function (): void {
        ignore_user_abort(true);
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_write_close();
        }
        if (function_exists('fastcgi_finish_request')) {
            fastcgi_finish_request();
        } elseif (function_exists('litespeed_finish_request')) {
            litespeed_finish_request();
        }
        try {
            push_process_queue();
        } catch (Throwable $e) {
            log_exception($e);
        }
    });
}

function handle_push_api(string $path): void
{
    header('X-CIEL-Private: 1');
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if ($path === '/api/push/status' && $method === 'GET') {
        json_response(push_status());
    }
    if ($path === '/api/push/admin') {
        $admin = admin_identity();
        if (!$admin) {
            throw new CupError('UNAUTHORIZED');
        }
        if ($method === 'GET') {
            json_response(push_status(true));
        }
        if ($method === 'POST') {
            $body = json_body();
            check_csrf();
            if (array_diff(array_keys($body), ['action'])) {
                invalid();
            }
            $action = choice($body['action'] ?? null, ['enable', 'disable', 'send']);
            rate_limit('push.admin', 30, 900);
            if ($action === 'enable') {
                push_install();
            } elseif ($action === 'disable' && push_tables_ready()) {
                query('UPDATE rc_push_settings SET enabled=0,updated_at=? WHERE id=1', [now_iso()]);
                query('UPDATE rc_push_queue SET status=3,last_error=? WHERE status=0', ['DISABLED']);
                audit('push.disabled', (int)$admin['id']);
            } elseif ($action === 'send') {
                push_schedule_delivery();
            }
            json_response(push_status(true));
        }
    }
    $allowed = ['/api/push/subscribe', '/api/push/unsubscribe', '/api/push/test'];
    if (in_array($path, $allowed, true) && $method === 'POST') {
        $body = json_body();
        check_csrf();
        if (!push_tables_ready()) {
            throw new CupError('PUSH_DISABLED');
        }
        if ($path === '/api/push/subscribe') {
            if (!push_enabled() || push_runtime_issues() !== []) {
                throw new CupError('PUSH_DISABLED');
            }
            push_subscribe($body);
        }
        if (array_diff(array_keys($body), ['endpoint', 'token'])) {
            invalid();
        }
        if ($path === '/api/push/unsubscribe') {
            $endpoint = push_endpoint($body['endpoint'] ?? null);
            push_token($body['token'] ?? null);
            if (!query('SELECT id FROM rc_push_subscriptions WHERE id=?', [hash('sha256', $endpoint)])->fetchColumn()) {
                json_response(['ok' => true]);
            }
        }
        $subscription = push_owned($body);
        if ($path === '/api/push/unsubscribe') {
            query('DELETE FROM rc_push_subscriptions WHERE id=?', [$subscription['id']]);
            json_response(['ok' => true]);
        }
        if (!push_enabled()) {
            throw new CupError('PUSH_DISABLED');
        }
        rate_limit('push.test.' . $subscription['id'], 5, 3600);
        $id = bin2hex(random_bytes(32));
        $event = ['kind' => 'test', 'matchId' => 'test', 'finished' => false];
        query('INSERT INTO rc_push_events (id,match_id,kind,revision,data,created_at) VALUES (?,?,?,?,?,?)', [$id, 'test', 'test', 0, json_encode($event, JSON_THROW_ON_ERROR), time()]);
        query('INSERT INTO rc_push_queue (event_id,subscription_id,available_at) VALUES (?,?,?)', [$id, $subscription['id'], time()]);
        push_schedule_delivery();
        json_response(['ok' => true]);
    }
    if (in_array($path, array_merge($allowed, ['/api/push/status', '/api/push/admin']), true)) {
        header('Allow: ' . ($path === '/api/push/status' ? 'GET' : ($path === '/api/push/admin' ? 'GET, POST' : 'POST')));
        json_response(['error' => 'METHOD_NOT_ALLOWED'], 405);
    }
    json_response(['error' => 'NOT_FOUND'], 404);
}

<?php

declare(strict_types=1);
if (PHP_SAPI !== 'cli' || getenv('CIEL_ALLOW_DESTRUCTIVE_TESTS') !== '1') {
    exit(1);
}
require __DIR__ . '/../../app/bootstrap.php';
if (config()['database']['name'] !== 'rc_push_feature_test') {
    throw new RuntimeException('Base jetable de test requise.');
}
private_runtime();
push_library();
$count = 0;
function verify_push(bool $value, string $message): void
{
    global $count;
    if (!$value) {
        throw new RuntimeException($message);
    }
    $count++;
}
$keys = query('SELECT public_key,private_key FROM rc_push_settings WHERE id=1')->fetch();
$rows = query('SELECT q.event_id,q.subscription_id,q.attempts,e.data,s.endpoint,s.public_key,s.auth_secret,s.language FROM rc_push_queue q JOIN rc_push_events e ON e.id=q.event_id JOIN rc_push_subscriptions s ON s.id=q.subscription_id ORDER BY e.revision,s.language LIMIT 3')->fetchAll();
verify_push(count($rows) === 3, 'Three language subscriptions are required.');
$history = [];
$mock = new \GuzzleHttp\Handler\MockHandler([new \GuzzleHttp\Psr7\Response(201), new \GuzzleHttp\Psr7\Response(410), new \GuzzleHttp\Psr7\Response(429)]);
$stack = \GuzzleHttp\HandlerStack::create($mock);
$stack->push(\GuzzleHttp\Middleware::history($history));
$client = new \GuzzleHttp\Client(['handler' => $stack, 'allow_redirects' => false, 'http_errors' => false, 'verify' => true]);
$reports = push_send_batch($rows, $keys, $client);
verify_push(count($reports) === 3 && count($history) === 3, 'Every push request must have an associated report.');
verify_push(count(array_filter($reports, fn ($r) => $r['success'])) === 1, 'Accepted response not recorded.');
verify_push(count(array_filter($reports, fn ($r) => $r['expired'])) === 1, 'Expired response not classified.');
verify_push(count(array_filter($reports, fn ($r) => $r['retry'])) === 1, 'Transient response not classified.');
foreach ($history as $item) {
    $request = $item['request'];
    verify_push($request->getHeaderLine('Content-Encoding') === 'aes128gcm', 'Payload must be encrypted with aes128gcm.');
    verify_push(str_starts_with($request->getHeaderLine('Authorization'), 'vapid '), 'VAPID authentication is missing.');
    verify_push($request->getHeaderLine('TTL') === '300', 'Stale notifications must expire.');
    verify_push(strlen((string)$request->getBody()) > 100 && !str_contains((string)$request->getBody(), 'Équipe Alpha'), 'Payload is not encrypted.');
    verify_push(strlen($request->getHeaderLine('Topic')) === 32, 'Delivery topic missing.');
}
$expectedJobs = (int)query('SELECT COUNT(*) FROM rc_push_queue WHERE status=0')->fetchColumn();
verify_push($expectedJobs === 42, 'Every published incident must reach all three subscribed devices.');
$seenLanguages = [];
$sent = push_process_queue(500, 10, function ($row) use (&$seenLanguages) {
    $event = json_decode($row['data'], true, 64, JSON_THROW_ON_ERROR);
    $payload = push_payload($event, $row['language'], $row['event_id']);
    $seenLanguages[$row['language']] = true;
    verify_push(!str_contains(json_encode($payload), 'recordedAt'), 'Private data included.');
    verify_push(str_starts_with($payload['url'], '/') && !str_starts_with($payload['url'], '//'), 'Unsafe notification URL.');
    verify_push(isset($payload['revision']) && in_array($payload['lang'], ['fr', 'ar', 'en'], true), 'Locale or revision missing.');
    return ['success' => true, 'expired' => false, 'retry' => false, 'error' => ''];
});
verify_push($sent['sent'] === $expectedJobs && count($seenLanguages) === 3, 'Published events must be delivered to all three devices.');
$again = push_process_queue(500, 10, function () { throw new RuntimeException('Already sent notification repeated.'); });
verify_push($again['sent'] === 0 && $again['retried'] === 0, 'Already sent events repeated.');
$subscription = $rows[0];
function worker_job(array $subscription, int $created): string
{
    $id = bin2hex(random_bytes(32));
    query('INSERT INTO rc_push_events (id,match_id,kind,revision,data,created_at) VALUES (?,?,?,?,?,?)', [$id, 'test', 'test', 0, json_encode(['kind' => 'test', 'revision' => 0]), $created]);
    query('INSERT INTO rc_push_queue (event_id,subscription_id,available_at) VALUES (?,?,?)', [$id, $subscription['subscription_id'], time()]);
    return $id;
}
$id = worker_job($subscription, time());
for ($i = 0; $i < 4; $i++) {
    query('UPDATE rc_push_queue SET available_at=0 WHERE event_id=?', [$id]);
    push_process_queue(1, 5, fn () => ['success' => false, 'expired' => false, 'retry' => true, 'error' => 'HTTP_503']);
    $row = query('SELECT * FROM rc_push_queue WHERE event_id=?', [$id])->fetch();
    verify_push((int)$row['attempts'] === $i + 1, 'Attempt count incorrect.');
    verify_push((int)$row['status'] === ($i < 3 ? 0 : 2), 'Retry not bounded.');
    if ($i < 3) {
        verify_push((int)$row['available_at'] > time(), 'Retry is not delayed.');
    }
}
$id = worker_job($subscription, time() - 301);
push_process_queue(1, 5, fn () => throw new RuntimeException('An expired event must not be sent.'));
verify_push((int)query('SELECT status FROM rc_push_queue WHERE event_id=?', [$id])->fetchColumn() === 2, 'Expired event remains pending.');
$id = worker_job($subscription, time());
query('UPDATE rc_push_settings SET enabled=0 WHERE id=1');
$report = push_process_queue(1, 5, fn () => throw new RuntimeException('Disabled notifications were sent.'));
verify_push($report['sent'] === 0 && (int)query('SELECT attempts FROM rc_push_queue WHERE event_id=?', [$id])->fetchColumn() === 0, 'Disabled notifications must remain unsent.');
query('UPDATE rc_push_settings SET enabled=1 WHERE id=1');
push_process_queue(1, 5, fn () => ['success' => true, 'expired' => false, 'retry' => false, 'error' => '']);
$temporary = bin2hex(random_bytes(32));
query('INSERT INTO rc_push_subscriptions (id,endpoint,public_key,auth_secret,token_hash,language,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)', [$temporary, 'https://fcm.googleapis.com/fcm/send/expired-test-' . $temporary, $subscription['public_key'], $subscription['auth_secret'], $temporary, 'fr', now_iso(), now_iso()]);
$expired = $subscription;
$expired['subscription_id'] = $temporary;
worker_job($expired, time());
push_process_queue(1, 5, fn () => ['success' => false, 'expired' => true, 'retry' => false, 'error' => 'HTTP_410']);
verify_push(query('SELECT id FROM rc_push_subscriptions WHERE id=?', [$temporary])->fetchColumn() === false, 'Expired subscription was not removed.');
$full = json_decode(file_get_contents(__DIR__ . '/../../database/seed.json'), true, 64, JSON_THROW_ON_ERROR);
$before = $full;
$draft = $full;
$draft['revision'] = 9;
foreach ($draft['matches'] as &$match) {
    $match['validated'] = false;
    $match['livePublished'] = false;
}
unset($match);
verify_push(push_match_changes($before, $draft) === [], 'Unpublished information generated a notification.');
echo $count . " push worker assertions passed (encrypted requests, VAPID, retries, expiry, locales, privacy).\n";

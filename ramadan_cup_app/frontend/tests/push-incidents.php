<?php

declare(strict_types=1);
if (PHP_SAPI !== 'cli') {
    exit(1);
}
require __DIR__ . '/../../app/bootstrap.php';
$count = 0;
function check_incident(bool $condition, string $message): void
{
    global $count;
    if (!$condition) {
        throw new RuntimeException($message);
    }
    $count++;
}
$teams = [
    ['id' => 'a', 'name' => 'Alpha', 'players' => [['id' => 'p1', 'firstName' => 'Même', 'lastName' => 'Nom', 'number' => 2]]],
    ['id' => 'b', 'name' => 'Bravo', 'players' => [['id' => 'p2', 'firstName' => 'Même', 'lastName' => 'Nom', 'number' => 7]]],
];
$event = ['id' => 'e1', 'playerId' => 'p1', 'type' => 'yellow', 'minute' => 12, 'occurredAt' => '2026-11-29T19:00:00.000Z', 'recordedAt' => '2026-11-29T19:01:00.000Z'];
$match = ['id' => 'q1', 'home' => 'a', 'away' => 'b', 'homeScore' => 0, 'awayScore' => 0, 'homePenalties' => null, 'awayPenalties' => null, 'events' => [], 'status' => 'live', 'livePublished' => true, 'validated' => false, 'date' => '2026-11-29T19:00:00.000Z', 'venue' => 'CIEL'];
$before = ['revision' => 1, 'teams' => $teams, 'matches' => [$match]];
$after = $before;
$after['revision'] = 2;
$after['matches'][0]['events'] = [$event, array_merge($event, ['id' => 'e2', 'playerId' => 'p2', 'type' => 'red'])];
$changes = push_match_changes($before, $after);
check_incident(count($changes) === 2, 'Both cards must be published with an unchanged score.');
check_incident($changes[0]['number'] === 2 && $changes[1]['number'] === 7 && $changes[0]['team'] !== $changes[1]['team'], 'Homonyms must remain distinguishable by team and shirt number.');
foreach (['fr', 'en', 'ar'] as $lang) {
    $one = push_payload($changes[0], $lang, str_repeat('a', 64));
    $two = push_payload($changes[1], $lang, str_repeat('b', 64));
    check_incident($one['kind'] === 'score' && $one['incidentKind'] === 'yellow', 'A closed client with the 1.5 service worker must still accept this new incident.');
    check_incident($one['tag'] !== $two['tag'], 'Two incidents in one publication must not replace each other.');
    check_incident(str_contains($one['body'], '12′') && str_contains($one['body'], '#2'), 'Public minute and player number required.');
    check_incident(!str_contains(json_encode($one), 'recordedAt') && !str_contains(json_encode($one), '19:01'), 'Private recording time leaked.');
    check_incident($one['url'] === '/direct?match=q1', 'A notification must open its own match.');
}
$edited = $after;
$edited['revision']++;
$edited['matches'][0]['events'][0]['recordedAt'] = '2026-11-29T20:00:00.000Z';
check_incident(push_match_changes($after, $edited) === [], 'A private recording-time change must not alert.');
$edited['matches'][0]['events'][0]['minute'] = 13;
$change = push_match_changes($after, $edited);
check_incident(count($change) === 1 && $change[0]['kind'] === 'incident_update', 'A corrected public minute must update that incident.');
check_incident(push_payload($change[0], 'fr', str_repeat('c', 64))['tag'] === push_payload($changes[0], 'fr', str_repeat('a', 64))['tag'], 'A correction must replace the same incident.');
$draft = $before;
$draft['matches'][0]['livePublished'] = false;
$first = $after;
check_incident(count(push_match_changes($draft, $first)) === 1 && push_match_changes($draft, $first)[0]['kind'] === 'live', 'First publication must not replay older draft incidents.');
$hidden = $after;
$hidden['matches'][0]['livePublished'] = false;
check_incident(push_match_changes($before, $hidden) === [], 'Draft incidents are private.');
$late = $after;
$late['revision']++;
$late['matches'][0]['events'][] = array_merge($event, ['id' => 'late-goal', 'type' => 'goal']);
check_incident(push_match_changes($after, $late)[0]['kind'] === 'goal', 'Adding a late scorer must alert even without changing the published score.');
$postponed = push_payload(array_merge($changes[0], ['kind' => 'postponed']), 'fr', str_repeat('d', 64));
check_incident($postponed['url'] === '/direct?match=q1' && $postponed['targetUrl'] === '/planning?match=q1', 'Old and new service workers need safe match links.');
echo $count . " incident privacy, identity and notification assertions passed.\n";

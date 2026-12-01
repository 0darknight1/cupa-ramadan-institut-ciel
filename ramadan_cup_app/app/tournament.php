<?php

declare(strict_types=1);
if (PHP_SAPI !== 'cli' && (!defined('CIEL_APP_ROOT') || realpath(CIEL_APP_ROOT) !== __DIR__)) {
    http_response_code(403);
    exit;
}

// Validation des équipes, joueurs, tableaux, règlement et résultats.
function invalid(): void
{
    throw new CupError('INVALID_FIELDS');
}

function text_value(mixed $v, int $min, int $max): string
{
    if (!is_string($v)) {
        invalid();
    }
    $v = trim($v);
    if (str_contains($v, "\0") || preg_match('//u', $v) !== 1) {
        invalid();
    }
    $n = mb_strlen($v);
    if ($n < $min || $n > $max) {
        invalid();
    }
    return $v;
}

function id_value(mixed $v, int $max = 100): string
{
    $s = text_value($v, 1, $max);
    if (!preg_match('/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/D', $s)) {
        invalid();
    }
    return $s;
}

function int_value(mixed $v, int $min, int $max): int
{
    if (!is_int($v) || $v < $min || $v > $max) {
        invalid();
    }
    return $v;
}

function boolean(mixed $v): bool
{
    if (!is_bool($v)) {
        invalid();
    }
    return $v;
}

function choice(mixed $v, array $allowed): string
{
    if (!in_array($v, $allowed, true)) {
        invalid();
    }
    return $v;
}

function list_value(mixed $v, int $min, int $max): array
{
    if (!is_array($v) || !array_is_list($v) || count($v) < $min || count($v) > $max) {
        invalid();
    }
    return $v;
}

function obj(mixed $v, array $keys): array
{
    if (!is_array($v) || array_is_list($v) || array_diff(array_keys($v), $keys) || array_diff($keys, array_keys($v))) {
        invalid();
    }
    return $v;
}

function text3(mixed $v, int $max = 6000): array
{
    $v = obj($v, ['fr', 'ar', 'en']);
    foreach ($v as &$x) {
        $x = text_value($x, 0, $max);
    }
    return $v;
}

function date_value(mixed $v): string
{
    $s = text_value($v, 20, 40);
    if (!preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/D', $s) || strtotime($s) === false) {
        invalid();
    }
    try {
        $d = new DateTimeImmutable($s);
    } catch (Exception) {
        invalid();
    }
    if ($d->format('Y-m-d\TH:i:s') !== substr($s, 0, 19)) {
        invalid();
    }
    return $s;
}

function normalized(string $v): string
{
    $v = Normalizer::normalize($v, Normalizer::FORM_KC);
    if ($v === false) {
        invalid();
    }
    return mb_strtolower(preg_replace('/\s+/u', ' ', trim($v)), 'UTF-8');
}

function player_name(array $p): string
{
    $full = trim(($p['firstName'] ?? '') . ' ' . ($p['lastName'] ?? ''));
    $nick = trim((string)($p['nickname'] ?? ''));
    return $nick !== '' ? $full . ' (« ' . $nick . ' »)' : $full;
}

function roster(mixed $rows): array
{
    $rows = list_value($rows, 1, 40);
    $ids = $numbers = [];
    foreach ($rows as &$p) {
        if (!is_array($p) || array_is_list($p)) {
            invalid();
        }
        $p = array_merge(['nickname' => ''], $p);
        $p = obj($p, ['id', 'firstName', 'lastName', 'nickname', 'number', 'role']);
        $p = [
            'id' => id_value($p['id']),
            'firstName' => text_value($p['firstName'], 1, 80),
            'lastName' => text_value($p['lastName'], 1, 80),
            'nickname' => text_value($p['nickname'], 0, 80),
            'number' => int_value($p['number'], 1, 99),
            'role' => choice($p['role'], ['player', 'goalkeeper']),
        ];
        if (isset($ids[$p['id']]) || isset($numbers[$p['number']])) {
            invalid();
        }
        $ids[$p['id']] = $numbers[$p['number']] = true;
    }
    return $rows;
}

function team_value(mixed $t): array
{
    $t = obj($t, ['id', 'name', 'short', 'color', 'players']);
    $t['id'] = id_value($t['id']);
    $t['name'] = text_value($t['name'], 2, 70);
    $t['short'] = text_value($t['short'], 2, 5);
    if (!is_string($t['color']) || !preg_match('/^#[0-9a-fA-F]{6}$/D', $t['color'])) {
        invalid();
    }
    $t['players'] = roster($t['players']);
    return $t;
}

function safe_image_url(string $url): bool
{
    if ($url === '') {
        return true;
    }
    if (preg_match('~^/assets/uploads/[a-f0-9]{16,40}\.(?:jpg|jpeg|png|webp)$~D', $url)) {
        return true;
    }
    return filter_var($url, FILTER_VALIDATE_URL) !== false && parse_url($url, PHP_URL_SCHEME) === 'https';
}

function history_value(mixed $v): array
{
    $rows = list_value($v, 0, 30);
    $ids = [];
    foreach ($rows as &$r) {
        if (!is_array($r) || array_is_list($r)) {
            invalid();
        }
        $r = array_merge(['champion' => ''], $r);
        $r = obj($r, ['id', 'title', 'text', 'image', 'champion']);
        $r['id'] = id_value($r['id'], 80);
        $r['title'] = text_value($r['title'], 1, 60);
        $r['text'] = text3($r['text']);
        $r['image'] = text_value($r['image'], 0, 500);
        $r['champion'] = text_value($r['champion'], 0, 100);
        if (isset($ids[$r['id']])) {
            invalid();
        }
        $ids[$r['id']] = true;
        if (!safe_image_url($r['image'])) {
            invalid();
        }
    }
    return $rows;
}

function rules_value(mixed $v): array
{
    if (!is_array($v) || array_is_list($v)) {
        invalid();
    }
    $v = array_merge(['updatedAt' => ''], $v);
    $v = obj($v, ['version', 'updatedAt', 'incompleteNotice', 'preamble', 'articles', 'closing']);
    $v['version'] = int_value($v['version'], 1, 10000);
    $v['updatedAt'] = $v['updatedAt'] === '' ? '' : date_value($v['updatedAt']);
    $v['incompleteNotice'] = text3($v['incompleteNotice'], 2000);
    $v['preamble'] = text3($v['preamble'], 12000);
    $v['closing'] = text3($v['closing'], 2000);
    $articles = list_value($v['articles'], 0, 50);
    $ids = [];
    foreach ($articles as &$art) {
        $art = obj($art, ['id', 'number', 'title', 'body']);
        $art['id'] = id_value($art['id'], 80);
        $art['number'] = text_value($art['number'], 1, 20);
        $art['title'] = text3($art['title'], 300);
        $art['body'] = text3($art['body'], 12000);
        if (isset($ids[$art['id']])) {
            invalid();
        }
        $ids[$art['id']] = true;
    }
    unset($art);
    $v['articles'] = $articles;
    return $v;
}

function settings_value(mixed $s, ?array $existing = null): array
{
    if (!is_array($s) || array_is_list($s)) {
        invalid();
    }
    if (!array_key_exists('rules', $s)) {
        $s['rules'] = $existing['rules'] ?? default_rules();
    }
    $s = obj($s, ['edition', 'registrationOpen', 'registrationClose', 'registrationEnabled', 'demo', 'email', 'phone', 'address', 'intro', 'history', 'rules']);
    $s['edition'] = text_value($s['edition'], 1, 40);
    $s['registrationOpen'] = date_value($s['registrationOpen']);
    $s['registrationClose'] = date_value($s['registrationClose']);
    if (strtotime($s['registrationOpen']) >= strtotime($s['registrationClose'])) {
        invalid();
    }
    // Public registrations are permanently disabled in v2.0.0+.
    $s['registrationEnabled'] = false;
    $s['demo'] = boolean($s['demo']);
    $s['email'] = text_value($s['email'], 0, 180);
    if ($s['email'] !== '' && !filter_var($s['email'], FILTER_VALIDATE_EMAIL)) {
        invalid();
    }
    $s['phone'] = text_value($s['phone'], 0, 40);
    $s['address'] = text3($s['address']);
    $s['intro'] = text3($s['intro']);
    $s['history'] = history_value($s['history']);
    $s['rules'] = rules_value($s['rules']);
    return $s;
}

function match_value(mixed $m): array
{
    $m = is_array($m) ? array_merge(['livePublished' => false, 'liveUpdatedAt' => null, 'phase' => '', 'liveMinute' => null, 'bye' => false], $m) : $m;
    $m = obj($m, ['livePublished', 'liveUpdatedAt', 'phase', 'liveMinute', 'bye', 'id', 'round', 'position', 'home', 'away', 'sourceHome', 'sourceAway', 'date', 'venue', 'status', 'homeScore', 'awayScore', 'homePenalties', 'awayPenalties', 'events', 'validated', 'winnerId']);
    $m['livePublished'] = boolean($m['livePublished']);
    if ($m['liveUpdatedAt'] !== null) {
        $m['liveUpdatedAt'] = date_value($m['liveUpdatedAt']);
    }
    $m['phase'] = choice($m['phase'], ['', 'first_half', 'half_time', 'second_half', 'extra_time', 'penalties']);
    $m['liveMinute'] = $m['liveMinute'] === null ? null : int_value($m['liveMinute'], 0, 150);
    $m['bye'] = boolean($m['bye']);

    $m['id'] = id_value($m['id']);
    $m['round'] = int_value($m['round'], 0, 7);
    $m['position'] = int_value($m['position'], 0, 128);
    foreach (['home', 'away', 'sourceHome', 'sourceAway', 'winnerId'] as $k) {
        if ($m[$k] !== null) {
            $m[$k] = id_value($m[$k]);
        }
    }

    $m['date'] = date_value($m['date']);
    $m['venue'] = text_value($m['venue'], 1, 100);
    $m['status'] = choice($m['status'], ['scheduled', 'live', 'finished', 'postponed', 'cancelled']);
    $m['validated'] = boolean($m['validated']);
    foreach (['homeScore', 'awayScore', 'homePenalties', 'awayPenalties'] as $k) {
        if ($m[$k] !== null) {
            $m[$k] = int_value($m[$k], 0, 99);
        }
    }

    $m['events'] = array_map('event_value', list_value($m['events'], 0, 300));
    return $m;
}

function find_by_id(array $rows, ?string $id): ?array
{
    foreach ($rows as $r) {
        if ($r['id'] === $id) {
            return $r;
        }
    }
    return null;
}

function put_by_id(array &$rows, array $item): void
{
    foreach ($rows as $i => $r) {
        if ($r['id'] === $item['id']) {
            $rows[$i] = $item;
            return;
        }
    }
    $rows[] = $item;
}

function all_players(array $c): array
{
    return array_merge([], ...array_column($c['teams'], 'players'));
}

function registration_open(array $c): bool
{
    return false;
}

function expected_winner(array $m): ?string
{
    if (!empty($m['bye'])) {
        return $m['home'] ?: $m['away'];
    }
    if ($m['homeScore'] === null || $m['awayScore'] === null) {
        return null;
    }

    if ($m['homeScore'] > $m['awayScore']) {
        return $m['home'];
    }
    if ($m['awayScore'] > $m['homeScore']) {
        return $m['away'];
    }

    if ($m['homePenalties'] !== null && $m['awayPenalties'] !== null) {
        if ($m['homePenalties'] > $m['awayPenalties']) {
            return $m['home'];
        }
        if ($m['awayPenalties'] > $m['homePenalties']) {
            return $m['away'];
        }
    }
    return null;
}

function count_side_goals(array $events, array $ownPlayerIds, array $opponentPlayerIds): int
{
    $goals = 0;
    foreach ($events as $e) {
        if (in_array($e['type'], ['goal', 'penalty_goal'], true) && in_array($e['playerId'], $ownPlayerIds, true)) {
            $goals++;
        } elseif ($e['type'] === 'own_goal' && in_array($e['playerId'], $opponentPlayerIds, true)) {
            $goals++;
        }
    }
    return $goals;
}

function validate_result(array $c, array $m): void
{
    if (!empty($m['bye'])) {
        if (!$m['home'] && !$m['away']) {
            throw new CupError('Au moins une équipe doit être définie pour une exemption.');
        }
        return;
    }

    if (!$m['home'] || !$m['away'] || $m['home'] === $m['away']) {
        throw new CupError('Les deux équipes doivent être définies.');
    }

    if ($m['homeScore'] === null || $m['awayScore'] === null) {
        throw new CupError('Saisissez le score des deux équipes.');
    }

    if ($m['status'] !== 'finished') {
        throw new CupError('Le match doit être terminé pour valider son résultat.');
    }

    $home = find_by_id($c['teams'], $m['home']);
    $away = find_by_id($c['teams'], $m['away']);
    $homeIds = array_column($home['players'], 'id');
    $awayIds = array_column($away['players'], 'id');
    $ids = array_merge($homeIds, $awayIds);
    foreach ($m['events'] as $e) {
        if (!in_array($e['playerId'], $ids, true)) {
            throw new CupError('Un événement concerne un joueur hors de cette rencontre.');
        }
    }

    $homeGoals = count_side_goals($m['events'], $homeIds, $awayIds);
    $awayGoals = count_side_goals($m['events'], $awayIds, $homeIds);
    if ($homeGoals !== $m['homeScore'] || $awayGoals !== $m['awayScore']) {
        throw new CupError('Le nombre de buts par joueur (incluant CSC et pénaltys) doit correspondre au score.');
    }

    if (($m['homePenalties'] === null) !== ($m['awayPenalties'] === null)) {
        throw new CupError('Complétez les deux scores des tirs au but.');
    }

    if ($m['homeScore'] !== $m['awayScore'] && $m['homePenalties'] !== null) {
        throw new CupError('Les tirs au but ne concernent que les scores à égalité.');
    }

    if ($m['homePenalties'] !== null && $m['homePenalties'] === $m['awayPenalties']) {
        throw new CupError('Les tirs au but doivent départager les équipes.');
    }
}

function descendants(array $c, string $id, array $visited = []): array
{
    if (isset($visited[$id])) {
        throw new CupError('Source de rencontre cyclique.');
    }
    $visited[$id] = true;
    $out = [];
    foreach ($c['matches'] as $m) {
        if ($m['sourceHome'] === $id || $m['sourceAway'] === $id) {
            $out[] = $m['id'];
            $out = array_merge($out, descendants($c, $m['id'], $visited));
        }
    }
    return array_values(array_unique($out));
}

function reset_following(array &$c, string $id): void
{
    $affected = descendants($c, $id);
    $c['bracketPublished'] = false;
    foreach ($c['matches'] as &$m) {
        if (in_array($m['id'], $affected, true)) {
            if ($m['sourceHome'] === $id || in_array($m['sourceHome'], $affected, true)) {
                $m['home'] = null;
            }
            if ($m['sourceAway'] === $id || in_array($m['sourceAway'], $affected, true)) {
                $m['away'] = null;
            }
            $m['winnerId'] = null;
            $m['validated'] = false;
            $m['status'] = 'scheduled';
            $m['phase'] = '';
            $m['liveMinute'] = null;
            $m['homeScore'] = $m['awayScore'] = $m['homePenalties'] = $m['awayPenalties'] = null;
            $m['events'] = [];
        }
    }
}

function confirm_winner(array &$c, string $id, string $winner, bool $review): void
{
    $m = find_by_id($c['matches'], $id);
    if (!$m) {
        throw new CupError('Match introuvable.');
    }
    if (!$m['validated']) {
        throw new CupError('Validez le résultat avant de confirmer le vainqueur.');
    }

    if (!in_array($winner, [$m['home'], $m['away']], true) || expected_winner($m) !== $winner) {
        throw new CupError('Le vainqueur doit correspondre au score ou aux tirs au but.');
    }

    if ($m['winnerId'] && $m['winnerId'] !== $winner) {
        if (!$review) {
            throw new CupError('DOWNSTREAM_REVIEW_REQUIRED');
        }
        reset_following($c, $id);
    }

    foreach ($c['matches'] as &$next) {
        if ($next['id'] === $id) {
            $next['winnerId'] = $winner;
        }
        if ($next['sourceHome'] === $id) {
            $next['home'] = $winner;
        }
        if ($next['sourceAway'] === $id) {
            $next['away'] = $winner;
        }
    }
}

function round_labels_for_slots(int $slots): array
{
    $map = [
        128 => ['fr' => '64es de finale', 'en' => 'Round of 128', 'ar' => 'دور الـ 128'],
        64 => ['fr' => '32es de finale', 'en' => 'Round of 64', 'ar' => 'دور الـ 64'],
        32 => ['fr' => '16es de finale', 'en' => 'Round of 32', 'ar' => 'دور الـ 32'],
        16 => ['fr' => 'Huitièmes de finale', 'en' => 'Round of 16', 'ar' => 'ثمن النهائي'],
        8 => ['fr' => 'Quarts de finale', 'en' => 'Quarter-finals', 'ar' => 'ربع النهائي'],
        4 => ['fr' => 'Demi-finales', 'en' => 'Semi-finals', 'ar' => 'نصف النهائي'],
        2 => ['fr' => 'Finale', 'en' => 'Final', 'ar' => 'النهائي'],
    ];
    return $map[$slots] ?? ['fr' => 'Tour préliminaire', 'en' => 'Preliminary round', 'ar' => 'الدور التمهيدي'];
}

/**
 * Generate a complete knockout bracket for 2..128 participants (powers of 2 or arbitrary counts via BYEs).
 */
function build_knockout_bracket(int $participants, array $orderedTeamIds, string $startDateIso, string $venue): array
{
    if ($participants < 2 || $participants > 128) {
        throw new CupError('Le nombre d’équipes doit être compris entre 2 et 128.');
    }

    $size = 2;
    while ($size < $participants) {
        $size *= 2;
    }

    $roundsCount = (int)round(log($size, 2));
    $byeCount = $size - $participants;
    $rounds = [];
    for ($r = 0; $r < $roundsCount; $r++) {
        $slots = (int)($size / (2 ** $r));
        if ($r === 0 && $byeCount > 0) {
            $rounds[] = ['fr' => 'Tour préliminaire', 'en' => 'Preliminary round', 'ar' => 'الدور التمهيدي'];
        } else {
            $rounds[] = round_labels_for_slots($slots);
        }
    }

    $baseTs = strtotime($startDateIso) ?: time();
    $matches = [];
    $idsByRound = [];

    for ($r = 0; $r < $roundsCount; $r++) {
        $matchCount = (int)($size / (2 ** ($r + 1)));
        $idsByRound[$r] = [];
        for ($p = 0; $p < $matchCount; $p++) {
            $id = 'r' . ($r + 1) . 'm' . ($p + 1);
            $idsByRound[$r][$p] = $id;
            $sourceHome = $r > 0 ? $idsByRound[$r - 1][$p * 2] : null;
            $sourceAway = $r > 0 ? $idsByRound[$r - 1][$p * 2 + 1] : null;
            $home = null;
            $away = null;
            $bye = false;
            $status = 'scheduled';
            $validated = false;
            $winnerId = null;

            if ($r === 0) {
                // Always reserve exact BYE slots when participants is not a power of 2 (e.g. 38 -> 26 BYEs + 6 prelim matches)
                if ($p < $byeCount) {
                    $bye = true;
                    if (count($orderedTeamIds) > 0) {
                        $home = $orderedTeamIds[$p] ?? null;
                        if ($home !== null) {
                            $status = 'finished';
                            $validated = true;
                            $winnerId = $home;
                        }
                    }
                } elseif (count($orderedTeamIds) > 0) {
                    $pairIndex = $p - $byeCount;
                    $teamOffset = $byeCount + $pairIndex * 2;
                    $home = $orderedTeamIds[$teamOffset] ?? null;
                    $away = $orderedTeamIds[$teamOffset + 1] ?? null;
                }
            }

            $matchTs = $baseTs + ($r * 2 * 86400) + ($p * 3600);
            $matches[] = [
                'id' => $id,
                'round' => $r,
                'position' => $p,
                'home' => $home,
                'away' => $away,
                'sourceHome' => $sourceHome,
                'sourceAway' => $sourceAway,
                'date' => gmdate('Y-m-d\TH:i:s.000\Z', $matchTs),
                'venue' => $venue,
                'status' => $status,
                'phase' => '',
                'liveMinute' => null,
                'bye' => $bye,
                'homeScore' => null,
                'awayScore' => null,
                'homePenalties' => null,
                'awayPenalties' => null,
                'events' => [],
                'validated' => $validated,
                'winnerId' => $winnerId,
                'livePublished' => false,
                'liveUpdatedAt' => null,
            ];
        }
    }

    // Propagate round-0 BYE winners directly into round 1 slots
    $byId = [];
    foreach ($matches as $m) {
        $byId[$m['id']] = $m;
    }
    foreach ($matches as &$m) {
        if ($m['sourceHome'] && !empty($byId[$m['sourceHome']]['winnerId'])) {
            $m['home'] = $byId[$m['sourceHome']]['winnerId'];
        }
        if ($m['sourceAway'] && !empty($byId[$m['sourceAway']]['winnerId'])) {
            $m['away'] = $byId[$m['sourceAway']]['winnerId'];
        }
    }
    unset($m);

    return ['rounds' => $rounds, 'matches' => $matches];
}

// Normalisation rétrocompatible de rc_state (v1.x -> v2.0 sans migration destructive).
function normalize_loaded_cup(array &$cup): void
{
    if (!isset($cup['settings']) || !is_array($cup['settings'])) {
        $cup['settings'] = [];
    }
    $cup['settings']['registrationEnabled'] = false;
    if (!isset($cup['settings']['rules']) || !is_array($cup['settings']['rules'])) {
        $cup['settings']['rules'] = default_rules();
    }
    if (!isset($cup['settings']['history']) || !is_array($cup['settings']['history'])) {
        $cup['settings']['history'] = [];
    }
    foreach ($cup['settings']['history'] as &$h) {
        if (!isset($h['champion'])) {
            $h['champion'] = '';
        }
    }
    unset($h);

    if (!isset($cup['awards']) || !is_array($cup['awards'])) {
        $cup['awards'] = ['goalkeeper' => '', 'mvp' => '', 'team' => '', 'bestScorer' => ''];
    } elseif (!array_key_exists('bestScorer', $cup['awards'])) {
        $cup['awards']['bestScorer'] = '';
    }

    if (!isset($cup['editionsArchive']) || !is_array($cup['editionsArchive'])) {
        $cup['editionsArchive'] = [];
    }

    if (!isset($cup['teams']) || !is_array($cup['teams'])) {
        $cup['teams'] = [];
    }
    foreach ($cup['teams'] as &$team) {
        foreach ($team['players'] as &$player) {
            if (!array_key_exists('nickname', $player)) {
                $player['nickname'] = '';
            }
        }
        unset($player);
    }
    unset($team);

    normalize_loaded_events($cup);
}

// Buts, cartons, blessures, remplacements, pénaltys, heures et publication du direct.
function normalize_loaded_events(array &$cup): void
{
    foreach ($cup['matches'] as &$match) {
        $match['livePublished'] = ($match['livePublished'] ?? false) === true && $match['status'] === 'live' && !$match['validated'];
        $match['liveUpdatedAt'] = $match['liveUpdatedAt'] ?? null;
        $match['phase'] = $match['phase'] ?? '';
        $match['liveMinute'] = $match['liveMinute'] ?? null;
        $match['bye'] = ($match['bye'] ?? false) === true;
        foreach ($match['events'] as $i => &$event) {
            $event['id'] = $event['id'] ?? 'legacy-' . substr(hash('sha256', $match['id'] . ':' . $i . ':' . json_encode($event, JSON_THROW_ON_ERROR)), 0, 24);
            $event['minute'] = $event['minute'] ?? null;
            $event['occurredAt'] = $event['occurredAt'] ?? null;
            $event['recordedAt'] = $event['recordedAt'] ?? null;
        }
        unset($event);
    }
    unset($match);
}

function event_value(mixed $e): array
{
    if (!is_array($e) || array_is_list($e) || array_diff(array_keys($e), ['id', 'playerId', 'type', 'minute', 'occurredAt', 'recordedAt', 'occurredLocal']) || !isset($e['playerId'], $e['type'])) {
        invalid();
    }

    $allowedTypes = ['goal', 'own_goal', 'yellow', 'red', 'injury', 'substitution', 'penalty_goal', 'penalty_miss'];
    $out = [
        'id' => isset($e['id']) ? id_value($e['id']) : null,
        'playerId' => id_value($e['playerId']),
        'type' => choice($e['type'], $allowedTypes),
        'minute' => isset($e['minute']) ? int_value($e['minute'], 0, 150) : null,
        'occurredAt' => isset($e['occurredAt']) ? date_value($e['occurredAt']) : null,
        'recordedAt' => isset($e['recordedAt']) ? date_value($e['recordedAt']) : null,
    ];
    if (array_key_exists('occurredLocal', $e)) {
        $out['occurredLocal'] = $e['occurredLocal'] === null ? null : text_value($e['occurredLocal'], 0, 19);
    }

    return $out;
}

function casablanca_event_time(string $value): string
{
    if (!preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/D', $value)) {
        throw new CupError('INVALID_EVENT_TIME');
    }

    $format = strlen($value) === 19 ? 'Y-m-d\TH:i:s' : 'Y-m-d\TH:i';
    $d = DateTimeImmutable::createFromFormat('!' . $format, $value, new DateTimeZone('Africa/Casablanca'));
    if (!$d || $d->format($format) !== $value) {
        throw new CupError('INVALID_EVENT_TIME');
    }

    return $d->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s.000\Z');
}

function prepare_match_events(array $cup, array &$match, ?array $old): void
{
    $now = now_iso();
    $ids = [];
    $foreign = [];
    $participants = [];
    foreach ($cup['matches'] as $other) {
        if ($other['id'] !== $match['id']) {
            foreach ($other['events'] as $event) {
                if (isset($event['id'])) {
                    $foreign[$event['id']] = true;
                }
            }
        }
    }

    foreach ($cup['teams'] as $team) {
        if (in_array($team['id'], [$match['home'], $match['away']], true)) {
            foreach ($team['players'] as $player) {
                $participants[$player['id']] = true;
            }
        }
    }

    foreach ($match['events'] as &$event) {
        $id = $event['id'] ?? uuid();
        if (isset($ids[$id]) || isset($foreign[$id])) {
            throw new CupError('INVALID_FIELDS');
        }
        $ids[$id] = true;
        if (!isset($participants[$event['playerId']])) {
            throw new CupError('PLAYER_NOT_IN_MATCH');
        }

        $previous = $old ? find_by_id($old['events'], $id) : null;
        if (!empty($event['occurredLocal'])) {
            $occurred = casablanca_event_time($event['occurredLocal']);
        } elseif ($event['occurredAt'] !== null) {
            $occurred = $event['occurredAt'];
        } elseif ($previous) {
            $occurred = $previous['occurredAt'] ?? null;
        } else {
            $occurred = $now;
        }

        // Creation time is server-owned; manual edits and client-supplied timestamps cannot change it.
        $event = [
            'id' => $id,
            'playerId' => $event['playerId'],
            'type' => $event['type'],
            'minute' => $event['minute'],
            'occurredAt' => $occurred,
            'recordedAt' => $previous ? ($previous['recordedAt'] ?? null) : $now,
        ];
    }
    unset($event);
}

function validate_live_score(array $cup, array $match): void
{
    if ($match['status'] !== 'live' || !$match['home'] || !$match['away'] || $match['home'] === $match['away']) {
        throw new CupError('LIVE_TEAMS_REQUIRED');
    }

    if ($match['homeScore'] === null || $match['awayScore'] === null) {
        throw new CupError('LIVE_SCORE_REQUIRED');
    }

    if (($match['phase'] ?? '') !== 'penalties' && ($match['homePenalties'] !== null || $match['awayPenalties'] !== null)) {
        throw new CupError('LIVE_PENALTIES_NOT_ALLOWED');
    }

    $home = find_by_id($cup['teams'], $match['home']);
    $away = find_by_id($cup['teams'], $match['away']);
    $homeIds = array_column($home['players'], 'id');
    $awayIds = array_column($away['players'], 'id');
    if (count_side_goals($match['events'], $homeIds, $awayIds) > $match['homeScore'] || count_side_goals($match['events'], $awayIds, $homeIds) > $match['awayScore']) {
        throw new CupError('LIVE_GOALS_EXCEED_SCORE');
    }
}

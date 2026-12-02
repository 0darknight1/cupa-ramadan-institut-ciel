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
    if (!array_key_exists('lineupSize', $s)) {
        $s['lineupSize'] = $existing['lineupSize'] ?? 6;
    }
    $s = obj($s, ['edition', 'registrationOpen', 'registrationClose', 'registrationEnabled', 'demo', 'email', 'phone', 'address', 'intro', 'history', 'rules', 'lineupSize']);
    $s['lineupSize'] = int_value($s['lineupSize'], 1, 15);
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

function default_match_timing(?array $m = null): array
{
    $status = $m['status'] ?? 'scheduled';
    $phase = $m['phase'] ?? '';
    $periodState = 'scheduled';
    if ($status === 'finished' || !empty($m['validated'])) {
        $periodState = 'finished';
    } elseif ($status === 'live') {
        $periodState = in_array($phase, ['first_half', 'half_time', 'second_half'], true) ? $phase : 'first_half';
    }
    return [
        'regulationMinutes' => 40,
        'firstHalfMinutes' => 20,
        'secondHalfMinutes' => 20,
        'firstHalfAddedMinutes' => 0,
        'secondHalfAddedMinutes' => 0,
        'periodState' => $periodState,
        'running' => false,
        'periodStartedAt' => null,
        'periodElapsedSec' => 0,
        'firstHalfFinalSec' => 0,
        'secondHalfFinalSec' => 0,
    ];
}

function validate_positive_minutes(mixed $raw, string $label): int
{
    if ($raw === null || (is_string($raw) && trim($raw) === '')) {
        throw new CupError("Veuillez saisir $label.");
    }
    if (is_bool($raw) || is_float($raw)) {
        throw new CupError("$label doit être un nombre entier de minutes.");
    }
    if (is_string($raw)) {
        $s = trim($raw);
        if (str_contains($s, '.') || str_contains($s, ',') || !preg_match('/^-?\d+$/D', $s)) {
            throw new CupError("$label doit être un nombre entier de minutes.");
        }
        $v = (int)$s;
    } elseif (is_int($raw)) {
        $v = $raw;
    } else {
        throw new CupError("$label doit être un nombre entier de minutes.");
    }
    if ($v <= 0) {
        throw new CupError("$label doit être strictement supérieure à 0 minute.");
    }
    if ($v > 180) {
        throw new CupError("$label ne peut pas dépasser 180 minutes.");
    }
    return $v;
}

function validate_match_duration(mixed $regRaw, mixed $h1Raw, mixed $h2Raw): array
{
    $reg = validate_positive_minutes($regRaw, 'La durée réglementaire totale');
    $h1 = validate_positive_minutes($h1Raw, 'La durée de la première mi-temps');
    $h2 = validate_positive_minutes($h2Raw, 'La durée de la deuxième mi-temps');
    if ($reg !== $h1 + $h2) {
        throw new CupError('La durée réglementaire totale doit être égale à la somme de la première et de la deuxième mi-temps.');
    }
    return [
        'regulationMinutes' => $reg,
        'firstHalfMinutes' => $h1,
        'secondHalfMinutes' => $h2,
    ];
}

function timing_value(mixed $t, ?array $matchContext = null): array
{
    $base = default_match_timing($matchContext);
    if ($t === null) {
        return $base;
    }
    if (!is_array($t) || array_is_list($t)) {
        invalid();
    }
    $t = array_merge($base, $t);
    $t = obj($t, [
        'regulationMinutes',
        'firstHalfMinutes',
        'secondHalfMinutes',
        'firstHalfAddedMinutes',
        'secondHalfAddedMinutes',
        'periodState',
        'running',
        'periodStartedAt',
        'periodElapsedSec',
        'firstHalfFinalSec',
        'secondHalfFinalSec',
    ]);
    $dur = validate_match_duration($t['regulationMinutes'], $t['firstHalfMinutes'], $t['secondHalfMinutes']);
    $t['regulationMinutes'] = $dur['regulationMinutes'];
    $t['firstHalfMinutes'] = $dur['firstHalfMinutes'];
    $t['secondHalfMinutes'] = $dur['secondHalfMinutes'];
    $t['firstHalfAddedMinutes'] = int_value($t['firstHalfAddedMinutes'], 0, 30);
    $t['secondHalfAddedMinutes'] = int_value($t['secondHalfAddedMinutes'], 0, 30);
    $t['periodState'] = choice($t['periodState'], ['scheduled', 'first_half', 'half_time', 'second_half', 'finished']);
    $t['running'] = boolean($t['running']);
    $t['periodStartedAt'] = $t['periodStartedAt'] === null ? null : date_value($t['periodStartedAt']);
    $t['periodElapsedSec'] = int_value($t['periodElapsedSec'], 0, 86400);
    $t['firstHalfFinalSec'] = int_value($t['firstHalfFinalSec'], 0, 86400);
    $t['secondHalfFinalSec'] = int_value($t['secondHalfFinalSec'], 0, 86400);
    if (!$t['running']) {
        $t['periodStartedAt'] = null;
    }
    return $t;
}

function current_period_elapsed_sec(array $timing, ?int $nowSec = null): int
{
    $base = (int)($timing['periodElapsedSec'] ?? 0);
    if (!empty($timing['running']) && !empty($timing['periodStartedAt'])) {
        $startedTs = strtotime((string)$timing['periodStartedAt']);
        $now = $nowSec ?? time();
        if ($startedTs !== false && $now > $startedTs) {
            return $base + ($now - $startedTs);
        }
    }
    return $base;
}

function apply_match_clock_command(array &$c, string $matchId, string $command, array $raw): void
{
    $idx = null;
    foreach ($c['matches'] as $i => $row) {
        if ($row['id'] === $matchId) {
            $idx = $i;
            break;
        }
    }
    if ($idx === null) {
        throw new CupError('Match introuvable.');
    }
    $m = &$c['matches'][$idx];
    if (!empty($m['bye'])) {
        throw new CupError('Le chronomètre ne s’applique pas à une exemption.');
    }
    if (!empty($m['validated'])) {
        throw new CupError('Ce match est déjà validé. Rouvrez-le d’abord si une correction est nécessaire.');
    }
    $t = timing_value($m['timing'] ?? null, $m);
    $nowIso = now_iso();
    $nowSec = time();

    switch ($command) {
        case 'configureDuration':
            if ($t['periodState'] !== 'scheduled' || in_array($m['status'], ['live', 'finished'], true)) {
                throw new CupError('Impossible de modifier la durée réglementaire une fois le match commencé.');
            }
            $dur = validate_match_duration(
                $raw['regulationMinutes'] ?? null,
                $raw['firstHalfMinutes'] ?? null,
                $raw['secondHalfMinutes'] ?? null
            );
            $t['regulationMinutes'] = $dur['regulationMinutes'];
            $t['firstHalfMinutes'] = $dur['firstHalfMinutes'];
            $t['secondHalfMinutes'] = $dur['secondHalfMinutes'];
            break;

        case 'setAddedTime':
            $half = int_value($raw['half'] ?? null, 1, 2);
            $minsRaw = $raw['minutes'] ?? null;
            if ($minsRaw === null || (is_string($minsRaw) && trim($minsRaw) === '')) {
                throw new CupError('Veuillez saisir le temps additionnel en minutes (0 ou plus).');
            }
            if (is_float($minsRaw) || (is_string($minsRaw) && (str_contains($minsRaw, '.') || str_contains($minsRaw, ',')))) {
                throw new CupError('Le temps additionnel doit être un nombre entier de minutes.');
            }
            $mins = is_string($minsRaw) && preg_match('/^-?\d+$/D', trim($minsRaw)) ? (int)trim($minsRaw) : (is_int($minsRaw) ? $minsRaw : -1);
            if ($mins < 0 || $mins > 30) {
                throw new CupError('Le temps additionnel doit être compris entre 0 et 30 minutes.');
            }
            if ($half === 1) {
                if (!in_array($t['periodState'], ['scheduled', 'first_half'], true)) {
                    throw new CupError('Le temps additionnel de la première mi-temps ne peut plus être modifié après sa fin.');
                }
                $t['firstHalfAddedMinutes'] = $mins;
            } else {
                if (!in_array($t['periodState'], ['scheduled', 'first_half', 'half_time', 'second_half'], true)) {
                    throw new CupError('Le temps additionnel de la deuxième mi-temps ne peut plus être modifié après la fin du match.');
                }
                $t['secondHalfAddedMinutes'] = $mins;
            }
            if ($m['status'] === 'live' && $m['livePublished']) {
                $m['liveUpdatedAt'] = $nowIso;
            }
            break;

        case 'startFirstHalf':
            if (!$m['home'] || !$m['away']) {
                throw new CupError('Les deux équipes doivent être définies avant de démarrer le match.');
            }
            if ($t['periodState'] !== 'scheduled') {
                throw new CupError('La première mi-temps a déjà été démarrée ou terminée.');
            }
            $t['periodState'] = 'first_half';
            $t['running'] = true;
            $t['periodElapsedSec'] = 0;
            $t['periodStartedAt'] = $nowIso;
            $t['firstHalfFinalSec'] = 0;
            $m['status'] = 'live';
            $m['phase'] = 'first_half';
            $m['livePublished'] = true;
            $m['liveUpdatedAt'] = $nowIso;
            $m['homeScore'] ??= 0;
            $m['awayScore'] ??= 0;
            $m['liveMinute'] = 0;
            break;

        case 'pause':
            if (!in_array($t['periodState'], ['first_half', 'second_half'], true)) {
                throw new CupError('Aucune période active à mettre en pause.');
            }
            if (!$t['running']) {
                throw new CupError('Le chronomètre est déjà en pause.');
            }
            $elapsed = current_period_elapsed_sec($t, $nowSec);
            $t['periodElapsedSec'] = $elapsed;
            $t['running'] = false;
            $t['periodStartedAt'] = null;
            $displaySec = $t['periodState'] === 'second_half' ? ($t['firstHalfMinutes'] * 60 + $elapsed) : $elapsed;
            $m['liveMinute'] = intdiv($displaySec, 60);
            $m['liveUpdatedAt'] = $nowIso;
            break;

        case 'resume':
            if (!in_array($t['periodState'], ['first_half', 'second_half'], true)) {
                throw new CupError('Aucune période active à reprendre.');
            }
            if ($t['running']) {
                throw new CupError('Le chronomètre est déjà en cours.');
            }
            $t['running'] = true;
            $t['periodStartedAt'] = $nowIso;
            $m['status'] = 'live';
            $m['livePublished'] = true;
            $m['liveUpdatedAt'] = $nowIso;
            break;

        case 'endFirstHalf':
            if ($t['periodState'] !== 'first_half') {
                throw new CupError('La première mi-temps doit être en cours pour être terminée.');
            }
            $t['firstHalfFinalSec'] = current_period_elapsed_sec($t, $nowSec);
            $t['periodElapsedSec'] = 0;
            $t['running'] = false;
            $t['periodStartedAt'] = null;
            $t['periodState'] = 'half_time';
            $m['status'] = 'live';
            $m['phase'] = 'half_time';
            $m['livePublished'] = true;
            $m['liveMinute'] = $t['firstHalfMinutes'];
            $m['liveUpdatedAt'] = $nowIso;
            break;

        case 'startSecondHalf':
            if ($t['periodState'] !== 'half_time') {
                throw new CupError('Terminez d’abord la première mi-temps avant de démarrer la deuxième mi-temps.');
            }
            $t['periodState'] = 'second_half';
            $t['running'] = true;
            $t['periodElapsedSec'] = 0;
            $t['periodStartedAt'] = $nowIso;
            $t['secondHalfFinalSec'] = 0;
            $m['status'] = 'live';
            $m['phase'] = 'second_half';
            $m['livePublished'] = true;
            $m['liveMinute'] = $t['firstHalfMinutes'];
            $m['liveUpdatedAt'] = $nowIso;
            break;

        case 'endSecondHalf':
            if ($t['periodState'] !== 'second_half') {
                throw new CupError('La deuxième mi-temps doit être en cours pour être terminée.');
            }
            $t['secondHalfFinalSec'] = current_period_elapsed_sec($t, $nowSec);
            $t['periodElapsedSec'] = 0;
            $t['running'] = false;
            $t['periodStartedAt'] = null;
            $t['periodState'] = 'finished';
            $m['status'] = 'finished';
            $m['phase'] = '';
            $m['livePublished'] = false;
            $m['liveMinute'] = $t['regulationMinutes'];
            $m['liveUpdatedAt'] = $nowIso;
            // Important: do NOT automatically validate or declare a winner!
            break;

        default:
            throw new CupError('Commande de chronomètre inconnue.');
    }

    $m['timing'] = $t;
    unset($m);
}

function default_team_lineup(): array
{
    return [
        'starters' => [],
        'initialBench' => [],
        'onField' => [],
        'bench' => [],
        'validated' => false,
    ];
}

function default_match_lineups(int $fieldSize = 6): array
{
    $size = max(1, min(15, $fieldSize));
    return [
        'fieldSize' => $size,
        'home' => default_team_lineup(),
        'away' => default_team_lineup(),
    ];
}

function id_list_unique(mixed $raw): array
{
    $rows = list_value($raw, 0, 40);
    $out = [];
    $seen = [];
    foreach ($rows as $item) {
        $id = id_value($item);
        if (isset($seen[$id])) {
            throw new CupError('Un joueur ne peut pas apparaître en double dans la composition.');
        }
        $seen[$id] = true;
        $out[] = $id;
    }
    return $out;
}

function team_lineup_value(mixed $raw): array
{
    $base = default_team_lineup();
    if ($raw === null) {
        return $base;
    }
    if (!is_array($raw) || array_is_list($raw)) {
        invalid();
    }
    $raw = array_merge($base, $raw);
    $raw = obj($raw, ['starters', 'initialBench', 'onField', 'bench', 'validated']);
    $starters = id_list_unique($raw['starters']);
    $initialBench = id_list_unique($raw['initialBench']);
    if (array_intersect($starters, $initialBench) !== []) {
        throw new CupError('Un joueur ne peut pas être simultanément sur le terrain et sur le banc.');
    }
    $onField = id_list_unique($raw['onField']);
    $bench = id_list_unique($raw['bench']);
    if (array_intersect($onField, $bench) !== []) {
        throw new CupError('Un joueur ne peut pas être simultanément sur le terrain et sur le banc.');
    }
    return [
        'starters' => $starters,
        'initialBench' => $initialBench,
        'onField' => $onField,
        'bench' => $bench,
        'validated' => boolean($raw['validated']),
    ];
}

function lineups_value(mixed $raw, int $defaultFieldSize = 6): array
{
    $base = default_match_lineups($defaultFieldSize);
    if ($raw === null) {
        return $base;
    }
    if (!is_array($raw) || array_is_list($raw)) {
        invalid();
    }
    $raw = array_merge($base, $raw);
    $raw = obj($raw, ['fieldSize', 'home', 'away']);
    return [
        'fieldSize' => int_value($raw['fieldSize'], 1, 15),
        'home' => team_lineup_value($raw['home']),
        'away' => team_lineup_value($raw['away']),
    ];
}

/**
 * Recompute current onField & bench lists for both teams in a match by replaying all substitution
 * events chronologically from each team's initial starters & initialBench.
 * Throws CupError if any substitution (or edit/deletion of an earlier substitution) is incoherent!
 */
function recompute_match_lineups(array $cup, array &$match): void
{
    $defaultSize = (int)($cup['settings']['lineupSize'] ?? 6);
    $lineups = lineups_value($match['lineups'] ?? null, $defaultSize);

    $homeTeam = $match['home'] ? find_by_id($cup['teams'], $match['home']) : null;
    $awayTeam = $match['away'] ? find_by_id($cup['teams'], $match['away']) : null;
    $teamPlayers = [
        'home' => $homeTeam ? array_fill_keys(array_column($homeTeam['players'], 'id'), true) : [],
        'away' => $awayTeam ? array_fill_keys(array_column($awayTeam['players'], 'id'), true) : [],
    ];
    $sideTeamId = [
        'home' => $match['home'],
        'away' => $match['away'],
    ];

    foreach (['home', 'away'] as $side) {
        $lu = &$lineups[$side];
        $lu['onField'] = $lu['starters'];
        $lu['bench'] = $lu['initialBench'];
        unset($lu);
    }

    foreach ($match['events'] as &$event) {
        if (($event['type'] ?? '') !== 'substitution') {
            continue;
        }
        $outId = $event['playerId'] ?? null;
        $inId = $event['playerInId'] ?? null;
        if (!$outId || !$inId) {
            throw new CupError('Un remplacement doit obligatoirement indiquer le joueur sortant et le joueur entrant.');
        }
        if ($outId === $inId) {
            throw new CupError('Le joueur sortant et le joueur entrant doivent être différents.');
        }

        $side = null;
        if (isset($teamPlayers['home'][$outId])) {
            $side = 'home';
        } elseif (isset($teamPlayers['away'][$outId])) {
            $side = 'away';
        }
        if ($side === null) {
            throw new CupError('Le joueur sortant n’appartient à aucune équipe de cette rencontre.');
        }
        if (!isset($teamPlayers[$side][$inId])) {
            throw new CupError('Le joueur sortant et le joueur entrant doivent appartenir à la même équipe du match.');
        }
        if (!empty($event['teamId']) && $event['teamId'] !== $sideTeamId[$side]) {
            throw new CupError('L’équipe sélectionnée ne correspond pas aux joueurs du remplacement.');
        }
        $event['teamId'] = $sideTeamId[$side];

        $lu = &$lineups[$side];
        if (!empty($lu['validated'])) {
            $outPos = array_search($outId, $lu['onField'], true);
            if ($outPos === false) {
                throw new CupError('Remplacement incohérent : le joueur sortant n’est pas actuellement sur le terrain (déjà sorti ou sur le banc).');
            }
            $inPos = array_search($inId, $lu['bench'], true);
            if ($inPos === false) {
                throw new CupError('Remplacement incohérent : le joueur entrant n’est pas disponible sur le banc des remplaçants.');
            }
            // Atomic swap preserving exact number of players on field
            array_splice($lu['onField'], (int)$outPos, 1);
            $lu['onField'][] = $inId;
            array_splice($lu['bench'], (int)$inPos, 1);
            $lu['bench'][] = $outId;
        }
        unset($lu);
    }
    unset($event);

    $match['lineups'] = $lineups;
}

function set_match_team_lineup(array &$c, string $matchId, string $side, int $fieldSize, array $starters, array $bench, bool $validated): void
{
    $idx = null;
    foreach ($c['matches'] as $i => $row) {
        if ($row['id'] === $matchId) {
            $idx = $i;
            break;
        }
    }
    if ($idx === null) {
        throw new CupError('Match introuvable.');
    }
    if (!in_array($side, ['home', 'away'], true)) {
        invalid();
    }
    $m = &$c['matches'][$idx];
    if (!empty($m['validated'])) {
        throw new CupError('Ce match est déjà validé.');
    }
    $teamId = $m[$side] ?? null;
    if (!$teamId) {
        throw new CupError('L’équipe doit être affectée au match avant de définir sa composition.');
    }
    $team = find_by_id($c['teams'], $teamId);
    if (!$team) {
        throw new CupError('Équipe introuvable.');
    }
    $rosterIds = array_fill_keys(array_column($team['players'], 'id'), true);
    $cleanStarters = id_list_unique($starters);
    $cleanBench = id_list_unique($bench);
    if (array_intersect($cleanStarters, $cleanBench) !== []) {
        throw new CupError('Un joueur ne peut pas figurer à la fois sur le terrain et sur le banc.');
    }
    foreach (array_merge($cleanStarters, $cleanBench) as $pid) {
        if (!isset($rosterIds[$pid])) {
            throw new CupError('Un joueur sélectionné n’appartient pas à cette équipe.');
        }
    }
    $fieldSize = int_value($fieldSize, 1, 15);
    if ($validated) {
        if (count($cleanStarters) === 0) {
            throw new CupError('Sélectionnez au moins un joueur sur le terrain pour valider la composition.');
        }
        if (count($team['players']) >= $fieldSize && count($cleanStarters) !== $fieldSize) {
            throw new CupError("La composition validée doit comporter exactement {$fieldSize} joueur(s) sur le terrain.");
        }
        if (count($cleanStarters) > $fieldSize) {
            throw new CupError("Le nombre de joueurs sur le terrain ne peut pas dépasser {$fieldSize}.");
        }
    }

    $lineups = lineups_value($m['lineups'] ?? null, (int)($c['settings']['lineupSize'] ?? 6));
    $lineups['fieldSize'] = $fieldSize;
    $lineups[$side] = [
        'starters' => $cleanStarters,
        'initialBench' => $cleanBench,
        'onField' => $cleanStarters,
        'bench' => $cleanBench,
        'validated' => $validated,
    ];
    $m['lineups'] = $lineups;
    // Replay any existing substitutions to guarantee coherence!
    recompute_match_lineups($c, $m);
    unset($m);
}

function apply_substitution(
    array &$c,
    string $matchId,
    string $teamId,
    string $playerOutId,
    string $playerInId,
    ?int $minute,
    string $period,
    ?string $eventId = null
): void {
    $idx = null;
    foreach ($c['matches'] as $i => $row) {
        if ($row['id'] === $matchId) {
            $idx = $i;
            break;
        }
    }
    if ($idx === null) {
        throw new CupError('Match introuvable.');
    }
    $m = &$c['matches'][$idx];
    if (!empty($m['bye'])) {
        throw new CupError('Remplacement impossible sur une exemption.');
    }
    if (!empty($m['validated'])) {
        throw new CupError('Ce match est déjà validé.');
    }
    if (!in_array($teamId, [$m['home'], $m['away']], true)) {
        throw new CupError('L’équipe choisie ne participe pas à cette rencontre.');
    }
    if ($playerOutId === $playerInId) {
        throw new CupError('Le joueur sortant et le joueur entrant doivent être différents.');
    }

    $old = $m;
    $periodVal = choice($period, ['', 'first_half', 'half_time', 'second_half', 'extra_time', 'penalties']);
    $newEvent = [
        'id' => $eventId ?: uuid(),
        'type' => 'substitution',
        'teamId' => $teamId,
        'playerId' => $playerOutId,
        'playerInId' => $playerInId,
        'minute' => $minute !== null ? int_value($minute, 0, 240) : null,
        'period' => $periodVal !== '' ? $periodVal : (($m['timing']['periodState'] ?? '') === 'first_half' || ($m['timing']['periodState'] ?? '') === 'second_half' ? $m['timing']['periodState'] : ($m['phase'] ?: null)),
        'occurredAt' => now_iso(),
        'recordedAt' => null,
    ];
    $m['events'][] = $newEvent;
    prepare_match_events($c, $m, $old);
    if ($m['status'] === 'live' && !empty($m['livePublished'])) {
        $m['liveUpdatedAt'] = now_iso();
    }
    unset($m);
}

function match_value(mixed $m): array
{
    $m = is_array($m) ? array_merge(['livePublished' => false, 'liveUpdatedAt' => null, 'phase' => '', 'liveMinute' => null, 'bye' => false, 'timing' => null, 'lineups' => null], $m) : $m;
    $m = obj($m, ['livePublished', 'liveUpdatedAt', 'phase', 'liveMinute', 'bye', 'timing', 'lineups', 'id', 'round', 'position', 'home', 'away', 'sourceHome', 'sourceAway', 'date', 'venue', 'status', 'homeScore', 'awayScore', 'homePenalties', 'awayPenalties', 'events', 'validated', 'winnerId']);
    $m['livePublished'] = boolean($m['livePublished']);
    if ($m['liveUpdatedAt'] !== null) {
        $m['liveUpdatedAt'] = date_value($m['liveUpdatedAt']);
    }
    $m['phase'] = choice($m['phase'], ['', 'first_half', 'half_time', 'second_half', 'extra_time', 'penalties']);
    $m['liveMinute'] = $m['liveMinute'] === null ? null : int_value($m['liveMinute'], 0, 240);
    $m['bye'] = boolean($m['bye']);
    $m['timing'] = timing_value($m['timing'], $m);
    $m['lineups'] = lineups_value($m['lineups']);

    $m['id'] = id_value($m['id']);
    $m['round'] = int_value($m['round'], 0, 12);
    $m['position'] = int_value($m['position'], 0, 256);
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
    $source = find_by_id($c['matches'], $id);
    $sourceRound = $source ? (int)$source['round'] : 0;
    $affected = descendants($c, $id);
    $affectedMap = array_fill_keys($affected, true);
    // Also clear any subsequent odd-round matches & roundByes after sourceRound
    if (!empty($c['roundByes']) && is_array($c['roundByes'])) {
        foreach ($c['roundByes'] as $rKey => $byeTeam) {
            if ((int)$rKey > $sourceRound) {
                $c['roundByes'][$rKey] = null;
                foreach ($c['matches'] as $m) {
                    if ($m['round'] >= (int)$rKey) {
                        $affectedMap[$m['id']] = true;
                    }
                }
            }
        }
    }
    $affected = array_keys($affectedMap);
    $c['bracketPublished'] = false;
    foreach ($c['matches'] as &$m) {
        if (isset($affectedMap[$m['id']])) {
            if ($m['sourceHome'] === $id || isset($affectedMap[$m['sourceHome'] ?? '']) || $m['sourceHome'] === null) {
                $m['home'] = null;
            }
            if ($m['sourceAway'] === $id || isset($affectedMap[$m['sourceAway'] ?? '']) || $m['sourceAway'] === null) {
                $m['away'] = null;
            }
            $m['winnerId'] = null;
            $m['validated'] = false;
            $m['status'] = 'scheduled';
            $m['phase'] = '';
            $m['liveMinute'] = null;
            $m['homeScore'] = $m['awayScore'] = $m['homePenalties'] = $m['awayPenalties'] = null;
            $m['events'] = [];
            $prevTiming = is_array($m['timing'] ?? null) ? $m['timing'] : default_match_timing();
            $m['timing'] = array_merge(default_match_timing(), [
                'regulationMinutes' => $prevTiming['regulationMinutes'] ?? 40,
                'firstHalfMinutes' => $prevTiming['firstHalfMinutes'] ?? 20,
                'secondHalfMinutes' => $prevTiming['secondHalfMinutes'] ?? 20,
            ]);
            $m['lineups'] = default_match_lineups((int)($c['settings']['lineupSize'] ?? 6));
        }
    }
    unset($m);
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

function validate_even_participants(mixed $raw): int
{
    if ($raw === null || (is_string($raw) && trim($raw) === '')) {
        throw new CupError('Veuillez saisir un nombre d’équipes.');
    }
    if (is_bool($raw)) {
        throw new CupError('Le nombre d’équipes doit être un nombre entier.');
    }
    if (is_float($raw)) {
        throw new CupError('Le nombre d’équipes doit être un nombre entier.');
    }
    if (is_string($raw)) {
        $trimmed = trim($raw);
        if (str_contains($trimmed, '.') || str_contains($trimmed, ',')) {
            throw new CupError('Le nombre d’équipes doit être un nombre entier.');
        }
        if (!preg_match('/^-?\d+$/D', $trimmed)) {
            throw new CupError('Le nombre d’équipes doit être un nombre entier.');
        }
        $n = (int)$trimmed;
    } elseif (is_int($raw)) {
        $n = $raw;
    } else {
        throw new CupError('Le nombre d’équipes doit être un nombre entier.');
    }

    if ($n <= 0) {
        throw new CupError('Le nombre d’équipes doit être un entier positif supérieur ou égal à 2.');
    }
    if ($n < 2) {
        throw new CupError('Le nombre d’équipes doit être supérieur ou égal à 2.');
    }
    if ($n % 2 !== 0) {
        throw new CupError('Le nombre d’équipes doit être pair pour que chaque équipe ait un adversaire au premier tour.');
    }
    if ($n > 256) {
        throw new CupError('Le nombre maximal d’équipes supporté est 256.');
    }
    return $n;
}

function tournament_has_started(array $c): bool
{
    foreach ($c['matches'] ?? [] as $m) {
        if (
            in_array($m['status'] ?? 'scheduled', ['live', 'finished'], true)
            || !empty($m['validated'])
            || !empty($m['winnerId'])
            || ($m['homeScore'] ?? null) !== null
            || ($m['awayScore'] ?? null) !== null
            || !empty($m['events'])
        ) {
            return true;
        }
    }
    foreach ($c['roundByes'] ?? [] as $byeTeamId) {
        if (is_string($byeTeamId) && $byeTeamId !== '') {
            return true;
        }
    }
    return false;
}

function round_labels_for_count(int $roundIndex, int $teamsInRound): array
{
    $map = [
        128 => ['fr' => '64es de finale', 'en' => 'Round of 128', 'ar' => 'دور الـ 128'],
        64 => ['fr' => '32es de finale', 'en' => 'Round of 64', 'ar' => 'دور الـ 64'],
        32 => ['fr' => '16es de finale', 'en' => 'Round of 32', 'ar' => 'دور الـ 32'],
        16 => ['fr' => 'Huitièmes de finale', 'en' => 'Round of 16', 'ar' => 'ثمن النهائي'],
        8 => ['fr' => 'Quarts de finale', 'en' => 'Quarter-finals', 'ar' => 'ربع النهائي'],
        4 => ['fr' => 'Demi-finales', 'en' => 'Semi-finals', 'ar' => 'نصف النهائي'],
        3 => ['fr' => 'Demi-finale (3 éq.)', 'en' => 'Semi-final (3 teams)', 'ar' => 'نصف النهائي (3 فرق)'],
        2 => ['fr' => 'Finale', 'en' => 'Final', 'ar' => 'النهائي'],
    ];
    if (isset($map[$teamsInRound])) {
        return $map[$teamsInRound];
    }
    $num = $roundIndex + 1;
    return [
        'fr' => 'Tour ' . $num . ' (' . $teamsInRound . ' éq.)',
        'en' => 'Round ' . $num . ' (' . $teamsInRound . ' teams)',
        'ar' => 'الدور ' . $num . ' (' . $teamsInRound . ' فريقاً)',
    ];
}

function round_plan_for_even(int $participants): array
{
    $n = validate_even_participants($participants);
    $plan = [];
    $k = $n;
    $r = 0;
    while ($k > 1) {
        $matchCount = intdiv($k, 2);
        $hasBye = ($k % 2 === 1);
        $plan[] = [
            'round' => $r,
            'teams' => $k,
            'matches' => $matchCount,
            'hasBye' => $hasBye,
            'label' => round_labels_for_count($r, $k),
        ];
        $k = $matchCount + ($hasBye ? 1 : 0);
        $r++;
    }
    return $plan;
}

/**
 * Generate an exact knockout bracket for ANY even number of participants N >= 2 (up to 256).
 * - Round 0 has exactly N/2 matches pairing the N starting slots two-by-two (no fake teams, no padding to 32/64).
 * - Subsequent odd rounds have floor(K/2) matches + 1 admin-confirmed round BYE (roundByes[r]).
 * - Total real matches played across the entire tournament is always exactly N - 1.
 */
function build_knockout_bracket(mixed $participantsRaw, array $slotTeamIds, string $startDateIso, string $venue): array
{
    $participants = validate_even_participants($participantsRaw);
    $plan = round_plan_for_even($participants);

    // Normalize starting slots to exact length N (null = empty slot, never a fake team or BYE)
    $slots = [];
    $seen = [];
    for ($i = 0; $i < $participants; $i++) {
        $tid = $slotTeamIds[$i] ?? null;
        if ($tid !== null && $tid !== '') {
            $tid = id_value($tid);
            if (isset($seen[$tid])) {
                throw new CupError('Une équipe ne peut pas être affectée deux fois dans le tableau.');
            }
            $seen[$tid] = true;
            $slots[] = $tid;
        } else {
            $slots[] = null;
        }
    }

    $rounds = [];
    $roundByes = [];
    foreach ($plan as $rp) {
        $rounds[] = $rp['label'];
        if ($rp['hasBye']) {
            $roundByes[(string)$rp['round']] = null;
        }
    }

    $baseTs = strtotime($startDateIso) ?: time();
    $matches = [];
    $idsByRound = [];

    foreach ($plan as $rp) {
        $r = $rp['round'];
        $matchCount = $rp['matches'];
        $hasBye = $rp['hasBye'];
        $prevHasBye = $r > 0 ? $plan[$r - 1]['hasBye'] : false;
        $idsByRound[$r] = [];

        for ($p = 0; $p < $matchCount; $p++) {
            $id = 'r' . ($r + 1) . 'm' . ($p + 1);
            $idsByRound[$r][$p] = $id;

            $sourceHome = null;
            $sourceAway = null;
            $home = null;
            $away = null;

            if ($r === 0) {
                $home = $slots[$p * 2] ?? null;
                $away = $slots[$p * 2 + 1] ?? null;
            } elseif (!$hasBye) {
                // Even subsequent round: deterministic wiring from previous round
                if (!$prevHasBye) {
                    $sourceHome = $idsByRound[$r - 1][$p * 2] ?? null;
                    $sourceAway = $idsByRound[$r - 1][$p * 2 + 1] ?? null;
                } else {
                    // Previous round had a BYE: Match 0 home is reserved for previous round's confirmed BYE team
                    if ($p === 0) {
                        $sourceHome = null;
                        $sourceAway = $idsByRound[$r - 1][0] ?? null;
                    } else {
                        $sourceHome = $idsByRound[$r - 1][$p * 2 - 1] ?? null;
                        $sourceAway = $idsByRound[$r - 1][$p * 2] ?? null;
                    }
                }
            }
            // Note: When $hasBye is true (odd subsequent round), matches stay sourceHome=null, sourceAway=null
            // until the administrator chooses & confirms the exempted team for round $r via confirm_round_bye().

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
                'status' => 'scheduled',
                'phase' => '',
                'liveMinute' => null,
                'bye' => false,
                'homeScore' => null,
                'awayScore' => null,
                'homePenalties' => null,
                'awayPenalties' => null,
                'events' => [],
                'validated' => false,
                'winnerId' => null,
                'livePublished' => false,
                'liveUpdatedAt' => null,
                'timing' => default_match_timing(),
                'lineups' => default_match_lineups(),
            ];
        }
    }

    return [
        'rounds' => $rounds,
        'matches' => $matches,
        'tournamentSize' => $participants,
        'drawSlots' => $slots,
        'roundByes' => $roundByes,
    ];
}

function qualified_teams_for_round(array $c, int $round): array
{
    if ($round <= 0) {
        return ['ready' => true, 'teams' => array_values(array_filter($c['drawSlots'] ?? [], fn ($id) => is_string($id) && $id !== ''))];
    }
    $prevRound = $round - 1;
    $prevMatches = array_values(array_filter($c['matches'] ?? [], fn ($m) => (int)$m['round'] === $prevRound));
    usort($prevMatches, fn ($a, $b) => $a['position'] <=> $b['position']);

    $teams = [];
    $ready = true;

    $prevByeKey = (string)$prevRound;
    if (array_key_exists($prevByeKey, $c['roundByes'] ?? [])) {
        $prevByeTeam = $c['roundByes'][$prevByeKey];
        if (is_string($prevByeTeam) && $prevByeTeam !== '') {
            $teams[] = $prevByeTeam;
        } else {
            $ready = false;
        }
    }

    foreach ($prevMatches as $m) {
        if (!empty($m['validated']) && !empty($m['winnerId'])) {
            $teams[] = $m['winnerId'];
        } else {
            $ready = false;
        }
    }

    return ['ready' => $ready && count($prevMatches) > 0, 'teams' => array_values(array_unique($teams))];
}

/**
 * Confirm the exempted (BYE) team for an odd subsequent round before that round starts.
 * - Advances the exempted team directly without inventing any score, goal, card, or played match.
 * - Pairs the remaining even number of qualified teams two-by-two for this round's matches.
 */
function confirm_round_bye(array &$c, int $round, string $teamId): void
{
    $roundKey = (string)$round;
    if ($round < 1 || !array_key_exists($roundKey, $c['roundByes'] ?? [])) {
        throw new CupError('Ce tour ne comporte pas d’exemption.');
    }

    // Ensure no match in this round or later has started
    foreach ($c['matches'] as $m) {
        if (
            (int)$m['round'] >= $round
            && (
                in_array($m['status'], ['live', 'finished'], true)
                || !empty($m['validated'])
                || !empty($m['winnerId'])
                || $m['homeScore'] !== null
                || $m['awayScore'] !== null
                || !empty($m['events'])
            )
        ) {
            throw new CupError('Impossible de modifier l’exemption : ce tour a déjà commencé.');
        }
    }

    $pool = qualified_teams_for_round($c, $round);
    if (!$pool['ready']) {
        throw new CupError('Confirmez d’abord tous les vainqueurs du tour précédent avant de choisir l’équipe exemptée.');
    }
    $qualified = $pool['teams'];
    if (count($qualified) % 2 !== 1) {
        throw new CupError('Ce tour comporte un nombre pair d’équipes et ne nécessite pas d’exemption.');
    }
    if (!in_array($teamId, $qualified, true)) {
        throw new CupError('L’équipe choisie ne fait pas partie des équipes qualifiées pour ce tour.');
    }

    $c['roundByes'][$roundKey] = $teamId;
    $remaining = array_values(array_filter($qualified, fn ($id) => $id !== $teamId));

    // Pair the remaining even teams two-by-two into round $round's matches
    $roundMatchIndices = [];
    foreach ($c['matches'] as $i => $m) {
        if ((int)$m['round'] === $round) {
            $roundMatchIndices[$m['position']] = $i;
        }
    }
    ksort($roundMatchIndices);
    $pairIdx = 0;
    foreach ($roundMatchIndices as $matchIdx) {
        $c['matches'][$matchIdx]['home'] = $remaining[$pairIdx * 2] ?? null;
        $c['matches'][$matchIdx]['away'] = $remaining[$pairIdx * 2 + 1] ?? null;
        $pairIdx++;
    }

    // If the next round ($round + 1) is an even round (not in roundByes), advance the exempted team directly into its Match 0 home slot!
    $nextRound = $round + 1;
    if ($nextRound < count($c['rounds']) && !array_key_exists((string)$nextRound, $c['roundByes'])) {
        foreach ($c['matches'] as &$nm) {
            if ((int)$nm['round'] === $nextRound && (int)$nm['position'] === 0 && $nm['sourceHome'] === null) {
                $nm['home'] = $teamId;
                break;
            }
        }
        unset($nm);
    }
}

// Normalisation rétrocompatible de rc_state (v1.x -> v2.0 sans migration destructive).
function normalize_loaded_cup(array &$cup): void
{
    if (!isset($cup['settings']) || !is_array($cup['settings'])) {
        $cup['settings'] = [];
    }
    $cup['settings']['registrationEnabled'] = false;
    if (!isset($cup['settings']['lineupSize']) || !is_int($cup['settings']['lineupSize']) || $cup['settings']['lineupSize'] < 1) {
        $cup['settings']['lineupSize'] = 6;
    }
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

    if (!isset($cup['matches']) || !is_array($cup['matches'])) {
        $cup['matches'] = [];
    }
    // Additive v2.1 tournamentSize, drawSlots & roundByes hydration for existing rc_state rows
    if (!isset($cup['tournamentSize']) || !is_int($cup['tournamentSize']) || $cup['tournamentSize'] < 2) {
        $r0 = array_values(array_filter($cup['matches'], fn ($m) => (int)($m['round'] ?? 0) === 0));
        $cup['tournamentSize'] = count($r0) > 0 ? count($r0) * 2 : 0;
    }
    if (!isset($cup['drawSlots']) || !is_array($cup['drawSlots'])) {
        $r0 = array_values(array_filter($cup['matches'], fn ($m) => (int)($m['round'] ?? 0) === 0));
        usort($r0, fn ($a, $b) => ($a['position'] ?? 0) <=> ($b['position'] ?? 0));
        $slots = [];
        foreach ($r0 as $m) {
            $slots[] = $m['home'] ?? null;
            $slots[] = $m['away'] ?? null;
        }
        $cup['drawSlots'] = $slots;
    }
    if (!isset($cup['roundByes']) || !is_array($cup['roundByes'])) {
        $cup['roundByes'] = [];
    }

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
        $match['timing'] = timing_value($match['timing'] ?? null, $match);
        $match['lineups'] = lineups_value($match['lineups'] ?? null, (int)($cup['settings']['lineupSize'] ?? 6));
        foreach ($match['events'] as $i => &$event) {
            $event['id'] = $event['id'] ?? 'legacy-' . substr(hash('sha256', $match['id'] . ':' . $i . ':' . json_encode($event, JSON_THROW_ON_ERROR)), 0, 24);
            $event['minute'] = $event['minute'] ?? null;
            $event['occurredAt'] = $event['occurredAt'] ?? null;
            $event['recordedAt'] = $event['recordedAt'] ?? null;
            if (!array_key_exists('playerInId', $event)) {
                $event['playerInId'] = null;
            }
            if (!array_key_exists('teamId', $event)) {
                $event['teamId'] = null;
            }
            if (!array_key_exists('period', $event)) {
                $event['period'] = null;
            }
        }
        unset($event);
    }
    unset($match);
}

function event_value(mixed $e): array
{
    if (!is_array($e) || array_is_list($e) || array_diff(array_keys($e), ['id', 'playerId', 'playerInId', 'teamId', 'period', 'type', 'minute', 'occurredAt', 'recordedAt', 'occurredLocal']) || !isset($e['playerId'], $e['type'])) {
        invalid();
    }

    $allowedTypes = ['goal', 'own_goal', 'yellow', 'red', 'injury', 'substitution', 'penalty_goal', 'penalty_miss'];
    $out = [
        'id' => isset($e['id']) ? id_value($e['id']) : null,
        'playerId' => id_value($e['playerId']),
        'playerInId' => isset($e['playerInId']) && $e['playerInId'] !== '' ? id_value($e['playerInId']) : null,
        'teamId' => isset($e['teamId']) && $e['teamId'] !== '' ? id_value($e['teamId']) : null,
        'period' => isset($e['period']) && $e['period'] !== '' ? choice($e['period'], ['first_half', 'half_time', 'second_half', 'extra_time', 'penalties']) : null,
        'type' => choice($e['type'], $allowedTypes),
        'minute' => isset($e['minute']) ? int_value($e['minute'], 0, 240) : null,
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
        $outEvent = [
            'id' => $id,
            'playerId' => $event['playerId'],
            'type' => $event['type'],
            'minute' => $event['minute'],
            'occurredAt' => $occurred,
            'recordedAt' => $previous ? ($previous['recordedAt'] ?? null) : $now,
        ];
        if (!empty($event['playerInId'])) {
            $outEvent['playerInId'] = $event['playerInId'];
        }
        if (!empty($event['teamId'])) {
            $outEvent['teamId'] = $event['teamId'];
        }
        if (!empty($event['period'])) {
            $outEvent['period'] = $event['period'];
        }
        $event = $outEvent;
    }
    unset($event);

    // Atomically validate all substitutions and recompute onField/bench from starters + substitution timeline!
    recompute_match_lineups($cup, $match);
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

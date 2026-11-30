<?php

declare(strict_types=1);
if (PHP_SAPI !== 'cli' && (!defined('CIEL_APP_ROOT') || realpath(CIEL_APP_ROOT) !== __DIR__)) {
    http_response_code(403);
    exit;
}

function push_match_visibility(array $match): string
{
    if (!is_int($match['homeScore'] ?? null) || !is_int($match['awayScore'] ?? null) || empty($match['home']) || empty($match['away'])) {
        return '';
    }
    if (($match['status'] ?? '') === 'finished' && ($match['validated'] ?? false) === true) {
        return 'finished';
    }
    return ($match['status'] ?? '') === 'live' && ($match['livePublished'] ?? false) === true ? 'live' : '';
}

// Horodatages publics uniquement ; recordedAt reste une information de gestion privée.
function push_incident_signature(array $event): array
{
    return [$event['type'], $event['playerId'], $event['minute'] ?? null, $event['occurredAt'] ?? null];
}

function push_incident(array $cup, array $event, string $kind): array
{
    $player = find_by_id(all_players($cup), $event['playerId']);
    $team = null;
    foreach ($cup['teams'] as $candidate) {
        if (find_by_id($candidate['players'], $event['playerId'])) {
            $team = $candidate;
            break;
        }
    }
    return [
        'kind' => $kind, 'eventKey' => (string)$event['id'], 'incidentType' => $event['type'],
        'player' => $player ? player_name($player) : '', 'team' => $team['name'] ?? '',
        'number' => $player['number'] ?? null, 'minute' => $event['minute'] ?? null,
        'occurredAt' => $event['occurredAt'] ?? null,
    ];
}

function push_match_changes(array $before, array $after): array
{
    $changes = [];
    foreach ($after['matches'] as $match) {
        $old = find_by_id($before['matches'], $match['id']);
        $sameTeams = $old && $old['home'] === $match['home'] && $old['away'] === $match['away'];
        $home = find_by_id($after['teams'], $match['home'] ?? '');
        $away = find_by_id($after['teams'], $match['away'] ?? '');
        if (!$home || !$away) {
            continue;
        }
        $visible = push_match_visibility($match);
        $previous = $old ? push_match_visibility($old) : '';
        $base = [
            'matchId' => $match['id'], 'revision' => $after['revision'],
            'home' => $home['name'], 'away' => $away['name'],
            'homeScore' => $match['homeScore'], 'awayScore' => $match['awayScore'],
            'homePenalties' => $match['homePenalties'] ?? null, 'awayPenalties' => $match['awayPenalties'] ?? null,
            'finished' => $visible === 'finished',
        ];
        if ($visible === '') {
            // Un report ou changement du rendez-vous est public ; un score brouillon ne l'est pas.
            if ($sameTeams && $match['status'] === 'postponed' && $old['status'] !== 'postponed') {
                $changes[] = array_merge($base, ['kind' => 'postponed', 'homeScore' => null, 'awayScore' => null, 'homePenalties' => null, 'awayPenalties' => null]);
            } elseif ($sameTeams && in_array($match['status'], ['scheduled', 'postponed'], true) && ($match['date'] !== $old['date'] || $match['venue'] !== $old['venue'] || $old['status'] === 'postponed' && $match['status'] === 'scheduled')) {
                $changes[] = array_merge($base, ['kind' => 'schedule', 'homeScore' => null, 'awayScore' => null, 'homePenalties' => null, 'awayPenalties' => null, 'date' => $match['date'], 'venue' => $match['venue']]);
            }
            continue;
        }
        $changedScore = !$old || $old['homeScore'] !== $match['homeScore'] || $old['awayScore'] !== $match['awayScore'] || ($old['homePenalties'] ?? null) !== ($match['homePenalties'] ?? null) || ($old['awayPenalties'] ?? null) !== ($match['awayPenalties'] ?? null);
        if ($visible === 'finished') {
            $kind = $previous !== 'finished' || !$sameTeams ? 'finished' : ($changedScore ? 'correction' : '');
        } elseif ($previous !== 'live' || !$sameTeams) {
            $kind = 'live';
        } elseif ($changedScore) {
            $homeDelta = $match['homeScore'] - $old['homeScore'];
            $awayDelta = $match['awayScore'] - $old['awayScore'];
            $kind = $homeDelta >= 0 && $awayDelta >= 0 && $homeDelta + $awayDelta === 1 ? 'goal' : ($homeDelta < 0 || $awayDelta < 0 ? 'correction' : 'score');
        } else {
            $kind = '';
        }
        $incidents = [];
        // La première publication pose la référence et ne rejoue pas les anciens événements.
        if ($previous !== '' && $sameTeams) {
            $oldEvents = array_column($old['events'], null, 'id');
            $currentEvents = array_column($match['events'], null, 'id');
            foreach ($currentEvents as $id => $event) {
                if (!isset($oldEvents[$id])) {
                    $incidents[] = push_incident($after, $event, $event['type']);
                } elseif (push_incident_signature($oldEvents[$id]) !== push_incident_signature($event)) {
                    $incidents[] = push_incident($after, $event, 'incident_update');
                }
            }
            foreach ($oldEvents as $id => $event) {
                if (!isset($currentEvents[$id])) {
                    $incidents[] = push_incident($before, $event, 'incident_cancel');
                }
            }
        }
        $goalCount = count(array_filter($incidents, fn ($event) => $event['kind'] === 'goal'));
        // Un nouveau but renseigné porte déjà le score : pas de deuxième alerte identique.
        if ($goalCount > 0 && in_array($kind, ['goal', 'score'], true)) {
            $kind = '';
        }
        if ($kind !== '') {
            $changes[] = array_merge($base, ['kind' => $kind]);
        }
        foreach ($incidents as $event) {
            $changes[] = array_merge($base, $event);
        }
    }
    return $changes;
}

function push_payload(array $event, string $language, string $id): array
{
    $texts = [
        'fr' => ['live' => 'Le match est en direct', 'goal' => 'But !', 'own_goal' => 'But contre son camp', 'penalty_goal' => 'Pénalty marqué !', 'penalty_miss' => 'Pénalty manqué', 'substitution' => 'Remplacement', 'score' => 'Nouveau score', 'correction' => 'Score corrigé', 'finished' => 'Fin du match', 'yellow' => 'Carton jaune', 'red' => 'Carton rouge', 'injury' => 'Blessure', 'incident_update' => 'Événement corrigé', 'incident_cancel' => 'Événement annulé', 'postponed' => 'Match reporté', 'schedule' => 'Rendez-vous modifié', 'test' => 'Notifications activées', 'testBody' => 'Tu recevras les événements publiés des matchs de la Ramadan Cup.', 'penalties' => 'Tirs au but'],
        'en' => ['live' => 'The match is live', 'goal' => 'Goal!', 'own_goal' => 'Own goal', 'penalty_goal' => 'Penalty scored!', 'penalty_miss' => 'Penalty missed', 'substitution' => 'Substitution', 'score' => 'Score update', 'correction' => 'Score corrected', 'finished' => 'Full time', 'yellow' => 'Yellow card', 'red' => 'Red card', 'injury' => 'Injury', 'incident_update' => 'Incident corrected', 'incident_cancel' => 'Incident cancelled', 'postponed' => 'Match postponed', 'schedule' => 'Fixture updated', 'test' => 'Notifications enabled', 'testBody' => 'You will receive published Ramadan Cup match incidents.', 'penalties' => 'Penalties'],
        'ar' => ['live' => 'المباراة مباشرة', 'goal' => 'هدف!', 'own_goal' => 'هدف عكسي', 'penalty_goal' => 'ركلة جزاء ناجحة!', 'penalty_miss' => 'ركلة جزاء ضائعة', 'substitution' => 'تبديل', 'score' => 'تحديث النتيجة', 'correction' => 'تصحيح النتيجة', 'finished' => 'نهاية المباراة', 'yellow' => 'بطاقة صفراء', 'red' => 'بطاقة حمراء', 'injury' => 'إصابة', 'incident_update' => 'تصحيح حدث', 'incident_cancel' => 'إلغاء حدث', 'postponed' => 'تأجيل المباراة', 'schedule' => 'تغيير موعد المباراة', 'test' => 'تم تفعيل الإشعارات', 'testBody' => 'ستصلك أحداث مباريات كأس رمضان المنشورة.', 'penalties' => 'ركلات الترجيح'],
    ];
    $t = $texts[$language] ?? $texts['fr'];
    $kind = $event['kind'];
    $score = is_int($event['homeScore'] ?? null) && is_int($event['awayScore'] ?? null) ? $event['homeScore'] . ' – ' . $event['awayScore'] : '–';
    $body = $kind === 'test' ? $t['testBody'] : $event['home'] . ' ' . $score . ' ' . $event['away'];
    if (!empty($event['eventKey'])) {
        $detail = ($event['player'] ?? '') . (isset($event['number']) ? ' #' . $event['number'] : '') . (!empty($event['team']) ? ' · ' . $event['team'] : '');
        $moment = isset($event['minute']) ? $event['minute'] . '′' : (!empty($event['occurredAt']) ? (new DateTimeImmutable($event['occurredAt']))->setTimezone(new DateTimeZone('Africa/Casablanca'))->format('H:i') : '');
        $incident = in_array($kind, ['incident_update', 'incident_cancel'], true) ? ($t[$event['incidentType']] ?? '') . ' · ' : '';
        $body = trim($moment . ' ' . $incident . $detail) . "\n" . $body;
    }
    if ($kind === 'schedule') {
        $date = (new DateTimeImmutable($event['date']))->setTimezone(new DateTimeZone('Africa/Casablanca'))->format('d/m H:i');
        $body .= ' · ' . $date . ' · ' . $event['venue'];
    }
    if ($kind !== 'test' && is_int($event['homePenalties'] ?? null) && is_int($event['awayPenalties'] ?? null)) {
        $body .= ' · ' . $t['penalties'] . ' ' . $event['homePenalties'] . '–' . $event['awayPenalties'];
    }
    $path = $kind === 'test' ? '/notifications' : (in_array($kind, ['schedule', 'postponed'], true) ? '/planning' : (($event['finished'] ?? false) ? '/resultats' : '/direct'));
    $query = !empty($event['matchId']) && $kind !== 'test' ? '?match=' . rawurlencode($event['matchId']) : '';
    $url = site_url($path) . $query;
    // Les anciens service workers 1.5 peuvent déjà recevoir ces nouveaux incidents.
    $wireKind = in_array($kind, ['live', 'goal', 'score', 'correction', 'finished', 'test'], true) ? $kind : 'score';
    $fallbackUrl = in_array($kind, ['schedule', 'postponed'], true) ? site_url('/direct') . $query : $url;
    return [
        'id' => $id, 'kind' => $wireKind, 'incidentKind' => $kind, 'revision' => $event['revision'] ?? 0, 'title' => 'Ramadan Cup · ' . ($t[$kind] ?? $t['score']), 'body' => $body,
        'lang' => $language, 'tag' => !empty($event['eventKey']) ? 'ciel-incident-' . substr(hash('sha256', $event['matchId'] . ':' . $event['eventKey']), 0, 32) : 'ciel-match-' . ($event['matchId'] ?? 'test'),
        'url' => $fallbackUrl, 'targetUrl' => $url,
    ];
}

function push_queue_changes(array $before, array $after, string $action): int
{
    if (!in_array($action, ['live', 'match'], true) || !push_tables_ready() || !push_enabled()) {
        return 0;
    }
    $count = 0;
    foreach (push_match_changes($before, $after) as $event) {
        $id = hash('sha256', $after['revision'] . ':' . $event['matchId'] . ':' . $event['kind'] . ':' . ($event['eventKey'] ?? 'score'));
        query('INSERT INTO rc_push_events (id,match_id,kind,revision,data,created_at) VALUES (?,?,?,?,?,?)', [$id, $event['matchId'], $event['kind'], $after['revision'], json_encode($event, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), time()]);
        $count += query('INSERT INTO rc_push_queue (event_id,subscription_id,available_at) SELECT ?,id,? FROM rc_push_subscriptions', [$id, time()])->rowCount();
    }
    return $count;
}

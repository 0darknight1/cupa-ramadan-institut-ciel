<?php

declare(strict_types=1);
if (PHP_SAPI !== 'cli' && (!defined('CIEL_APP_ROOT') || realpath(CIEL_APP_ROOT) !== __DIR__)) {
    http_response_code(403);
    exit;
}

function admin_data(): void
{
    header('X-CIEL-Private: 1');
    $a = admin_identity();
    if (!$a) {
        json_response(['isAdmin' => false]);
    }

    $regs = query('SELECT id,name,players,status,created_at AS createdAt FROM rc_registrations ORDER BY created_at DESC')->fetchAll();
    foreach ($regs as &$r) {
        $r['players'] = json_decode($r['players'], true, 64, JSON_THROW_ON_ERROR);
    }
    unset($r);
    $msgs = query('SELECT id,name,email,message,created_at AS createdAt,is_read AS `read` FROM rc_messages ORDER BY created_at DESC')->fetchAll();
    foreach ($msgs as &$m) {
        $m['read'] = (int)$m['read'];
    }
    unset($m);
    $admins = query('SELECT id,email,name,created_at AS createdAt FROM rc_admins ORDER BY id ASC')->fetchAll();
    foreach ($admins as &$adm) {
        $adm['id'] = (int)$adm['id'];
    }
    unset($adm);
    $audit = query('SELECT a.id,a.admin_id AS adminId,ad.name AS adminName,a.action,a.entity_id AS entityId,a.request_id AS requestId,a.created_at AS createdAt FROM rc_audit a LEFT JOIN rc_admins ad ON ad.id=a.admin_id ORDER BY a.id DESC LIMIT 100')->fetchAll();
    foreach ($audit as &$row) {
        $row['id'] = (int)$row['id'];
        $row['adminId'] = $row['adminId'] !== null ? (int)$row['adminId'] : null;
    }
    unset($row);

    json_response([
        'isAdmin' => true,
        'adminId' => (int)$a['id'],
        'displayName' => $a['name'],
        'cup' => present_cup(load_cup(), array_merge(array_column($regs, 'createdAt'), array_column($msgs, 'createdAt'))),
        'registrations' => $regs,
        'messages' => $msgs,
        'admins' => $admins,
        'audit' => $audit,
    ]);
}

function admin_upload_image(): void
{
    header('X-CIEL-Private: 1');
    $identity = admin_identity();
    if (!$identity) {
        throw new CupError('UNAUTHORIZED');
    }
    same_origin();
    check_csrf();
    rate_limit('admin.upload', 30, 3600);

    if (!isset($_FILES['image']) || !is_array($_FILES['image'])) {
        throw new CupError('INVALID_FIELDS');
    }
    $file = $_FILES['image'];
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file((string)($file['tmp_name'] ?? ''))) {
        throw new CupError('Téléversement échoué. Vérifiez le fichier.');
    }
    $size = (int)($file['size'] ?? 0);
    if ($size <= 0 || $size > 3 * 1024 * 1024) {
        throw new CupError('La taille de l’image ne doit pas dépasser 3 Mo.');
    }

    $tmp = (string)$file['tmp_name'];
    $info = @getimagesize($tmp);
    if (!$info || !isset($info['mime'])) {
        throw new CupError('Le fichier envoyé n’est pas une image valide.');
    }
    $mime = $info['mime'];
    if (class_exists('finfo')) {
        $fi = new finfo(FILEINFO_MIME_TYPE);
        $detected = $fi->file($tmp);
        if (is_string($detected) && $detected !== '') {
            $mime = $detected;
        }
    }
    $map = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
    if (!isset($map[$mime])) {
        throw new CupError('Format accepté : JPG, PNG ou WebP uniquement.');
    }

    $uploadDir = CIEL_PUBLIC_ROOT . DIRECTORY_SEPARATOR . 'assets' . DIRECTORY_SEPARATOR . 'uploads';
    if (!is_dir($uploadDir) && !mkdir($uploadDir, 0755, true) && !is_dir($uploadDir)) {
        throw new CupError('STORAGE_UNAVAILABLE');
    }
    $filename = bin2hex(random_bytes(16)) . '.' . $map[$mime];
    $dest = $uploadDir . DIRECTORY_SEPARATOR . $filename;
    if (!move_uploaded_file($tmp, $dest)) {
        throw new CupError('STORAGE_UNAVAILABLE');
    }

    audit('admin.uploadImage', (int)$identity['id'], $filename);
    json_response(['ok' => true, 'url' => '/assets/uploads/' . $filename], 201);
}

function admin_mutate(): void
{
    header('X-CIEL-Private: 1');
    $identity = admin_identity();
    if (!$identity) {
        throw new CupError('UNAUTHORIZED');
    }
    $raw = json_body();
    check_csrf();
    $revision = int_value($raw['revision'] ?? null, 1, PHP_INT_MAX);
    $action = text_value($raw['action'] ?? null, 1, 40);
    db()->beginTransaction();
    try {
        $c = load_cup(true);
        if ($c['revision'] !== $revision) {
            throw new CupError('CONFLICT');
        }

        $before = $c;
        switch ($action) {
            case 'settings':
                $c['settings'] = settings_value($raw['settings'] ?? null, $c['settings']);
                break;
            case 'rules':
                $rules = rules_value($raw['rules'] ?? null);
                $currentVersion = (int)($c['settings']['rules']['version'] ?? 1);
                if (($raw['bumpVersion'] ?? false) === true) {
                    $rules['version'] = max($currentVersion, $rules['version']) + 1;
                } else {
                    $rules['version'] = max($currentVersion, $rules['version']);
                }
                $rules['updatedAt'] = now_iso();
                $c['settings']['rules'] = $rules;
                break;
            case 'history':
                $c['settings']['intro'] = text3($raw['intro'] ?? null);
                $c['settings']['history'] = history_value($raw['history'] ?? null);
                break;
            case 'rounds':
                $rounds = list_value($raw['rounds'] ?? null, 1, 12);
                $rounds = array_map('text3', $rounds);
                foreach ($c['matches'] as $m) {
                    if ($m['round'] >= count($rounds)) {
                        throw new CupError('Un tour utilisé par une rencontre ne peut pas être supprimé.');
                    }
                }
                $c['rounds'] = $rounds;
                break;
            case 'team':
                $team = team_value($raw['team'] ?? null);
                $old = find_by_id($c['teams'], $team['id']);
                foreach ($c['teams'] as $other) {
                    if ($other['id'] !== $team['id']) {
                        if (normalized($other['name']) === normalized($team['name'])) {
                            throw new CupError('DUPLICATE_TEAM');
                        }

                        foreach ($other['players'] as $p) {
                            foreach ($team['players'] as $n) {
                                if ($p['id'] === $n['id']) {
                                    invalid();
                                }
                            }
                        }
                    }
                }

                $removed = $old ? array_diff(array_column($old['players'], 'id'), array_column($team['players'], 'id')) : [];
                foreach ($c['matches'] as $m) {
                    foreach ($m['events'] as $e) {
                        if (in_array($e['playerId'], $removed, true) || (!empty($e['playerInId']) && in_array($e['playerInId'], $removed, true))) {
                            throw new CupError('Un joueur lié à un événement ne peut pas être supprimé.');
                        }
                    }
                }

                put_by_id($c['teams'], $team);
                break;
            case 'bulkImportTeams':
                $items = list_value($raw['teams'] ?? null, 1, 256);
                $palette = ['#334ba2', '#e86e4a', '#0f8c7b', '#b38635', '#35449b', '#a95675', '#3482a5', '#7463a3', '#1d6f5c', '#c94a38'];
                $existingNames = [];
                foreach ($c['teams'] as $t) {
                    $existingNames[normalized($t['name'])] = true;
                }
                $added = 0;
                foreach ($items as $idx => $item) {
                    if (!is_array($item) || array_is_list($item)) {
                        invalid();
                    }
                    $name = text_value($item['name'] ?? null, 2, 70);
                    $norm = normalized($name);
                    if (isset($existingNames[$norm])) {
                        continue;
                    }
                    $existingNames[$norm] = true;
                    $shortRaw = isset($item['short']) && is_string($item['short']) && trim($item['short']) !== ''
                        ? text_value($item['short'], 2, 5)
                        : strtoupper(substr(preg_replace('/[^a-zA-Z0-9]/', '', $name), 0, 3));
                    $short = strlen($shortRaw) >= 2 ? $shortRaw : 'T' . str_pad((string)(count($c['teams']) + 1), 2, '0', STR_PAD_LEFT);
                    $color = isset($item['color']) && is_string($item['color']) && preg_match('/^#[0-9a-fA-F]{6}$/D', $item['color'])
                        ? $item['color']
                        : $palette[(count($c['teams']) + $idx) % count($palette)];
                    $players = [];
                    if (!empty($item['players']) && is_array($item['players'])) {
                        $num = 1;
                        foreach ($item['players'] as $pRow) {
                            if (!is_array($pRow)) {
                                continue;
                            }
                            $fn = text_value($pRow['firstName'] ?? 'Joueur', 1, 80);
                            $ln = text_value($pRow['lastName'] ?? (string)$num, 1, 80);
                            $nick = text_value($pRow['nickname'] ?? '', 0, 80);
                            $role = in_array($pRow['role'] ?? 'player', ['player', 'goalkeeper'], true) ? $pRow['role'] : 'player';
                            $shirt = isset($pRow['number']) && is_int($pRow['number']) && $pRow['number'] >= 1 && $pRow['number'] <= 99 ? $pRow['number'] : $num;
                            $players[] = ['id' => uuid(), 'firstName' => $fn, 'lastName' => $ln, 'nickname' => $nick, 'number' => $shirt, 'role' => $role];
                            $num++;
                            if ($num > 40) {
                                break;
                            }
                        }
                    }
                    if (count($players) === 0) {
                        $players[] = ['id' => uuid(), 'firstName' => 'Capitaine', 'lastName' => $short, 'nickname' => '', 'number' => 1, 'role' => 'goalkeeper'];
                    }
                    $c['teams'][] = ['id' => uuid(), 'name' => $name, 'short' => $short, 'color' => $color, 'players' => $players];
                    $added++;
                }
                if ($added === 0) {
                    throw new CupError('Aucune nouvelle équipe à importer (doublons ignorés).');
                }
                break;
            case 'removeTeam':
                $id = id_value($raw['id'] ?? null);
                foreach ($c['matches'] as $m) {
                    if ($m['home'] === $id || $m['away'] === $id) {
                        throw new CupError('Cette équipe est affectée à une rencontre.');
                    }
                }

                $c['teams'] = array_values(array_filter($c['teams'], fn ($t) => $t['id'] !== $id));
                if (($c['awards']['team'] ?? '') === $id) {
                    $c['awards']['team'] = '';
                }
                break;
            case 'generateBracket':
                if (tournament_has_started($c)) {
                    throw new CupError('Impossible de modifier le nombre d’équipes ou de régénérer le tableau : au moins un match a déjà commencé.');
                }
                $participants = validate_even_participants($raw['participants'] ?? null);
                if (count($c['matches']) > 0 && ($raw['acknowledgeReset'] ?? false) !== true) {
                    throw new CupError('DOWNSTREAM_REVIEW_REQUIRED');
                }
                $startDate = isset($raw['startDate']) && is_string($raw['startDate']) && $raw['startDate'] !== ''
                    ? date_value($raw['startDate'])
                    : gmdate('Y-m-d\TH:i:s.000\Z', time() + 86400);
                $venue = text_value($raw['venue'] ?? 'Terrain CIEL', 1, 100);
                $ordered = [];
                if (isset($raw['orderedTeamIds']) && is_array($raw['orderedTeamIds'])) {
                    $seen = [];
                    foreach ($raw['orderedTeamIds'] as $tid) {
                        if ($tid === null || $tid === '') {
                            $ordered[] = null;
                            continue;
                        }
                        $tid = id_value($tid);
                        if (!find_by_id($c['teams'], $tid) || isset($seen[$tid])) {
                            throw new CupError('Une équipe ne peut pas être affectée deux fois dans le tableau.');
                        }
                        $seen[$tid] = true;
                        $ordered[] = $tid;
                    }
                }
                // Generate EXACTLY N starting slots (never pad to 32/64, never create fake teams)
                $generated = build_knockout_bracket($participants, $ordered, $startDate, $venue);
                $c['rounds'] = $generated['rounds'];
                $c['matches'] = $generated['matches'];
                $c['tournamentSize'] = $generated['tournamentSize'];
                $c['drawSlots'] = $generated['drawSlots'];
                $c['roundByes'] = $generated['roundByes'];
                $c['bracketPublished'] = true;
                break;
            case 'assignBracketTeams':
                // Assign teams into the N starting slots (empty slots preserved as null, never fake teams)
                if (tournament_has_started($c)) {
                    throw new CupError('Impossible de modifier les emplacements : au moins un match a déjà commencé.');
                }
                $entries = list_value($raw['entries'] ?? null, 1, 256);
                $targetCount = validate_even_participants($raw['participants'] ?? ($c['tournamentSize'] ?: count($entries)));
                if (count($entries) > $targetCount) {
                    throw new CupError('Le nombre d’entrées dépasse le nombre d’emplacements du tableau.');
                }
                $palette = ['#334ba2', '#e86e4a', '#0f8c7b', '#b38635', '#35449b', '#a95675', '#3482a5', '#7463a3'];
                $slotIds = array_fill(0, $targetCount, null);
                $usedIds = [];
                foreach ($entries as $idx => $entry) {
                    if (!is_array($entry) || array_is_list($entry)) {
                        invalid();
                    }
                    $teamId = null;
                    if (!empty($entry['teamId'])) {
                        $tid = id_value($entry['teamId']);
                        if (!find_by_id($c['teams'], $tid)) {
                            throw new CupError('Équipe introuvable.');
                        }
                        $teamId = $tid;
                    } elseif (isset($entry['teamName']) && is_string($entry['teamName']) && trim($entry['teamName']) !== '') {
                        $tname = text_value($entry['teamName'], 2, 70);
                        $norm = normalized($tname);
                        foreach ($c['teams'] as $existing) {
                            if (normalized($existing['name']) === $norm) {
                                $teamId = $existing['id'];
                                break;
                            }
                        }
                        if ($teamId === null) {
                            $shortRaw = strtoupper(substr(preg_replace('/[^a-zA-Z0-9]/', '', $tname), 0, 3));
                            $short = strlen($shortRaw) >= 2 ? $shortRaw : 'T' . str_pad((string)(count($c['teams']) + 1), 2, '0', STR_PAD_LEFT);
                            $teamId = uuid();
                            $c['teams'][] = [
                                'id' => $teamId,
                                'name' => $tname,
                                'short' => $short,
                                'color' => $palette[(count($c['teams']) + $idx) % count($palette)],
                                'players' => [['id' => uuid(), 'firstName' => 'Capitaine', 'lastName' => $short, 'nickname' => '', 'number' => 1, 'role' => 'goalkeeper']],
                            ];
                        }
                    }
                    if ($teamId !== null) {
                        if (isset($usedIds[$teamId])) {
                            throw new CupError('Une équipe ne peut pas être affectée deux fois dans le tableau.');
                        }
                        $usedIds[$teamId] = true;
                        $slotIds[$idx] = $teamId;
                    }
                }
                // Preserve existing bracket & dates when tournamentSize matches; otherwise generate cleanly if acknowledged
                $existingR0 = array_values(array_filter($c['matches'], fn ($m) => (int)$m['round'] === 0));
                if ((int)($c['tournamentSize'] ?? 0) === $targetCount && count($existingR0) === intdiv($targetCount, 2)) {
                    foreach ($c['matches'] as &$m) {
                        if ((int)$m['round'] === 0) {
                            $p = (int)$m['position'];
                            $m['home'] = $slotIds[$p * 2] ?? null;
                            $m['away'] = $slotIds[$p * 2 + 1] ?? null;
                        }
                    }
                    unset($m);
                    $c['drawSlots'] = $slotIds;
                } else {
                    if (count($c['matches']) > 0 && ($raw['acknowledgeReset'] ?? false) !== true) {
                        throw new CupError('DOWNSTREAM_REVIEW_REQUIRED');
                    }
                    $firstDate = $c['matches'][0]['date'] ?? gmdate('Y-m-d\TH:i:s.000\Z', time() + 86400);
                    $venue = $c['matches'][0]['venue'] ?? 'Terrain CIEL';
                    $generated = build_knockout_bracket($targetCount, $slotIds, $firstDate, $venue);
                    $c['rounds'] = $generated['rounds'];
                    $c['matches'] = $generated['matches'];
                    $c['tournamentSize'] = $generated['tournamentSize'];
                    $c['drawSlots'] = $generated['drawSlots'];
                    $c['roundByes'] = $generated['roundByes'];
                }
                $c['bracketPublished'] = true;
                break;
            case 'confirmRoundBye':
                $round = int_value($raw['round'] ?? null, 1, 12);
                $teamId = id_value($raw['teamId'] ?? null);
                confirm_round_bye($c, $round, $teamId);
                break;
            case 'matchClock':
                $matchId = id_value($raw['id'] ?? null);
                $command = text_value($raw['command'] ?? null, 1, 40);
                apply_match_clock_command($c, $matchId, $command, $raw);
                break;
            case 'setMatchLineup':
                $matchId = id_value($raw['id'] ?? null);
                $side = choice($raw['side'] ?? null, ['home', 'away']);
                $fieldSize = int_value($raw['fieldSize'] ?? ($c['settings']['lineupSize'] ?? 6), 1, 15);
                $starters = is_array($raw['starters'] ?? null) ? $raw['starters'] : [];
                $bench = is_array($raw['bench'] ?? null) ? $raw['bench'] : [];
                $validated = boolean($raw['validated'] ?? true);
                set_match_team_lineup($c, $matchId, $side, $fieldSize, $starters, $bench, $validated);
                break;
            case 'substitute':
                $matchId = id_value($raw['id'] ?? null);
                $teamId = id_value($raw['teamId'] ?? null);
                $playerOutId = id_value($raw['playerOutId'] ?? null);
                $playerInId = id_value($raw['playerInId'] ?? null);
                $minute = isset($raw['minute']) && $raw['minute'] !== null && $raw['minute'] !== '' ? int_value($raw['minute'], 0, 240) : null;
                $period = isset($raw['period']) && is_string($raw['period']) ? $raw['period'] : '';
                $eventId = isset($raw['eventId']) && is_string($raw['eventId']) && $raw['eventId'] !== '' ? id_value($raw['eventId']) : null;
                apply_substitution($c, $matchId, $teamId, $playerOutId, $playerInId, $minute, $period, $eventId);
                break;
            case 'scheduleBulk':
                $updates = list_value($raw['matches'] ?? null, 1, 512);
                foreach ($updates as $u) {
                    if (!is_array($u) || array_is_list($u)) {
                        invalid();
                    }
                    $mid = id_value($u['id'] ?? null);
                    $date = date_value($u['date'] ?? null);
                    $venue = text_value($u['venue'] ?? null, 1, 100);
                    foreach ($c['matches'] as &$m) {
                        if ($m['id'] === $mid) {
                            $m['date'] = $date;
                            $m['venue'] = $venue;
                            break;
                        }
                    }
                    unset($m);
                }
                break;
            case 'live':
            case 'match':
                $m = match_value($raw['match'] ?? null);
                $old = find_by_id($c['matches'], $m['id']);
                // Prevent silent regulation duration changes once a match has started
                if ($old && isset($old['timing']) && ($old['timing']['periodState'] ?? 'scheduled') !== 'scheduled') {
                    $m['timing']['regulationMinutes'] = $old['timing']['regulationMinutes'];
                    $m['timing']['firstHalfMinutes'] = $old['timing']['firstHalfMinutes'];
                    $m['timing']['secondHalfMinutes'] = $old['timing']['secondHalfMinutes'];
                }
                if ($action === 'live') {
                    $m['status'] = 'live';
                    $m['validated'] = false;
                    $m['livePublished'] = true;
                    $m['homeScore'] ??= 0;
                    $m['awayScore'] ??= 0;
                }

                if ($m['status'] !== 'live' || $m['validated']) {
                    $m['livePublished'] = false;
                }

                $m['liveUpdatedAt'] = $old['liveUpdatedAt'] ?? null;
                $sameRoundCount = count(array_filter($c['matches'], fn ($x) => (int)$x['round'] === (int)$m['round']));
                $maxPos = max(2 ** max(0, count($c['rounds']) - $m['round'] - 1), $sameRoundCount + 1);
                if ($m['round'] >= count($c['rounds']) || $m['position'] >= $maxPos) {
                    throw new CupError('Tour ou position introuvable.');
                }

                foreach ($c['matches'] as $x) {
                    if ($x['id'] !== $m['id'] && $x['round'] === $m['round'] && $x['position'] === $m['position']) {
                        throw new CupError('Cette position du tableau est déjà occupée.');
                    }
                }

                if ($m['home'] && $m['home'] === $m['away']) {
                    throw new CupError('Une équipe ne peut pas jouer contre elle-même.');
                }

                foreach (['home' => 'sourceHome', 'away' => 'sourceAway'] as $side => $sourceKey) {
                    if ($m[$side] && !find_by_id($c['teams'], $m[$side])) {
                        throw new CupError('Équipe introuvable.');
                    }

                    if ($m[$sourceKey]) {
                        $s = find_by_id($c['matches'], $m[$sourceKey]);
                        if (!$s || $s['round'] !== $m['round'] - 1 || $s['id'] === $m['id']) {
                            throw new CupError('La source doit appartenir au tour précédent.');
                        }

                        foreach ($c['matches'] as $x) {
                            if ($x['id'] !== $m['id'] && ($x['sourceHome'] === $s['id'] || $x['sourceAway'] === $s['id'])) {
                                throw new CupError('Cette rencontre alimente déjà un autre tour.');
                            }
                        }
                        $m[$side] = $s['winnerId'];
                    }
                }

                if ($m['sourceHome'] && $m['sourceHome'] === $m['sourceAway']) {
                    throw new CupError('Les deux sources doivent être différentes.');
                }

                if ($m['home'] && $m['home'] === $m['away']) {
                    throw new CupError('Une équipe ne peut pas jouer contre elle-même.');
                }

                foreach ($c['matches'] as $x) {
                    if ($x['id'] !== $m['id']) {
                        if (($x['sourceHome'] === $m['id'] || $x['sourceAway'] === $m['id']) && $x['round'] !== $m['round'] + 1) {
                            throw new CupError('Cette rencontre est utilisée par le tour suivant.');
                        }

                        if ($x['round'] === $m['round']) {
                            foreach ([$m['home'], $m['away']] as $id) {
                                if ($id && in_array($id, [$x['home'], $x['away']], true)) {
                                    throw new CupError('Une équipe ne peut apparaître qu’une fois par tour.');
                                }
                            }
                        }
                    }
                }

                prepare_match_events($c, $m, $old);
                if ($m['validated']) {
                    validate_result($c, $m);
                }

                if ($m['livePublished']) {
                    validate_live_score($c, $m);
                    $m['liveUpdatedAt'] = now_iso();
                }

                if ($old && $old['winnerId']) {
                    if ($old['home'] !== $m['home'] || $old['away'] !== $m['away'] || !$m['validated'] || expected_winner($m) !== $old['winnerId']) {
                        if (($raw['acknowledgeReset'] ?? false) !== true) {
                            throw new CupError('DOWNSTREAM_REVIEW_REQUIRED');
                        }
                        reset_following($c, $m['id']);
                        $m['winnerId'] = null;
                    } else {
                        $m['winnerId'] = $old['winnerId'];
                    }
                } else {
                    $m['winnerId'] = null;
                }

                put_by_id($c['matches'], $m);
                if ((int)$m['round'] === 0 && is_array($c['drawSlots'] ?? null)) {
                    $c['drawSlots'][$m['position'] * 2] = $m['home'];
                    $c['drawSlots'][$m['position'] * 2 + 1] = $m['away'];
                }
                break;
            case 'winner':
                confirm_winner($c, id_value($raw['id'] ?? null), id_value($raw['winnerId'] ?? null), ($raw['acknowledgeReset'] ?? false) === true);
                break;
            case 'publishBracket':
                foreach ($c['matches'] as $m) {
                    foreach (['home' => 'sourceHome', 'away' => 'sourceAway'] as $side => $key) {
                        if ($m[$key] && (find_by_id($c['matches'], $m[$key])['winnerId'] ?? null) !== $m[$side]) {
                            throw new CupError('Vérifiez les équipes des tours suivants.');
                        }
                    }
                    if ($m['winnerId'] && (!$m['validated'] || expected_winner($m) !== $m['winnerId'])) {
                        throw new CupError('Un vainqueur ne correspond pas au résultat.');
                    }
                }
                $c['bracketPublished'] = true;
                break;
            case 'awards':
                $rawAwards = is_array($raw['awards'] ?? null) ? array_merge(['bestScorer' => ''], $raw['awards']) : $raw['awards'];
                $awards = obj($rawAwards, ['goalkeeper', 'mvp', 'team', 'bestScorer']);
                foreach ($awards as &$v) {
                    $v = text_value($v, 0, 100);
                }
                unset($v);
                $players = all_players($c);
                if ($awards['goalkeeper'] && (!($p = find_by_id($players, $awards['goalkeeper'])) || $p['role'] !== 'goalkeeper')) {
                    throw new CupError('Choisissez un gardien participant.');
                }
                if ($awards['mvp'] && !find_by_id($players, $awards['mvp'])) {
                    throw new CupError('Choisissez un joueur participant.');
                }
                if ($awards['bestScorer'] && !find_by_id($players, $awards['bestScorer'])) {
                    throw new CupError('Choisissez un buteur participant.');
                }
                if ($awards['team'] && !find_by_id($c['teams'], $awards['team'])) {
                    throw new CupError('Choisissez une équipe participante.');
                }
                $c['awards'] = $awards;
                break;
            case 'archiveEdition':
                if (($raw['acknowledgeReset'] ?? false) !== true) {
                    throw new CupError('DOWNSTREAM_REVIEW_REQUIRED');
                }
                $nextEdition = text_value($raw['nextEdition'] ?? null, 1, 40);
                $startFresh = ($raw['startFresh'] ?? false) === true;
                $finalMatches = array_values(array_filter($c['matches'], fn ($m) => $m['round'] === count($c['rounds']) - 1));
                $champId = count($finalMatches) === 1 && $finalMatches[0]['validated'] ? $finalMatches[0]['winnerId'] : null;
                $champTeam = $champId ? find_by_id($c['teams'], $champId) : null;
                $c['editionsArchive'][] = [
                    'id' => uuid(),
                    'edition' => $c['settings']['edition'],
                    'archivedAt' => now_iso(),
                    'champion' => $champTeam['name'] ?? '',
                    'teamsCount' => count($c['teams']),
                    'matchesCount' => count($c['matches']),
                    'validatedMatchesCount' => count(array_filter($c['matches'], fn ($m) => $m['validated'])),
                ];
                $c['settings']['edition'] = $nextEdition;
                if ($startFresh) {
                    $c['teams'] = [];
                    $c['matches'] = [];
                    $c['tournamentSize'] = 0;
                    $c['drawSlots'] = [];
                    $c['roundByes'] = [];
                    $c['awards'] = ['goalkeeper' => '', 'mvp' => '', 'team' => '', 'bestScorer' => ''];
                    $c['settings']['demo'] = false;
                }
                break;
            case 'registration':
                $id = id_value($raw['id'] ?? null);
                $status = choice($raw['status'] ?? null, ['approved', 'rejected']);
                $reg = query('SELECT * FROM rc_registrations WHERE id=? FOR UPDATE', [$id])->fetch();
                if (!$reg || $reg['status'] !== 'pending') {
                    throw new CupError('Cette inscription a déjà été traitée.');
                }

                if ($status === 'approved') {
                    foreach ($c['teams'] as $t) {
                        if (normalized($t['name']) === normalized($reg['name'])) {
                            throw new CupError('DUPLICATE_TEAM');
                        }
                    }

                    $players = roster(json_decode($reg['players'], true, 64, JSON_THROW_ON_ERROR));
                    $short = strtoupper(substr(preg_replace('/[^a-zA-Z]/', '', $reg['name']), 0, 3));
                    $c['teams'][] = ['id' => $id, 'name' => $reg['name'], 'short' => strlen($short) >= 2 ? $short : 'CUP', 'color' => '#34469c', 'players' => $players];
                } else {
                    query('DELETE FROM rc_player_claims WHERE registration_id=?', [$id]);
                }

                query('UPDATE rc_registrations SET status=?, normalized_hash=? WHERE id=?', [$status, $status === 'rejected' ? hash('sha256', $reg['normalized_hash'] . ':' . $id) : $reg['normalized_hash'], $id]);
                break;
            case 'readMessage':
                query('UPDATE rc_messages SET is_read=1 WHERE id=?', [id_value($raw['id'] ?? null)]);
                audit('admin.readMessage', (int)$identity['id'], $raw['id']);
                db()->commit();
                json_response(['ok' => true, 'cup' => present_cup($c)]);
                // no break
            case 'deleteMessage':
                $mid = id_value($raw['id'] ?? null);
                query('DELETE FROM rc_messages WHERE id=?', [$mid]);
                audit('admin.deleteMessage', (int)$identity['id'], $mid);
                db()->commit();
                json_response(['ok' => true, 'cup' => present_cup($c)]);
                // no break
            case 'adminCreate':
                $name = text_value($raw['name'] ?? null, 2, 100);
                $email = mb_strtolower(text_value($raw['email'] ?? null, 3, 180));
                if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                    invalid();
                }
                $password = checked_password($raw['password'] ?? null);
                if (query('SELECT id FROM rc_admins WHERE email=?', [$email])->fetch()) {
                    throw new CupError('Un administrateur utilise déjà cette adresse e-mail.');
                }
                $nextId = (int)query('SELECT COALESCE(MAX(id),0)+1 FROM rc_admins FOR UPDATE')->fetchColumn();
                query('INSERT INTO rc_admins (id,email,name,password_hash,auth_version,created_at) VALUES (?,?,?,?,1,?)', [$nextId, $email, $name, password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]), now_iso()]);
                audit('admin.createAdmin', (int)$identity['id'], (string)$nextId);
                db()->commit();
                json_response(['ok' => true, 'cup' => present_cup($c)]);
                // no break
            case 'adminResetPassword':
                $targetId = int_value($raw['adminId'] ?? null, 1, PHP_INT_MAX);
                $password = checked_password($raw['password'] ?? null);
                if (!query('SELECT id FROM rc_admins WHERE id=? FOR UPDATE', [$targetId])->fetch()) {
                    throw new CupError('Administrateur introuvable.');
                }
                query('UPDATE rc_admins SET password_hash=?, auth_version=auth_version+1 WHERE id=?', [password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]), $targetId]);
                audit('admin.resetPassword', (int)$identity['id'], (string)$targetId);
                db()->commit();
                json_response(['ok' => true, 'cup' => present_cup($c)]);
                // no break
            case 'adminDelete':
                $targetId = int_value($raw['adminId'] ?? null, 1, PHP_INT_MAX);
                if ($targetId === (int)$identity['id']) {
                    throw new CupError('Vous ne pouvez pas supprimer votre propre compte connecté.');
                }
                $count = (int)query('SELECT COUNT(*) FROM rc_admins FOR UPDATE')->fetchColumn();
                if ($count <= 1) {
                    throw new CupError('Au moins un compte administrateur doit rester actif.');
                }
                query('DELETE FROM rc_admins WHERE id=?', [$targetId]);
                audit('admin.deleteAdmin', (int)$identity['id'], (string)$targetId);
                db()->commit();
                json_response(['ok' => true, 'cup' => present_cup($c)]);
                // no break
            default:
                throw new CupError('UNKNOWN_ACTION');
        }

        save_cup($c, $revision);
        $pushWarning = false;
        $queued = 0;
        query('SAVEPOINT push_outbox');
        try {
            $queued = push_queue_changes($before, $c, $action);
        } catch (Throwable $e) {
            query('ROLLBACK TO SAVEPOINT push_outbox');
            log_exception($e);
            $pushWarning = true;
        }
        audit('admin.' . $action, (int)$identity['id'], is_string($raw['id'] ?? null) ? $raw['id'] : '');
        db()->commit();
        if ($queued > 0) {
            push_schedule_delivery();
        }
        json_response(['ok' => true, 'cup' => present_cup($c), 'pushWarning' => $pushWarning]);
    } catch (Throwable $e) {
        if (db()->inTransaction()) {
            db()->rollBack();
        }
        throw $e;
    }
}

function register_team(): void
{
    // Public team registration is permanently disabled in v2.0.0+.
    // Teams and players are created manually by the administration.
    throw new CupError('PUBLIC_REGISTRATION_DISABLED');
}

function contact_message(): void
{
    $d = json_body();
    if (array_diff(array_keys($d), ['name', 'email', 'message', 'website']) || !empty($d['website'])) {
        invalid();
    }
    $name = text_value($d['name'] ?? null, 2, 100);
    $email = text_value($d['email'] ?? null, 1, 180);
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        invalid();
    }
    $message = text_value($d['message'] ?? null, 10, 4000);
    rate_limit('contact');
    query('INSERT INTO rc_messages (id,name,email,message,created_at,is_read) VALUES (?,?,?,?,?,0)', [uuid(), $name, $email, $message, now_iso()]);
    json_response(['ok' => true], 201);
}

function handle_api(string $path): void
{
    try {
        $method = $_SERVER['REQUEST_METHOD'];
        if (str_starts_with($path, '/api/push/')) {
            handle_push_api($path);
        }
        if ($path === '/api/cup' && $method === 'GET') {
            json_response(public_cup(load_cup()));
        }

        if ($path === '/api/admin' && $method === 'GET') {
            admin_data();
        }

        if ($path === '/api/admin' && $method === 'POST') {
            admin_mutate();
        }

        if ($path === '/api/admin/upload' && $method === 'POST') {
            admin_upload_image();
        }

        if ($path === '/api/register' && $method === 'POST') {
            register_team();
        }

        if ($path === '/api/contact' && $method === 'POST') {
            contact_message();
        }

        if (in_array($path, ['/api/cup', '/api/admin', '/api/admin/upload', '/api/register', '/api/contact'], true)) {
            header('Allow: ' . (in_array($path, ['/api/cup'], true) ? 'GET' : ($path === '/api/admin' ? 'GET, POST' : 'POST')));
            json_response(['error' => 'METHOD_NOT_ALLOWED'], 405);
        }
        json_response(['error' => 'NOT_FOUND'], 404);
    } catch (Throwable $e) {
        api_error($e);
    }
}

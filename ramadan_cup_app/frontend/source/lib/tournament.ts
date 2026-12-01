import type { Cup, Lang, Match, Player, Team } from './types';

export function roundByesMap(cup: Cup): Record<string, string | null> {
  if (!cup.roundByes || Array.isArray(cup.roundByes)) return {};
  return cup.roundByes;
}

export function tournamentHasStarted(cup: Cup): boolean {
  if (
    cup.matches.some(
      m =>
        m.status === 'live' ||
        m.status === 'finished' ||
        m.validated ||
        Boolean(m.winnerId) ||
        m.homeScore !== null ||
        m.awayScore !== null ||
        m.events.length > 0
    )
  ) {
    return true;
  }
  return Object.values(roundByesMap(cup)).some(tid => typeof tid === 'string' && tid.length > 0);
}

export function validateEvenParticipantCount(
  raw: string,
  lang: Lang
): { valid: true; value: number } | { valid: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      valid: false,
      error:
        lang === 'ar'
          ? 'يرجى إدخال عدد الفرق.'
          : lang === 'en'
          ? 'Please enter the number of teams.'
          : 'Veuillez saisir un nombre d’équipes.',
    };
  }
  if (trimmed.includes('.') || trimmed.includes(',')) {
    return {
      valid: false,
      error:
        lang === 'ar'
          ? 'يجب أن يكون عدد الفرق عدداً صحيحاً دون فاصلة عشرية.'
          : lang === 'en'
          ? 'The number of teams must be a whole integer.'
          : 'Le nombre d’équipes doit être un nombre entier.',
    };
  }
  if (!/^-?\d+$/.test(trimmed)) {
    return {
      valid: false,
      error:
        lang === 'ar'
          ? 'يرجى إدخال عدد صحيح صالح.'
          : lang === 'en'
          ? 'Please enter a valid whole number.'
          : 'Le nombre d’équipes doit être un nombre entier.',
    };
  }
  const n = Number(trimmed);
  if (!Number.isSafeInteger(n) || n <= 0) {
    return {
      valid: false,
      error:
        lang === 'ar'
          ? 'يجب أن يكون عدد الفرق عدداً صحيحاً موجباً (2 على الأقل).'
          : lang === 'en'
          ? 'The number of teams must be a positive integer of at least 2.'
          : 'Le nombre d’équipes doit être un entier positif supérieur ou égal à 2.',
    };
  }
  if (n < 2) {
    return {
      valid: false,
      error:
        lang === 'ar'
          ? 'الحد الأدنى هو فريقان (2).'
          : lang === 'en'
          ? 'Minimum is 2 teams.'
          : 'Le nombre d’équipes doit être supérieur ou égal à 2.',
    };
  }
  if (n % 2 !== 0) {
    return {
      valid: false,
      error:
        lang === 'ar'
          ? 'يجب أن يكون عدد الفرق زوجياً لكي يحصل كل فريق على منافس في الدور الأول.'
          : lang === 'en'
          ? 'The number of teams must be even so every team has an opponent in the first round.'
          : 'Le nombre d’équipes doit être pair pour que chaque équipe ait un adversaire au premier tour.',
    };
  }
  if (n > 256) {
    return {
      valid: false,
      error:
        lang === 'ar'
          ? 'الحد الأقصى المدعوم هو 256 فريقاً.'
          : lang === 'en'
          ? 'Maximum supported participant count is 256.'
          : 'Le nombre maximal d’équipes supporté est 256.',
    };
  }
  return { valid: true, value: n };
}

export function evenBracketPlan(n: number) {
  const rounds: Array<{ round: number; teams: number; matches: number; hasBye: boolean }> = [];
  let k = n;
  let r = 0;
  while (k > 1) {
    const matches = Math.floor(k / 2);
    const hasBye = k % 2 === 1;
    rounds.push({ round: r, teams: k, matches, hasBye });
    k = matches + (hasBye ? 1 : 0);
    r++;
  }
  return {
    participants: n,
    firstRoundMatches: n / 2,
    totalMatches: n - 1,
    rounds,
    oddRounds: rounds.filter(x => x.hasBye),
  };
}

export function qualifiedTeamsForRound(cup: Cup, round: number): { ready: boolean; teams: string[] } {
  if (round <= 0) {
    const slots = (cup.drawSlots ?? []).filter((id): id is string => Boolean(id));
    return { ready: true, teams: slots };
  }
  const prevRound = round - 1;
  const prevMatches = cup.matches
    .filter(m => m.round === prevRound)
    .sort((a, b) => a.position - b.position);
  const byes = roundByesMap(cup);
  const teams: string[] = [];
  let ready = prevMatches.length > 0;

  if (Object.prototype.hasOwnProperty.call(byes, String(prevRound))) {
    const prevBye = byes[String(prevRound)];
    if (prevBye) teams.push(prevBye);
    else ready = false;
  }

  for (const m of prevMatches) {
    if (m.validated && m.winnerId) teams.push(m.winnerId);
    else ready = false;
  }

  return { ready, teams: Array.from(new Set(teams)) };
}

export function normalize(value: string) {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

export function registrationIsOpen(_cup: Cup, _now = Date.now()) {
  return false;
}

export function playerName(p: Player) {
  const base = `${p.firstName} ${p.lastName}`.trim();
  const nick = (p.nickname ?? '').trim();
  return nick ? `${base} (« ${nick} »)` : base;
}

export function playerTeam(cup: Cup, id: string) {
  return cup.teams.find(t => t.players.some(p => p.id === id));
}

export function findPlayer(cup: Cup, id: string) {
  return cup.teams.flatMap(t => t.players).find(p => p.id === id);
}

export function playerStats(cup: Cup, id: string) {
  const events = cup.matches
    .filter(m => m.validated)
    .flatMap(m => m.events)
    .filter(e => e.playerId === id);
  return {
    goals: events.filter(e => e.type === 'goal' || e.type === 'penalty_goal').length,
    ownGoals: events.filter(e => e.type === 'own_goal').length,
    yellow: events.filter(e => e.type === 'yellow').length,
    red: events.filter(e => e.type === 'red').length,
  };
}

export function scorers(cup: Cup) {
  const rows = cup.teams
    .flatMap(team => team.players.map(player => ({ player, team, ...playerStats(cup, player.id) })))
    .filter(x => x.goals > 0)
    .sort((a, b) => b.goals - a.goals || playerName(a.player).localeCompare(playerName(b.player)));
  return rows.map(r => ({ ...r, rank: rows.findIndex(x => x.goals === r.goals) + 1 }));
}

export function teamStats(cup: Cup, team: Team) {
  const base = team.players.reduce(
    (s, p) => {
      const pstat = playerStats(cup, p.id);
      return { goals: s.goals + pstat.goals, yellow: s.yellow + pstat.yellow, red: s.red + pstat.red };
    },
    { goals: 0, yellow: 0, red: 0 }
  );
  const validatedMatches = cup.matches.filter(
    m => m.validated && !m.bye && (m.home === team.id || m.away === team.id)
  );
  let wins = 0;
  let losses = 0;
  for (const m of validatedMatches) {
    const w = m.winnerId ?? expectedWinner(m);
    if (w === team.id) wins++;
    else if (w && w !== team.id) losses++;
  }
  return { ...base, played: validatedMatches.length, wins, losses };
}

export function eliminated(cup: Cup, teamId: string) {
  return cup.matches.some(
    m => m.validated && m.winnerId && [m.home, m.away].includes(teamId) && m.winnerId !== teamId
  );
}

export function champion(cup: Cup) {
  const finals = cup.matches.filter(m => m.round === cup.rounds.length - 1);
  return finals.length === 1 && finals[0].validated ? finals[0].winnerId : null;
}

export function descendants(cup: Cup, id: string): Match[] {
  const children = cup.matches.filter(m => m.sourceHome === id || m.sourceAway === id);
  return children.flatMap(m => [m, ...descendants(cup, m.id)]);
}

export function countSideGoals(match: Match, ownIds: Set<string>, opponentIds: Set<string>) {
  return match.events.filter(
    e =>
      ((e.type === 'goal' || e.type === 'penalty_goal') && ownIds.has(e.playerId)) ||
      (e.type === 'own_goal' && opponentIds.has(e.playerId))
  ).length;
}

export function validateResult(cup: Cup, m: Match) {
  if (m.bye) return;
  if (!m.home || !m.away || m.home === m.away) throw new Error('Les deux équipes doivent être définies.');
  if (m.homeScore === null || m.awayScore === null) throw new Error('Saisissez le score des deux équipes.');
  if (m.status !== 'finished') throw new Error('Le match doit être terminé pour valider son résultat.');
  const home = cup.teams.find(t => t.id === m.home);
  const away = cup.teams.find(t => t.id === m.away);
  const homeIds = new Set((home?.players ?? []).map(p => p.id));
  const awayIds = new Set((away?.players ?? []).map(p => p.id));
  const ids = new Set([...homeIds, ...awayIds]);
  if (m.events.some(e => !ids.has(e.playerId))) throw new Error('Un événement concerne un joueur hors de cette rencontre.');
  if (countSideGoals(m, homeIds, awayIds) !== m.homeScore || countSideGoals(m, awayIds, homeIds) !== m.awayScore) {
    throw new Error('Le nombre de buts par joueur doit correspondre au score.');
  }
  if ((m.homePenalties === null) !== (m.awayPenalties === null)) {
    throw new Error('Complétez les deux scores des tirs au but.');
  }
  if (m.homeScore !== m.awayScore && m.homePenalties !== null) {
    throw new Error('Les tirs au but ne concernent que les scores à égalité.');
  }
  if (m.homePenalties !== null && m.homePenalties === m.awayPenalties) {
    throw new Error('Les tirs au but doivent départager les équipes.');
  }
}

export function expectedWinner(m: Match) {
  if (m.bye) return m.home ?? m.away;
  if (m.homeScore === null || m.awayScore === null) return null;
  if (m.homeScore > m.awayScore) return m.home;
  if (m.awayScore > m.homeScore) return m.away;
  if (m.homePenalties !== null && m.awayPenalties !== null) {
    if (m.homePenalties > m.awayPenalties) return m.home;
    if (m.awayPenalties > m.homePenalties) return m.away;
  }
  return null;
}

export function confirmWinner(cup: Cup, id: string, winner: string, review: boolean) {
  const match = cup.matches.find(m => m.id === id);
  if (!match) throw new Error('Match introuvable.');
  if (!match.validated) throw new Error('Validez le résultat avant de confirmer le vainqueur.');
  if (![match.home, match.away].includes(winner) || expectedWinner(match) !== winner) {
    throw new Error('Le vainqueur doit correspondre au score ou aux tirs au but.');
  }
  const corrected = Boolean(match.winnerId && match.winnerId !== winner);
  const affected = descendants(cup, id);
  if (corrected && !review) throw new Error('DOWNSTREAM_REVIEW_REQUIRED');
  if (corrected) {
    cup.bracketPublished = false;
    for (const next of affected) {
      next.winnerId = null;
      next.validated = false;
      next.status = 'scheduled';
      next.phase = '';
      next.liveMinute = null;
      next.homeScore = null;
      next.awayScore = null;
      next.homePenalties = null;
      next.awayPenalties = null;
      next.events = [];
      if (next.sourceHome && affected.some(m => m.id === next.sourceHome)) next.home = null;
      if (next.sourceAway && affected.some(m => m.id === next.sourceAway)) next.away = null;
    }
  }
  match.winnerId = winner;
  for (const next of cup.matches) {
    if (next.sourceHome === id) next.home = winner;
    if (next.sourceAway === id) next.away = winner;
  }
  return cup;
}

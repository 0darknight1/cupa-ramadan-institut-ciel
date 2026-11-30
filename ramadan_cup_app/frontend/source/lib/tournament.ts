import type { Cup, Match, Player, Team } from './types';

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

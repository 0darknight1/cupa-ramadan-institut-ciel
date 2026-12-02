export type Lang = 'fr' | 'en' | 'ar';
export type Text3 = Record<Lang, string>;
export type Player = {
  id: string;
  firstName: string;
  lastName: string;
  nickname?: string;
  number: number;
  role: 'player' | 'goalkeeper';
};
export type Team = {
  id: string;
  name: string;
  short: string;
  color: string;
  players: Player[];
};
export type MatchEventType =
  | 'goal'
  | 'own_goal'
  | 'yellow'
  | 'red'
  | 'injury'
  | 'substitution'
  | 'penalty_goal'
  | 'penalty_miss';
export type MatchEvent = {
  id?: string;
  playerId: string;
  playerInId?: string | null;
  teamId?: string | null;
  period?: MatchPhase | null;
  type: MatchEventType;
  minute: number | null;
  occurredAt?: string | null;
  recordedAt?: string | null;
  occurredLocal?: string | null;
};
export type TeamMatchLineup = {
  starters: string[];
  initialBench: string[];
  onField: string[];
  bench: string[];
  validated: boolean;
};
export type MatchLineups = {
  fieldSize: number;
  home: TeamMatchLineup;
  away: TeamMatchLineup;
};
export type MatchPhase = '' | 'first_half' | 'half_time' | 'second_half' | 'extra_time' | 'penalties';
export type MatchStatus = 'scheduled' | 'live' | 'finished' | 'postponed' | 'cancelled';
export type MatchPeriodState = 'scheduled' | 'first_half' | 'half_time' | 'second_half' | 'finished';
export type MatchTiming = {
  regulationMinutes: number;
  firstHalfMinutes: number;
  secondHalfMinutes: number;
  firstHalfAddedMinutes: number;
  secondHalfAddedMinutes: number;
  periodState: MatchPeriodState;
  running: boolean;
  periodStartedAt: string | null;
  periodElapsedSec: number;
  firstHalfFinalSec: number;
  secondHalfFinalSec: number;
};
export type Match = {
  id: string;
  round: number;
  position: number;
  home: string | null;
  away: string | null;
  sourceHome: string | null;
  sourceAway: string | null;
  date: string;
  venue: string;
  status: MatchStatus;
  phase?: MatchPhase;
  liveMinute?: number | null;
  bye?: boolean;
  timing?: MatchTiming;
  lineups?: MatchLineups;
  homeScore: number | null;
  awayScore: number | null;
  homePenalties: number | null;
  awayPenalties: number | null;
  events: MatchEvent[];
  validated: boolean;
  winnerId: string | null;
  livePublished?: boolean;
  liveUpdatedAt?: string | null;
};
export type HistoryEdition = {
  id: string;
  title: string;
  text: Text3;
  image: string;
  champion?: string;
};
export type RuleArticle = {
  id: string;
  number: string;
  title: Text3;
  body: Text3;
};
export type RulesConfig = {
  version: number;
  updatedAt?: string;
  incompleteNotice: Text3;
  preamble: Text3;
  articles: RuleArticle[];
  closing: Text3;
};
export type ArchivedEdition = {
  id: string;
  edition: string;
  archivedAt: string;
  champion: string;
  teamsCount: number;
  matchesCount: number;
  validatedMatchesCount: number;
};
export type Settings = {
  edition: string;
  registrationOpen: string;
  registrationClose: string;
  registrationEnabled: boolean;
  demo: boolean;
  email: string;
  phone: string;
  address: Text3;
  intro: Text3;
  history: HistoryEdition[];
  rules: RulesConfig;
  lineupSize?: number;
};
export type DatePresentation = Record<
  string,
  Record<Lang, { date: string; full: string; time: string; day: string; local?: string; preciseTime?: string }>
>;
export type Cup = {
  presentation?: DatePresentation;
  generatedAt?: number;
  settings: Settings;
  teams: Team[];
  matches: Match[];
  rounds: Text3[];
  bracketPublished: boolean;
  tournamentSize?: number;
  drawSlots?: Array<string | null>;
  roundByes?: Record<string, string | null> | [];
  awards: { goalkeeper: string; mvp: string; team: string; bestScorer?: string };
  editionsArchive?: ArchivedEdition[];
  revision: number;
};
export type Registration = { id: string; name: string; players: Player[]; status: string; createdAt: string };
export type ContactMessage = { id: string; name: string; email: string; message: string; createdAt: string; read: number };
export type AdminUser = { id: number; email: string; name: string; createdAt: string };
export type AuditEntry = {
  id: number;
  adminId: number | null;
  adminName: string | null;
  action: string;
  entityId: string;
  requestId: string;
  createdAt: string;
};
export type AdminData = {
  adminId?: number;
  registrations: Registration[];
  messages: ContactMessage[];
  admins: AdminUser[];
  audit: AuditEntry[];
};

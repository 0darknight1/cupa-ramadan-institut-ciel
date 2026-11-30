'use client';
import { useState, type FormEvent } from 'react';
import Link from '@/components/site-link';
import {
  Archive,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  Download,
  GitBranch,
  Goal,
  KeyRound,
  Plus,
  Radio,
  Save,
  Shield,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Crest, Empty, Modal, Notice, Tag, useCup, matchStatusLabel } from '@/components/cup-ui';
import { dateLabel, timeLabel } from '@/lib/i18n';
import { phaseLabels } from '@/lib/design';
import { defaultRules } from '@/lib/rules-default';
import { playerName, playerStats, scorers } from '@/lib/tournament';
import { newMatchEvent } from '@/lib/events';
import type {
  AdminUser,
  AuditEntry,
  Lang,
  Match,
  MatchEventType,
  MatchPhase,
  MatchStatus,
  Player,
  RulesConfig,
  Team,
  Text3,
} from '@/lib/types';

type MutateFn = (payload: Record<string, unknown>) => Promise<boolean>;

function Text3Box({
  label,
  value,
  onChange,
  rows = 3,
}: {
  label: string;
  value: Text3;
  onChange: (v: Text3) => void;
  rows?: number;
}) {
  return (
    <div className="text3-editor">
      <h4>{label}</h4>
      {(['fr', 'ar', 'en'] as Lang[]).map(l => (
        <label className="field" key={l}>
          <span>{l.toUpperCase()}</span>
          <textarea
            rows={rows}
            maxLength={12000}
            dir={l === 'ar' ? 'rtl' : 'ltr'}
            value={value[l] ?? ''}
            onChange={e => onChange({ ...value, [l]: e.target.value })}
          />
        </label>
      ))}
    </div>
  );
}

/** 1. EDITIONS & ARCHIVES */
export function AdminEditions({ busy, mutate }: { busy: boolean; mutate: MutateFn }) {
  const { cup, lang, t } = useCup();
  const [nextEdition, setNextEdition] = useState('2027 / 2028');
  const [startFresh, setStartFresh] = useState(false);
  const [ack, setAck] = useState(false);
  const archive = cup.editionsArchive ?? [];

  return (
    <div className="admin-stack">
      <section className="panel admin-form">
        <h2>
          <Archive size={22} /> {t.editionsNav}
        </h2>
        <p className="form-help">
          {t.edition} : <strong>{cup.settings.edition}</strong> · {cup.teams.length} {t.participants} ·{' '}
          {cup.matches.length} {t.matches.toLowerCase()}
        </p>
        <form
          onSubmit={async e => {
            e.preventDefault();
            if (await mutate({ action: 'archiveEdition', nextEdition, startFresh, acknowledgeReset: ack })) {
              setAck(false);
            }
          }}
        >
          <label className="field">
            <span>{t.newEdition}</span>
            <input required maxLength={40} value={nextEdition} onChange={e => setNextEdition(e.target.value)} />
          </label>
          <label className="checkbox-field">
            <input type="checkbox" checked={startFresh} onChange={e => setStartFresh(e.target.checked)} />
            <span>
              {lang === 'ar'
                ? 'بدء جدول وفرق فارغة للدورة الجديدة بعد أرشفة ملخص الدورة الحالية'
                : lang === 'en'
                ? 'Start the new edition with an empty bracket and roster after archiving a summary of the current edition'
                : 'Démarrer la nouvelle édition avec un tableau et des équipes vides après archivage du bilan actuel'}
            </span>
          </label>
          <label className="checkbox-field">
            <input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} />
            <span>
              {lang === 'ar'
                ? 'أؤكد أرشفة الدورة الحالية والانتقال إلى الدورة الجديدة'
                : lang === 'en'
                ? 'I confirm archiving the current edition and switching to the new edition'
                : 'Je confirme l’archivage de l’édition actuelle et le passage à la nouvelle édition'}
            </span>
          </label>
          <button className="btn btn-red" disabled={busy || !ack}>
            <Archive size={15} /> {t.confirm}
          </button>
        </form>
      </section>

      <section className="panel admin-form">
        <h3>{t.history}</h3>
        {archive.length === 0 ? (
          <Empty>{t.noRegistrations}</Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t.edition}</th>
                  <th>{t.champion}</th>
                  <th>{t.teams}</th>
                  <th>{t.matches}</th>
                  <th>{t.dateTime}</th>
                </tr>
              </thead>
              <tbody>
                {archive.map(a => (
                  <tr key={a.id}>
                    <td>
                      <strong>{a.edition}</strong>
                    </td>
                    <td>{a.champion || t.toAnnounce}</td>
                    <td>{a.teamsCount}</td>
                    <td>
                      {a.validatedMatchesCount} / {a.matchesCount}
                    </td>
                    <td>{a.archivedAt.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/** 2. TOURNAMENTS: EMPTY BRACKET GENERATOR (2..128) + BULK SEQUENTIAL DRAW ENTRY + EXPORT */
export function AdminTournaments({ busy, mutate }: { busy: boolean; mutate: MutateFn }) {
  const { cup, lang, t } = useCup();
  const presets = [2, 4, 8, 16, 32, 64, 128];
  const [participants, setParticipants] = useState<number>(8);
  const [venue, setVenue] = useState('Terrain CIEL');
  const [startDate, setStartDate] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  const [ackGen, setAckGen] = useState(false);

  // Bulk sequential team entry matching offline draw order
  const [drawText, setDrawText] = useState('');
  const [ackDraw, setAckDraw] = useState(false);

  function fillFromExistingTeams() {
    setDrawText(cup.teams.map(tm => tm.name).join('\n'));
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(cup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ramadan-cup-${cup.settings.edition.replace(/[^a-zA-Z0-9_-]/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function generateEmpty(e: FormEvent) {
    e.preventDefault();
    const ok = await mutate({
      action: 'generateBracket',
      participants,
      venue,
      startDate: new Date(startDate + 'Z').toISOString(),
      orderedTeamIds: [],
      acknowledgeReset: cup.matches.length === 0 ? true : ackGen,
    });
    if (ok) setAckGen(false);
  }

  async function applySequentialDraw(e: FormEvent) {
    e.preventDefault();
    const lines = drawText
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean);
    if (lines.length < 2) return;
    const entries = lines.map(name => ({ teamName: name }));
    const ok = await mutate({
      action: 'assignBracketTeams',
      participants: Math.max(participants, entries.length),
      entries,
      acknowledgeReset: cup.matches.every(m => !m.validated || m.bye) ? true : ackDraw,
    });
    if (ok) setAckDraw(false);
  }

  return (
    <div className="admin-stack">
      <section className="panel admin-form">
        <div className="admin-section-head">
          <h2>
            <GitBranch size={22} /> {t.tournamentsNav}
          </h2>
          <div className="review-actions">
            <button type="button" className="btn btn-ghost" onClick={exportJson}>
              <Download size={15} /> JSON
            </button>
            <Link className="btn btn-ghost" href="/tournoi">
              {t.bracket} <ArrowUpRight size={14} />
            </Link>
          </div>
        </div>

        <form onSubmit={generateEmpty}>
          <h3>
            {lang === 'ar'
              ? 'إنشاء جدول خروج المغلوب (2 إلى 128 فريقاً)'
              : lang === 'en'
              ? 'Generate empty knockout bracket (2 to 128 teams)'
              : 'Générer un tableau à élimination directe vide (2 à 128 équipes)'}
          </h3>
          <div className="preset-chips">
            {presets.map(n => (
              <button
                type="button"
                key={n}
                className={`btn btn-ghost chip-btn ${participants === n ? 'active' : ''}`}
                onClick={() => setParticipants(n)}
              >
                {n} {t.participants}
              </button>
            ))}
          </div>
          <div className="form-grid">
            <label className="field">
              <span>
                {lang === 'ar'
                  ? 'عدد الفرق (يُضاف الإعفاء تلقائياً للأعداد غير الزوجية)'
                  : lang === 'en'
                  ? 'Participant count (automatic byes for non-powers of 2)'
                  : 'Nombre exact d’équipes (exemptions automatiques si hors puissance de 2)'}
              </span>
              <input
                type="number"
                min={2}
                max={128}
                required
                value={participants}
                onChange={e => setParticipants(Math.max(2, Math.min(128, Number(e.target.value) || 2)))}
              />
            </label>
            <label className="field">
              <span>{t.dateTime} (UTC)</span>
              <input
                type="datetime-local"
                required
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
              />
            </label>
            <label className="field">
              <span>{t.venue}</span>
              <input required maxLength={100} value={venue} onChange={e => setVenue(e.target.value)} />
            </label>
          </div>
          {cup.matches.length > 0 && (
            <label className="checkbox-field">
              <input type="checkbox" checked={ackGen} onChange={e => setAckGen(e.target.checked)} />
              <span>
                {lang === 'ar'
                  ? 'أؤكد استبدال جدول المباريات الحالي بالجدول الجديد'
                  : lang === 'en'
                  ? 'I confirm replacing the current bracket matches with the newly generated empty bracket'
                  : 'Je confirme le remplacement des rencontres actuelles par le nouveau tableau vide'}
              </span>
            </label>
          )}
          <button className="btn btn-navy" disabled={busy || (cup.matches.length > 0 && !ackGen)}>
            <GitBranch size={15} />{' '}
            {lang === 'ar' ? 'إنشاء جدول فارغ' : lang === 'en' ? 'Generate empty bracket' : 'Générer le tableau vide'}
          </button>
        </form>
      </section>

      <section className="panel admin-form">
        <form onSubmit={applySequentialDraw}>
          <div className="admin-section-head">
            <h2>
              {lang === 'ar'
                ? 'إدخال الفرق بالتسلسل حسب القرعة'
                : lang === 'en'
                ? 'Bulk sequential team entry (offline draw order)'
                : 'Saisie séquentielle en masse (ordre du tirage au sort)'}
            </h2>
            <button type="button" className="btn btn-ghost" onClick={fillFromExistingTeams}>
              <Users size={15} />{' '}
              {lang === 'ar' ? 'تعبئة الفرق الحالية' : lang === 'en' ? 'Load current teams' : 'Charger les équipes existantes'}
            </button>
          </div>
          <p className="form-help">
            {lang === 'ar'
              ? 'أدخل اسماً واحداً لكل فريق في كل سطر حسب ترتيب القرعة (المباراة 1: السطر 1 ضد 2، المباراة 2: السطر 3 ضد 4...). تُنشأ الفرق الجديدة تلقائياً دون قوائم منسدلة.'
              : lang === 'en'
              ? 'Enter one team name per line in exact offline draw order (Match 1: line 1 vs line 2, Match 2: line 3 vs line 4…). Existing teams are matched automatically; new team names are created automatically.'
              : 'Saisissez un nom d’équipe par ligne dans l’ordre exact du tirage au sort (Match 1 : ligne 1 vs ligne 2, Match 2 : ligne 3 vs ligne 4…). Les équipes existantes sont reliées automatiquement et les nouvelles sont créées sans menu déroulant.'}
          </p>
          <label className="field">
            <span>
              {t.teams} ({drawText.split(/\r?\n/).filter(l => l.trim()).length})
            </span>
            <textarea
              rows={10}
              placeholder={'Atlas FC\nLes Phénix\nTingis Lions\nÉtoile CIEL\n...'}
              value={drawText}
              onChange={e => setDrawText(e.target.value)}
            />
          </label>
          {cup.matches.some(m => m.validated && !m.bye) && (
            <label className="checkbox-field">
              <input type="checkbox" checked={ackDraw} onChange={e => setAckDraw(e.target.checked)} />
              <span>{t.acknowledge}</span>
            </label>
          )}
          <button
            className="btn btn-red"
            disabled={
              busy ||
              drawText.split(/\r?\n/).filter(l => l.trim()).length < 2 ||
              (cup.matches.some(m => m.validated && !m.bye) && !ackDraw)
            }
          >
            <Check size={15} />{' '}
            {lang === 'ar' ? 'تطبيق ترتيب القرعة على الجدول' : lang === 'en' ? 'Apply draw order to bracket' : 'Appliquer le tirage au tableau'}
          </button>
        </form>
      </section>
    </div>
  );
}

/** 3. PLAYERS DIRECTORY & EDITOR (allows duplicate names & nicknames!) */
export function AdminPlayers({ busy, mutate }: { busy: boolean; mutate: MutateFn }) {
  const { cup, lang, t } = useCup();
  const [teamFilter, setTeamFilter] = useState('');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [targetTeamId, setTargetTeamId] = useState(cup.teams[0]?.id ?? '');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [nickname, setNickname] = useState('');
  const [number, setNumber] = useState(10);
  const [role, setRole] = useState<'player' | 'goalkeeper'>('player');

  const all = cup.teams.flatMap(team =>
    team.players.map(player => ({ team, player, stats: playerStats(cup, player.id) }))
  );
  const filtered = all.filter(
    row =>
      (!teamFilter || row.team.id === teamFilter) &&
      (!search ||
        `${row.player.firstName} ${row.player.lastName} ${row.player.nickname ?? ''} ${row.team.name}`
          .toLocaleLowerCase()
          .includes(search.toLocaleLowerCase()))
  );

  async function addPlayer(e: FormEvent) {
    e.preventDefault();
    const team = cup.teams.find(tm => tm.id === targetTeamId);
    if (!team) return;
    const usedNumbers = new Set(team.players.map(p => p.number));
    let shirt = number;
    while (usedNumbers.has(shirt) && shirt < 99) shirt++;
    const updated: Team = {
      ...team,
      players: [
        ...team.players,
        { id: crypto.randomUUID(), firstName: firstName.trim(), lastName: lastName.trim(), nickname: nickname.trim(), number: shirt, role },
      ],
    };
    if (await mutate({ action: 'team', team: updated })) {
      setFirstName('');
      setLastName('');
      setNickname('');
      setAdding(false);
    }
  }

  return (
    <div className="admin-stack">
      <div className="admin-section-head">
        <h2>
          {t.playersNav} ({all.length})
        </h2>
        <button className="btn btn-navy" disabled={!cup.teams.length} onClick={() => { setTargetTeamId(cup.teams[0]?.id ?? ''); setAdding(true); }}>
          <Plus size={15} /> {t.addPlayer}
        </button>
      </div>

      <div className="filter-bar">
        <select value={teamFilter} onChange={e => setTeamFilter(e.target.value)}>
          <option value="">{t.filterTeam}</option>
          {cup.teams.map(tm => (
            <option key={tm.id} value={tm.id}>
              {tm.name}
            </option>
          ))}
        </select>
        <input
          placeholder={t.player + ' / ' + t.nickname + '…'}
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      <div className="panel table-panel">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{t.number}</th>
                <th>{t.player}</th>
                <th>{t.nickname}</th>
                <th>{t.team}</th>
                <th>{t.role}</th>
                <th>{t.goals}</th>
                <th>{t.yellow}</th>
                <th>{t.red}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(({ team, player, stats }) => (
                <tr key={player.id}>
                  <td className="shirt-number">{String(player.number).padStart(2, '0')}</td>
                  <td>
                    <strong>
                      {player.firstName} {player.lastName}
                    </strong>
                  </td>
                  <td className="muted-text">{player.nickname || '—'}</td>
                  <td>
                    <span className="table-team">
                      <Crest team={team} size={20} /> {team.name}
                    </span>
                  </td>
                  <td>{player.role === 'goalkeeper' ? t.goalkeeper : t.fieldPlayer}</td>
                  <td>{stats.goals}</td>
                  <td>{stats.yellow}</td>
                  <td>{stats.red}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {adding && (
        <Modal title={t.addPlayer} onClose={() => setAdding(false)}>
          <form onSubmit={addPlayer}>
            <label className="field">
              <span>{t.team}</span>
              <select required value={targetTeamId} onChange={e => setTargetTeamId(e.target.value)}>
                {cup.teams.map(tm => (
                  <option key={tm.id} value={tm.id}>
                    {tm.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="form-grid">
              <label className="field">
                <span>{t.firstName} *</span>
                <input required maxLength={80} value={firstName} onChange={e => setFirstName(e.target.value)} />
              </label>
              <label className="field">
                <span>{t.lastName} *</span>
                <input required maxLength={80} value={lastName} onChange={e => setLastName(e.target.value)} />
              </label>
            </div>
            <div className="form-grid">
              <label className="field">
                <span>{t.nickname}</span>
                <input maxLength={80} value={nickname} onChange={e => setNickname(e.target.value)} />
              </label>
              <label className="field">
                <span>{t.number}</span>
                <input type="number" min={1} max={99} required value={number} onChange={e => setNumber(Number(e.target.value))} />
              </label>
              <label className="field">
                <span>{t.role}</span>
                <select value={role} onChange={e => setRole(e.target.value as 'player' | 'goalkeeper')}>
                  <option value="player">{t.fieldPlayer}</option>
                  <option value="goalkeeper">{t.goalkeeper}</option>
                </select>
              </label>
            </div>
            <p className="form-help">
              {lang === 'ar'
                ? 'يُسمح بتكرار الأسماء والألقاب؛ لكل لاعب معرّف داخلي فريد.'
                : lang === 'en'
                ? 'Identical names and nicknames are allowed; every player gets a unique internal ID.'
                : 'Les homonymes et surnoms identiques sont autorisés ; chaque joueur reçoit un identifiant interne unique.'}
            </p>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setAdding(false)}>
                {t.cancel}
              </button>
              <button className="btn btn-red" disabled={busy}>
                <Save size={15} /> {t.save}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

/** 4. BULK PLANNING / SCHEDULE */
export function AdminSchedule({ busy, mutate }: { busy: boolean; mutate: MutateFn }) {
  const { cup, lang, t } = useCup();
  const [rows, setRows] = useState(() =>
    [...cup.matches]
      .sort((a, b) => a.round - b.round || a.position - b.position)
      .map(m => ({ id: m.id, date: m.date.slice(0, 16), venue: m.venue }))
  );

  return (
    <form
      className="panel admin-form"
      onSubmit={e => {
        e.preventDefault();
        void mutate({
          action: 'scheduleBulk',
          matches: rows.map(r => ({ id: r.id, date: new Date(r.date + 'Z').toISOString(), venue: r.venue })),
        });
      }}
    >
      <div className="admin-section-head">
        <h2>
          <CalendarDays size={22} /> {t.scheduleNav}
        </h2>
        <button className="btn btn-red" disabled={busy || !rows.length}>
          <Save size={15} /> {t.save}
        </button>
      </div>
      <p className="form-help">{t.dateHelp}</p>
      {rows.length === 0 ? (
        <Empty>{t.noMatches}</Empty>
      ) : (
        <div className="schedule-bulk-list">
          {rows.map((row, idx) => {
            const m = cup.matches.find(x => x.id === row.id);
            if (!m) return null;
            return (
              <div className="schedule-bulk-row" key={row.id}>
                <div className="schedule-bulk-info">
                  <small>{cup.rounds[m.round]?.[lang]}</small>
                  <strong>
                    {cup.teams.find(x => x.id === m.home)?.name ?? t.toDetermine} vs{' '}
                    {cup.teams.find(x => x.id === m.away)?.name ?? t.toDetermine}
                  </strong>
                </div>
                <input
                  type="datetime-local"
                  required
                  value={row.date}
                  onChange={e =>
                    setRows(prev => prev.map((r, i) => (i === idx ? { ...r, date: e.target.value } : r)))
                  }
                />
                <input
                  required
                  maxLength={100}
                  value={row.venue}
                  onChange={e =>
                    setRows(prev => prev.map((r, i) => (i === idx ? { ...r, venue: e.target.value } : r)))
                  }
                />
              </div>
            );
          })}
        </div>
      )}
    </form>
  );
}

/** 5. LIVE SCORE CONTROL CONSOLE */
export function AdminLiveConsole({
  busy,
  mutate,
  onEditMatch,
}: {
  busy: boolean;
  mutate: MutateFn;
  onEditMatch: (m: Match) => void;
}) {
  const { cup, lang, t } = useCup();
  const playable = cup.matches.filter(m => m.home && m.away && !m.validated && !m.bye);
  const [activeId, setActiveId] = useState<string>(
    () => playable.find(m => m.status === 'live')?.id ?? playable[0]?.id ?? ''
  );
  const match = cup.matches.find(m => m.id === activeId) ?? playable[0];

  const [evPlayer, setEvPlayer] = useState('');
  const [evType, setEvType] = useState<MatchEventType>('goal');
  const [evMinute, setEvMinute] = useState('');

  if (!match) {
    return (
      <div className="panel admin-form">
        <h2>
          <Radio size={22} /> {t.liveNav}
        </h2>
        <Empty>{t.noMatches}</Empty>
      </div>
    );
  }

  const home = cup.teams.find(tm => tm.id === match.home);
  const away = cup.teams.find(tm => tm.id === match.away);
  const allMatchPlayers = [
    ...(home?.players ?? []).map(p => ({ ...p, teamName: home?.name ?? '', side: 'home' as const })),
    ...(away?.players ?? []).map(p => ({ ...p, teamName: away?.name ?? '', side: 'away' as const })),
  ];

  async function savePatch(patch: Partial<Match>, publishLive = true) {
    const next: Match = {
      ...match,
      ...patch,
      homeScore: patch.homeScore !== undefined ? patch.homeScore : match.homeScore ?? 0,
      awayScore: patch.awayScore !== undefined ? patch.awayScore : match.awayScore ?? 0,
    };
    await mutate({ action: publishLive ? 'live' : 'match', match: next });
  }

  async function quickAddEvent(e: FormEvent) {
    e.preventDefault();
    const pid = evPlayer || allMatchPlayers[0]?.id;
    if (!pid) return;
    const min = evMinute === '' ? match.liveMinute ?? null : Number(evMinute);
    const ev = { ...newMatchEvent(pid, evType), minute: min };
    const pInfo = allMatchPlayers.find(p => p.id === pid);
    let hScore = match.homeScore ?? 0;
    let aScore = match.awayScore ?? 0;
    if (evType === 'goal' || evType === 'penalty_goal') {
      if (pInfo?.side === 'home') hScore++;
      else if (pInfo?.side === 'away') aScore++;
    } else if (evType === 'own_goal') {
      if (pInfo?.side === 'home') aScore++;
      else if (pInfo?.side === 'away') hScore++;
    }
    await savePatch(
      {
        status: 'live',
        livePublished: true,
        homeScore: hScore,
        awayScore: aScore,
        liveMinute: min,
        events: [...match.events, ev],
      },
      true
    );
    setEvMinute('');
  }

  const phases: MatchPhase[] = ['first_half', 'half_time', 'second_half', 'extra_time', 'penalties'];

  return (
    <div className="admin-stack">
      <section className="panel admin-form">
        <div className="admin-section-head">
          <h2>
            <Radio size={22} className="red-text" /> {t.liveNav}
          </h2>
          <select value={match.id} onChange={e => setActiveId(e.target.value)}>
            {playable.map(m => (
              <option key={m.id} value={m.id}>
                {cup.teams.find(x => x.id === m.home)?.name} vs {cup.teams.find(x => x.id === m.away)?.name} (
                {matchStatusLabel(m, t)})
              </option>
            ))}
          </select>
        </div>

        <div className="live-console-board">
          <div className="live-console-team">
            <Crest team={home} size={46} />
            <strong>{home?.name}</strong>
            <div className="score-stepper">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy || (match.homeScore ?? 0) <= 0}
                onClick={() => savePatch({ homeScore: Math.max(0, (match.homeScore ?? 0) - 1) }, match.status === 'live')}
              >
                -
              </button>
              <span>{match.homeScore ?? 0}</span>
              <button
                type="button"
                className="btn btn-navy"
                disabled={busy}
                onClick={() => savePatch({ homeScore: (match.homeScore ?? 0) + 1 }, true)}
              >
                +
              </button>
            </div>
          </div>

          <div className="live-console-center">
            <Tag tone={match.livePublished ? 'red' : ''}>
              {match.livePublished ? t.liveScores : matchStatusLabel(match, t)}
            </Tag>
            <div className="live-minute-box">
              <label>
                <span>{t.liveMinuteLabel}</span>
                <input
                  type="number"
                  min={0}
                  max={150}
                  value={match.liveMinute ?? ''}
                  placeholder="0"
                  onChange={e =>
                    void savePatch(
                      { liveMinute: e.target.value === '' ? null : Number(e.target.value) },
                      match.status === 'live'
                    )
                  }
                />
              </label>
            </div>
          </div>

          <div className="live-console-team">
            <Crest team={away} size={46} />
            <strong>{away?.name}</strong>
            <div className="score-stepper">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy || (match.awayScore ?? 0) <= 0}
                onClick={() => savePatch({ awayScore: Math.max(0, (match.awayScore ?? 0) - 1) }, match.status === 'live')}
              >
                -
              </button>
              <span>{match.awayScore ?? 0}</span>
              <button
                type="button"
                className="btn btn-navy"
                disabled={busy}
                onClick={() => savePatch({ awayScore: (match.awayScore ?? 0) + 1 }, true)}
              >
                +
              </button>
            </div>
          </div>
        </div>

        <div className="live-phase-bar">
          {phases.map(p => (
            <button
              key={p}
              type="button"
              disabled={busy}
              className={`btn btn-ghost chip-btn ${match.phase === p && match.livePublished ? 'active' : ''}`}
              onClick={() => savePatch({ status: 'live', livePublished: true, phase: p }, true)}
            >
              {phaseLabels[lang][p]}
            </button>
          ))}
        </div>

        <div className="review-actions live-status-actions">
          <button
            type="button"
            className="btn btn-red"
            disabled={busy}
            onClick={() => savePatch({ status: 'live', livePublished: true, phase: match.phase || 'first_half' }, true)}
          >
            <Radio size={15} /> {match.livePublished ? t.liveUpdate : t.liveStart}
          </button>
          <button
            type="button"
            className="btn btn-navy"
            disabled={busy}
            onClick={() => onEditMatch({ ...structuredClone(match), status: 'finished' })}
          >
            <Check size={15} /> {t.matchFinished} / {t.validateResult}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={() => savePatch({ status: 'postponed', livePublished: false, phase: '' }, false)}
          >
            {t.matchPostponed}
          </button>
          <button
            type="button"
            className="btn btn-ghost red-text"
            disabled={busy}
            onClick={() => savePatch({ status: 'cancelled', livePublished: false, phase: '' }, false)}
          >
            {t.cancelled}
          </button>
        </div>

        <form className="quick-event-form" onSubmit={quickAddEvent}>
          <h3>{t.addEvent}</h3>
          <div className="form-grid">
            <label className="field">
              <span>{t.player}</span>
              <select value={evPlayer || allMatchPlayers[0]?.id || ''} onChange={e => setEvPlayer(e.target.value)}>
                {allMatchPlayers.map(p => (
                  <option key={p.id} value={p.id}>
                    {playerName(p)} · #{p.number} · {p.teamName}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t.eventType}</span>
              <select value={evType} onChange={e => setEvType(e.target.value as MatchEventType)}>
                <option value="goal">{t.eventGoal}</option>
                <option value="own_goal">{t.eventOwnGoal}</option>
                <option value="penalty_goal">{t.eventPenaltyGoal}</option>
                <option value="penalty_miss">{t.eventPenaltyMiss}</option>
                <option value="yellow">{t.eventYellow}</option>
                <option value="red">{t.eventRed}</option>
                <option value="injury">{t.eventInjury}</option>
                <option value="substitution">{t.eventSubstitution}</option>
              </select>
            </label>
            <label className="field">
              <span>{t.minute}</span>
              <input
                type="number"
                min={0}
                max={150}
                placeholder={String(match.liveMinute ?? '')}
                value={evMinute}
                onChange={e => setEvMinute(e.target.value)}
              />
            </label>
          </div>
          <div className="review-actions">
            <button className="btn btn-navy" disabled={busy || !allMatchPlayers.length}>
              <Plus size={15} /> {t.addEvent}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => onEditMatch(structuredClone(match))}>
              {t.edit} ({match.events.length})
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

/** 6. CARDS / DISCIPLINE REPORT */
export function AdminCards() {
  const { cup, t } = useCup();
  const rows = cup.teams
    .flatMap(team => team.players.map(player => ({ team, player, ...playerStats(cup, player.id) })))
    .filter(r => r.yellow > 0 || r.red > 0)
    .sort((a, b) => b.red - a.red || b.yellow - a.yellow);

  return (
    <section className="panel table-panel">
      <div className="panel-heading">
        <h3>{t.cardsNav}</h3>
        <span>{t.validatedOnly}</span>
      </div>
      {rows.length === 0 ? (
        <Empty>{t.noEvents}</Empty>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{t.player}</th>
                <th>{t.team}</th>
                <th>{t.yellow}</th>
                <th>{t.red}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.player.id}>
                  <td>
                    <strong>
                      {playerName(r.player)} #{r.player.number}
                    </strong>
                  </td>
                  <td>{r.team.name}</td>
                  <td>{r.yellow}</td>
                  <td className="red-text">
                    <b>{r.red}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** 7. ADMIN GOLEADOR VIEW */
export function AdminScorers() {
  const { cup, t } = useCup();
  const rows = scorers(cup);
  return (
    <section className="panel table-panel">
      <div className="panel-heading">
        <h3>
          <Goal size={18} /> {t.scorers}
        </h3>
        <span>{t.scorersNote}</span>
      </div>
      {rows.length === 0 ? (
        <Empty>{t.noGoals}</Empty>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{t.rank}</th>
                <th>{t.player}</th>
                <th>{t.team}</th>
                <th>{t.goals}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.player.id}>
                  <td>{String(r.rank).padStart(2, '0')}</td>
                  <td>
                    <strong>
                      {playerName(r.player)} #{r.player.number}
                    </strong>
                  </td>
                  <td>{r.team.name}</td>
                  <td>
                    <b>{r.goals}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** 8. REGULATIONS EDITOR (single source for /reglement & first-visit popup + version bump!) */
export function AdminRules({ busy, mutate }: { busy: boolean; mutate: MutateFn }) {
  const { cup, lang, t } = useCup();
  const [rules, setRules] = useState<RulesConfig>(() => structuredClone(cup.settings.rules ?? defaultRules));

  function updateArticle(index: number, patch: Partial<RulesConfig['articles'][number]>) {
    setRules(prev => ({
      ...prev,
      articles: prev.articles.map((a, i) => (i === index ? { ...a, ...patch } : a)),
    }));
  }

  return (
    <div className="panel admin-form">
      <div className="admin-section-head">
        <div>
          <h2>
            <BookOpen size={22} /> {t.rulesNav}
          </h2>
          <small className="muted-text">
            {t.rulesVersion} {rules.version} · localStorage key: <code>ramadan_cup_rules_accepted_v{rules.version}</code>
          </small>
        </div>
        <Link className="btn btn-ghost" href="/reglement">
          {t.rulesTitle} <ArrowUpRight size={14} />
        </Link>
      </div>

      <Text3Box
        label={
          lang === 'ar'
            ? 'تنبيه النسخة الجزئية (المواد 1 إلى 8)'
            : lang === 'en'
            ? 'Incomplete notice (Articles 1–8 status)'
            : 'Bandeau d’information (Articles 1 à 8 en attente)'
        }
        value={rules.incompleteNotice}
        onChange={v => setRules(prev => ({ ...prev, incompleteNotice: v }))}
        rows={2}
      />

      <Text3Box
        label={t.rulesPreambleTitle}
        value={rules.preamble}
        onChange={v => setRules(prev => ({ ...prev, preamble: v }))}
        rows={4}
      />

      <h3>{t.rulesArticle}s</h3>
      {rules.articles.map((art, i) => (
        <div className="history-admin-edition" key={art.id}>
          <div className="history-admin-edition-heading">
            <span>{art.number}</span>
            <h4>
              {t.rulesArticle} {art.number}
            </h4>
            <button
              type="button"
              className="icon-btn red-text"
              onClick={() => setRules(prev => ({ ...prev, articles: prev.articles.filter((_, n) => n !== i) }))}
            >
              <Trash2 size={15} />
            </button>
          </div>
          <label className="field">
            <span>{t.number}</span>
            <input
              required
              maxLength={20}
              value={art.number}
              onChange={e => updateArticle(i, { number: e.target.value })}
            />
          </label>
          <Text3Box label={t.title} value={art.title} onChange={v => updateArticle(i, { title: v })} rows={1} />
          <Text3Box label={t.message} value={art.body} onChange={v => updateArticle(i, { body: v })} rows={5} />
        </div>
      ))}

      <button
        type="button"
        className="btn btn-ghost"
        onClick={() =>
          setRules(prev => ({
            ...prev,
            articles: [
              ...prev.articles,
              {
                id: 'art-' + crypto.randomUUID().slice(0, 8),
                number: String(prev.articles.length + 1),
                title: { fr: '', ar: '', en: '' },
                body: { fr: '', ar: '', en: '' },
              },
            ],
          }))
        }
      >
        <Plus size={15} /> {t.rulesArticle}
      </button>

      <Text3Box
        label={lang === 'ar' ? 'الرسالة الختامية' : lang === 'en' ? 'Closing message' : 'Message de clôture'}
        value={rules.closing}
        onChange={v => setRules(prev => ({ ...prev, closing: v }))}
        rows={2}
      />

      <div className="review-actions form-footer">
        <button
          type="button"
          className="btn btn-navy"
          disabled={busy}
          onClick={() => void mutate({ action: 'rules', rules, bumpVersion: false })}
        >
          <Save size={15} /> {t.save} (v{rules.version})
        </button>
        <button
          type="button"
          className="btn btn-red"
          disabled={busy}
          onClick={async () => {
            if (await mutate({ action: 'rules', rules, bumpVersion: true })) {
              setRules(prev => ({ ...prev, version: prev.version + 1 }));
            }
          }}
        >
          <BookOpen size={15} />{' '}
          {lang === 'ar'
            ? `نشر إصدار جديد v${rules.version + 1} (إعادة عرض النافذة للزوار)`
            : lang === 'en'
            ? `Publish new version v${rules.version + 1} (re-prompt all visitors)`
            : `Publier nouvelle version v${rules.version + 1} (réafficher le popup)`}
        </button>
      </div>
    </div>
  );
}

/** 9. ADMINISTRATORS MANAGEMENT */
export function AdminUsers({
  admins,
  currentAdminId,
  busy,
  mutate,
}: {
  admins: AdminUser[];
  currentAdminId?: number;
  busy: boolean;
  mutate: MutateFn;
}) {
  const { lang, t } = useCup();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetTarget, setResetTarget] = useState<AdminUser | null>(null);
  const [resetPwd, setResetPwd] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);

  return (
    <div className="admin-stack">
      <section className="panel admin-form">
        <div className="admin-section-head">
          <h2>
            <Shield size={22} /> {t.adminsNav}
          </h2>
          <Link className="btn btn-ghost" href="/compte">
            <KeyRound size={15} /> {lang === 'ar' ? 'أمان حسابي' : lang === 'en' ? 'My account security' : 'Sécurité de mon compte'}
          </Link>
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>{t.name}</th>
                <th>{t.email}</th>
                <th>{t.dateTime}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {admins.map(adm => (
                <tr key={adm.id}>
                  <td>#{adm.id}</td>
                  <td>
                    <strong>{adm.name}</strong> {adm.id === currentAdminId && <Tag tone="green">Session</Tag>}
                  </td>
                  <td>{adm.email}</td>
                  <td>{adm.createdAt.slice(0, 10)}</td>
                  <td className="review-actions">
                    <button type="button" className="btn btn-ghost" onClick={() => { setResetTarget(adm); setResetPwd(''); }}>
                      <KeyRound size={14} />
                    </button>
                    {adm.id !== currentAdminId && admins.length > 1 && (
                      <button type="button" className="icon-btn red-text" onClick={() => setDeleteTarget(adm)}>
                        <Trash2 size={15} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel admin-form">
        <h3>
          <UserPlus size={18} /> {lang === 'ar' ? 'إضافة مشرف جديد' : lang === 'en' ? 'Add administrator' : 'Ajouter un administrateur'}
        </h3>
        <form
          onSubmit={async e => {
            e.preventDefault();
            if (await mutate({ action: 'adminCreate', name, email, password })) {
              setName('');
              setEmail('');
              setPassword('');
            }
          }}
        >
          <div className="form-grid">
            <label className="field">
              <span>{t.name} *</span>
              <input required minLength={2} maxLength={100} value={name} onChange={e => setName(e.target.value)} />
            </label>
            <label className="field">
              <span>{t.email} *</span>
              <input required type="email" maxLength={180} value={email} onChange={e => setEmail(e.target.value)} />
            </label>
            <label className="field">
              <span>{lang === 'ar' ? 'كلمة المرور (12 حرفاً على الأقل)' : lang === 'en' ? 'Password (min 12 chars)' : 'Mot de passe (12 car. min)'} *</span>
              <input
                required
                type="password"
                minLength={12}
                maxLength={72}
                value={password}
                onChange={e => setPassword(e.target.value)}
              />
            </label>
          </div>
          <button className="btn btn-navy" disabled={busy}>
            <UserPlus size={15} /> {t.confirm}
          </button>
        </form>
      </section>

      {resetTarget && (
        <Modal title={resetTarget.email} onClose={() => setResetTarget(null)}>
          <form
            onSubmit={async e => {
              e.preventDefault();
              if (await mutate({ action: 'adminResetPassword', adminId: resetTarget.id, password: resetPwd })) {
                setResetTarget(null);
              }
            }}
          >
            <label className="field">
              <span>{lang === 'ar' ? 'كلمة مرور جديدة (12 حرفاً على الأقل)' : lang === 'en' ? 'New password (min 12 chars)' : 'Nouveau mot de passe (12 car. min)'}</span>
              <input
                required
                type="password"
                minLength={12}
                maxLength={72}
                value={resetPwd}
                onChange={e => setResetPwd(e.target.value)}
              />
            </label>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setResetTarget(null)}>
                {t.cancel}
              </button>
              <button className="btn btn-red" disabled={busy}>
                <Save size={15} /> {t.save}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {deleteTarget && (
        <Modal title={t.delete} onClose={() => setDeleteTarget(null)}>
          <p className="body-copy">
            {deleteTarget.name} ({deleteTarget.email})
          </p>
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setDeleteTarget(null)}>
              {t.cancel}
            </button>
            <button
              type="button"
              className="btn btn-red"
              disabled={busy}
              onClick={async () => {
                if (await mutate({ action: 'adminDelete', adminId: deleteTarget.id })) setDeleteTarget(null);
              }}
            >
              <Trash2 size={15} /> {t.confirm}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** 10. AUDIT LOG VIEWER */
export function AdminAudit({ audit }: { audit: AuditEntry[] }) {
  const { t } = useCup();
  return (
    <section className="panel table-panel">
      <div className="panel-heading">
        <h3>{t.auditNav}</h3>
        <span>{audit.length}</span>
      </div>
      {audit.length === 0 ? (
        <Empty>{t.noEvents}</Empty>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{t.dateTime} (UTC)</th>
                <th>{t.admin}</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Ref</th>
              </tr>
            </thead>
            <tbody>
              {audit.map(entry => (
                <tr key={entry.id}>
                  <td>{entry.createdAt.replace('T', ' ').slice(0, 19)}</td>
                  <td>{entry.adminName ?? (entry.adminId ? `#${entry.adminId}` : '—')}</td>
                  <td>
                    <code>{entry.action}</code>
                  </td>
                  <td>{entry.entityId || '—'}</td>
                  <td>
                    <code>{entry.requestId}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

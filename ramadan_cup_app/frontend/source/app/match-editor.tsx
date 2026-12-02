'use client';
import { useState } from 'react';
import { Plus, Radio, Save, X, Clock3, Lock } from 'lucide-react';
import { Modal, Notice, useCup } from '@/components/cup-ui';
import type { Match, MatchEvent, MatchEventType, MatchPhase, MatchStatus } from '@/lib/types';
import { countSideGoals, playerName } from '@/lib/tournament';
import { normalizeTiming, validateMatchDuration } from '@/lib/match-clock';
import { eventInputValue, eventMomentLabel, newMatchEvent } from '@/lib/events';
import { phaseLabels } from '@/lib/design';

type Props = {
  match: Match;
  busy: boolean;
  onClose: () => void;
  onSave: (match: Match, acknowledge: boolean, publishLive?: boolean) => void;
  error: string;
};

export default function MatchEditor({ match, busy, onClose, onSave, error }: Props) {
  const { cup, lang, t } = useCup();
  const initTiming = normalizeTiming(match);
  const [d, setD] = useState<Match>({ phase: '', liveMinute: null, bye: false, timing: initTiming, ...match });
  const [ack, setAck] = useState(false);
  const [regInput, setRegInput] = useState(String(initTiming.regulationMinutes));
  const [h1Input, setH1Input] = useState(String(initTiming.firstHalfMinutes));
  const [h2Input, setH2Input] = useState(String(initTiming.secondHalfMinutes));

  const durationLocked = initTiming.periodState !== 'scheduled' || match.status === 'live' || match.status === 'finished';
  const durCheck = validateMatchDuration(regInput, h1Input, h2Input, lang);

  function applyDurationToDraft(regRaw: string, p1Raw: string, p2Raw: string) {
    setRegInput(regRaw);
    setH1Input(p1Raw);
    setH2Input(p2Raw);
    const chk = validateMatchDuration(regRaw, p1Raw, p2Raw, lang);
    if (chk.valid) {
      setD(prev => ({
        ...prev,
        timing: {
          ...normalizeTiming(prev),
          regulationMinutes: chk.regulationMinutes,
          firstHalfMinutes: chk.firstHalfMinutes,
          secondHalfMinutes: chk.secondHalfMinutes,
        },
      }));
    }
  }

  const homeTeam = cup.teams.find(team => team.id === d.home);
  const awayTeam = cup.teams.find(team => team.id === d.away);
  const teams = [homeTeam, awayTeam].filter((tm): tm is NonNullable<typeof tm> => Boolean(tm));
  const players = teams.flatMap(team => team.players.map(player => ({ ...player, team: team.name })));
  const homeIds = new Set((homeTeam?.players ?? []).map(p => p.id));
  const awayIds = new Set((awayTeam?.players ?? []).map(p => p.id));

  const homeGoals = countSideGoals(d, homeIds, awayIds);
  const awayGoals = countSideGoals(d, awayIds, homeIds);
  const oldIds = new Set(match.events.map(event => event.id));

  function set<K extends keyof Match>(key: K, value: Match[K]) {
    setD(prev => ({ ...prev, [key]: value }));
  }

  function updateEvent(index: number, patch: Partial<MatchEvent>) {
    setD(prev => ({
      ...prev,
      events: prev.events.map((event, i) => (i === index ? { ...event, ...patch } : event)),
    }));
  }

  const eventTypes: Array<[MatchEventType, string]> = [
    ['goal', t.eventGoal],
    ['own_goal', t.eventOwnGoal],
    ['penalty_goal', t.eventPenaltyGoal],
    ['penalty_miss', t.eventPenaltyMiss],
    ['yellow', t.eventYellow],
    ['red', t.eventRed],
    ['injury', t.eventInjury],
    ['substitution', t.eventSubstitution],
  ];

  const statuses: Array<[MatchStatus, string]> = [
    ['scheduled', t.scheduled],
    ['live', t.liveScores],
    ['finished', t.matchFinished],
    ['postponed', t.matchPostponed],
    ['cancelled', t.cancelled],
  ];

  const phases: MatchPhase[] = ['', 'first_half', 'half_time', 'second_half', 'extra_time', 'penalties'];

  return (
    <Modal title={t.manageMatches} onClose={onClose} wide>
      <form
        onSubmit={event => {
          event.preventDefault();
          if (!durationLocked && !durCheck.valid) return;
          const finalMatch: Match = !durationLocked && durCheck.valid
            ? {
                ...d,
                timing: {
                  ...normalizeTiming(d),
                  regulationMinutes: durCheck.regulationMinutes,
                  firstHalfMinutes: durCheck.firstHalfMinutes,
                  secondHalfMinutes: durCheck.secondHalfMinutes,
                },
              }
            : d;
          onSave(finalMatch, ack);
        }}
      >
        <div className="form-grid">
          <label className="field">
            <span>{t.round}</span>
            <select
              value={d.round}
              onChange={event => {
                const round = Number(event.target.value);
                setD({
                  ...d,
                  round,
                  position: cup.matches.filter(m => m.round === round && m.id !== d.id).length,
                  sourceHome: null,
                  sourceAway: null,
                  home: null,
                  away: null,
                  events: [],
                  validated: false,
                  livePublished: false,
                });
              }}
            >
              {cup.rounds.map((round, i) => (
                <option key={i} value={i}>
                  {round[lang]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t.position}</span>
            <input
              required
              type="number"
              min={1}
              max={128}
              value={d.position + 1}
              onChange={event => set('position', Number(event.target.value) - 1)}
            />
          </label>
        </div>

        <div className="form-grid">
          {(['home', 'away'] as const).map(side => {
            const source = side === 'home' ? 'sourceHome' : 'sourceAway';
            return (
              <div key={side}>
                <label className="field">
                  <span>{side === 'home' ? t.homeTeam : t.awayTeam}</span>
                  <select
                    value={d[source] ?? ''}
                    onChange={event => {
                      const src = cup.matches.find(m => m.id === event.target.value);
                      setD({
                        ...d,
                        [source]: event.target.value || null,
                        [side]: src?.winnerId ?? null,
                        events: [],
                        validated: false,
                      });
                    }}
                  >
                    <option value="">{t.direct}</option>
                    {cup.matches
                      .filter(m => m.round === d.round - 1)
                      .map(m => (
                        <option key={m.id} value={m.id}>
                          {t.source} {m.id.slice(0, 8).toUpperCase()}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="field">
                  <span>{t.team}</span>
                  <select
                    disabled={!!d[source]}
                    value={d[side] ?? ''}
                    onChange={event =>
                      setD({ ...d, [side]: event.target.value || null, events: [], validated: false })
                    }
                  >
                    <option value="">{t.toDetermine}</option>
                    {cup.teams.map(team => (
                      <option key={team.id} value={team.id}>
                        {team.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            );
          })}
        </div>

        <div className="form-grid">
          <label className="field">
            <span>{t.dateTime} (UTC)</span>
            <input
              type="datetime-local"
              required
              value={d.date.slice(0, 16)}
              onChange={event => event.target.value && set('date', new Date(event.target.value + 'Z').toISOString())}
            />
          </label>
          <label className="field">
            <span>{t.venue}</span>
            <input required maxLength={100} value={d.venue} onChange={event => set('venue', event.target.value)} />
          </label>
          <label className="field">
            <span>{t.status}</span>
            <select
              value={d.status}
              onChange={event => {
                const status = event.target.value as MatchStatus;
                setD({
                  ...d,
                  status,
                  validated: status === 'finished' ? d.validated : false,
                  livePublished: status === 'live' ? d.livePublished : false,
                });
              }}
            >
              {statuses.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="clock-duration-panel" style={{ marginTop: 14 }}>
          <div className="clock-section-head">
            <h3>
              <Clock3 size={16} />{' '}
              {lang === 'ar'
                ? 'مدة المباراة القانونية (قبل الانطلاق)'
                : lang === 'en'
                ? 'Regulation match duration (before kickoff)'
                : 'Durée réglementaire du match (avant le début)'}
            </h3>
            {durationLocked ? (
              <span className="tag gold">
                <Lock size={12} /> {initTiming.regulationMinutes} min ({initTiming.firstHalfMinutes} + {initTiming.secondHalfMinutes})
              </span>
            ) : (
              <div className="preset-chips compact-chips">
                {([
                  [40, 20, 20],
                  [60, 30, 30],
                  [90, 45, 45],
                ] as Array<[number, number, number]>).map(([tot, p1, p2]) => (
                  <button
                    key={tot}
                    type="button"
                    className={`btn btn-ghost chip-btn ${regInput === String(tot) && h1Input === String(p1) && h2Input === String(p2) ? 'active' : ''}`}
                    onClick={() => applyDurationToDraft(String(tot), String(p1), String(p2))}
                  >
                    {tot} min ({p1}+{p2})
                  </button>
                ))}
              </div>
            )}
          </div>
          {!durationLocked && (
            <>
              <div className="form-grid">
                <label className="field">
                  <span>
                    {lang === 'ar' ? 'المدة الإجمالية (دقائق)' : lang === 'en' ? 'Total duration (min)' : 'Durée totale (min)'}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={regInput}
                    onChange={e => {
                      const raw = e.target.value;
                      const trimmed = raw.trim();
                      if (/^\d+$/.test(trimmed)) {
                        const tot = Number(trimmed);
                        if (tot >= 2 && tot <= 360) {
                          const p1 = Math.floor(tot / 2);
                          applyDurationToDraft(raw, String(p1), String(tot - p1));
                          return;
                        }
                      }
                      applyDurationToDraft(raw, h1Input, h2Input);
                    }}
                  />
                </label>
                <label className="field">
                  <span>
                    {lang === 'ar' ? 'الشوط الأول (دقائق)' : lang === 'en' ? 'First half (min)' : '1re mi-temps (min)'}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={h1Input}
                    onChange={e => applyDurationToDraft(regInput, e.target.value, h2Input)}
                  />
                </label>
                <label className="field">
                  <span>
                    {lang === 'ar' ? 'الشوط الثاني (دقائق)' : lang === 'en' ? 'Second half (min)' : '2e mi-temps (min)'}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={h2Input}
                    onChange={e => applyDurationToDraft(regInput, h1Input, e.target.value)}
                  />
                </label>
              </div>
              {!durCheck.valid && (
                <p className="field-error-msg" role="alert">
                  {durCheck.error}
                </p>
              )}
            </>
          )}
        </div>

        <div className="form-grid">
          <label className="field">
            <span>{t.phase}</span>
            <select value={d.phase ?? ''} onChange={e => set('phase', e.target.value as MatchPhase)}>
              {phases.map(p => (
                <option key={p || 'none'} value={p}>
                  {p ? phaseLabels[lang][p] : '—'}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t.liveMinuteLabel}</span>
            <input
              type="number"
              min={0}
              max={240}
              placeholder="—"
              value={d.liveMinute ?? ''}
              onChange={e => set('liveMinute', e.target.value === '' ? null : Number(e.target.value))}
            />
          </label>
        </div>

        <p className="form-help">{t.dateHelp}</p>
        {d.status === 'live' && (
          <Notice tone={d.livePublished ? 'warning' : 'info'}>
            <p>
              <Radio size={15} /> {d.livePublished ? t.livePublicHelp : t.liveDraftHelp}
            </p>
          </Notice>
        )}

        <div className="score-editor">
          <h3>{d.status === 'live' ? t.liveProvisional : t.finalScore}</h3>
          <div className="form-grid">
            {(['homeScore', 'awayScore'] as const).map((key, i) => (
              <label className="field" key={key}>
                <span>{i === 0 ? homeTeam?.name ?? t.homeTeam : awayTeam?.name ?? t.awayTeam}</span>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={d[key] ?? ''}
                  onChange={event => set(key, event.target.value === '' ? null : Number(event.target.value))}
                />
              </label>
            ))}
          </div>
          <h3>{t.penalties}</h3>
          <p className="form-help">{t.penaltiesHelp}</p>
          <div className="form-grid">
            {(['homePenalties', 'awayPenalties'] as const).map((key, i) => (
              <label className="field" key={key}>
                <span>{i === 0 ? homeTeam?.name ?? t.homeTeam : awayTeam?.name ?? t.awayTeam}</span>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={d[key] ?? ''}
                  onChange={event => set(key, event.target.value === '' ? null : Number(event.target.value))}
                />
              </label>
            ))}
          </div>
        </div>

        <h3 className="subheading">{t.events}</h3>
        <p className="form-help">{t.eventHelp}</p>
        <div className="event-goal-summary" aria-live="polite">
          <span>
            {t.eventGoalTotals} :{' '}
            <strong>
              {homeTeam?.name ?? t.homeTeam} {homeGoals} · {awayTeam?.name ?? t.awayTeam} {awayGoals}
            </strong>
          </span>
          <button
            className="text-button"
            type="button"
            disabled={!d.home || !d.away}
            onClick={() => setD({ ...d, homeScore: homeGoals, awayScore: awayGoals })}
          >
            {t.calculateScore}
          </button>
        </div>

        {d.events.map((event, i) => {
          const isSub = event.type === 'substitution';
          const resolvedTeamId =
            event.teamId ||
            (homeIds.has(event.playerId) ? d.home : awayIds.has(event.playerId) ? d.away : d.home) ||
            '';
          const subTeam = teams.find(tm => tm.id === resolvedTeamId) ?? teams[0];
          const subRoster = subTeam?.players ?? [];
          return (
            <fieldset className="event-entry" key={event.id ?? i}>
              <legend>
                {t.eventType} {i + 1}
              </legend>
              <div className="event-entry-main">
                {isSub ? (
                  <label className="field">
                    <span>{lang === 'ar' ? 'الفريق المعني' : lang === 'en' ? 'Team' : 'Équipe concernée'}</span>
                    <select
                      value={subTeam?.id ?? ''}
                      onChange={e => {
                        const nextTeam = teams.find(tm => tm.id === e.target.value);
                        const r = nextTeam?.players ?? [];
                        updateEvent(i, {
                          teamId: e.target.value,
                          playerId: r[0]?.id ?? '',
                          playerInId: r[1]?.id ?? '',
                        });
                      }}
                      required
                    >
                      {teams.map(tm => (
                        <option key={tm.id} value={tm.id}>
                          {tm.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="field">
                    <span>{t.player}</span>
                    <select
                      value={event.playerId}
                      onChange={e => updateEvent(i, { playerId: e.target.value })}
                      aria-label={`${t.player} ${i + 1}`}
                      required
                    >
                      <option value="">{t.player}</option>
                      {players.map(player => (
                        <option key={player.id} value={player.id}>
                          {playerName(player)} · #{player.number} · {player.team}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="field">
                  <span>{t.eventType}</span>
                  <select
                    value={event.type}
                    onChange={e => {
                      const nextType = e.target.value as MatchEventType;
                      if (nextType === 'substitution') {
                        const tm = homeIds.has(event.playerId) ? homeTeam : awayTeam ?? homeTeam;
                        const r = tm?.players ?? [];
                        const pOut = r.some(p => p.id === event.playerId) ? event.playerId : r[0]?.id ?? '';
                        const pIn = r.find(p => p.id !== pOut)?.id ?? '';
                        updateEvent(i, {
                          type: nextType,
                          teamId: tm?.id ?? null,
                          playerId: pOut,
                          playerInId: pIn,
                          period: event.period ?? (d.phase || null),
                        });
                      } else {
                        updateEvent(i, { type: nextType, playerInId: null, teamId: null });
                      }
                    }}
                    aria-label={`${t.eventType} ${i + 1}`}
                  >
                    {eventTypes.map(([type, label]) => (
                      <option key={type} value={type}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="icon-btn red-text"
                  aria-label={`${t.delete} ${t.eventType} ${i + 1}`}
                  onClick={() => set('events', d.events.filter((_, n) => n !== i))}
                >
                  <X size={16} />
                </button>
              </div>
              {isSub && (
                <div className="form-grid" style={{ marginTop: 10 }}>
                  <label className="field">
                    <span>{lang === 'ar' ? 'اللاعب الخارج *' : lang === 'en' ? 'Player off (Out) *' : 'Joueur sortant *'}</span>
                    <select
                      required
                      value={event.playerId}
                      onChange={e => {
                        const nextOut = e.target.value;
                        const nextIn = event.playerInId === nextOut ? subRoster.find(p => p.id !== nextOut)?.id ?? '' : event.playerInId ?? '';
                        updateEvent(i, { teamId: subTeam?.id ?? null, playerId: nextOut, playerInId: nextIn });
                      }}
                    >
                      <option value="">{lang === 'ar' ? '— اختر اللاعب الخارج —' : lang === 'en' ? '— Select player off —' : '— Choisir le sortant —'}</option>
                      {subRoster.map(p => (
                        <option key={p.id} value={p.id}>
                          {playerName(p)} · #{p.number}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>{lang === 'ar' ? 'اللاعب الداخل *' : lang === 'en' ? 'Player on (In) *' : 'Joueur entrant *'}</span>
                    <select
                      required
                      value={event.playerInId ?? ''}
                      onChange={e => updateEvent(i, { teamId: subTeam?.id ?? null, playerInId: e.target.value })}
                    >
                      <option value="">{lang === 'ar' ? '— اختر اللاعب الداخل —' : lang === 'en' ? '— Select player on —' : '— Choisir l’entrant —'}</option>
                      {subRoster
                        .filter(p => p.id !== event.playerId)
                        .map(p => (
                          <option key={p.id} value={p.id}>
                            {playerName(p)} · #{p.number}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>{t.phase}</span>
                    <select
                      value={event.period ?? ''}
                      onChange={e => updateEvent(i, { period: (e.target.value || null) as MatchPhase | null })}
                    >
                      {phases.map(p => (
                        <option key={p || 'none'} value={p}>
                          {p ? phaseLabels[lang][p] : '—'}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              <div className="event-entry-times">
                <label className="field event-clock-field">
                  <span>{t.eventOccurredAt}</span>
                  <div>
                    <input
                      type="datetime-local"
                      step={1}
                      dir="ltr"
                      required={!!event.recordedAt || !oldIds.has(event.id)}
                      value={eventInputValue(event, lang, cup.presentation)}
                      aria-label={`${t.eventOccurredAt} ${i + 1}`}
                      onChange={e => updateEvent(i, { occurredLocal: e.target.value, occurredAt: null })}
                    />
                    <button
                      className="btn btn-ghost"
                      type="button"
                      onClick={() => updateEvent(i, { occurredAt: new Date().toISOString(), occurredLocal: undefined })}
                    >
                      {t.eventNow}
                    </button>
                  </div>
                </label>
                <label className="field">
                  <span>{t.eventMinute}</span>
                  <input
                    type="number"
                    min={0}
                    max={240}
                    inputMode="numeric"
                    placeholder="—"
                    aria-label={`${t.eventMinute} ${i + 1}`}
                    value={event.minute ?? ''}
                    onChange={e => updateEvent(i, { minute: e.target.value === '' ? null : Number(e.target.value) })}
                  />
                </label>
              </div>
              <p className="event-recorded">
                <Clock3 size={13} />
                {event.recordedAt ? (
                  <>
                    <span>{t.eventRecordedAt} </span>
                    <time dateTime={event.recordedAt}>{eventMomentLabel(event.recordedAt, lang, cup.presentation)}</time>
                  </>
                ) : oldIds.has(event.id) ? (
                  t.eventLegacyTime
                ) : (
                  t.eventPendingRecording
                )}
              </p>
            </fieldset>
          );
        })}

        <button
          type="button"
          className="btn btn-ghost"
          disabled={!players.length || d.events.length >= 300}
          onClick={() => set('events', [...d.events, newMatchEvent(players[0]?.id ?? '')])}
        >
          <Plus size={15} />
          {t.addEvent}
        </button>

        <label className="checkbox-field">
          <input
            type="checkbox"
            disabled={d.status !== 'finished'}
            checked={d.validated}
            onChange={event => set('validated', event.target.checked)}
          />
          {t.validateResult}
        </label>
        <p className="form-help">{t.liveFinalHelp}</p>

        {match.winnerId && (
          <div className="correction-review">
            <Notice tone="warning">{t.resetWarning}</Notice>
            <label className="checkbox-field">
              <input type="checkbox" checked={ack} onChange={event => setAck(event.target.checked)} />
              {t.acknowledge}
            </label>
          </div>
        )}
        {error && <Notice tone="error">{error}</Notice>}

        <div className="modal-actions event-form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t.cancel}
          </button>
          {d.status === 'live' && (
            <button
              type="button"
              className="btn btn-red"
              disabled={busy || !d.home || !d.away}
              onClick={event => {
                if (event.currentTarget.form?.reportValidity()) {
                  onSave({ ...d, status: 'live', validated: false, livePublished: true }, ack, true);
                }
              }}
            >
              <Radio size={15} />
              {d.livePublished ? t.liveUpdate : t.livePublish}
            </button>
          )}
          <button className="btn btn-navy" disabled={busy}>
            <Save size={15} />
            {d.status === 'live' && d.livePublished ? t.saveLive : t.save}
          </button>
        </div>
      </form>
    </Modal>
  );
}

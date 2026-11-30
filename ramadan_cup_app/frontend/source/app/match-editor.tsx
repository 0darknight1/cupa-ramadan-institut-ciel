'use client';
import { useState } from 'react';
import { Plus, Radio, Save, X, Clock3 } from 'lucide-react';
import { Modal, Notice, useCup } from '@/components/cup-ui';
import type { Match, MatchEvent, MatchEventType, MatchPhase, MatchStatus } from '@/lib/types';
import { countSideGoals, playerName } from '@/lib/tournament';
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
  const [d, setD] = useState<Match>({ phase: '', liveMinute: null, bye: false, ...match });
  const [ack, setAck] = useState(false);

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
          onSave(d, ack);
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
              max={150}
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

        {d.events.map((event, i) => (
          <fieldset className="event-entry" key={event.id ?? i}>
            <legend>
              {t.eventType} {i + 1}
            </legend>
            <div className="event-entry-main">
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
              <label className="field">
                <span>{t.eventType}</span>
                <select
                  value={event.type}
                  onChange={e => updateEvent(i, { type: e.target.value as MatchEventType })}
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
                  max={150}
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
        ))}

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

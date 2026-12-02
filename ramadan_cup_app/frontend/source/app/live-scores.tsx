'use client';
import { Bell, Radio, ArrowUpRight, Clock3, MapPin, Eye, Pause } from 'lucide-react';
import Link from '@/components/site-link';
import { useCup, Empty, Crest, SectionTitle, Tag } from '@/components/cup-ui';
import { isLiveScore, eventMomentLabel } from '@/lib/events';
import { computeMatchClock, periodStateLabel, useServerClock } from '@/lib/match-clock';
import { latestMatchMinute, phaseLabels } from '@/lib/design';
import type { Match } from '@/lib/types';

function LiveBroadcastCard({
  match,
  nowMs,
  clockSkewMs,
}: {
  match: Match;
  nowMs: number;
  clockSkewMs: number;
}) {
  const { cup, lang, t, openMatch } = useCup();
  const home = cup.teams.find(tm => tm.id === match.home);
  const away = cup.teams.find(tm => tm.id === match.away);
  const clock = computeMatchClock(match, nowMs, clockSkewMs);
  const minute = latestMatchMinute(match);
  const hasServerClock = Boolean(
    match.timing &&
      (match.timing.running || match.timing.periodElapsedSec > 0 || match.timing.periodState !== 'scheduled')
  );
  const periodText =
    periodStateLabel(clock.periodState, lang) ||
    (match.phase ? phaseLabels[lang][match.phase] : t.liveScores);
  const pausedLabel = lang === 'ar' ? 'متوقف مؤقتاً' : lang === 'en' ? 'Paused' : 'En pause';
  const addedLabel =
    lang === 'ar'
      ? `الوقت بدل الضائع: +${clock.activeAddedMinutes} د`
      : lang === 'en'
      ? `Added time: +${clock.activeAddedMinutes} min`
      : `Temps additionnel : +${clock.activeAddedMinutes} min`;
  const roundLabel = cup.rounds[match.round]?.[lang] ?? '';
  const clockDisplay = hasServerClock ? clock.formatted : minute !== null ? `${minute}′` : '00:00';

  return (
    <article className="live-match-wrapper live-broadcast-card panel">
      <div className="live-card-header">
        <div className="live-card-meta">
          {roundLabel && <span className="live-card-round">{roundLabel}</span>}
          {match.venue && (
            <span className="live-card-venue">
              <MapPin size={13} />
              {match.venue}
            </span>
          )}
        </div>
        <div className="live-card-badges">
          <Tag tone={clock.periodState === 'half_time' ? 'gold' : 'red'}>
            <span className={`live-dot ${clock.running ? '' : 'paused'}`} />
            {periodText}
          </Tag>
          {clock.paused && (
            <Tag tone="gold">
              <Pause size={11} />
              {pausedLabel}
            </Tag>
          )}
        </div>
      </div>

      <div className="live-card-scoreboard">
        <div className="live-card-team">
          <Crest team={home} size={46} />
          <strong>{home?.name ?? t.toDetermine}</strong>
        </div>

        <div className="live-card-center">
          <div className="live-card-score" dir="ltr">
            <span>{match.homeScore ?? 0}</span>
            <small>–</small>
            <span>{match.awayScore ?? 0}</span>
          </div>
          <div className={`live-card-clock ${clock.running ? 'running' : 'stopped'}`} dir="ltr">
            <Clock3 size={14} />
            <strong>{clockDisplay}</strong>
          </div>
          {clock.activeAddedMinutes > 0 && (
            <span className="live-card-added" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
              {addedLabel}
            </span>
          )}
          {match.homePenalties !== null && match.awayPenalties !== null && (
            <span className="live-card-penalties">
              {t.penalties} {match.homePenalties} – {match.awayPenalties}
            </span>
          )}
        </div>

        <div className="live-card-team">
          <Crest team={away} size={46} />
          <strong>{away?.name ?? t.toDetermine}</strong>
        </div>
      </div>

      <div className="live-card-footer">
        <p className="live-last-update">
          <Clock3 size={12} />
          {t.liveUpdated} :{' '}
          {match.liveUpdatedAt ? eventMomentLabel(match.liveUpdatedAt, lang, cup.presentation) : '—'}
        </p>
        <button type="button" className="btn btn-navy live-view-btn" onClick={() => openMatch(match)}>
          <Eye size={15} />
          {t.viewMatch}
        </button>
      </div>
    </article>
  );
}

function LiveMatches() {
  const { cup, t } = useCup();
  const matches = cup.matches.filter(isLiveScore).sort((a, b) => a.date.localeCompare(b.date));
  const anyRunning = matches.some(m => m.timing?.running);
  const { nowMs, clockSkewMs } = useServerClock(cup.generatedAt, anyRunning);

  return matches.length ? (
    <div className="live-broadcast-grid">
      {matches.map(match => (
        <LiveBroadcastCard key={match.id} match={match} nowMs={nowMs} clockSkewMs={clockSkewMs} />
      ))}
    </div>
  ) : (
    <Empty>
      {t.liveNoMatches}
      <Link className="arrow-link" href="/matchs">
        {t.openSchedule}
        <ArrowUpRight size={14} />
      </Link>
    </Empty>
  );
}

export function LiveNow() {
  const { cup, t } = useCup();
  const liveCount = cup.matches.filter(isLiveScore).length;
  if (!liveCount) return null;
  return (
    <section className="home-live-section">
      <SectionTitle eyebrow="LIVE" title={t.liveScores}>
        <Link className="arrow-link" href="/live">
          {t.liveLink} ({liveCount})
          <ArrowUpRight size={15} />
        </Link>
      </SectionTitle>
      <p className="live-refresh-caption">
        <Radio size={14} />
        {t.liveHelp}
      </p>
      <LiveMatches />
    </section>
  );
}

export default function LiveScores() {
  const { cup, lang, t } = useCup();
  const liveCount = cup.matches.filter(isLiveScore).length;
  const countLabel =
    lang === 'ar'
      ? `${liveCount} ${liveCount === 1 ? 'مباراة جارية' : 'مباريات جارية'}`
      : lang === 'en'
      ? `${liveCount} ${liveCount === 1 ? 'live match' : 'live matches'}`
      : `${liveCount} ${liveCount <= 1 ? 'match en cours' : 'matchs en cours'}`;

  return (
    <div className="container page-content">
      <SectionTitle eyebrow="LIVE MATCH CENTER" title={t.liveHeading}>
        <span className={`live-pill ${liveCount === 0 ? 'idle' : ''}`}>
          <span />
          {countLabel}
        </span>
      </SectionTitle>
      <p className="page-intro">{t.liveHelp}</p>
      <Link className="btn btn-navy live-push-link" href="/notifications">
        <Bell size={15} />
        {t.notifications}
      </Link>
      <LiveMatches />
    </div>
  );
}

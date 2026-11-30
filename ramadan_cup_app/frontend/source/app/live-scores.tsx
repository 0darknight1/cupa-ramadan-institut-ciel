'use client';
import { Bell, Radio, ArrowUpRight, Clock3 } from 'lucide-react';
import Link from '@/components/site-link';
import { useCup, Empty, MatchCard, SectionTitle } from '@/components/cup-ui';
import { isLiveScore, eventMomentLabel } from '@/lib/events';

function LiveMatches() {
  const { cup, lang, t } = useCup();
  const matches = cup.matches.filter(isLiveScore).sort((a, b) => a.date.localeCompare(b.date));
  return matches.length ? (
    <div className="matches-grid live-match-grid">
      {matches.map(match => (
        <article className="live-match-wrapper" key={match.id}>
          <MatchCard match={match} />
          <p className="live-last-update">
            <Clock3 size={12} />
            {t.liveUpdated} : {match.liveUpdatedAt ? eventMomentLabel(match.liveUpdatedAt, lang, cup.presentation) : '—'}
          </p>
        </article>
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
  if (!cup.matches.some(isLiveScore)) return null;
  return (
    <section className="home-live-section">
      <SectionTitle eyebrow="LIVE" title={t.liveScores}>
        <Link className="arrow-link" href="/direct">
          {t.liveScores}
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
  const { t } = useCup();
  return (
    <div className="container page-content">
      <SectionTitle eyebrow="LIVE MATCH CENTER" title={t.liveHeading}>
        <span className="live-pill">
          <span />
          {t.liveScores}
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

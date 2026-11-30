'use client';
import { Radio, CalendarDays, ArrowRight } from 'lucide-react';
import { useCup, Crest } from './cup-ui';
import { isLiveScore } from '@/lib/events';
import { latestMatchMinute, designText, phaseLabels } from '@/lib/design';
import { timeLabel } from '@/lib/i18n';

export default function MatchStrip() {
  const { cup, lang, t, openMatch } = useCup();
  const live = cup.matches.filter(isLiveScore);
  const next = [...cup.matches]
    .filter(m => m.status === 'scheduled' && m.home && m.away)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const matches = live.length ? live : next ? [next] : [];
  if (!matches.length) return null;

  return (
    <div className={`match-strip ${live.length ? 'has-live' : ''}`}>
      <div className="container match-strip-inner">
        <span className="strip-heading">
          {live.length ? (
            <>
              <Radio size={15} />
              {t.liveScores}
            </>
          ) : (
            <>
              <CalendarDays size={15} />
              {t.nextMatch}
            </>
          )}
        </span>
        <div className="strip-matches">
          {matches.map(m => {
            const home = cup.teams.find(x => x.id === m.home);
            const away = cup.teams.find(x => x.id === m.away);
            const minute = latestMatchMinute(m);
            const phase = m.phase ? phaseLabels[lang][m.phase] : '';
            return (
              <button type="button" className="strip-match" key={m.id} onClick={() => openMatch(m)}>
                <span>
                  <Crest team={home} size={19} />
                  <b>{home?.name}</b>
                </span>
                <strong>{live.length ? `${m.homeScore} – ${m.awayScore}` : 'VS'}</strong>
                <span>
                  <Crest team={away} size={19} />
                  <b>{away?.name}</b>
                </span>
                <small title={live.length ? designText[lang].lastMinute : undefined}>
                  {live.length
                    ? minute !== null
                      ? `${phase ? phase + ' · ' : ''}${minute}′`
                      : phase || t.liveScores
                    : timeLabel(m.date, lang, cup.presentation)}
                </small>
                <ArrowRight size={13} />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

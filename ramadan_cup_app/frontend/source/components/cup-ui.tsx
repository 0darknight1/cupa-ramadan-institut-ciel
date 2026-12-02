'use client';
import { isLiveScore, visibleScore, orderedEvents, eventMomentLabel } from '@/lib/events';
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import Link from '@/components/site-link';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  Check,
  ChevronRight,
  CircleDot,
  Clock3,
  HeartPulse,
  MapPin,
  Printer,
  Shield,
  Target,
  Trophy,
  X,
  AlertCircle,
  XCircle,
} from 'lucide-react';
import type { Cup, Lang, Team, Match, MatchEventType } from '@/lib/types';
import { text, dateLabel, timeLabel, type Labels } from '@/lib/i18n';
import { champion, playerName, roundByesMap } from '@/lib/tournament';
import { computeMatchClock, periodStateLabel, useServerClock } from '@/lib/match-clock';
import { siteUrl } from '@/urls';
import { latestMatchMinute, designText, phaseLabels } from '@/lib/design';

export const CupContext = createContext<{
  cup: Cup;
  lang: Lang;
  t: Labels;
  ready: boolean;
  update: (cup: Cup) => void;
  notify: (s: string) => void;
  openMatch: (m: Match) => void;
}>({
  cup: null as unknown as Cup,
  lang: 'fr',
  t: text.fr,
  ready: false,
  update: () => {},
  notify: () => {},
  openMatch: () => {},
});

export function useCup() {
  return useContext(CupContext);
}

export function Crest({ team, size = 40 }: { team?: Team; size?: number }) {
  return (
    <svg className="crest" style={{ width: size, height: size * 1.12 }} viewBox="0 0 50 56" aria-hidden="true">
      <path d="M3 3 25 0 47 3 45 32Q42 46 25 55 8 46 5 32Z" fill={team?.color ?? '#d4d8e1'} />
      <path d="M7 7 25 4 43 7 41 31Q38 42 25 50 12 42 9 31Z" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="1" />
      <path d="M12 7 20 6 20 43 12 36Z" fill="#fff" opacity=".1" />
      <text x="25" y="15" textAnchor="middle" fill="#fff" fontSize="6" letterSpacing="3">
        ★ ★ ★
      </text>
      <text
        x="25"
        y="34"
        textAnchor="middle"
        fill="#fff"
        fontFamily="Barlow Condensed,Arial,sans-serif"
        fontWeight="800"
        fontSize="16"
      >
        {team?.short ?? '?'}
      </text>
      <path d="M21 41H29" stroke="#fff" strokeOpacity=".7" />
    </svg>
  );
}

export function Tag({ children, tone = 'neutral' }: { children: ReactNode; tone?: string }) {
  return <span className={`tag ${tone}`}>{children}</span>;
}

export function ArrowLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link className="arrow-link" href={href}>
      {children}
      <ArrowUpRight size={15} />
    </Link>
  );
}

export function SectionTitle({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <div className="section-heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h2>{title}</h2>
      </div>
      {children}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty-state">
      <CircleDot size={30} />
      <p>{children}</p>
    </div>
  );
}

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: string }) {
  return (
    <div className={`notice ${tone}`}>
      <AlertCircle size={17} />
      <div>{children}</div>
    </div>
  );
}

export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const { lang } = useCup();
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      el?.close();
      document.body.style.overflow = '';
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? 'wide' : ''}`}
      onCancel={onClose}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-labelledby={id}
    >
      <div className="modal-content">
        <div className="modal-heading">
          <h2 id={id}>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={text[lang].close}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function EliminatedStamp({ small = false }: { small?: boolean }) {
  const { t } = useCup();
  return (
    <span className={`eliminated-badge-wrap ${small ? 'small' : ''}`}>
      <img
        className={`eliminated-stamp ${small ? 'small' : ''}`}
        src={siteUrl('/assets/eliminated-stamp.png')}
        alt={t.eliminated}
        width="1907"
        height="825"
        loading="lazy"
      />
    </span>
  );
}

export function matchStatusLabel(match: Match, t: Labels): string {
  if (match.bye) return t.matchBye;
  if (match.status === 'finished') return t.matchFinished;
  if (match.status === 'postponed') return t.matchPostponed;
  if (match.status === 'cancelled') return t.cancelled;
  if (match.status === 'live') return t.liveScores;
  return t.scheduled;
}

export function eventLabel(type: MatchEventType, t: Labels): string {
  switch (type) {
    case 'goal':
      return t.eventGoal;
    case 'own_goal':
      return t.eventOwnGoal;
    case 'yellow':
      return t.eventYellow;
    case 'red':
      return t.eventRed;
    case 'injury':
      return t.eventInjury;
    case 'substitution':
      return t.eventSubstitution;
    case 'penalty_goal':
      return t.eventPenaltyGoal;
    case 'penalty_miss':
      return t.eventPenaltyMiss;
  }
}

export function EventIcon({ type }: { type: MatchEventType }) {
  if (type === 'goal') return <CircleDot size={18} className="green-text" />;
  if (type === 'own_goal') return <CircleDot size={18} className="red-text" />;
  if (type === 'penalty_goal') return <Target size={18} className="green-text" />;
  if (type === 'penalty_miss') return <XCircle size={18} className="red-text" />;
  if (type === 'substitution') return <ArrowLeftRight size={18} />;
  if (type === 'injury') return <HeartPulse className="injury-icon" size={19} />;
  return <span className={`discipline-card ${type}`} />;
}

export function MatchCard({ match, compact = false }: { match: Match; compact?: boolean }) {
  const { cup, lang, t, openMatch } = useCup();
  const live = isLiveScore(match);
  const { nowMs, clockSkewMs } = useServerClock(cup.generatedAt, Boolean(live && match.timing?.running));
  const clock = computeMatchClock(match, nowMs, clockSkewMs);
  const timing = clock.timing;
  const minute = latestMatchMinute(match);
  const hasServerClock = Boolean(match.timing && (match.timing.running || match.timing.periodElapsedSec > 0 || match.timing.periodState !== 'scheduled'));
  const phaseText = live
    ? periodStateLabel(timing.periodState, lang) || (match.phase ? phaseLabels[lang][match.phase] : t.liveScores)
    : '';

  return (
    <button
      type="button"
      className={`match-card ${compact ? 'compact' : ''} ${live ? 'is-live' : ''}`}
      onClick={() => openMatch(match)}
    >
      <span className="match-card-top">
        <span>{cup.rounds[match.round]?.[lang]}</span>
        <Tag tone={match.validated ? 'green' : live ? 'red' : match.status === 'postponed' ? 'gold' : ''}>
          {live ? (
            <>
              <span className="live-dot" />
              {phaseText}
              {hasServerClock ? (
                <b dir="ltr">{clock.formatted}</b>
              ) : (
                minute !== null && <b title={designText[lang].lastMinute}>{minute}′</b>
              )}
              {clock.activeAddedMinutes > 0 && (
                <span className="inline-added-pill" dir="ltr">
                  +{clock.activeAddedMinutes}m
                </span>
              )}
            </>
          ) : (
            matchStatusLabel(match, t)
          )}
        </Tag>
      </span>
      {(['home', 'away'] as const).map(side => {
        const team = cup.teams.find(x => x.id === match[side]);
        const won = Boolean(match.validated && match.winnerId && team?.id === match.winnerId);
        const lost = Boolean(match.validated && match.winnerId && team && team.id !== match.winnerId);
        return (
          <span className={`score-row ${won ? 'won' : ''} ${lost ? 'lost' : ''}`} key={side}>
            <span className="score-team">
              <Crest team={team} size={34} />
              <span className="score-team-meta">
                <span>{team?.name ?? (match.bye && side === 'away' ? t.matchBye : t.toDetermine)}</span>
                {lost && (
                  <span className="eliminated-inline">
                    <X size={11} className="red-text" />
                    <EliminatedStamp small />
                  </span>
                )}
              </span>
              {won && <Check size={14} className="green-text" />}
            </span>
            <strong>{visibleScore(match) && !match.bye ? (match[`${side}Score`] ?? '–') : '–'}</strong>
          </span>
        );
      })}
      {match.validated && match.homePenalties !== null && (
        <span className="card-penalties">
          {t.penalties} {match.homePenalties} – {match.awayPenalties}
        </span>
      )}
      <span className="match-card-bottom">
        <Clock3 size={13} />
        {dateLabel(match.date, lang, false, cup.presentation)} · {timeLabel(match.date, lang, cup.presentation)}
        {!match.bye && <span className="card-duration"> · {timing.regulationMinutes} min</span>}
        {match.venue && <span className="card-venue"> · {match.venue}</span>}
        <ChevronRight size={15} />
      </span>
    </button>
  );
}

export function Bracket({ showPrint = false }: { showPrint?: boolean }) {
  const { cup, lang, t } = useCup();
  const [mobileMode, setMobileMode] = useState<'scroll' | 'tabs'>('scroll');
  if (!cup.bracketPublished) return <Notice tone="warning">{t.review}</Notice>;
  return (
    <div className={`bracket-wrapper mobile-mode-${mobileMode}`}>
      <div className="bracket-toolbar no-print">
        <div className="bracket-mode-switch" role="group" aria-label={t.bracket}>
          <button
            type="button"
            className={mobileMode === 'scroll' ? 'active' : ''}
            onClick={() => setMobileMode('scroll')}
          >
            {designText[lang].bracketScrollView}
          </button>
          <button
            type="button"
            className={mobileMode === 'tabs' ? 'active' : ''}
            onClick={() => setMobileMode('tabs')}
          >
            {designText[lang].bracketTabsView}
          </button>
        </div>
        {showPrint && (
          <button type="button" className="btn btn-ghost bracket-print-btn" onClick={() => window.print()}>
            <Printer size={15} />
            {designText[lang].downloadPdf}
          </button>
        )}
      </div>
      <DesktopBracket />
      <MobileBracket />
    </div>
  );
}

function MobileBracket() {
  const { cup, lang, t } = useCup();
  const [round, setRound] = useState(0);
  const current = Math.min(round, cup.rounds.length);
  const id = useId();
  const winning = cup.teams.find(x => x.id === champion(cup));
  return (
    <div className="mobile-bracket">
      <div className="round-tabs" role="tablist" aria-label={designText[lang].mobileRounds}>
        {[...cup.rounds.map(r => r[lang]), t.champion].map((title, i) => (
          <button
            type="button"
            key={i}
            role="tab"
            aria-selected={i === current}
            aria-controls={`${id}-panel`}
            id={`${id}-tab-${i}`}
            tabIndex={i === current ? 0 : -1}
            onClick={() => setRound(i)}
            onKeyDown={e => {
              if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) {
                e.preventDefault();
                const next =
                  e.key === 'Home'
                    ? 0
                    : e.key === 'End'
                    ? cup.rounds.length
                    : (current + (e.key === 'ArrowRight' ? 1 : -1) + cup.rounds.length + 1) % (cup.rounds.length + 1);
                setRound(next);
                document.getElementById(`${id}-tab-${next}`)?.focus();
              }
            }}
          >
            {i < cup.rounds.length && <small>{String(i + 1).padStart(2, '0')}</small>}
            {title}
          </button>
        ))}
      </div>
      <div className="mobile-round-panel" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${current}`}>
        {current < cup.rounds.length ? (
          <div className="mobile-round-matches">
            {Object.prototype.hasOwnProperty.call(roundByesMap(cup), String(current)) && (
              <RoundByeCard round={current} />
            )}
            {cup.matches
              .filter(m => m.round === current)
              .sort((a, b) => a.position - b.position)
              .map(m => (
                <MatchCard key={m.id} match={m} />
              ))}
          </div>
        ) : (
          <div className="mobile-champion">
            <Trophy size={64} strokeWidth={1} />
            {winning ? (
              <>
                <Crest team={winning} size={60} />
                <h3>{winning.name}</h3>
              </>
            ) : (
              <h3>{t.toAnnounce}</h3>
            )}
            <p>
              {t.champion} · {cup.settings.edition}
            </p>
          </div>
        )}
      </div>
      <p className="bracket-footnote">
        <Shield size={13} />
        {t.noProgress}
      </p>
    </div>
  );
}

function RoundByeCard({ round }: { round: number }) {
  const { cup, lang } = useCup();
  const byes = roundByesMap(cup);
  const teamId = byes[String(round)] ?? null;
  const team = teamId ? cup.teams.find(x => x.id === teamId) : undefined;
  const byeLabel =
    lang === 'ar'
      ? 'معفاة — متأهلة للدور التالي'
      : lang === 'en'
      ? 'Exempted — qualified for next round'
      : 'Exemptée — qualifiée au tour suivant';
  const pendingByeLabel =
    lang === 'ar'
      ? 'إعفاء بانتظار تأكيد اللجنة'
      : lang === 'en'
      ? 'Exemption awaiting confirmation'
      : 'Exemption à confirmer';

  return (
    <div className={`bracket-bye-card ${team ? 'confirmed' : 'pending'}`} aria-label={byeLabel}>
      <span className="bracket-bye-heading">
        <Shield size={12} />
        <span>{team ? byeLabel : pendingByeLabel}</span>
      </span>
      <div className="bracket-bye-team">
        <Crest team={team} size={27} />
        <strong>{team?.name ?? pendingByeLabel}</strong>
        {team && <Check size={14} className="green-text" />}
      </div>
    </div>
  );
}

function DesktopBracket() {
  const { cup, lang, t, openMatch } = useCup();
  if (!cup.bracketPublished) return <Notice tone="warning">{t.review}</Notice>;
  const rounds = cup.rounds;
  const n = rounds.length;
  const byes = roundByesMap(cup);
  const counts = rounds.map((_, i) => {
    const matchCount = cup.matches.filter(m => m.round === i).length;
    const hasByeSlot = Object.prototype.hasOwnProperty.call(byes, String(i));
    return Math.max(1, matchCount + (hasByeSlot ? 1 : 0));
  });
  const maxRows = Math.max(1, ...counts);
  // Readable compact vertical spacing for >16 / >32 / 52 / 64 / 100-team brackets
  const slotHeight = maxRows > 24 ? 142 : maxRows > 12 ? 156 : 190;
  const height = Math.max(360, maxRows * slotHeight);
  const width = n * 284 + 200;
  const champ = cup.teams.find(x => x.id === champion(cup));
  function rowCenter(roundIdx: number, slotIdx: number) {
    return ((slotIdx + 0.5) * height) / counts[roundIdx];
  }
  function cy(m: Match) {
    const offset = Object.prototype.hasOwnProperty.call(byes, String(m.round)) ? 1 : 0;
    return rowCenter(m.round, m.position + offset);
  }
  return (
    <div className="bracket-outer desktop-bracket">
      <div className="bracket-info">
        <span>
          <span className="legend-dot green" />
          {t.qualified}
        </span>
        <span>
          <X size={12} className="red-text" />
          {t.eliminated}
        </span>
        <span>
          <span className="legend-dot muted" />
          {t.pending}
        </span>
        <span className="swipe-label">↔ {t.swipe}</span>
      </div>
      <div className="bracket-scroll" tabIndex={0} role="region" aria-label={t.bracket}>
        <div className="bracket" style={{ width, minWidth: width }}>
          <svg className="bracket-wires" style={{ top: 46 }} width={width} height={height} aria-hidden="true">
            {cup.matches.flatMap(m =>
              (['sourceHome', 'sourceAway'] as const).map(side => {
                const source = cup.matches.find(x => x.id === m[side]);
                if (!source) return null;
                const sx = source.round * 284 + 248;
                const sy = cy(source);
                const tx = m.round * 284;
                const ty = cy(m);
                return (
                  <path
                    key={`${m.id}-${side}`}
                    d={`M${sx} ${sy}H${sx + 18}V${ty}H${tx}`}
                    fill="none"
                    stroke="#d7dce7"
                    strokeWidth="1.5"
                  />
                );
              })
            )}
            <path d={`M${(n - 1) * 284 + 248} ${height / 2}H${n * 284}`} stroke="#d2bc87" strokeWidth="1.5" />
          </svg>
          {rounds.map((round, r) => (
            <div className="bracket-column" key={r}>
              <div className="round-title">
                <span>{String(r + 1).padStart(2, '0')}</span>
                {round[lang]}
              </div>
              <div className="round-body" style={{ height }}>
                {Object.prototype.hasOwnProperty.call(byes, String(r)) && (
                  <div className="bracket-node" style={{ top: rowCenter(r, 0) }}>
                    <RoundByeCard round={r} />
                  </div>
                )}
                {cup.matches
                  .filter(m => m.round === r)
                  .sort((a, b) => a.position - b.position)
                  .map(m => (
                    <div className="bracket-node" key={m.id} style={{ top: cy(m) }}>
                      <button
                        className={`bracket-match ${isLiveScore(m) ? 'is-live' : ''}`}
                        onClick={() => openMatch(m)}
                        aria-label={`${t.details} ${cup.teams.find(x => x.id === m.home)?.name ?? t.toDetermine} / ${cup.teams.find(x => x.id === m.away)?.name ?? t.toDetermine}`}
                      >
                        <span className="bracket-match-heading">
                          <span>
                            {dateLabel(m.date, lang, false, cup.presentation)} · {timeLabel(m.date, lang, cup.presentation)}
                          </span>
                          <span>{matchStatusLabel(m, t)}</span>
                        </span>
                        {(['home', 'away'] as const).map(side => {
                          const team = cup.teams.find(x => x.id === m[side]);
                          const won = Boolean(m.validated && m.winnerId && m.winnerId === team?.id);
                          const lost = Boolean(m.validated && team && m.winnerId && m.winnerId !== team.id);
                          return (
                            <span className={`bracket-team ${won ? 'won' : ''} ${lost ? 'lost' : ''}`} key={side}>
                              <Crest team={team} size={27} />
                              <span className="bracket-team-name">
                                {team?.name ??
                                  (m.bye && side === 'away'
                                    ? t.matchBye
                                    : m[side === 'home' ? 'sourceHome' : 'sourceAway']
                                    ? `${t.winner} ${cup.matches
                                        .find(s => s.id === m[side === 'home' ? 'sourceHome' : 'sourceAway'])
                                        ?.id.toUpperCase()}`
                                    : t.toDetermine)}
                                {lost && (
                                  <span className="eliminated-inline">
                                    <X size={10} className="red-text" />
                                    <EliminatedStamp small />
                                  </span>
                                )}
                              </span>
                              {won && <Check size={13} className="green-text" />}
                              <strong>{visibleScore(m) && !m.bye ? m[`${side}Score`] : '–'}</strong>
                            </span>
                          );
                        })}
                        {m.homePenalties !== null && m.validated && (
                          <span className="penalty-line">
                            {t.penalties} {m.homePenalties} – {m.awayPenalties}
                          </span>
                        )}
                        {m.validated && !m.winnerId && !m.bye && <span className="pending-line">{t.pending}</span>}
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          ))}
          <div className="champion-column">
            <div className="round-title">
              <Trophy size={14} />
              {t.champion}
            </div>
            <div className="round-body" style={{ height }}>
              <div className="champion-card">
                <span className="champion-stars">✦ ✧ ✦</span>
                <Trophy className="champion-trophy" size={64} strokeWidth={1} />
                {champ ? (
                  <>
                    <Crest team={champ} size={44} />
                    <h3>{champ.name}</h3>
                  </>
                ) : (
                  <h3>{t.toAnnounce}</h3>
                )}
                <p>RAMADAN CUP</p>
                <span>
                  <bdi dir="ltr">{cup.settings.edition}</bdi>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <p className="bracket-footnote">
        <Shield size={13} />
        {t.noProgress}
      </p>
    </div>
  );
}

export function MatchDetail({ match, onClose }: { match: Match; onClose: () => void }) {
  const { cup, lang, t } = useCup();
  const home = cup.teams.find(team => team.id === match.home);
  const away = cup.teams.find(team => team.id === match.away);
  const live = isLiveScore(match);
  const shown = visibleScore(match);
  const { nowMs, clockSkewMs } = useServerClock(cup.generatedAt, Boolean(live && match.timing?.running));
  const clock = computeMatchClock(match, nowMs, clockSkewMs);
  const timing = clock.timing;
  const minute = latestMatchMinute(match);
  const phaseText = live
    ? periodStateLabel(timing.periodState, lang) || (match.phase ? phaseLabels[lang][match.phase] : t.liveScores)
    : '';

  return (
    <Modal title={t.matchSheet} onClose={onClose}>
      <div className="match-detail-banner">
        <span className="eyebrow">{cup.rounds[match.round]?.[lang]}</span>
        <Tag tone={live ? 'red' : match.validated ? 'green' : ''}>
          {live ? (
            <>
              <span className="live-dot" /> {phaseText}
              {clock.paused && (lang === 'ar' ? ' · متوقف مؤقتاً' : lang === 'en' ? ' · Paused' : ' · En pause')}
              {!match.timing && minute !== null ? ` · ${minute}′` : ''}
            </>
          ) : (
            matchStatusLabel(match, t)
          )}
        </Tag>
        {live && !match.bye && (
          <div className="detail-clock-bar">
            <span className="stopwatch-digits small" dir="ltr">
              {clock.formatted}
            </span>
            {clock.activeAddedMinutes > 0 && (
              <span className="added-time-badge" dir="ltr">
                +{clock.activeAddedMinutes} min
              </span>
            )}
          </div>
        )}
        <div className="match-versus">
          <div>
            <Crest team={home} size={65} />
            <Link href={home ? `/equipes/${home.id}` : '/equipes'} onClick={onClose}>
              {home?.name ?? t.toDetermine}
            </Link>
          </div>
          <div className="detail-score">
            <strong>{shown && !match.bye ? `${match.homeScore} – ${match.awayScore}` : 'VS'}</strong>
            {shown && !match.bye && <span>{live ? t.liveProvisional : t.finalScore}</span>}
          </div>
          <div>
            <Crest team={away} size={65} />
            <Link href={away ? `/equipes/${away.id}` : '/equipes'} onClick={onClose}>
              {away?.name ?? (match.bye ? t.matchBye : t.toDetermine)}
            </Link>
          </div>
        </div>
        {(match.validated || live) && match.homePenalties !== null && (
          <p>
            {t.penalties} : {match.homePenalties} – {match.awayPenalties}
          </p>
        )}
        <div className="match-meta">
          <span>
            <Clock3 size={14} />
            {dateLabel(match.date, lang, true, cup.presentation)} · {timeLabel(match.date, lang, cup.presentation)}
          </span>
          {!match.bye && (
            <span>
              <Clock3 size={14} />
              {lang === 'ar'
                ? `المدة: ${timing.regulationMinutes} د (${timing.firstHalfMinutes} + ${timing.secondHalfMinutes})`
                : lang === 'en'
                ? `Duration: ${timing.regulationMinutes} min (${timing.firstHalfMinutes} + ${timing.secondHalfMinutes})`
                : `Durée : ${timing.regulationMinutes} min (${timing.firstHalfMinutes} + ${timing.secondHalfMinutes})`}
              {timing.firstHalfAddedMinutes > 0 || timing.secondHalfAddedMinutes > 0 ? (
                <>
                  {' · '}
                  {timing.firstHalfAddedMinutes > 0 && `1MT +${timing.firstHalfAddedMinutes} min`}
                  {timing.firstHalfAddedMinutes > 0 && timing.secondHalfAddedMinutes > 0 && ' / '}
                  {timing.secondHalfAddedMinutes > 0 && `2MT +${timing.secondHalfAddedMinutes} min`}
                </>
              ) : null}
            </span>
          )}
          <span>
            <MapPin size={14} />
            {match.venue}
          </span>
        </div>
        <small>{t.localTime}</small>
      </div>
      {live && (
        <Notice>
          <p>{t.liveHelp}</p>
          {match.liveUpdatedAt && (
            <small>
              {t.liveUpdated} : {eventMomentLabel(match.liveUpdatedAt, lang, cup.presentation)}
            </small>
          )}
        </Notice>
      )}
      {match.validated && (
        <div className="match-outcome">
          {match.winnerId ? (
            <>
              <Check size={18} />
              {t.winner} : <strong>{cup.teams.find(team => team.id === match.winnerId)?.name}</strong>
            </>
          ) : (
            <>
              <Clock3 size={17} />
              {t.pending}
            </>
          )}
        </div>
      )}
      <div className="incident-heading">
        <h3 className="subheading">{t.events}</h3>
        <Link href="/notifications" className="arrow-link">
          <Bell size={14} />
          {t.notifications}
        </Link>
      </div>
      {!shown ? (
        <Notice>{t.validatedOnly}</Notice>
      ) : match.events.length === 0 ? (
        <Empty>{t.noEvents}</Empty>
      ) : (
        <div className="event-list incident-timeline">
          {orderedEvents(match.events).map((event, i) => {
            const team =
              (event.teamId ? cup.teams.find(tm => tm.id === event.teamId) : null) ??
              cup.teams.find(tm => tm.players.some(player => player.id === event.playerId));
            const player = team?.players.find(pl => pl.id === event.playerId);
            const playerIn = event.playerInId ? team?.players.find(pl => pl.id === event.playerInId) : null;
            const outLbl = lang === 'ar' ? 'خارج' : lang === 'en' ? 'Out' : 'Sortant';
            const inLbl = lang === 'ar' ? 'داخل' : lang === 'en' ? 'In' : 'Entrant';
            const periodLbl = event.period ? phaseLabels[lang][event.period] : '';
            return (
              <div className="event-row event-row-timed" key={event.id ?? i}>
                <time className="event-public-time" dateTime={event.occurredAt ?? undefined}>
                  {event.minute !== null
                    ? `${event.minute}′`
                    : event.occurredAt
                    ? eventMomentLabel(event.occurredAt, lang, cup.presentation)
                    : t.eventTimeUnknown}
                  {event.occurredAt && event.minute !== null && (
                    <small>{eventMomentLabel(event.occurredAt, lang, cup.presentation)}</small>
                  )}
                </time>
                <EventIcon type={event.type} />
                <span>
                  {event.type === 'substitution' && playerIn ? (
                    <span className="sub-event-detail">
                      <span className="sub-out-pill">
                        ↓ {outLbl} : <strong>{player ? playerName(player) : t.toDetermine}</strong>
                      </span>
                      <span className="sub-in-pill">
                        ↑ {inLbl} : <strong>{playerName(playerIn)}</strong>
                      </span>
                    </span>
                  ) : (
                    <strong>{player ? `${playerName(player)} · #${player.number}` : t.toDetermine}</strong>
                  )}
                  <small>
                    {team?.name}
                    {periodLbl ? ` · ${periodLbl}` : ''}
                  </small>
                </span>
                <Tag tone={event.type === 'red' || event.type === 'own_goal' ? 'red' : event.type === 'goal' || event.type === 'penalty_goal' ? 'green' : event.type === 'yellow' ? 'gold' : ''}>
                  {eventLabel(event.type, t)}
                </Tag>
              </div>
            );
          })}
        </div>
      )}

      {(match.lineups?.home?.validated || match.lineups?.away?.validated) && (
        <div className="public-lineups-section">
          <h3 className="subheading">
            {lang === 'ar'
              ? 'التشكيلة والبدلاء'
              : lang === 'en'
              ? 'Lineups & Substitutes'
              : 'Compositions & Remplaçants'}
          </h3>
          <div className="public-lineups-grid">
            {(['home', 'away'] as const).map(side => {
              const tm = side === 'home' ? home : away;
              const lu = match.lineups?.[side];
              if (!tm || !lu?.validated) return null;
              const onField = tm.players.filter(p => lu.onField.includes(p.id));
              const bench = tm.players.filter(p => lu.bench.includes(p.id));
              return (
                <div className="public-lineup-card" key={side}>
                  <div className="public-lineup-team">
                    <Crest team={tm} size={24} />
                    <strong>{tm.name}</strong>
                  </div>
                  <div className="public-lineup-group">
                    <span className="eyebrow">
                      {lang === 'ar' ? 'على أرضية الملعب' : lang === 'en' ? 'On the pitch' : 'Sur le terrain'} ({onField.length})
                    </span>
                    <ul>
                      {onField.map(p => (
                        <li key={p.id}>
                          <span className="shirt-number">#{p.number}</span> {playerName(p)}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="public-lineup-group bench">
                    <span className="eyebrow">
                      {lang === 'ar' ? 'البدلاء' : lang === 'en' ? 'Substitutes' : 'Remplaçants'} ({bench.length})
                    </span>
                    <ul>
                      {bench.map(p => (
                        <li key={p.id}>
                          <span className="shirt-number">#{p.number}</span> {playerName(p)}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Modal>
  );
}

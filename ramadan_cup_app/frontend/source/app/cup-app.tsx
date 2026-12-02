'use client';
import NotificationsPage from './notifications-page';
import MatchStrip from '@/components/match-strip';
import ThemeToggle from '@/components/theme-toggle';
import LanguageSwitcher from '@/components/language-switcher';
import { RulesModal, RulesPage } from '@/components/rules-view';
import { designText, competitionState } from '@/lib/design';
import LiveScores, { LiveNow } from './live-scores';
import { canApplyPublicCup, isLiveScore, LIVE_REFRESH_MS, PUBLIC_REFRESH_MS } from '@/lib/events';
import { apiFetch } from '@/api';
import { siteUrl } from '@/urls';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from '@/components/site-link';
import { usePathname } from '../navigation';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Download,
  Flag,
  GitBranch,
  Goal,
  Home as HomeIcon,
  Mail,
  MapPin,
  Menu,
  Moon,
  MoreHorizontal,
  Pause,
  Phone,
  Play,
  Radio,
  Search,
  Shield,
  Smartphone,
  Star,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  CupContext,
  useCup,
  Crest,
  Tag,
  ArrowLink,
  SectionTitle,
  Empty,
  Notice,
  Modal,
  Bracket,
  MatchCard,
  MatchDetail,
  EliminatedStamp,
} from '@/components/cup-ui';
import type { Cup, Lang, Match, Team } from '@/lib/types';
import { text, dateLabel, timeLabel, dayLabel, errorLabel } from '@/lib/i18n';
import { champion, eliminated, findPlayer, playerName, playerStats, scorers, teamStats } from '@/lib/tournament';
import AdminPanel from './admin-panel';
import HistoryPage from './history-page';
import { primaryRoutes, INSTITUT_CIEL_URL } from '@/lib/navigation';

const routes = primaryRoutes;

export default function CupApp({ initialCup }: { initialCup: Cup }) {
  const pathname = usePathname() ?? '/';
  const [cup, setCup] = useState<Cup>(initialCup);
  const [lang, setLang] = useState<Lang>('fr');
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState('');
  const [selectedMatch, setSelectedMatch] = useState<Match | null>(null);
  const [installHelp, setInstallHelp] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [installed, setInstalled] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [offline, setOffline] = useState(false);
  const [ready, setReady] = useState(false);
  const linkedMatch = useRef('');
  const mainNavRef = useRef<HTMLElement>(null);
  const menuToggleRef = useRef<HTMLButtonElement>(null);
  const bottomMoreRef = useRef<HTMLButtonElement>(null);

  const t = text[lang];
  const d = designText[lang];
  const isAdminRoute = pathname.startsWith('/administration');
  const isLiveRoute = pathname === '/live' || pathname === '/direct';
  const liveCount = cup.matches.filter(isLiveScore).length;

  useEffect(() => {
    setReady(true);
    try {
      const remembered = localStorage.getItem('ciel-language');
      if (remembered === 'en' || remembered === 'ar' || remembered === 'fr') setLang(remembered);
    } catch {}
    setOffline(!navigator.onLine);
    setInstalled(
      window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true
    );
    const capture = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const done = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };
    const online = () => {
      setOffline(!navigator.onLine);
    };
    window.addEventListener('beforeinstallprompt', capture);
    window.addEventListener('appinstalled', done);
    window.addEventListener('online', online);
    window.addEventListener('offline', online);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register(siteUrl('/sw.js'), { updateViaCache: 'none' }).catch(() => {});
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', capture);
      window.removeEventListener('appinstalled', done);
      window.removeEventListener('online', online);
      window.removeEventListener('offline', online);
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    try {
      localStorage.setItem('ciel-language', lang);
    } catch {}
  }, [lang]);

  useEffect(() => {
    setMenu(false);
    setSelectedMatch(null);
    setLoadError(false);
    if (pathname === '/administration') return;
    setCup(initialCup);
    let stopped = false;
    let inFlight = false;
    const controller = new AbortController();
    async function refresh() {
      if (stopped || inFlight) return;
      inFlight = true;
      try {
        const response = await apiFetch('/api/cup', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw Error();
        const data = (await response.json()) as Cup;
        if (!Number.isInteger(data.revision)) throw Error();
        if (!stopped) {
          setCup(previous => (canApplyPublicCup(previous, data) ? data : previous));
          setLoadError(response.headers.get('X-CIEL-Stale') === '1');
        }
      } catch {
        if (!stopped) setLoadError(true);
      } finally {
        inFlight = false;
      }
    }
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden && navigator.onLine) void refresh();
    }, isLiveRoute ? LIVE_REFRESH_MS : PUBLIC_REFRESH_MS);
    const visible = () => {
      if (!document.hidden && navigator.onLine) void refresh();
    };
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('online', visible);
    return () => {
      stopped = true;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('online', visible);
    };
  }, [pathname, initialCup]);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('match');
    if (!id || linkedMatch.current === id) return;
    const match = cup.matches.find(m => m.id === id);
    if (match) {
      linkedMatch.current = id;
      setSelectedMatch(match);
    }
  }, [pathname, cup]);

  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(''), 5500);
    return () => clearTimeout(timeout);
  }, [toast]);

  // Dismiss mobile "Plus" / navigation drawer on outside pointerdown or Escape.
  useEffect(() => {
    if (!menu) return;
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node | null;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      const inside = [mainNavRef.current, menuToggleRef.current, bottomMoreRef.current].some(
        el => el && ((target && el.contains(target)) || path.includes(el))
      );
      if (!inside) setMenu(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenu(false);
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menu]);

  // Global safeguard for any <details class="nav-more"> / dropdown elements: close on outside pointerdown, item selection, or Escape.
  useEffect(() => {
    function onPointerDown(e: PointerEvent) {
      const openMenus = document.querySelectorAll<HTMLDetailsElement>('details.nav-more[open], details[data-dropdown][open]');
      if (!openMenus.length) return;
      const target = e.target as Node | null;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      openMenus.forEach(details => {
        if ((target && details.contains(target)) || path.includes(details)) return;
        details.open = false;
      });
    }
    function onClick(e: MouseEvent) {
      const target = e.target instanceof Element ? e.target : null;
      const link = target?.closest('details.nav-more[open] a, details[data-dropdown][open] a');
      if (link) {
        const details = link.closest('details');
        if (details) details.open = false;
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      document
        .querySelectorAll<HTMLDetailsElement>('details.nav-more[open], details[data-dropdown][open]')
        .forEach(details => {
          details.open = false;
        });
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  async function install() {
    if (installed) return;
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstalled(true);
        setInstallPrompt(null);
      }
    } else {
      setInstallHelp(true);
    }
  }

  const key = pathname.split('/')[1];
  const titles: Record<string, string> = {
    tournoi: t.tournament,
    equipes: t.teams,
    matchs: t.matchesNav,
    reglement: t.rulesTitle,
    live: t.liveLink,
    planning: t.matchesNav,
    direct: t.liveLink,
    resultats: t.results,
    goleador: t.scorers,
    recompenses: t.awards,
    histoire: t.ourStory,
    'a-propos': t.ourStory,
    contact: t.contact,
    notifications: t.notifications,
    administration: t.admin,
  };

  function isNavActive(href: string) {
    if (href === '/') return pathname === '/';
    if (href === '/live') return pathname === '/live' || pathname === '/direct';
    if (href === '/matchs') {
      return ['/matchs', '/planning', '/resultats'].some(p => pathname === p || pathname.startsWith(p + '/'));
    }
    return pathname === href || pathname.startsWith(href + '/');
  }

  return (
    <CupContext.Provider value={{ cup, lang, t, ready, update: setCup, notify: setToast, openMatch: setSelectedMatch }}>
      <div className={`site ${lang === 'ar' ? 'arabic' : ''}`}>
        <a className="skip-link" href="#main">
          {t.discover}
        </a>

        {/* Single unified navigation header — NO secondary utility bar, NO Connexion / Inscription / Inscrire mon équipe */}
        <header className="site-header">
          <div className="nav-bar">
            <div className="container nav-inner">
              <Link href="/" className="brand" aria-label="Ramadan Cup Institut CIEL">
                <span className="logo-frame">
                  <img className="logo-light" src={siteUrl('/assets/ciel.png')} width="107" height="76" alt="Institut CIEL" />
                  <img className="logo-dark" src={siteUrl('/assets/ciel-white.png')} width="107" height="76" alt="Institut CIEL" />
                </span>
                <span className="accreditation-frame">
                  <img
                    src={siteUrl('/assets/accredite.png')}
                    width="64"
                    height="64"
                    alt="Établissement accrédité — Formation professionnelle privée"
                  />
                </span>
                <span className="brand-name">
                  RAMADAN <b>CUP<span className="brand-dot">.</span></b>
                </span>
              </Link>

              <nav
                ref={mainNavRef}
                className={`main-nav ${menu ? 'open' : ''}`}
                aria-label={t.navigation}
                onClick={e => {
                  if ((e.target as Element | null)?.closest('a')) setMenu(false);
                }}
              >
                {routes.map(([href, labelKey]) => (
                  <Link
                    key={href}
                    href={href}
                    className={`${isNavActive(href) ? 'active' : ''} ${href === '/live' ? 'nav-live-link' : ''}`.trim()}
                    aria-current={pathname === href || (href === '/live' && pathname === '/direct') ? 'page' : undefined}
                  >
                    {href === '/live' ? (
                      <span className="nav-live-label">
                        {liveCount > 0 && <span className="nav-live-dot" aria-hidden="true" />}
                        <span>{t[labelKey]}</span>
                        <span className={`nav-live-badge ${liveCount > 0 ? 'has-live' : ''}`}>{liveCount}</span>
                      </span>
                    ) : (
                      t[labelKey]
                    )}
                  </Link>
                ))}
                <div className="mobile-extra">
                  <Link href="/notifications">{t.notifications}</Link>
                </div>
              </nav>

              <div className="header-controls">
                <LanguageSwitcher lang={lang} onChange={setLang} ariaLabel={t.languageLabel} />
                <ThemeToggle lang={lang} />
                <button
                  ref={menuToggleRef}
                  type="button"
                  className="menu-toggle icon-btn"
                  onClick={() => setMenu(v => !v)}
                  aria-label={menu ? t.close : t.menu}
                  aria-expanded={menu}
                >
                  {menu ? <X size={21} /> : <Menu size={21} />}
                </button>
              </div>
            </div>
          </div>
          {!isAdminRoute && <MatchStrip />}
        </header>

        {offline && <div className="connection-bar">{t.offline}</div>}

        <main id="main">
          {key && titles[key] && (
            <div className="page-banner no-print">
              <div className="container">
                <div className="breadcrumbs">
                  <Link href="/">{t.home}</Link>
                  <span>/</span>
                  <span>{titles[key]}</span>
                </div>
                <div className="banner-title">
                  <h1>{key === 'a-propos' ? t.aboutTitle : key === 'contact' ? t.contactTitle : titles[key]}</h1>
                  <span className="edition-pill">
                    <Moon size={14} />
                    {t.edition} <bdi dir="ltr">{cup.settings.edition}</bdi>
                  </span>
                </div>
              </div>
            </div>
          )}

          {loadError && (
            <div className="container load-error no-print">
              <Notice tone="warning">
                {isLiveRoute ? t.liveRefreshError : t.loadError}
                <button className="text-button" onClick={() => window.location.reload()}>
                  {t.refresh}
                </button>
              </Notice>
            </div>
          )}

          {!key ? (
            <Home />
          ) : key === 'tournoi' ? (
            <Tournament />
          ) : key === 'equipes' ? (
            <Teams teamId={pathname.split('/')[2]} />
          ) : key === 'matchs' || key === 'planning' ? (
            <MatchesPage initialStatus="all" />
          ) : key === 'reglement' ? (
            <RulesPage />
          ) : key === 'live' || key === 'direct' ? (
            <LiveScores />
          ) : key === 'resultats' ? (
            <MatchesPage initialStatus="finished" />
          ) : key === 'goleador' ? (
            <Scorers />
          ) : key === 'recompenses' ? (
            <Awards />
          ) : key === 'histoire' || key === 'a-propos' ? (
            <HistoryPage />
          ) : key === 'contact' ? (
            <Contact />
          ) : key === 'notifications' ? (
            <NotificationsPage />
          ) : key === 'administration' ? (
            <AdminPanel />
          ) : (
            <div className="container page-content">
              <Empty>404</Empty>
              <Link className="btn btn-navy" href="/">
                {t.home}
              </Link>
            </div>
          )}
        </main>

        <footer className="site-footer no-print">
          <div className="container footer-main">
            <div className="footer-brand">
              <Link href="/" className="brand">
                <span className="logo-frame">
                  <img className="logo-light" src={siteUrl('/assets/ciel.png')} width="107" height="76" alt="Institut CIEL" />
                  <img className="logo-dark" src={siteUrl('/assets/ciel-white.png')} width="107" height="76" alt="Institut CIEL" />
                </span>
                <span className="accreditation-frame">
                  <img
                    src={siteUrl('/assets/accredite.png')}
                    width="64"
                    height="64"
                    alt="Établissement accrédité — Formation professionnelle privée"
                  />
                </span>
                <span className="brand-name">
                  RAMADAN <b>CUP<span className="brand-dot">.</span></b>
                </span>
              </Link>
              <p>{t.footerText}</p>
              <a
                className="footer-institut-link"
                href={INSTITUT_CIEL_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t.officialWebsite}
                <ArrowUpRight size={13} />
              </a>
              <span className="footer-since">
                <Moon size={13} />
                2022 — <bdi dir="ltr">{cup.settings.edition}</bdi>
              </span>
            </div>

            <div className="footer-links">
              <h3>{t.navigation}</h3>
              <Link href="/tournoi">{t.tournament}</Link>
              <Link href="/equipes">{t.teams}</Link>
              <Link href="/matchs">{t.matchesNav}</Link>
              <Link href="/reglement">{t.rulesTitle}</Link>
              <Link href="/live">{t.liveLink}</Link>
            </div>

            <div className="footer-links">
              <h3>{t.followCup}</h3>
              <Link href="/goleador">{t.scorers}</Link>
              <Link href="/recompenses">{t.awards}</Link>
              <Link href="/histoire">{t.ourStory}</Link>
              <Link href="/contact">{t.contact}</Link>
              <Link href="/notifications">{t.notifications}</Link>
            </div>

            <div className="footer-app">
              <Smartphone size={25} strokeWidth={1.4} />
              <h3>{t.install}</h3>
              <p>{t.installText}</p>
              <button className="btn btn-outline-light" onClick={install} disabled={installed}>
                {installed ? <Check size={15} /> : <Download size={15} />} {installed ? t.installed : t.install}
              </button>
            </div>
          </div>

          <div className="footer-bottom container">
            <span>
              © {t.rights} <bdi dir="ltr">{cup.settings.edition}</bdi>
            </span>
            <span>
              {t.localTime}
              <span className="dot-separator">·</span>
              <Link href="/reglement">{t.rulesTitle}</Link>
              <span className="dot-separator">·</span>
              <Link href="/histoire">{t.ourStory}</Link>
              <span className="dot-separator">·</span>
              <Link href="/contact">{t.contact}</Link>
            </span>
          </div>
        </footer>

        {!isAdminRoute && (
          <nav className="mobile-bottom-nav no-print" aria-label={t.navigation}>
            <Link href="/" className={pathname === '/' ? 'active' : ''}>
              <HomeIcon size={20} />
              <span>{t.home}</span>
            </Link>
            <Link href="/tournoi" className={pathname === '/tournoi' ? 'active' : ''}>
              <GitBranch size={20} />
              <span>{t.tournament}</span>
            </Link>
            <Link href="/live" className={`mobile-live-tab ${isNavActive('/live') ? 'active' : ''}`}>
              <span className="mobile-live-icon-wrap">
                <Radio size={20} />
                <span className={`nav-live-badge ${liveCount > 0 ? 'has-live' : ''}`}>{liveCount}</span>
              </span>
              <span>{t.liveLink}</span>
            </Link>
            <Link href="/matchs" className={isNavActive('/matchs') ? 'active' : ''}>
              <Flag size={20} />
              <span>{t.matchesNav}</span>
            </Link>
            <button
              ref={bottomMoreRef}
              type="button"
              className={menu ? 'active' : ''}
              onClick={() => {
                setMenu(v => !v);
                document.querySelector('.site-header')?.scrollIntoView({ block: 'start' });
              }}
              aria-expanded={menu}
            >
              <MoreHorizontal size={21} />
              <span>{d.more}</span>
            </button>
          </nav>
        )}

        {toast && (
          <div className="toast" role="status">
            <CheckCircle2 size={19} />
            <span>{toast}</span>
            <button onClick={() => setToast('')} aria-label={t.close}>
              <X size={15} />
            </button>
          </div>
        )}

        {selectedMatch && (
          <MatchDetail
            match={cup.matches.find(m => m.id === selectedMatch.id) ?? selectedMatch}
            onClose={() => setSelectedMatch(null)}
          />
        )}

        {installHelp && (
          <Modal title={t.install} onClose={() => setInstallHelp(false)}>
            <div className="install-illustration">
              <Smartphone size={62} strokeWidth={1} />
              <Download size={26} />
            </div>
            <p className="body-copy">{t.iosInstall}</p>
          </Modal>
        )}

        {/* Mandatory first-visit regulations popup — never displayed in Administration */}
        <RulesModal lang={lang} onLangChange={setLang} disabled={isAdminRoute} />
      </div>
    </CupContext.Provider>
  );
}

function Demo() {
  const { cup, t } = useCup();
  return cup.settings.demo ? (
    <div className="demo-notice no-print">
      <span className="demo-dot" />
      <strong>{t.demoShort}</strong>
      <span>{t.demo}</span>
    </div>
  ) : null;
}

function Hero() {
  const { cup, lang, t, openMatch } = useCup();
  const upcoming = [...cup.matches]
    .filter(m => m.status === 'scheduled' && m.home && m.away)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const live = cup.matches.some(isLiveScore);
  const d = designText[lang];
  const video = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState(false);
  const userPaused = useRef(false);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || (navigator as any).connection?.saveData) {
      userPaused.current = true;
      v.pause();
      setPaused(true);
    } else {
      v.play().catch(() => setPaused(true));
    }
    const observer = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) v.pause();
        else if (!userPaused.current) v.play().catch(() => setPaused(true));
      },
      { threshold: 0.05 }
    );
    observer.observe(v);
    return () => observer.disconnect();
  }, []);

  return (
    <section className="home-hero">
      <video
        ref={video}
        className="hero-video"
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        poster={siteUrl('/assets/hero-poster.jpg')}
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(true)}
        onError={() => setError(true)}
        aria-label={t.replay}
      >
        <source src={siteUrl('/assets/ramadan-night.mp4')} type="video/mp4" />
      </video>
      <div className="hero-shade" />
      <div className="hero-grain" />
      <div className="container hero-inner">
        <div className="hero-topline">
          <span className="hero-edition">
            <span className="tiny-star">✦</span>
            {t.institution}
            <span className="hero-dash" />
            <bdi dir="ltr">{cup.settings.edition}</bdi>
          </span>
          <span className="hero-moon">
            <Moon size={23} strokeWidth={1.2} />
            <span>
              RAMADAN
              <br />
              <b>CUP</b>
            </span>
          </span>
        </div>

        <div className="hero-stage">
          <div className="hero-copy">
            <span className="hero-kicker">{t.start}</span>
            <h1>
              {t.hero1}
              <br />
              <em>{t.hero2}</em>
            </h1>
            <p>{t.heroText}</p>
            <div className="hero-actions">
              <Link className="btn btn-red" href={live ? '/direct' : '/tournoi'}>
                {live ? d.liveAction : t.discover}
                <ArrowUpRight size={18} />
              </Link>
              <Link href="/matchs" className="hero-secondary">
                <CalendarDays size={17} />
                {t.openSchedule}
                <ArrowRight size={16} />
              </Link>
            </div>
          </div>

          <aside className="hero-fixture">
            <div className="hero-fixture-top">
              <span className="eyebrow">{d.next}</span>
              <span className="fixture-orbit">
                <Moon size={18} />
              </span>
            </div>
            <h2>{t.nextMatch}</h2>
            {upcoming ? (
              <>
                <div className="fixture-teams">
                  {([upcoming.home, upcoming.away] as const).map((id, i) => {
                    const team = cup.teams.find(x => x.id === id);
                    return (
                      <div key={i}>
                        <Crest team={team} size={54} />
                        <strong>{team?.name ?? t.toDetermine}</strong>
                      </div>
                    );
                  })}
                  <span className="fixture-vs">VS</span>
                </div>
                <div className="fixture-meta">
                  <span>
                    <CalendarDays size={15} />
                    {dateLabel(upcoming.date, lang, true, cup.presentation)} ·{' '}
                    {timeLabel(upcoming.date, lang, cup.presentation)}
                  </span>
                  <span>
                    <MapPin size={15} />
                    {upcoming.venue || t.toAnnounce}
                  </span>
                </div>
                <button type="button" className="fixture-detail" onClick={() => openMatch(upcoming)}>
                  {d.matchDetails}
                  <ArrowUpRight size={17} />
                </button>
              </>
            ) : (
              <div className="fixture-awaiting">
                <Trophy size={43} strokeWidth={1} />
                <p>{d.noNext}</p>
                <Link href="/matchs">
                  {t.openSchedule}
                  <ArrowRight size={15} />
                </Link>
              </div>
            )}
          </aside>
        </div>

        <div className="hero-bottom">
          <button
            className="scroll-cue"
            onClick={() =>
              document.getElementById('competition')?.scrollIntoView({
                behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
                block: 'start',
              })
            }
          >
            <span className="scroll-circle">
              <ArrowDown size={20} />
            </span>
            <span>{t.scroll}</span>
          </button>
          <span className="hero-side-copy">{t.heroSide}</span>
          <div className="video-controls">
            <span>
              <i />
              {t.replay}
            </span>
            <button
              className="video-toggle"
              aria-label={paused ? t.play : t.pause}
              onClick={() => {
                if (error) {
                  setError(false);
                  video.current?.load();
                  video.current?.play();
                  return;
                }
                if (paused) {
                  userPaused.current = false;
                  video.current?.play();
                } else {
                  userPaused.current = true;
                  video.current?.pause();
                }
              }}
            >
              {paused ? <Play size={15} /> : <Pause size={15} />}
            </button>
          </div>
        </div>
        {error && (
          <button
            className="video-error"
            onClick={() => {
              setError(false);
              video.current?.load();
              video.current?.play();
            }}
          >
            {t.videoUnavailable}
          </button>
        )}
      </div>
    </section>
  );
}

function Home() {
  const { cup, lang, t } = useCup();
  const completed = [...cup.matches].filter(m => m.validated && !m.bye).sort((a, b) => b.date.localeCompare(a.date));
  const upcoming = [...cup.matches]
    .filter(m => m.status === 'scheduled' && m.home && m.away)
    .sort((a, b) => a.date.localeCompare(b.date));
  const totalPlayers = cup.teams.reduce((sum, tm) => sum + tm.players.length, 0);

  return (
    <>
      <Hero />
      <div id="competition" className="competition-section">
        <div className="container">
          <Demo />
          <div className="home-push-link">
            <Bell size={18} />
            <span>{t.notificationsIntro}</span>
            <Link href="/notifications" className="arrow-link">
              {t.notifications}
              <ArrowRight size={14} />
            </Link>
          </div>
          <LiveNow />
          <div className="quick-matches">
            <div className="quick-label">
              <span className="eyebrow">MATCH CENTER</span>
              <h2>{t.competition}</h2>
              <ArrowLink href="/matchs">{t.allMatches}</ArrowLink>
            </div>
            {[
              ...completed.slice(0, 2).map(m => ({ m, label: t.lastResult })),
              ...upcoming.slice(0, 1).map(m => ({ m, label: t.nextMatch })),
            ].map(({ m, label }) => (
              <div className="quick-match" key={m.id}>
                <span className="eyebrow">{label}</span>
                <MatchCard match={m} compact />
              </div>
            ))}
          </div>

          <section className="home-bracket-section">
            <SectionTitle eyebrow={t.eachMatch} title={t.road}>
              <span className="tournament-format">
                <span className="legend-dot red" />
                {t.knockout}
              </span>
            </SectionTitle>
            <div className="tournament-stats">
              <p>{t.roadSub}</p>
              <span>
                <Users size={15} />
                <b>{cup.teams.length}</b> {t.participants}
              </span>
              <span>
                <Users size={15} />
                <b>{totalPlayers}</b> {t.players.toLowerCase()}
              </span>
              <span>
                <Flag size={15} />
                <b>{cup.matches.length}</b> {t.matches.toLowerCase()}
              </span>
              <span>
                <Trophy size={15} />
                <b>1</b> {t.champion.toLowerCase()}
              </span>
            </div>
            <div className="panel bracket-panel">
              <div className="panel-heading">
                <h3>
                  <Trophy size={17} />
                  {t.bracket}
                </h3>
                <span>
                  {t.edition} <bdi dir="ltr">{cup.settings.edition}</bdi>
                </span>
              </div>
              <Bracket />
            </div>
          </section>

          <section className="home-lower">
            <div className="panel scorer-preview">
              <div className="panel-heading">
                <h3>
                  <Goal size={18} />
                  {t.scorers}
                </h3>
                <ArrowLink href="/goleador">{t.seeRanking}</ArrowLink>
              </div>
              <ScorerTable limit={4} />
            </div>
            <div className="spirit-card">
              <span className="eyebrow">{t.aboutEyebrow}</span>
              <h2>{t.aboutTitle}</h2>
              <p>{cup.settings.intro[lang]}</p>
              <ArrowLink href="/histoire">{t.ourStory}</ArrowLink>
              <div className="spirit-year">
                20<span>22</span>
                <small>EST.</small>
              </div>
            </div>
          </section>

          <section className="awards-teaser">
            <div>
              <span className="eyebrow">
                RAMADAN CUP · <bdi dir="ltr">{cup.settings.edition}</bdi>
              </span>
              <h2>{t.awardsIntro}</h2>
            </div>
            <div className="award-icons">
              <span>
                <Shield size={28} strokeWidth={1.4} />
                {t.bestGoalkeeper}
              </span>
              <span>
                <Trophy size={33} strokeWidth={1.4} />
                {t.bestTeam}
              </span>
              <span>
                <Star size={29} strokeWidth={1.4} />
                {t.mvp}
              </span>
            </div>
            <ArrowLink href="/recompenses">{t.awards}</ArrowLink>
          </section>
        </div>
      </div>
    </>
  );
}

function Tournament() {
  const { cup, t } = useCup();
  return (
    <div className="container page-content tournament-print-page">
      <div className="print-bracket-header only-print">
        <img src={siteUrl('/assets/ciel.png')} alt="Institut CIEL" width="90" height="64" />
        <div>
          <strong>RAMADAN CUP — INSTITUT CIEL</strong>
          <span>
            {t.edition} {cup.settings.edition} · {t.bracket}
          </span>
        </div>
        <img src={siteUrl('/assets/accredite.png')} alt="Accrédité" width="56" height="56" />
      </div>
      <Demo />
      <SectionTitle eyebrow={t.eachMatch} title={t.road}>
        <Tag>{t.knockout}</Tag>
      </SectionTitle>
      <div className="panel bracket-panel">
        <div className="panel-heading">
          <h3>{t.bracket}</h3>
          <span>
            {cup.teams.length} {t.participants}
          </span>
        </div>
        <Bracket showPrint />
      </div>
    </div>
  );
}

function Teams({ teamId }: { teamId?: string }) {
  const { cup, t } = useCup();
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const team = cup.teams.find(x => x.id === teamId);
  if (team) return <TeamPage team={team} />;

  const list = cup.teams.filter(
    x =>
      x.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()) &&
      (filter === 'all' || (filter === 'in' ? !eliminated(cup, x.id) : eliminated(cup, x.id)))
  );

  return (
    <div className="container page-content">
      <Demo />
      <p className="page-intro">{t.teamIntro}</p>
      <div className="filter-bar">
        <div className="tabs">
          {[
            ['all', t.all],
            ['in', t.inRace],
            ['out', t.eliminated],
          ].map(([value, label]) => (
            <button className={filter === value ? 'active' : ''} key={value} onClick={() => setFilter(value)}>
              {label}
              <span>
                {value === 'all'
                  ? cup.teams.length
                  : cup.teams.filter(x => (value === 'in' ? !eliminated(cup, x.id) : eliminated(cup, x.id))).length}
              </span>
            </button>
          ))}
        </div>
        <label className="search-field">
          <Search size={17} />
          <input
            aria-label={t.searchTeams}
            placeholder={t.searchTeams}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </label>
      </div>

      <div className="team-grid">
        {list.map(tm => {
          const s = teamStats(cup, tm);
          const state = competitionState(cup, tm.id);
          const out = state === 'eliminated';
          return (
            <Link className={`team-card ${out ? 'is-eliminated' : ''}`} key={tm.id} href={`/equipes/${tm.id}`}>
              <div className="team-card-top">
                <span className="team-short">{tm.short}</span>
                <Tag tone={out ? 'red' : state === 'champion' ? 'gold' : 'green'}>
                  {state === 'champion' ? (
                    <>
                      <Trophy size={10} />
                      {t.champion}
                    </>
                  ) : state === 'qualified' ? (
                    t.qualified
                  ) : out ? (
                    t.eliminated
                  ) : (
                    t.inRace
                  )}
                </Tag>
              </div>
              <div className="team-card-crest" style={{ '--team-color': tm.color } as React.CSSProperties}>
                <Crest team={tm} size={78} />
                {out && <EliminatedStamp />}
              </div>
              <h2>{tm.name}</h2>
              <p>
                {tm.players.length} {t.players.toLowerCase()} · {s.wins}V / {s.losses}D
              </p>
              <div className="team-discipline">
                <span>
                  <span className="discipline-card yellow" />
                  {s.yellow}
                </span>
                <span>
                  <span className="discipline-card red" />
                  {s.red}
                </span>
                <span>
                  <Goal size={15} />
                  {s.goals}
                </span>
              </div>
              <div className="team-card-bottom">
                {t.viewTeam}
                <ArrowUpRight size={16} />
              </div>
            </Link>
          );
        })}
      </div>
      {list.length === 0 && <Empty>{t.noTeams}</Empty>}
      <Notice>{t.disciplineText}</Notice>
    </div>
  );
}

function TeamPage({ team }: { team: Team }) {
  const { cup, t } = useCup();
  const stats = teamStats(cup, team);
  const state = competitionState(cup, team.id);
  const out = state === 'eliminated';

  return (
    <div className="container page-content">
      <Link className="back-link" href="/equipes">
        <ArrowLeft size={16} />
        {t.backTeams}
      </Link>
      <Demo />
      <div className={`team-profile panel ${out ? 'is-eliminated' : ''}`}>
        <div className="profile-crest">
          <Crest team={team} size={94} />
          {out && <EliminatedStamp />}
        </div>
        <div>
          <Tag tone={out ? 'red' : state === 'champion' ? 'gold' : 'green'}>{t[state]}</Tag>
          <h1>{team.name}</h1>
          <p>
            {team.players.length} {t.players.toLowerCase()}
          </p>
        </div>
        <div className="profile-stats">
          <span>
            <b>{stats.played}</b>
            {t.matchesPlayed}
          </span>
          <span>
            <b className="green-text">{stats.wins}</b>
            {t.wins}
          </span>
          <span>
            <b className="red-text">{stats.losses}</b>
            {t.losses}
          </span>
          <span>
            <b>{stats.goals}</b>
            {t.goals}
          </span>
          <span>
            <b className="gold-text">{stats.yellow}</b>
            {t.yellow}
          </span>
          <span>
            <b className="red-text">{stats.red}</b>
            {t.red}
          </span>
        </div>
      </div>

      <div className="panel table-panel">
        <div className="panel-heading">
          <h3>
            <Users size={18} />
            {t.roster}
          </h3>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{t.number}</th>
                <th>{t.player}</th>
                <th>{t.nickname}</th>
                <th>{t.role}</th>
                <th>{t.goals}</th>
                <th>
                  <span className="discipline-card yellow" />
                  <span className="sr-only">{t.yellow}</span>
                </th>
                <th>
                  <span className="discipline-card red" />
                  <span className="sr-only">{t.red}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {team.players.map(p => {
                const s = playerStats(cup, p.id);
                return (
                  <tr key={p.id}>
                    <td className="shirt-number">{p.number.toString().padStart(2, '0')}</td>
                    <td>
                      <strong>
                        {p.firstName} {p.lastName}
                      </strong>
                    </td>
                    <td className="muted-text">{p.nickname || '—'}</td>
                    <td className="muted-text">{p.role === 'goalkeeper' ? t.goalkeeper : t.fieldPlayer}</td>
                    <td>
                      <b>{s.goals}</b>
                    </td>
                    <td>{s.yellow}</td>
                    <td>{s.red}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <SectionTitle title={t.matches} />
      <div className="matches-grid">
        {cup.matches
          .filter(m => m.home === team.id || m.away === team.id)
          .map(m => (
            <MatchCard key={m.id} match={m} />
          ))}
      </div>
      <Notice>{t.disciplineText}</Notice>
    </div>
  );
}

/** Unified Matchs page with status tabs (All / Upcoming / Live / Finished / Postponed) + round, team, date filters. */
function MatchesPage({ initialStatus = 'all' }: { initialStatus?: 'all' | 'scheduled' | 'live' | 'finished' | 'postponed' }) {
  const { cup, lang, t } = useCup();
  const [statusFilter, setStatusFilter] = useState<'all' | 'scheduled' | 'live' | 'finished' | 'postponed'>(initialStatus);
  const [team, setTeam] = useState('');
  const [date, setDate] = useState('');
  const [round, setRound] = useState('');

  useEffect(() => {
    setStatusFilter(initialStatus);
  }, [initialStatus]);

  function matchesStatus(m: Match, s: typeof statusFilter) {
    if (s === 'all') return true;
    if (s === 'live') return isLiveScore(m);
    if (s === 'finished') return m.validated || m.status === 'finished';
    if (s === 'postponed') return m.status === 'postponed' || m.status === 'cancelled';
    return m.status === 'scheduled' && !m.validated;
  }

  const list = [...cup.matches]
    .filter(
      m =>
        matchesStatus(m, statusFilter) &&
        (!team || m.home === team || m.away === team) &&
        (!date || dayLabel(m.date, lang, cup.presentation) === date) &&
        (!round || m.round === Number(round) - 1)
    )
    .sort((a, b) => (statusFilter === 'finished' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));

  const dates = [...new Set(list.map(m => dateLabel(m.date, lang, true, cup.presentation)))];

  const statusTabs: Array<[typeof statusFilter, string]> = [
    ['all', t.allMatches],
    ['scheduled', t.scheduled],
    ['live', t.live],
    ['finished', t.finished],
    ['postponed', t.postponed],
  ];

  return (
    <div className="container page-content">
      <Demo />
      <p className="page-intro">{t.scheduleIntro}</p>

      <div className="tabs matches-status-tabs" role="tablist" aria-label={t.matchesNav}>
        {statusTabs.map(([value, label]) => {
          const count = cup.matches.filter(m => matchesStatus(m, value)).length;
          return (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={statusFilter === value}
              className={statusFilter === value ? 'active' : ''}
              onClick={() => setStatusFilter(value)}
            >
              {value === 'live' && count > 0 && <span className="live-dot" />}
              {label}
              <span>{count}</span>
            </button>
          );
        })}
      </div>

      <div className="filter-bar schedule-filters">
        <label>
          <span>{t.team}</span>
          <select value={team} onChange={e => setTeam(e.target.value)}>
            <option value="">{t.filterTeam}</option>
            {cup.teams.map(x => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{t.filterDate}</span>
          <input type="date" value={date} onChange={e => setDate(e.target.value)} />
        </label>
        <label>
          <span>{t.round}</span>
          <select value={round} onChange={e => setRound(e.target.value)}>
            <option value="">{t.filterRound}</option>
            {cup.rounds.map((r, i) => (
              <option key={i} value={i + 1}>
                {r[lang]}
              </option>
            ))}
          </select>
        </label>
        <button
          className="btn btn-ghost"
          onClick={() => {
            setStatusFilter('all');
            setTeam('');
            setDate('');
            setRound('');
          }}
        >
          <X size={14} />
          {t.resetFilters}
        </button>
      </div>

      <p className="time-zone">
        <Clock3 size={14} />
        {t.localTime}
      </p>

      {dates.map(d => (
        <section className="schedule-day" key={d}>
          <h2>
            <CalendarDays size={18} />
            {d}
          </h2>
          <div className="matches-grid">
            {list
              .filter(m => dateLabel(m.date, lang, true, cup.presentation) === d)
              .map(m => (
                <MatchCard key={m.id} match={m} />
              ))}
          </div>
        </section>
      ))}
      {list.length === 0 && <Empty>{t.noMatches}</Empty>}
      <Notice>{t.validatedOnly}</Notice>
    </div>
  );
}

function ScorerTable({ limit }: { limit?: number }) {
  const { cup, t } = useCup();
  const rows = scorers(cup).slice(0, limit);
  return rows.length ? (
    <div className="table-scroll">
      <table className="scorer-table">
        <thead>
          <tr>
            <th>{t.rank}</th>
            <th>{t.player}</th>
            <th>{t.team}</th>
            <th>{t.goals}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.player.id}>
              <td>
                <span className={`rank ${row.rank === 1 ? 'first' : ''}`}>{row.rank.toString().padStart(2, '0')}</span>
              </td>
              <td>
                <strong>
                  {playerName(row.player)} <small className="player-number-label">#{row.player.number}</small>
                </strong>
              </td>
              <td>
                <Link className="table-team" href={`/equipes/${row.team.id}`}>
                  <Crest team={row.team} size={23} />
                  {row.team.name}
                </Link>
              </td>
              <td>
                <b className="goal-count">{row.goals}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty>{t.noGoals}</Empty>
  );
}

function Scorers() {
  const { cup, t } = useCup();
  const leader = scorers(cup)[0];
  return (
    <div className="container page-content">
      <Demo />
      <p className="page-intro">{t.scorersIntro}</p>
      {leader && (
        <div className="scorer-leader">
          <div className="leader-icon">
            <Goal size={64} strokeWidth={1} />
          </div>
          <div>
            <span className="eyebrow">
              {t.scorers} · {t.rank} 01
            </span>
            <h2>{playerName(leader.player)}</h2>
            <Link href={`/equipes/${leader.team.id}`}>
              <Crest team={leader.team} size={24} />
              {leader.team.name}
            </Link>
          </div>
          <div className="leader-goals">
            <strong>{leader.goals.toString().padStart(2, '0')}</strong>
            <span>{t.goals}</span>
          </div>
        </div>
      )}
      <div className="panel">
        <ScorerTable />
      </div>
      <Notice>{t.scorersNote}</Notice>
    </div>
  );
}

function Awards() {
  const { cup, lang, t } = useCup();
  const winning = cup.teams.find(x => x.id === champion(cup));
  const customScorer = cup.awards.bestScorer ? findPlayer(cup, cup.awards.bestScorer) : undefined;
  const customScorerTeam = customScorer
    ? cup.teams.find(tm => tm.players.some(p => p.id === customScorer.id))
    : undefined;
  const autoTop = scorers(cup)[0];
  const topPlayer = customScorer ?? autoTop?.player;
  const topTeam = customScorerTeam ?? autoTop?.team;
  const topGoals = topPlayer ? playerStats(cup, topPlayer.id).goals : 0;

  const categories = [
    { key: 'goalkeeper', title: t.bestGoalkeeper, icon: Shield },
    { key: 'team', title: t.bestTeam, icon: Trophy },
    { key: 'mvp', title: t.mvp, icon: Star },
  ] as const;

  return (
    <div className="container page-content">
      <Demo />
      <div className="award-page-heading">
        <span className="eyebrow">
          RAMADAN CUP · <bdi dir="ltr">{cup.settings.edition}</bdi>
        </span>
        <h2>{t.awardsIntro}</h2>
        <p>{t.awardsNote}</p>
      </div>
      {winning ? (
        <div className="winner-banner">
          <span className="winner-laurel">
            <Trophy size={55} strokeWidth={1} />
          </span>
          <div>
            <span className="eyebrow">{t.champion}</span>
            <h2>{winning.name}</h2>
            <p>{designText[lang].teamChampion}</p>
          </div>
          <Crest team={winning} size={74} />
        </div>
      ) : (
        <div className="winner-banner pending">
          <span className="winner-laurel">
            <Trophy size={48} strokeWidth={1} />
          </span>
          <div>
            <span className="eyebrow">{t.champion}</span>
            <h2>{t.toAnnounce}</h2>
            <p>{t.awardsNote}</p>
          </div>
        </div>
      )}

      <div className="awards-grid">
        {categories.map(({ key, title, icon: Icon }) => {
          const player = findPlayer(cup, cup.awards[key]);
          const team =
            key === 'team'
              ? cup.teams.find(x => x.id === cup.awards.team)
              : cup.teams.find(x => x.players.some(p => p.id === cup.awards[key]));
          return (
            <div className={`award-card ${key}`} key={key}>
              <span className="award-small-star">✦</span>
              <span className="eyebrow">{title}</span>
              <div className="award-symbol">
                <Icon size={key === 'team' ? 88 : 68} strokeWidth={1} />
              </div>
              <h3>{key === 'team' ? (team?.name ?? t.toAnnounce) : player ? playerName(player) : t.toAnnounce}</h3>
              {team && (
                <span className="table-team">
                  <Crest team={team} size={26} />
                  {team.name}
                </span>
              )}
              <div className="award-line" />
              <span className="award-edition">
                <bdi dir="ltr">{cup.settings.edition}</bdi>
              </span>
            </div>
          );
        })}

        <div className="award-card goleador">
          <span className="award-small-star">✦</span>
          <span className="eyebrow">{t.bestScorer}</span>
          <div className="award-symbol">
            <Goal size={68} strokeWidth={1} />
          </div>
          <h3>{topPlayer ? playerName(topPlayer) : t.toAnnounce}</h3>
          {topPlayer && topTeam && (
            <span className="table-team">
              <Crest team={topTeam} size={26} />
              {topTeam.name}
              {topGoals > 0 ? ` · ${topGoals} ${t.goals.toLowerCase()}` : ''}
            </span>
          )}
          <div className="award-line" />
          <span className="award-edition">
            <bdi dir="ltr">{cup.settings.edition}</bdi>
          </span>
        </div>
      </div>
    </div>
  );
}

function Contact() {
  const { cup, lang, t, ready } = useCup();
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      const r = await apiFetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: f.get('name'),
          email: f.get('email'),
          message: f.get('message'),
          website: f.get('website') || '',
        }),
      });
      const d = (await r.json()) as { error?: string };
      if (!r.ok) throw Error(d.error);
      setSuccess(true);
    } catch (e) {
      setError(errorLabel(e instanceof Error ? e.message : '', lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container page-content">
      <p className="page-intro">{t.contactIntro}</p>
      <div className="contact-layout">
        <div className="contact-card">
          <span className="eyebrow">INSTITUT CIEL</span>
          <h2>{t.contactDetails}</h2>
          <div className="contact-item">
            <MapPin size={22} />
            <div>
              <span>{t.address}</span>
              <strong>{cup.settings.address[lang]}</strong>
            </div>
          </div>
          {cup.settings.email && (
            <a className="contact-item" href={`mailto:${cup.settings.email}`}>
              <Mail size={22} />
              <div>
                <span>{t.email}</span>
                <strong>{cup.settings.email}</strong>
              </div>
            </a>
          )}
          {cup.settings.phone && (
            <a className="contact-item" href={`tel:${cup.settings.phone}`}>
              <Phone size={22} />
              <div>
                <span>{t.phone}</span>
                <strong>{cup.settings.phone}</strong>
              </div>
            </a>
          )}
          {!cup.settings.email && !cup.settings.phone && <p className="muted-text">{t.contactMissing}</p>}
          <Moon className="contact-moon" size={115} strokeWidth={0.5} />
        </div>

        {success ? (
          <div className="success-panel panel">
            <CheckCircle2 size={52} />
            <h2>{t.contactSuccess}</h2>
          </div>
        ) : (
          <form method="post" className="panel contact-form" onSubmit={submit}>
            <div className="hp-field" aria-hidden="true">
              <label>
                Website
                <input name="website" tabIndex={-1} autoComplete="off" />
              </label>
            </div>
            <label className="field">
              <span>{t.name} *</span>
              <input name="name" required minLength={2} maxLength={100} autoComplete="name" />
            </label>
            <label className="field">
              <span>{t.email} *</span>
              <input name="email" required type="email" maxLength={180} autoComplete="email" />
            </label>
            <label className="field">
              <span>{t.message} *</span>
              <textarea name="message" required minLength={10} maxLength={4000} rows={6} />
            </label>
            {error && <Notice tone="error">{error}</Notice>}
            <button className="btn btn-red" disabled={busy || !ready}>
              {busy ? t.sending : t.send}
              <ArrowUpRight size={16} />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

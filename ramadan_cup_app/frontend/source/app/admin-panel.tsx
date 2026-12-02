'use client';
import { useEffect, useState } from 'react';
import Link from '@/components/site-link';
import { useSearchParams } from '../navigation';
import AdminNotifications from './admin-notifications';
import AdminHistory from './admin-history';
import MatchEditor from './match-editor';
import {
  AdminAudit,
  AdminCards,
  AdminEditions,
  AdminLiveConsole,
  AdminPlayers,
  AdminRules,
  AdminSchedule,
  AdminScorers,
  AdminTournaments,
  AdminUsers,
} from './admin-modules';
import { apiFetch } from '@/api';
import { siteUrl } from '@/urls';
import { pushText } from '@/lib/push-text';
import { adminPath, adminSections } from '@/lib/navigation';
import {
  Archive,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
  Eye,
  Flag,
  GitBranch,
  Goal,
  History,
  Inbox,
  LayoutDashboard,
  Loader2,
  LockKeyhole,
  LogOut,
  Mail,
  Plus,
  Radio,
  RefreshCw,
  Save,
  ScrollText,
  Settings,
  Shield,
  ShieldAlert,
  Trash2,
  Trophy,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useCup, Crest, Empty, Modal, Notice, Tag } from '@/components/cup-ui';
import type { AdminData, Lang, Match, Player, Settings as CupSettings, Team, Text3 } from '@/lib/types';
import { dateLabel, timeLabel, errorLabel } from '@/lib/i18n';
import { expectedWinner, playerName } from '@/lib/tournament';
import { isLiveScore } from '@/lib/events';

type AdminPayload = Record<string, unknown>;

export default function AdminPanel() {
  const { cup, lang, t, update, notify } = useCup();
  const [admin, setAdmin] = useState<(AdminData & { isAdmin: boolean; displayName?: string }) | null>(null);
  const query = useSearchParams();
  const selectedSection = query.get('section') ?? 'dashboard';
  const tab = adminSections.includes(selectedSection as typeof adminSections[number]) ? selectedSection : 'dashboard';
  const setTab = (section: string) => window.location.assign(siteUrl(adminPath(section)));

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [bulkTeamsOpen, setBulkTeamsOpen] = useState(false);
  const [bulkTeamsText, setBulkTeamsText] = useState('');
  const [editingMatch, setEditingMatch] = useState<Match | null>(null);
  const [winnerMatch, setWinnerMatch] = useState<Match | null>(null);
  const [confirmDeleteTeam, setConfirmDeleteTeam] = useState<Team | null>(null);
  const [confirmDeleteMsg, setConfirmDeleteMsg] = useState<string | null>(null);

  async function reload() {
    setError('');
    try {
      const r = await apiFetch('/api/admin', { cache: 'no-store' });
      const d = (await r.json()) as any;
      if (!r.ok) throw Error(d.error);
      setAdmin(d);
      if (d.cup) update(d.cup);
    } catch (e) {
      setError(errorLabel(e instanceof Error ? e.message : '', lang));
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  async function mutate(payload: AdminPayload) {
    if (busy) return false;
    setBusy(true);
    setError('');
    try {
      const r = await apiFetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, revision: cup.revision }),
      });
      const d = (await r.json()) as any;
      if (!r.ok) throw Error(d.error);
      update(d.cup);
      notify(d.pushWarning ? pushText[lang].queueWarning : t.saved);
      await reload();
      return true;
    } catch (e) {
      setError(errorLabel(e instanceof Error ? e.message : '', lang));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function newTeam() {
    setEditingTeam({
      id: crypto.randomUUID(),
      name: '',
      short: '',
      color: '#35449b',
      players: Array.from({ length: 6 }, (_, i) => ({
        id: crypto.randomUUID(),
        firstName: '',
        lastName: '',
        nickname: '',
        number: i + 1,
        role: i === 0 ? 'goalkeeper' : 'player',
      })),
    });
  }

  const availableSlot = cup.rounds
    .flatMap((_, round) =>
      Array.from({ length: 2 ** (cup.rounds.length - round - 1) }, (_, position) => ({ round, position }))
    )
    .find(slot => !cup.matches.some(m => m.round === slot.round && m.position === slot.position));

  function newMatch() {
    if (!availableSlot) {
      setError(t.bracketFull);
      return;
    }
    const { round, position } = availableSlot;
    setEditingMatch({
      id: crypto.randomUUID(),
      round,
      position,
      home: null,
      away: null,
      sourceHome: null,
      sourceAway: null,
      date: new Date(Date.now() + 86400000).toISOString(),
      venue: 'Terrain CIEL',
      status: 'scheduled',
      phase: '',
      liveMinute: null,
      bye: false,
      homeScore: null,
      awayScore: null,
      homePenalties: null,
      awayPenalties: null,
      validated: false,
      winnerId: null,
      events: [],
    });
  }

  if (!admin) {
    return (
      <div className="container page-content">
        <div className="auth-card panel">
          <Loader2 className="spin" size={32} />
          {error && <Notice tone="error">{error}</Notice>}
          <button className="btn btn-ghost" onClick={reload}>
            {t.refresh}
          </button>
        </div>
      </div>
    );
  }

  if (!admin.isAdmin) {
    return (
      <div className="container page-content">
        <div className="auth-card panel">
          <div className="auth-lock">
            <LockKeyhole size={32} strokeWidth={1.5} />
          </div>
          <Tag>{t.secure}</Tag>
          <h2>{t.admin}</h2>
          <p>{t.adminIntro}</p>
          <p className="muted-text">{t.accessOwner}</p>
          <Link className="btn btn-navy" href="/admin/connexion" target="_top">
            {t.signIn}
            <ArrowRight size={17} />
          </Link>
        </div>
      </div>
    );
  }

  const totalPlayers = cup.teams.reduce((sum, tm) => sum + tm.players.length, 0);
  const upcomingCount = cup.matches.filter(m => m.status === 'scheduled' && !m.validated).length;
  const liveCount = cup.matches.filter(isLiveScore).length;
  const completedCount = cup.matches.filter(m => m.validated && !m.bye).length;
  const validatedEvents = cup.matches.filter(m => m.validated).flatMap(m => m.events);
  const yellowCount = validatedEvents.filter(e => e.type === 'yellow').length;
  const redCount = validatedEvents.filter(e => e.type === 'red').length;
  const unreadCount = admin.messages.filter(m => !m.read).length;

  const tabs = [
    ['dashboard', t.dashboard, LayoutDashboard],
    ['editions', t.editionsNav, Archive],
    ['tournaments', t.tournamentsNav, GitBranch],
    ['teams', t.manageTeams, Users],
    ['players', t.playersNav, UserCheck],
    ['schedule', t.scheduleNav, CalendarDays],
    ['matches', t.manageMatches, Flag],
    ['live', t.liveNav, Radio],
    ['results', t.resultsNav, CheckCircle2],
    ['cards', t.cardsNav, ShieldAlert],
    ['scorers', t.scorers, Goal],
    ['awards', t.awards, Trophy],
    ['rules', t.rulesNav, ScrollText],
    ['history', t.manageHistory, BookOpen],
    ['messages', t.inbox, Inbox],
    ['notifications', t.notifications, Bell],
    ['admins', t.adminsNav, Shield],
    ['settings', t.settings, Settings],
    ['audit', t.auditNav, History],
  ] as const;

  return (
    <div className="container page-content">
      <div className="admin-welcome">
        <div>
          <span className="eyebrow">
            {t.secure} · {admin.displayName}
          </span>
          <h2>{t.adminWelcome}</h2>
          <p>{t.adminWelcomeText}</p>
        </div>
        <div className="admin-welcome-actions">
          <Link className="btn btn-navy" href="/">
            {t.publicView}
            <ArrowUpRight size={14} />
          </Link>
          <button className="btn btn-ghost" disabled={busy} onClick={reload}>
            <RefreshCw size={15} />
            {t.refresh}
          </button>
        </div>
      </div>

      <div className="admin-layout">
        <aside className="admin-nav">
          <span>RAMADAN CUP</span>
          {tabs.map(([key, label, Icon]) => (
            <Link
              key={key}
              className={tab === key ? 'active' : ''}
              href={adminPath(key)}
              aria-current={tab === key ? 'page' : undefined}
              onClick={() => setError('')}
              scroll={false}
            >
              <Icon size={16} />
              <span>{label}</span>
              {key === 'messages' && unreadCount > 0 && <b>{unreadCount}</b>}
              {key === 'live' && liveCount > 0 && <b className="live-badge">{liveCount}</b>}
            </Link>
          ))}
          <Link className="admin-signout" href="/deconnexion" target="_top">
            <LogOut size={15} /> {t.signOut}
          </Link>
        </aside>

        <div className="admin-main">
          {error && <Notice tone="error">{error}</Notice>}
          {!cup.bracketPublished && (
            <Notice tone="warning">
              <p>{t.reviewAdmin}</p>
              <button className="btn btn-navy" disabled={busy} onClick={() => mutate({ action: 'publishBracket' })}>
                {t.republish}
              </button>
            </Notice>
          )}

          {tab === 'dashboard' && (
            <>
              <h2 className="admin-section-title">{t.today}</h2>
              <div className="admin-stats admin-stats-extended">
                {[
                  [cup.teams.length, t.teams, Users, 'teams'],
                  [totalPlayers, t.players, UserCheck, 'players'],
                  [upcomingCount, t.scheduled, CalendarDays, 'schedule'],
                  [liveCount, t.liveScores, Radio, 'live'],
                  [completedCount, t.finished, CheckCircle2, 'results'],
                  [yellowCount, t.yellow, ShieldAlert, 'cards'],
                  [redCount, t.red, ShieldAlert, 'cards'],
                  [unreadCount, t.inbox, Mail, 'messages'],
                ].map(([value, label, Icon, dest]) => {
                  const I = Icon as typeof Users;
                  return (
                    <Link className="panel admin-stat-link" href={adminPath(String(dest))} key={String(label)}>
                      <I size={19} />
                      <strong>{String(value).padStart(2, '0')}</strong>
                      <span>
                        {String(label)}
                        <ArrowUpRight size={12} />
                      </span>
                    </Link>
                  );
                })}
              </div>

              <div className="admin-dashboard-links">
                <Link href={adminPath('tournaments')}>
                  <GitBranch size={20} />
                  <span>
                    <strong>{t.tournamentsNav}</strong>
                    <small>{t.bracket}</small>
                  </span>
                  <ArrowRight size={15} />
                </Link>
                <Link href={adminPath('live')}>
                  <Radio size={20} />
                  <span>
                    <strong>{t.liveNav}</strong>
                    <small>{t.liveHelp}</small>
                  </span>
                  <ArrowRight size={15} />
                </Link>
                <Link href={adminPath('rules')}>
                  <ScrollText size={20} />
                  <span>
                    <strong>{t.rulesNav}</strong>
                    <small>
                      {t.rulesVersion} {cup.settings.rules?.version ?? 1}
                    </small>
                  </span>
                  <ArrowRight size={15} />
                </Link>
                <Link href={adminPath('history')}>
                  <BookOpen size={20} />
                  <span>
                    <strong>{t.manageHistory}</strong>
                    <small>{t.history}</small>
                  </span>
                  <ArrowRight size={15} />
                </Link>
              </div>

              <div className="panel admin-guide">
                <Shield size={29} />
                <h3>{t.winnerWarning}</h3>
                <p>{t.confirmScore}</p>
                <button className="btn btn-navy" onClick={() => setTab('matches')}>
                  {t.manageMatches}
                  <ArrowRight size={15} />
                </button>
              </div>

              <div className="panel admin-pending-matches">
                <div className="panel-heading">
                  <h3>{t.pendingWinner}</h3>
                </div>
                {cup.matches.filter(m => m.validated && !m.winnerId && !m.bye).length === 0 ? (
                  <p className="form-help" style={{ padding: '18px' }}>
                    {t.noPendingWinners}
                  </p>
                ) : (
                  cup.matches
                    .filter(m => m.validated && !m.winnerId && !m.bye)
                    .map(m => (
                      <div className="admin-list-row" key={m.id}>
                        <div>
                          <strong>
                            {cup.teams.find(tm => tm.id === m.home)?.name} {m.homeScore} – {m.awayScore}{' '}
                            {cup.teams.find(tm => tm.id === m.away)?.name}
                          </strong>
                        </div>
                        <button className="btn btn-ghost" onClick={() => setWinnerMatch(m)}>
                          {t.confirmWinner}
                        </button>
                      </div>
                    ))
                )}
              </div>
            </>
          )}

          {tab === 'editions' && <AdminEditions busy={busy} mutate={mutate} />}
          {tab === 'tournaments' && <AdminTournaments busy={busy} mutate={mutate} />}

          {tab === 'teams' && (
            <>
              <div className="admin-section-head">
                <h2>
                  {t.manageTeams} ({cup.teams.length})
                </h2>
                <div className="review-actions">
                  <button className="btn btn-ghost" onClick={() => setBulkTeamsOpen(true)}>
                    <Upload size={15} /> {t.bulkImportTeams}
                  </button>
                  <button className="btn btn-navy" onClick={newTeam}>
                    <Plus size={16} />
                    {t.newTeam}
                  </button>
                </div>
              </div>
              <div className="panel">
                {cup.teams.length === 0 ? (
                  <Empty>{t.noTeams}</Empty>
                ) : (
                  cup.teams.map(team => (
                    <div className="admin-list-row" key={team.id}>
                      <Crest team={team} size={32} />
                      <div>
                        <strong>{team.name}</strong>
                        <small>
                          {team.short} · {team.players.length} {t.players.toLowerCase()}
                        </small>
                      </div>
                      <button className="btn btn-ghost" onClick={() => setEditingTeam(structuredClone(team))}>
                        {t.edit}
                      </button>
                      <button
                        className="icon-btn red-text"
                        aria-label={`${t.delete} ${team.name}`}
                        disabled={busy || cup.matches.some(m => m.home === team.id || m.away === team.id)}
                        onClick={() => setConfirmDeleteTeam(team)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {tab === 'players' && <AdminPlayers busy={busy} mutate={mutate} />}
          {tab === 'schedule' && <AdminSchedule busy={busy} mutate={mutate} />}

          {(tab === 'matches' || tab === 'results') && (
            <>
              <div className="admin-section-head">
                <h2>{tab === 'results' ? t.resultsNav : t.manageMatches}</h2>
                {tab === 'matches' && (
                  <button
                    className="btn btn-navy"
                    disabled={!availableSlot}
                    title={!availableSlot ? t.bracketFull : undefined}
                    onClick={newMatch}
                  >
                    <Plus size={16} />
                    {t.newMatch}
                  </button>
                )}
              </div>
              <Notice>{t.winnerWarning}</Notice>
              <div className="admin-match-list">
                {[...cup.matches]
                  .filter(m => (tab === 'results' ? m.validated || m.status === 'finished' : true))
                  .sort((a, b) => a.round - b.round || a.position - b.position)
                  .map(m => (
                    <div className="panel admin-match-row" key={m.id}>
                      <div className="admin-match-top">
                        <span>
                          {cup.rounds[m.round]?.[lang]} · {m.id.slice(0, 8).toUpperCase()}
                        </span>
                        <Tag tone={m.validated ? 'green' : m.livePublished ? 'red' : ''}>
                          {m.validated ? t.published : m.livePublished ? t.liveScores : t.draft}
                        </Tag>
                      </div>
                      <div className="admin-match-teams">
                        <strong>{cup.teams.find(x => x.id === m.home)?.name ?? t.toDetermine}</strong>
                        <b>
                          {m.homeScore ?? '–'} : {m.awayScore ?? '–'}
                        </b>
                        <strong>{cup.teams.find(x => x.id === m.away)?.name ?? t.toDetermine}</strong>
                      </div>
                      <small>
                        {dateLabel(m.date, lang, true, cup.presentation)} ·{' '}
                        {timeLabel(m.date, lang, cup.presentation)} · {m.venue}
                      </small>
                      <div className="admin-match-actions">
                        {m.home && m.away && !m.validated && (
                          <button
                            className="btn btn-ghost"
                            onClick={() =>
                              setEditingMatch({
                                ...structuredClone(m),
                                status: 'live',
                                validated: false,
                                homeScore: m.homeScore ?? 0,
                                awayScore: m.awayScore ?? 0,
                              })
                            }
                          >
                            <Radio size={14} />
                            {m.livePublished ? t.liveUpdate : t.liveStart}
                          </button>
                        )}
                        {m.livePublished && (
                          <button
                            className="btn btn-ghost red-text"
                            disabled={busy}
                            onClick={() => mutate({ action: 'match', match: { ...m, livePublished: false } })}
                          >
                            {t.liveStop}
                          </button>
                        )}
                        <button className="btn btn-ghost" onClick={() => setEditingMatch(structuredClone(m))}>
                          {t.edit}
                        </button>
                        <button
                          className="btn btn-navy"
                          disabled={!m.validated}
                          onClick={() => setWinnerMatch(m)}
                        >
                          {m.winnerId ? (
                            <>
                              <Check size={14} />
                              {t.winner} : {cup.teams.find(x => x.id === m.winnerId)?.short}
                            </>
                          ) : (
                            t.confirmWinner
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </>
          )}

          {tab === 'live' && (
            <AdminLiveConsole busy={busy} mutate={mutate} onEditMatch={m => setEditingMatch(m)} />
          )}
          {tab === 'cards' && <AdminCards />}
          {tab === 'scorers' && <AdminScorers />}
          {tab === 'awards' && <AwardsEditor busy={busy} mutate={mutate} />}
          {tab === 'rules' && <AdminRules busy={busy} mutate={mutate} />}
          {tab === 'history' && <AdminHistory busy={busy} mutate={mutate} />}
          {tab === 'notifications' && <AdminNotifications />}
          {tab === 'admins' && (
            <AdminUsers
              admins={admin.admins ?? []}
              currentAdminId={admin.adminId}
              busy={busy}
              mutate={mutate}
            />
          )}
          {tab === 'settings' && (
            <SettingsEditor busy={busy} mutate={mutate} registrations={admin.registrations ?? []} />
          )}
          {tab === 'audit' && <AdminAudit audit={admin.audit ?? []} />}

          {tab === 'messages' && (
            <>
              <h2 className="admin-section-title">{t.inbox}</h2>
              {admin.messages.length === 0 ? (
                <Empty>{t.noMessages}</Empty>
              ) : (
                admin.messages.map(m => (
                  <article className="panel inbox-message" key={m.id}>
                    <div>
                      <h3>{m.name}</h3>
                      {!m.read && <Tag tone="red">{t.unread}</Tag>}
                    </div>
                    <a href={`mailto:${m.email}`}>{m.email}</a>
                    <small>
                      {dateLabel(m.createdAt, lang, true, cup.presentation)} ·{' '}
                      {timeLabel(m.createdAt, lang, cup.presentation)}
                    </small>
                    <p>{m.message}</p>
                    <div className="review-actions">
                      {!m.read && (
                        <button
                          className="btn btn-ghost"
                          disabled={busy}
                          onClick={() => mutate({ action: 'readMessage', id: m.id })}
                        >
                          <Eye size={14} />
                          {t.messageRead}
                        </button>
                      )}
                      <button
                        className="btn btn-ghost red-text"
                        disabled={busy}
                        onClick={() => setConfirmDeleteMsg(m.id)}
                      >
                        <Trash2 size={14} /> {t.delete}
                      </button>
                    </div>
                  </article>
                ))
              )}
            </>
          )}
        </div>
      </div>

      {editingTeam && (
        <TeamEditor
          team={editingTeam}
          busy={busy}
          onClose={() => setEditingTeam(null)}
          onSave={async team => {
            if (await mutate({ action: 'team', team })) setEditingTeam(null);
          }}
          error={error}
        />
      )}

      {bulkTeamsOpen && (
        <Modal title={t.bulkImportTeams} onClose={() => setBulkTeamsOpen(false)}>
          <form
            onSubmit={async e => {
              e.preventDefault();
              const lines = bulkTeamsText
                .split(/\r?\n/)
                .map(l => l.trim())
                .filter(Boolean);
              if (!lines.length) return;
              const teams = lines.map(line => {
                const [name, short] = line.split(';').map(s => s.trim());
                return { name, short: short || undefined };
              });
              if (await mutate({ action: 'bulkImportTeams', teams })) {
                setBulkTeamsText('');
                setBulkTeamsOpen(false);
              }
            }}
          >
            <p className="form-help">
              {lang === 'ar'
                ? 'أدخل اسم فريق واحد في كل سطر (أو الاسم;الاختصار).'
                : lang === 'en'
                ? 'Enter one team name per line (or Name;SHORT).'
                : 'Saisissez un nom d’équipe par ligne (ou Nom ; ABRÉVIATION).'}
            </p>
            <label className="field">
              <span>{t.teams}</span>
              <textarea
                rows={8}
                required
                placeholder={'Atlas FC;ATF\nTingis Lions;TGL\nÉtoile CIEL;ETC'}
                value={bulkTeamsText}
                onChange={e => setBulkTeamsText(e.target.value)}
              />
            </label>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setBulkTeamsOpen(false)}>
                {t.cancel}
              </button>
              <button className="btn btn-red" disabled={busy}>
                <Upload size={15} /> {t.confirm}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {editingMatch && (
        <MatchEditor
          match={editingMatch}
          busy={busy}
          onClose={() => setEditingMatch(null)}
          onSave={async (match, acknowledgeReset, publishLive) => {
            if (await mutate({ action: publishLive ? 'live' : 'match', match, acknowledgeReset })) {
              setEditingMatch(null);
            }
          }}
          error={error}
        />
      )}

      {winnerMatch && (
        <WinnerEditor
          match={cup.matches.find(x => x.id === winnerMatch.id) ?? winnerMatch}
          busy={busy}
          onClose={() => setWinnerMatch(null)}
          onConfirm={async (winnerId, acknowledgeReset) => {
            if (await mutate({ action: 'winner', id: winnerMatch.id, winnerId, acknowledgeReset })) {
              setWinnerMatch(null);
            }
          }}
          error={error}
        />
      )}

      {confirmDeleteTeam && (
        <Modal title={t.delete} onClose={() => setConfirmDeleteTeam(null)}>
          <p className="body-copy">{confirmDeleteTeam.name}</p>
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmDeleteTeam(null)}>
              {t.cancel}
            </button>
            <button
              type="button"
              className="btn btn-red"
              disabled={busy}
              onClick={async () => {
                if (await mutate({ action: 'removeTeam', id: confirmDeleteTeam.id })) setConfirmDeleteTeam(null);
              }}
            >
              <Trash2 size={15} /> {t.confirm}
            </button>
          </div>
        </Modal>
      )}

      {confirmDeleteMsg && (
        <Modal title={t.delete} onClose={() => setConfirmDeleteMsg(null)}>
          <p className="body-copy">{t.inbox}</p>
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmDeleteMsg(null)}>
              {t.cancel}
            </button>
            <button
              type="button"
              className="btn btn-red"
              disabled={busy}
              onClick={async () => {
                if (await mutate({ action: 'deleteMessage', id: confirmDeleteMsg })) setConfirmDeleteMsg(null);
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

function TeamEditor({
  team,
  busy,
  onClose,
  onSave,
  error,
}: {
  team: Team;
  busy: boolean;
  onClose: () => void;
  onSave: (t: Team) => void;
  error: string;
}) {
  const { t } = useCup();
  const [d, setD] = useState(team);

  function player(index: number, key: keyof Player, value: string | number) {
    setD({ ...d, players: d.players.map((p, i) => (i === index ? { ...p, [key]: value } : p)) });
  }

  return (
    <Modal title={team.name || t.newTeam} onClose={onClose} wide>
      <form
        onSubmit={e => {
          e.preventDefault();
          onSave(d);
        }}
      >
        <div className="form-grid">
          <label className="field">
            <span>{t.teamName}</span>
            <input
              required
              minLength={2}
              maxLength={70}
              value={d.name}
              onChange={e => setD({ ...d, name: e.target.value })}
            />
          </label>
          <label className="field">
            <span>{t.short}</span>
            <input
              required
              minLength={2}
              maxLength={5}
              value={d.short}
              onChange={e => setD({ ...d, short: e.target.value.toUpperCase() })}
            />
          </label>
          <label className="field">
            <span>{t.color}</span>
            <input type="color" value={d.color} onChange={e => setD({ ...d, color: e.target.value })} />
          </label>
        </div>

        <h3 className="subheading">{t.roster}</h3>
        <div className="player-rows">
          {d.players.map((p, i) => (
            <div className="player-form-row admin-player-row-nick" key={p.id}>
              <label>
                <span>{t.firstName}</span>
                <input
                  required
                  maxLength={80}
                  value={p.firstName}
                  onChange={e => player(i, 'firstName', e.target.value)}
                />
              </label>
              <label>
                <span>{t.lastName}</span>
                <input
                  required
                  maxLength={80}
                  value={p.lastName}
                  onChange={e => player(i, 'lastName', e.target.value)}
                />
              </label>
              <label>
                <span>{t.nickname}</span>
                <input
                  maxLength={80}
                  value={p.nickname ?? ''}
                  onChange={e => player(i, 'nickname', e.target.value)}
                />
              </label>
              <label className="number-field">
                <span>{t.number}</span>
                <input
                  required
                  type="number"
                  min={1}
                  max={99}
                  value={p.number}
                  onChange={e => player(i, 'number', Number(e.target.value))}
                />
              </label>
              <label className="role-field">
                <span>{t.role}</span>
                <select value={p.role} onChange={e => player(i, 'role', e.target.value)}>
                  <option value="player">{t.fieldPlayer}</option>
                  <option value="goalkeeper">{t.goalkeeper}</option>
                </select>
              </label>
              <button
                className="icon-btn red-text"
                type="button"
                disabled={d.players.length <= 1}
                aria-label={`${t.removePlayer} ${i + 1}`}
                onClick={() => setD({ ...d, players: d.players.filter((_, n) => i !== n) })}
              >
                <X size={15} />
              </button>
            </div>
          ))}
        </div>

        <button
          className="btn btn-ghost"
          type="button"
          disabled={d.players.length >= 40}
          onClick={() =>
            setD({
              ...d,
              players: [
                ...d.players,
                {
                  id: crypto.randomUUID(),
                  firstName: '',
                  lastName: '',
                  nickname: '',
                  number: Math.min(99, Math.max(0, ...d.players.map(p => p.number)) + 1),
                  role: 'player',
                },
              ],
            })
          }
        >
          <Plus size={16} />
          {t.addPlayer}
        </button>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t.cancel}
          </button>
          <button className="btn btn-red" disabled={busy}>
            <Save size={16} />
            {t.save}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function WinnerEditor({
  match,
  busy,
  onClose,
  onConfirm,
  error,
}: {
  match: Match;
  busy: boolean;
  onClose: () => void;
  onConfirm: (w: string, a: boolean) => void;
  error: string;
}) {
  const { cup, t } = useCup();
  const [winner, setWinner] = useState(match.winnerId ?? '');
  const [ack, setAck] = useState(false);

  return (
    <Modal title={t.confirmWinner} onClose={onClose}>
      <Notice>{t.winnerWarning}</Notice>
      <div className="winner-options">
        {[match.home, match.away].map(id => {
          const team = cup.teams.find(x => x.id === id);
          if (!team) return null;
          return (
            <button key={id} className={winner === id ? 'selected' : ''} onClick={() => setWinner(id!)}>
              <Crest team={team} size={57} />
              <strong>{team.name}</strong>
              <span>{id === match.home ? match.homeScore : match.awayScore}</span>
              {winner === id && <CheckCircle2 size={19} />}
            </button>
          );
        })}
      </div>
      {!expectedWinner(match) && <Notice tone="warning">{t.confirmScore}</Notice>}
      {match.winnerId && (
        <>
          <Notice tone="warning">{t.resetWarning}</Notice>
          <label className="checkbox-field">
            <input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} />
            {t.acknowledge}
          </label>
        </>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={onClose}>
          {t.cancel}
        </button>
        <button
          className="btn btn-red"
          disabled={busy || !winner || !expectedWinner(match)}
          onClick={() => onConfirm(winner, ack)}
        >
          <Check size={16} />
          {t.confirmWinner}
        </button>
      </div>
    </Modal>
  );
}

function AwardsEditor({ busy, mutate }: { busy: boolean; mutate: (p: AdminPayload) => Promise<boolean> }) {
  const { cup, t } = useCup();
  const [d, setD] = useState({ bestScorer: '', ...cup.awards });

  return (
    <form
      className="panel admin-form"
      onSubmit={e => {
        e.preventDefault();
        void mutate({ action: 'awards', awards: d });
      }}
    >
      <h2>{t.awardSettings}</h2>
      {(['goalkeeper', 'team', 'mvp', 'bestScorer'] as const).map(key => (
        <label className="field" key={key}>
          <span>
            {key === 'goalkeeper'
              ? t.bestGoalkeeper
              : key === 'team'
              ? t.bestTeam
              : key === 'mvp'
              ? t.mvp
              : t.bestScorer}
          </span>
          <select value={d[key] ?? ''} onChange={e => setD({ ...d, [key]: e.target.value })}>
            <option value="">{t.toAnnounce}</option>
            {key === 'team'
              ? cup.teams.map(team => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))
              : cup.teams.flatMap(team =>
                  team.players
                    .filter(p => key !== 'goalkeeper' || p.role === 'goalkeeper')
                    .map(p => (
                      <option key={p.id} value={p.id}>
                        {playerName(p)} · #{p.number} · {team.name}
                      </option>
                    ))
                )}
          </select>
        </label>
      ))}
      <button className="btn btn-red" disabled={busy}>
        <Save size={16} />
        {t.save}
      </button>
    </form>
  );
}

function Text3Editor({
  label,
  value,
  onChange,
  area = false,
}: {
  label: string;
  value: Text3;
  onChange: (v: Text3) => void;
  area?: boolean;
}) {
  return (
    <div className="text3-editor">
      <h4>{label}</h4>
      {(['fr', 'en', 'ar'] as Lang[]).map(l => (
        <label className="field" key={l}>
          <span>{l.toUpperCase()}</span>
          {area ? (
            <textarea
              rows={3}
              maxLength={6000}
              dir={l === 'ar' ? 'rtl' : 'ltr'}
              value={value[l]}
              onChange={e => onChange({ ...value, [l]: e.target.value })}
            />
          ) : (
            <input
              maxLength={6000}
              dir={l === 'ar' ? 'rtl' : 'ltr'}
              value={value[l]}
              onChange={e => onChange({ ...value, [l]: e.target.value })}
            />
          )}
        </label>
      ))}
    </div>
  );
}

function SettingsEditor({
  busy,
  mutate,
  registrations,
}: {
  busy: boolean;
  mutate: (p: AdminPayload) => Promise<boolean>;
  registrations: AdminData['registrations'];
}) {
  const { cup, lang, t } = useCup();
  const [d, setD] = useState<CupSettings>(structuredClone(cup.settings));
  const [rounds, setRounds] = useState<Text3[]>(structuredClone(cup.rounds));
  const [dirty, setDirty] = useState(false);

  function set<K extends keyof CupSettings>(key: K, v: CupSettings[K]) {
    setD(prev => ({ ...prev, [key]: v }));
    setDirty(true);
  }

  return (
    <div className="settings-editor">
      <form
        className="panel admin-form"
        onSubmit={async e => {
          e.preventDefault();
          if (await mutate({ action: 'settings', settings: { ...d, registrationEnabled: false } })) setDirty(false);
        }}
      >
        <h2>{t.settings}</h2>
        <div className="form-grid">
          <label className="field">
            <span>{t.edition}</span>
            <input required maxLength={40} value={d.edition} onChange={e => set('edition', e.target.value)} />
          </label>
          <label className="field">
            <span>
              {lang === 'ar'
                ? 'عدد اللاعبين الأساسيين على الملعب (لكل فريق)'
                : lang === 'en'
                ? 'Default players on the pitch (per team)'
                : 'Joueurs sur le terrain par défaut (par équipe)'}
            </span>
            <input
              type="number"
              min={1}
              max={15}
              step={1}
              value={d.lineupSize ?? 6}
              onChange={e => {
                const n = Number(e.target.value);
                set('lineupSize', Number.isFinite(n) ? Math.max(1, Math.min(15, Math.trunc(n))) : 6);
              }}
            />
          </label>
        </div>
        <label className="checkbox-field">
          <input type="checkbox" checked={d.demo} onChange={e => set('demo', e.target.checked)} />
          {t.demoMode}
        </label>
        <h3>{t.officialContacts}</h3>
        <div className="form-grid">
          <label className="field">
            <span>{t.email}</span>
            <input type="email" maxLength={180} value={d.email} onChange={e => set('email', e.target.value)} />
          </label>
          <label className="field">
            <span>{t.phone}</span>
            <input maxLength={40} value={d.phone} onChange={e => set('phone', e.target.value)} />
          </label>
        </div>
        <Text3Editor label={t.address} value={d.address} onChange={v => set('address', v)} />
        <div className="form-footer">
          <button className="btn btn-red" disabled={busy}>
            <Save size={16} />
            {t.save}
            {dirty ? ' *' : ''}
          </button>
        </div>
      </form>

      <form
        className="panel admin-form"
        onSubmit={e => {
          e.preventDefault();
          void mutate({ action: 'rounds', rounds });
        }}
      >
        <h2>{t.roundSettings}</h2>
        {rounds.map((r, i) => (
          <div className="round-editor" key={i}>
            <Text3Editor
              label={`${t.round} ${i + 1}`}
              value={r}
              onChange={v => setRounds(rounds.map((x, n) => (n === i ? v : x)))}
            />
          </div>
        ))}
        <div className="review-actions">
          <button
            className="btn btn-ghost"
            type="button"
            disabled={rounds.length >= 8}
            onClick={() =>
              setRounds([
                ...rounds,
                { fr: `Tour ${rounds.length + 1}`, en: `Round ${rounds.length + 1}`, ar: `الدور ${rounds.length + 1}` },
              ])
            }
          >
            <Plus size={15} />
            {t.addRound}
          </button>
          <button className="btn btn-red" disabled={busy}>
            <Save size={15} />
            {t.save}
          </button>
        </div>
      </form>

      {registrations.length > 0 && (
        <section className="panel admin-form">
          <h2>
            <ClipboardList size={20} /> {t.registrations} ({registrations.length})
          </h2>
          <p className="form-help">{t.pendingHelp}</p>
          {registrations.map(reg => (
            <div className="admin-list-row" key={reg.id}>
              <div>
                <strong>{reg.name}</strong>
                <small>
                  {dateLabel(reg.createdAt, lang, true, cup.presentation)} · {reg.players.length}{' '}
                  {t.players.toLowerCase()}
                </small>
              </div>
              <Tag tone={reg.status === 'approved' ? 'green' : reg.status === 'rejected' ? 'red' : ''}>
                {reg.status === 'approved' ? t.approved : reg.status === 'rejected' ? t.rejected : t.waiting}
              </Tag>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

'use client';
import { useEffect, useState, type FormEvent } from 'react';
import Link from '@/components/site-link';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  Clock3,
  Download,
  GitBranch,
  Goal,
  KeyRound,
  Lock,
  Pause,
  Play,
  Plus,
  Radio,
  Save,
  Shield,
  Square,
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
import {
  computeMatchClock,
  normalizeTiming,
  periodStateLabel,
  useServerClock,
  validateMatchDuration,
} from '@/lib/match-clock';
import {
  evenBracketPlan,
  normalize,
  playerName,
  playerStats,
  qualifiedTeamsForRound,
  roundByesMap,
  scorers,
  tournamentHasStarted,
  validateEvenParticipantCount,
} from '@/lib/tournament';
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

/** 2. TOURNAMENTS: EXACT EVEN-N GENERATOR + N NUMBERED DRAW SLOTS + ODD-ROUND BYE CONFIRMATION */
function initialSlotNamesFromCup(cup: ReturnType<typeof useCup>['cup'], size: number): string[] {
  const fromDraw = cup.drawSlots ?? [];
  const teamById = new Map(cup.teams.map(tm => [tm.id, tm.name]));
  return Array.from({ length: size }, (_, i) => {
    const tid = fromDraw[i];
    return tid ? teamById.get(tid) ?? '' : '';
  });
}

export function AdminTournaments({ busy, mutate }: { busy: boolean; mutate: MutateFn }) {
  const { cup, lang, t } = useCup();
  const initialSize =
    cup.tournamentSize && cup.tournamentSize >= 2 && cup.tournamentSize % 2 === 0
      ? cup.tournamentSize
      : Math.max(2, cup.matches.filter(m => m.round === 0).length * 2 || 8);

  const [participantsInput, setParticipantsInput] = useState<string>(String(initialSize));
  const [venue, setVenue] = useState(cup.matches[0]?.venue || 'Terrain CIEL');
  const [startDate, setStartDate] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  const [ackGen, setAckGen] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const [entryMode, setEntryMode] = useState<'slots' | 'text'>('slots');
  const [slotNames, setSlotNames] = useState<string[]>(() => initialSlotNamesFromCup(cup, initialSize));
  const [byeSelections, setByeSelections] = useState<Record<string, string>>({});

  // Sync slots cleanly when cup revision changes from server (e.g. after generateBracket / reload)
  useEffect(() => {
    const serverSize =
      cup.tournamentSize && cup.tournamentSize >= 2 && cup.tournamentSize % 2 === 0
        ? cup.tournamentSize
        : cup.matches.filter(m => m.round === 0).length * 2;
    if (serverSize >= 2) {
      setParticipantsInput(String(serverSize));
      setSlotNames(initialSlotNamesFromCup(cup, serverSize));
    }
  }, [cup.revision]);

  const locked = tournamentHasStarted(cup);
  const validation = validateEvenParticipantCount(participantsInput, lang);
  const activeCount = validation.valid ? validation.value : slotNames.length;
  const plan = validation.valid ? evenBracketPlan(validation.value) : null;
  const byesMap = roundByesMap(cup);

  // Resize slot array dynamically when a valid even N is typed (preserving entered names, never creating fake teams!)
  function onParticipantsChange(rawVal: string) {
    setParticipantsInput(rawVal);
    const check = validateEvenParticipantCount(rawVal, lang);
    if (check.valid) {
      const nextN = check.value;
      setSlotNames(prev => {
        if (prev.length === nextN) return prev;
        if (prev.length < nextN) return [...prev, ...Array.from({ length: nextN - prev.length }, () => '')];
        return prev.slice(0, nextN);
      });
    }
  }

  // Real-time duplicate detection across the N slots
  const nameCounts = new Map<string, number>();
  for (const raw of slotNames) {
    const key = normalize(raw);
    if (key) nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }
  const duplicateKeys = new Set(
    Array.from(nameCounts.entries())
      .filter(([, count]) => count > 1)
      .map(([k]) => k)
  );
  const hasDuplicates = duplicateKeys.size > 0;
  const filledCount = slotNames.filter(s => s.trim().length > 0).length;
  const drawText = slotNames.join('\n');

  function setDrawFromText(rawText: string) {
    const lines = rawText.split(/\r?\n/);
    setSlotNames(Array.from({ length: activeCount }, (_, i) => lines[i] ?? ''));
  }

  function assignExistingTeams() {
    if (locked) return;
    const used = new Set(slotNames.map(s => normalize(s)).filter(Boolean));
    const available = cup.teams.map(tm => tm.name).filter(name => !used.has(normalize(name)));
    let cursor = 0;
    setSlotNames(prev =>
      Array.from({ length: activeCount }, (_, i) => {
        if ((prev[i] ?? '').trim()) return prev[i];
        return cursor < available.length ? available[cursor++] : '';
      })
    );
  }

  function moveSlot(index: number, delta: -1 | 1) {
    if (locked) return;
    const target = index + delta;
    if (target < 0 || target >= slotNames.length) return;
    setSlotNames(prev => {
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  }

  function clearSlots() {
    if (locked) return;
    setSlotNames(Array.from({ length: activeCount }, () => ''));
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

  async function generateBracket(e: FormEvent) {
    e.preventDefault();
    setSubmitAttempted(true);
    if (locked || !validation.valid) return;
    const ok = await mutate({
      action: 'generateBracket',
      participants: validation.value,
      venue,
      startDate: new Date(startDate + 'Z').toISOString(),
      orderedTeamIds: [],
      acknowledgeReset: cup.matches.length === 0 ? true : ackGen,
    });
    if (ok) {
      setAckGen(false);
      setSubmitAttempted(false);
    }
  }

  async function saveDrawSlots(e: FormEvent) {
    e.preventDefault();
    setSubmitAttempted(true);
    if (locked || !validation.valid || hasDuplicates) return;
    const entries = Array.from({ length: validation.value }, (_, i) => ({
      teamName: (slotNames[i] ?? '').trim(),
    }));
    const needsResetAck =
      cup.matches.length > 0 &&
      (cup.tournamentSize ?? 0) !== validation.value;
    if (needsResetAck && !ackGen) return;
    const ok = await mutate({
      action: 'assignBracketTeams',
      participants: validation.value,
      entries,
      acknowledgeReset: needsResetAck ? ackGen : true,
    });
    if (ok) {
      setAckGen(false);
      setSubmitAttempted(false);
    }
  }

  const oddRoundEntries = Object.keys(byesMap)
    .map(k => Number(k))
    .filter(r => Number.isInteger(r) && r >= 1 && r < cup.rounds.length)
    .sort((a, b) => a - b);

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

        {locked && (
          <Notice tone="warning">
            <Lock size={15} />{' '}
            {lang === 'ar'
              ? 'لقد انطلقت البطولة: تم قفل تعديل عدد الفرق وإعادة إنشاء الجدول لحماية النتائج الحالية.'
              : lang === 'en'
              ? 'Tournament already started: modifying the participant count or regenerating the bracket is locked.'
              : 'Le tournoi a commencé : la modification du nombre d’équipes et la régénération du tableau sont verrouillées.'}
          </Notice>
        )}

        <form onSubmit={generateBracket} noValidate>
          <h3>
            {lang === 'ar'
              ? 'إعداد جدول الفرق (أي عدد زوجي ≥ 2، بدون حد عند 32)'
              : lang === 'en'
              ? 'Configure exact team bracket (any even integer ≥ 2, no cap at 32)'
              : 'Générer le tableau des équipes (nombre pair libre ≥ 2, sans limite à 32)'}
          </h3>

          <div className="form-grid">
            <label className="field">
              <span>
                {lang === 'ar'
                  ? 'عدد الفرق (عدد صحيح زوجي ≥ 2، مثلاً 6، 10، 38، 52، 100)'
                  : lang === 'en'
                  ? 'Number of teams (even integer ≥ 2, e.g. 6, 10, 38, 52, 100)'
                  : 'Nombre d’équipes (entier pair ≥ 2, ex. 6, 10, 38, 52, 100)'}
              </span>
              <input
                type="text"
                inputMode="numeric"
                aria-invalid={!validation.valid}
                aria-describedby="participants-validation-msg"
                disabled={locked}
                value={participantsInput}
                onChange={e => onParticipantsChange(e.target.value)}
                placeholder="38"
              />
              {!validation.valid && (
                <small id="participants-validation-msg" className="field-error-msg" role="alert">
                  {validation.error}
                </small>
              )}
            </label>
            <label className="field">
              <span>{t.dateTime} (UTC)</span>
              <input
                type="datetime-local"
                required
                disabled={locked}
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
              />
            </label>
            <label className="field">
              <span>{t.venue}</span>
              <input required maxLength={100} disabled={locked} value={venue} onChange={e => setVenue(e.target.value)} />
            </label>
          </div>

          {plan && (
            <div className="bracket-preview-box" role="status" aria-live="polite">
              <div className="bracket-preview-grid">
                <div>
                  <strong>{plan.participants}</strong>
                  <span>
                    {lang === 'ar' ? 'عدد المشاركين' : lang === 'en' ? 'Participants' : 'Participants'}
                  </span>
                </div>
                <div>
                  <strong>
                    {filledCount} / {plan.participants}
                  </strong>
                  <span>
                    {lang === 'ar' ? 'الأماكن المعبأة' : lang === 'en' ? 'Slots filled' : 'Places renseignées'}
                  </span>
                </div>
                <div>
                  <strong>{plan.firstRoundMatches}</strong>
                  <span>
                    {lang === 'ar' ? 'مباريات الدور الأول' : lang === 'en' ? 'First-round matches' : 'Matchs au 1er tour'}
                  </span>
                </div>
                <div>
                  <strong>{plan.totalMatches}</strong>
                  <span>
                    {lang === 'ar' ? 'مجموع المباريات المطلوبة' : lang === 'en' ? 'Total matches needed' : 'Total matchs nécessaires'}
                  </span>
                </div>
              </div>
              <p className="bracket-preview-note">
                {lang === 'ar'
                  ? `الدور الأول: ${plan.participants} فريقاً → ${plan.firstRoundMatches} مباراة (لا توجد فرق وهمية ولا إعفاءات في الدور الأول).`
                  : lang === 'en'
                  ? `First round: ${plan.participants} teams → ${plan.firstRoundMatches} matches (exact slots, no padding to 32/64 and no fake teams).`
                  : `Premier tour : ${plan.participants} équipes → ${plan.firstRoundMatches} rencontres exactes (aucun arrondi à 32 ou 64, aucune fausse équipe créée).`}
                {plan.oddRounds.length > 0 && (
                  <>
                    {' '}
                    {lang === 'ar'
                      ? `الأدوار اللاحقة ذات العدد الفردي (${plan.oddRounds.map(r => `الدور ${r.round + 1}: ${r.teams} فرق`).join('، ')}) ستتيح اختيار الفريق المعفى قبل انطلاق الدور.`
                      : lang === 'en'
                      ? `Subsequent odd rounds (${plan.oddRounds.map(r => `Round ${r.round + 1}: ${r.teams} teams`).join(', ')}) allow the admin to choose & confirm 1 exempted team before starting the round.`
                      : `Les tours suivants à effectif impair (${plan.oddRounds.map(r => `Tour ${r.round + 1} : ${r.teams} éq.`).join(', ')}) permettront de choisir et confirmer l’équipe exemptée avant le début du tour.`}
                  </>
                )}
              </p>
            </div>
          )}

          {cup.matches.length > 0 && !locked && (
            <label className="checkbox-field">
              <input type="checkbox" checked={ackGen} onChange={e => setAckGen(e.target.checked)} />
              <span>
                {lang === 'ar'
                  ? 'أؤكد استبدال الجدول الحالي بجدول جديد (لا يمكن استبدال جدول موجود دون تأكيد)'
                  : lang === 'en'
                  ? 'I confirm replacing the existing unstarted bracket with the new structure'
                  : 'Je confirme le remplacement du tableau existant (non commencé) par le nouveau tableau'}
              </span>
            </label>
          )}
          <button
            className="btn btn-navy"
            disabled={busy || locked || !validation.valid || (cup.matches.length > 0 && !ackGen)}
          >
            <GitBranch size={15} />{' '}
            {validation.valid
              ? lang === 'ar'
                ? `إنشاء ${validation.value} مكاناً (${validation.value / 2} مباراة في الدور الأول)`
                : lang === 'en'
                ? `Generate ${validation.value} slots (${validation.value / 2} Round 1 matches)`
                : `Générer ${validation.value} emplacements (${validation.value / 2} matchs au 1er tour)`
              : lang === 'ar'
              ? 'إنشاء جدول الفرق'
              : lang === 'en'
              ? 'Generate team bracket'
              : 'Générer le tableau'}
          </button>
          {submitAttempted && !validation.valid && (
            <p className="field-error-msg" role="alert">
              {validation.error}
            </p>
          )}
        </form>
      </section>

      <section className="panel admin-form">
        <form onSubmit={saveDrawSlots}>
          <div className="admin-section-head">
            <div>
              <h2>
                {lang === 'ar'
                  ? `الفرق المدخلة: ${filledCount} / ${activeCount}`
                  : lang === 'en'
                  ? `Teams entered: ${filledCount} / ${activeCount}`
                  : `Équipes renseignées : ${filledCount} / ${activeCount}`}
              </h2>
            </div>
            <div className="review-actions">
              <button
                type="button"
                className={`btn btn-ghost chip-btn ${entryMode === 'slots' ? 'active' : ''}`}
                onClick={() => setEntryMode('slots')}
              >
                {lang === 'ar' ? `أسطر مرقمة (${activeCount})` : lang === 'en' ? `Numbered rows (${activeCount})` : `Lignes numérotées (${activeCount})`}
              </button>
              <button
                type="button"
                className={`btn btn-ghost chip-btn ${entryMode === 'text' ? 'active' : ''}`}
                onClick={() => setEntryMode('text')}
              >
                {lang === 'ar' ? 'إدخال جماعي (لصق)' : lang === 'en' ? 'Bulk paste' : 'Saisie en lot'}
              </button>
            </div>
          </div>

          <div className="draw-helper-bar">
            <button type="button" className="btn btn-ghost" disabled={locked} onClick={assignExistingTeams}>
              <Users size={15} />{' '}
              {lang === 'ar'
                ? 'تعيين الفرق الموجودة دون تكرار'
                : lang === 'en'
                ? 'Assign existing teams (no duplicates)'
                : 'Affecter les équipes existantes'}
            </button>
            <button type="button" className="btn btn-ghost" disabled={locked || filledCount === 0} onClick={clearSlots}>
              <X size={14} /> {lang === 'ar' ? 'تفريغ الأماكن' : lang === 'en' ? 'Clear slots' : 'Vider les places'}
            </button>
          </div>

          <p className="form-help">
            {lang === 'ar'
              ? 'أدخل الفرق حسب ترتيب القرعة (المكان 1 ضد 2 = المباراة 1، المكان 3 ضد 4 = المباراة 2…). يمكن ترك بعض الأماكن فارغة حالياً (مكان شاغر وليس إعفاءً).'
              : lang === 'en'
              ? 'Enter teams in exact offline draw order (Slot #1 vs #2 = Match 1, Slot #3 vs #4 = Match 2…). Empty slots stay clearly marked as unfilled places (not BYEs).'
              : 'Renseignez les équipes dans l’ordre du tirage au sort (Place #1 vs #2 = Match 1, Place #3 vs #4 = Match 2…). Les places laissées vides restent des emplacements libres (distincts d’une exemption).'}
          </p>

          {hasDuplicates && (
            <Notice tone="error">
              {lang === 'ar'
                ? 'تنبيه: تم إدخال نفس الفريق أكثر من مرة. لا يمكن تعيين نفس الفريق مرتين.'
                : lang === 'en'
                ? 'Duplicate team detected: the same team cannot be assigned twice.'
                : 'Doublon détecté : impossible d’affecter deux fois la même équipe dans le tableau.'}
            </Notice>
          )}

          <datalist id="rc-existing-teams-list">
            {cup.teams.map(tm => (
              <option key={tm.id} value={tm.name} />
            ))}
          </datalist>

          {entryMode === 'slots' ? (
            <div className="draw-slots-grid">
              {slotNames.map((val, idx) => {
                const matchNum = Math.floor(idx / 2) + 1;
                const isHome = idx % 2 === 0;
                const normVal = normalize(val);
                const isDup = Boolean(normVal && duplicateKeys.has(normVal));
                const isEmpty = !val.trim();
                return (
                  <div className={`draw-slot-item ${isDup ? 'is-dup' : ''} ${isEmpty ? 'is-empty-slot' : ''}`} key={idx}>
                    <div className="draw-slot-head">
                      <strong>
                        #{idx + 1} · {lang === 'ar' ? `مباراة ${matchNum}` : `Match ${matchNum}`} ({isHome ? (lang === 'ar' ? 'أ' : lang === 'en' ? 'H' : 'Dom.') : (lang === 'ar' ? 'ب' : lang === 'en' ? 'A' : 'Ext.')})
                      </strong>
                      <div className="slot-reorder-btns">
                        <span className="slot-state-pill">
                          {isDup
                            ? lang === 'ar' ? 'مكرر' : lang === 'en' ? 'Duplicate' : 'Doublon'
                            : isEmpty
                            ? lang === 'ar' ? 'مكان شاغر' : lang === 'en' ? 'Empty slot' : 'Place libre'
                            : '✓'}
                        </span>
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={locked || idx === 0}
                          aria-label={`Move #${idx + 1} up`}
                          onClick={() => moveSlot(idx, -1)}
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={locked || idx === slotNames.length - 1}
                          aria-label={`Move #${idx + 1} down`}
                          onClick={() => moveSlot(idx, 1)}
                        >
                          <ArrowDown size={13} />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      list="rc-existing-teams-list"
                      maxLength={70}
                      disabled={locked}
                      placeholder={
                        lang === 'ar'
                          ? `مكان شاغر #${idx + 1} — اختر أو اكتب اسم الفريق`
                          : lang === 'en'
                          ? `Empty slot #${idx + 1} — pick or type team name`
                          : `Place libre #${idx + 1} — choisir ou saisir une équipe`
                      }
                      value={val}
                      onChange={e => {
                        const next = e.target.value;
                        setSlotNames(prev => prev.map((v, i) => (i === idx ? next : v)));
                      }}
                    />
                  </div>
                );
              })}
            </div>
          ) : (
            <label className="field">
              <span>
                {lang === 'ar'
                  ? `الفرق المدخلة: ${filledCount} / ${activeCount} (اسم فريق واحد في كل سطر)`
                  : lang === 'en'
                  ? `Teams entered: ${filledCount} / ${activeCount} (one team name per line)`
                  : `Équipes renseignées : ${filledCount} / ${activeCount} (un nom d’équipe par ligne)`}
              </span>
              <textarea
                rows={Math.min(20, Math.max(8, activeCount))}
                disabled={locked}
                placeholder={'Atlas FC\nLes Phénix\nTingis Lions\nÉtoile CIEL\n...'}
                value={drawText}
                onChange={e => setDrawFromText(e.target.value)}
              />
            </label>
          )}

          <button
            className="btn btn-red"
            disabled={
              busy ||
              locked ||
              !validation.valid ||
              hasDuplicates ||
              (cup.matches.length > 0 && (cup.tournamentSize ?? 0) !== (validation.valid ? validation.value : 0) && !ackGen)
            }
          >
            <Check size={15} />{' '}
            {lang === 'ar'
              ? `حفظ ترتيب ${filledCount} / ${activeCount} فريقاً`
              : lang === 'en'
              ? `Save draw order (${filledCount} / ${activeCount} teams)`
              : `Enregistrer les emplacements (${filledCount} / ${activeCount} équipes)`}
          </button>
        </form>
      </section>

      {oddRoundEntries.length > 0 && (
        <section className="panel admin-form">
          <h2>
            <Shield size={20} />{' '}
            {lang === 'ar'
              ? 'إعفاءات الأدوار الفردية اللاحقة'
              : lang === 'en'
              ? 'Subsequent odd-round exemptions (BYE)'
              : 'Exemptions des tours suivants (effectif impair)'}
          </h2>
          <p className="form-help">
            {lang === 'ar'
              ? 'عندما يتأهل عدد فردي من الفرق إلى دور لاحق، اختر الفريق المعفى وأكّده قبل انطلاق هذا الدور. يتأهل الفريق المعفى مباشرة دون نتيجة أو أهداف أو بطاقات ولا يُحتسب كمباراة ملعوبة.'
              : lang === 'en'
              ? 'When an odd number of teams advance to a later round, choose and confirm the exempted team before starting that round. The exempted team advances with no invented score, goals, cards, or played match.'
              : 'Lorsqu’un tour ultérieur comporte un nombre impair de qualifiés, choisissez et confirmez l’équipe exemptée avant de commencer ce tour. Elle avance sans score, but ni carton inventé, et l’exemption n’est pas comptée comme match joué.'}
          </p>
          <div className="odd-bye-list">
            {oddRoundEntries.map(r => {
              const rKey = String(r);
              const confirmedId = byesMap[rKey] ?? null;
              const confirmedTeam = confirmedId ? cup.teams.find(tm => tm.id === confirmedId) : null;
              const pool = qualifiedTeamsForRound(cup, r);
              const roundStarted = cup.matches.some(
                m =>
                  m.round >= r &&
                  (m.status === 'live' ||
                    m.status === 'finished' ||
                    m.validated ||
                    Boolean(m.winnerId) ||
                    m.homeScore !== null ||
                    m.awayScore !== null ||
                    m.events.length > 0)
              );
              const selectedId = byeSelections[rKey] ?? confirmedId ?? pool.teams[0] ?? '';

              return (
                <div className="odd-bye-card" key={r}>
                  <div className="odd-bye-card-head">
                    <strong>{cup.rounds[r]?.[lang] ?? `Tour ${r + 1}`}</strong>
                    {confirmedTeam ? (
                      <Tag tone="green">
                        {lang === 'ar'
                          ? 'معفاة — متأهلة للدور التالي'
                          : lang === 'en'
                          ? 'Exempted — qualified for next round'
                          : 'Exemptée — qualifiée au tour suivant'}
                      </Tag>
                    ) : (
                      <Tag tone="gold">
                        {pool.ready
                          ? lang === 'ar'
                            ? 'بانتظار التأكيد'
                            : lang === 'en'
                            ? 'Ready to confirm'
                            : 'À confirmer'
                          : lang === 'ar'
                          ? 'بانتظار نتائج الدور السابق'
                          : lang === 'en'
                          ? 'Awaiting previous round winners'
                          : 'En attente du tour précédent'}
                      </Tag>
                    )}
                  </div>

                  {confirmedTeam && (
                    <p className="odd-bye-confirmed">
                      <Crest team={confirmedTeam} size={26} />
                      <strong>{confirmedTeam.name}</strong>
                      <span>
                        —{' '}
                        {lang === 'ar'
                          ? 'معفاة — متأهلة للدور التالي'
                          : lang === 'en'
                          ? 'Exempted — qualified for next round'
                          : 'Exemptée — qualifiée au tour suivant'}
                      </span>
                    </p>
                  )}

                  {pool.ready && !roundStarted && (
                    <div className="odd-bye-controls">
                      <select
                        aria-label={cup.rounds[r]?.[lang] ?? `Round ${r + 1}`}
                        value={selectedId}
                        onChange={e => setByeSelections(prev => ({ ...prev, [rKey]: e.target.value }))}
                      >
                        {pool.teams.map(tid => {
                          const tm = cup.teams.find(x => x.id === tid);
                          return (
                            <option key={tid} value={tid}>
                              {tm?.name ?? tid}
                            </option>
                          );
                        })}
                      </select>
                      <button
                        type="button"
                        className="btn btn-navy"
                        disabled={busy || !selectedId}
                        onClick={() => void mutate({ action: 'confirmRoundBye', round: r, teamId: selectedId })}
                      >
                        <Check size={15} />{' '}
                        {lang === 'ar'
                          ? 'تأكيد الفريق المعفى'
                          : lang === 'en'
                          ? 'Confirm exempted team'
                          : 'Confirmer l’équipe exemptée'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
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

/** 5. LIVE SCORE, MATCH DURATION & SERVER-SYNCED STOPWATCH CONSOLE */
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

  const matchTiming = match ? normalizeTiming(match) : null;
  const { nowMs, clockSkewMs } = useServerClock(cup.generatedAt, Boolean(matchTiming?.running));

  const [regInput, setRegInput] = useState<string>(String(matchTiming?.regulationMinutes ?? 40));
  const [h1Input, setH1Input] = useState<string>(String(matchTiming?.firstHalfMinutes ?? 20));
  const [h2Input, setH2Input] = useState<string>(String(matchTiming?.secondHalfMinutes ?? 20));
  const [add1Input, setAdd1Input] = useState<string>(String(matchTiming?.firstHalfAddedMinutes ?? 0));
  const [add2Input, setAdd2Input] = useState<string>(String(matchTiming?.secondHalfAddedMinutes ?? 0));

  const [evPlayer, setEvPlayer] = useState('');
  const [evType, setEvType] = useState<MatchEventType>('goal');
  const [evMinute, setEvMinute] = useState('');
  const [subTeamId, setSubTeamId] = useState<string>('');
  const [subOutId, setSubOutId] = useState<string>('');
  const [subInId, setSubInId] = useState<string>('');
  const [subPeriod, setSubPeriod] = useState<MatchPhase>('');

  // Per-match lineup draft state (belongs strictly to this match)
  const [lineupSide, setLineupSide] = useState<'home' | 'away'>('home');
  const [fieldSizeInput, setFieldSizeInput] = useState<string>(
    String(match?.lineups?.fieldSize ?? cup.settings.lineupSize ?? 6)
  );
  const [draftStarters, setDraftStarters] = useState<{ home: string[]; away: string[] }>({ home: [], away: [] });

  // Sync duration, added time, lineups & substitution defaults whenever active match or server revision changes
  useEffect(() => {
    if (!match) return;
    const mt = normalizeTiming(match);
    setRegInput(String(mt.regulationMinutes));
    setH1Input(String(mt.firstHalfMinutes));
    setH2Input(String(mt.secondHalfMinutes));
    setAdd1Input(String(mt.firstHalfAddedMinutes));
    setAdd2Input(String(mt.secondHalfAddedMinutes));
    const fs = match.lineups?.fieldSize ?? cup.settings.lineupSize ?? 6;
    setFieldSizeInput(String(fs));
    const hTeam = cup.teams.find(tm => tm.id === match.home);
    const aTeam = cup.teams.find(tm => tm.id === match.away);
    setDraftStarters({
      home: match.lineups?.home?.starters?.length
        ? match.lineups.home.starters
        : (hTeam?.players ?? []).slice(0, fs).map(p => p.id),
      away: match.lineups?.away?.starters?.length
        ? match.lineups.away.starters
        : (aTeam?.players ?? []).slice(0, fs).map(p => p.id),
    });
    if (!subTeamId || (subTeamId !== match.home && subTeamId !== match.away)) {
      setSubTeamId(match.home ?? match.away ?? '');
    }
    setSubOutId('');
    setSubInId('');
    setSubPeriod(mt.periodState === 'first_half' || mt.periodState === 'second_half' ? mt.periodState : (match.phase ?? ''));
  }, [match?.id, cup.revision]);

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

  const clock = computeMatchClock(match, nowMs, clockSkewMs);
  const timing = clock.timing;
  const durationLocked = timing.periodState !== 'scheduled' || match.status === 'live' || match.status === 'finished';
  const durCheck = validateMatchDuration(regInput, h1Input, h2Input, lang);

  const home = cup.teams.find(tm => tm.id === match.home);
  const away = cup.teams.find(tm => tm.id === match.away);
  const allMatchPlayers = [
    ...(home?.players ?? []).map(p => ({ ...p, teamName: home?.name ?? '', side: 'home' as const })),
    ...(away?.players ?? []).map(p => ({ ...p, teamName: away?.name ?? '', side: 'away' as const })),
  ];

  function onRegulationChange(raw: string) {
    setRegInput(raw);
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) {
      const total = Number(trimmed);
      if (total >= 2 && total <= 360) {
        const half1 = Math.floor(total / 2);
        const half2 = total - half1;
        setH1Input(String(half1));
        setH2Input(String(half2));
      }
    }
  }

  async function runClock(command: string, extra: Record<string, unknown> = {}) {
    await mutate({ action: 'matchClock', id: match.id, command, ...extra });
  }

  async function saveDuration(e: FormEvent) {
    e.preventDefault();
    if (durationLocked || !durCheck.valid) return;
    await runClock('configureDuration', {
      regulationMinutes: durCheck.regulationMinutes,
      firstHalfMinutes: durCheck.firstHalfMinutes,
      secondHalfMinutes: durCheck.secondHalfMinutes,
    });
  }

  async function saveAddedTime(half: 1 | 2, rawVal: string) {
    const s = rawVal.trim();
    if (!/^\d+$/.test(s)) return;
    const minutes = Number(s);
    if (minutes < 0 || minutes > 30) return;
    if (half === 1) setAdd1Input(String(minutes));
    else setAdd2Input(String(minutes));
    await runClock('setAddedTime', { half, minutes });
  }

  async function savePatch(patch: Partial<Match>, publishLive = true) {
    const next: Match = {
      ...match,
      ...patch,
      homeScore: patch.homeScore !== undefined ? patch.homeScore : match.homeScore ?? 0,
      awayScore: patch.awayScore !== undefined ? patch.awayScore : match.awayScore ?? 0,
    };
    await mutate({ action: publishLive ? 'live' : 'match', match: next });
  }

  const activeSubTeamId = subTeamId === match.home || subTeamId === match.away ? subTeamId : match.home ?? match.away ?? '';
  const activeSubSide: 'home' | 'away' = activeSubTeamId === match.away ? 'away' : 'home';
  const activeSubTeam = activeSubSide === 'away' ? away : home;
  const activeSubLineup = match.lineups?.[activeSubSide];
  const subOutCandidates = (() => {
    const roster = activeSubTeam?.players ?? [];
    if (activeSubLineup?.validated) {
      const onSet = new Set(activeSubLineup.onField);
      return roster.filter(p => onSet.has(p.id));
    }
    return roster;
  })();
  const subInCandidates = (() => {
    const roster = activeSubTeam?.players ?? [];
    if (activeSubLineup?.validated) {
      const benchSet = new Set(activeSubLineup.bench);
      return roster.filter(p => benchSet.has(p.id));
    }
    return roster.filter(p => p.id !== subOutId);
  })();

  function togglePlayerStarter(side: 'home' | 'away', playerId: string) {
    setDraftStarters(prev => {
      const list = prev[side];
      const exists = list.includes(playerId);
      return {
        ...prev,
        [side]: exists ? list.filter(id => id !== playerId) : [...list, playerId],
      };
    });
  }

  async function saveLineupForSide(side: 'home' | 'away', validateNow: boolean) {
    const team = side === 'home' ? home : away;
    if (!team) return;
    const fs = Math.max(1, Math.min(15, Number(fieldSizeInput) || cup.settings.lineupSize || 6));
    const starterSet = new Set(draftStarters[side]);
    const starters = team.players.filter(p => starterSet.has(p.id)).map(p => p.id);
    const bench = team.players.filter(p => !starterSet.has(p.id)).map(p => p.id);
    await mutate({
      action: 'setMatchLineup',
      id: match.id,
      side,
      fieldSize: fs,
      starters,
      bench,
      validated: validateNow,
    });
  }

  async function quickAddEvent(e: FormEvent) {
    e.preventDefault();
    const fallbackMin =
      timing.periodState === 'first_half' || timing.periodState === 'second_half'
        ? Math.max(1, clock.currentMinute + 1)
        : match.liveMinute ?? null;
    const min = evMinute === '' ? fallbackMin : Number(evMinute);

    if (evType === 'substitution') {
      if (!activeSubTeamId || !subOutId || !subInId || subOutId === subInId) return;
      const periodToSend =
        subPeriod ||
        (timing.periodState === 'first_half' || timing.periodState === 'second_half'
          ? timing.periodState
          : match.phase || '');
      const ok = await mutate({
        action: 'substitute',
        id: match.id,
        teamId: activeSubTeamId,
        playerOutId: subOutId,
        playerInId: subInId,
        minute: min,
        period: periodToSend,
        eventId: crypto.randomUUID(),
      });
      if (ok) {
        setSubOutId('');
        setSubInId('');
        setEvMinute('');
      }
      return;
    }

    const pid = evPlayer || allMatchPlayers[0]?.id;
    if (!pid) return;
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
        status: match.status === 'finished' ? 'finished' : 'live',
        livePublished: match.status !== 'finished',
        homeScore: hScore,
        awayScore: aScore,
        liveMinute: min,
        events: [...match.events, ev],
      },
      match.status !== 'finished'
    );
    setEvMinute('');
  }

  const durationPresets: Array<[number, number, number]> = [
    [40, 20, 20],
    [60, 30, 30],
    [90, 45, 45],
  ];

  const canEditAdd1 = timing.periodState === 'scheduled' || timing.periodState === 'first_half';
  const canEditAdd2 = timing.periodState !== 'finished';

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
                {periodStateLabel(normalizeTiming(m).periodState, lang)})
              </option>
            ))}
          </select>
        </div>

        {/* 1. Regulation Duration Configuration (editable BEFORE start, locked during/after match) */}
        <form className="clock-duration-panel" onSubmit={saveDuration} noValidate>
          <div className="clock-section-head">
            <h3>
              <Clock3 size={17} />{' '}
              {lang === 'ar'
                ? 'مدة المباراة القانونية (قبل الانطلاق)'
                : lang === 'en'
                ? 'Regulation match duration (before kickoff)'
                : 'Durée réglementaire du match (avant le coup d’envoi)'}
            </h3>
            {durationLocked ? (
              <Tag tone="gold">
                <Lock size={12} /> {timing.regulationMinutes} min ({timing.firstHalfMinutes} + {timing.secondHalfMinutes})
              </Tag>
            ) : (
              <div className="preset-chips compact-chips">
                {durationPresets.map(([tot, p1, p2]) => (
                  <button
                    key={tot}
                    type="button"
                    className={`btn btn-ghost chip-btn ${regInput === String(tot) && h1Input === String(p1) && h2Input === String(p2) ? 'active' : ''}`}
                    onClick={() => {
                      setRegInput(String(tot));
                      setH1Input(String(p1));
                      setH2Input(String(p2));
                    }}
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
                    {lang === 'ar' ? 'المدة الإجمالية (دقائق)' : lang === 'en' ? 'Total regulation (min)' : 'Durée réglementaire totale (min)'}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={regInput}
                    onChange={e => onRegulationChange(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>
                    {lang === 'ar' ? 'الشوط الأول (دقائق)' : lang === 'en' ? 'First half (min)' : 'Première mi-temps (min)'}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={h1Input}
                    onChange={e => setH1Input(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>
                    {lang === 'ar' ? 'الشوط الثاني (دقائق)' : lang === 'en' ? 'Second half (min)' : 'Deuxième mi-temps (min)'}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={h2Input}
                    onChange={e => setH2Input(e.target.value)}
                  />
                </label>
              </div>
              {!durCheck.valid && (
                <p className="field-error-msg" role="alert">
                  {durCheck.error}
                </p>
              )}
              <div className="review-actions">
                <button className="btn btn-navy" disabled={busy || !durCheck.valid}>
                  <Save size={15} />{' '}
                  {lang === 'ar' ? 'حفظ مدة المباراة' : lang === 'en' ? 'Save match duration' : 'Enregistrer la durée'}
                </button>
                <span className="form-help" style={{ margin: 0 }}>
                  {lang === 'ar'
                    ? 'الاستراحة والوقت الإضافي لا يدخلان في المدة القانونية.'
                    : lang === 'en'
                    ? 'Half-time break and added time are excluded from regulation duration.'
                    : 'La pause mi-temps et le temps additionnel ne font pas partie de la durée réglementaire.'}
                </span>
              </div>
            </>
          )}
        </form>

        {/* 2. Scoreboard & Official Server-Synced Stopwatch */}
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
                onClick={() => savePatch({ homeScore: (match.homeScore ?? 0) + 1 }, match.status !== 'finished')}
              >
                +
              </button>
            </div>
          </div>

          <div className="live-console-center">
            <Tag tone={clock.running ? 'red' : timing.periodState === 'half_time' ? 'gold' : timing.periodState === 'finished' ? 'green' : ''}>
              {clock.running && <span className="live-dot" />}
              {periodStateLabel(timing.periodState, lang)}
              {clock.paused && (lang === 'ar' ? ' · متوقف مؤقتاً' : lang === 'en' ? ' · Paused' : ' · En pause')}
            </Tag>
            <div className="stopwatch-readout" aria-live="off">
              <span className="stopwatch-digits" dir="ltr">
                {clock.formatted}
              </span>
              {clock.activeAddedMinutes > 0 && (
                <span className="added-time-badge" dir="ltr">
                  +{clock.activeAddedMinutes} min
                </span>
              )}
            </div>
            <small className="clock-meta-caption">
              {lang === 'ar'
                ? `المدة القانونية: ${timing.regulationMinutes} د (${timing.firstHalfMinutes} + ${timing.secondHalfMinutes})`
                : lang === 'en'
                ? `Regulation: ${timing.regulationMinutes} min (${timing.firstHalfMinutes} + ${timing.secondHalfMinutes})`
                : `Durée prévue : ${timing.regulationMinutes} min (${timing.firstHalfMinutes} + ${timing.secondHalfMinutes})`}
            </small>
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
                onClick={() => savePatch({ awayScore: (match.awayScore ?? 0) + 1 }, match.status !== 'finished')}
              >
                +
              </button>
            </div>
          </div>
        </div>

        {/* 3. Period & Stopwatch State-Machine Commands */}
        <div className="review-actions live-status-actions">
          {timing.periodState === 'scheduled' && (
            <button
              type="button"
              className="btn btn-red"
              disabled={busy}
              onClick={() => void runClock('startFirstHalf')}
            >
              <Play size={15} />{' '}
              {lang === 'ar' ? 'بدء الشوط الأول' : lang === 'en' ? 'Start 1st half' : 'Démarrer la 1re mi-temps'}
            </button>
          )}

          {(timing.periodState === 'first_half' || timing.periodState === 'second_half') && (
            <>
              {clock.running ? (
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void runClock('pause')}>
                  <Pause size={15} /> {lang === 'ar' ? 'إيقاف مؤقت' : lang === 'en' ? 'Pause clock' : 'Mettre en pause'}
                </button>
              ) : (
                <button type="button" className="btn btn-red" disabled={busy} onClick={() => void runClock('resume')}>
                  <Play size={15} /> {lang === 'ar' ? 'استئناف' : lang === 'en' ? 'Resume clock' : 'Reprendre le chrono'}
                </button>
              )}
            </>
          )}

          {timing.periodState === 'first_half' && (
            <button type="button" className="btn btn-navy" disabled={busy} onClick={() => void runClock('endFirstHalf')}>
              <Square size={14} />{' '}
              {lang === 'ar' ? 'إنهاء الشوط الأول' : lang === 'en' ? 'End 1st half' : 'Terminer la 1re mi-temps'}
            </button>
          )}

          {timing.periodState === 'half_time' && (
            <button type="button" className="btn btn-red" disabled={busy} onClick={() => void runClock('startSecondHalf')}>
              <Play size={15} />{' '}
              {lang === 'ar'
                ? `بدء الشوط الثاني (من ${timing.firstHalfMinutes}:00)`
                : lang === 'en'
                ? `Start 2nd half (at ${timing.firstHalfMinutes}:00)`
                : `Démarrer la 2e mi-temps (à ${timing.firstHalfMinutes}:00)`}
            </button>
          )}

          {timing.periodState === 'second_half' && (
            <button type="button" className="btn btn-navy" disabled={busy} onClick={() => void runClock('endSecondHalf')}>
              <Square size={14} />{' '}
              {lang === 'ar' ? 'إنهاء الشوط الثاني' : lang === 'en' ? 'End 2nd half' : 'Terminer la 2e mi-temps'}
            </button>
          )}

          <button
            type="button"
            className="btn btn-navy"
            disabled={busy}
            onClick={() => onEditMatch({ ...structuredClone(match), status: 'finished' })}
          >
            <Check size={15} /> {t.validateResult}
          </button>

          {timing.periodState === 'scheduled' && (
            <>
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
            </>
          )}
        </div>

        {/* 4. Independent Manual Added Time (Referee Stoppage Time) per Half */}
        <div className="added-time-grid">
          <div className={`added-time-card ${timing.periodState === 'first_half' ? 'is-active' : ''}`}>
            <div className="added-time-head">
              <strong>
                {lang === 'ar'
                  ? 'الوقت بدل الضائع — الشوط الأول'
                  : lang === 'en'
                  ? 'Added time — 1st half'
                  : 'Temps additionnel — 1re mi-temps'}
              </strong>
              <span className="added-time-badge" dir="ltr">
                +{timing.firstHalfAddedMinutes} min
              </span>
            </div>
            <div className="added-time-chips">
              {[0, 1, 2, 3, 4, 5].map(v => (
                <button
                  key={v}
                  type="button"
                  disabled={busy || !canEditAdd1}
                  className={`btn btn-ghost chip-btn ${timing.firstHalfAddedMinutes === v ? 'active' : ''}`}
                  onClick={() => void saveAddedTime(1, String(v))}
                >
                  +{v}
                </button>
              ))}
              <input
                type="number"
                min={0}
                max={30}
                disabled={busy || !canEditAdd1}
                aria-label="Added time 1st half"
                value={add1Input}
                onChange={e => setAdd1Input(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-navy"
                disabled={busy || !canEditAdd1}
                onClick={() => void saveAddedTime(1, add1Input)}
              >
                OK
              </button>
            </div>
          </div>

          <div className={`added-time-card ${timing.periodState === 'second_half' ? 'is-active' : ''}`}>
            <div className="added-time-head">
              <strong>
                {lang === 'ar'
                  ? 'الوقت بدل الضائع — الشوط الثاني'
                  : lang === 'en'
                  ? 'Added time — 2nd half'
                  : 'Temps additionnel — 2e mi-temps'}
              </strong>
              <span className="added-time-badge" dir="ltr">
                +{timing.secondHalfAddedMinutes} min
              </span>
            </div>
            <div className="added-time-chips">
              {[0, 1, 2, 3, 4, 5].map(v => (
                <button
                  key={v}
                  type="button"
                  disabled={busy || !canEditAdd2}
                  className={`btn btn-ghost chip-btn ${timing.secondHalfAddedMinutes === v ? 'active' : ''}`}
                  onClick={() => void saveAddedTime(2, String(v))}
                >
                  +{v}
                </button>
              ))}
              <input
                type="number"
                min={0}
                max={30}
                disabled={busy || !canEditAdd2}
                aria-label="Added time 2nd half"
                value={add2Input}
                onChange={e => setAdd2Input(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-navy"
                disabled={busy || !canEditAdd2}
                onClick={() => void saveAddedTime(2, add2Input)}
              >
                OK
              </button>
            </div>
          </div>
        </div>

        {/* 5. Quick Event & Substitution Form (Goals, Cards, Injuries, Atomic Substitutions) */}
        <form className="quick-event-form" onSubmit={quickAddEvent}>
          <h3>{t.addEvent}</h3>
          <div className="form-grid">
            <label className="field">
              <span>{t.eventType}</span>
              <select
                value={evType}
                onChange={e => {
                  const next = e.target.value as MatchEventType;
                  setEvType(next);
                  if (next === 'substitution') {
                    setSubOutId('');
                    setSubInId('');
                  }
                }}
              >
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

            {evType === 'substitution' ? (
              <label className="field">
                <span>{lang === 'ar' ? 'الفريق المعني *' : lang === 'en' ? 'Team *' : 'Équipe concernée *'}</span>
                <select
                  required
                  value={activeSubTeamId}
                  onChange={e => {
                    setSubTeamId(e.target.value);
                    setSubOutId('');
                    setSubInId('');
                  }}
                >
                  {home && <option value={home.id}>{home.name}</option>}
                  {away && <option value={away.id}>{away.name}</option>}
                </select>
              </label>
            ) : (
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
            )}

            <label className="field">
              <span>{t.minute}</span>
              <input
                type="number"
                min={0}
                max={240}
                placeholder={String(
                  timing.periodState === 'first_half' || timing.periodState === 'second_half'
                    ? Math.max(1, clock.currentMinute + 1)
                    : match.liveMinute ?? ''
                )}
                value={evMinute}
                onChange={e => setEvMinute(e.target.value)}
              />
            </label>
          </div>

          {evType === 'substitution' && (
            <div className="sub-fields-panel">
              <div className="form-grid">
                <label className="field">
                  <span>
                    {lang === 'ar'
                      ? 'اللاعب الخارج *'
                      : lang === 'en'
                      ? 'Player off (Out) *'
                      : 'Joueur sortant *'}
                    {activeSubLineup?.validated && (
                      <small className="muted-text">
                        {' '}
                        ({lang === 'ar' ? 'على أرضية الملعب' : lang === 'en' ? 'On pitch' : 'Sur le terrain'})
                      </small>
                    )}
                  </span>
                  <select
                    required
                    value={subOutId}
                    onChange={e => {
                      const nextOut = e.target.value;
                      setSubOutId(nextOut);
                      if (subInId === nextOut) setSubInId('');
                    }}
                  >
                    <option value="">
                      {lang === 'ar' ? '— اختر اللاعب الخارج —' : lang === 'en' ? '— Select player off —' : '— Choisir le sortant —'}
                    </option>
                    {subOutCandidates.map(p => (
                      <option key={p.id} value={p.id}>
                        #{p.number} · {playerName(p)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>
                    {lang === 'ar'
                      ? 'اللاعب الداخل *'
                      : lang === 'en'
                      ? 'Player on (In) *'
                      : 'Joueur entrant *'}
                    {activeSubLineup?.validated && (
                      <small className="muted-text">
                        {' '}
                        ({lang === 'ar' ? 'البدلاء' : lang === 'en' ? 'Bench' : 'Remplaçants'})
                      </small>
                    )}
                  </span>
                  <select required value={subInId} onChange={e => setSubInId(e.target.value)}>
                    <option value="">
                      {lang === 'ar' ? '— اختر اللاعب الداخل —' : lang === 'en' ? '— Select player on —' : '— Choisir l’entrant —'}
                    </option>
                    {subInCandidates.map(p => (
                      <option key={p.id} value={p.id}>
                        #{p.number} · {playerName(p)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>{t.phase}</span>
                  <select value={subPeriod} onChange={e => setSubPeriod(e.target.value as MatchPhase)}>
                    <option value="first_half">{phaseLabels[lang].first_half}</option>
                    <option value="second_half">{phaseLabels[lang].second_half}</option>
                    <option value="extra_time">{phaseLabels[lang].extra_time}</option>
                  </select>
                </label>
              </div>
              {activeSubLineup?.validated && subInCandidates.length === 0 && (
                <p className="field-error-msg">
                  {lang === 'ar'
                    ? 'لا يوجد بدلاء متاحون على مقاعد الاحتياط لهذا الفريق.'
                    : lang === 'en'
                    ? 'No substitutes available on the bench for this team.'
                    : 'Aucun remplaçant disponible sur le banc pour cette équipe.'}
                </p>
              )}
            </div>
          )}

          <div className="review-actions">
            <button
              className="btn btn-navy"
              disabled={
                busy ||
                !allMatchPlayers.length ||
                (evType === 'substitution' && (!activeSubTeamId || !subOutId || !subInId || subOutId === subInId))
              }
            >
              <Plus size={15} />{' '}
              {evType === 'substitution'
                ? lang === 'ar'
                  ? 'تأكيد التبديل'
                  : lang === 'en'
                  ? 'Confirm substitution'
                  : 'Valider le remplacement'
                : t.addEvent}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => onEditMatch(structuredClone(match))}>
              {t.edit} ({match.events.length})
            </button>
          </div>
        </form>
      </section>

      {/* 6. Per-Match Lineups & Substitutes Bench Manager */}
      <section className="panel admin-form">
        <div className="admin-section-head">
          <h2>
            <Users size={20} />{' '}
            {lang === 'ar'
              ? 'تشكيلة الفريقين ومقاعد البدلاء (لهذه المباراة)'
              : lang === 'en'
              ? 'Match lineups & substitutes bench (this match)'
              : 'Composition des équipes et banc des remplaçants (ce match)'}
          </h2>
          <label className="lineup-size-inline">
            <span>
              {lang === 'ar' ? 'عدد اللاعبين في الملعب:' : lang === 'en' ? 'Players on pitch:' : 'Joueurs sur le terrain :'}
            </span>
            <input
              type="number"
              min={1}
              max={15}
              value={fieldSizeInput}
              onChange={e => setFieldSizeInput(e.target.value)}
            />
          </label>
        </div>

        <div className="preset-chips compact-chips" style={{ marginBottom: 14 }}>
          {(['home', 'away'] as const).map(side => {
            const tm = side === 'home' ? home : away;
            const lu = match.lineups?.[side];
            return (
              <button
                key={side}
                type="button"
                className={`btn btn-ghost chip-btn ${lineupSide === side ? 'active' : ''}`}
                onClick={() => setLineupSide(side)}
              >
                {tm?.name ?? side} {lu?.validated ? '✓' : ''}
              </button>
            );
          })}
        </div>

        {(() => {
          const team = lineupSide === 'home' ? home : away;
          const lu = match.lineups?.[lineupSide];
          if (!team) return <Empty>{t.toDetermine}</Empty>;
          const fs = Math.max(1, Math.min(15, Number(fieldSizeInput) || cup.settings.lineupSize || 6));
          const hasSubsForTeam = match.events.some(
            ev => ev.type === 'substitution' && (ev.teamId === team.id || team.players.some(p => p.id === ev.playerId))
          );
          const showLiveComputed = Boolean(lu?.validated && (hasSubsForTeam || timing.periodState !== 'scheduled'));
          const onFieldIds = showLiveComputed ? lu!.onField : draftStarters[lineupSide];
          const onFieldSet = new Set(onFieldIds);
          const onFieldPlayers = team.players.filter(p => onFieldSet.has(p.id));
          const benchPlayers = showLiveComputed
            ? team.players.filter(p => (lu?.bench ?? []).includes(p.id))
            : team.players.filter(p => !onFieldSet.has(p.id));

          return (
            <div>
              <div className="lineup-columns">
                <div className="lineup-box on-field">
                  <div className="lineup-box-head">
                    <strong>
                      {lang === 'ar' ? 'على أرضية الملعب' : lang === 'en' ? 'On the pitch' : 'Sur le terrain'} (
                      {onFieldPlayers.length} / {Math.min(fs, team.players.length)})
                    </strong>
                    {lu?.validated && (
                      <Tag tone="green">{lang === 'ar' ? 'معتمدة' : lang === 'en' ? 'Validated' : 'Validée'}</Tag>
                    )}
                  </div>
                  <div className="lineup-player-list">
                    {onFieldPlayers.map(p => (
                      <div className="lineup-player-row" key={p.id}>
                        <span className="shirt-number">#{p.number}</span>
                        <span>{playerName(p)}</span>
                        {!showLiveComputed && (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            disabled={busy}
                            onClick={() => togglePlayerStarter(lineupSide, p.id)}
                          >
                            {lang === 'ar' ? '← إلى البدلاء' : lang === 'en' ? '→ Bench' : '→ Banc'}
                          </button>
                        )}
                      </div>
                    ))}
                    {onFieldPlayers.length === 0 && (
                      <p className="muted-text" style={{ fontSize: 12 }}>
                        {lang === 'ar' ? 'اختر اللاعبين الأساسيين' : lang === 'en' ? 'Select starting players' : 'Sélectionnez les titulaires'}
                      </p>
                    )}
                  </div>
                </div>

                <div className="lineup-box bench">
                  <div className="lineup-box-head">
                    <strong>
                      {lang === 'ar' ? 'البدلاء (الاحتياط)' : lang === 'en' ? 'Substitutes (Bench)' : 'Remplaçants (Banc)'} (
                      {benchPlayers.length})
                    </strong>
                  </div>
                  <div className="lineup-player-list">
                    {benchPlayers.map(p => (
                      <div className="lineup-player-row" key={p.id}>
                        <span className="shirt-number">#{p.number}</span>
                        <span>{playerName(p)}</span>
                        {!showLiveComputed && (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            disabled={busy || onFieldPlayers.length >= fs}
                            onClick={() => togglePlayerStarter(lineupSide, p.id)}
                          >
                            {lang === 'ar' ? '← إلى الملعب' : lang === 'en' ? '← Pitch' : '← Terrain'}
                          </button>
                        )}
                      </div>
                    ))}
                    {benchPlayers.length === 0 && (
                      <p className="muted-text" style={{ fontSize: 12 }}>
                        {lang === 'ar' ? 'لا يوجد بدلاء' : lang === 'en' ? 'No bench players' : 'Aucun remplaçant'}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {!showLiveComputed && (
                <div className="review-actions" style={{ marginTop: 14 }}>
                  <button
                    type="button"
                    className="btn btn-navy"
                    disabled={busy || onFieldPlayers.length === 0 || (team.players.length >= fs && onFieldPlayers.length !== fs)}
                    onClick={() => void saveLineupForSide(lineupSide, true)}
                  >
                    <Check size={15} />{' '}
                    {lang === 'ar'
                      ? `اعتماد تشكيلة ${team.name}`
                      : lang === 'en'
                      ? `Validate ${team.name} lineup`
                      : `Valider la composition (${team.name})`}
                  </button>
                  {team.players.length >= fs && onFieldPlayers.length !== fs && (
                    <span className="field-error-msg" style={{ margin: 0 }}>
                      {lang === 'ar'
                        ? `يجب اختيار ${fs} لاعباً بالضبط على أرضية الملعب.`
                        : lang === 'en'
                        ? `Select exactly ${fs} players on the pitch.`
                        : `Sélectionnez exactement ${fs} joueurs sur le terrain.`}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })()}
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

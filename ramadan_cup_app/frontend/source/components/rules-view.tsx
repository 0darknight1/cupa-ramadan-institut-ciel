'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, BookOpen, Check, CheckCircle2, Printer, ScrollText, ShieldCheck } from 'lucide-react';
import { Notice, useCup } from './cup-ui';
import { defaultRules } from '@/lib/rules-default';
import { siteUrl } from '@/urls';
import type { Lang, RulesConfig } from '@/lib/types';
import LanguageSwitcher from './language-switcher';

export function rulesStorageKey(version: number): string {
  return `ramadan_cup_rules_accepted_v${Math.max(1, version)}`;
}

/** Renders rich structured paragraphs, bullet lists (`- `), and numbered lists (`1. `) safely without HTML injection. */
function RichBlocks({ text, dir }: { text: string; dir: 'ltr' | 'rtl' }) {
  const blocks = text
    .split(/\n{2,}/)
    .map(b => b.trim())
    .filter(Boolean);

  return (
    <div className="rules-blocks" dir={dir}>
      {blocks.map((block, idx) => {
        const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
        if (lines.every(l => l.startsWith('- '))) {
          return (
            <ul key={idx} className="rules-list">
              {lines.map((l, i) => (
                <li key={i}>{l.slice(2)}</li>
              ))}
            </ul>
          );
        }
        if (lines.every(l => /^\d+\.\s+/.test(l))) {
          return (
            <ol key={idx} className="rules-olist">
              {lines.map((l, i) => (
                <li key={i}>{l.replace(/^\d+\.\s+/, '')}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={idx} className="rules-paragraph">
            {lines.join(' ')}
          </p>
        );
      })}
    </div>
  );
}

/** Single shared renderer used by BOTH the /reglement page AND the mandatory first-visit modal. */
export function RulesDocument({ rules, lang }: { rules: RulesConfig; lang: Lang }) {
  const { t } = useCup();
  const dir: 'ltr' | 'rtl' = lang === 'ar' ? 'rtl' : 'ltr';
  const active = rules?.articles ? rules : defaultRules;

  return (
    <div className="rules-document" dir={dir}>
      {active.incompleteNotice?.[lang] && (
        <div className="rules-incomplete-banner" role="note">
          <AlertCircle size={18} aria-hidden="true" />
          <p>{active.incompleteNotice[lang]}</p>
        </div>
      )}

      {active.preamble?.[lang] && (
        <section className="rules-section rules-preamble">
          <h3>{t.rulesPreambleTitle}</h3>
          <RichBlocks text={active.preamble[lang]} dir={dir} />
        </section>
      )}

      <div className="rules-articles">
        {active.articles.map(article => (
          <article className="rules-article-card" key={article.id}>
            <header className="rules-article-head">
              <span className="rules-article-num">
                {t.rulesArticle} {article.number}
              </span>
              <h3>{article.title[lang]}</h3>
            </header>
            <RichBlocks text={article.body[lang]} dir={dir} />
          </article>
        ))}
      </div>

      {active.closing?.[lang] && (
        <div className="rules-closing">
          <ShieldCheck size={22} aria-hidden="true" />
          <p>{active.closing[lang]}</p>
        </div>
      )}
    </div>
  );
}

/** Public /reglement page. */
export function RulesPage() {
  const { cup, lang, t } = useCup();
  const rules = cup.settings.rules ?? defaultRules;

  return (
    <div className="container page-content rules-page">
      <div className="rules-page-toolbar panel">
        <div className="rules-page-brand">
          <div className="rules-brand-logos">
            <span className="logo-frame">
              <img className="logo-light" src={siteUrl('/assets/ciel.png')} alt="Institut CIEL" width="88" height="64" />
              <img className="logo-dark" src={siteUrl('/assets/ciel-white.png')} alt="Institut CIEL" width="88" height="64" />
            </span>
            <span className="accreditation-frame">
              <img src={siteUrl('/assets/accredite.png')} alt="Établissement accrédité" width="56" height="56" />
            </span>
          </div>
          <div>
            <span className="eyebrow">RAMADAN CUP · INSTITUT CIEL · <bdi dir="ltr">{cup.settings.edition}</bdi></span>
            <h2>{t.rulesTitle}</h2>
            <p className="muted-text">{t.rulesSubtitle}</p>
          </div>
        </div>
        <div className="rules-page-meta">
          <span className="tag gold">
            <BookOpen size={12} /> {t.rulesVersion} {rules.version}
          </span>
          <button type="button" className="btn btn-ghost no-print" onClick={() => window.print()}>
            <Printer size={15} /> {t.rulesPrint}
          </button>
        </div>
      </div>

      <div className="panel rules-page-body">
        <RulesDocument rules={rules} lang={lang} />
      </div>
    </div>
  );
}

/**
 * Mandatory first-visit regulations popup.
 * - Never shown on /administration.
 * - Versioned localStorage acceptance key: ramadan_cup_rules_accepted_v{version}.
 * - Cannot be closed until scrolled to the bottom AND confirmation checkbox is checked.
 */
export function RulesModal({
  lang,
  onLangChange,
  disabled,
}: {
  lang: Lang;
  onLangChange: (l: Lang) => void;
  disabled: boolean;
}) {
  const { cup, t } = useCup();
  const rules = cup.settings.rules ?? defaultRules;
  const key = rulesStorageKey(rules.version);
  const titleId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);
  const acceptBtnRef = useRef<HTMLButtonElement>(null);

  const [open, setOpen] = useState(false);
  const [reachedBottom, setReachedBottom] = useState(false);
  const [checked, setChecked] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (disabled) {
      setOpen(false);
      return;
    }
    try {
      const accepted = localStorage.getItem(key) === '1';
      setOpen(!accepted);
      if (!accepted) {
        setReachedBottom(false);
        setChecked(false);
        setProgress(0);
      }
    } catch {
      setOpen(true);
    }
  }, [key, disabled]);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = 'hidden';

    // Check if content fits without scrolling (e.g. very tall screens)
    const checkScrollable = () => {
      const el = scrollRef.current;
      if (!el) return;
      const maxScroll = el.scrollHeight - el.clientHeight;
      if (maxScroll <= 16) {
        setReachedBottom(true);
        setProgress(100);
      }
    };
    const raf = requestAnimationFrame(checkScrollable);
    window.addEventListener('resize', checkScrollable);

    // Prevent Escape from dismissing the mandatory popup
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', checkScrollable);
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = '';
    };
  }, [open, lang]);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll <= 0) {
      setProgress(100);
      setReachedBottom(true);
      return;
    }
    const pct = Math.min(100, Math.round((el.scrollTop / maxScroll) * 100));
    setProgress(pct);
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 24) {
      setReachedBottom(true);
    }
  }

  function confirmAcceptance() {
    if (!reachedBottom || !checked) return;
    try {
      localStorage.setItem(key, '1');
    } catch {}
    setOpen(false);
  }

  if (!open) return null;

  return (
    <div
      className="rules-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
    >
      <div className="rules-modal-card">
        <header className="rules-modal-header">
          <div className="rules-modal-brand">
            <span className="logo-frame">
              <img className="logo-light" src={siteUrl('/assets/ciel.png')} alt="Institut CIEL" width="68" height="48" />
              <img className="logo-dark" src={siteUrl('/assets/ciel-white.png')} alt="Institut CIEL" width="68" height="48" />
            </span>
            <span className="accreditation-frame">
              <img src={siteUrl('/assets/accredite.png')} alt="Établissement accrédité" width="44" height="44" />
            </span>
            <div>
              <span className="eyebrow">RAMADAN CUP · INSTITUT CIEL</span>
              <h2 id={titleId}>{t.rulesTitle}</h2>
            </div>
          </div>
          <div className="rules-modal-controls">
            <LanguageSwitcher lang={lang} onChange={onLangChange} ariaLabel={t.languageLabel} />
          </div>
        </header>

        <div className="rules-modal-progress" aria-hidden="true">
          <div style={{ width: `${progress}%` }} />
        </div>

        <div
          ref={scrollRef}
          className="rules-modal-scroll"
          tabIndex={0}
          aria-label={t.rulesTitle}
          onScroll={handleScroll}
        >
          <RulesDocument rules={rules} lang={lang} />
        </div>

        <footer className="rules-modal-footer">
          <div className={`rules-scroll-status ${reachedBottom ? 'done' : ''}`} role="status">
            {reachedBottom ? <CheckCircle2 size={16} /> : <ScrollText size={16} />}
            <span>{reachedBottom ? t.rulesScrolledOk : t.rulesScrollPrompt}</span>
          </div>

          <label className={`rules-confirm-check ${!reachedBottom ? 'disabled' : ''}`}>
            <input
              type="checkbox"
              disabled={!reachedBottom}
              checked={checked}
              onChange={e => setChecked(e.target.checked)}
            />
            <span>{t.rulesCheckbox}</span>
          </label>

          <button
            ref={acceptBtnRef}
            type="button"
            className="btn btn-red rules-accept-btn"
            disabled={!reachedBottom || !checked}
            onClick={confirmAcceptance}
          >
            <Check size={17} aria-hidden="true" />
            {t.rulesAcceptBtn}
          </button>
        </footer>
      </div>
    </div>
  );
}

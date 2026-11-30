'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe2 } from 'lucide-react';
import type { Lang } from '@/lib/types';

const OPTIONS: Array<{ code: Lang; short: string; label: string }> = [
  { code: 'fr', short: 'FR', label: 'Français — FR' },
  { code: 'ar', short: 'AR', label: 'العربية — AR' },
  { code: 'en', short: 'EN', label: 'English — EN' },
];

/**
 * Compact globe + language code + dropdown arrow selector.
 * Displays Français — FR, العربية — AR, English — EN with a check mark on the active language.
 */
export default function LanguageSwitcher({
  lang,
  onChange,
  ariaLabel = 'Language',
}: {
  lang: Lang;
  onChange: (lang: Lang) => void;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className={`lang-dropdown ${open ? 'open' : ''}`} ref={rootRef}>
      <button
        type="button"
        className="lang-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen(v => !v)}
      >
        <Globe2 size={16} aria-hidden="true" />
        <span className="lang-code">{lang.toUpperCase()}</span>
        <ChevronDown size={13} className="lang-caret" aria-hidden="true" />
      </button>
      {open && (
        <div className="lang-menu" role="menu" aria-label={ariaLabel}>
          {OPTIONS.map(opt => {
            const selected = opt.code === lang;
            return (
              <button
                key={opt.code}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                lang={opt.code}
                dir={opt.code === 'ar' ? 'rtl' : 'ltr'}
                className={`lang-option ${selected ? 'selected' : ''}`}
                onClick={() => {
                  onChange(opt.code);
                  setOpen(false);
                }}
              >
                <span>{opt.label}</span>
                {selected && <Check size={15} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

'use client';
import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { siteUrl } from '@/urls';
import { designText, resolveTheme, type Theme } from '@/lib/design';
import type { Lang } from '@/lib/types';

/**
 * Single icon-only theme switcher:
 * - Shows Moon icon when light mode is active
 * - Shows Sun icon when dark mode is active
 */
export default function ThemeToggle({ lang }: { lang: Lang }) {
  const [theme, setTheme] = useState<Theme>(() =>
    typeof document !== 'undefined' && document.documentElement?.dataset.theme === 'dark' ? 'dark' : 'light'
  );

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const key = 'ciel-theme:' + siteUrl('/').replace(/\/$/, '');
    let saved = null;
    try {
      saved = localStorage.getItem(key);
    } catch {}
    const initial = resolveTheme(saved, media.matches);
    root.dataset.theme = initial;
    root.style.colorScheme = initial;
    setTheme(initial);
    const changed = () => setTheme(root.dataset.theme === 'dark' ? 'dark' : 'light');
    const observer = new MutationObserver(changed);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  function toggle() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'dark' ? '#101725' : '#f5f6fa');
    try {
      localStorage.setItem('ciel-theme:' + siteUrl('/').replace(/\/$/, ''), next);
    } catch {}
    setTheme(next);
  }

  const label = theme === 'dark' ? designText[lang].light : designText[lang].dark;
  return (
    <button
      type="button"
      className="theme-toggle icon-only-theme"
      onClick={toggle}
      aria-label={label}
      title={label}
      aria-pressed={theme === 'dark'}
    >
      {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  );
}

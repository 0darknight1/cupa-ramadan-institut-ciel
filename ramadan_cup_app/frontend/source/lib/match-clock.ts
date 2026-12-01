import { useEffect, useRef, useState } from 'react';
import type { Lang, Match, MatchPeriodState, MatchTiming } from './types';

export function defaultMatchTiming(match?: Partial<Match>): MatchTiming {
  const status = match?.status ?? 'scheduled';
  const phase = match?.phase ?? '';
  let periodState: MatchPeriodState = 'scheduled';
  if (status === 'finished' || match?.validated) periodState = 'finished';
  else if (status === 'live') {
    periodState =
      phase === 'first_half' || phase === 'half_time' || phase === 'second_half' ? phase : 'first_half';
  }
  return {
    regulationMinutes: 40,
    firstHalfMinutes: 20,
    secondHalfMinutes: 20,
    firstHalfAddedMinutes: 0,
    secondHalfAddedMinutes: 0,
    periodState,
    running: false,
    periodStartedAt: null,
    periodElapsedSec: 0,
    firstHalfFinalSec: 0,
    secondHalfFinalSec: 0,
  };
}

export function normalizeTiming(match: Match): MatchTiming {
  return { ...defaultMatchTiming(match), ...(match.timing ?? {}) };
}

export function validateMatchDuration(
  regRaw: string,
  h1Raw: string,
  h2Raw: string,
  lang: Lang
): { valid: true; regulationMinutes: number; firstHalfMinutes: number; secondHalfMinutes: number } | { valid: false; error: string } {
  const parsePosInt = (raw: string, labelFr: string, labelAr: string, labelEn: string) => {
    const s = raw.trim();
    const label = lang === 'ar' ? labelAr : lang === 'en' ? labelEn : labelFr;
    if (!s) {
      return {
        ok: false as const,
        err:
          lang === 'ar'
            ? `يرجى إدخال ${label}.`
            : lang === 'en'
            ? `Please enter ${label}.`
            : `Veuillez saisir ${label}.`,
      };
    }
    if (s.includes('.') || s.includes(',') || !/^-?\d+$/.test(s)) {
      return {
        ok: false as const,
        err:
          lang === 'ar'
            ? `${label} يجب أن تكون عدداً صحيحاً من الدقائق.`
            : lang === 'en'
            ? `${label} must be a whole number of minutes.`
            : `${label} doit être un nombre entier de minutes.`,
      };
    }
    const v = Number(s);
    if (!Number.isSafeInteger(v) || v <= 0) {
      return {
        ok: false as const,
        err:
          lang === 'ar'
            ? `${label} يجب أن تكون أكبر من 0 دقيقة.`
            : lang === 'en'
            ? `${label} must be greater than 0 minutes.`
            : `${label} doit être strictement supérieure à 0 minute.`,
      };
    }
    if (v > 180) {
      return {
        ok: false as const,
        err:
          lang === 'ar'
            ? `${label} لا يمكن أن تتجاوز 180 دقيقة.`
            : lang === 'en'
            ? `${label} cannot exceed 180 minutes.`
            : `${label} ne peut pas dépasser 180 minutes.`,
      };
    }
    return { ok: true as const, value: v };
  };

  const r = parsePosInt(regRaw, 'la durée réglementaire totale', 'المدة القانونية الإجمالية', 'total regulation duration');
  if (!r.ok) return { valid: false, error: r.err };
  const h1 = parsePosInt(h1Raw, 'la durée de la première mi-temps', 'مدة الشوط الأول', 'first half duration');
  if (!h1.ok) return { valid: false, error: h1.err };
  const h2 = parsePosInt(h2Raw, 'la durée de la deuxième mi-temps', 'مدة الشوط الثاني', 'second half duration');
  if (!h2.ok) return { valid: false, error: h2.err };

  if (r.value !== h1.value + h2.value) {
    return {
      valid: false,
      error:
        lang === 'ar'
          ? 'يجب أن تساوي المدة القانونية الإجمالية مجموع الشوط الأول والشوط الثاني.'
          : lang === 'en'
          ? 'Total regulation duration must equal first half + second half.'
          : 'La durée réglementaire totale doit être égale à la somme de la première et de la deuxième mi-temps.',
    };
  }

  return {
    valid: true,
    regulationMinutes: r.value,
    firstHalfMinutes: h1.value,
    secondHalfMinutes: h2.value,
  };
}

export function formatClockMMSS(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function periodStateLabel(state: MatchPeriodState, lang: Lang): string {
  const labels: Record<Lang, Record<MatchPeriodState, string>> = {
    fr: {
      scheduled: 'Programmé',
      first_half: 'Première mi-temps',
      half_time: 'Mi-temps',
      second_half: 'Deuxième mi-temps',
      finished: 'Terminé',
    },
    en: {
      scheduled: 'Scheduled',
      first_half: 'First half',
      half_time: 'Half-time',
      second_half: 'Second half',
      finished: 'Finished',
    },
    ar: {
      scheduled: 'مبرمج',
      first_half: 'الشوط الأول',
      half_time: 'استراحة ما بين الشوطين',
      second_half: 'الشوط الثاني',
      finished: 'منتهية',
    },
  };
  return labels[lang][state];
}

export function computeMatchClock(match: Match, nowMs: number, clockSkewMs = 0) {
  const t = normalizeTiming(match);
  const serverNowMs = nowMs - clockSkewMs;
  let periodElapsedSec = t.periodElapsedSec;
  if (t.running && t.periodStartedAt) {
    const startedMs = Date.parse(t.periodStartedAt);
    if (Number.isFinite(startedMs) && serverNowMs > startedMs) {
      periodElapsedSec += Math.floor((serverNowMs - startedMs) / 1000);
    }
  }

  let displaySec = 0;
  let activeAddedMinutes = 0;
  let plannedHalfSec = t.firstHalfMinutes * 60;
  let overrunSec = 0;

  if (t.periodState === 'first_half') {
    displaySec = periodElapsedSec;
    activeAddedMinutes = t.firstHalfAddedMinutes;
    plannedHalfSec = t.firstHalfMinutes * 60;
    overrunSec = Math.max(0, periodElapsedSec - plannedHalfSec);
  } else if (t.periodState === 'half_time') {
    displaySec = t.firstHalfMinutes * 60;
    activeAddedMinutes = t.firstHalfAddedMinutes;
  } else if (t.periodState === 'second_half') {
    // Football standard: 2nd half ALWAYS starts at firstHalfMinutes:00 (e.g. 20:00 or 45:00),
    // independent of 1st-half added time!
    displaySec = t.firstHalfMinutes * 60 + periodElapsedSec;
    activeAddedMinutes = t.secondHalfAddedMinutes;
    plannedHalfSec = t.secondHalfMinutes * 60;
    overrunSec = Math.max(0, periodElapsedSec - plannedHalfSec);
  } else if (t.periodState === 'finished') {
    displaySec = t.regulationMinutes * 60;
    activeAddedMinutes = t.secondHalfAddedMinutes;
  }

  const isActivePeriod = t.periodState === 'first_half' || t.periodState === 'second_half';
  return {
    timing: t,
    periodState: t.periodState,
    running: t.running,
    paused: isActivePeriod && !t.running,
    periodElapsedSec,
    displaySec,
    formatted: formatClockMMSS(displaySec),
    currentMinute: Math.floor(displaySec / 60),
    activeAddedMinutes,
    overrunSec,
    inOverrun: isActivePeriod && overrunSec > 0,
  };
}

/**
 * Syncs client wall clock with server generatedAt once per server response (zero extra requests),
 * and ticks every 1000ms only when enabled (e.g. when a match stopwatch is running).
 */
export function useServerClock(generatedAt: number | undefined, active: boolean) {
  const skewRef = useRef(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (typeof generatedAt === 'number' && Number.isFinite(generatedAt) && generatedAt > 0) {
      skewRef.current = Date.now() - generatedAt;
      setNowMs(Date.now());
    }
  }, [generatedAt]);

  useEffect(() => {
    if (!active) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);

  return { nowMs, clockSkewMs: skewRef.current };
}

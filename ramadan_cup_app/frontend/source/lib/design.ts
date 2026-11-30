import type { Cup, Lang, Match, MatchPhase } from './types';
import { champion, eliminated } from './tournament';

export type Theme = 'light' | 'dark';

export function resolveTheme(stored: string | null, systemDark: boolean): Theme {
  return stored === 'light' || stored === 'dark' ? stored : systemDark ? 'dark' : 'light';
}

export function latestMatchMinute(match: Match): number | null {
  if (typeof match.liveMinute === 'number' && Number.isFinite(match.liveMinute)) {
    return match.liveMinute;
  }
  const values = match.events.map(e => e.minute).filter((n): n is number => n !== null && Number.isFinite(n));
  return values.length ? Math.max(...values) : null;
}

export function competitionState(cup: Cup, id: string) {
  if (champion(cup) === id) return 'champion';
  if (eliminated(cup, id)) return 'eliminated';
  return cup.matches.some(m => m.validated && m.winnerId === id) ? 'qualified' : 'inRace';
}

export const phaseLabels: Record<Lang, Record<MatchPhase, string>> = {
  fr: {
    '': '',
    first_half: '1re mi-temps',
    half_time: 'Mi-temps',
    second_half: '2e mi-temps',
    extra_time: 'Prolongation',
    penalties: 'Tirs au but',
  },
  en: {
    '': '',
    first_half: '1st half',
    half_time: 'Half-time',
    second_half: '2nd half',
    extra_time: 'Extra time',
    penalties: 'Penalties',
  },
  ar: {
    '': '',
    first_half: 'الشوط الأول',
    half_time: 'استراحة الشوطين',
    second_half: 'الشوط الثاني',
    extra_time: 'وقت إضافي',
    penalties: 'ركلات الترجيح',
  },
};

export const designText: Record<
  Lang,
  {
    more: string;
    matches: string;
    light: string;
    dark: string;
    theme: string;
    next: string;
    noNext: string;
    matchDetails: string;
    lastMinute: string;
    allIncidents: string;
    liveAction: string;
    bestScorer: string;
    teamChampion: string;
    mobileRounds: string;
    bracketScrollView: string;
    bracketTabsView: string;
    downloadPdf: string;
  }
> = {
  fr: {
    more: 'Plus',
    matches: 'Matchs',
    light: 'Mode clair',
    dark: 'Mode sombre',
    theme: 'Changer le thème',
    next: 'À L’AFFICHE',
    noNext: 'Le prochain rendez-vous sera annoncé ici.',
    matchDetails: 'Voir la rencontre',
    lastMinute: 'Minute du match',
    allIncidents: 'Buts, cartons, blessures et remplacements : chaque événement publié.',
    liveAction: 'Suivre le direct',
    bestScorer: 'Meilleur buteur',
    teamChampion: 'L’ÉQUIPE AU SOMMET.',
    mobileRounds: 'Choisir le tour',
    bracketScrollView: 'Vue tableau',
    bracketTabsView: 'Vue par tour',
    downloadPdf: 'Télécharger / Imprimer (PDF)',
  },
  en: {
    more: 'More',
    matches: 'Matches',
    light: 'Light mode',
    dark: 'Dark mode',
    theme: 'Switch theme',
    next: 'NEXT UP',
    noNext: 'The next fixture will be announced here.',
    matchDetails: 'Match details',
    lastMinute: 'Match minute',
    allIncidents: 'Goals, cards, injuries and substitutions: every published event.',
    liveAction: 'Follow live',
    bestScorer: 'Top scorer',
    teamChampion: 'THE TEAM AT THE TOP.',
    mobileRounds: 'Choose a round',
    bracketScrollView: 'Bracket view',
    bracketTabsView: 'Round tabs',
    downloadPdf: 'Download / Print (PDF)',
  },
  ar: {
    more: 'المزيد',
    matches: 'المباريات',
    light: 'الوضع الفاتح',
    dark: 'الوضع الداكن',
    theme: 'تغيير المظهر',
    next: 'الموعد القادم',
    noNext: 'سيتم الإعلان عن المباراة القادمة هنا.',
    matchDetails: 'تفاصيل المباراة',
    lastMinute: 'دقيقة المباراة',
    allIncidents: 'الأهداف والبطاقات والإصابات والتبديلات: كل حدث منشور.',
    liveAction: 'متابعة المباشر',
    bestScorer: 'أفضل هداف',
    teamChampion: 'الفريق في القمة.',
    mobileRounds: 'اختر الدور',
    bracketScrollView: 'عرض الجدول',
    bracketTabsView: 'عرض حسب الدور',
    downloadPdf: 'تحميل / طباعة (PDF)',
  },
};

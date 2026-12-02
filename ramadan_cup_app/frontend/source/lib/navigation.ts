/** Shared routes keep navigation, aliases and server-side 404s consistent. */
export const INSTITUT_CIEL_URL = 'https://institut-ciel.ma/';

/** Public primary navigation items (Règlement immediately beside Matchs, plus dedicated Live page). */
export const primaryRoutes = [
  ['/', 'home'],
  ['/tournoi', 'tournament'],
  ['/equipes', 'teams'],
  ['/matchs', 'matchesNav'],
  ['/reglement', 'rules'],
  ['/live', 'liveLink'],
  ['/goleador', 'scorers'],
  ['/recompenses', 'awards'],
  ['/histoire', 'ourStory'],
  ['/contact', 'contact'],
] as const;

export const adminSections = [
  'dashboard',
  'editions',
  'tournaments',
  'teams',
  'players',
  'schedule',
  'matches',
  'live',
  'results',
  'cards',
  'scorers',
  'awards',
  'rules',
  'history',
  'messages',
  'notifications',
  'admins',
  'settings',
  'audit',
] as const;

export type AdminSection = typeof adminSections[number];

export const routeAliases: Record<string, string> = {
  '/admin': '/administration',
  '/a-propos': '/histoire',
  '/notre-histoire': '/histoire',
  '/history': '/histoire',
  '/rules': '/reglement',
  '/reglement-interieur': '/reglement',
  '/matches': '/matchs',
};

export const publicRoutes = new Set<string>([
  ...primaryRoutes.map(([path]) => path),
  '/planning',
  '/direct',
  '/live',
  '/resultats',
  '/notifications',
]);

export function adminPath(section: string) {
  return section === 'dashboard' ? '/administration' : `/administration?section=${section}`;
}

export function historyAnchor(id: string) {
  return `edition-${encodeURIComponent(id).replace(/%/g, '_')}`;
}

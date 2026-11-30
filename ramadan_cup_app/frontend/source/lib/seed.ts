import type { Cup, Team, Match, Player } from './types';
import { defaultRules } from './rules-default';

const names = [
  ['Yassine', 'El Amrani'],
  ['Adam', 'Bennani'],
  ['Omar', 'Tazi'],
  ['Ilyas', 'Idrissi'],
  ['Anas', 'Alaoui'],
  ['Amine', 'Haddad'],
  ['Hamza', 'Naciri'],
  ['Rayan', 'Mansouri'],
];
const teamData = [
  ['atlas', 'Atlas FC', 'ATF', '#334ba2'],
  ['phoenix', 'Les Phénix', 'PHX', '#e86e4a'],
  ['tingis', 'Tingis Lions', 'TGL', '#0f8c7b'],
  ['etoile', 'Étoile CIEL', 'ETC', '#b38635'],
  ['ciel', 'CIEL United', 'CIU', '#35449b'],
  ['aigles', 'Les Aigles', 'AIG', '#a95675'],
  ['ocean', 'Ocean FC', 'OCF', '#3482a5'],
  ['espoir', 'Espoir CIEL', 'ESP', '#7463a3'],
];
const teams: Team[] = teamData.map(([id, name, short, color], i) => ({
  id,
  name,
  short,
  color,
  players: names.map(([firstName, lastName], j) => ({
    id: `${id}-p${j + 1}`,
    firstName: names[(j + i) % names.length][0],
    lastName,
    nickname: '',
    number: j + 1,
    role: j === 0 ? 'goalkeeper' : 'player',
  } as Player)),
}));

function match(
  id: string,
  round: number,
  position: number,
  home: string | null,
  away: string | null,
  date: string,
  extra: Partial<Match> = {}
): Match {
  return {
    id,
    round,
    position,
    home,
    away,
    sourceHome: null,
    sourceAway: null,
    date,
    venue: 'Terrain CIEL',
    status: 'scheduled',
    phase: '',
    liveMinute: null,
    bye: false,
    homeScore: null,
    awayScore: null,
    homePenalties: null,
    awayPenalties: null,
    events: [],
    validated: false,
    winnerId: null,
    ...extra,
  };
}

export const seedCup: Cup = {
  revision: 1,
  settings: {
    edition: '2026 / 2027',
    registrationOpen: '2026-11-01T00:00:00.000Z',
    registrationClose: '2027-02-20T22:59:00.000Z',
    registrationEnabled: false,
    demo: true,
    email: '',
    phone: '',
    address: { fr: 'Tanger, Maroc', en: 'Tangier, Morocco', ar: 'طنجة، المغرب' },
    intro: {
      fr: 'Depuis 2022, la Ramadan Cup réunit les stagiaires de l’Institut CIEL autour d’une même passion. Un tournoi, des rencontres et des souvenirs qui vont bien au-delà du terrain.',
      en: 'Since 2022, the Ramadan Cup has brought Institut CIEL students together through a shared passion. A tournament, new connections and memories that live beyond the pitch.',
      ar: 'منذ 2022، تجمع كأس رمضان متدربي معهد CIEL حول شغف مشترك. بطولة ومنافسات وذكريات تتجاوز حدود الملعب.',
    },
    history: ['2022', '2023', '2024', '2025', '2026 / 2027'].map((title, i) => ({
      id: `history-${i}`,
      title,
      image: '',
      champion: '',
      text:
        i === 0
          ? {
              fr: 'La première édition de la Ramadan Cup de l’Institut CIEL.',
              en: 'The first edition of the Institut CIEL Ramadan Cup.',
              ar: 'الدورة الأولى من كأس رمضان لمعهد CIEL.',
            }
          : i === 4
          ? {
              fr: 'Une nouvelle édition à suivre ensemble. Les informations seront publiées par l’organisation.',
              en: 'A new edition to follow together. Information will be published by the organisers.',
              ar: 'دورة جديدة نتابعها معاً. ستنشر اللجنة المنظمة المعلومات.',
            }
          : {
              fr: 'Les archives de cette édition seront complétées par l’organisation.',
              en: 'The organisers will complete the archives for this edition.',
              ar: 'ستكمل اللجنة المنظمة أرشيف هذه الدورة.',
            },
    })),
    rules: defaultRules,
  },
  teams,
  rounds: [
    { fr: 'Quarts de finale', en: 'Quarter-finals', ar: 'ربع النهائي' },
    { fr: 'Demi-finales', en: 'Semi-finals', ar: 'نصف النهائي' },
    { fr: 'Finale', en: 'Final', ar: 'النهائي' },
  ],
  matches: [
    match('q1', 0, 0, 'atlas', 'phoenix', '2027-03-06T17:00:00.000Z', {
      status: 'finished',
      homeScore: 3,
      awayScore: 1,
      validated: true,
      winnerId: 'atlas',
      events: [
        { playerId: 'atlas-p2', type: 'goal', minute: 12 },
        { playerId: 'phoenix-p3', type: 'goal', minute: 21 },
        { playerId: 'atlas-p2', type: 'goal', minute: 34 },
        { playerId: 'atlas-p4', type: 'goal', minute: 42 },
        { playerId: 'phoenix-p5', type: 'yellow', minute: 30 },
      ],
    }),
    match('q2', 0, 1, 'tingis', 'etoile', '2027-03-06T18:00:00.000Z', {
      status: 'finished',
      homeScore: 2,
      awayScore: 2,
      homePenalties: 4,
      awayPenalties: 3,
      validated: true,
      winnerId: 'tingis',
      events: [
        { playerId: 'tingis-p2', type: 'goal', minute: 8 },
        { playerId: 'etoile-p3', type: 'goal', minute: 17 },
        { playerId: 'tingis-p4', type: 'goal', minute: 35 },
        { playerId: 'etoile-p3', type: 'goal', minute: 46 },
        { playerId: 'etoile-p6', type: 'yellow', minute: 29 },
        { playerId: 'tingis-p5', type: 'yellow', minute: 31 },
      ],
    }),
    match('q3', 0, 2, 'ciel', 'aigles', '2027-03-07T17:00:00.000Z', {
      status: 'finished',
      homeScore: 2,
      awayScore: 0,
      validated: true,
      events: [
        { playerId: 'ciel-p2', type: 'goal', minute: 13 },
        { playerId: 'ciel-p2', type: 'goal', minute: 36 },
        { playerId: 'aigles-p4', type: 'red', minute: 39 },
      ],
    }),
    match('q4', 0, 3, 'ocean', 'espoir', '2027-03-08T17:00:00.000Z'),
    match('s1', 1, 0, 'atlas', 'tingis', '2027-03-10T17:00:00.000Z', { sourceHome: 'q1', sourceAway: 'q2' }),
    match('s2', 1, 1, null, null, '2027-03-10T18:00:00.000Z', { sourceHome: 'q3', sourceAway: 'q4' }),
    match('f1', 2, 0, null, null, '2027-03-13T17:00:00.000Z', { sourceHome: 's1', sourceAway: 's2' }),
  ],
  bracketPublished: true,
  awards: { goalkeeper: '', mvp: '', team: '', bestScorer: '' },
  editionsArchive: [],
};

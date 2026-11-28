// Sport: geen training met lessen of toestellen, wel sport. Padel, tennis, hardlopen of iets anders.
// Elke sport is een eigen training (training_tracks) met settings.sport = { n: naam, i: icoon, min: minuten }.
// Plannen op vaste dagen en losse keren op een datum; afvinken en inzet zoals bij de trainingen (training/program.js).
export const PROGRAM = {
  id: 'sport',
  kind: 'sport',
  sport: 'Sport',
  name: 'Sport',
  tagline: 'Padel, tennis of iets anders · vaste dagen en losse keren',
  minutes: 60,
  icon: '🏅',
};

// Snel kiezen bij "Sport toevoegen"; een eigen naam kan ook.
export const PRESETS = [
  { n: 'Padel', i: '🎾', min: 90 },
  { n: 'Tennis', i: '🎾', min: 60 },
  { n: 'Hardlopen', i: '🏃', min: 45 },
  { n: 'Fietsen', i: '🚴', min: 60 },
  { n: 'Zwemmen', i: '🏊', min: 45 },
  { n: 'Voetbal', i: '⚽', min: 90 },
  { n: 'Hockey', i: '🏑', min: 90 },
  { n: 'Wandelen', i: '🥾', min: 60 },
];
export const ICONS = ['🎾', '🏃', '🚴', '🏊', '⚽', '🏑', '🏐', '🏀', '🏸', '🥾', '⛳', '🧗', '⛷️', '🏅'];

// Sport van een training, met standaardwaarden.
export function sportOf(data) {
  const x = (data && data.settings && data.settings.sport) || {};
  return { n: x.n || PROGRAM.name, i: x.i || PROGRAM.icon, min: x.min || PROGRAM.minutes };
}
// Invoer opschonen: naam (max 30 tekens), icoon uit de lijst of een kort teken, 10–300 minuten.
export function cleanSport(x) {
  const n = String((x && x.n) || '').trim().replace(/\s+/g, ' ').slice(0, 30);
  if (!n) return null;
  const i = String((x && x.i) || '').trim().slice(0, 8) || PROGRAM.icon;
  const min = Math.min(300, Math.max(10, Math.round(+((x && x.min) || PROGRAM.minutes)) || PROGRAM.minutes));
  return { n, i, min };
}

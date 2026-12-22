// Vogelvrij (Perch, 999 Games) — bronnen: spelregels van Perch op Tabletopia en boardgamearena.com, 21 dec 2026.
// De punten per ronde houdt het spel zelf bij op het scorebord; hier komt die stand plus de telling na ronde 5.
import { tally } from './tally.js';
export default tally({
  id: 'vogelvrij', name: 'Vogelvrij', icon: '🪶', minPlayers: 2, maxPlayers: 5, minutes: 45, time: '30 tot 60 min',
  fields: [
    { key: 'board', label: 'Stand op het scorebord', hint: 'Na ronde 5', each: 1 },
    { key: 'goal', label: 'Geheime doelkaart', hint: 'De punten, als het gelukt is', each: 1 },
    { key: 'flock', label: 'Grootste groep op één plek', hint: '10 punten. Gelijk? Dan krijgt niemand ze', flag: 10, one: true },
    { key: 'creatures', label: 'Dieren die van jou zijn', hint: '3 punten per dier', each: 3 },
    { key: 'fountain', label: 'Vogels bij de fontein', hint: 'De punten samen; hoger is meer waard', each: 1 },
    { key: 'plaza', label: 'Vogels op het plein', hint: '1 punt per vogel', each: 1 },
  ],
  tie: 'Wie de grootste groep op één plek heeft, wint. Ook gelijk? Dan wie de meeste vogels bij de fontein heeft.',
  rules: [
    'Het spel duurt <b>5 rondes</b>. Na elke ronde tel je per plek wie de meeste vogels heeft, en wie daarna komt. Die punten hou je bij op het scorebord.',
    'Hebben spelers ergens evenveel vogels? Dan krijgen zij daar geen punten.',
    'Na ronde 5 komen erbij: je geheime doelkaart, <b>10</b> punten voor de grootste groep op één plek, <b>3</b> per dier dat van jou is, je vogels bij de fontein en <b>1</b> per vogel op het plein.',
    'De meeste punten wint. Gelijk? Dan telt de grootste groep op één plek, daarna de meeste vogels bij de fontein. Anders winnen jullie samen.',
  ],
});

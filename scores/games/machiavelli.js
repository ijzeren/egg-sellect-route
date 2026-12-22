// Machiavelli (Citadels) — bronnen: spelregels van Z-Man Games (zc01) en ultraboardgames.com/citadels, 21 dec 2026.
// Oude en nieuwe uitgave verschillen in wanneer een stad af is (8 of 7 gebouwen) en wie wint bij gelijk; daarom kies je dat zelf.
import { tally } from './tally.js';
export default tally({
  id: 'machiavelli', name: 'Machiavelli', icon: '🎭', minPlayers: 2, maxPlayers: 8, minutes: 45, time: '30 tot 60 min',
  fields: [
    { key: 'districts', label: 'Waarde van je gebouwen', hint: 'Alle bouwkosten samen', each: 1 },
    { key: 'colors', label: 'Alle vijf kleuren', hint: '3 punten', flag: 3 },
    { key: 'first', label: 'Als eerste je stad af', hint: '4 punten', flag: 4, one: true, not: 'full' },
    { key: 'full', label: 'Ook je stad af', hint: '2 punten', flag: 2, not: 'first' },
    { key: 'extra', label: 'Extra punten', hint: 'Van paarse gebouwen', each: 1 },
  ],
  tie: 'In oude spelregels wint dan wie de duurste gebouwen heeft, in nieuwe wie in de laatste ronde het hoogste karakter had.',
  rules: [
    'Tel de <b>bouwkosten</b> van al je gebouwen op.',
    'Heb je gebouwen in alle vijf kleuren? <b>3 punten</b> erbij.',
    'Had je als eerste je stad af? <b>4 punten</b>. Was hij later ook af? <b>2 punten</b>.',
    'Een stad is af met 8 gebouwen. In de nieuwe uitgave zijn het er 7 als je met 4 of meer speelt.',
    'Sommige paarse gebouwen geven extra punten. De meeste punten wint.',
  ],
});

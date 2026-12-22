// Wingspan — bron: spelregels van Stonemaier Games (Wingspan.pdf), 21 dec 2026.
import { tally } from './tally.js';
export default tally({
  id: 'wingspan', name: 'Wingspan', icon: '🐦', minPlayers: 2, maxPlayers: 5, minutes: 55, time: '40 tot 70 min',
  fields: [
    { key: 'birds', label: 'Vogels', hint: 'De punten op je vogelkaarten samen', each: 1 },
    { key: 'bonus', label: 'Bonuskaarten', hint: 'De punten samen', each: 1 },
    { key: 'goals', label: 'Doelen per ronde', hint: 'De punten op het doelenbord samen', each: 1 },
    { key: 'eggs', label: 'Eieren', hint: '1 punt per ei', each: 1 },
    { key: 'food', label: 'Voedsel op vogelkaarten', hint: '1 punt per fiche', each: 1 },
    { key: 'tucked', label: 'Kaarten onder vogels', hint: '1 punt per kaart', each: 1 },
    { key: 'extra', label: 'Andere punten', hint: 'Bijvoorbeeld nectar, van een uitbreiding', each: 1 },
  ],
  tie: 'Wie het meeste ongebruikte voedsel over heeft, wint.',
  rules: [
    'Tel de punten op je <b>vogelkaarten</b>, je <b>bonuskaarten</b> en de <b>doelen</b> per ronde.',
    'Elk ei, elk voedselfiche op een vogelkaart en elke kaart onder een vogel is <b>1 punt</b>.',
    'De meeste punten wint. Gelijk? Dan wint wie het meeste ongebruikte voedsel over heeft. Ook dat gelijk? Dan winnen jullie samen.',
  ],
});

// Dominion — bronnen: spelregels van Rio Grande Games (Dominion2E.pdf) en thegameroom.org (Nederlands), 21 dec 2026.
import { tally } from './tally.js';
export default tally({
  id: 'dominion', name: 'Dominion', icon: '👑', minPlayers: 2, maxPlayers: 6, minutes: 30,
  fields: [
    { key: 'estate', label: 'Landgoed', hint: '1 punt per kaart', each: 1 },
    { key: 'duchy', label: 'Hertogdom', hint: '3 punten per kaart', each: 3 },
    { key: 'province', label: 'Provincie', hint: '6 punten per kaart', each: 6 },
    { key: 'curse', label: 'Vloek', hint: '1 punt eraf per kaart', each: -1 },
    { key: 'extra', label: 'Andere punten', hint: 'Zoals Tuinen: 1 punt per 10 kaarten in je stapel', each: 1 },
  ],
  tie: 'Wie de minste beurten had, wint.',
  rules: [
    'Tel aan het eind alle kaarten die van jou zijn: Landgoed <b>1</b>, Hertogdom <b>3</b>, Provincie <b>6</b> en Vloek <b>-1</b>.',
    'Een Tuin is 1 punt per 10 kaarten in je hele stapel, naar beneden afgerond. Vul dat in bij <b>Andere punten</b>, net als punten van uitbreidingen.',
    'De meeste punten wint. Gelijk? Dan wint wie de minste beurten had. Ook dat gelijk? Dan winnen jullie samen.',
  ],
});

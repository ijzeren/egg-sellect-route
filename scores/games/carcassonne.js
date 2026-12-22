// Carcassonne — bronnen: ultraboardgames.com/carcassonne/nl en Wikipedia (21 dec 2026).
import { tally } from './tally.js';
export default tally({
  id: 'carcassonne', name: 'Carcassonne', icon: '🏰', minPlayers: 2, maxPlayers: 6, minutes: 35,
  fields: [
    { key: 'board', label: 'Stand op het scorebord', hint: 'Aan het einde van het spel', each: 1 },
    { key: 'open', label: 'Onaffe wegen, steden en kloosters', hint: '1 punt per tegel en per schild', each: 1 },
    { key: 'farms', label: 'Steden bij je boeren', hint: '3 punten per affe stad', each: 3 },
    { key: 'extra', label: 'Andere punten', hint: 'Bijvoorbeeld van een uitbreiding', each: 1 },
  ],
  rules: [
    'Tijdens het spel hou je de punten bij op het scorebord: affe weg <b>1</b> per tegel, affe stad <b>2</b> per tegel en per schild, klooster <b>9</b>.',
    'Aan het eind telt wat niet af is: <b>1</b> punt per tegel, en 1 per schild.',
    'Boeren krijgen <b>3 punten</b> voor elke affe stad aan hun weide. Alleen wie daar de meeste boeren heeft. Gelijk? Dan allebei.',
    'De meeste punten wint. Gelijk? Dan winnen jullie samen.',
    'Al alles op het scorebord geteld? Vul dan alleen het eerste vakje in.',
  ],
});

// De Zoektocht naar El Dorado — bron: Nederlandse handleiding van 999 Games (speelgoedvanhetjaar.nl), 21 dec 2026.
// Geen punten: van wie El Dorado haalt wint wie de meeste blokkades heeft. Wie het niet haalt, eindigt daaronder, samen.
import { tally } from './tally.js';
const blocks = v => /^\d+$/.test(String(v.blocks ?? '').trim()) ? +v.blocks : 0;
export default tally({
  id: 'eldorado', name: 'El Dorado', icon: '🗿', minPlayers: 2, maxPlayers: 4, minutes: 45,
  fields: [
    { key: 'arrived', label: 'El Dorado bereikt', hint: 'Voor het einde van de laatste ronde', flag: 1 },
    { key: 'blocks', label: 'Blokkades', hint: 'Hoeveel heb je er gepakt?', each: 1 },
  ],
  unit: ['blokkade', 'blokkades'],
  count: blocks,
  rank: v => v.arrived ? 1 + blocks(v) : 0,
  verify: (match, v) => match.players.some(p => v(p.id).arrived) ? '' : 'Wie heeft El Dorado bereikt?',
  tie: 'Wie de blokkade met het hoogste nummer heeft, wint. Heeft niemand een blokkade? Dan wint wie er het eerst was.',
  rules: [
    'Bereikt iemand El Dorado? Dan speel je de ronde nog uit.',
    'Is er maar één speler in El Dorado? Dan wint die.',
    'Zijn het er meer? Dan wint wie van hen de <b>meeste blokkades</b> heeft.',
    'Weer gelijk? Dan wint de blokkade met het <b>hoogste nummer</b>. Heeft niemand een blokkade, dan wint wie er het eerst was.',
  ],
});

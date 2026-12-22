// Catan — bron: ultraboardgames.com/catan/nl/spel-regels.php (21 dec 2026). Wie in de eigen beurt 10 punten heeft, wint.
import { tally } from './tally.js';
export default tally({
  id: 'catan', name: 'Catan', icon: '🐑', minPlayers: 2, maxPlayers: 6, minutes: 75,
  fields: [
    { key: 'villages', label: 'Dorpen', hint: '1 punt per dorp', each: 1 },
    { key: 'cities', label: 'Steden', hint: '2 punten per stad', each: 2 },
    { key: 'road', label: 'Langste handelsroute', hint: '2 punten', flag: 2, one: true },
    { key: 'army', label: 'Grootste riddermacht', hint: '2 punten', flag: 2, one: true },
    { key: 'cards', label: 'Overwinningspunten op kaarten', hint: '1 punt per kaart', each: 1 },
    { key: 'extra', label: 'Andere punten', hint: 'Bijvoorbeeld van een uitbreiding', each: 1 },
  ],
  tie: 'Wie in de eigen beurt 10 punten had, wint.',
  rules: [
    'Een dorp is <b>1 punt</b>, een stad <b>2 punten</b>.',
    'De langste handelsroute en de grootste riddermacht zijn elk <b>2 punten</b>.',
    'Elke overwinningspuntkaart is <b>1 punt</b>.',
    'Wie in de eigen beurt <b>10 punten</b> heeft, wint meteen. Tel daarna iedereen, ook de anderen.',
    'Met 5 of 6 spelers heb je de uitbreiding nodig.',
  ],
});

// Agricola — puntentabel: ultraboardgames.com/agricola/scoring.php en spielezar.ch (spelregels, Duits), 21 dec 2026.
import { tally } from './tally.js';
export default tally({
  id: 'agricola', name: 'Agricola', icon: '🐄', minPlayers: 2, maxPlayers: 5, minutes: 90, time: '30 min per speler',
  fields: [
    { key: 'fields', group: 'Land', label: 'Akkers', table: [-1, -1, 1, 2, 3, 4] },
    { key: 'pastures', group: 'Land', label: 'Weiden', table: [-1, 1, 2, 3, 4] },
    { key: 'unused', group: 'Land', label: 'Lege plekken op je erf', hint: '1 punt eraf per plek', each: -1 },
    { key: 'stables', group: 'Land', label: 'Stallen binnen een hek', hint: '1 punt per stal', each: 1 },
    { key: 'grain', group: 'Oogst', label: 'Graan', hint: 'Ook wat nog op de akker ligt', table: [-1, 1, 1, 1, 2, 2, 3, 3, 4] },
    { key: 'veg', group: 'Oogst', label: 'Groente', hint: 'Ook wat nog op de akker ligt', table: [-1, 1, 2, 3, 4] },
    { key: 'sheep', group: 'Dieren', label: 'Schapen', table: [-1, 1, 1, 1, 2, 2, 3, 3, 4] },
    { key: 'boar', group: 'Dieren', label: 'Wilde zwijnen', table: [-1, 1, 1, 2, 2, 3, 3, 4] },
    { key: 'cattle', group: 'Dieren', label: 'Runderen', table: [-1, 1, 2, 2, 3, 3, 4] },
    { key: 'clay', group: 'Huis en gezin', label: 'Lemen kamers', hint: '1 punt per kamer', each: 1 },
    { key: 'stone', group: 'Huis en gezin', label: 'Stenen kamers', hint: '2 punten per kamer', each: 2 },
    { key: 'people', group: 'Huis en gezin', label: 'Gezinsleden', hint: '3 punten per persoon', table: [0, 3, 6, 9, 12, 15] },
    { key: 'cards', group: 'Kaarten', label: 'Punten op kaarten', hint: 'Met bonuspunten', each: 1 },
    { key: 'begging', group: 'Kaarten', label: 'Bedelkaarten', hint: '3 punten eraf per kaart', each: -3 },
  ],
  verify: (match, v) => { const miss = match.players.filter(p => !(+v(p.id).people >= 2)); return miss.length ? `Hoeveel gezinsleden heeft ${miss.map(p => p.name).join(', ')}? Je hebt er altijd minstens 2.` : ''; },
  tie: 'Kijk in je spelregels wie er dan wint.',
  rules: [
    'Je vult aantallen in; de app rekent de punten uit. Heb je iets niet, zoals schapen of graan, dan gaat er <b>1 punt</b> af.',
    'Akkers: 0 of 1 is -1, daarna 2 = 1, 3 = 2, 4 = 3, 5 of meer = 4 punten.',
    'Weiden en groente: 1 punt per stuk, hoogstens 4.',
    'Graan en schapen: 1 tot 3 = 1, 4 of 5 = 2, 6 of 7 = 3, 8 of meer = 4 punten.',
    'Wilde zwijnen: 1 of 2 = 1, 3 of 4 = 2, 5 of 6 = 3, 7 of meer = 4 punten.',
    'Runderen: 1 = 1, 2 of 3 = 2, 4 of 5 = 3, 6 of meer = 4 punten.',
    'Een lege plek is -1, een stal binnen een hek 1, een lemen kamer 1, een stenen kamer 2, een gezinslid 3 en een bedelkaart -3.',
    'Dit is de telling van het gewone spel, niet van de familie-editie.',
  ],
});

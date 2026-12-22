// Yahtzee — scorekaart per speler (kind: 'sheet', zie scores/games/index.js).
//
// Basis: het Nederlandse regelblad van Hasbro (consumercare.hasbro.com/api/download/00950_nl-be, 21 dec 2026):
// - Elke beurt vul je één leeg vakje in of je streept er een weg (0). Hoogste totaal wint.
// - Bovenste deel: som van de stenen met die waarde. 63 of meer: 35 bonuspunten.
// - Three of a kind, Carré en Kans: alle ogen. Full house 25, kleine straat 30, grote straat 40, Yahtzee 50.
// Huisregels van Marien (22 dec 2026), in plaats van de 100 extra per volgende Yahtzee:
// - Yahtzee kan vaker: het vakje is 0, 50, 100, 150 of 200. Een volgende Yahtzee kost ook een beurt, er blijft dan dus een
//   ander vakje leeg.
// - Het spel stopt in de ronde waarin iemand geen leeg vakje meer heeft. Iedereen heeft dan even vaak gegooid.
// Gelijk totaal staat niet in de regels: dan winnen ze samen.
//
// Opslag: match.rounds = [{ scores: { <speler>: { <vakje>: punten } } }]; 0 = weggestreept
const dice = n => [1, 2, 3, 4, 5].map(k => k * n);
const SUM = Array.from({ length: 26 }, (_, i) => i + 5);
export const UPPER = [['ones', 'Enen', 1], ['twos', 'Tweeën', 2], ['threes', 'Drieën', 3], ['fours', 'Vieren', 4], ['fives', 'Vijven', 5], ['sixes', 'Zessen', 6]]
  .map(([id, name, n]) => ({ id, name, about: `Alle ${name.toLowerCase()} opgeteld`, values: dice(n) }));
export const LOWER = [
  { id: 'three', name: 'Three of a kind', about: '3 gelijke: alle ogen opgeteld', values: SUM },
  { id: 'four', name: 'Carré', about: '4 gelijke: alle ogen opgeteld', values: SUM },
  { id: 'full', name: 'Full house', about: '3 gelijke en 2 gelijke', values: [25] },
  { id: 'small', name: 'Kleine straat', about: '4 op een rij', values: [30] },
  { id: 'large', name: 'Grote straat', about: '5 op een rij', values: [40] },
  { id: 'yahtzee', name: 'Yahtzee', about: '5 gelijke. Nog een keer? Dan telt er 50 bij, tot 200', values: [50, 100, 150, 200] },
  { id: 'chance', name: 'Kans', about: 'Alle ogen opgeteld', values: SUM },
];
const BOXES = [...UPPER, ...LOWER];
export const BONUS_FROM = 63, BONUS = 35;

const card = match => { const r = match.rounds[0] || {}; return { scores: r.scores || {} }; };
const own = (match, player) => card(match).scores[player] || {};
const filled = (match, player) => Object.keys(own(match, player)).length;
const full = (match, player) => filled(match, player) === BOXES.length;
// Beurten = ingevulde vakjes, plus één voor elke volgende Yahtzee
const turns = (match, player) => filled(match, player) + Math.max(0, (own(match, player).yahtzee || 0) / 50 - 1);
const fewest = match => Math.min(...match.players.map(p => turns(match, p.id)));
export function totals(match, player) {
  const s = own(match, player), sum = list => list.reduce((n, b) => n + (s[b.id] || 0), 0);
  const upper = sum(UPPER), bonus = upper >= BONUS_FROM ? BONUS : 0, lower = sum(LOWER);
  return { upper, bonus, lower, total: upper + bonus + lower };
}

export default {
  id: 'yahtzee',
  kind: 'sheet',
  name: 'Yahtzee',
  icon: '🎲',
  minPlayers: 2,
  maxPlayers: 10,
  minutes: 30,
  rounds: BOXES.length,
  rules: [
    'Elke beurt gooi je maximaal drie keer en vul je één vakje in. Past er niets? Dan <b>streep je een vakje weg</b>: dat is 0 punten.',
    'Bovenste deel: tel de stenen met dat getal op. Heb je daar samen <b>63 of meer</b>, dan krijg je <b>35</b> punten extra.',
    'Three of a kind, Carré en Kans: tel <b>alle</b> ogen op.',
    'Full house is <b>25</b>, kleine straat <b>30</b>, grote straat <b>40</b> en Yahtzee <b>50</b>.',
    'Yahtzee kun je vaker gooien: elke volgende is weer <b>50</b> erbij, tot <b>200</b>. Dat kost ook een beurt. Heb je Yahtzee weggestreept, dan blijft het 0.',
    'Heeft iemand geen leeg vakje meer? Dan maken jullie de <b>ronde</b> nog af, zodat iedereen even vaak gooit. Dan is het spel klaar.',
    'De meeste punten wint. Gelijk? Dan winnen jullie samen.',
  ],
  tieText: '',
  standing(match) {
    const list = match.players.map(p => ({ player: p, total: totals(match, p.id).total })).sort((a, b) => b.total - a.total);
    list.forEach((x, i) => { const q = list[i - 1]; x.place = q && q.total === x.total ? q.place : i + 1; });
    return list;
  },
  // Klaar: iemand is vol en iedereen heeft minstens zo vaak gegooid
  done(match) { const f = match.players.filter(p => full(match, p.id)); return f.length > 0 && fewest(match) >= Math.min(...f.map(p => turns(match, p.id))); },
  progress: match => match.players.some(p => full(match, p.id)) ? 'Laatste ronde' : `Beurt ${fewest(match) + 1}`,
  turns,
  // Wie is aan de beurt: wie de minste beurten heeft gehad, in de volgorde van de spelers.
  next: match => match.players.reduce((a, p) => (turns(match, p.id) < turns(match, a.id) ? p : a)).id,
  value: (match, player, box) => own(match, player)[box] ?? null,
  // Vakje invullen of leegmaken (null) → nieuwe rounds. 0 = wegstrepen, dat mag overal.
  fill(match, player, box, value) {
    const b = BOXES.find(x => x.id === box);
    if (!b || (value !== null && value !== 0 && !b.values.includes(value))) throw new Error('Dit kan niet in dit vakje.');
    const c = card(match), s = { ...own(match, player) };
    if (value === null) delete s[box]; else s[box] = value;
    return [{ scores: { ...c.scores, [player]: s } }];
  },
  boxName: box => BOXES.find(b => b.id === box).name,
  // Scorekaart van één speler. open = vakje dat je nu invult. Knoppen: data-a="box" data-b, "fill" data-v, "clear"
  sheet(match, player, open, esc) {
    const s = own(match, player), t = totals(match, player), left = BONUS_FROM - t.upper;
    const row = b => {
      const v = s[b.id], on = open === b.id;
      return `<div class="cell stack box"><button class="line" data-a="box" data-b="${b.id}" aria-expanded="${on}"><span class="tx"><span class="tt">${esc(b.name)}</span>${on || v == null ? `<span class="st">${esc(b.about)}</span>` : ''}</span><span class="pts">${v == null ? '–' : v || '<span aria-label="weggestreept">✕</span>'}</span></button>
        ${on ? `<div class="opts" role="group" aria-label="Punten voor ${esc(b.name)}">${b.values.map(x => `<button data-a="fill" data-v="${x}" aria-pressed="${v === x}">${x}</button>`).join('')}</div>${v === 0 ? '' : '<button class="btn gray" data-a="fill" data-v="0">Wegstrepen (0 punten)</button>'}${v != null ? '<button class="link" data-a="clear">Maak dit vakje leeg</button>' : ''}` : ''}</div>`;
    };
    const line = (name, pts, st = '') => `<div class="cell"><span class="tx"><span class="tt">${name}</span>${st ? `<span class="st">${st}</span>` : ''}</span><span class="pts">${pts}</span></div>`;
    return `<section class="sec"><h2 class="sec-h">Bovenste deel</h2><div class="grp">${UPPER.map(row).join('')}${line('Bonus', t.bonus, t.bonus ? '' : `Vanaf ${BONUS_FROM} punten, nog ${left}`)}</div></section>
      <section class="sec"><h2 class="sec-h">Onderste deel</h2><div class="grp">${LOWER.map(row).join('')}</div></section>
      <section class="sec"><div class="grp">${line('Boven', t.upper + t.bonus)}${line('Onder', t.lower)}${line('<b>Totaal</b>', `<b>${t.total}</b>`)}</div></section>`;
  },
};

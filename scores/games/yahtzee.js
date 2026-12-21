// Yahtzee — scorekaart per speler (kind: 'sheet', zie scores/games/index.js).
//
// Regels uit het Nederlandse regelblad van Hasbro (consumercare.hasbro.com/api/download/00950_nl-be, 21 dec 2026):
// - 13 beurten; elke beurt vul je één leeg vakje in, desnoods met 0. Hoogste totaal wint.
// - Bovenste deel: som van de stenen met die waarde. 63 of meer: 35 bonuspunten.
// - Three of a kind, Carré en Kans: alle ogen. Full house 25, kleine straat 30, grote straat 40, Yahtzee 50.
// - Nog een Yahtzee terwijl er 50 in het vakje Yahtzee staat: 100 punten extra, en daarnaast vul je gewoon een ander
//   vakje in. Staat er een 0, dan geen 100 extra.
// Gelijk totaal staat niet in de regels: dan winnen ze samen.
//
// Opslag: match.rounds = [{ scores: { <speler>: { <vakje>: punten } }, extra: { <speler>: aantal } }]
const dice = n => [0, 1, 2, 3, 4, 5].map(k => k * n);
const SUM = [0, ...Array.from({ length: 26 }, (_, i) => i + 5)];
export const UPPER = [['ones', 'Enen', 1], ['twos', 'Tweeën', 2], ['threes', 'Drieën', 3], ['fours', 'Vieren', 4], ['fives', 'Vijven', 5], ['sixes', 'Zessen', 6]]
  .map(([id, name, n]) => ({ id, name, about: `Alle ${name.toLowerCase()} opgeteld`, values: dice(n) }));
export const LOWER = [
  { id: 'three', name: 'Three of a kind', about: '3 gelijke: alle ogen opgeteld', values: SUM },
  { id: 'four', name: 'Carré', about: '4 gelijke: alle ogen opgeteld', values: SUM },
  { id: 'full', name: 'Full house', about: '3 gelijke en 2 gelijke', values: [0, 25] },
  { id: 'small', name: 'Kleine straat', about: '4 op een rij', values: [0, 30] },
  { id: 'large', name: 'Grote straat', about: '5 op een rij', values: [0, 40] },
  { id: 'yahtzee', name: 'Yahtzee', about: '5 gelijke', values: [0, 50] },
  { id: 'chance', name: 'Kans', about: 'Alle ogen opgeteld', values: SUM.slice(1) },
];
const BOXES = [...UPPER, ...LOWER];
export const BONUS_FROM = 63, BONUS = 35, EXTRA = 100;

const card = match => { const r = match.rounds[0] || {}; return { scores: r.scores || {}, extra: r.extra || {} }; };
const own = (match, player) => card(match).scores[player] || {};
const filled = (match, player) => Object.keys(own(match, player)).length;
export function totals(match, player) {
  const s = own(match, player), sum = list => list.reduce((n, b) => n + (s[b.id] || 0), 0);
  const upper = sum(UPPER), bonus = upper >= BONUS_FROM ? BONUS : 0, extra = (s.yahtzee === 50 ? card(match).extra[player] || 0 : 0) * EXTRA, lower = sum(LOWER) + extra;
  return { upper, bonus, extra, lower, total: upper + bonus + lower };
}

export default {
  id: 'yahtzee',
  kind: 'sheet',
  name: 'Yahtzee',
  icon: '🎲',
  minPlayers: 2,
  maxPlayers: 10,
  rounds: BOXES.length,
  rules: [
    'Je hebt 13 beurten. Elke beurt gooi je maximaal drie keer en vul je één vakje in. Past er niets? Dan vul je ergens een 0 in.',
    'Bovenste deel: tel de stenen met dat getal op. Heb je daar samen <b>63 of meer</b>, dan krijg je <b>35</b> punten extra.',
    'Three of a kind, Carré en Kans: tel <b>alle</b> ogen op.',
    'Full house is <b>25</b>, kleine straat <b>30</b>, grote straat <b>40</b> en Yahtzee <b>50</b>.',
    'Gooi je nog een Yahtzee en heb je al 50 bij Yahtzee? Dan krijg je <b>100</b> punten extra. Je vult daarnaast ook gewoon een ander vakje in.',
    'De meeste punten wint. Gelijk? Dan winnen jullie samen.',
  ],
  tieText: '',
  standing(match) {
    const list = match.players.map(p => ({ player: p, total: totals(match, p.id).total })).sort((a, b) => b.total - a.total);
    list.forEach((x, i) => { const q = list[i - 1]; x.place = q && q.total === x.total ? q.place : i + 1; });
    return list;
  },
  done: match => match.players.every(p => filled(match, p.id) === BOXES.length),
  progress: match => `Beurt ${Math.min(BOXES.length, Math.min(...match.players.map(p => filled(match, p.id))) + 1)} van ${BOXES.length}`,
  // Wie is aan de beurt: wie de minste vakjes heeft ingevuld, in de volgorde van de spelers.
  next: match => match.players.reduce((a, p) => (filled(match, p.id) < filled(match, a.id) ? p : a)).id,
  value: (match, player, box) => own(match, player)[box] ?? null,
  // Vakje invullen of leegmaken (null) → nieuwe rounds. Zonder 50 bij Yahtzee geen extra Yahtzee's.
  fill(match, player, box, value) {
    const b = BOXES.find(x => x.id === box);
    if (!b || (value !== null && !b.values.includes(value))) throw new Error('Dit kan niet in dit vakje.');
    const c = card(match), s = { ...own(match, player) }, extra = { ...c.extra };
    if (value === null) delete s[box]; else s[box] = value;
    if (s.yahtzee !== 50) delete extra[player];
    return [{ scores: { ...c.scores, [player]: s }, extra }];
  },
  addExtra(match, player, n) {
    const c = card(match), now = c.extra[player] || 0;
    return [{ scores: c.scores, extra: { ...c.extra, [player]: own(match, player).yahtzee === 50 ? Math.min(12, Math.max(0, now + n)) : 0 } }];
  },
  boxName: box => BOXES.find(b => b.id === box).name,
  // Scorekaart van één speler. open = vakje dat je nu invult. Knoppen: data-a="box" data-b, "fill" data-v, "clear", "extra" data-v
  sheet(match, player, open, esc) {
    const s = own(match, player), t = totals(match, player), left = BONUS_FROM - t.upper;
    const row = b => {
      const v = s[b.id], on = open === b.id;
      return `<div class="cell stack box"><button class="line" data-a="box" data-b="${b.id}" aria-expanded="${on}"><span class="tx"><span class="tt">${esc(b.name)}</span>${on || v == null ? `<span class="st">${esc(b.about)}</span>` : ''}</span><span class="pts">${v == null ? '–' : v}</span></button>
        ${on ? `<div class="opts" role="group" aria-label="Punten voor ${esc(b.name)}">${b.values.map(x => `<button data-a="fill" data-v="${x}" aria-pressed="${v === x}">${x}</button>`).join('')}</div>${v != null ? '<button class="link" data-a="clear">Maak dit vakje leeg</button>' : ''}` : ''}</div>`;
    };
    const line = (name, pts, st = '') => `<div class="cell"><span class="tx"><span class="tt">${name}</span>${st ? `<span class="st">${st}</span>` : ''}</span><span class="pts">${pts}</span></div>`;
    const n = card(match).extra[player] || 0;
    const extra = s.yahtzee === 50 ? `<div class="cell"><span class="tx"><span class="tt">Extra Yahtzee</span><span class="st">${n ? `${n} × 100 punten` : '100 punten per keer'}</span></span><span class="step"><button data-a="extra" data-v="-1" aria-label="Eén extra Yahtzee minder" ${n ? '' : 'disabled'}>−</button><button data-a="extra" data-v="1" aria-label="Eén extra Yahtzee erbij">＋</button></span></div>` : '';
    return `<section class="sec"><h2 class="sec-h">Bovenste deel</h2><div class="grp">${UPPER.map(row).join('')}${line('Bonus', t.bonus, t.bonus ? '' : `Vanaf ${BONUS_FROM} punten, nog ${left}`)}</div></section>
      <section class="sec"><h2 class="sec-h">Onderste deel</h2><div class="grp">${LOWER.map(row).join('')}${extra}</div></section>
      <section class="sec"><div class="grp">${line('Boven', t.upper + t.bonus)}${line('Onder', t.lower)}${line('<b>Totaal</b>', `<b>${t.total}</b>`)}</div></section>`;
  },
};

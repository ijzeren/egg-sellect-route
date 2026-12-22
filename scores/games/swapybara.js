// Swapybara (999 Games) — puntentelling. Elk spel in scores/games/ heeft dezelfde vorm, zie scores/games/index.js.
//
// Regels zoals beschreven op 999games.nl en in de reviews van brdgmz.nl, speloptafel.nl, beyondgaming.be en
// coolesuggesties.nl (het regelboekje zelf staat niet online; geraadpleegd 21 dec 2026):
// - 4 tot 8 spelers (zo staat het op de doos). 3 rondes van 3 beurten.
// - Er is één kaart van elke waarde: -1 t/m 6. Je krijgt de waarde van je kaart als punten.
// - Eindig je twee rondes achter elkaar met de 6, dan krijg je de tweede keer -1 in plaats van 6.
// - Eindig je twee rondes achter elkaar met de -1, dan krijg je de tweede keer 6 in plaats van -1.
//   Daarna gaat het fiche terug: een derde keer op rij telt weer gewoon.
// - Wie aan het eind de 0 heeft, ruilt verplicht met iemand naar keuze. Die krijgt 0 punten en is de volgende ronde
//   beschermd tegen de 0. We vullen dus de kaart in ná die ruil.
// - Eindig je met de 1, dan kies je de volgende ronde zelf je startkaart.
// - Meeste punten wint. Gelijk? Dan de hoogste kaart in de laatste ronde.
export const CARDS = [-1, 0, 1, 2, 3, 4, 5, 6];
const ROUNDS = 3;

// Punten per ronde: [{ <speler>: { card, points, twist } }]. twist = de omgekeerde telling (6 → -1, -1 → 6).
export function scoreRounds(match) {
  const out = [];
  for (const r of match.rounds) {
    const prev = out[out.length - 1], row = {};
    for (const p of match.players) {
      const card = r.cards[p.id]; if (card == null) continue;
      const before = prev && prev[p.id], twist = (card === 6 || card === -1) && !!before && before.card === card && !before.twist;
      row[p.id] = { card, twist, points: twist ? (card === 6 ? -1 : 6) : card };
    }
    out.push(row);
  }
  return out;
}

export default {
  id: 'swapybara',
  kind: 'rounds',
  name: 'Swapybara',
  icon: '🦫',
  minPlayers: 4,
  maxPlayers: 8,
  minutes: 20,
  rounds: ROUNDS,
  rules: [
    'Drie rondes. Je krijgt de punten van de kaart waarmee je eindigt: -1 tot en met 6.',
    'Twee rondes achter elkaar de <b>6</b>? Dan krijg je de tweede keer <b>-1</b>.',
    'Twee rondes achter elkaar de <b>-1</b>? Dan krijg je de tweede keer <b>6</b>.',
    'Heb je aan het eind de <b>0</b>? Dan ruil je eerst met iemand naar keuze. Vul de kaarten in ná die ruil.',
    'Meeste punten wint. Gelijk? Dan wint de hoogste kaart in de laatste ronde.',
  ],
  tieText: 'Gelijk aantal punten: de hoogste kaart in de laatste ronde wint.',
  // Totaal en plaats per speler, beste eerst. place telt gelijke stand als dezelfde plaats.
  standing(match) {
    const rows = scoreRounds(match), last = rows[rows.length - 1] || {};
    const list = match.players.map(p => ({ player: p, total: rows.reduce((s, r) => s + (r[p.id] ? r[p.id].points : 0), 0), tie: last[p.id] ? last[p.id].card : -9 }));
    list.sort((a, b) => b.total - a.total || b.tie - a.tie);
    list.forEach((x, i) => { const q = list[i - 1]; x.place = q && q.total === x.total && q.tie === x.tie ? q.place : i + 1; });
    return list;
  },
  done: match => match.rounds.length >= ROUNDS,
  progress: match => `Ronde ${Math.min(match.rounds.length + 1, ROUNDS)} van ${ROUNDS}`,
  // Cellen voor de tabel: per ronde per speler { text, note }
  table: match => scoreRounds(match).map(r => Object.fromEntries(Object.entries(r).map(([id, c]) => [id, { text: String(c.points), note: c.twist ? `kaart ${c.card}` : '' }]))),
  // Een ronde invullen
  emptyRound: () => ({ cards: {} }),
  // Kaart kiezen: van elke waarde is er één, dus een ander met dezelfde kaart raakt hem kwijt. Nog een keer tikken = leeg.
  pick(round, player, value) {
    const cards = { ...round.cards };
    if (cards[player] === value) { delete cards[player]; return { cards }; }
    for (const k of Object.keys(cards)) if (cards[k] === value) delete cards[k];
    cards[player] = value;
    return { cards };
  },
  // Lege tekst = goed; anders wat er nog mist
  check(match, round) {
    const miss = match.players.filter(p => round.cards[p.id] == null);
    return miss.length ? `Kies nog een kaart voor ${miss.map(p => p.name).join(', ')}.` : '';
  },
  // Invulscherm van één ronde (knoppen: data-a="pick" data-p=speler data-v=waarde)
  input: (match, round, esc) => `<div class="grp">${match.players.map(p => `<div class="cell stack"><span class="tt">${esc(p.name)}</span><div class="cards" role="group" aria-label="Kaart van ${esc(p.name)}">${CARDS.map(v => {
    const mine = round.cards[p.id] === v, used = !mine && Object.values(round.cards).includes(v);
    return `<button data-a="pick" data-p="${esc(p.id)}" data-v="${v}" aria-pressed="${mine}" class="${used ? 'used' : ''}">${v}</button>`;
  }).join('')}</div></div>`).join('')}</div>`,
  inputHelp: 'Met welke kaart eindigt iedereen? Vul de kaart in ná de ruil met de 0. De app houdt zelf rekening met twee keer de 6 of de -1.',
  // Waar je op moet letten in de volgende ronde
  reminders(match) {
    const rows = scoreRounds(match), r = rows[rows.length - 1], out = [];
    if (!r || rows.length >= ROUNDS) return out;
    for (const p of match.players) {
      const c = r[p.id]; if (!c) continue;
      if (c.card === 6 && !c.twist) out.push(`${p.name} heeft het fiche van de 6: nog een keer de 6 is -1 punt.`);
      if (c.card === -1 && !c.twist) out.push(`${p.name} heeft het fiche van de -1: nog een keer de -1 is 6 punten.`);
      if (c.card === 0) out.push(`${p.name} is deze ronde beschermd tegen de 0.`);
      if (c.card === 1) out.push(`${p.name} kiest zelf een startkaart.`);
    }
    return out;
  },
};

// Bokken Schieten (999 Games) — per ronde de limiet van de heuvel en hoeveel geiten ieder heeft (kind: 'rounds').
//
// Regels zoals beschreven op 999games.nl, brdgmz.nl, bordspeler.eu en snelspel.nl (geraadpleegd 21 dec 2026):
// - 3 tot 6 spelers, 8 slagen. Na 4 slagen is de heuvel af: vier heuvelkaarten van 1 t/m 8 samen zijn de limiet.
// - Eén ronde: de meeste geiten zonder boven de limiet te komen wint. Gelijk = samen gewonnen.
// - Meer rondes (variant): boven de limiet 0 punten, anders een punt per geit. Geen enkele slag gewonnen: het getal bij de
//   houten geit (de eerste heuvelkaart). Hoogste totaal wint. Hoeveel rondes spreek je zelf af (hier hoogstens 6).
//   Bij één ronde bestaat die troostregel niet: geen slag is dan gewoon 0.
//
// Opslag per ronde: { limit, first, goats: { <speler>: aantal }, none: { <speler>: true } }. Wat je typt is tekst tot check().
const MAX = 6;
const int = v => /^\d{1,2}$/.test(String(v ?? '').trim()) ? +v : null;

function cell(match, r, id) {
  if (r.none[id]) return match.rounds.length > 1 ? { points: int(r.first) || 0, note: 'geen slag' } : { points: 0, note: 'geen slag' };
  const n = int(r.goats[id]);
  if (n == null) return null;
  return n > int(r.limit) ? { points: 0, note: `${n}, te veel` } : { points: n, note: '' };
}
const num = (key, label, value) => `<input class="numin" data-k="${key}" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="${label}" value="${value}" placeholder="–">`;

export default {
  id: 'bokkenschieten',
  kind: 'rounds',
  name: 'Bokken Schieten',
  icon: '🐐',
  minPlayers: 3,
  maxPlayers: 6,
  rounds: MAX,
  open: true, // aantal rondes ligt niet vast: afronden doe je zelf
  length: '1 tot 6 rondes',
  rules: [
    'Een ronde duurt acht slagen. Na vier slagen is de heuvel af: de vier heuvelkaarten samen zijn de <b>limiet</b>.',
    'Tel na acht slagen de geiten op de kaarten die je hebt gewonnen. Elke geit is <b>1 punt</b>.',
    'Heb je meer geiten dan de limiet? Dan krijg je <b>0</b> punten. Precies de limiet is goed.',
    'Speel je meer rondes en win je geen enkele slag? Dan krijg je het getal bij de <b>houten geit</b>. Speel je één ronde, dan is geen slag gewoon 0.',
    'De meeste punten wint. Gelijk? Dan winnen jullie samen. Heeft niemand punten, dan wint niemand.',
  ],
  tieText: '',
  standing(match) {
    const list = match.players.map(p => ({ player: p, total: match.rounds.reduce((s, r) => s + ((cell(match, r, p.id) || {}).points || 0), 0) })).sort((a, b) => b.total - a.total);
    list.forEach((x, i) => { const q = list[i - 1]; x.place = q && q.total === x.total ? q.place : i + 1; });
    if (list.every(x => x.total === 0)) list.forEach(x => { x.place = 2; }); // niemand wint
    return list;
  },
  done: match => match.rounds.length >= MAX,
  progress: match => `Ronde ${Math.min(match.rounds.length + 1, MAX)}`,
  table: match => match.rounds.map(r => Object.fromEntries(match.players.map(p => [p.id, cell(match, r, p.id)]).filter(x => x[1]).map(([id, c]) => [id, { text: String(c.points), note: c.note }]))),
  emptyRound: () => ({ limit: '', first: '', goats: {}, none: {} }),
  // Knoppen: 'first' = getal bij de houten geit; een speler = geen slag aan/uit
  pick(round, player, value) {
    if (player === 'first') return { ...round, first: round.first === value ? '' : value };
    const none = { ...round.none }; if (none[player]) delete none[player]; else none[player] = true;
    return { ...round, none };
  },
  // Getypt: 'limit' of een speler
  set: (round, key, value) => key === 'limit' ? { ...round, limit: value } : { ...round, goats: { ...round.goats, [key]: value } },
  check(match, round) {
    const l = int(round.limit);
    if (l == null || l < 4 || l > 32) return 'Vul de limiet van de heuvel in: 4 tot en met 32.';
    const miss = match.players.filter(p => !round.none[p.id] && !(int(round.goats[p.id]) > 0));
    if (miss.length) return `Hoeveel geiten heeft ${miss.map(p => p.name).join(', ')}? Of kies Geen slag.`;
    if (match.players.every(p => round.none[p.id])) return 'Iemand moet een slag gewonnen hebben.';
    if (match.players.some(p => round.none[p.id]) && !round.first) return 'Kies het getal bij de houten geit.';
    return '';
  },
  input: (match, round, esc) => `<div class="grp"><div class="cell"><span class="tx"><span class="tt">Limiet van de heuvel</span><span class="st">De vier heuvelkaarten samen</span></span>${num('limit', 'Limiet van de heuvel', esc(round.limit))}</div></div>
    <section class="sec"><h2 class="sec-h">Geiten</h2><div class="grp">${match.players.map(p => `<div class="cell"><span class="tx"><span class="tt">${esc(p.name)}</span></span><button class="chip" data-a="pick" data-p="${esc(p.id)}" data-v="1" aria-pressed="${!!round.none[p.id]}">Geen slag</button>${round.none[p.id] ? '<span class="numin" aria-hidden="true"></span>' : num(esc(p.id), `Geiten van ${esc(p.name)}`, esc(round.goats[p.id] ?? ''))}</div>`).join('')}</div></section>
    ${Object.keys(round.none).length ? `<section class="sec"><h2 class="sec-h">Getal bij de houten geit</h2><div class="cards">${[1, 2, 3, 4, 5, 6, 7, 8].map(v => `<button data-a="pick" data-p="first" data-v="${v}" aria-pressed="${round.first === v}">${v}</button>`).join('')}</div></section>` : ''}`,
  inputHelp: 'Tel de geiten op de gewonnen kaarten. De app ziet zelf wie boven de limiet zit.',
  reminders: () => [],
};

// Frank's Zoo (Zoff im Zoo) — bron: spelregels van Rio Grande Games (Franks-Zoo-Rules.pdf), 21 dec 2026.
// - 4 tot 7 spelers. Per ronde krijgt wie als eerste uit is een punt per speler, de volgende een minder, …; de laatste 0.
// - Vanaf ronde 2 met partners, op volgorde van de stand: met 4 spelers 1+3 en 2+4, met 5 1+4 en 2+5 (3 speelt alleen), enz.
//   Je krijgt je eigen punten plus die van je partner; wie alleen speelt krijgt er 4 bij.
// - Dan tellen ook de dieren in je gewonnen slagen: 2 of meer leeuwen = 1 punt per leeuw, geen egel = 1 eraf. Wie
//   overblijft verliest 1 punt per leeuw in de hand.
// - Het spel stopt als twee spelers 19 punten hebben. Gelijk in de stand: wie eerst lager stond, staat nu hoger.
//
// Opslag per ronde: { order: [spelers op volgorde van uit zijn], team, lions: { <speler>: '2' }, hand, noHog: { <speler>: true } }
const MAX = 20, GOAL = 19;
const int = v => /^\d{1,2}$/.test(String(v ?? '').trim()) ? +v : 0;
const full = (match, r) => { const rest = match.players.map(p => p.id).filter(id => !r.order.includes(id)); return rest.length === 1 ? r.order.concat(rest) : r.order; };

export function partners(rank) {
  const n = rank.length, step = Math.ceil(n / 2), map = {};
  rank.forEach((id, i) => { const j = i + step < n ? i + step : i - step >= 0 && i >= step ? i - step : -1; map[id] = j >= 0 ? rank[j] : null; });
  return map;
}
// Alle rondes doorrekenen → { rows: [{ <speler>: punten }], ranks: [volgorde vóór ronde i], totals, rank }
function calc(match) {
  const ids = match.players.map(p => p.id), n = ids.length, totals = Object.fromEntries(ids.map(id => [id, 0])), rows = [], ranks = [];
  let rank = ids.slice();
  for (const r of match.rounds) {
    ranks.push(rank);
    const order = full(match, r), base = id => { const i = order.indexOf(id); return i < 0 || i === n - 1 ? 0 : n - i; }, mate = partners(rank), row = {};
    for (const id of ids) {
      let pt = base(id);
      if (r.team && rows.length) {
        pt += mate[id] ? base(mate[id]) : 4;
        const l = int((r.lions || {})[id]); if (l >= 2) pt += l;
        if ((r.noHog || {})[id]) pt--;
        if (order[n - 1] === id) pt -= int(r.hand);
      }
      row[id] = pt; totals[id] += pt;
    }
    rows.push(row);
    const old = rank; rank = ids.slice().sort((a, b) => totals[b] - totals[a] || old.indexOf(b) - old.indexOf(a));
  }
  ranks.push(rank);
  return { rows, ranks, totals, rank };
}

export default {
  id: 'frankszoo',
  kind: 'rounds',
  name: 'Frank’s Zoo',
  icon: '🦔',
  minPlayers: 4,
  maxPlayers: 7,
  rounds: MAX,
  open: true,
  length: 'tot 19 punten',
  rules: [
    'Wie als eerste al zijn kaarten kwijt is, krijgt <b>1 punt per speler</b>. De volgende krijgt er een minder, en zo verder. De laatste krijgt <b>0</b>.',
    'De eerste ronde speel je alleen. Daarna speel je met <b>partners</b>. De app zegt wie bij wie hoort, op volgorde van de stand.',
    'Met een partner krijg je jullie punten <b>samen</b>. Speel je alleen? Dan krijg je er <b>4</b> bij.',
    'Heb je twee of meer <b>leeuwen</b> gewonnen? Dan is elke leeuw 1 punt. Eén leeuw is niets waard.',
    'Geen <b>egel</b> gewonnen? Dan gaat er 1 punt af. Wie overblijft, verliest 1 punt per leeuw in de hand.',
    'Hebben twee spelers <b>19 punten</b>? Dan is het spel klaar en wint de hoogste.',
    'Gelijk? Dan staat hoger wie voor die ronde lager stond. In een nieuwere uitgave kan dat anders zijn.',
  ],
  tieText: 'Gelijk, maar voor de laatste ronde stond de winnaar lager.',
  standing(match) { const c = calc(match); return c.rank.map((id, i) => ({ player: match.players.find(p => p.id === id), total: c.totals[id], place: match.rounds.length ? i + 1 : 1 })); },
  done: match => match.rounds.length >= MAX || Object.values(calc(match).totals).filter(t => t >= GOAL).length >= 2,
  progress: match => `Ronde ${Math.min(match.rounds.length + 1, MAX)}`,
  table: match => calc(match).rows.map(row => Object.fromEntries(Object.entries(row).map(([id, n]) => [id, { text: String(n), note: '' }]))),
  emptyRound: match => ({ order: [], team: !!(match && match.rounds.length), lions: {}, hand: '', noHog: {} }),
  pick(round, p) {
    if (p === 'team') return { ...round, team: !round.team };
    if (p.startsWith('hog|')) { const id = p.slice(4), noHog = { ...round.noHog }; if (noHog[id]) delete noHog[id]; else noHog[id] = true; return { ...round, noHog }; }
    return { ...round, order: round.order.includes(p) ? round.order.filter(x => x !== p) : round.order.concat(p) };
  },
  set: (round, key, value) => key === 'hand' ? { ...round, hand: value } : { ...round, lions: { ...round.lions, [key]: value } },
  check(match, round) {
    if (round.order.length < match.players.length - 1) return 'Tik de spelers aan in de volgorde waarin ze uit waren. De laatste mag je weglaten.';
    return Object.values(round.lions).concat(round.hand).some(v => String(v).trim() && !/^\d{1,2}$/.test(String(v).trim())) ? 'Vul bij de leeuwen een heel getal in.' : '';
  },
  input(match, round, esc, index = match.rounds.length) {
    const c = calc({ ...match, rounds: match.rounds.slice(0, index) }), name = id => esc(match.players.find(p => p.id === id).name), order = full(match, round), n = match.players.length, mate = partners(c.rank);
    const seen = new Set(), teams = c.rank.filter(id => { if (seen.has(id)) return false; seen.add(id); if (mate[id]) seen.add(mate[id]); return true; }).map(id => mate[id] ? `${name(id)} en ${name(mate[id])}` : `${name(id)} alleen`);
    const last = order.length === n ? order[n - 1] : null;
    return `<section class="sec"><h2 class="sec-h">Wie was het eerst uit?</h2><div class="chips">${match.players.map(p => { const i = order.indexOf(p.id); return `<button class="chip" data-a="pick" data-p="${esc(p.id)}" data-v="1" aria-pressed="${i >= 0}">${i >= 0 ? `<b style="margin:0 6px 0 0">${i + 1}</b>` : ''}${esc(p.name)}</button>`; }).join('')}</div><p class="sec-f">Tik op volgorde. Nog een keer tikken haalt iemand weg.</p></section>`
      + (index ? `<div class="grp"><div class="cell"><span class="tx"><span class="tt">Met partners en dieren</span><span class="st">${round.team ? teams.join('<br>') : 'Alleen de volgorde telt'}</span></span><button class="toggle" role="switch" aria-checked="${!!round.team}" aria-label="Met partners en dieren" data-a="pick" data-p="team" data-v="1"></button></div></div>` : '')
      + (index && round.team ? `<section class="sec"><h2 class="sec-h">Leeuwen en egels in je slagen</h2><div class="grp">${match.players.map(p => `<div class="cell"><span class="tx"><span class="tt">${esc(p.name)}</span></span><button class="chip" data-a="pick" data-p="hog|${esc(p.id)}" data-v="1" aria-pressed="${!!round.noHog[p.id]}">Geen egel</button><input class="numin" data-k="${esc(p.id)}" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="Leeuwen van ${esc(p.name)}" value="${esc(round.lions[p.id] ?? '')}" placeholder="🦁"></div>`).join('')}
        ${last ? `<div class="cell"><span class="tx"><span class="tt">Leeuwen in de hand</span><span class="st">Van ${name(last)}, die overbleef</span></span><input class="numin" data-k="hand" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="Leeuwen in de hand" value="${esc(round.hand)}" placeholder="0"></div>` : ''}</div></section>` : '');
  },
  inputHelp: '',
  reminders: () => [],
};

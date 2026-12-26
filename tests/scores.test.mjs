// Spelscores: puntentelling van Swapybara (scores/games/swapybara.js) en de stand over potjes (scores/plan.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import G, { scoreRounds } from '../scores/games/swapybara.js';
import Y, { totals } from '../scores/games/yahtzee.js';
import B from '../scores/games/bokkenschieten.js';
import Q from '../scores/games/quick.js';
import Z, { partners } from '../scores/games/frankszoo.js';
import { GAMES, gameOf } from '../scores/games/index.js';
import * as R from '../scores/plan.js';

const names = ['A', 'B', 'C', 'D'];
const players = names.map(n => ({ id: n, name: n, user_id: n === 'A' ? 'ua' : null }));
const m = (rounds, o = {}) => ({ id: 'm', game: 'swapybara', played_on: '2026-12-21', created_at: '2026-12-21', finished_at: rounds.length === 3 ? 'x' : null, deleted: false, players, rounds: rounds.map(r => ({ cards: Object.fromEntries(r.map((c, i) => [names[i], c])) })), ...o });
const pts = (match, id) => scoreRounds(match).map(r => r[id].points);

test('punten = waarde van de kaart', () => assert.deepEqual(names.map(n => pts(m([[-1, 0, 5, 6]]), n)[0]), [-1, 0, 5, 6]));

test('Swapybara is voor 4 tot 8 spelers', () => assert.deepEqual([G.minPlayers, G.maxPlayers], [4, 8]));

test('twee keer achter elkaar 6 is -1, twee keer -1 is 6; de derde keer telt weer gewoon', () => {
  const x = m([[6, -1, 2, 3], [6, -1, 2, 3], [6, -1, 2, 3]]);
  assert.deepEqual(pts(x, 'A'), [6, -1, 6]);
  assert.deepEqual(pts(x, 'B'), [-1, 6, -1]);
  assert.deepEqual(pts(x, 'C'), [2, 2, 2]);
});

test('met een ronde ertussen geldt het niet', () => {
  const x = m([[6, -1, 2, 3], [2, 3, 6, -1], [6, -1, 2, 3]]);
  assert.deepEqual(pts(x, 'A'), [6, 2, 6]);
  assert.deepEqual(pts(x, 'B'), [-1, 3, -1]);
});

test('uitslag: meeste punten; gelijk = hoogste kaart in de laatste ronde', () => {
  const x = m([[5, 1, 0, 2], [3, 4, 0, 2], [1, 4, 0, 2]]); // A 9, B 9
  assert.deepEqual(G.standing(x).map(s => [s.player.id, s.total, s.place]), [['B', 9, 1], ['A', 9, 2], ['D', 6, 3], ['C', 0, 4]]);
  assert.deepEqual(R.winners(x).map(p => p.id), ['B']);
});

test('kaart kiezen: elke kaart is er één keer', () => {
  let r = G.pick(G.emptyRound(), 'A', 6); r = G.pick(r, 'B', 6);
  assert.deepEqual(r.cards, { B: 6 });
  assert.deepEqual(G.pick(r, 'B', 6).cards, {}, 'nog een keer tikken = leeg');
  assert.match(G.check(m([]), r), /A, C, D/);
  assert.equal(G.check(m([]), { cards: { A: 0, B: 6, C: -1, D: 2 } }), '', 'de 0 telt als ingevuld');
});

test('waar je op moet letten: fiches van de 6, -1, 0 en 1; niet na de laatste ronde', () => {
  assert.equal(G.reminders(m([[6, -1, 0, 1]])).length, 4);
  assert.equal(G.reminders(m([[6, -1, 2, 3], [6, -1, 2, 3]])).length, 0, 'fiches zijn terug');
  assert.equal(G.reminders(m([[6, -1, 0, 1], [6, -1, 0, 1], [6, -1, 0, 1]])).length, 0);
});

test('stand over potjes, gasten op naam, tegel', () => {
  const guest = m([[2, 6, 3, 4], [2, 5, 3, 4], [2, 6, 3, 4]], { id: 'g', players: players.map(p => p.id === 'B' ? { ...p, name: ' b ' } : p) });
  const r = R.ranking([m([[6, 2, 3, 4], [5, 2, 3, 4], [6, 2, 3, 4]]), guest, m([[1, 2, 3, 4]])], 'swapybara');
  assert.equal(r.length, 4, 'gast met spaties en kleine letter is dezelfde');
  assert.equal(r[0].won + r[1].won, 2);
  assert.deepEqual(R.tileStatus([m([[1, 2, 3, 4]])]), { line: 'Swapybara: nog bezig', sub: 'Ronde 2 van 3', today: true });
  assert.equal(R.people([guest], [{ user_id: 'ua', name: 'A' }]).length, 4);
});

test('elk spel heeft de afgesproken vorm en werkt offline', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const g of GAMES) {
    for (const f of ['standing', 'done', 'progress', ...(g.kind === 'sheet' ? ['next', 'value', 'fill', 'turns', 'boxName', 'sheet'] : ['table', 'emptyRound', 'pick', 'check', 'input', 'reminders'])]) assert.equal(typeof g[f], 'function', `${g.id}: ${f}`);
    for (const k of ['name', 'icon', 'minPlayers', 'maxPlayers', 'rounds', 'rules', 'kind', 'minutes']) assert.ok(g[k], `${g.id}: ${k}`);
    assert.ok(existsSync(new URL(`../scores/games/${g.id}.js`, import.meta.url)));
    assert.ok(sw.includes(`./scores/games/${g.id}.js`), g.id);
  }
});

const y = (over = {}) => ({ id: 'y', game: 'yahtzee', played_on: '2026-12-21', created_at: '2026-12-21', finished_at: null, deleted: false, players: players.slice(0, 2), rounds: [], ...over });
const put = (x, p, boxes) => Object.entries(boxes).reduce((mm, [b, v]) => ({ ...mm, rounds: Y.fill(mm, p, b, v) }), x);
const FULL = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18, three: 20, four: 24, full: 25, small: 30, large: 40, yahtzee: 50, chance: 22 };

test('Yahtzee: bonus van 35 vanaf precies 63', () => {
  assert.deepEqual(totals(put(y(), 'A', FULL), 'A'), { upper: 63, bonus: 35, lower: 211, total: 309 });
  assert.equal(totals(put(y(), 'A', { ...FULL, ones: 2 }), 'A').bonus, 0);
});

test('Yahtzee: vaker scoren tot 200, elke volgende kost een beurt', () => {
  let x = put(y(), 'A', { yahtzee: 50, ones: 3 }); x = put(x, 'B', { ones: 1, twos: 2 });
  assert.equal(Y.turns(x, 'A'), 2);
  x = put(x, 'A', { yahtzee: 100 });
  assert.equal(Y.turns(x, 'A'), 3); assert.equal(Y.next(x), 'B'); assert.equal(totals(x, 'A').total, 103);
  assert.throws(() => Y.fill(x, 'A', 'yahtzee', 250));
});

test('Yahtzee: het spel stopt in de ronde dat iemand vol is, iedereen even vaak gegooid', () => {
  const { chance, ...rest } = FULL;
  let x = put(put(y(), 'A', FULL), 'B', { ...rest, yahtzee: 50, ones: null }); // A 13 beurten, B 11
  assert.equal(Y.done(x), false); assert.equal(Y.progress(x), 'Laatste ronde'); assert.equal(Y.next(x), 'B');
  x = put(x, 'B', { yahtzee: 150 }); // B 13 beurten, met twee lege vakjes
  assert.equal(Y.done(x), true);
  const z2 = put(put(y(), 'A', { ...FULL, yahtzee: 100 }), 'B', FULL); // B vol na 13, A al 14: niet nog een ronde
  assert.equal(Y.done(z2), true);
});

test('Yahtzee: alleen punten die kunnen; 0 telt als ingevuld', () => {
  for (const [b, v] of [['full', 24], ['threes', 4], ['yahtzee', 75], ['three', 31], ['x', 1]]) assert.throws(() => Y.fill(y(), 'A', b, v), undefined, `${b} ${v}`);
  const x = put(y(), 'A', { full: 0 });
  assert.equal(Y.value(x, 'A', 'full'), 0); assert.equal(Y.value(x, 'B', 'full'), null);
  assert.equal(Y.next(x), 'B'); assert.equal(Y.next(put(x, 'B', { ones: 1 })), 'A');
});

test('Yahtzee: klaar als alles vol is, gelijk is samen gewonnen, kaart van een ander blijft staan', () => {
  const x = put(put(y(), 'A', FULL), 'B', FULL);
  assert.equal(Y.done(x), true); assert.equal(Y.done(put(x, 'B', { chance: null })), false);
  assert.equal(Y.progress(put(x, 'B', { chance: null })), 'Laatste ronde');
  assert.deepEqual(R.winners(x).map(p => p.id), ['A', 'B']);
  assert.equal(totals(put(x, 'B', { chance: 5 }), 'A').total, 309);
  assert.match(R.tileStatus([{ ...x, finished_at: 'x' }]).line, /^A en B wonnen Yahtzee$/);
  assert.equal(R.ranking([{ ...x, finished_at: 'x' }], 'yahtzee').length, 2);
  assert.equal(R.ranking([{ ...x, finished_at: 'x' }], 'swapybara').length, 0, 'stand per spel');
});

const b = (rounds, o = {}) => ({ id: 'b', game: 'bokkenschieten', played_on: '2026-12-21', created_at: '2026-12-21', finished_at: 'x', deleted: false, players, rounds, ...o });
const br = (limit, goats, none = {}, first = '') => ({ limit: String(limit), first, goats, none });

test('Bokken Schieten: boven de limiet is 0, precies de limiet is goed', () => {
  const x = b([br(20, { A: '20', B: '21', C: '7', D: '3' })]);
  assert.deepEqual(B.standing(x).map(s => [s.player.id, s.total, s.place]), [['A', 20, 1], ['C', 7, 2], ['D', 3, 3], ['B', 0, 4]]);
});

test('Bokken Schieten: geen slag geeft het getal bij de houten geit, maar niet bij één ronde', () => {
  const r = br(10, { A: '12', B: '3', C: '2' }, { D: true }, 8);
  assert.deepEqual(R.winners(b([r])).map(p => p.id), ['B']);
  const two = B.standing(b([r, br(10, { A: '1', B: '1', C: '1', D: '1' })]));
  assert.deepEqual([two[0].player.id, two[0].total], ['D', 9]);
});

test('Bokken Schieten: iedereen erboven = niemand wint, gelijk = samen', () => {
  const none = b([br(4, { A: '9', B: '9', C: '9', D: '9' })]);
  assert.deepEqual(R.winners(none), []); assert.match(R.tileStatus([none]).line, /^Niemand won/);
  assert.equal(R.winners(b([br(20, { A: '9', B: '9', C: '1', D: '2' })])).length, 2);
});

test('Bokken Schieten: controle van wat er is ingevuld', () => {
  const g = { A: '1', B: '2', C: '3', D: '4' };
  assert.equal(B.check(b([]), br(12, g)), '');
  assert.match(B.check(b([]), br('', g)), /limiet/); assert.match(B.check(b([]), br(33, g)), /limiet/);
  assert.match(B.check(b([]), br(12, { ...g, B: '' })), /B/); assert.match(B.check(b([]), br(12, { ...g, B: '0' })), /B/);
  assert.match(B.check(b([]), br(12, g, { D: true })), /houten geit/); assert.equal(B.check(b([]), br(12, g, { D: true }, 3)), '');
  assert.match(B.check(b([]), br(12, {}, { A: true, B: true, C: true, D: true }, 3)), /Iemand/);
});

const quick = (title, order, o = {}) => ({ id: title, game: 'quick', played_on: '2026-12-21', created_at: '2026-12-21', finished_at: 'x', deleted: false, ...Q.build(title, order), ...o });
const P1 = { name: 'Ouder', user_id: 'uo' }, P2 = { name: 'Kind', user_id: null }, P3 = { name: 'Gast', user_id: null };

test('losse uitslag: volgorde, gelijk, en terug om te wijzigen', () => {
  const x = quick(' Uno ', [{ player: P1 }, { player: P2, tie: true }, { player: P3 }]);
  assert.deepEqual(Q.standing(x).map(s => [s.player.name, s.place]), [['Ouder', 1], ['Kind', 1], ['Gast', 3]]);
  assert.equal(R.gameName(x), 'Uno');
  assert.deepEqual(Q.order(x).map(o => o.tie), [false, true, false]);
  assert.deepEqual(R.titles([x, quick('uno', [{ player: P1 }, { player: P2 }])]).slice(0, 2), ['Uno', 'Swapybara']);
});

test('winstpunten: soort spel, aantal spelers, plaats en factor, altijd naar boven', () => {
  const C = gameOf('catan'), S = gameOf('swapybara');
  assert.deepEqual([R.winPoints({}, S, 4), R.winPoints({}, gameOf('wingspan'), 4), R.winPoints({}, C, 4)], [14, 19, 24]);
  assert.deepEqual([1, 2, 3, 4].map(p => R.award(14, p)), [14, 10, 7, 5]);
  assert.equal(R.award(14, 2, 1.3), 12); assert.equal(R.award(10, 1, 1.1), 11, 'geen afrondfout'); assert.equal(R.award(10, 12), 1);
  const set = { catan: { size: 'short', win: { 4: 30 } } };
  assert.deepEqual([R.winPoints(set, C, 4), R.winPoints(set, C, 3)], [30, 12]);
  for (let w = 10; w <= 40; w++) for (let p = 1; p < 7; p++) assert.ok(R.award(w, p + 1, R.CHILD) <= R.award(w, p) , `kind op ${p + 1} niet boven volwassene op ${p} bij ${w}`);
  for (let w = 10; w <= 40; w++) assert.ok(R.award(w, 2, R.CHILD) < w, 'winnen levert altijd meer op');
});

test('factor: volwassene 1, kind 1,3, instelling gaat voor', () => {
  const roles = R.rolesOf([{ user_id: 'uk', role: 'child' }, { user_id: 'uo', role: 'admin' }]), kid = { name: 'K', user_id: 'uk' };
  assert.deepEqual([R.personOf({}, kid, roles).factor, R.personOf({}, P1, roles).factor], [1.3, 1]);
  assert.equal(R.personOf({ 'u:uk': { factor: 1 } }, kid, roles).factor, 1);
  assert.equal(R.personOf({ 'u:uk': { on: true } }, kid, roles).factor, 1.3, 'alleen aanzetten verandert de factor niet');
  assert.equal(R.personOf({ 'n:kind': { on: true, factor: 1.25 } }, P2).factor, 1.3, 'oude keuze 1,25');
  assert.equal(R.personOf({ 'n:kind': { on: true, factor: 99 } }, P2).factor, 1);
});

test('familiestand: winstpunten opgeteld, periode', () => {
  const ms = [quick('Uno', [{ player: P1 }, { player: P2 }, { player: P3 }]), quick('Uno', [{ player: P2 }, { player: P1 }], { played_on: '2025-05-01' })]; // gemiddeld: 17 en 15
  const mem = [{ user_id: 'uo', name: 'Ouder', role: 'admin' }], people = { 'n:kind': { name: 'Kind', on: true, factor: 1.3 } };
  assert.deepEqual(R.family([ms[0]], mem, {}, {}).map(r => [r.name, r.points]), [['Ouder', 17], ['Kind', 12], ['Gast', 8]], 'alle spelers, ook gasten');
  assert.deepEqual(R.family(ms, mem, people, {}).map(r => [r.name, r.points, r.won, r.played, r.place]), [['Kind', 35, 1, 2, 1], ['Ouder', 27, 1, 2, 2], ['Gast', 8, 0, 1, 3]]);
  assert.deepEqual(R.family(ms, mem, people, {}, '2026-01-01').map(r => [r.name, r.points]), [['Ouder', 17], ['Kind', 15], ['Gast', 8]]);
  assert.ok(R.people([], mem, people).some(p => p.name === 'Kind'), 'naam uit de instelling is te kiezen');
  assert.deepEqual(R.family([quick('Uno', [{ player: P1 }, { player: { name: 'X', user_id: 'x' }, tie: true }])], [], {}, {}).map(r => r.points), [15, 15], 'gelijk = evenveel');
});

test('stand per spel: ook per losse uitslag, zonder punten', () => {
  const ms = [quick('Uno', [{ player: P1 }, { player: P2 }]), quick('uno', [{ player: P2 }, { player: P1 }]), quick('Mikado', [{ player: P2 }, { player: P1 }])];
  assert.deepEqual(R.played(ms).map(x => [x.name, x.count, x.top.length]), [['Uno', 2, 2], ['Mikado', 1, 1]]);
  assert.deepEqual(R.ranking(ms, 'quick:uno').map(r => [r.played, r.won, r.avg, r.best, r.spot]), [[2, 1, null, null, 1.5], [2, 1, null, null, 1.5]]);
});

test('familiestand: alleen potjes met het hele gezin', () => {
  const mem = [{ user_id: 'uo', name: 'Ouder', role: 'admin' }], people = { 'n:kind': { name: 'Kind', on: true } };
  const ms = [quick('Uno', [{ player: P1 }, { player: P2 }, { player: P3 }]), quick('Uno', [{ player: P1 }, { player: P3 }]), quick('Uno', [{ player: P2 }, { player: P3 }])];
  assert.deepEqual(R.household(ms, mem, people).map(p => p.name), ['Ouder', 'Kind'], 'gast hoort er niet bij');
  assert.deepEqual(R.family(ms, mem, people, {}, '', true).map(r => [r.name, r.played]), [['Ouder', 1], ['Kind', 1]], 'met gast erbij telt wel, gast niet in de lijst');
  assert.deepEqual(R.family(ms, mem, people, {}).map(r => [r.name, r.played]).sort(), [['Gast', 3], ['Kind', 2], ['Ouder', 2]], 'alle potjes: iedereen');
  assert.deepEqual(R.family(ms, [...mem, { user_id: 'x', name: 'X', role: 'member' }], people, {}, '', true), [], 'iemand ontbreekt altijd');
  assert.equal(R.family(ms, [...mem, { user_id: 'x', name: 'X', role: 'member' }], { ...people, 'u:x': { on: false } }, {}, '', true).length, 2, 'uitgezet lid hoeft niet mee te doen');
});

test('standen sorteren: totaal, gemiddelde per potje, aantal potjes', () => {
  const win = p => quick('Uno', [{ player: p }, { player: P3 }]); // gemiddeld spel, twee spelers: 15 en 10
  const ms = [win(P1), win(P1), quick('Uno', [{ player: P3 }, { player: P1 }]), win(P2)];
  const f = R.family(ms, [], { 'n:kind': { on: true, factor: 1.3 } }, {}).filter(r => r.name !== 'Gast'), top = key => R.sortBy(f, key).map(r => [r.name, r.place]);
  assert.deepEqual(f.map(r => [r.name, r.points, r.played, R.fmtAvg(r.avg)]), [['Ouder', 40, 3, '13,3'], ['Kind', 20, 1, '20']]);
  assert.deepEqual([top('points')[0], top('avg')[0], top('played')[0]], [['Ouder', 1], ['Kind', 1], ['Ouder', 1]]);
  assert.deepEqual(R.sortBy([{ avg: 1.04 }, { avg: 2 }, { avg: 1 }], 'avg').map(r => r.place), [1, 2, 2], 'gelijk op het scherm = zelfde plaats');
  assert.deepEqual(R.sortBy([{ spot: 2 }, { spot: 1.5 }], 'spot').map(r => r.spot), [1.5, 2], 'lage plek eerst');
});

const one = (game, vals, win = '') => ({ id: 't', game, played_on: '2026-12-21', created_at: '2026-12-21', finished_at: 'x', deleted: false, players: players.filter(p => p.id in vals), rounds: [{ at: 0, win, vals }] });
const sums = x => Object.fromEntries(gameOf(x.game).standing(x).map(s => [s.player.id, s.total]));

test('spellen met één telling: punten per onderdeel', () => {
  assert.deepEqual(sums(one('catan', { A: { villages: '2', cities: '3', road: true }, B: { villages: '3', army: true, cards: '1' } })), { A: 10, B: 6 });
  assert.deepEqual(sums(one('dominion', { A: { estate: '3', duchy: '2', province: '4', curse: '1' }, B: { curse: '2' } })), { A: 32, B: -2 });
  assert.deepEqual(sums(one('carcassonne', { A: { board: '50', open: '4', farms: '3' }, B: { board: '60' } })), { A: 63, B: 60 });
  assert.deepEqual(sums(one('machiavelli', { A: { districts: '20', colors: true, first: true }, B: { districts: '25', full: true, extra: '2' } })), { A: 27, B: 29 });
});

test('Agricola: de puntentabel', () => {
  const least = { people: '2' };
  assert.equal(sums(one('agricola', { A: least })).A, 6 - 7, 'niets hebben kost 1 punt per soort');
  const most = { fields: '5', pastures: '4', grain: '8', veg: '4', sheep: '8', boar: '7', cattle: '6', people: '5', stone: '5', stables: '4', cards: '6' };
  assert.equal(sums(one('agricola', { A: most })).A, 28 + 15 + 10 + 4 + 6);
  assert.equal(sums(one('agricola', { A: { ...least, grain: '4', sheep: '3', boar: '3', cattle: '2', unused: '2', begging: '1' } })).A, 6 - 3 + 2 + 1 + 2 + 2 - 2 - 3);
  assert.match(gameOf('agricola').check(one('agricola', { A: {} }), { vals: {} }), /gezinsleden/);
});

test('El Dorado: alleen wie er is kan winnen, dan de meeste blokkades', () => {
  const x = one('eldorado', { A: { arrived: true, blocks: '1' }, B: { blocks: '4' }, C: { arrived: true, blocks: '2' }, D: {} });
  assert.deepEqual(gameOf('eldorado').standing(x).map(s => [s.player.id, s.place]), [['C', 1], ['A', 2], ['B', 3], ['D', 3]]);
  assert.match(gameOf('eldorado').check(x, { vals: {} }), /bereikt/);
});

test('één telling: gelijk is samen, tenzij je een winnaar aanwijst', () => {
  const v = { A: { estate: '3' }, B: { duchy: '1' }, C: { estate: '1' } };
  assert.equal(R.winners(one('dominion', v)).length, 2);
  assert.deepEqual(R.winners(one('dominion', v, 'B')).map(p => p.id), ['B']);
  assert.deepEqual(gameOf('dominion').standing(one('dominion', v, 'B')).map(s => s.place), [1, 2, 3]);
  assert.equal(R.winners(one('dominion', v, 'C')).length, 2, 'wie niet bovenaan staat kan niet worden aangewezen');
});

test('één telling: één speler met de langste route, en eerst of ook af', () => {
  const C = gameOf('catan'), K = gameOf('machiavelli');
  let r = C.pick(C.pick(C.emptyRound(), 'road|A', 1), 'road|B', 1);
  assert.equal(!!r.vals.A.road, false); assert.equal(r.vals.B.road, true);
  r = K.pick(K.pick(K.emptyRound(), 'full|A', 1), 'first|A', 1);
  assert.equal(!!r.vals.A.full, false); assert.equal(r.vals.A.first, true);
  assert.match(C.check(one('catan', { A: {}, B: {} }), { vals: { A: { cities: '2' } } }), /B/);
  assert.match(C.check(one('catan', { A: {}, B: {} }), { vals: { A: { cities: 'x' }, B: { cities: '1' } } }), /heel getal/);
});

const five = [...players, { id: 'E', name: 'E', user_id: null }];
const z = (rounds, ps = five) => ({ id: 'z', game: 'frankszoo', played_on: '2026-12-21', created_at: '2026-12-21', finished_at: null, deleted: false, players: ps, rounds });
const zr = (order, o = {}) => ({ order: [...order], team: false, lions: {}, hand: '', noHog: {}, ...o });

test('Frank’s Zoo: volgorde, partners en wie alleen speelt (voorbeeld uit de spelregels)', () => {
  assert.deepEqual(partners([...'ABCD']), { A: 'C', B: 'D', C: 'A', D: 'B' });
  assert.deepEqual(partners([...'ABCDE']), { A: 'D', B: 'E', C: null, D: 'A', E: 'B' });
  assert.deepEqual(partners([...'ABCDEFG']), { A: 'E', B: 'F', C: 'G', D: null, E: 'A', F: 'B', G: 'C' });
  const first = zr('ABCD'); // E blijft over
  assert.deepEqual(Object.values(Z.table(z([first]))[0]).map(c => c.text), ['5', '4', '3', '2', '0']);
  // team A+D 1e en 5e, team B+E 2e en 4e, C 3e alleen
  const t = Z.table(z([first, zr('ABCED', { team: true })]))[1];
  assert.deepEqual(five.map(p => t[p.id].text), ['5', '6', '7', '5', '6']);
});

test('Frank’s Zoo: leeuwen en egels, einde bij twee keer 19, gelijk', () => {
  const t = Z.table(z([zr('ABCD'), zr('ABCED', { team: true, lions: { A: '2', B: '1' }, noHog: { C: true }, hand: '1' })]))[1];
  assert.deepEqual(five.map(p => t[p.id].text), ['7', '6', '6', '4', '6']);
  const r = zr('ABCD');
  assert.equal(Z.done(z([r, r, r, r])), false); assert.equal(Z.done(z([r, r, r, r, r])), true, '25 en 20');
  assert.equal(Z.standing(z([zr('ABCD'), zr('BACD')]))[0].player.id, 'B', 'gelijk: wie lager stond staat nu hoger');
  assert.match(Z.check(z([]), zr('AB')), /volgorde/); assert.equal(Z.check(z([]), r), '');
});

test('laatst gespeelde spel bovenaan', () => {
  assert.equal(R.recentFirst(GAMES, [one('agricola', { A: {} })])[0].id, 'agricola');
  assert.equal(R.recentFirst(GAMES, [])[0].id, GAMES[0].id);
});

test('Wingspan en Vogelvrij: telling aan het eind', () => {
  assert.deepEqual(sums(one('wingspan', { A: { birds: '40', bonus: '7', goals: '12', eggs: '15', food: '3', tucked: '4' }, B: { birds: '50' } })), { A: 81, B: 50 });
  assert.deepEqual(sums(one('vogelvrij', { A: { board: '62', goal: '8', flock: true, creatures: '2', fountain: '9', plaza: '3' }, B: { board: '70', creatures: '1' } })), { A: 98, B: 73 });
});

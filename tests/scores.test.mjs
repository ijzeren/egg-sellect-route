// Spelscores: puntentelling van Swapybara (scores/games/swapybara.js) en de stand over potjes (scores/plan.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import G, { scoreRounds } from '../scores/games/swapybara.js';
import Y, { totals } from '../scores/games/yahtzee.js';
import B from '../scores/games/bokkenschieten.js';
import Q from '../scores/games/quick.js';
import { GAMES } from '../scores/games/index.js';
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
    for (const f of ['standing', 'done', 'progress', ...(g.kind === 'sheet' ? ['next', 'value', 'fill', 'addExtra', 'boxName', 'sheet'] : ['table', 'emptyRound', 'pick', 'check', 'input', 'reminders'])]) assert.equal(typeof g[f], 'function', `${g.id}: ${f}`);
    for (const k of ['name', 'icon', 'minPlayers', 'maxPlayers', 'rounds', 'rules', 'kind']) assert.ok(g[k], `${g.id}: ${k}`);
    assert.ok(existsSync(new URL(`../scores/games/${g.id}.js`, import.meta.url)));
    assert.ok(sw.includes(`./scores/games/${g.id}.js`), g.id);
  }
});

const y = (over = {}) => ({ id: 'y', game: 'yahtzee', played_on: '2026-12-21', created_at: '2026-12-21', finished_at: null, deleted: false, players: players.slice(0, 2), rounds: [], ...over });
const put = (x, p, boxes) => Object.entries(boxes).reduce((mm, [b, v]) => ({ ...mm, rounds: Y.fill(mm, p, b, v) }), x);
const FULL = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18, three: 20, four: 24, full: 25, small: 30, large: 40, yahtzee: 50, chance: 22 };

test('Yahtzee: bonus van 35 vanaf precies 63', () => {
  assert.deepEqual(totals(put(y(), 'A', FULL), 'A'), { upper: 63, bonus: 35, extra: 0, lower: 211, total: 309 });
  assert.equal(totals(put(y(), 'A', { ...FULL, ones: 2 }), 'A').bonus, 0);
});

test('Yahtzee: hoogst mogelijke score is 1575', () => {
  let x = put(y(), 'A', { ones: 5, twos: 10, threes: 15, fours: 20, fives: 25, sixes: 30, three: 30, four: 30, full: 25, small: 30, large: 40, yahtzee: 50, chance: 30 });
  for (let i = 0; i < 15; i++) x = { ...x, rounds: Y.addExtra(x, 'A', 1) };
  assert.equal(totals(x, 'A').total, 1575);
});

test('Yahtzee: extra Yahtzee alleen met 50 in het vakje', () => {
  let x = put(y(), 'A', { yahtzee: 0 }); x = { ...x, rounds: Y.addExtra(x, 'A', 1) };
  assert.equal(totals(x, 'A').total, 0);
  x = put(x, 'A', { yahtzee: 50 }); x = { ...x, rounds: Y.addExtra(x, 'A', 1) };
  assert.equal(totals(x, 'A').total, 150);
  assert.equal(totals(put(x, 'A', { yahtzee: null }), 'A').total, 0, 'vakje leeg: extra weg');
});

test('Yahtzee: alleen punten die kunnen; 0 telt als ingevuld', () => {
  for (const [b, v] of [['full', 24], ['threes', 4], ['chance', 0], ['three', 31], ['x', 1]]) assert.throws(() => Y.fill(y(), 'A', b, v), undefined, `${b} ${v}`);
  const x = put(y(), 'A', { full: 0 });
  assert.equal(Y.value(x, 'A', 'full'), 0); assert.equal(Y.value(x, 'B', 'full'), null);
  assert.equal(Y.next(x), 'B'); assert.equal(Y.next(put(x, 'B', { ones: 1 })), 'A');
});

test('Yahtzee: klaar als alles vol is, gelijk is samen gewonnen, kaart van een ander blijft staan', () => {
  const x = put(put(y(), 'A', FULL), 'B', FULL);
  assert.equal(Y.done(x), true); assert.equal(Y.done(put(x, 'B', { chance: null })), false);
  assert.equal(Y.progress(put(x, 'B', { chance: null })), 'Beurt 13 van 13');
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

test('familiestand: meedoen plus verslagen spelers, keer de factor', () => {
  const ms = [quick('Uno', [{ player: P1 }, { player: P2 }, { player: P3 }]), quick('Uno', [{ player: P2 }, { player: P1 }], { played_on: '2025-05-01' })];
  const mem = [{ user_id: 'uo', name: 'Ouder' }];
  assert.deepEqual(R.family(ms, mem, {}).map(r => [r.name, r.points]), [['Ouder', 4]], 'gasten tellen niet vanzelf mee');
  const people = { 'n:kind': { name: 'Kind', on: true, factor: 1.5 } };
  assert.deepEqual(R.family(ms, mem, people).map(r => [r.name, r.points, r.won, r.played, r.place]), [['Kind', 6, 1, 2, 1], ['Ouder', 4, 1, 2, 2]]);
  assert.deepEqual(R.family(ms, mem, people, '2026-01-01').map(r => [r.name, r.points]), [['Ouder', 3], ['Kind', 3]], 'alleen dit jaar, gelijk: zelfde punten');
  assert.deepEqual(R.family(ms, mem, { ...people, 'u:uo': { on: false } }).map(r => r.name), ['Kind']);
  assert.equal(R.personOf({ 'n:kind': { on: true, factor: 99 } }, P2).factor, 1, 'onbekende factor telt niet');
  assert.ok(R.people([], mem, people).some(p => p.name === 'Kind'), 'naam uit de instelling is te kiezen');
});

test('familiestand: gelijk is niet verslagen, en elk spel telt mee', () => {
  const x = quick('Uno', [{ player: P1 }, { player: { name: 'X', user_id: 'x' }, tie: true }]);
  assert.deepEqual(R.family([x], [], {}).map(r => r.points), [1, 1]);
  assert.equal(R.family([m([[6, 2, 3, 4], [5, 2, 3, 4], [6, 2, 3, 4]])], [], {})[0].points, 4, 'Swapybara: A verslaat alle drie');
});

test('stand per spel: ook per losse uitslag, zonder punten', () => {
  const ms = [quick('Uno', [{ player: P1 }, { player: P2 }]), quick('uno', [{ player: P2 }, { player: P1 }]), quick('Mikado', [{ player: P2 }, { player: P1 }])];
  assert.deepEqual(R.played(ms).map(x => [x.name, x.count, x.top.length]), [['Uno', 2, 2], ['Mikado', 1, 1]]);
  assert.deepEqual(R.ranking(ms, 'quick:uno').map(r => [r.played, r.won, r.avg, r.best]), [[2, 1, null, null], [2, 1, null, null]]);
});

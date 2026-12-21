// Spelscores: puntentelling van Swapybara (scores/games/swapybara.js) en de stand over potjes (scores/plan.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import G, { scoreRounds } from '../scores/games/swapybara.js';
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
  assert.deepEqual(R.tileStatus([m([[1, 2, 3, 4]])]), { line: 'Swapybara: ronde 2', sub: 'Nog bezig', today: true });
  assert.equal(R.people([guest], [{ user_id: 'ua', name: 'A' }]).length, 4);
});

test('elk spel heeft de afgesproken vorm en werkt offline', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const g of GAMES) {
    for (const f of ['standing', 'table', 'emptyRound', 'pick', 'check', 'input', 'reminders']) assert.equal(typeof g[f], 'function', `${g.id}: ${f}`);
    for (const k of ['name', 'icon', 'minPlayers', 'maxPlayers', 'rounds', 'rules', 'inputHelp', 'tieText']) assert.ok(g[k], `${g.id}: ${k}`);
    assert.ok(existsSync(new URL(`../scores/games/${g.id}.js`, import.meta.url)));
    assert.ok(sw.includes(`./scores/games/${g.id}.js`), g.id);
  }
});

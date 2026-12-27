// Brawl Stars-vergelijker: potjes tellen (supabase/functions/brawl/brawl.mjs) en winstkansen (brawl/plan.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { battleOf, brawlerRows, niceName, normTag, ownedOf, rotationOf } from '../supabase/functions/brawl/brawl.mjs';
import * as B from '../brawl/plan.js';

const NOW = Date.UTC(2026, 11, 26, 12), T = '20261226T100000.000Z';
const P = (tag, id) => ({ tag: '#' + tag, name: tag, brawler: { id, name: 'X', power: 11, trophies: 900 } });
const match = (o = {}, t = T) => ({ battleTime: t, event: { id: 1, mode: o.mode || 'gemGrab', map: 'Mine' }, battle: { mode: 'gemGrab', type: 'ranked', result: 'victory', teams: [[P('A', 1), P('B', 2), P('C', 3)], [P('D', 4), P('E', 1), P('F', 6)]], ...o } });

test('spelerstag: hekje, spaties en de letter O', () => {
  assert.equal(normTag(' #2pp-o8 '), '2PP08');
  assert.equal(normTag('#ABC'), null, 'letter die Supercell niet gebruikt');
  for (const x of ['', null, undefined, '#', '../x']) assert.equal(normTag(x), null);
});

test('potje: winnaars en verliezers, ook gezien vanaf de andere kant hetzelfde', () => {
  const a = battleOf(match(), 'A', NOW), d = battleOf(match({ result: 'defeat', teams: match().battle.teams.slice().reverse() }), 'D', NOW);
  assert.deepEqual(a.s, [[1, 1], [2, 1], [3, 1], [4, 0], [1, 0], [6, 0]]);
  assert.equal(a.k, d.k, 'zelfde potje, zelfde code');
  assert.deepEqual([...a.s].sort(), [...d.s].sort());
  assert.equal(a.d, '2026-12-26'); assert.equal(a.m, 'gemGrab');
  assert.ok(!a.k.includes('#'), 'geen spelerstags bewaren');
});

test('speltype komt uit event.mode: Brawl Hockey is geen Brawl Ball', () => {
  const m = match({ mode: 'brawlBall' }); m.event.mode = 'airHockey';
  assert.equal(battleOf(m, 'A', NOW).m, 'airHockey'); assert.equal(B.modeOf('airHockey').name, 'Brawl Hockey');
  m.event.mode = 'unknown'; assert.equal(battleOf(m, 'A', NOW).m, 'brawlBall');
});

test('potje telt niet mee: vriendschappelijk, gelijk, te oud, tegen robots, speler er niet bij', () => {
  assert.equal(battleOf(match({ type: 'friendly' }), 'A', NOW), null);
  assert.equal(battleOf(match({ result: 'draw' }), 'A', NOW), null);
  assert.equal(battleOf(match({}, '20261220T100000.000Z'), 'A', NOW), null);
  assert.equal(battleOf(match({ teams: undefined, players: [P('A', 1), P('B', 2), P('C', 3)] }), 'A', NOW), null);
  assert.equal(battleOf(match(), 'Z', NOW), null);
  for (const x of [null, {}, { battle: {} }]) assert.equal(battleOf(x, 'A', NOW), null);
});

test('Showdown: alleen de plek van de speler zelf; Duels: alle knokkers', () => {
  const solo = r => battleOf(match({ mode: 'soloShowdown', result: undefined, teams: undefined, rank: r, players: [P('A', 1), P('B', 2)] }), 'A', NOW);
  assert.deepEqual(solo(4).s, [[1, 1]]); assert.deepEqual(solo(5).s, [[1, 0]]);
  const duo = battleOf(match({ mode: 'duoShowdown', result: undefined, rank: 3, teams: [[P('A', 1), P('B', 2)], [P('C', 3), P('D', 4)]] }), 'A', NOW);
  assert.deepEqual(duo.s, [[1, 0]]);
  const D = (tag, l) => ({ tag: '#' + tag, name: tag, brawlers: l.map(id => ({ id })) });
  assert.deepEqual(battleOf(match({ mode: 'duels', teams: undefined, players: [D('A', [1, 2]), D('B', [3, 4])] }), 'A', NOW).s, [[1, 1], [2, 1], [3, 0], [4, 0]]);
});

test('knokkers: lijst aangevuld met nieuwe, niet uitgebrachte weg, geen vreemde links', () => {
  const rows = brawlerRows([{ id: 1, name: 'Shelly', class: { name: 'Damage Dealer' }, rarity: { name: 'Common' }, imageUrl2: 'https://x.nl/1.png' }, { id: 2, name: 'Oud', released: false }, { id: 3, name: 'Vals', imageUrl2: 'javascript:1' }], [{ id: 1, name: 'SHELLY' }, { id: 9, name: 'MR. P' }]);
  assert.deepEqual(rows.map(r => r.name), ['Shelly', 'Vals', 'Mr. P']);
  assert.equal(rows[1].image, ''); assert.equal(niceName('8-BIT'), '8-Bit');
  assert.deepEqual(ownedOf({ brawlers: [{ id: 1, power: 11 }, { id: 2 }] }), { 1: 11, 2: 0 });
});

const S = { gemGrab: { 1: [1000, 600], 2: [1000, 500], 3: [1000, 400], 4: [40, 32], 5: [5, 5] }, heist: { 1: [10, 5] } };
test('winstkans: weinig potjes trekt naar het gemiddelde, te weinig telt niet', () => {
  const r = B.rates(S, 'gemGrab');
  assert.deepEqual(r.map(x => x.id), [1, 4, 2, 3], '80% uit 40 potjes komt niet boven 60% uit 1000');
  assert.equal(B.pct(r[0].rate), '59%');
  assert.deepEqual(B.rates(S, 'bestaatniet'), []); assert.deepEqual(B.rates(undefined, 'x'), []);
});

test('beste keuze: alleen eigen knokkers, lage niveaus overslaan, en wat je mist', () => {
  const p = { name: 'A', brawlers: { 1: 5, 2: 11, 3: 9 } };
  assert.deepEqual(B.picks(S, 'gemGrab', p, false).map(x => x.id), [1, 2, 3]);
  assert.deepEqual(B.picks(S, 'gemGrab', p, true).map(x => x.id), [2, 3], 'niveau 5 bij sterkste 11 valt weg, 9 niet');
  assert.deepEqual(B.picks(S, 'gemGrab', { brawlers: { 1: 0, 2: 0 } }, true).map(x => x.id), [1, 2], 'niveau onbekend blijft');
  assert.deepEqual(B.missing(S, 'gemGrab', { brawlers: { 2: 11 } }).map(x => x.id), [1, 4]);
});

test('speltypes: genoeg potjes, nu te spelen eerst, onbekende naam leesbaar', () => {
  const st = { heist: { 1: [2000, 1000] }, gemGrab: S.gemGrab, brawlBall5V5: { 1: [2000, 1000] }, duels: { 1: [10, 5] } };
  const rot = rotationOf([{ startTime: '20261226T080000.000Z', endTime: '20261227T080000.000Z', event: { mode: 'heist', map: 'Safe Zone' } }, { startTime: '20261227T080000.000Z', endTime: '20261228T080000.000Z', event: { mode: 'gemGrab', map: 'Later' } }]);
  const l = B.modes(st, rot, NOW);
  assert.deepEqual(l.map(m => m.id), ['heist', 'gemGrab', 'brawlBall5V5']);
  assert.deepEqual(l[0].maps, ['Safe Zone']); assert.equal(l[1].now, false);
  assert.equal(l[2].name, 'Brawl Ball 5v5');
  assert.equal(B.byMode(st, 1).length, 3);
});

test('aanvinken bewaart wat een andere telefoon intussen deed', () => {
  assert.deepEqual(B.applyOwned({ 1: 11, 2: 0, 7: 3 }, new Set(['1', '2']), new Set(['1', '5'])), { 1: 11, 7: 3, 5: 0 });
});

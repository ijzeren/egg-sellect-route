// Paklijsten: kopjes, voortgang, invoer splitsen, kopiëren, voorbeelden en de tegel (packing/plan.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../packing/plan.js';

const T = '2026-12-21';
let n = 0;
const it = o => ({ id: `i${++n}`, title: 'x', section: '', sort: n, done_at: null, deleted: false, created_at: T, ...o });
const l = o => ({ id: 'l', name: 'Frankrijk', on_date: null, shared: true, archived_at: null, deleted: false, created_at: T, items: [], ...o });

test('invoer splitsen op komma en regel, getallen blijven heel', () => {
  assert.deepEqual(P.splitInput('sokken, trui,jas'), ['sokken', 'trui', 'jas']);
  assert.deepEqual(P.splitInput('1,5 liter water'), ['1,5 liter water']);
  assert.deepEqual(P.splitInput('- tent\n• pomp\n[x] gas\n\n'), ['tent', 'pomp', 'gas']);
  assert.deepEqual(P.splitInput('T-shirts, xylofoon'), ['T-shirts', 'xylofoon']);
});

test('groepen: zelfde kopje samen, zonder kopje eerst, klaar verbergen', () => {
  const x = l({ items: [it({ title: 'a', section: 'Kleding', done_at: T }), it({ title: 'b' }), it({ title: 'c', section: 'kleding' }), it({ title: 'd', deleted: true })] });
  assert.deepEqual(P.groups(x).map(g => [g.name, g.items.length, g.left]), [['', 1, 1], ['Kleding', 2, 1]]);
  assert.deepEqual(P.groups(x, true).map(g => [g.name, g.items.length]), [['', 1], ['Kleding', 1]]);
  assert.deepEqual(P.progress(x), { done: 1, total: 3, left: 2, pct: 33 });
  const copy = P.rowsFromList(x);
  assert.equal(copy.length, 3); assert.ok(copy.every(r => !('done_at' in r)), 'kopie begint zonder vinkjes');
});

test('volgorde van lijsten: eerste vertrek boven, voorbij en zonder datum daarna', () => {
  const ls = [l({ id: 'geen' }), l({ id: 'later', on_date: '2027-07-01' }), l({ id: 'eerst', on_date: '2026-12-27' }), l({ id: 'klaar', archived_at: T }), l({ id: 'voorbij', on_date: '2026-11-01', created_at: '2026-10-01' })];
  assert.deepEqual(P.openLists(ls, T).map(x => x.id), ['eerst', 'later', 'geen', 'voorbij']);
  assert.deepEqual(P.archived(ls).map(x => x.id), ['klaar']);
  assert.equal(P.when('2026-12-27', T), 'over 6 dagen (zo 27 dec)');
});

test('voorbeelden passen in de database en hebben geen dubbele dingen', () => {
  for (const t of P.TEMPLATES) {
    const rows = P.rowsFromTemplate(t);
    assert.ok(rows.length > 10 && rows.every(r => r.title.length <= 100 && r.section.length <= 40), t.id);
    assert.equal(new Set(rows.map(r => r.section + r.title)).size, rows.length, t.id);
  }
});

test('tegel', () => {
  const x = l({ on_date: '2026-12-22', items: [it({}), it({ done_at: T })] });
  assert.deepEqual(P.tileStatus([x], T), { line: 'Frankrijk: nog 1', sub: 'morgen', today: true });
  assert.equal(P.tileStatus([], T).sub, '');
});

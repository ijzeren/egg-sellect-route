// Uitlenen: soort, herinneringen, volgorde, afvinken en de tegel in de hub (lending/plan.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../lending/plan.js';

const T = '2026-12-08';
const it = (o) => ({ id: o.id || o.what, what: 'Boor', from_name: '', to_name: '', since: '2026-11-01', due: null, remind_days: 14, remind_next: null, reminded_on: null, returned_at: null, deleted: false, log: [], ...o });

test('soort: uitgeleend, geleend, doorgeleend', () => {
  assert.equal(L.kindOf(it({ to_name: 'Jan' })), 'out');
  assert.equal(L.kindOf(it({ from_name: 'Piet' })), 'in');
  assert.equal(L.kindOf(it({ from_name: 'Piet', to_name: 'Jan' })), 'through');
  const items = [it({ id: 'a', to_name: 'Jan' }), it({ id: 'b', from_name: 'Piet' }), it({ id: 'c', from_name: 'Piet', to_name: 'Jan' }), it({ id: 'd', to_name: 'X', returned_at: '2026-12-01T10:00:00Z' })];
  assert.deepEqual(L.outList(items, T).map(x => x.id).sort(), ['a', 'c'], 'doorgeleend staat bij uitgeleend');
  assert.deepEqual(L.inList(items, T).map(x => x.id).sort(), ['b', 'c'], 'en bij geleend');
  assert.deepEqual(L.history(items).map(x => x.id), ['d']);
});

test('volgende herinnering: na het ritme, of eerder: de dag voor de terugdatum', () => {
  assert.equal(L.nextReminder(14, null, T), '2026-12-22');
  assert.equal(L.nextReminder(14, '2026-12-15', T), '2026-12-14');
  assert.equal(L.nextReminder(14, '2026-12-30', T), '2026-12-22');
  assert.equal(L.nextReminder(14, '2026-12-01', T), '2026-12-22', 'terugdatum voorbij: gewoon het ritme');
  assert.equal(L.nextReminder(null, '2026-12-15', T), '2026-12-14', 'geen ritme: alleen de terugdatum');
  assert.equal(L.nextReminder(null, null, T), null, 'nooit');
  assert.equal(L.nextReminder(null, '2026-12-09', T), null, 'morgen terug en al herinnerd');
  assert.equal(L.nextReminder(14, '2026-12-09', T, true), '2026-12-09', 'net ingevoerd, morgen terug: op de dag zelf');
});

test('vraag het terug: berichtje en verloop', () => {
  assert.equal(L.askText(it({ to_name: 'Jan', what: 'boormachine', since: '2026-11-03' }), T), 'Hoi Jan! Je hebt nog iets van ons: boormachine (sinds 3 nov). Wanneer kan het terugkomen?');
  assert.match(L.askText(it({ from_name: 'Piet', to_name: 'Jan', due: '2026-12-01' }), T), /van Piet, via ons: .* We hadden 1 dec afgesproken\./);
  assert.equal(L.logText(L.logEntry('ask', 'Jan')), 'Teruggevraagd aan Jan');
});

test('even nagaan: aan de beurt of verstuurd en nog niet beantwoord', () => {
  assert.equal(L.needsCheck(it({ to_name: 'Jan', remind_next: '2026-12-08' }), T), true);
  assert.equal(L.needsCheck(it({ to_name: 'Jan', remind_next: '2026-12-09' }), T), false);
  assert.equal(L.needsCheck(it({ to_name: 'Jan', remind_next: '2026-12-22', reminded_on: '2026-12-08' }), T), true);
  assert.equal(L.needsCheck(it({ to_name: 'Jan', remind_days: null, due: '2026-12-09', remind_next: T }), T), true, 'alleen een terugdatum');
  assert.equal(L.needsCheck(it({ to_name: 'Jan', remind_days: null }), T), false, 'geen herinnering');
  assert.equal(L.needsCheck(it({ to_name: 'Jan', remind_next: '2026-12-01', returned_at: '2026-12-02T00:00:00Z' }), T), false, 'al terug');
});

test('afvinken: doorgeleend eerst terug bij ons, daarna helemaal terug', () => {
  const thr = it({ from_name: 'Piet', to_name: 'Jan' });
  const a = L.tickChange(thr, 'out');
  assert.deepEqual(a.patch, { to_name: '' });
  assert.equal(a.done, false);
  assert.equal(L.logText(a.log), 'Terug van Jan');
  const b = L.tickChange(thr, 'in');
  assert.ok(b.patch.returned_at && b.done);
  assert.equal(L.logText(b.log), 'Teruggegeven aan Piet');
  const c = L.tickChange(it({ to_name: 'Jan' }), 'out');
  assert.ok(c.done); assert.equal(L.logText(c.log), 'Terug');
});

test('volgorde: te laat, dan nagaan, dan het langst weg', () => {
  const list = L.sortOpen([
    it({ id: 'new', to_name: 'A', since: '2026-12-01', remind_next: '2026-12-15' }),
    it({ id: 'old', to_name: 'B', since: '2026-10-01', remind_next: '2026-12-15' }),
    it({ id: 'check', to_name: 'C', since: '2026-11-20', remind_next: '2026-12-08' }),
    it({ id: 'late', to_name: 'D', since: '2026-11-25', due: '2026-12-01' }),
  ], T);
  assert.deepEqual(list.map(x => x.id), ['late', 'check', 'old', 'new']);
});

test('duur en datum in gewone taal', () => {
  assert.equal(L.duration(T, T), 'vandaag');
  assert.equal(L.duration('2026-12-07', T), '1 dag');
  assert.equal(L.duration('2026-11-30', T), '8 dagen');
  assert.equal(L.duration('2026-11-10', T), '4 weken');
  assert.equal(L.duration('2026-08-01', T), '4 maanden');
  assert.equal(L.duration('2024-11-01', T), '2 jaar');
  assert.equal(L.fmtDate('2026-11-03', T), '3 nov');
  assert.equal(L.fmtDate('2025-11-03', T), '3 nov 2025');
});

test('namen om in te vullen: vaakst gebruikt eerst, zonder dubbele', () => {
  const items = [it({ to_name: 'Jan' }), it({ to_name: 'jan ' }), it({ from_name: 'Piet' }), it({ from_name: 'Anna', to_name: 'Jan' })];
  assert.deepEqual(L.names(items), ['Jan', 'Anna', 'Piet']);
});

test('tegel in de hub', () => {
  assert.equal(L.tileStatus([], 'u1', T).line, 'Niets uitgeleend of geleend');
  const items = [it({ id: 'a', what: 'Boor', to_name: 'Jan', since: '2026-11-01', remind_next: '2026-12-20', member_id: 'u1' }), it({ id: 'b', what: 'Ladder', from_name: 'Piet', since: '2026-12-01', remind_next: '2026-12-20' })];
  const s = L.tileStatus(items, 'u1', T);
  assert.equal(s.line, '1 uitgeleend · 1 geleend');
  assert.equal(s.sub, 'Boor: 5 weken weg');
  assert.ok(!s.today);
  items[1].remind_next = T; items[1].member_id = 'u1';
  assert.equal(L.tileStatus(items, 'u1', T).sub, 'Ladder even nagaan');
  assert.equal(L.tileStatus(items, 'u1', T, false).sub, 'Boor: 5 weken weg', 'herinneringen uit');
  items[0].due = '2026-12-01';
  const late = L.tileStatus(items, 'u1', T);
  assert.equal(late.sub, 'Boor: terug sinds 1 dec'); assert.ok(late.today);
});

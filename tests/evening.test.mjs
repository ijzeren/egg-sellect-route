// Avondmelding: wat erin komt, voor wie en wanneer (supabase/functions/push/evening.js) en het voorbeeld in de hub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eveningBundle, eveningPrefs, nextReminder, addDays } from '../supabase/functions/push/evening.js';
import { preview } from '../shared/push.js';

const T = '2026-12-22'; // dinsdag
const lend = o => ({ id: o.id || o.what, member_id: 'u1', what: 'boor', from_name: '', to_name: '', since: '2026-11-03', due: null, remind_days: 14, remind_next: T, reminded_on: null, ...o });
const members = [{ user_id: 'u1', name: 'Anna' }, { user_id: 'u2', name: 'Bas' }];
const open = who => ({ who, done_at: null }), done = who => ({ who, done_at: '2026-12-20T10:00:00Z' });
const list = o => ({ id: 'l1', name: 'Kleding', shared: true, created_by: 'u1', on_date: addDays(T, 1), trip_id: null, items: [], ...o });
const bundle = o => eveningBundle({ day: T, userId: 'u1', members, ...o });

test('niets te melden: geen melding', () => {
  assert.equal(bundle({}), null);
  assert.equal(bundle({ lend: [lend({ to_name: 'Jan', remind_next: '2026-12-23' })], lists: [list({ items: [done('Anna')] })] }), null);
});

test('uitlenen: morgen terug, ritme, te laat; alleen voor wie het regelt', () => {
  const m = bundle({ lend: [
    lend({ id: 'a', to_name: 'Jan' }), lend({ id: 'b', what: 'ladder', from_name: 'Piet', due: '2026-12-23' }),
    lend({ id: 'c', what: 'tent', to_name: 'Eva', member_id: 'u2' }), lend({ id: 'd', what: 'zaag', to_name: 'Jan', due: '2026-12-01' }),
  ] });
  assert.equal(m.title, 'Uitlenen'); assert.equal(m.url, './lending/');
  assert.deepEqual(m.body.split('\n'), ['Morgen terug naar Piet: ladder', 'Ligt boor nog bij Jan?', 'Ligt zaag nog bij Jan? Afgesproken was 1 dec.']);
  assert.deepEqual(m.lendIds, ['b', 'a', 'd']);
  assert.equal(bundle({ lend: [lend({ from_name: 'Piet' })] }).body, 'Heb je boor van Piet nog?');
  assert.equal(bundle({ lend: [lend({ from_name: 'Piet', to_name: 'Jan', due: T })] }).body, 'Vandaag terug naar Piet: boor (ligt bij Jan)');
});

test('uitlenen: een tweede telefoon met een later tijdstip krijgt dezelfde avond ook de melding', () => {
  assert.ok(bundle({ lend: [lend({ to_name: 'Jan', remind_next: '2027-01-05', reminded_on: T })] }));
  assert.equal(bundle({ lend: [lend({ to_name: 'Jan', remind_next: '2027-01-05', reminded_on: '2026-12-21' })] }), null);
});

test('na versturen wordt de terugdatum niet overgeslagen', () => {
  // Uitgeleend op 22 dec, om de 2 weken, terug op 11 jan: eerst 5 jan, dan 10 jan (niet pas 19 jan).
  const first = nextReminder(14, '2027-01-11', T, true);
  assert.equal(first, '2027-01-05');
  assert.equal(nextReminder(14, '2027-01-11', first), '2027-01-10');
  assert.equal(nextReminder(14, '2027-01-11', '2027-01-10'), '2027-01-24');
});

test('paklijsten: 3 dagen en 1 dag voor vertrek, eigen spullen en de rest', () => {
  const items = [open('Anna'), open('anna '), open('Iedereen'), done('Anna'), open('Bas'), open(''), open('Opa')];
  assert.equal(bundle({ lists: [list({ items })] }).body, 'Kleding, morgen weg: nog 3 dingen voor jou en 2 voor de rest');
  assert.equal(bundle({ lists: [list({ items, on_date: addDays(T, 3) })] }).body, 'Kleding, vrijdag weg: nog 3 dingen voor jou en 2 voor de rest');
  for (const n of [0, 2, 4]) assert.equal(bundle({ lists: [list({ items, on_date: addDays(T, n) })] }), null, `${n} dagen`);
  assert.equal(bundle({ lists: [list({ items: [open('')] })] }).body, 'Kleding, morgen weg: nog 1 ding in te pakken');
  assert.equal(bundle({ lists: [list({ items: [open('Bas')] })] }), null, 'alleen iets voor een ander gezinslid');
});

test('paklijsten: een privélijst van een ander telt niet mee', () => {
  const secret = list({ shared: false, created_by: 'u2', items: [open('')] });
  assert.equal(bundle({ lists: [secret] }), null);
  assert.ok(eveningBundle({ day: T, userId: 'u2', members, lists: [secret] }));
});

test('vakantie: lijsten bij elkaar, met de datum van de vakantie', () => {
  const trips = [{ id: 't1', name: 'Texel', start_on: addDays(T, 3) }];
  const m = bundle({ trips, lists: [list({ trip_id: 't1', items: [open('Anna')] }), list({ id: 'l2', trip_id: 't1', on_date: null, items: [open('Iedereen')] })] });
  assert.equal(m.body, 'Texel, vrijdag weg: nog 2 dingen voor jou');
  assert.equal(m.url, './packing/?trip=t1'); assert.equal(m.title, 'Paklijsten');
});

test('twee apps: één melding, hooguit vier regels', () => {
  const m = bundle({ lists: [list({ items: [open('Anna')] })], lend: ['a', 'b', 'c', 'd', 'e'].map(id => lend({ id, what: id, to_name: 'Jan' })) });
  assert.equal(m.title, 'Thuis'); assert.equal(m.url, './?view=home');
  const lines = m.body.split('\n');
  assert.equal(lines.length, 4); assert.match(lines[0], /^Kleding/); assert.equal(lines[3], 'En nog 3 meer');
  assert.equal(m.lendIds.length, 5);
});

test('instelling: nieuw, oud (alleen Uitlenen) en uit', () => {
  assert.deepEqual(eveningPrefs({ evening: { time: '19:30', lend: true, pack: true }, lend: null }), { time: '19:30', lend: true, pack: true });
  assert.deepEqual(eveningPrefs({ lend: { time: '19:00' } }), { time: '19:00', lend: true, pack: false });
  assert.equal(eveningPrefs({ walkday: '07:00', evening: null, lend: null }), null);
  assert.equal(eveningPrefs(null), null);
});

test('voorbeeld in de hub: eerste avond met een melding, en na het tijdstip niet meer vanavond', () => {
  const data = { userId: 'u1', members, trips: [], lists: [list({ on_date: '2026-12-30', items: [open('Anna')] })], lend: [lend({ to_name: 'Jan' })] };
  const p = { time: '19:30', lend: true, pack: true };
  assert.equal(preview(data, p, new Date(2026, 11, 22, 12)).days, 0);
  assert.equal(preview(data, p, new Date(2026, 11, 22, 22)).days, 1);
  assert.equal(preview(data, { ...p, lend: false }, new Date(2026, 11, 22, 12)).day, '2026-12-27');
  assert.equal(preview(data, { ...p, lend: false, pack: false }, new Date(2026, 11, 22, 12)), null);
});

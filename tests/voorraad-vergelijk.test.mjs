// scripts/voorraad-vergelijk.mjs: oud per dag (bevroren berekening), inplugpunt voor de nieuwe, en de R2-poort.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyseTeam } from '../scripts/voorraad-vergelijk.mjs';

const vis = (id, date, eggs, extra = {}) => ({ id: `${id}_${date}`, address_id: id, date, status: 'sold', eggs, updated_by: 'u1', updated_at: `${date}T10:00:00+00:00`, ...extra });
const rows = {
  addresses: [{ id: 'a1' }, { id: 'a2' }, { id: 'a3', deleted: true }, { id: 'a4' }],
  stock_events: [{ id: 'd1', date: '2026-12-02', kind: 'delivery', ordered: 600, delivered: 600, broken: 0 },
    { id: 'd2', date: '2026-12-09', kind: 'delivery', ordered: 600, delivered: null, broken: 0 },
    { id: 'd3', date: '2026-12-09', kind: 'delivery', ordered: 100, delivered: null, broken: 0 }],
  visits: [vis('a1', '2026-12-02', 300), vis('a1', '2026-12-16', 20), vis('a2', '2026-12-16', 20, { sold_at: '2026-12-16T09:00:00+00:00' }),
    vis('a3', '2026-12-16', 30, { deleted: true }), vis('a4', '2026-12-16', 12, { deleted: true }), vis('a4', '2026-12-15', 6, { status: 'nothome' })],
};
const opts = { from: '2026-12-01', to: '2026-12-17', r1: '2026-12-14', members: { u1: 'Sanne' } };

test('oud per dag, open leveringen en datums met twee leveringen', () => {
  const r = analyseTeam(rows, opts);
  assert.equal(r.days.find(d => d.date === '2026-12-01').old, null);
  assert.equal(r.days.find(d => d.date === '2026-12-02').old, 300);
  assert.equal(r.days.find(d => d.date === '2026-12-17').old, 260);
  assert.deepEqual(r.openPast.map(e => e.id), ['d2', 'd3']);
  assert.deepEqual(r.doubles.map(d => [d.date, d.n]), [['2026-12-09', 2]]);
});

test('poort: (a) verkoop zonder sold_at sinds R1, (b) verkoop weg met verwijderd adres; met naam', () => {
  const g = analyseTeam(rows, opts).gate;
  assert.deepEqual(g.a.map(x => [x.id, x.by]), [['a1_2026-12-16', 'Sanne']]);
  assert.deepEqual(g.b.map(x => x.id), ['a3_2026-12-16']);
  assert.equal(g.cleared, 1, '"Invoer gewist" bij een bestaand adres is geen overtreding');
  assert.equal(g.c, null, 'zonder nieuwe berekening geen (c)');
  assert.equal(g.ok, false);
  const clean = { ...rows, visits: rows.visits.filter(v => v.address_id !== 'a3' && v.id !== 'a1_2026-12-16') };
  assert.equal(analyseTeam(clean, opts).gate.ok, true);
  assert.equal(analyseTeam(rows, { ...opts, to: '2027-01-05', today: '2027-01-05' }).gate.a.length, 0, 'alleen de laatste 14 dagen');
});

test('nieuwe berekening inpluggen: verschil met reden, onverklaard vóór R1 = poort (c)', () => {
  const NEW = ({ stock, visits }) => T => T < '2026-12-02' ? null : ({ stock: T === '2026-12-03' ? 999 : T === '2026-12-09' ? 1 : 300 - (T >= '2026-12-16' ? 40 : 0) });
  const r = analyseTeam({ ...rows, visits: rows.visits.filter(v => v.address_id !== 'a3' && v.id !== 'a1_2026-12-16') }, { ...opts, NEW });
  const d3 = r.days.find(d => d.date === '2026-12-03'), d9 = r.days.find(d => d.date === '2026-12-09');
  assert.equal(d3.diff, 699); assert.deepEqual(d3.reasons, []);
  assert.ok(d9.reasons.includes('open levering (niet bevestigd)') && d9.reasons.includes('twee leveringen op één dag'));
  assert.deepEqual(r.gate.c.map(x => x.date), ['2026-12-03']);
  assert.equal(r.gate.ok, false);
});

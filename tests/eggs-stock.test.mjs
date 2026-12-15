// Egg-sellent voorraad (v3.30): één rekenregel, stockNow. Getallen uit het geteste prototype (plan §2, §6 R2), de repro's
// 01-07 en het rekenvoorbeeld van de schermen. Oud = de bevroren berekening van vóór v3.30 (scripts/lib/stock-old.mjs).
process.env.TZ = 'Europe/Amsterdam';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as N from '../scripts/lib/stock-new.mjs';
import { makeStockAt } from '../scripts/lib/stock-old.mjs';

const { makeStockNow, addDays, dow } = N;
const html = readFileSync(new URL('../eggs/index.html', import.meta.url), 'utf8');
const lib = readFileSync(new URL('../scripts/lib/stock-new.mjs', import.meta.url), 'utf8');
const between = src => src.slice(src.indexOf('// >>> stock-now'), src.indexOf('// <<< stock-now'));
const line = (src, name) => (src.match(new RegExp(`^const ${name} = [^\\n]+`, 'm')) || [null])[0];
const grab = name => { const i = html.indexOf(`function ${name}(`); assert.ok(i > 0, name); let d = 0, j = html.indexOf('{', i);
  for (; j < html.length; j++) { if (html[j] === '{') d++; else if (html[j] === '}' && --d === 0) break; } return html.slice(i, j + 1); };

const v = (date, eggs, status = 'sold', addressId = 'a1') => ({ id: addressId + '_' + date, addressId, date, eggs, status });
const t = (d, hm) => `${d}T${hm}:00+01:00`;
const FAR = '2099-01-01'; // geen bestelling telt vooruit mee (historie)
const NEW = (stock, visits, from = FAR) => makeStockNow({ stock, visits, from });
const OLD = (stock, visits) => makeStockAt({ stock, visits });
const expPer = per => (a, b) => { let s = 0; for (let d = a; d <= b; d = addDays(d, 1)) if ([3, 4, 5].includes(dow(d))) s += per; return s; };
const settings = { marginPct: 10, deliveryDow: 3, orderRound: 30 };
// zoals supplyPlan in de app, met een vaste verwachte verkoop
function plan({ stock, visits, from, T, expected, s = settings }){
  const D = N.adviceDay(stock, T, s.deliveryDow), st = makeStockNow({ stock, visits, from })(T), stockN = st ? st.stock : 0;
  const onWay = stock.filter(e => N.liveDel(e) && e.date > T && e.date < D).reduce((x, e) => x + N.delNet(e), 0);
  const period = expected(D, addDays(D, 6));
  return { D, onWay, period, ...N.adviceCalc({ stock: stockN, onWay, before: expected(T, addDays(D, -1)), period, marginPct: s.marginPct, round: s.orderRound }) };
}

test('scripts/lib/stock-new.mjs is letterlijk de rekenregel uit eggs/index.html', () => {
  assert.ok(between(html).length > 2000);
  assert.equal(between(lib), between(html));
  for (const n of ['pad', 'ymd', 'pd', 'addDays', 'dow', 'tsMs', 'DEC', 'isAdjust', 'nextOnDow']) assert.equal(line(lib, n), line(html, n), n);
});

test('de oude berekening is uit de app (geen FIFO, geen vóór/na de ronde, geen stockAt)', () => {
  for (const x of ['function stockAt(', 'function periodHistory(', 'function countAfterDelivery(', 'Eerst verkopen', 'stcountfix', 'stmoment', "data-field=\"order\"", "f === 'order'", 'Voorraad per dag', 'Marge per levering'])
    assert.ok(!html.includes(x), x);
  assert.match(grab('supplyPlan'), /stockNow\(T\)/);
  assert.match(grab('supplyPlan'), /adviceDay\(/);
});

// ---- (a) productie 18–26 nov 2026
const STOCK = [
  { id: 'd1', date: '2026-11-18', kind: 'delivery', ordered: 690, delivered: 690, broken: 0 },
  { id: 'c1', date: '2026-11-22', kind: 'count', counted: 0 },
  { id: 'd2', date: '2026-11-25', kind: 'delivery', ordered: 780, delivered: 780, broken: 1 },
  { id: 'c2', date: '2026-11-25', kind: 'count', counted: 779 }];
const SALES = [v('2026-11-18', 324), v('2026-11-19', 330), v('2026-11-20', 6), v('2026-11-25', 334), v('2026-11-26', 274)];
const startC2 = STOCK.map(e => e.id === 'c2' ? { ...e, moment: 'start' } : e);

test('invariant: telling vóór de ronde → 445 op 25 nov en 171 op 26 nov', () => {
  const r = NEW(startC2, SALES)('2026-11-26'), d = r.days.find(x => x.date === '2026-11-25');
  assert.deepEqual([r.stock, r.diffs.c2.diff, d.begin, d.inn, d.sold, d.end], [171, 0, 0, 779, 334, 445]);
  assert.equal(NEW(startC2, SALES)('2026-11-25').stock, 445);
  assert.equal(NEW(STOCK.filter(e => e.id !== 'c2'), SALES)('2026-11-25').stock, 445, 'zonder telling: elke verkoop gaat meteen af');
});

test('varianten: oude telling zonder moment (505), correcties (167), kapot achteraf (189), kapot 1 → 2', () => {
  const r = NEW(STOCK, SALES)('2026-11-26');
  assert.deepEqual([r.stock, r.diffs.c2.diff], [505, 334]);
  const adj = [...startC2, { id: 'a1', date: '2026-11-26', kind: 'adjust', qty: -6 }, { id: 'a2', date: '2026-11-26', kind: 'adjust', qty: 2 }, { id: 'a3', date: '2026-11-26', kind: 'adjust', qty: null }];
  assert.deepEqual([NEW(adj, SALES)('2026-11-26').stock, NEW(adj, SALES)('2026-11-25').stock], [167, 445]);
  assert.equal(NEW(STOCK.filter(e => e.kind === 'delivery').map(e => e.id === 'd2' ? { ...e, broken: 13 } : e), SALES)('2026-11-26').stock, 189);
  const k = NEW(startC2.map(e => e.id === 'd2' ? { ...e, broken: 2 } : e), SALES)('2026-11-26');
  assert.deepEqual([k.diffs.c2.before, k.diffs.c2.diff, k.stock], [778, 1, 171]);
});

test('zonder tijden rekent stockNow precies als de oude berekening (17-27 nov, beide tellingen)', () => {
  for (const st of [STOCK, startC2]) for (let D = '2026-11-17'; D <= '2026-11-27'; D = addDays(D, 1)) {
    const o = OLD(st, SALES)(D), n = NEW(st, SALES)(D);
    assert.equal(n ? n.stock : null, o ? o.stock : null, D);
  }
});

test('met tijden: ochtend- en avondtelling, levering met tijd zonder getimede telling ervoor', () => {
  const ts = [v('2026-11-18', 324), v('2026-11-19', 330), v('2026-11-20', 6),
    { ...v('2026-11-25', 100, 'sold', 'x1'), soldAt: t('2026-11-25', '10:00') }, { ...v('2026-11-25', 234, 'sold', 'x2'), soldAt: t('2026-11-25', '13:00') }, v('2026-11-26', 274)];
  const morning = STOCK.map(e => e.id === 'c2' ? { ...e, at: t('2026-11-25', '08:00'), moment: 'start' } : e);
  assert.deepEqual([NEW(morning, ts)('2026-11-25').stock, NEW(morning, ts)('2026-11-26').stock], [445, 171]);
  const evening = STOCK.map(e => e.id === 'c2' ? { ...e, counted: 445, at: t('2026-11-25', '20:00') } : e);
  assert.deepEqual([NEW(evening, ts)('2026-11-25').stock, NEW(evening, ts)('2026-11-26').stock], [445, 171]);
  assert.equal(NEW(startC2.map(e => e.id === 'd2' ? { ...e, at: t('2026-11-25', '07:55') } : e), SALES)('2026-11-26').stock, 171, 'v2-fout 1 (950)');
});

// ---- (b) repro 01-07
test('repro 01: moment van tellen', () => {
  const base = [{ id: 'd', date: '2026-12-02', kind: 'delivery', ordered: 600, delivered: 600, broken: 0 }];
  const sales = [v('2026-12-02', 300)], salesT = [{ ...v('2026-12-02', 300), soldAt: t('2026-12-02', '11:00') }];
  for (const m of ['end', 'start', null]) { const st = [...base, { id: 'c', date: '2026-12-02', kind: 'count', counted: 300, moment: m }];
    assert.equal(NEW(st, sales)('2026-12-02').stock, OLD(st, sales)('2026-12-02').stock, `01A moment ${m}`); }
  assert.equal(NEW([...base, { id: 'c', date: '2026-12-02', kind: 'count', counted: 300, at: t('2026-12-02', '20:00'), moment: 'end' }], salesT)('2026-12-02').stock, 300, '01A Nu 20:00');
  assert.equal(NEW([...base, { id: 'c', date: '2026-12-02', kind: 'count', counted: 600, at: t('2026-12-02', '08:00'), moment: 'start' }], salesT)('2026-12-02').stock, 300, '01B Nu 08:00');
  const ord = [{ id: 'd', date: '2026-12-02', kind: 'delivery', ordered: 600, delivered: null, broken: 0 }];
  assert.equal(NEW([...ord, { id: 'c', date: '2026-12-02', kind: 'count', counted: 0, at: t('2026-12-02', '08:00') }], salesT, '2026-12-01')('2026-12-02').stock, 300, '01C');
  assert.equal(NEW([...base, { id: 'c', date: '2026-12-02', kind: 'count', counted: 300, at: t('2026-12-02', '20:00') }], salesT)('2026-12-03').stock, 300, '01D');
});

test('repro 02: twee tellingen op één dag, nagekomen levering', () => {
  const d = { id: 'd', date: '2026-12-02', kind: 'delivery', ordered: 600, delivered: 600, broken: 0 };
  const cA = { id: 'cA', date: '2026-12-03', kind: 'count', counted: 280, moment: 'end' }, cB = { id: 'cB', date: '2026-12-03', kind: 'count', counted: 270, moment: 'end' };
  const sales = [v('2026-12-02', 300), v('2026-12-03', 20)];
  assert.deepEqual([NEW([d, cA, cB], sales)('2026-12-03').stock, NEW([d, cB, cA], sales)('2026-12-03').stock], [270, 270], 'beide volgordes gelijk');
  const s2 = [v('2026-12-02', 300), { ...v('2026-12-03', 20), soldAt: t('2026-12-03', '11:00') }];
  assert.deepEqual([NEW([d, { ...cA, at: t('2026-12-03', '19:00') }, { ...cB, at: t('2026-12-03', '20:00') }], s2)('2026-12-03').stock,
    NEW([d, { ...cB, at: t('2026-12-03', '20:00') }, { ...cA, at: t('2026-12-03', '19:00') }], s2)('2026-12-03').stock], [270, 270]);
  const d2 = { id: 'd2', date: '2026-12-09', kind: 'delivery', ordered: 600, delivered: 600, broken: 0 };
  const cs = { id: 'cs', date: '2026-12-09', kind: 'count', counted: 880, moment: 'start', at: t('2026-12-09', '08:00') };
  const s3 = [...sales, { ...v('2026-12-09', 300), soldAt: t('2026-12-09', '11:00') }];
  const n60 = { id: 'd3', date: '2026-12-09', kind: 'delivery', ordered: null, delivered: 60, broken: 0 };
  const q = N.deliveryQuestion([d, cA, d2, cs], n60);
  assert.equal(q && q.id, 'cs', 'vraag: lag hij er al om 08:00?');
  assert.equal(NEW([d, cA, d2, cs, N.deliveryAnswer(n60, q, 'nee')], s3)('2026-12-09').stock, 640, 'Nee: kwam erna');
  assert.equal(NEW([d, cA, d2, cs, N.deliveryAnswer(n60, q, 'ja')], s3)('2026-12-09').stock, 580, 'Ja: zat in de telling');
});

test('repro 03: begintelling telt mee; oude levering achteraf', () => {
  const sales = [v('2026-12-02', 50), v('2026-12-03', 40)], c0 = { id: 'c0', date: '2026-12-01', kind: 'count', counted: 200, moment: 'end' };
  assert.deepEqual([OLD([c0], sales)('2026-12-03'), NEW([c0], sales)('2026-12-03').stock], [null, 110]);
  const d500 = { id: 'd', date: '2026-12-09', kind: 'delivery', ordered: 500, delivered: 500 };
  assert.equal(NEW([c0, d500], sales)('2026-12-09').stock, 610);
  const s3 = [v('2026-11-26', 300), ...sales], dd = { id: 'd', date: '2026-12-01', kind: 'delivery', ordered: 500, delivered: 500 }, old = { id: 'd0', date: '2026-11-25', kind: 'delivery', ordered: 100, delivered: 100 };
  assert.deepEqual(N.backdateNotice({ stock: [dd], visits: s3, from: FAR, T: '2026-12-03', delivery: old }), { type: 'warn', before: 410, after: 210 });
  const cnt = { id: 'cx', date: '2026-12-02', kind: 'count', counted: 400, moment: 'end' };
  const b = N.backdateNotice({ stock: [dd, cnt], visits: s3, from: FAR, T: '2026-12-03', delivery: old });
  assert.equal(b.type, 'info'); assert.equal(b.stock, 360, 'met een telling erna: voorraad nu blijft');
});

test('repro 04: levering vooruit ingevuld telt pas op de leverdag', () => {
  const st = [{ id: 'd1', date: '2026-12-02', kind: 'delivery', ordered: 600, delivered: 600 }, { id: 'd2', date: '2026-12-16', kind: 'delivery', ordered: 600, delivered: 600 }];
  assert.equal(NEW(st, [v('2026-12-02', 200), v('2026-12-03', 150)])('2026-12-04').stock, 250);
});

test('repro 05: open bestelling telt mee vanaf stock_from; niet gekomen; advies voor de dag ná de laatste bestelling', () => {
  const d1 = { id: 'd1', date: '2026-12-02', kind: 'delivery', ordered: 600, delivered: 600 };
  const sales = [v('2026-12-02', 200), v('2026-12-03', 200), v('2026-12-09', 150)];
  const ord = { id: 'd2', date: '2026-12-09', kind: 'delivery', ordered: 600, delivered: null };
  assert.equal(NEW([d1, ord], sales, '2026-12-01')('2026-12-10').stock, 650);
  assert.equal(NEW([d1, ord], sales, '2026-12-10')('2026-12-10').stock, 50, 'van vóór stock_from: telt niet stil mee');
  const missed = [d1, { ...ord, delivered: 0 }];
  assert.deepEqual([NEW(missed, sales, '2026-12-01')('2026-12-10').stock, NEW(missed, sales, '2026-12-01')('2026-12-10').open], [50, 0]);
  assert.equal(OLD(missed, sales)('2026-12-10').stock, 50, 'oude telefoons zien niet gekomen ook als 0');
  assert.equal(plan({ stock: [d1, ord], visits: sales, from: '2026-12-01', T: '2026-12-10', expected: expPer(100) }).advice, 0, '05A: was 480');
  const thu = { id: 'd3', date: '2026-12-17', kind: 'delivery', ordered: 600, delivered: null };
  const p = plan({ stock: [d1, { ...ord, delivered: 600 }, thu], visits: sales, from: '2026-12-01', T: '2026-12-11', expected: expPer(250) });
  assert.deepEqual([p.D, p.onWay], ['2026-12-23', 600], '05B: bestelling op do 17 dec telt mee');
});

test('repro 06: dubbel ingevoerd, adres weggehaald', () => {
  const dA = { id: 'x1', date: '2026-12-09', kind: 'delivery', ordered: 600, delivered: 600 }, dB = { id: 'x2', date: '2026-12-09', kind: 'delivery', ordered: null, delivered: 600 };
  const sales = [v('2026-12-09', 300)];
  assert.deepEqual([NEW([dA, dB], sales)('2026-12-10').stock, NEW([dA, dB], sales)('2026-12-10').dups], [900, ['2026-12-09']]);
  assert.deepEqual(NEW([{ ...dA, dupOk: true }, { ...dB, dupOk: true }], sales)('2026-12-10').dups, []);
  assert.deepEqual(NEW([{ ...dA, dupOk: true }, dB], sales)('2026-12-10').dups, ['2026-12-09']);
  assert.deepEqual(NEW([dA, { ...dB, delivered: 0, ordered: 600 }], sales)('2026-12-10').dups, [], 'niet gekomen telt niet als dubbel');
  const f1 = { id: 'f1', date: '2026-12-16', kind: 'delivery', ordered: 600, delivered: null }, f2 = { ...f1, id: 'f2' };
  assert.deepEqual(NEW([dA, f1, f2], [], '2026-12-01')('2026-12-10').dups, ['2026-12-16'], 'ook twee bestellingen vooruit');
  const h1 = { id: 'h1', date: '2026-10-07', kind: 'delivery', ordered: 600, delivered: 300 }, h2 = { ...h1, id: 'h2' };
  assert.deepEqual(NEW([h1, h2, dA], [], '2026-12-01')('2026-12-10').dups, [], 'ouder dan 14 dagen: niet melden');
  const d = { id: 'd', date: '2026-12-02', kind: 'delivery', ordered: 600, delivered: 600 };
  const vis = [v('2026-12-02', 30, 'sold', 'a1'), v('2026-12-02', 270, 'sold', 'a2'), v('2026-12-09', 30, 'sold', 'a1'), v('2026-12-09', 200, 'sold', 'a2')];
  assert.equal(NEW([d], vis)('2026-12-10').stock, 70, '06B bezoeken blijven');
  assert.equal(NEW([d, { id: 'c', date: '2026-12-05', kind: 'count', counted: 300, moment: 'end' }], vis)('2026-12-10').diffs.c.diff, 0, '06C');
});

test('repro 07: naar boven afronden (over ≥ marge), verkocht zonder bevestiging, kapot ≤ geleverd', () => {
  const d1 = { id: 'd1', date: '2026-12-02', kind: 'delivery', ordered: 600, delivered: 600 };
  for (const per of [137, 140, 145]) {
    const p = plan({ stock: [d1], visits: [v('2026-12-02', 590)], from: FAR, T: '2026-12-10', expected: expPer(per) });
    assert.ok(p.leftover >= Math.round(p.period * 0.1) && p.advice % 30 === 0, `${per}: ${p.advice}/${p.leftover}`);
  }
  assert.equal(N.adviceCalc({ stock: 0, onWay: 0, before: 0, period: 600, marginPct: 10, round: 30 }).advice, 660, 'precies op 30: niet extra');
  assert.equal(N.adviceCalc({ stock: 900, onWay: 0, before: 0, period: 600, marginPct: 10, round: 30 }).advice, 0);
  const sales = [v('2026-12-02', 300), v('2026-12-03', 300), v('2026-12-09', 400)], o2 = { id: 'd2', date: '2026-12-09', kind: 'delivery', ordered: 600, delivered: null };
  assert.deepEqual([OLD([d1, o2], sales)('2026-12-10').stock, NEW([d1, o2], sales, '2026-12-01')('2026-12-10').stock], [-400, 200]);
  assert.equal(NEW([{ id: 'd', date: '2026-12-02', kind: 'delivery', ordered: 60, delivered: 60, broken: 90 }], [])('2026-12-03').stock, 0);
});

// ---- (c) rekenvoorbeeld van de schermen (stand A en B)
const FROM = '2026-12-07';
const base = [
  { id: 'd0', date: '2026-11-25', kind: 'delivery', ordered: 600, delivered: 600, broken: 0 },
  { id: 'd1', date: '2026-12-02', kind: 'delivery', ordered: 600, delivered: 600, broken: 0 },
  { id: 'c3', date: '2026-12-03', kind: 'count', counted: 38, moment: 'end' }];
const salesC = [v('2026-11-25', 300), v('2026-11-26', 262), v('2026-12-02', 300, 'sold', 'b'), v('2026-12-03', 262, 'sold', 'b')];
const sAll = [...salesC, { ...v('2026-12-09', 296, 'sold', 'x'), soldAt: t('2026-12-09', '10:30') }, { ...v('2026-12-10', 178, 'sold', 'y'), soldAt: t('2026-12-10', '10:30') }];
const d9 = { id: 'd9', date: '2026-12-09', kind: 'delivery', ordered: 600, delivered: null, broken: 0 };
const adj = { id: 'a6', date: '2026-12-10', kind: 'adjust', qty: -6, at: t('2026-12-10', '11:02') };

test('teldialoog op een leverdag: geen standaard; Nee schrijft at = telling + 1 s; Binnen vraagt het daarna niet opnieuw', () => {
  const ask = N.countPlan({ stock: [...base, d9], visits: salesC, from: FROM, T: '2026-12-09', now: t('2026-12-09', '08:15'), choice: 'now', counted: 34, id: 'c9' });
  assert.deepEqual([ask.canSave, ask.needsQuestion], [false, true], 'Bewaar uit tot Ja of Nee');
  const no = N.countPlan({ stock: [...base, d9], visits: salesC, from: FROM, T: '2026-12-09', now: t('2026-12-09', '08:15'), choice: 'now', counted: 34, answer: 'nee', id: 'c9' });
  const dn = no.stock.find(e => e.id === 'd9');
  assert.deepEqual([dn.delivered, N.validAt(dn) != null, new Date(dn.at).toTimeString().slice(0, 8), no.count.moment], [null, true, '08:15:01', 'start']);
  const A = [...no.stock, adj];
  const rA = NEW(A, sAll, FROM)('2026-12-10');
  assert.deepEqual([rA.stock, rA.open, rA.diffs.c9.before, rA.diffs.c9.diff], [154, 600, 38, -4], 'stand A');
  assert.equal(rA.days.find(d => d.date === '2026-12-09').end, 338);
  const bin = { ...A.find(e => e.id === 'd9'), delivered: 600, broken: 12 };
  assert.equal(N.deliveryQuestion(A.filter(e => e.id !== 'd9'), bin), null, 'heeft al een tijd: geen vraag');
  const B = A.map(e => e.id === 'd9' ? bin : e), rB = NEW(B, sAll, FROM)('2026-12-10');
  assert.deepEqual([rB.stock, rB.diffs.c9.diff, rB.days.find(d => d.date === '2026-12-09').end, rB.open], [142, -4, 326, 0], 'stand B');
  const yes = N.countPlan({ stock: [...base, d9], visits: salesC, from: FROM, T: '2026-12-09', now: t('2026-12-09', '08:15'), choice: 'now', counted: 34, answer: 'ja', id: 'c9' });
  const rY = NEW(yes.stock, salesC, FROM)('2026-12-09');
  assert.deepEqual([yes.stock.find(e => e.id === 'd9').delivered, rY.diffs.c9.before, rY.diffs.c9.diff], [600, 638, -604], 'Ja met 34: rood −604');
  assert.ok(N.bigDiff(-604, 638));
});

test('zonder tijd bij Nee: levering zonder getimede telling ervóór gaat terug naar het begin van de dag', () => {
  const st = [{ id: 'd', date: '2026-12-02', kind: 'delivery', ordered: 600, delivered: 600, at: t('2026-12-02', '08:00') },
    { id: 'c', date: '2026-12-02', kind: 'count', counted: 600, at: t('2026-12-02', '07:00'), deleted: true }];
  assert.equal(NEW(st, [])('2026-12-02').stock, 600);
  const moved = [{ id: 'd', date: '2026-12-02', kind: 'delivery', ordered: 600, delivered: 600 }, { id: 'c', date: '2026-12-03', kind: 'count', counted: 300, moment: 'end', at: t('2026-12-02', '20:00') }];
  assert.equal(NEW(moved, [v('2026-12-03', 50)])('2026-12-03').stock, 300, 'telling verplaatst door een oude telefoon: valt terug op moment');
});

test('Gisteravond: geen tijd, eind van gisteren; "Ja" bij een avondtelling zonder negatieve tussenstand', () => {
  const B = [...base, { id: 'c9', date: '2026-12-09', kind: 'count', counted: 34, at: t('2026-12-09', '08:15'), moment: 'start' }, { ...d9, delivered: 600, broken: 12, at: '2026-12-09T07:15:01.000Z' }, adj];
  const G = N.countPlan({ stock: B, visits: sAll, from: FROM, T: '2026-12-10', now: t('2026-12-10', '15:10'), choice: 'yesterday', counted: 326, id: 'cg' });
  assert.deepEqual([G.count.date, G.count.moment, 'at' in G.count], ['2026-12-09', 'end', false]);
  const rG = NEW(G.stock, sAll, FROM)('2026-12-10');
  assert.deepEqual([rG.diffs.cg.before, rG.diffs.cg.diff, rG.stock], [326, 0, 142]);
  const sJ = [...salesC, { ...v('2026-12-09', 296, 'sold', 'x'), soldAt: t('2026-12-09', '10:30') }];
  const j = N.countPlan({ stock: [...base, d9], visits: sJ, from: FROM, T: '2026-12-09', now: t('2026-12-09', '20:00'), choice: 'now', counted: 342, answer: 'ja', id: 'cj' });
  const rJ = NEW(j.stock, sJ, FROM)('2026-12-09');
  assert.deepEqual([j.count.moment, rJ.diffs.cj.diff, rJ.days.find(d => d.date === '2026-12-09').min >= 0], ['end', 0, true]);
  const late = { ...v('2026-12-09', 24, 'sold', 'z'), soldAt: t('2026-12-10', '09:00') }, dd = { id: 'd', date: '2026-12-09', kind: 'delivery', ordered: 600, delivered: 600 };
  assert.equal(NEW([dd, { id: 'cy', date: '2026-12-09', kind: 'count', counted: 576, moment: 'end' }], [late])('2026-12-10').diffs.cy.diff, 0, 'te laat ingevoerde verkoop vóór Gisteravond');
});

test('advies stand A en B (660 / 630), met bestelling op 16 dec 660 voor 23 dec, twee bestellingen 60', () => {
  const A = [...base, { id: 'c9', date: '2026-12-09', kind: 'count', counted: 34, at: t('2026-12-09', '08:15'), moment: 'start' }, { ...d9, at: '2026-12-09T07:15:01.000Z' }, adj];
  const B = A.map(e => e.id === 'd9' ? { ...e, delivered: 600, broken: 12 } : e);
  const exp = (a, b) => { let x = 0; for (let d = a; d <= b; d = addDays(d, 1)) x += d === '2026-12-10' ? 118 : [3, 4].includes(dow(d)) && d > '2026-12-10' ? 300 : 0; return x; };
  const pB = plan({ stock: B, visits: sAll, from: FROM, T: '2026-12-10', expected: exp });
  assert.deepEqual([pB.D, pB.atDel, pB.advice], ['2026-12-16', 24, 660]);
  assert.deepEqual([plan({ stock: A, visits: sAll, from: FROM, T: '2026-12-10', expected: exp }).atDel, plan({ stock: A, visits: sAll, from: FROM, T: '2026-12-10', expected: exp }).advice], [36, 630]);
  const o16 = { id: 'd16', date: '2026-12-16', kind: 'delivery', ordered: 600, delivered: null, broken: 0 };
  const p2 = plan({ stock: [...B, o16], visits: sAll, from: FROM, T: '2026-12-10', expected: exp });
  assert.deepEqual([p2.D, p2.onWay, p2.atDel, p2.advice], ['2026-12-23', 600, 24, 660]);
  const p3 = plan({ stock: [...B, o16, { ...o16, id: 'd16b' }], visits: sAll, from: FROM, T: '2026-12-10', expected: exp });
  assert.equal(p3.advice, 60);
});

test('oude levering achteraf (B1): info bij een telling erna, niets bij een gewone levering', () => {
  const B = [...base, { id: 'c9', date: '2026-12-09', kind: 'count', counted: 34, at: t('2026-12-09', '08:15'), moment: 'start' }, { ...d9, delivered: 600, broken: 12, at: '2026-12-09T07:15:01.000Z' }, adj];
  assert.deepEqual(N.backdateNotice({ stock: B, visits: sAll, from: FROM, T: '2026-12-10', delivery: { id: 'd8', kind: 'delivery', date: '2026-12-08', ordered: 60, delivered: 60, broken: 0 } }),
    { type: 'info', stock: 142, count: 'c9', diffWas: -4, diff: -64 });
  assert.equal(N.backdateNotice({ stock: B, visits: sAll, from: FROM, T: '2026-12-10', delivery: { id: 'dp', kind: 'delivery', date: '2026-12-10', ordered: 60, delivered: 60, broken: 0 } }).type, null);
});

test('levering na een telling invoeren (scherm 8): Ja 604, Nee 1264', () => {
  const T = '2026-12-23', c = { id: 'c', date: T, kind: 'count', counted: 684, at: t(T, '08:10'), moment: 'start' }, pre = { id: 'p', date: '2026-12-16', kind: 'delivery', ordered: 600, delivered: 600 };
  const sales = [{ ...v(T, 80), soldAt: t(T, '10:00') }], dl = { id: 'n', kind: 'delivery', date: T, ordered: null, delivered: 660, broken: 0 };
  const q = N.deliveryQuestion([pre, c], dl);
  assert.equal(q.id, 'c');
  assert.equal(NEW([pre, c, N.deliveryAnswer(dl, q, 'ja')], sales)(T).stock, 604);
  assert.equal(NEW([pre, c, N.deliveryAnswer(dl, q, 'nee')], sales)(T).stock, 1264);
});

test('stock_from: vast (650 op 9, 10 en 11 dec), alleen schrijven als leeg, zonder from geen stille terugval', () => {
  const d1 = { id: 'd1', date: '2026-12-02', kind: 'delivery', ordered: 600, delivered: 600 }, ord = { id: 'd2', date: '2026-12-09', kind: 'delivery', ordered: 600, delivered: null };
  const sales = [{ id: 's', date: '2026-12-03', eggs: 550, status: 'sold' }];
  assert.deepEqual(['2026-12-09', '2026-12-10', '2026-12-11'].map(T => NEW([d1, ord], sales, '2026-12-07')(T).stock), [650, 650, 650]);
  assert.throws(() => makeStockNow({ stock: [], visits: [] }));
  assert.equal(N.keepStockFrom({ stock_from: '2026-12-21' }, { walkStart: 1 }).stock_from, '2026-12-21', 'verouderde kopie haalt hem niet weg');
  assert.equal(N.keepStockFrom({ stock_from: '2026-12-21' }, { stock_from: '2026-12-21', x: 1 }).x, 1);
  assert.equal(N.keepStockFrom({}, { walkStart: 1 }).stock_from, undefined);
  assert.match(N.STOCK_FROM_DEFAULT, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(grab('ensureStockFrom'), /eggApp\(\)\.stock_from\) return/, 'alleen schrijven als hij leeg is');
});

test('groot verschil: 100 of meer, of 30 én 25 %', () => {
  assert.deepEqual([N.bigDiff(-5, 20), N.bigDiff(-50, 300), N.bigDiff(-40, 120), N.bigDiff(-600, 600), N.bigDiff(-4, 38), N.bigDiff(-64, 98), N.bigDiff(528, 142)], [false, false, true, true, false, true, true]);
});

// ---- (d) realistische dataset (32 adressen, 4 weken): zonder nieuwe tijden en in de R1-periode gelijk aan oud
function dataset(){
  const pad = n => String(n).padStart(2, '0'), add = (s, n) => { const [y, m, d] = s.split('-').map(Number); const x = new Date(y, m - 1, d + n, 12); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
  const sizes = [10, 20, 20, 30, 16, 20, 12, 30, 20, 26, 20, 30, 10, 20, 40, 20], visits = [];
  let r = 1; const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  for (const w of ['2026-11-18', '2026-11-25', '2026-12-02', '2026-12-09']) for (let i = 0; i < 32; i++) {
    const date = i < 16 ? w : add(w, 1); if (date > '2026-12-10' || (date === '2026-12-10' && i >= 24)) continue;
    const x = rnd(), status = x < 0.08 ? 'nothome' : x < 0.12 ? 'none' : 'sold';
    visits.push({ id: `a${i}_${date}`, addressId: 'a' + i, date, status, eggs: status === 'sold' ? sizes[i % 16] + (i % 3 === 0 ? 10 : 0) : 0 });
  }
  const stock = [
    { id: 'd1', date: '2026-11-18', kind: 'delivery', ordered: 690, delivered: 690, broken: 6 }, { id: 'c1', date: '2026-11-18', kind: 'count', moment: 'start', counted: 684 },
    { id: 'd2', date: '2026-11-25', kind: 'delivery', ordered: 780, delivered: 780, broken: 12 }, { id: 'c2', date: '2026-11-25', kind: 'count', moment: 'start', counted: 830 },
    { id: 'a1', date: '2026-11-28', kind: 'adjust', qty: -12 }, { id: 'd3', date: '2026-12-02', kind: 'delivery', ordered: 600, delivered: 600, broken: 0 },
    { id: 'c3', date: '2026-12-03', kind: 'count', moment: 'end', counted: 8 }, { id: 'd4', date: '2026-12-09', kind: 'delivery', ordered: 630, delivered: 630, broken: 18 },
    { id: 'd5', date: '2026-12-16', kind: 'delivery', ordered: 600, delivered: null, broken: 0 }];
  return { stock, visits };
}
function same(stock, visits, r1){
  const pad = n => String(n).padStart(2, '0');
  const vis = r1 ? visits.map((x, i) => ({ ...x, soldAt: `${x.date}T${pad(9 + (i % 12))}:${pad((i * 7) % 60)}:00+01:00` })) : visits;
  const st = r1 ? stock.map((e, i) => (e.kind === 'adjust' ? { ...e, at: `${e.date}T${pad(10 + (i % 9))}:15:00+01:00` } : e)) : stock;
  const diffs = [];
  for (let D = '2026-11-10'; D <= '2026-12-20'; D = addDays(D, 1)) {
    const o = OLD(stock, visits)(D), n = NEW(st, vis)(D);
    if ((o ? o.stock : null) !== (n ? n.stock : null)) diffs.push(D);
    if (o && n) { for (const id of Object.keys(o.diffs)) if (o.diffs[id].diff !== n.diffs[id].diff) diffs.push(D + ' ' + id);
      for (const d of o.days) { const e = n.days.find(x => x.date === d.date); if (!e || e.begin !== d.begin || e.end !== d.end) diffs.push(D + ' dag ' + d.date); } }
  }
  return diffs;
}
test('realistische gegevens: 41 dagen gelijk aan oud, ook met sold_at en tijden op correcties (R1-periode)', () => {
  const { stock, visits } = dataset();
  assert.deepEqual(same(stock, visits, false), []);
  assert.deepEqual(same(stock, visits, true), []);
  const extra = [...stock, { id: 'c4', date: '2026-12-09', kind: 'count', counted: 600, moment: null }, { id: 'a2', date: '2026-12-09', kind: 'adjust', qty: 5 },
    { id: 'd6', date: '2026-11-25', kind: 'delivery', ordered: 60, delivered: 0, broken: 0 }, { id: 'd7', date: '2026-12-20', kind: 'delivery', ordered: 600, delivered: 600, broken: 0 },
    { id: 'd8', date: '2026-12-01', kind: 'delivery', ordered: 600, delivered: null, broken: 0 }, { id: 'c5', date: '2026-12-10', kind: 'count', counted: 400, moment: 'start' },
    { id: 'e1', date: '2026-12-04', kind: 'delivery', ordered: null, delivered: null }];
  assert.deepEqual(same(extra, visits, false), [], 'tellingen, niet gekomen, toekomst, open oud, leeg');
  assert.deepEqual(same(extra, visits, true), []);
  assert.deepEqual(same([...extra, { id: 'd9', date: '2026-12-09', kind: 'delivery', ordered: null, delivered: 100, broken: 2 }], visits, false), []);
});

// Verwachte verkoop: welk deel van de afspraken echt verkocht wordt (ongewijzigd)
const ratioLine = html.match(/const teamRatioOf = [^\n]+/)[0];
const teamRatioOf = new Function(`${ratioLine} return teamRatioOf;`)();
test('verwachting rekent met de echte verkoop zodra er een week met afspraken is (niet pas na 3 weken)', () => {
  assert.equal(teamRatioOf({ weeks: 1, agreed: 720, ratio: 556 / 720 }), 556 / 720);
  assert.ok(Math.round(826 * teamRatioOf({ weeks: 1, agreed: 720, ratio: 556 / 720 })) < 700, 'week 50: niet meer 826+');
  assert.equal(teamRatioOf({ weeks: 0, agreed: 0, ratio: null }), 1);
  assert.equal(teamRatioOf({ weeks: 1, agreed: 40, ratio: 0.2 }), 1);
  assert.equal(teamRatioOf({ weeks: 2, agreed: 900, ratio: 0.3 }), 0.5);
  assert.equal(teamRatioOf({ weeks: 4, agreed: 900, ratio: 1.4 }), 1.1);
  assert.match(grab('realisation'), /any && wa > 0/, 'weken zonder afspraken tellen niet mee');
  assert.match(grab('expectedBetween'), /teamRatioOf\(r\)/, 'besteladvies gebruikt dezelfde regel');
  assert.match(grab('orderAdvice'), /teamRatioOf\(r\)/, 'weekverwachting gebruikt dezelfde regel');
});

test('push: één betekenis voor het advies (order:<leverdag>), geen week: meer uit de app', () => {
  const pd = grab('pushDigest');
  assert.match(pd, /'order:' \+ sp\.delivery/);
  assert.ok(!/'week:'/.test(pd));
  const fn = readFileSync(new URL('../supabase/functions/push/index.ts', import.meta.url), 'utf8');
  assert.match(fn, /order:/); assert.match(fn, /week:\$\{next\}/, 'oude telefoons: week: blijft leesbaar');
  assert.match(fn, /Vandaag eieren bestellen\. Open de app voor het advies\./);
});

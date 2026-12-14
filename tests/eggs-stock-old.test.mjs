// scripts/lib/stock-old.mjs: bevroren kopie van de oude voorraadberekening (voor het vergelijkscript, R0).
// Zolang eggs/index.html stockAt nog heeft, moet de kopie er letterlijk gelijk aan zijn. Na R2 (stockAt vervangen)
// blijft alleen de rekencontrole over.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStockAt } from '../scripts/lib/stock-old.mjs';

const html = readFileSync(new URL('../eggs/index.html', import.meta.url), 'utf8');
const lib = readFileSync(new URL('../scripts/lib/stock-old.mjs', import.meta.url), 'utf8').replace(/^ {2}/gm, '');
const grab = (src, name) => { const i = src.indexOf(`function ${name}(`); if (i < 0) return null; let d = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; } return src.slice(i, j + 1); };
const line = (src, name) => (src.match(new RegExp(`const ${name} = [^\\n]+`)) || [null])[0];

test('bevroren stockAt is gelijk aan die in eggs/index.html (zolang die bestaat)', { skip: !html.includes('function stockAt(') && 'stockAt is vervangen (R2)' }, () => {
  for (const n of ['salesByDate', 'stockAt']) assert.equal(grab(lib, n), grab(html, n), n);
  for (const n of ['DEC', 'isAdjust']) assert.equal(line(lib, n), line(html, n), n);
});

test('bevroren stockAt rekent zoals de voorraadtests (505 / 171 / 445)', () => {
  const v = (date, eggs) => ({ date, eggs, status: 'sold' });
  const STOCK = [
    { id: 'd1', date: '2026-11-18', kind: 'delivery', ordered: 690, delivered: 690, broken: 0 },
    { id: 'c1', date: '2026-11-22', kind: 'count', counted: 0 },
    { id: 'd2', date: '2026-11-25', kind: 'delivery', ordered: 780, delivered: 780, broken: 1 },
    { id: 'c2', date: '2026-11-25', kind: 'count', counted: 779 }];
  const SALES = [v('2026-11-18', 324), v('2026-11-19', 330), v('2026-11-20', 6), v('2026-11-25', 334), v('2026-11-26', 274)];
  assert.equal(makeStockAt({ stock: STOCK, visits: SALES })('2026-11-26').stock, 505);
  const start = STOCK.map(e => e.id === 'c2' ? { ...e, moment: 'start' } : e);
  assert.equal(makeStockAt({ stock: start, visits: SALES })('2026-11-26').stock, 171);
  assert.equal(makeStockAt({ stock: STOCK.filter(e => e.id !== 'c2'), visits: SALES })('2026-11-25').stock, 445);
  assert.equal(makeStockAt({ stock: [], visits: SALES })('2026-11-26'), null);
});

// Egg-sellent sync (v3.29.2): nieuwe velden sold_at, at en dup_ok gaan alleen mee als ze op de telefoon gezet zijn.
// Rijen zonder die velden moeten precies gelijk blijven aan v3.29.1, anders stuurt elke telefoon na de update alles opnieuw.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../eggs/index.html', import.meta.url), 'utf8');
const grab = name => { const i = html.indexOf(`function ${name}(`); assert.ok(i > 0, name); let d = 0, j = html.indexOf('{', i);
  for (; j < html.length; j++) { if (html[j] === '{') d++; else if (html[j] === '}' && --d === 0) break; } return html.slice(i, j + 1); };
const line = name => { const m = html.match(new RegExp(`const ${name} = [^\\n]+`)); assert.ok(m, name); return m[0] + '\n'; };
const caseOf = name => { const i = html.indexOf(`case '${name}':`); assert.ok(i > 0, name); const j = html.indexOf("\n    case '", i + 5); return html.slice(i, j); };

// Bevroren rijen van v3.29.1 (syncRecords vóór deze versie)
const visitRow3291 = v => ({ id: v.id, address_id: v.addressId, date: v.date, status: v.status, eggs: v.eggs || 0, next_date: v.nextDate || null, next_eggs: v.nextEggs ?? null, next_manual: !!v.nextManual, note: v.note || '', double: !!v.double, offered: !!v.offered, wafels: v.wafels || 0, wafels_next: v.wafelsNext ?? null });
const stockRow3291 = e => ({ id: e.id, date: e.date, kind: e.kind, ordered: e.ordered ?? null, delivered: e.delivered ?? null, broken: e.broken || 0, counted: e.counted ?? null, box6: e.box6 ?? null, box10: e.box10 ?? null, moment: e.moment || null, qty: e.qty ?? null, note: e.note || '' });

function env(db, H = {}, S = { outbox: {} }){
  const src = `const sum = (arr, f) => arr.reduce((s, x) => s + (f ? f(x) : x), 0);
    let db = ${JSON.stringify(db)}; const H = ${JSON.stringify(H)}; const S = ${JSON.stringify(S)};
    const TABLES = ['addresses', 'visits', 'absences', 'orders', 'stock_events'];
    ${line('freqOf')} ${line('tsMs')} ${line('sameTime')} ${line('isWafelEv')} ${line('BOX_KINDS')} ${line('isBoxEv')} ${line('isEmptyDelivery')} ${line('isEmptyEv')}
    ${grab('syncRecords')} ${grab('hashRow')} ${grab('pushChunks')} ${grab('mergeRow')}
    let pulledSort = {};
    return { syncRecords, hashRow, pushChunks, mergeRow, get db(){ return db; }, S };`;
  return new Function(src)();
}
const rowsOf = (recs, t) => recs.filter(r => r[0] === t).map(r => r[2]);
const OLD_VISIT = { id: 'a1_2026-11-25', addressId: 'a1', date: '2026-11-25', status: 'sold', eggs: 12, nextDate: '2026-12-02', nextEggs: 12, nextManual: false, note: '', double: false, offered: false, wafels: 0, wafelsNext: null };
const OLD_STOCK = [
  { id: 'd1', date: '2026-11-25', kind: 'delivery', ordered: 780, delivered: 780, broken: 1, counted: null, note: '' },
  { id: 'c1', date: '2026-11-25', kind: 'count', ordered: null, delivered: null, broken: 0, counted: 779, moment: 'start', note: '' },
  { id: 'x1', date: '2026-11-26', kind: 'adjust', ordered: null, delivered: null, broken: 0, counted: null, qty: -6, note: 'Kapot' },
];
const baseDb = extra => ({ addresses: [], visits: [OLD_VISIT], absences: [], orders: {}, stock: OLD_STOCK, settings: { walkDays: [] }, ...extra });

test('rijen zonder nieuwe velden zijn precies die van v3.29.1 (zelfde hash, geen herpush)', () => {
  const e = env(baseDb()), recs = e.syncRecords();
  assert.deepEqual(rowsOf(recs, 'visits'), [visitRow3291(OLD_VISIT)]);
  assert.equal(JSON.stringify(rowsOf(recs, 'visits')[0]), JSON.stringify(visitRow3291(OLD_VISIT)), 'ook de volgorde van de sleutels');
  const st = rowsOf(recs, 'stock_events');
  assert.equal(st.length, 3);
  st.forEach((r, i) => {
    assert.equal(JSON.stringify(r), JSON.stringify(stockRow3291(OLD_STOCK[i])));
    assert.equal(JSON.stringify(e.hashRow('stock_events', r)), JSON.stringify(e.hashRow('stock_events', stockRow3291(OLD_STOCK[i]))));
    for (const k of ['at', 'dup_ok', 'sold_at']) assert.ok(!(k in r), `${OLD_STOCK[i].id}: geen ${k}`);
  });
});

test('nieuwe velden alleen als ze gezet zijn; at: null alleen bij bewust wissen', () => {
  const st = [{ ...OLD_STOCK[2], at: '2026-11-26T10:00:00.000Z' }, { ...OLD_STOCK[0], at: null }, { ...OLD_STOCK[0], id: 'd2', dupOk: true }, { ...OLD_STOCK[0], id: 'd3', dupOk: false }];
  const e = env(baseDb({ visits: [{ ...OLD_VISIT, soldAt: '2026-11-25T09:12:00.000Z' }], stock: st }));
  const recs = e.syncRecords(), v = rowsOf(recs, 'visits')[0], s = rowsOf(recs, 'stock_events');
  assert.equal(v.sold_at, '2026-11-25T09:12:00.000Z');
  assert.equal(s[0].at, '2026-11-26T10:00:00.000Z');
  assert.ok('at' in s[1] && s[1].at === null, 'bewust gewist');
  assert.equal(s[2].dup_ok, true);
  assert.ok(!('dup_ok' in s[3]), 'dup_ok false gaat niet mee');
});

test('een net geopende, lege invoer gaat niet naar de server (wel als hij er al stond)', () => {
  const empty = [{ id: 'n1', date: '2026-12-14', kind: 'count', ordered: null, delivered: null, broken: 0, counted: null, note: '' },
    { id: 'n2', date: '2026-12-14', kind: 'adjust', qty: null, at: '2026-12-14T10:00:00.000Z' },
    { id: 'n3', date: '2026-12-14', kind: 'delivery', ordered: null, delivered: null }];
  assert.deepEqual(rowsOf(env(baseDb({ stock: empty })).syncRecords(), 'stock_events'), []);
  const known = env(baseDb({ stock: empty }), { 'stock_events:n3': 'x' }).syncRecords();
  assert.deepEqual(rowsOf(known, 'stock_events').map(r => r.id), ['n3'], 'bestaande rij blijft gewoon meegaan (geen verwijdering)');
});

test('push: elk stuk heeft één set sleutels (anders PGRST102), hooguit 500 rijen, verwijderd apart', () => {
  const e = env(baseDb());
  const ent = [];
  for (let i = 0; i < 1200; i++) ent.push({ t: 'visits', k: 'v' + i, row: { id: 'v' + i, eggs: 1, ...(i % 3 === 0 ? { sold_at: 'x' } : {}) }, u: 'u' });
  ent.push({ t: 'visits', k: 'gone', row: { id: 'gone', address_id: 'a', date: '2026-12-01', status: 'none' }, u: 'u', del: true });
  ent.push({ t: 'stock_events', k: 's1', row: { id: 's1', at: null }, u: 'u' }, { t: 'stock_events', k: 's2', row: { id: 's2' }, u: 'u' });
  const chunks = e.pushChunks(ent);
  for (const c of chunks) {
    const keys = new Set(c.chunk.map(x => Object.keys(x.row).sort().join(',')));
    assert.equal(keys.size, 1, `${c.t}: één sleutelset per stuk`);
    assert.ok(c.chunk.length <= 500);
    assert.ok(c.chunk.every(x => !!x.del === c.del && x.t === c.t));
  }
  assert.equal(chunks.reduce((n, c) => n + c.chunk.length, 0), ent.length, 'alles komt mee');
  assert.equal(chunks.filter(c => c.t === 'visits' && !c.del).length, 3, '800 zonder + 400 met sold_at → 2 + 1 stukken');
  assert.equal(chunks.filter(c => c.t === 'stock_events').length, 2);
  assert.equal(chunks.find(c => c.del).chunk[0].k, 'gone');
});

test('mergeRow neemt sold_at, at en dup_ok over en haalt ze weg bij null', () => {
  const e = env(baseDb());
  const srvV = { id: OLD_VISIT.id, address_id: 'a1', date: OLD_VISIT.date, status: 'sold', eggs: 12, next_date: '2026-12-02', next_eggs: 12, next_manual: false, note: '', double: false, offered: false, wafels: 0, wafels_next: null, updated_at: '2026-11-25T10:00:00+00:00' };
  assert.equal(e.mergeRow('visits', srvV), false, 'zonder sold_at: niets veranderd');
  assert.equal(e.mergeRow('visits', { ...srvV, sold_at: '2026-11-25T09:12:00+00:00' }), true);
  assert.equal(e.db.visits[0].soldAt, '2026-11-25T09:12:00+00:00');
  assert.equal(e.mergeRow('visits', { ...srvV, sold_at: '2026-11-25T09:12:00.000000+00:00' }), false, 'zelfde moment, andere schrijfwijze');
  assert.equal(e.mergeRow('visits', { ...srvV, sold_at: null }), true);
  assert.ok(!('soldAt' in e.db.visits[0]), 'null = afwezig');
  const srvS = { ...stockRow3291(OLD_STOCK[0]), updated_at: '2026-11-25T10:00:00+00:00' };
  assert.equal(e.mergeRow('stock_events', srvS), false);
  assert.equal(e.mergeRow('stock_events', { ...srvS, at: '2026-11-25T07:55:00+00:00' }), true, 'alleen at gewijzigd komt aan');
  assert.equal(e.db.stock[0].at, '2026-11-25T07:55:00+00:00');
  assert.equal(e.mergeRow('stock_events', { ...srvS, at: '2026-11-25T07:55:00+00:00', dup_ok: true }), true, 'alleen dup_ok gewijzigd komt aan');
  assert.equal(e.db.stock[0].dupOk, true);
  assert.equal(e.mergeRow('stock_events', { ...srvS, at: null, dup_ok: false }), true);
  assert.ok(!('at' in e.db.stock[0]) && !('dupOk' in e.db.stock[0]));
  // en daarna is de rij weer precies die van v3.29.1
  assert.equal(JSON.stringify(rowsOf(e.syncRecords(), 'stock_events')[0]), JSON.stringify(stockRow3291(OLD_STOCK[0])));
});

test('mergeRow: eigen nieuwere wijziging die nog wacht, blijft staan', () => {
  const e = env(baseDb({ visits: [{ ...OLD_VISIT, soldAt: '2026-11-25T09:00:00.000Z' }] }), {}, { outbox: { [`visits:${OLD_VISIT.id}`]: { u: '2026-11-25T12:00:00.000Z' } } });
  assert.equal(e.mergeRow('visits', { id: OLD_VISIT.id, address_id: 'a1', date: OLD_VISIT.date, status: 'sold', eggs: 6, updated_at: '2026-11-25T11:00:00+00:00' }), false);
  assert.equal(e.db.visits[0].soldAt, '2026-11-25T09:00:00.000Z');
});

// setVisit met stubs: sold_at = moment van de eerste invoer van de verkoop, nooit bij bewerken
function visitEnv(visits){
  const src = `let db = { visits: ${JSON.stringify(visits)}, addresses: [{ id: 'a1', street: 'Dorpsstraat', number: '1' }] };
    const ui = { id: 'a1', date: '2026-12-14' }; let saved = 0;
    const byId = id => db.addresses.find(a => a.id === id); const visitsOf = id => db.visits.filter(v => v.addressId === id);
    const lastDecisive = () => null; const nextVisitImpact = () => null; const defaultNext = () => '2026-12-21';
    const freqOf = () => 1; const agEggs = v => v ? (v.nextEggs ?? v.eggs ?? 0) : 0; const saveUi = () => {}; const save = () => { saved++; }; const render = () => {};
    ${line('DEC')} ${grab('setVisit')}
    return { setVisit, get db(){ return db; } };`;
  return new Function(src)();
}
test('sold_at bij de eerste verkoop; bewerken, nul of niet thuis zet geen nieuw tijdstip', () => {
  const e = visitEnv([]);
  const v = e.setVisit({ status: 'sold', eggs: 6 });
  assert.match(v.soldAt, /^\d{4}-\d\d-\d\dT/);
  const first = v.soldAt;
  e.setVisit({ status: 'sold', eggs: 12 });
  assert.equal(e.db.visits[0].soldAt, first, 'meer eieren: blijft het eerste moment');
  e.setVisit({ note: 'bel aan' });
  assert.equal(e.db.visits[0].soldAt, first);
  // geen verkoop
  const n = visitEnv([]);
  assert.ok(!('soldAt' in n.setVisit({ status: 'none', eggs: 0 })));
  assert.ok(!('soldAt' in n.setVisit({ status: 'nothome' })));
  // een oude verkoop (van vóór v3.29.2) bewerken: geen afgeleid tijdstip
  const old = visitEnv([{ ...OLD_VISIT, date: '2026-12-14', id: 'a1_2026-12-14' }]);
  assert.ok(!('soldAt' in old.setVisit({ eggs: 16 })));
  assert.ok(!('soldAt' in old.setVisit({ nextEggs: 10, nextManual: true })));
  // eerst geen eieren, later toch verkocht: dat is de eerste verkoop
  const later = visitEnv([]); later.setVisit({ status: 'none', eggs: 0 });
  assert.ok(later.setVisit({ status: 'sold', eggs: 6 }).soldAt);
});

test('correctie krijgt het moment van invoeren; tellingen en leveringen (nog) niet', () => {
  const c = caseOf('stocknew');
  assert.match(c, /kind === 'adjust'\) \{[^}]*e\.at = new Date\(\)\.toISOString\(\)/);
  assert.doesNotMatch(c, /kind === 'count'[^\n]*e\.at =/);
  assert.doesNotMatch(caseOf('stockall') + caseOf('stockreceive') + caseOf('stockorder'), /\.at =/);
});

test('Levering ontvangen openen slaat niets op', () => {
  const c = caseOf('stockreceive');
  assert.doesNotMatch(c, /save\(/);
  assert.doesNotMatch(c, /delivered =/);
});

test('kapot nooit meer dan geleverd (invoer en de teller kapot)', () => {
  assert.match(html, /\(k === 'broken' \|\| k === 'delivered'\) && se\.kind === 'delivery' && se\.delivered != null && \(se\.broken \|\| 0\) > se\.delivered\) se\.broken = se\.delivered/);
  const src = `const sum = (a, f) => a.reduce((s, x) => s + f(x), 0); const DEC = v => v.status !== 'nothome';
    const db = { stock: [{ id: 'd', date: '2026-12-02', kind: 'delivery', ordered: 600, delivered: 10, broken: 30 }], visits: [] }; const stockEvents = () => db.stock;
    ${line('isAdjust')} ${grab('salesByDate')} ${grab('stockAt')} return stockAt;`;
  const r = new Function(src)()('2026-12-03');
  assert.equal(r.stock, 0); assert.equal(r.broken, 10); assert.equal(r.days[0].broken, 10);
});

test('adres weghalen: nooit echt verwijderen, bezoeken blijven; Uitsluiten bestaat niet meer', () => {
  assert.doesNotMatch(html, /db\.visits = db\.visits\.filter\(v => v\.addressId !==/, 'geen bezoeken weggooien');
  assert.doesNotMatch(html, /db\.addresses\.splice\(db\.addresses\.indexOf\(a\), 1\);\s*db\.visits/);
  assert.doesNotMatch(html, /toggleexcl|data-act="delete"|Uitsluiten/);
  const go = caseOf('removego');
  assert.match(go, /a\.excluded = true/);
  assert.doesNotMatch(go, /db\.visits|splice/);
  assert.match(grab('sheetRemove'), /Naam en e-mail ook wissen/);
  assert.match(grab('sheetRemove'), /Kan niet terug\./);
  assert.match(grab('vRoute'), /Weggehaald/);
  assert.match(caseOf('restoreaddr'), /a\.excluded = false/);
});

test('weggehaald adres: verkochte eieren blijven in de voorraad', () => {
  const src = `const sum = (a, f) => a.reduce((s, x) => s + f(x), 0); const DEC = v => v.status !== 'nothome';
    const db = { addresses: [{ id: 'a1', excluded: true }], stock: [{ id: 'd', date: '2026-12-02', kind: 'delivery', ordered: 100, delivered: 100, broken: 0 }],
      visits: [{ id: 'a1_2026-12-02', addressId: 'a1', date: '2026-12-02', status: 'sold', eggs: 30 }] }; const stockEvents = () => db.stock;
    ${line('isAdjust')} ${grab('salesByDate')} ${grab('stockAt')} return stockAt;`;
  assert.equal(new Function(src)()('2026-12-03').stock, 70);
});

test('plek in de route telt weggehaalde adressen niet mee', () => {
  const src = `let db = { addresses: ['A', 'x', 'B', 'C', 'y', 'D'].map(id => ({ id, excluded: id === 'x' || id === 'y' })) };
    ${line('activeAddrs')} ${grab('routeSlot')} ${grab('moveTo')}
    const ids = () => db.addresses.map(a => a.id).join('');
    const by = id => db.addresses.find(a => a.id === id);
    return { ids, by, moveTo, routeSlot, get db(){ return db; } };`;
  const e = new Function(src)();
  e.moveTo(e.by('C'), 2); // C omhoog naar plek 2 (vóór B)
  assert.equal(e.db.addresses.filter(a => !a.excluded).map(a => a.id).join(''), 'ACBD');
  e.moveTo(e.by('A'), 2); // A omlaag naar plek 2 (na C)
  assert.equal(e.db.addresses.filter(a => !a.excluded).map(a => a.id).join(''), 'CABD');
  e.moveTo(e.by('C'), 99); // achteraan
  assert.equal(e.db.addresses.filter(a => !a.excluded).map(a => a.id).join(''), 'ABDC');
  assert.equal(e.db.addresses.length, 6, 'weggehaalde adressen blijven bewaard');
  assert.equal(e.db.addresses[e.routeSlot(1, null)].id, 'A', 'nieuw adres op plek 1 komt vóór het eerste adres in de route');
});

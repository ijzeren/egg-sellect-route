// Nieuwe voorraadberekening van Egg-sellent (v3.30), los van de app: voor het vergelijkscript (scripts/voorraad-vergelijk.mjs)
// en de tests. Het blok tussen ">>> stock-now" en "<<< stock-now" en de hulpregels hieronder zijn LETTERLIJK gelijk aan
// eggs/index.html; tests/eggs-stock.test.mjs bewaakt dat. Wijzig dus altijd beide.
//
// makeStockNow({ stock, visits, from }) → stockNow(T) = { stock, open, days, diffs, anchor, dups, start, chain } of null.
// stock en visits in het formaat van de app (db.stock en db.visits), from = team_apps.settings.stock_from of STOCK_FROM_DEFAULT.
// Tijden: lokale tijdzone van het proces (zet TZ=Europe/Amsterdam).
const pad = n => String(n).padStart(2,'0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const pd = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d, 12); };
const addDays = (s, n) => { const d = pd(s); d.setDate(d.getDate()+n); return ymd(d); };
const dow = s => pd(s).getDay();
const tsMs = s => s ? Date.parse(String(s).replace(/(\.\d{3})\d+/, '$1').replace(' ', 'T')) : 0;
const DEC = v => v.status !== 'nothome';                 // koop / geen eieren = beslissend bezoek
const isAdjust = e => e.kind === 'adjust' && e.qty != null && e.qty !== 0;
const nextOnDow = (from, d, incl) => { for (let i = incl ? 0 : 1; i < 15; i++) { const x = addDays(from, i); if (dow(x) === d) return x; } return from; };
// >>> stock-now: letterlijk gelijk aan scripts/lib/stock-new.mjs (tests/eggs-stock.test.mjs bewaakt dat).
// Voorraad nu = laatste telling + wat er daarna binnenkwam − wat er daarna verkocht of eraf ging. "Daarna" volgt uit vaste
// tijdstippen: visits.sold_at (eerste invoer van de verkoop) en stock_events.at (telling: moment van tellen; correctie:
// moment van invoeren als de datum vandaag is; levering: kwam na de telling). Zonder tijden de volgorde van vóór v3.30.
// Begin = vroegste levering (geleverd ingevuld) of telling. Volgorde binnen een dag, per vak:
//   0 binnen-levering (ook "Ja, zat in de telling"), behalve "kwam na de telling"
//   1 telling vóór de ronde (moment start) zonder tijd: oude tellingen
//   2 alles met een tijd: tellingen, verkoop, correcties en een levering die na een getimede telling kwam
//     (bij gelijke tijd levering < telling < verkoop < correctie); verkoop en correcties zonder tijd daarna
//   3 bestellingen die al meetellen (stock_from ≤ leverdag ≤ vandaag, nog niet bevestigd), ook met een tijd
//   4 telling eind van de dag zonder tijd ("Gisteravond", oude tellingen), op id = volgorde van aanmaken
// Niet gekomen = 0 geleverd bij een bestelling: telt nergens mee. Leeg (niets besteld, niets geleverd) ook niet.
const STOCK_FROM_DEFAULT = '2026-12-21'; // releasedatum van v3.30.0: vaste datum, nooit naar voren zetten
const atMs = ts => (ts ? tsMs(ts) : Infinity);
const localDay = ts => ymd(new Date(tsMs(ts)));
const validAt = e => (e.at && localDay(e.at) === e.date ? e.at : null);
const delState = d => d.delivered == null ? ((d.ordered || 0) > 0 ? 'ordered' : 'empty') : d.delivered === 0 && (d.ordered || 0) > 0 ? 'missed' : 'received';
const delNet = d => (d.delivered != null ? Math.max(0, d.delivered - Math.min(d.broken || 0, d.delivered)) : (d.ordered || 0));
const inChain = (d, T, from) => (d.delivered != null && d.date <= T) || (delState(d) === 'ordered' && from <= d.date && d.date <= T);
const liveDel = d => d.kind === 'delivery' && !d.deleted && (delState(d) === 'ordered' || (delState(d) === 'received' && d.delivered > 0));
const saleMs = v => { const t = atMs(v.soldAt); return t < Infinity && localDay(v.soldAt) === v.date ? t : Infinity; };
const cmpKey = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; return 0; };
function makeStockNow({ stock = [], visits = [], from }){
  if (!from) throw new Error('stock_from ontbreekt');
  const ev = stock.filter(e => !e.deleted);
  const timed = ev.filter(e => e.kind === 'count' && e.counted != null && validAt(e));
  // een levering met een tijd telt alleen als "kwam na de telling" als er die dag een getimede telling vóór die tijd ligt
  const afterCount = d => { const a = validAt(d); return !!a && timed.some(c => c.date === d.date && atMs(c.at) < atMs(a)); };
  const key = (type, e) => {
    if (type === 'delivery') return delState(e) === 'ordered' ? [3, 0, 0, e.id] : afterCount(e) ? [2, atMs(e.at), 0, e.id] : [0, 0, 0, e.id];
    if (type === 'count') { const a = validAt(e); return a ? [2, atMs(a), 1, e.id] : e.moment === 'start' ? [1, 0, 0, e.id] : [4, 0, 0, e.id]; }
    if (type === 'sale') return [2, saleMs(e), 2, e.id];
    const a = validAt(e); return [2, a ? atMs(a) : Infinity, 3, e.id];
  };
  return function stockNow(T){
    const dels = ev.filter(e => e.kind === 'delivery' && inChain(e, T, from));
    const counts = ev.filter(e => e.kind === 'count' && e.counted != null && e.date <= T);
    const ds = [...dels, ...counts].map(e => e.date).sort();
    if (!ds.length) return null;
    const start = ds[0], byDay = new Map();
    const put = (type, e) => { if (e.date < start || e.date > T) return; if (!byDay.has(e.date)) byDay.set(e.date, []); byDay.get(e.date).push({ type, e, k: key(type, e) }); };
    dels.forEach(e => put('delivery', e)); counts.forEach(e => put('count', e));
    ev.filter(isAdjust).forEach(e => put('adjust', e));
    visits.filter(v => !v.deleted && DEC(v) && v.eggs > 0).forEach(v => put('sale', v));
    let level = 0; const days = [], diffs = {}, chain = [];
    for (const D of [...byDay.keys()].sort()) {
      const day = { date: D, begin: level, inn: 0, sold: 0, adj: 0, diff: 0, open: 0, min: level };
      for (const x of byDay.get(D).sort((a, b) => cmpKey(a.k, b.k))) {
        const e = x.e, before = level;
        if (x.type === 'delivery') { const n = delNet(e); level += n; day.inn += n; if (delState(e) === 'ordered') day.open += n; }
        else if (x.type === 'sale') { level -= e.eggs; day.sold += e.eggs; }
        else if (x.type === 'adjust') { level += e.qty; day.adj += e.qty; }
        else { diffs[e.id] = { before: level, diff: e.counted - level }; day.diff += e.counted - level; level = e.counted; }
        day.min = Math.min(day.min, level);
        chain.push({ date: D, type: x.type, id: e.id, slot: x.k[0], ms: x.k[1], before, level });
      }
      day.end = level; days.push(day);
    }
    const dups = stockDups(ev, T), open = dels.filter(d => delState(d) === 'ordered');
    const last = [...chain].reverse().find(c => c.type === 'count');
    return { T, from, stock: level, open: open.reduce((s, d) => s + delNet(d), 0), openList: open.map(d => d.id), days, diffs, anchor: last ? last.id : null, dups, start, chain };
  };
}
// Dubbel: twee of meer leveringen of bestellingen op één datum (14 dagen terug en alles vooruit), tenzij "klopt" (dup_ok).
function stockDups(stock, T){
  const recent = addDays(T, -14), byDate = {};
  for (const d of stock) if (liveDel(d) && d.date >= recent) (byDate[d.date] ||= []).push(d);
  return Object.keys(byDate).filter(D => byDate[D].length >= 2 && !byDate[D].every(d => d.dupOk)).sort();
}
// Besteladvies: voor de eerste vaste leverdag ná de laatste levering of bestelling; ligt die vóór vandaag, dan de eerste
// vaste leverdag vanaf vandaag. Zo telt een bestelling op een andere dag dan de vaste leverdag ook mee.
function adviceDay(stock, T, deliveryDow){
  const last = stock.filter(liveDel).map(e => e.date).sort().pop();
  return !last || last < T ? nextOnDow(T, deliveryDow, true) : nextOnDow(last, deliveryDow, false);
}
// Naar boven afronden: er is bij de levering daarna altijd minstens de marge over.
function adviceCalc({ stock, onWay, before, period, marginPct, round }){
  const atDel = stock + onWay - before, target = period * (1 + Math.max(0, marginPct) / 100), rnd = round || 1;
  const need = Math.max(0, Math.round((target - atDel) * 100) / 100);
  const advice = Math.max(0, Math.ceil(need / rnd - 1e-9)) * rnd;
  return { atDel, target: Math.round(target), advice, leftover: atDel + advice - period };
}
// Groot verschil bij een telling: 100 of meer, of minstens 30 én 25 % van de stand vóór de telling.
const bigDiff = (diff, before) => Math.abs(diff) >= 100 || (Math.abs(diff) >= 30 && Math.abs(diff) >= 0.25 * Math.max(0, before));
// Tellen. choice 'now' (vandaag, at = nu) of 'yesterday' (gisteren, eind van de dag, geen tijd). Staat er op die dag een
// bestelling open (≥ stock_from), dan eerst "Zit de levering in je telling?" zonder standaard: Ja = binnen, zonder tijd
// (vak 0); Nee = blijft besteld en krijgt meteen at = telling + 1 s (vak 3, na bevestigen vak 2; bevestigen vraagt het dan
// niet opnieuw). Bij Gisteravond (geen tijd) blijft Nee gewoon besteld. missed = ids die de teller op Niet gekomen zette.
function countPlan({ stock, visits, from, T, now, choice, counted, answer = null, id, missed = [] }){
  const date = choice === 'now' ? T : addDays(T, -1), nowMs = tsMs(now);
  const openDel = stock.filter(e => e.kind === 'delivery' && !e.deleted && delState(e) === 'ordered' && e.date === date && e.date >= from && !missed.includes(e.id));
  const needsQuestion = openDel.length > 0, canSave = !needsQuestion || answer === 'ja' || answer === 'nee';
  const count = choice === 'now'
    ? { id, date, kind: 'count', counted, at: now, moment: visits.some(v => v.date === date && DEC(v) && v.eggs > 0 && (saleMs(v) <= nowMs || saleMs(v) === Infinity)) ? 'end' : 'start' }
    : { id, date, kind: 'count', counted, moment: 'end' }; // moment ook voor oude telefoons
  const next = stock.map(e => missed.includes(e.id) ? { ...e, delivered: 0, broken: 0 } : !openDel.includes(e) || !canSave ? e
    : answer === 'ja' ? { ...e, delivered: e.ordered, broken: 0, ...('at' in e ? { at: null } : {}) }
    : count.at ? { ...e, at: new Date(nowMs + 1000).toISOString() } : e);
  return { date, canSave, needsQuestion, openDel: openDel.map(d => d.id), count, stock: [...next, count] };
}
// Binnen-levering op een dag waarop al met een tijd is geteld, en de levering heeft nog geen tijd: welke telling (de
// eerste van die dag) hoort bij de vraag "Lag deze levering er al toen … telde?". Geen vraag als hij al een tijd heeft.
function deliveryQuestion(stock, d){
  if (!(d.delivered > 0) || validAt(d)) return null;
  return stock.filter(e => e.kind === 'count' && !e.deleted && e.counted != null && e.date === d.date && validAt(e)).sort((a, b) => atMs(a.at) - atMs(b.at))[0] || null;
}
// Antwoord verwerken: Nee = at op die telling + 1 s (kwam erna); Ja = geen tijd (zat in de telling).
const deliveryAnswer = (d, count, answer) => !count ? d : answer === 'nee' ? { ...d, at: new Date(atMs(count.at) + 1000).toISOString() } : 'at' in d ? { ...d, at: null } : d;
// Oude levering achteraf (03C), vóór Bewaar. 'info': er ligt een telling ná de levering → voorraad nu blijft, het
// verschil bij die telling verandert. 'warn': vóór het begin, zonder telling erna, en voorraad nu daalt. Anders niets.
function backdateNotice({ stock, visits, from, T, delivery }){
  const r0 = makeStockNow({ stock, visits, from })(T);
  const r1 = makeStockNow({ stock: [...stock.filter(e => e.id !== delivery.id), delivery], visits, from })(T);
  if (!r0 || !r1) return { type: null };
  const i = r1.chain.findIndex(c => c.type === 'delivery' && c.id === delivery.id);
  const later = i < 0 ? null : r1.chain.slice(i + 1).find(c => c.type === 'count');
  if (later && r0.diffs[later.id] && r0.diffs[later.id].diff !== r1.diffs[later.id].diff) return { type: 'info', stock: r1.stock, count: later.id, diffWas: r0.diffs[later.id].diff, diff: r1.diffs[later.id].diff };
  if (delivery.date < r0.start && r1.stock < r0.stock) return { type: 'warn', before: r0.stock, after: r1.stock };
  return { type: null };
}
// stock_from: alleen schrijven als hij nog leeg is, nooit naar voren. Een telefoon met een verouderde kopie van de
// instellingen haalt hem niet weg.
const keepStockFrom = (before = {}, next = {}) => next.stock_from || !before.stock_from ? next : { ...next, stock_from: before.stock_from };
// <<< stock-now

export { STOCK_FROM_DEFAULT, makeStockNow, stockDups, adviceDay, adviceCalc, bigDiff, countPlan, deliveryQuestion, deliveryAnswer, backdateNotice, keepStockFrom,
  validAt, delState, delNet, inChain, liveDel, saleMs, addDays, dow };

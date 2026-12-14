// BEVROREN kopie van de oude voorraadberekening van Egg-sellent (stockAt uit eggs/index.html, stand v3.29.2).
// Het vergelijkscript (scripts/voorraad-vergelijk.mjs) rekent hiermee "oud", ook nadat stockAt in de app vervangen is
// (R2). NIET aanpassen: dit is het ijkpunt. Zolang eggs/index.html stockAt nog heeft, bewaakt
// tests/eggs-stock-old.test.mjs dat deze kopie letterlijk gelijk is.
//
// makeStockAt({ stock, visits }) → stockAt(asOf): voorraad aan het eind van dag asOf (YYYY-MM-DD), of null vóór de
// eerste levering. stock en visits in het formaat van de app (zoals db.stock en db.visits; zie toApp in het script).
export function makeStockAt({ stock = [], visits = [] }){
  const db = { stock, visits };
  const sum = (arr, f) => arr.reduce((s, x) => s + (f ? f(x) : x), 0);
  const stockEvents = () => db.stock || [];
  const DEC = v => v.status !== 'nothome';                 // koop / geen eieren = beslissend bezoek
  const isAdjust = e => e.kind === 'adjust' && e.qty != null && e.qty !== 0;
  function salesByDate(from, to){
    const m = new Map();
    for (const v of db.visits) if (DEC(v) && v.eggs && v.date >= from && v.date <= to) m.set(v.date, (m.get(v.date) || 0) + v.eggs);
    return m;
  }
  function stockAt(asOf){
    const ev = stockEvents().filter(e => e.date <= asOf);
    const dels = ev.filter(e => e.kind === 'delivery' && e.delivered != null).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    if (!dels.length) return null;
    const start = dels[0].date, sales = salesByDate(start, asOf);
    const counts = ev.filter(e => e.kind === 'count' && e.counted != null && e.date >= start);
    const adjs = ev.filter(e => isAdjust(e) && e.date >= start);
    const dates = [...new Set([...dels.map(e => e.date), ...sales.keys(), ...counts.map(e => e.date), ...adjs.map(e => e.date)])].sort();
    const batches = [], diffs = {}, days = [];
    let debt = 0, sold = 0, loss = 0, found = 0, broken = 0, adjIn = 0, adjOut = 0;
    const level = () => sum(batches, b => b.left) - debt;
    const take = n => { for (const b of batches) { if (n <= 0) break; const t = Math.min(b.left, n); b.left -= t; n -= t; } debt += n; };
    const add = b => { const pay = Math.min(debt, b.left); b.left -= pay; debt -= pay; batches.push(b); };
    for (const d of dates) {
      const day = { date: d, begin: level(), inn: 0, broken: 0, sold: 0, adj: 0, counted: 0 };
      const s1 = sales.get(d) || 0;
      const count = c => {
        const have = level(), diff = c.counted - have;
        diffs[c.id] = { have, diff, sold: s1, moment: c.moment === 'start' ? 'start' : 'end' };
        day.counted += diff;
        if (diff < 0) { loss -= diff; take(-diff); } else if (diff > 0) { found += diff; add({ id: c.id, date: d, net: diff, left: diff, extra: true }); }
      };
      for (const e of dels) if (e.date === d) { const net = Math.max(0, (e.delivered || 0) - (e.broken || 0)), bk = Math.min(e.broken || 0, e.delivered || 0); broken += bk; day.inn += net; day.broken += bk; add({ id: e.id, date: d, net, left: net }); }
      for (const c of counts) if (c.date === d && c.moment === 'start') count(c);
      if (s1) { sold += s1; day.sold = s1; take(s1); }
      for (const a of adjs) if (a.date === d) {
        day.adj += a.qty;
        if (a.qty < 0) { adjOut -= a.qty; take(-a.qty); } else { adjIn += a.qty; add({ id: a.id, date: d, net: a.qty, left: a.qty, extra: true }); }
      }
      for (const c of counts) if (c.date === d && c.moment !== 'start') count(c);
      day.end = level(); days.push(day);
    }
    return { start, batches, stock: level(), sold, loss, found, broken, adjIn, adjOut, diffs, days };
  }
  return stockAt;
}

// De bevroren broncode, voor de gelijkheidstest (zelfde tekst als in eggs/index.html v3.29.2).
export const FROZEN = ['DEC', 'isAdjust', 'salesByDate', 'stockAt'];

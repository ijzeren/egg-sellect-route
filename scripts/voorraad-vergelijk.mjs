#!/usr/bin/env node
// Egg-sellent — voorraad oud tegen nieuw vergelijken op een lokale kopie van productie, plus de harde R2-poort.
//
//   node scripts/voorraad-vergelijk.mjs                         lokale Supabase (docker, zoals prod-naar-lokaal.mjs)
//   node scripts/voorraad-vergelijk.mjs --pg "host=/tmp port=5432 user=postgres dbname=postgres"   andere Postgres (psql)
//   node scripts/voorraad-vergelijk.mjs --json export.json      JSON-export: { teams, team_members, team_apps, addresses, visits, stock_events }
//   opties: --team <id of naam>  --from 2026-11-01  --to 2026-12-14  --r1 2026-12-14  --days (alle dagen tonen, ook zonder verschil)
//
// Wat het doet, per gezin met Egg-sellent:
//   1. Rekent per dag de voorraad met de OUDE berekening (bevroren kopie: scripts/lib/stock-old.mjs) en, als die er is,
//      met de NIEUWE (R2: scripts/lib/stock-new.mjs, zie NEW hieronder). Per dag: oud, nieuw, verschil en mogelijke reden.
//   2. Lijsten: open leveringen in het verleden (besteld, niet bevestigd) en datums met twee of meer leveringen.
//   3. De R2-poort (exit-code 1 als hij niet gehaald is):
//      (a) geen verkoop (eieren > 0) vanaf de R1-datum, in de laatste 14 dagen, zonder sold_at (= ingevoerd op een oude telefoon);
//      (b) geen weggegooide bezoeken met verkoop sinds R1 bij een verwijderd adres (= adres verwijderd door een oude telefoon);
//      (c) zodra de nieuwe berekening is ingeplugd: geen verschil oud/nieuw zonder bekende reden.
//      Bij elke overtreding staat wie het het laatst wijzigde (updated_by → naam van het lid).
// Leest alleen; verandert niets. De kopie bevat echte namen en adressen: deel de uitvoer niet.
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeStockAt } from './lib/stock-old.mjs';

// Datum waarop v3.29.2 (R1) in productie kwam. Pas aan (of geef --r1) als de push op een andere dag was.
export const R1_DATE = '2026-12-14';
export const GATE_DAYS = 14;
// Nieuwe berekening (R2): scripts/lib/stock-new.mjs met
//   export function makeStockNow({ stock, visits, from }) → (T) => ({ stock, diffs: { [countId]: { diff } } }) | null
// stock en visits in app-formaat (zie toApp), from = team_apps.settings.stock_from of STOCK_FROM_DEFAULT van de app.
// Meer is niet nodig: ontbreekt het bestand, dan toont het script alleen oud en slaat het poort (c) over.
const here = dirname(fileURLToPath(import.meta.url));
export async function loadNew(){
  const f = join(here, 'lib/stock-new.mjs');
  if (!existsSync(f)) return null;
  const m = await import(pathToFileURL(f).href);
  return { make: m.makeStockNow, defaultFrom: m.STOCK_FROM_DEFAULT || null };
}

const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
const todayNL = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(new Date());

// Database-rijen → app-formaat (zoals mergeRow in eggs/index.html). Verwijderde rijen tellen niet mee.
export function toApp(rows){
  const visits = (rows.visits || []).filter(r => !r.deleted).map(r => ({ id: r.id, addressId: r.address_id, date: r.date, status: r.status, eggs: r.eggs || 0,
    ...(r.sold_at ? { soldAt: r.sold_at } : {}) }));
  const stock = (rows.stock_events || []).filter(r => !r.deleted).map(r => ({ id: r.id, date: r.date, kind: r.kind, ordered: r.ordered, delivered: r.delivered, broken: r.broken || 0,
    counted: r.counted, box6: r.box6 ?? null, box10: r.box10 ?? null, moment: r.moment || null, qty: r.qty ?? null, note: r.note || '',
    ...(r.at ? { at: r.at } : {}), ...(r.dup_ok ? { dupOk: true } : {}) }));
  return { visits, stock };
}

const isEmptyDelivery = e => e.kind === 'delivery' && e.delivered == null && !((e.ordered || 0) > 0);
const liveDelivery = e => e.kind === 'delivery' && ((e.ordered || 0) > 0 || (e.delivered || 0) > 0);

// Alles voor één gezin: dagen, lijsten en poort. rows = alleen de rijen van dit gezin.
export function analyseTeam(rows, { from, to, r1 = R1_DATE, today = to, NEW = null, newFrom = null, members = {} } = {}){
  const { visits, stock } = toApp(rows);
  const oldAt = makeStockAt({ stock, visits });
  const newAt = NEW ? NEW({ stock, visits, from: newFrom }) : null;
  const who = r => (r.updated_by && members[r.updated_by]) || r.updated_by || 'onbekend';
  const dels = stock.filter(e => e.kind === 'delivery' && !isEmptyDelivery(e));
  const firstDelivered = dels.filter(e => e.delivered != null).map(e => e.date).sort()[0] || null;
  const counts = stock.filter(e => e.kind === 'count' && e.counted != null);

  // mogelijke redenen voor een verschil oud/nieuw op dag D (zie plan §2 en §8)
  const reasons = D => {
    const r = [];
    if (counts.some(c => c.date === D && (!firstDelivered || c.date < firstDelivered))) r.push('telling vóór de eerste levering');
    if (counts.filter(c => c.date === D && c.moment !== 'start' && !c.at).length >= 2) r.push('twee eind-tellingen op één dag');
    if (dels.some(e => e.date === D && e.delivered == null && (e.ordered || 0) > 0)) r.push('open levering (niet bevestigd)');
    if (dels.filter(e => e.date === D && liveDelivery(e)).length >= 2) r.push('twee leveringen op één dag');
    if (stock.some(e => e.date === D && e.at) || visits.some(v => v.date === D && v.soldAt)) r.push('met tijden');
    return r;
  };

  const days = [];
  for (let D = from; D <= to; D = addDays(D, 1)) {
    const o = oldAt(D), n = newAt ? newAt(D) : undefined;
    const oldS = o ? o.stock : null, newS = n === undefined ? undefined : n ? n.stock : null;
    const diff = newS === undefined || oldS == null || newS == null ? (newS !== undefined && oldS !== newS ? '?' : null) : newS - oldS;
    days.push({ date: D, old: oldS, new: newS, diff, reasons: diff ? reasons(D) : [] });
  }
  // keten-verschuivingen: een verschil dat op een eerdere dag begon, loopt door tot de volgende telling
  let carry = [];
  for (const d of days) {
    if (!d.diff) { carry = []; continue; }
    if (d.reasons.length) carry = d.reasons; else if (carry.length) d.reasons = carry.map(x => x + ' (eerder)');
  }

  const openPast = dels.filter(e => e.delivered == null && (e.ordered || 0) > 0 && e.date < today).map(e => ({ id: e.id, date: e.date, ordered: e.ordered }));
  const byDate = {};
  for (const e of dels.filter(liveDelivery)) (byDate[e.date] ||= []).push(e);
  const doubles = Object.entries(byDate).filter(([, l]) => l.length >= 2).map(([date, l]) => ({ date, n: l.length, dupOk: l.every(e => e.dupOk), qty: l.map(e => e.delivered ?? e.ordered) }));

  // R2-poort
  const gateFrom = [r1, addDays(today, -GATE_DAYS)].sort()[1];
  const DEC = v => v.status !== 'nothome';
  const a = (rows.visits || []).filter(r => !r.deleted && DEC(r) && (r.eggs || 0) > 0 && r.date >= gateFrom && r.date <= today && !r.sold_at)
    .map(r => ({ id: r.id, date: r.date, eggs: r.eggs, by: who(r) }));
  const addrGone = new Set((rows.addresses || []).filter(x => x.deleted).map(x => x.id));
  const addrAll = new Set((rows.addresses || []).map(x => x.id));
  const since = r => String(r.updated_at || r.server_ts || '').slice(0, 10) >= r1;
  const tomb = (rows.visits || []).filter(r => r.deleted && (r.eggs || 0) > 0 && r.status !== 'nothome' && since(r));
  const b = tomb.filter(r => addrGone.has(r.address_id) || !addrAll.has(r.address_id)).map(r => ({ id: r.id, date: r.date, eggs: r.eggs, by: who(r) }));
  const cleared = tomb.length - b.length; // "Invoer gewist" bij een adres dat nog bestaat: geen overtreding, wel melden
  const c = newAt ? days.filter(d => d.diff && !d.reasons.length && d.date < r1).map(d => ({ date: d.date, old: d.old, new: d.new })) : null;
  const ok = !a.length && !b.length && (!c || !c.length);
  return { days, openPast, doubles, gate: { from: gateFrom, a, b, c, cleared, ok } };
}

// ---------- gegevens lezen ----------
const SQL = `select json_build_object(
  'teams', (select coalesce(json_agg(json_build_object('id', id, 'name', name)), '[]'::json) from public.teams),
  'team_members', (select coalesce(json_agg(json_build_object('team_id', team_id, 'user_id', user_id, 'name', name)), '[]'::json) from public.team_members),
  'team_apps', (select coalesce(json_agg(json_build_object('team_id', team_id, 'app', app, 'settings', settings)), '[]'::json) from public.team_apps where app = 'eggs'),
  'addresses', (select coalesce(json_agg(json_build_object('team_id', team_id, 'id', id, 'deleted', deleted, 'excluded', excluded)), '[]'::json) from public.addresses),
  'visits', (select coalesce(json_agg(to_jsonb(t) - 'note'), '[]'::json) from public.visits t),
  'stock_events', (select coalesce(json_agg(to_jsonb(t) - 'note'), '[]'::json) from public.stock_events t))`;
function readDb(args){
  const run = (cmd, a) => execFileSync(cmd, a, { encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });
  if (args.json) return JSON.parse(readFileSync(args.json, 'utf8'));
  let out;
  if (args.pg) out = run('psql', [args.pg, '-v', 'ON_ERROR_STOP=1', '-tA', '-c', SQL]);
  else {
    let names = '';
    try { names = run('docker', ['ps', '--format', '{{.Names}}']); } catch (e) { throw new Error('Docker draait niet. Start de lokale Supabase, of gebruik --pg of --json.'); }
    const name = names.split('\n').find(n => /^supabase_db_/.test(n));
    if (!name) throw new Error('De lokale Supabase draait niet (npx supabase start), of gebruik --pg of --json.');
    out = run('docker', ['exec', '-i', name, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tA', '-c', SQL]);
  }
  return JSON.parse(out);
}
function parseArgs(argv){
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--days') a.days = true;
    else if (k.startsWith('--')) a[k.slice(2)] = argv[++i];
  }
  return a;
}

async function main(){
  const args = parseArgs(process.argv.slice(2));
  const today = args.to || todayNL(), r1 = args.r1 || R1_DATE;
  let data;
  try { data = readDb(args); } catch (e) { console.error('✗ ' + (e.stderr || e.message)); process.exit(2); }
  const nw = await loadNew();
  const eggTeams = new Set((data.team_apps || []).map(x => x.team_id));
  const teams = (data.teams || []).filter(t => eggTeams.has(t.id) || (data.stock_events || []).some(e => e.team_id === t.id))
    .filter(t => !args.team || t.id === args.team || t.name === args.team);
  if (!teams.length) { console.error('✗ Geen gezin met Egg-sellent gevonden.'); process.exit(2); }
  console.log(`Voorraad oud${nw ? ' tegen nieuw' : ' (nieuwe berekening nog niet ingeplugd: scripts/lib/stock-new.mjs)'} · vandaag ${today} · R1 ${r1}`);
  let fail = false;
  for (const t of teams) {
    const of = x => (data[x] || []).filter(r => r.team_id === t.id);
    const rows = { visits: of('visits'), stock_events: of('stock_events'), addresses: of('addresses') };
    const members = Object.fromEntries(of('team_members').map(m => [m.user_id, m.name || m.user_id]));
    const settings = (of('team_apps')[0] || {}).settings || {};
    const first = [...rows.stock_events.filter(e => !e.deleted).map(e => e.date), ...rows.visits.filter(v => !v.deleted).map(v => v.date)].sort()[0];
    const from = args.from || (first && first > addDays(today, -60) ? first : addDays(today, -60));
    const r = analyseTeam(rows, { from, to: today, r1, today, members, NEW: nw && nw.make, newFrom: settings.stock_from || (nw && nw.defaultFrom) });
    console.log(`\n=== ${t.name} (${t.id}) ===`);
    const shown = args.days ? r.days : r.days.filter(d => d.diff);
    if (nw) {
      console.log(`Dagen ${from} t/m ${today}: ${r.days.filter(d => d.diff).length} met verschil.`);
      for (const d of shown) console.log(`  ${d.date}  oud ${String(d.old ?? '-').padStart(5)}  nieuw ${String(d.new ?? '-').padStart(5)}  verschil ${String(d.diff ?? 0).padStart(5)}  ${d.reasons.join(', ') || (d.diff ? 'ONVERKLAARD' : '')}`);
    } else {
      for (const d of (args.days ? r.days : r.days.slice(-14))) console.log(`  ${d.date}  oud ${String(d.old ?? '-').padStart(5)}`);
      if (!args.days) console.log('  (laatste 14 dagen; --days voor alles)');
    }
    console.log(`Open leveringen in het verleden: ${r.openPast.length ? r.openPast.map(e => `${e.date} (${e.ordered} besteld)`).join(', ') : 'geen'}`);
    console.log(`Datums met twee of meer leveringen: ${r.doubles.length ? r.doubles.map(d => `${d.date} (${d.qty.join(' + ')}${d.dupOk ? ', klopt' : ''})`).join(', ') : 'geen'}`);
    const g = r.gate;
    console.log(`R2-poort (verkoop vanaf ${g.from}):`);
    console.log(`  (a) verkoop zonder sold_at: ${g.a.length ? g.a.length + ' ✗' : '0 ✓'}`);
    for (const x of g.a) console.log(`      ${x.date} ${x.id} · ${x.eggs} eieren · door ${x.by}`);
    console.log(`  (b) bezoeken met verkoop weg door verwijderd adres sinds ${r1}: ${g.b.length ? g.b.length + ' ✗' : '0 ✓'}${g.cleared ? ` (en ${g.cleared}× "Invoer gewist" bij een bestaand adres, geen overtreding)` : ''}`);
    for (const x of g.b) console.log(`      ${x.date} ${x.id} · ${x.eggs} eieren · door ${x.by}`);
    console.log(`  (c) onverklaard verschil oud/nieuw vóór R1: ${g.c == null ? 'nog niet te controleren (geen nieuwe berekening)' : g.c.length ? g.c.length + ' ✗' : '0 ✓'}`);
    if (g.c) for (const x of g.c) console.log(`      ${x.date} oud ${x.old} nieuw ${x.new}`);
    console.log(`  → ${g.ok ? (g.c == null ? 'a en b gehaald; c volgt in R2' : 'gehaald') : 'NIET gehaald'}`);
    if (!g.ok) fail = true;
  }
  process.exit(fail ? 1 : 0);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();

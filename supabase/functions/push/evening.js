// Avondmelding — wat er vanavond in de melding komt. Rekenwerk zonder scherm, database of netwerk.
//
// Eén bestand voor de server (push/index.ts) én de app (voorbeeld in de hub: shared/push.js; Uitlenen: lending/plan.js),
// zodat het voorbeeld precies is wat er verstuurd wordt. Het staat bij de functie, want `supabase functions deploy`
// neemt alleen bestanden uit deze map zeker mee. Getest in tests/evening.test.mjs.
//
// Hooguit één melding per telefoon per avond, voor alle apps samen. Niets te melden = geen melding.
// Instelling per telefoon: push_subscriptions.prefs.evening = { time: '19:30', lend: true, pack: true }.

const DAYS = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const MON = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const noon = s => new Date(`${String(s).slice(0, 10)}T12:00:00Z`);
export const addDays = (s, n) => { const d = noon(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysTo = (s, day) => Math.round((noon(s) - noon(day)) / 864e5);
const fmt = s => { const d = noon(s); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
const key = s => String(s || '').trim().toLowerCase();
const things = n => `${n} ${n === 1 ? 'ding' : 'dingen'}`;

// Paklijsten: zoveel dagen voor vertrek komt er een herinnering, als er nog iets open staat.
export const PACK_DAYS = [3, 1];
const MAX_LINES = 4;

/* ---------- Uitlenen ---------- */
// Volgende herinnering na `now`: na het ritme (days, null = geen ritme), of eerder: de dag vóór de terugdatum.
// first = net ingevoerd of gewijzigd: is de terugdatum morgen al, dan op die dag zelf. null = geen herinnering meer.
export function nextReminder(days, due, now, first = false) {
  const next = days ? addDays(now, days) : null;
  if (!due || due <= now) return next;
  const before = addDays(due, -1), d = before > now ? before : first ? due : null;
  return !d ? next : !next || d < next ? d : next;
}
// Aan de beurt op deze dag. Ook wat vandaag al verstuurd is: een tweede telefoon kan een later tijdstip hebben.
const lendDue = (it, day) => !it.returned_at && !it.deleted && ((!!it.remind_next && it.remind_next <= day) || it.reminded_on === day);
function lendLine(it, day) {
  const { what, from_name: from, to_name: to } = it, n = it.due ? daysTo(it.due, day) : null;
  if (n === 0 || n === 1) {
    const when = n ? 'Morgen' : 'Vandaag';
    return !from ? `${when} terug van ${to}: ${what}` : `${when} terug naar ${from}: ${what}${to ? ` (ligt bij ${to})` : ''}`;
  }
  const late = n !== null && n < 0 ? ` Afgesproken was ${fmt(it.due)}.` : '';
  return (to ? `Ligt ${what}${from ? ` van ${from}` : ''} nog bij ${to}?` : `Heb je ${what} van ${from} nog?`) + late;
}

/* ---------- Paklijsten ---------- */
// lists = pack_lists met items; alleen wat deze gebruiker mag zien. Eén regel per vakantie (of losse lijst).
// Voor jou: op jouw naam of Iedereen. De rest: nog niet verdeeld, of op naam van iemand zonder account.
function packLines({ day, userId, lists, trips, members }) {
  const names = new Set((members || []).map(m => key(m.name)).filter(Boolean));
  const mine = key(((members || []).find(m => m.user_id === userId) || {}).name);
  const groups = new Map();
  for (const l of lists || []) {
    if (l.deleted || l.archived_at || !(l.shared || l.created_by === userId)) continue;
    const t = l.trip_id && (trips || []).find(x => x.id === l.trip_id && !x.deleted), on = t ? t.start_on : l.on_date;
    if (!on || !PACK_DAYS.includes(daysTo(on, day))) continue;
    const k = t ? `t:${t.id}` : `l:${l.id}`, g = groups.get(k) || { name: t ? t.name : l.name, on, trip: t ? t.id : '', own: 0, rest: 0 };
    for (const i of l.items || []) {
      if (i.deleted || i.done_at) continue;
      const w = key(i.who);
      if (w === 'iedereen' || (w && w === mine)) g.own++; else if (!w || !names.has(w)) g.rest++;
    }
    groups.set(k, g);
  }
  return [...groups.values()].filter(g => g.own + g.rest).sort((a, b) => a.on.localeCompare(b.on) || a.name.localeCompare(b.name, 'nl')).map(g => {
    const when = daysTo(g.on, day) === 1 ? 'morgen' : DAYS[noon(g.on).getUTCDay()];
    const left = !g.own ? `nog ${things(g.rest)} in te pakken` : `nog ${things(g.own)} voor jou${g.rest ? ` en ${g.rest} voor de rest` : ''}`;
    return { text: `${g.name}, ${when} weg: ${left}`, trip: g.trip };
  });
}

/* ---------- samen ---------- */
// data = { day, userId, lend: [lend_items van dit gezin], lists, trips, members }. Een app die niet mag of uit staat: weglaten.
// → null (geen melding) of { title, body, url, lendIds }
export function eveningBundle(data) {
  const { day, userId } = data;
  const pack = packLines(data);
  const soon = it => it.due && [0, 1].includes(daysTo(it.due, day)) ? 0 : 1;
  const lend = (data.lend || []).filter(it => it.member_id === userId && lendDue(it, day))
    .sort((a, b) => soon(a) - soon(b) || String(a.since).localeCompare(String(b.since)) || String(a.what).localeCompare(String(b.what), 'nl'));
  const lines = pack.map(p => p.text).concat(lend.map(it => lendLine(it, day)));
  if (!lines.length) return null;
  const more = lines.length > MAX_LINES ? lines.length - MAX_LINES + 1 : 0;
  const body = (more ? lines.slice(0, MAX_LINES - 1).concat(`En nog ${more} meer`) : lines).join('\n');
  const both = pack.length && lend.length, trips = [...new Set(pack.map(p => p.trip))];
  return {
    title: both ? 'Thuis' : pack.length ? 'Paklijsten' : 'Uitlenen', body,
    url: both ? './?view=home' : lend.length ? './lending/' : trips.length === 1 && trips[0] ? `./packing/?trip=${encodeURIComponent(trips[0])}` : './packing/',
    lendIds: lend.map(it => it.id),
  };
}
// Instelling van een telefoon. Oude vorm (Uitlenen tot v3.37): { lend: { time } }.
export const eveningPrefs = p => p && p.evening && p.evening.time ? p.evening : p && p.lend && p.lend.time ? { time: p.lend.time, lend: true, pack: false } : null;

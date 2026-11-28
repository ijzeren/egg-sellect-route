// Training — programmalogica (zonder scherm, dus ook te testen met node --test).
//
// Voortgang per programma en per account:
//   { v: 1,
//     settings: { days: [1, 3, 5], times?: { 1: '07:15', 5: '18:00' }, u: '2026-11-22T10:00:00.000Z' },   // vaste trainingsdagen (0 = zondag … 6 = zaterdag),
//                                                                       // optioneel starttijd per dag (voor de Agenda); oud: time = één tijd voor alle dagen
//     resetAt: null | iso-tijd,                                         // alles van vóór dit moment telt niet meer
//     log: [ { id, les, d: 'jjjj-mm-dd', bonus, manual?, at: iso-tijd } ],
//     marks: { 'jjjj-mm-dd': { s: 'skip' | 'off' | '', u: iso-tijd } } }   // overgeslagen / afgemeld per dag (v3.27)
//   settings.hist: [ { f: 'jjjj-mm-dd', days: [1, 3] } ]                 // welke dagen vanaf wanneer trainingsdagen waren
//   plans: { 'jjjj-mm-dd': { t: 'HH:MM' | '', on: true | false, u: iso-tijd } }   // losse keren op een datum (sport, v3.28)
//
// - Een les is "klaar" zodra er een sessie van in de log staat. Lessen gaan op volgorde; de volgende les is de
//   eerste die nog niet klaar is.
// - Planning: de volgende les valt op de eerstvolgende trainingsdag (vandaag als je vandaag nog niet hebt getraind),
//   de lessen daarna op de trainingsdagen erna. Een gemiste dag schuift alles door, zonder strafpunten.
// - Bonustraining: een sessie op een dag die geen trainingsdag is. Die telt gewoon mee (je loopt dan voor op schema).
// - Samenvoegen (sync tussen telefoons): log = vereniging op id, settings = nieuwste wint, resetAt = laatste,
//   marks = per dag de nieuwste (wissen = s '' met een nieuwere u, zodat de andere telefoon hem niet terugzet).
// - Afvinken (v3.27): per geplande dag gedaan (een sessie in de log), overgeslagen of afgemeld (ziek, vakantie).
//   Afgemeld telt niet mee in de inzet en breekt de reeks niet; overgeslagen en niet afgevinkt wel.
//   "Gepland" volgt settings.hist: een dag is alleen gemist als het op dat moment een trainingsdag was.
//   Een sessie (gedaan) kan niet worden teruggedraaid; overgeslagen en afgemeld wel.

export const DSH = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
export const DAYNAMES = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const MON = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // maandag eerst

/* ---------- datums (lokale tijd, nooit toISOString voor een dag) ---------- */
const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const dow = s => pd(s).getDay();
export const weekStart = s => addDays(s, -((dow(s) + 6) % 7));
export const today = () => ymd(new Date());
export const fmtShort = s => { const d = pd(s); return `${DSH[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`; };
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- voortgang ---------- */
const isTime = v => /^\d{2}:\d{2}$/.test(v || '');
export function emptyProgress() { return { v: 1, settings: { days: [], u: null }, resetAt: null, log: [], marks: {}, plans: {} }; }
const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
export const MARKS = ['skip', 'off'];

export function normalize(p) {
  const e = emptyProgress();
  if (!p || typeof p !== 'object') return e;
  const s = p.settings && typeof p.settings === 'object' ? p.settings : {};
  const days = Array.isArray(s.days) ? [...new Set(s.days.map(Number).filter(n => n >= 0 && n <= 6))].sort((a, b) => a - b) : [];
  const log = Array.isArray(p.log) ? p.log.filter(x => x && x.id && x.les >= 1 && /^\d{4}-\d{2}-\d{2}$/.test(x.d)) : [];
  const settings = { days, u: s.u || null };
  // Starttijd per trainingsdag (versie 3.15). Oude instellingen hadden één tijd (time) voor alle dagen.
  const times = {};
  for (const d of days) {
    const t = s.times && typeof s.times === 'object' ? s.times[d] : s.time;
    if (isTime(t)) times[d] = t;
  }
  if (Object.keys(times).length) settings.times = times;
  // Circuit (Bio-circuit): eigen lijst toestellen in vaste volgorde.
  // Sport (v3.28): naam, icoon en duur van deze sport
  if (s.sport && typeof s.sport === 'object' && s.sport.n) settings.sport = { n: String(s.sport.n).slice(0, 30), i: String(s.sport.i || '').slice(0, 8), min: Math.min(300, Math.max(10, +s.sport.min || 60)) };
  if (Array.isArray(s.stations)) settings.stations = s.stations.filter(x => x && x.id && x.n).map(x => ({ id: String(x.id), n: String(x.n) }));
  // Geschiedenis van de trainingsdagen (v3.27): oplopend op datum, per datum de laatste.
  if (Array.isArray(s.hist)) {
    const by = new Map();
    for (const h of s.hist) if (h && isDay(h.f) && Array.isArray(h.days)) by.set(h.f, [...new Set(h.days.map(Number).filter(n => n >= 0 && n <= 6))].sort((a, b) => a - b));
    const hist = [...by.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([f, ds]) => ({ f, days: ds }));
    if (hist.length) settings.hist = hist;
  }
  // Overgeslagen / afgemeld per dag. Een gewiste markering (s '') blijft bewaard voor het samenvoegen.
  const marks = {};
  if (p.marks && typeof p.marks === 'object') {
    for (const [d, m] of Object.entries(p.marks)) {
      if (!isDay(d) || !m || typeof m !== 'object') continue;
      const st = MARKS.includes(m.s) ? m.s : '';
      if (p.resetAt && (m.u || '') <= p.resetAt) continue;
      marks[d] = { s: st, u: m.u || '' };
    }
  }
  // Losse keren op een datum (sport). Weggehaald = on false, bewaard voor het samenvoegen.
  const plans = {};
  if (p.plans && typeof p.plans === 'object') {
    for (const [d, x] of Object.entries(p.plans)) {
      if (!isDay(d) || !x || typeof x !== 'object') continue;
      if (p.resetAt && (x.u || '') <= p.resetAt) continue;
      plans[d] = { t: isTime(x.t) ? x.t : '', on: x.on !== false, u: x.u || '' };
    }
  }
  return { v: 1, settings, resetAt: p.resetAt || null, log: activeLog(log, p.resetAt), marks, plans };
}
const activeLog = (log, resetAt) => (resetAt ? log.filter(x => (x.at || '') > resetAt) : log)
  .slice().sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (a.at || '') < (b.at || '') ? -1 : 1));

export const hasSchedule = p => p.settings.days.length > 0;
export const isTrainingDay = (p, d) => p.settings.days.includes(dow(d));

// Les → datum waarop hij voor het eerst klaar was.
export function doneMap(p) {
  const m = {};
  for (const x of p.log) if (!m[x.les]) m[x.les] = x.d;
  return m;
}
export const doneCount = (p, total) => Object.keys(doneMap(p)).filter(n => n <= total).length;
export function nextLesson(p, total) {
  const m = doneMap(p);
  for (let i = 1; i <= total; i++) if (!m[i]) return i;
  return 0;
}
export const sessionsOn = (p, d) => p.log.filter(x => x.d === d);

// Is een sessie op deze dag een bonustraining?
export const isBonusDay = (p, d) => hasSchedule(p) && !isTrainingDay(p, d);

// Eerstvolgende trainingsdag vanaf `from` (inclusief), of null zonder schema.
export function nextTrainingDay(p, from) {
  if (!hasSchedule(p)) return null;
  for (let i = 0; i < 7; i++) { const d = addDays(from, i); if (isTrainingDay(p, d)) return d; }
  return null;
}

// Planning van de lessen die nog open staan: [{ les, d }].
export function schedule(p, total, now = today()) {
  const out = [];
  let les = nextLesson(p, total);
  if (!les || !hasSchedule(p)) return out;
  const m = doneMap(p);
  // Vandaag al getraind? Dan begint de planning morgen.
  let d = nextTrainingDay(p, sessionsOn(p, now).length ? addDays(now, 1) : now);
  for (; les <= total; les++) {
    if (m[les]) continue;
    out.push({ les, d });
    d = nextTrainingDay(p, addDays(d, 1));
  }
  return out;
}

// Trainingen op rij: aaneengesloten trainingsdagen (terug vanaf vandaag) waarop getraind is.
// Vandaag telt pas mee als er al getraind is; andere dagen (bonus) breken de reeks niet.
// Afgemeld (ziek, vakantie) slaat de dag over zonder de reeks te breken; overgeslagen breekt hem wel.
export function streak(p, now = today()) {
  if (!hasSchedule(p) || !p.log.length) return 0;
  const trained = new Set(p.log.map(x => x.d)), first = p.log[0].d;
  let c = 0, d = now;
  if (plannedOn(p, d) && !trained.has(d)) d = addDays(d, -1);
  for (let i = 0; i < 800 && d >= first; i++, d = addDays(d, -1)) {
    if (!plannedOn(p, d)) continue;
    if (trained.has(d)) c++;
    else if (markOn(p, d) === 'off') continue;
    else break;
  }
  return c;
}

// Deze week: { done: trainingen deze week (incl. bonus), planned: aantal trainingsdagen }.
// Afgemelde dagen tellen niet als gepland.
export function thisWeek(p, now = today()) {
  const ws = weekStart(now), we = addDays(ws, 6);
  let off = 0, extra = 0;
  for (let d = ws; d <= we; d = addDays(d, 1)) {
    if (isTrainingDay(p, d) && markOn(p, d) === 'off' && !sessionsOn(p, d).length) off++;
    if (planOn(p, d) && !isTrainingDay(p, d) && markOn(p, d) !== 'off') extra++;   // losse keer (sport)
  }
  return { done: new Set(p.log.filter(x => x.d >= ws && x.d <= we).map(x => x.d)).size, planned: Math.max(0, p.settings.days.length - off) + extra };
}

export const bonusCount = p => p.log.filter(x => x.bonus).length;

// Sessie vastleggen (ook "gedaan zonder de app" met manual = true). Geeft de nieuwe log-regel terug.
export function record(p, les, d = today(), manual = false) {
  const x = { id: uid(), les, d, bonus: isBonusDay(p, d), at: new Date().toISOString() };
  if (manual) x.manual = true;
  p.log.push(x);
  p.log = activeLog(p.log, p.resetAt);
  return x;
}

// times: optioneel starttijd per dag: { 1: '07:15', 5: '18:00' }, of één 'HH:MM' voor alle dagen ('' = geen tijden);
// weglaten = tijden blijven zoals ze waren (voor dagen die blijven). day = vanaf wanneer de dagen gelden (standaard vandaag).
export function setDays(p, days, times, day = today()) {
  const ds = [...new Set(days)].sort((a, b) => a - b);
  const next = { ...p.settings, days: ds, u: new Date().toISOString() };
  delete next.time;
  const src = times === undefined ? (p.settings.times || {}) : typeof times === 'string' ? Object.fromEntries(ds.map(d => [d, times])) : (times || {});
  const out = {};
  for (const d of ds) if (isTime(src[d])) out[d] = src[d];
  if (Object.keys(out).length) next.times = out; else delete next.times;
  // geschiedenis: vanaf vandaag gelden deze dagen (dezelfde dag opnieuw kiezen vervangt die dag)
  const hist = histOf(p).filter(h => h.f < day);
  next.hist = [...hist, { f: day, days: ds }];
  p.settings = next;
}
// Starttijd op een dag van de week ('' = geen vaste tijd).
export const timeOn = (p, d) => ((p.settings && p.settings.times) || {})[d] || '';

export function reset(p) { p.resetAt = new Date().toISOString(); p.log = []; }

// Twee versies samenvoegen (telefoon + server). Volgorde maakt niet uit.
export function merge(a, b) {
  a = normalize(a); b = normalize(b);
  const resetAt = [a.resetAt, b.resetAt].filter(Boolean).sort().pop() || null;
  // Dezelfde sessie aan twee kanten (bijv. later gewichten ingevuld): de laatst gewijzigde wint (u, anders at).
  const byId = new Map(), ver = x => x.u || x.at || '';
  for (const x of [...a.log, ...b.log]) { const y = byId.get(x.id); if (!y || ver(x) >= ver(y)) byId.set(x.id, x); }
  const settings = (a.settings.u || '') >= (b.settings.u || '') ? a.settings : b.settings;
  const marks = { ...a.marks };
  for (const [d, m] of Object.entries(b.marks)) if (!marks[d] || (m.u || '') > (marks[d].u || '')) marks[d] = m;
  for (const d of Object.keys(marks)) if (resetAt && (marks[d].u || '') <= resetAt) delete marks[d];
  const plans = { ...a.plans };
  for (const [d, x] of Object.entries(b.plans)) if (!plans[d] || (x.u || '') > (plans[d].u || '')) plans[d] = x;
  for (const d of Object.keys(plans)) if (resetAt && (plans[d].u || '') <= resetAt) delete plans[d];
  return { v: 1, settings, resetAt, log: activeLog([...byId.values()], resetAt), marks, plans };
}

export const same = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));

/* ---------- afvinken en inzet (v3.27) ---------- */
// Geschiedenis van de trainingsdagen. Oude gegevens zonder geschiedenis: de huidige dagen gelden vanaf de eerste
// training, of anders vanaf het moment dat de dagen zijn gekozen.
export function histOf(p) {
  const s = p.settings || {};
  if (Array.isArray(s.hist) && s.hist.length) return s.hist;
  if (!(s.days || []).length) return [];
  const firstLog = p.log && p.log.length ? p.log[0].d : null, set = s.u ? ymd(new Date(s.u)) : null;
  const f = [firstLog, set].filter(Boolean).sort()[0] || today();
  return [{ f, days: s.days }];
}
// Losse keer op een datum (sport): { t, on, u } of null.
export const planOn = (p, d) => { const x = (p.plans || {})[d]; return x && x.on !== false ? x : null; };
export function setPlan(p, d, t = '', on = true) {
  p.plans = { ...(p.plans || {}), [d]: { t: isTime(t) ? t : '', on: !!on, u: new Date().toISOString() } };
}
// Komende losse keren vanaf `from` (oplopend): [{ d, t }]
export const plansFrom = (p, from = today()) => Object.entries(p.plans || {}).filter(([d, x]) => d >= from && x.on !== false).map(([d, x]) => ({ d, t: x.t || '' })).sort((a, b) => (a.d < b.d ? -1 : 1));
// Starttijd op een datum: die van de losse keer, anders die van de vaste dag.
export const timeOnDate = (p, d) => (planOn(p, d) || {}).t || timeOn(p, dow(d));
// Eerstvolgende geplande dag (vaste dag of losse keer) vanaf `from`, binnen `horizon` dagen; null als er niets is.
export function nextPlannedDay(p, from = today(), horizon = 120) {
  for (let i = 0; i < horizon; i++) { const d = addDays(from, i); if (plannedOn(p, d) && markOn(p, d) !== 'off') return d; }
  return null;
}
// Was d (volgens de dagen die toen golden) een trainingsdag, of een losse keer?
export function plannedOn(p, d) {
  if (planOn(p, d)) return true;
  let cur = null;
  for (const h of histOf(p)) if (h.f <= d) cur = h; else break;
  return !!cur && cur.days.includes(dow(d));
}
export const markOn = (p, d) => ((p.marks || {})[d] || {}).s || '';
// Overgeslagen ('skip'), afgemeld ('off') of wissen ('') voor een dag.
export function setMark(p, d, s) {
  p.marks = { ...(p.marks || {}), [d]: { s: MARKS.includes(s) ? s : '', u: new Date().toISOString() } };
}
// Stand van een dag: 'done' | 'bonus' | 'skip' | 'off' | 'missed' | 'today' | 'planned' | '' (geen trainingsdag).
export function dayState(p, d, now = today()) {
  const planned = plannedOn(p, d);
  if (sessionsOn(p, d).length) return planned ? 'done' : 'bonus';
  const m = markOn(p, d);
  if (m) return m;
  if (!planned) return '';
  return d < now ? 'missed' : d === now ? 'today' : 'planned';
}
// Inzet over een periode (tot en met vandaag): geplande dagen, gedaan, overgeslagen, afgemeld, niet afgevinkt en bonus.
// pct = gedaan / (gepland − afgemeld); vandaag telt alleen als hij al is afgevinkt.
export function effort(p, from, to, now = today()) {
  const r = { planned: 0, done: 0, skip: 0, off: 0, missed: 0, bonus: 0, pct: null };
  const end = to < now ? to : now;
  for (let d = from; d <= end; d = addDays(d, 1)) {
    const st = dayState(p, d, now);
    if (st === 'bonus') { r.bonus++; continue; }
    if (!plannedOn(p, d) || st === 'today') continue;
    r.planned++;
    if (st === 'done') r.done++; else if (st === 'skip') r.skip++; else if (st === 'off') r.off++; else if (st === 'missed') r.missed++;
  }
  const base = r.planned - r.off;
  r.pct = base > 0 ? Math.round(r.done / base * 100) : null;
  return r;
}
// De laatste n weken (oudste eerst): [{ ws, ...effort }]
export function effortWeeks(p, n = 8, now = today()) {
  const ws = weekStart(now);
  return Array.from({ length: n }, (_, i) => { const w = addDays(ws, (i - n + 1) * 7); return { ws: w, ...effort(p, w, addDays(w, 6), now) }; });
}
// Deze maand: van de 1e tot en met vandaag.
export const monthStart = s => `${s.slice(0, 8)}01`;
// Geplande dagen van de afgelopen `days` dagen die nog niet zijn afgevinkt (nieuwste eerst).
export function toCheck(p, days = 14, now = today()) {
  const out = [];
  for (let i = 1; i <= days; i++) { const d = addDays(now, -i); if (dayState(p, d, now) === 'missed') out.push(d); }
  return out;
}

/* ---------- circuit: steeds dezelfde training op vaste dagen (Bio-circuit) ---------- */
// Geen genummerde lessen: elke sessie krijgt gewoon het volgende volgnummer.
export const sessionCount = p => new Set(p.log.map(x => x.id)).size;
export const nextSessionNo = p => p.log.reduce((m, x) => Math.max(m, x.les), 0) + 1;
// Laatst genoteerde gewicht per toestel: { toestel-id: { w, d } }.
export function lastWeights(p) {
  const m = {};
  for (const x of p.log) for (const [id, w] of Object.entries(x.w || {})) if (w !== '' && w != null) m[id] = { w, d: x.d };
  return m;
}
// Eerstvolgende geplande circuittraining: vandaag als je vandaag nog niet hebt getraind, anders vanaf morgen.
export const nextCircuitDay = (p, now = today()) => nextTrainingDay(p, sessionsOn(p, now).length ? addDays(now, 1) : now);
export function circuitStatus(p, now = today()) {
  const n = sessionCount(p);
  if (!hasSchedule(p)) return { line: 'Kies je trainingsdagen', sub: n ? `${n} ${n === 1 ? 'training' : 'trainingen'}` : '' };
  const w = thisWeek(p, now), sub = `${n} ${n === 1 ? 'training' : 'trainingen'} · deze week ${w.done} van ${w.planned}`;
  const trainedToday = sessionsOn(p, now).length > 0, next = nextCircuitDay(p, now);
  if (isTrainingDay(p, now) && !trainedToday) return { line: 'Vandaag trainen', sub, today: true };
  if (trainedToday) return { line: `Vandaag gedaan · volgende ${fmtShort(next)}`, sub };
  return { line: `Volgende training ${fmtShort(next)}`, sub, bonus: true };
}

// Sport (Padel): vaste dagen en losse keren.
export function sportStatus(p, now = today()) {
  const n = sessionCount(p), w = thisWeek(p, now);
  const sub = `${n} keer gespeeld${w.done || w.planned ? ` · deze week ${w.done}${w.planned ? ` van ${w.planned}` : ''}` : ''}`;
  const playedToday = sessionsOn(p, now).length > 0, next = nextPlannedDay(p, playedToday ? addDays(now, 1) : now);
  const at = d => { const t = timeOnDate(p, d); return t ? ` · ${t}` : ''; };
  if (!next && !playedToday) return { line: 'Plan een vaste dag of een losse keer', sub: n ? sub : '' };
  if (next === now) return { line: `Vandaag${at(now)}`, sub, today: true };
  if (playedToday) return { line: `Vandaag gespeeld${next ? ` · volgende ${fmtShort(next)}` : ''}`, sub };
  return { line: `Volgende keer ${fmtShort(next)}${at(next)}`, sub };
}

// Korte status voor de tegel op het startscherm en de kop van de app.
export function status(p, total, now = today()) {
  const n = doneCount(p, total), les = nextLesson(p, total);
  if (!hasSchedule(p)) return { line: n ? `Les ${les || total} van ${total}` : 'Kies je trainingsdagen', sub: `${n}/${total} lessen klaar` };
  if (!les) return { line: 'Programma voltooid 🎉', sub: `${total}/${total} lessen klaar` };
  const w = thisWeek(p, now), sub = `${n}/${total} lessen · deze week ${w.done} van ${w.planned}`;
  const trainedToday = sessionsOn(p, now).length > 0, plan = schedule(p, total, now)[0];
  if (isTrainingDay(p, now) && !trainedToday) return { line: `Vandaag: les ${les}`, sub, today: true };
  if (trainedToday) return { line: `Vandaag gedaan · les ${les} op ${fmtShort(plan.d)}`, sub };
  return { line: `Les ${les} op ${fmtShort(plan.d)}`, sub, bonus: true };
}

/* ---------- welk programma openen? ---------- */
// Eerstvolgende geplande training van een programma (vandaag als die nog moet), of null (geen dagen / programma klaar).
export function nextPlanned(p, kind, total, now = today()) {
  if (kind === 'sport') return nextPlannedDay(p, sessionsOn(p, now).length ? addDays(now, 1) : now);
  if (!hasSchedule(p)) return null;
  if (kind === 'circuit') return nextCircuitDay(p, now);
  const s = schedule(p, total, now)[0];
  return s ? s.d : null;
}
// Kies het meest relevante programma bij het openen van Training:
//   1. een programma met vandaag een training die nog moet,
//   2. anders het programma met de eerstvolgende training,
//   3. anders het laatst gebruikte programma (`last`), anders het eerste waar je in meedoet.
// entries: [{ id, kind, total, data }] = jouw trainingen (alleen programma's waar je aan meedoet).
// Bij gelijke dag wint het laatst gebruikte programma.
export function pickProgram(entries, last, now = today()) {
  const list = (entries || []).filter(Boolean).map(e => ({ ...e, d: nextPlanned(normalize(e.data), e.kind, e.total, now) }));
  const planned = list.filter(e => e.d).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (b.id === last) - (a.id === last)));
  if (planned.length) return planned[0].id;
  if (last && list.some(e => e.id === last)) return last;
  return list.length ? list[0].id : null;
}

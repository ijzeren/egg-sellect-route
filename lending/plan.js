// Uitlenen — rekenwerk zonder scherm (testbaar met node --test, zie tests/lending.test.mjs).
//
// Een regel (lend_items) heeft from_name (van wie we het hebben, '' = van ons) en to_name (bij wie het nu is,
// '' = bij ons). Daaruit volgt de soort:
//   out      uitgeleend   from '' , to 'Jan'
//   in       geleend      from 'Piet', to ''
//   through  doorgeleend  from 'Piet', to 'Jan'
// Herinneringen: remind_days (om de hoeveel dagen, null = geen ritme), remind_next (volgende), reminded_on (verstuurd,
// nog niet beantwoord). Met een terugdatum (due) komt er ook een herinnering op de dag ervoor. De server
// (supabase/functions/push) stuurt de avondmelding en zet remind_next verder, met dezelfde berekening.
import { nextReminder as next } from '../supabase/functions/push/evening.js';

const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => iso(new Date());
export const pd = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return iso(d); };
export const daysBetween = (a, b) => Math.round((pd(b) - pd(a)) / 864e5);
const DSH = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
const MON = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
// "3 nov", met het jaar erbij als het niet dit jaar is
export function fmtDate(s, now = today()) {
  if (!s) return '';
  const d = pd(s), y = d.getFullYear() !== pd(now).getFullYear() ? ` ${d.getFullYear()}` : '';
  return `${d.getDate()} ${MON[d.getMonth()]}${y}`;
}
export const fmtDay = s => { const d = pd(s); return `${DSH[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`; };

export const kindOf = it => it.from_name && it.to_name ? 'through' : it.to_name ? 'out' : 'in';
export const isOut = it => !!it.to_name;   // ligt bij iemand anders (uitgeleend of doorgeleend)
export const isIn = it => !!it.from_name;  // is van iemand anders (geleend of doorgeleend)
export const isOpen = it => !it.returned_at && !it.deleted;

// Herinnering: om de hoeveel dagen. null = nooit.
export const RHYTHMS = [[7, 'Elke week'], [14, 'Om de 2 weken'], [30, 'Elke maand'], [91, 'Elke 3 maanden']];
export const DEFAULT_REMIND = 14;
export const rhythmLabel = n => (RHYTHMS.find(r => r[0] === n) || [0, n ? `Om de ${n} dagen` : 'Nooit'])[1];

// Volgende herinnering na vandaag; first = net ingevoerd of gewijzigd (uitleg in evening.js).
export const nextReminder = (days, due, now = today(), first = false) => next(days, due, now, first);
// Moet je dit even nagaan? Herinnering verstuurd en niet beantwoord, of aan de beurt (ook zonder meldingen).
export function needsCheck(it, now = today()) {
  if (!isOpen(it)) return false;
  return !!it.reminded_on || (!!it.remind_next && it.remind_next <= now);
}
export const isLate = (it, now = today()) => isOpen(it) && !!it.due && it.due < now;

// "vandaag", "3 dagen", "2 weken", "4 maanden", "1 jaar"
export function duration(from, to = today()) {
  const n = Math.max(0, daysBetween(from, to));
  if (n === 0) return 'vandaag';
  if (n < 14) return n === 1 ? '1 dag' : `${n} dagen`;
  if (n < 61) return `${Math.floor(n / 7)} weken`;
  if (n < 365) return `${Math.floor(n / 30.4)} maanden`;
  const y = Math.floor(n / 365);
  return y === 1 ? '1 jaar' : `${y} jaar`;
}

// Korte uitleg onder een regel: "aan Jan · sinds 3 nov (2 weken)" of "van Piet, nu bij Jan · …"
export function whoLine(it) {
  const k = kindOf(it);
  if (k === 'out') return `aan ${it.to_name}`;
  if (k === 'in') return `van ${it.from_name}`;
  return `van ${it.from_name}, nu bij ${it.to_name}`;
}

// Namen die al eens gebruikt zijn: vaakst gebruikt eerst (voor het invullen).
export function names(items) {
  const count = new Map();
  for (const it of items || []) for (const n of [it.from_name, it.to_name]) {
    const t = String(n || '').trim(); if (!t) continue;
    const k = t.toLowerCase(), c = count.get(k) || { name: t, n: 0 };
    c.n++; count.set(k, c);
  }
  return [...count.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'nl')).map(c => c.name);
}

// Open lijsten: oudste eerst (wat het langst weg is, staat bovenaan); te laat en "even nagaan" vóór de rest.
export function sortOpen(list, now = today()) {
  const w = it => (isLate(it, now) ? 0 : needsCheck(it, now) ? 1 : 2);
  return list.slice().sort((a, b) => w(a) - w(b) || String(a.since).localeCompare(String(b.since)) || String(a.what).localeCompare(String(b.what), 'nl'));
}
export const outList = (items, now) => sortOpen((items || []).filter(it => isOpen(it) && isOut(it)), now);
export const inList = (items, now) => sortOpen((items || []).filter(it => isOpen(it) && isIn(it)), now);
export const history = items => (items || []).filter(it => it.returned_at && !it.deleted).sort((a, b) => String(b.returned_at).localeCompare(String(a.returned_at)));

// Logregel (historie binnen één regel): { at, kind, name }
//   kind: 'out' uitgeleend aan, 'in' geleend van, 'on' doorgeleend aan, 'home' terug bij ons, 'back' terug (klaar),
//         'reopen' toch nog niet terug, 'check' nog daar (herinnering beantwoord), 'ask' teruggevraagd aan
export const logEntry = (kind, name = '', at = new Date().toISOString()) => ({ at, kind, name: name || '' });
export function logText(e) {
  switch (e.kind) {
    case 'out': return `Uitgeleend aan ${e.name}`;
    case 'in': return `Geleend van ${e.name}`;
    case 'on': return `Doorgeleend aan ${e.name}`;
    case 'home': return e.name ? `Terug van ${e.name}` : 'Terug bij ons';
    case 'back': return e.name ? `Teruggegeven aan ${e.name}` : 'Terug';
    case 'reopen': return 'Toch nog niet terug';
    case 'ask': return `Teruggevraagd aan ${e.name}`;
    case 'check': return e.name ? `Nog bij ${e.name}` : 'Nog niet terug';
    default: return '';
  }
}

// Berichtje om iets terug te vragen aan wie het heeft (uitgeleend of doorgeleend).
export function askText(it, now = today()) {
  const agreed = it.due ? (it.due < now ? ` We hadden ${fmtDate(it.due, now)} afgesproken.` : ` We hadden afgesproken: ${fmtDate(it.due, now)} terug.`) : '';
  return `Hoi ${it.to_name}! Je hebt nog iets van ${it.from_name ? `${it.from_name}, via ons` : 'ons'}: ${it.what} (sinds ${fmtDate(it.since, now)}).${agreed} Wanneer kan het terugkomen?`;
}
// Snelle keuzes voor Terug op
export const DUE_CHIPS = [[0, 'Geen datum'], [7, '1 week'], [14, '2 weken'], [30, '1 maand']];

// Wat er gebeurt bij afvinken. Doorgeleend en afgevinkt in de lijst Uitgeleend: terug bij ons (nog wel geleend).
// Alle andere gevallen: helemaal terug.
export function tickChange(it, list) {
  if (kindOf(it) === 'through' && list === 'out') return { patch: { to_name: '' }, log: logEntry('home', it.to_name), done: false };
  const name = kindOf(it) === 'out' ? it.to_name : it.from_name;
  return { patch: { returned_at: new Date().toISOString() }, log: logEntry('back', kindOf(it) === 'out' ? '' : name), done: true };
}

// Tegel in de hub: { line, sub, today }
export function tileStatus(items, userId, now = today(), reminders = true) {
  const out = outList(items, now), inn = inList(items, now);
  if (!out.length && !inn.length) return { line: 'Niets uitgeleend of geleend', sub: '' };
  const parts = [];
  if (out.length) parts.push(`${out.length} uitgeleend`);
  if (inn.length) parts.push(`${inn.length} geleend`);
  const check = !reminders ? [] : (items || []).filter(it => needsCheck(it, now) && (!userId || !it.member_id || it.member_id === userId));
  const late = out.concat(inn).filter(it => isLate(it, now));
  const oldest = out.concat(inn).sort((a, b) => String(a.since).localeCompare(String(b.since)))[0];
  const sub = late.length ? `${late[0].what}: terug sinds ${fmtDate(late[0].due, now)}`
    : check.length ? `${check.length === 1 ? check[0].what : check.length + ' dingen'} even nagaan`
      : `${oldest.what}: ${duration(oldest.since, now)} ${isOut(oldest) ? 'weg' : 'bij ons'}`;
  return { line: parts.join(' · '), sub, today: !!(late.length || check.length) };
}

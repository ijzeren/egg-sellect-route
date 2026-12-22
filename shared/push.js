// Avondmelding op deze telefoon: aan, uit, tijdstip en welke apps meedoen. Scherm: hub → Gezin → Meldingen (?view=push).
//   - één rij per telefoon in push_subscriptions, gedeeld met Egg-sellent (dat heeft eigen meldingen, eggs/index.html).
//     Hier alleen de sleutel prefs.evening = { time, lend, pack }; de database voegt samen (trigger push_prefs_merge).
//   - wat er in de melding komt, berekent supabase/functions/push/evening.js: dezelfde code op de server en in het voorbeeld.
//   - keuze op de telefoon: family:hub:push = { endpoint, team, prefs, saved }. Egg-sellent kijkt daarnaar voordat het
//     de inschrijving opzegt.
import './features.js';
import { storage, account, api, canUse, CFG } from './family.js';
import { eveningBundle, addDays } from '../supabase/functions/push/evening.js';

const VAPID = CFG.vapidPublicKey || '';
export const PUSH_OK = typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!VAPID;
export const IS_IOS = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const TIMES = ['17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00', '21:30'];
export const DEFAULT = { time: '19:30', lend: true, pack: true };
// Welke apps meedoen: sleutel in prefs.evening, app en functie (shared/features.js)
export const SOURCES = [
  { key: 'lend', app: 'lending', about: 'De avond voor de terugdatum, en af en toe de vraag of iets er nog is' },
  { key: 'pack', app: 'packing', about: '3 dagen en 1 dag voor vertrek, als er nog iets open staat' },
];

const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const b64uToBuf = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
const need = () => { if (!navigator.onLine) throw new Error('Geen verbinding. Probeer het straks opnieuw.'); };

export const state = () => storage.get('hub', 'push');
export const isOn = () => !!state() && PUSH_OK && Notification.permission === 'granted';
export const prefs = () => ({ ...DEFAULT, ...((state() || {}).prefs || {}) });
// '' = kan aan; 'homescreen' = iPhone, maar niet vanaf het beginscherm; 'unsupported'; 'denied'
export const blocked = () => IS_IOS && !isStandalone() ? 'homescreen' : !PUSH_OK ? 'unsupported' : Notification.permission === 'denied' ? 'denied' : '';

async function subscription() {
  const reg = await navigator.serviceWorker.ready;
  return await reg.pushManager.getSubscription() || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBuf(VAPID) });
}
async function save(sub, evening) {
  const me = account(), j = sub.toJSON();
  // lend: null ruimt de oude instelling van Uitlenen (tot v3.37) op; die zou anders ook nog tellen.
  await api('/rest/v1/push_subscriptions?on_conflict=endpoint', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: { endpoint: j.endpoint, team_id: me.teamId, p256dh: j.keys.p256dh, auth: j.keys.auth, prefs: { evening, lend: null }, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Amsterdam', updated_at: new Date().toISOString() } });
  if (evening) storage.set('hub', 'push', { endpoint: j.endpoint, team: me.teamId, prefs: evening, saved: today() });
}
export async function turnOn() {
  need();
  const perm = await Notification.requestPermission(); // direct in de tik: iOS vraagt alleen na een gebruikersactie
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Meldingen zijn geweigerd. Zet ze aan via Instellingen van de iPhone → Meldingen → Thuis.' : 'Geen toestemming gegeven.');
  await save(await subscription(), prefs());
}
export async function change(patch) { need(); await save(await subscription(), { ...prefs(), ...patch }); }
export async function turnOff() {
  need();
  // Niet uitschrijven: Egg-sellent kan dezelfde inschrijving gebruiken. Alleen de avondmelding uit.
  const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
  if (sub) await save(sub, null);
  storage.remove('hub', 'push'); storage.remove('lending', 'push');
}
// Bij openen van de hub, hooguit één keer per dag of na wisselen van gezin: inschrijving opnieuw bewaren, want de
// telefoon kan een nieuw adres krijgen. Neemt ook de oude instelling van Uitlenen over (stond per app).
export async function refresh() {
  const me = account(), old = storage.get('lending', 'push'), s = state();
  if (!me || !me.teamId || (!s && !old) || !PUSH_OK || Notification.permission !== 'granted' || !navigator.onLine) return;
  if (s && s.saved === today() && s.team === me.teamId) return;
  try { await save(await subscription(), s ? prefs() : { time: old.time || '19:00', lend: true, pack: false }); storage.remove('lending', 'push'); } catch (e) { /* volgende keer opnieuw */ }
}
export const test = () => { need(); return api('/functions/v1/push', { method: 'POST', body: { mode: 'test', app: 'hub' } }); };

/* ---------- voorbeeld ---------- */
// Gegevens voor het voorbeeld. Alleen van apps die deze gebruiker mag gebruiken en waar Herinneringen aan staat.
export async function loadData() {
  const me = account(), t = me.teamId, F = globalThis.ThuisFeatures;
  const rows = await api(`/rest/v1/team_apps?team_id=eq.${t}&app=in.(${SOURCES.map(s => s.app).join(',')})&select=app,settings`);
  const may = app => {
    const r = (rows || []).find(x => x.app === app), admin = me.role === 'admin' || !!(me.apps && me.apps[app] && me.apps[app].role === 'admin');
    return canUse(app) && !!r && F.on(r.settings || {}, app, 'reminders', admin);
  };
  const lendOn = may('lending'), packOn = may('packing');
  const [lend, lists, trips, members] = await Promise.all([
    lendOn ? api(`/rest/v1/lend_items?team_id=eq.${t}&member_id=eq.${me.userId}&deleted=is.false&returned_at=is.null&select=id,member_id,what,from_name,to_name,since,due,remind_days,remind_next,reminded_on`) : [],
    packOn ? api(`/rest/v1/pack_lists?team_id=eq.${t}&deleted=is.false&archived_at=is.null&select=id,name,on_date,shared,created_by,trip_id,items:pack_items(who,done_at,deleted)`) : [],
    packOn ? api(`/rest/v1/pack_trips?team_id=eq.${t}&deleted=is.false&select=id,name,start_on`) : [],
    packOn ? api(`/rest/v1/team_members?team_id=eq.${t}&select=user_id,name`) : [],
  ]);
  return { userId: me.userId, lend, lists, trips, members, may: { lend: lendOn, pack: packOn } };
}
// Eerste avond met een melding: { day, days (0 = vanavond), msg } of null als er de komende 30 dagen niets is.
export function preview(data, p, now = new Date()) {
  const day0 = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`, [h, m] = p.time.split(':').map(Number);
  const passed = now.getHours() * 60 + now.getMinutes() >= h * 60 + m + 90; // de server stuurt tot anderhalf uur na het tijdstip
  for (let i = passed ? 1 : 0; i <= 30; i++) {
    const day = addDays(day0, i), msg = eveningBundle({ ...data, day, lend: p.lend ? data.lend : [], lists: p.pack ? data.lists : [] });
    if (msg) return { day, days: i, msg };
  }
  return null;
}

// Uitlenen — wat het gezin heeft uitgeleend of geleend, en aan wie. Afvinken als het terug is; de historie blijft.
//   - gegevens per gezin in Supabase (lend_items); kopie op de telefoon om offline te lezen en voor de tegel in de hub
//   - rekenwerk (soort, herinneringen, volgorde, tegel): plan.js
//   - herinneringen: per regel om de hoeveel dagen. De app vraagt dan "nog daar?"; met meldingen aan stuurt de server
//     (supabase/functions/push, mode cron) een melding aan wie het regelt. Instelling per telefoon: prefs.lend in
//     push_subscriptions (gedeeld met Egg-sellent; de database voegt de instellingen van beide apps samen).
//   - functies aan/uit per gezin (shared/features.js): herinneringen, doorlenen
import { storage, account, api, applyTheme, esc, registerSW, canUse, CLOUD, CFG } from '../shared/family.js';
import { appSettings } from '../shared/app-settings.js';
import * as L from './plan.js';

applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
registerSW('../');

const APP = 'lending';
const me = account();
const FAMILY = me && me.teamId ? me.teamId : null;
const DKEY = `${FAMILY}:data`;
const ICON_BACK = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
const ICON_CHEV = '<svg class="i chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
// Functies aan/uit voor dit gezin (team_apps.settings.features). Test = alleen beheerders.
const SET = appSettings(APP, () => { if (!typing()) render(); });
const feat = id => SET.feat(id);

// data = { items (open + historie), members [{ user_id, name }], at }
let data = Object.assign({ items: [], members: [], at: null }, (FAMILY && storage.get(APP, DKEY)) || {});
let ui = { view: 'list', tab: 'out', draft: null, q: '' };
let loading = false, offline = false;

const item = id => data.items.find(x => x.id === id);
const memberName = id => { const m = data.members.find(x => x.user_id === id); return m ? (m.user_id === me.userId ? 'jij' : m.name || 'Gezinslid') : ''; };
const many = () => data.members.length > 1;
const checks = () => feat('reminders') ? L.sortOpen(data.items.filter(it => L.needsCheck(it))).sort((a, b) => (b.member_id === me.userId) - (a.member_id === me.userId)) : [];

/* ---------- server ---------- */
async function load() {
  if (!FAMILY || loading || gate()) return;
  loading = true;
  try {
    const [items, members] = await Promise.all([
      api(`/rest/v1/lend_items?team_id=eq.${FAMILY}&deleted=is.false&select=*&order=returned_at.desc.nullsfirst,since&limit=1000`),
      api(`/rest/v1/team_members?team_id=eq.${FAMILY}&select=user_id,name&order=joined_at`).catch(() => data.members),
      SET.load(),
    ]);
    data = { items: items || [], members: members || [], at: new Date().toISOString() };
    persist();
    offline = false;
  } catch (e) {
    offline = e instanceof TypeError || !navigator.onLine;
    if (!offline) toast(e.message, 'err');
  } finally { loading = false; }
  if (['list', 'history'].includes(ui.view) && !typing()) render();
}
const persist = () => storage.set(APP, DKEY, data);
const need = () => { if (!navigator.onLine) throw new Error('Geen verbinding. Probeer het straks opnieuw.'); };
const post = (body) => api('/rest/v1/lend_items', { method: 'POST', headers: { Prefer: 'return=representation' }, body });
const patch = (id, body) => api(`/rest/v1/lend_items?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body });
function upsertLocal(row) { const i = data.items.findIndex(x => x.id === row.id); if (row.deleted) { if (i >= 0) data.items.splice(i, 1); } else if (i >= 0) data.items[i] = row; else data.items.push(row); persist(); }
async function change(it, body, entry) {
  need();
  const [row] = await patch(it.id, entry ? { ...body, log: (it.log || []).concat(entry) } : body);
  upsertLocal(row);
  return row;
}
// Niet opnieuw tekenen terwijl iemand typt (dan sluit het toetsenbord).
const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };

// Afvinken: terug. Doorgeleend en afgevinkt bij Uitgeleend: terug bij ons (en nog wel geleend).
async function tick(id, list) {
  const it = item(id); if (!it) return;
  const before = { returned_at: it.returned_at, to_name: it.to_name, log: it.log || [] };
  const c = L.tickChange(it, list);
  await change(it, c.patch, c.log);
  render();
  const msg = c.done ? `${it.what}: terug. Staat nu bij Historie.` : `${it.what} is terug bij jullie (nog van ${it.from_name}).`;
  toast(msg, '', { label: 'Ongedaan', fn: async () => { await change(item(id), before); render(); toast('Ongedaan gemaakt.'); } });
}
// "Nog daar": volgende herinnering na het ritme.
async function stillThere(id) {
  const it = item(id); if (!it) return;
  await change(it, { remind_next: L.nextReminder(it.remind_days, it.due), reminded_on: null }, L.logEntry('check', it.to_name));
  render(); toast(`Goed. Je krijgt weer een herinnering op ${L.fmtDay(item(id).remind_next)}.`);
}

/* ---------- meldingen (web push), per telefoon ---------- */
const VAPID = CFG.vapidPublicKey || '';
const PUSH_OK = typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!VAPID;
const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const TIMES = ['08:00', '09:00', '12:00', '17:00', '19:00', '20:00', '21:00'];
const pushState = () => storage.get(APP, 'push'); // { endpoint, team, time, saved }
const b64uToBuf = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
async function pushSave(sub, lend) {
  const j = sub.toJSON();
  // Alleen de sleutel lend: wat Egg-sellent op deze telefoon heeft ingesteld, blijft staan (trigger push_prefs_merge).
  await api('/rest/v1/push_subscriptions?on_conflict=endpoint', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: { endpoint: j.endpoint, team_id: FAMILY, p256dh: j.keys.p256dh, auth: j.keys.auth, prefs: { lend }, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Amsterdam', updated_at: new Date().toISOString() } });
  if (lend) storage.set(APP, 'push', { endpoint: j.endpoint, team: FAMILY, time: lend.time, saved: L.today() });
}
async function pushOn(time) {
  need();
  const perm = await Notification.requestPermission(); // direct in de tik: iOS vraagt alleen na een gebruikersactie
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Meldingen zijn geweigerd. Zet ze aan via Instellingen van de iPhone → Meldingen → Thuis.' : 'Geen toestemming gegeven.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBuf(VAPID) });
  await pushSave(sub, { time });
}
async function pushOff() {
  need();
  try {
    const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
    // Niet uitschrijven: Egg-sellent kan dezelfde meldingen op deze telefoon gebruiken. Alleen Uitlenen uit.
    if (sub) await pushSave(sub, null);
  } finally { storage.remove(APP, 'push'); }
}
// Eén keer per dag (of bij een ander gezin) de inschrijving opnieuw bewaren: staat hij er niet meer, bijv. omdat
// meldingen in Egg-sellent zijn uitgezet, dan komt hij zo terug.
async function pushRefresh() {
  const p = pushState();
  if (!p || !PUSH_OK || !feat('reminders') || Notification.permission !== 'granted' || !navigator.onLine) return;
  if (p.saved === L.today() && p.team === FAMILY) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBuf(VAPID) });
    await pushSave(sub, { time: p.time || '19:00' });
  } catch (e) { /* volgende keer opnieuw */ }
}

/* ---------- scherm ---------- */
const $ = s => document.querySelector(s);
const navBar = (left, title = '', right = '') => `<header class="nav" id="nav"><div class="nav-l">${left || ''}</div><div class="nav-t">${title}</div><div class="nav-r">${right}</div></header>`;
const hubLink = () => `<a class="nb back" href="../" aria-label="Naar alle apps">${ICON_BACK}<span>Apps</span></a>`;
const backTo = (v, txt) => `<button class="nb back" data-a="go" data-v="${v}">${ICON_BACK}<span>${txt}</span></button>`;
const lt = (t, sub) => `<div class="lt"><h1 tabindex="-1">${t}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
const sec = (head, body, foot) => `<section class="sec">${head ? `<h2 class="sec-h">${head}</h2>` : ''}${body}${foot ? `<p class="sec-f">${foot}</p>` : ''}</section>`;
const seg = (items, cur, a) => `<div class="segc" role="group">${items.map(([v, l]) => `<button data-a="${a}" data-v="${v}" aria-pressed="${cur === v}">${l}</button>`).join('')}</div>`;

let toastTimer = null, toastAction = null;
function toast(msg, kind, action) {
  const t = $('#toast'); if (!t) return;
  toastAction = action || null;
  t.innerHTML = `<div class="t ${kind || ''}" role="status">${esc(msg)}${action ? ` <button class="undo" data-a="toastact">${esc(action.label)}</button>` : ''}</div>`;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.innerHTML = ''; toastAction = null; }, action ? 6000 : 3200);
}
let busy = false;
async function run(el, fn) {
  if (busy) return; busy = true; if (el) el.disabled = true;
  try { await fn(); } catch (e) { toast(e.message || String(e), 'err'); }
  finally { busy = false; if (el && el.isConnected) el.disabled = false; }
}
function gate() {
  if (!CLOUD) return 'Uitlenen werkt alleen met een gezin online.';
  if (!me) return 'Uitlenen deel je met je gezin. <a href="../?login">Log in</a> om het te zien.';
  if (!FAMILY) return 'Uitlenen deel je met je gezin. <a href="../?view=family">Maak een gezin of sluit je aan</a>.';
  if (!canUse(APP)) return 'Uitlenen staat niet aan voor jou in dit gezin. Een beheerder kan de app aanzetten bij <b>Gezin → Apps</b> in het startscherm.';
  return '';
}

// Onderregel: wie, sinds wanneer, terugdatum, en wie van het gezin het regelt.
function itemSub(it) {
  const t = L.today(), parts = [esc(L.whoLine(it)), `sinds ${L.fmtDate(it.since, t)} (${L.duration(it.since, t)})`];
  if (it.due) parts.push(L.isLate(it, t) ? `<b class="late">terug sinds ${L.fmtDate(it.due, t)}</b>` : `terug op ${L.fmtDate(it.due, t)}`);
  if (many() && it.member_id && it.member_id !== me.userId) parts.push(esc(memberName(it.member_id)));
  return parts.join(' · ');
}
function itemCell(it, list) {
  const label = list === 'out' && L.kindOf(it) === 'through' ? `${it.what} terug bij jullie` : `${it.what} terug`;
  return `<div class="cell item"><button class="check" data-a="tick" data-id="${esc(it.id)}" data-l="${list}" role="checkbox" aria-checked="false" aria-label="${esc(label)}"></button>
    <button class="tx" data-a="item" data-id="${esc(it.id)}"><span class="tt">${esc(it.what)}</span><span class="st">${itemSub(it)}</span>${it.note ? `<span class="st note">${esc(it.note)}</span>` : ''}</button></div>`;
}
// "Even nagaan": herinnering aan de beurt. Ja = nog daar (volgende herinnering), Terug = afvinken.
function checkCell(it) {
  const k = L.kindOf(it), q = k === 'out' ? `Ligt ${it.what} nog bij ${it.to_name}?` : k === 'in' ? `Heb je ${it.what} van ${it.from_name} nog?` : `Ligt ${it.what} van ${it.from_name} nog bij ${it.to_name}?`;
  const who = many() && it.member_id && it.member_id !== me.userId ? ` · ${esc(memberName(it.member_id))}` : '';
  return `<div class="cell stack"><span class="tx"><span class="tt">${esc(q)}</span><span class="st">${L.duration(it.since)} ${L.isOut(it) ? 'weg' : 'bij jullie'}${who}</span></span>
    <div class="row"><button class="btn gray small-btn" data-a="still" data-id="${esc(it.id)}">${k === 'in' ? 'Ja, nog hier' : 'Ja, nog daar'}</button><button class="btn small-btn" data-a="tick" data-id="${esc(it.id)}" data-l="${L.isOut(it) ? 'out' : 'in'}">${k === 'in' ? 'Teruggegeven' : 'Terug'}</button></div></div>`;
}

function vList() {
  const t = L.today(), out = L.outList(data.items, t), inn = L.inList(data.items, t), ch = checks();
  let h = navBar(hubLink()) + '<main>' + lt('Uitlenen', esc(me.teamName));
  h += `<div class="adds"><button class="btn" data-a="new" data-v="out">＋ Uitgeleend</button><button class="btn gray" data-a="new" data-v="in">＋ Geleend</button></div>`;
  if (ch.length) h += sec('Even nagaan', `<div class="grp">${ch.map(checkCell).join('')}</div>`);
  if (!out.length && !inn.length) {
    h += `<div class="card"><h2>Niets uitgeleend of geleend</h2><p class="muted">Leen je iets uit, of leen je iets van iemand? Zet het erin met één van de knoppen hierboven. Is het terug, dan vink je het af.</p></div>`;
  } else {
    const list = ui.tab === 'in' ? inn : out;
    h += `<div style="margin-top:16px">${seg([['out', `Uitgeleend (${out.length})`], ['in', `Geleend (${inn.length})`]], ui.tab, 'tab')}</div>`;
    h += `<div class="grp" style="margin-top:12px">${list.map(it => itemCell(it, ui.tab === 'in' ? 'in' : 'out')).join('')
      || `<div class="cell"><span class="tx muted">${ui.tab === 'in' ? 'Jullie hebben niets geleend.' : 'Er is niets uitgeleend.'}</span></div>`}</div>`;
    h += `<p class="sec-f">${ui.tab === 'in' ? 'Teruggegeven? Tik op het rondje.' : 'Terug? Tik op het rondje.'} Het verdwijnt uit de lijst en blijft bewaard bij Historie.</p>`;
  }
  const hist = L.history(data.items).length;
  h += sec('', `<div class="grp"><button class="cell" data-a="go" data-v="history"><span class="tx"><span class="tt">Historie</span></span><span class="tr">${hist || ''}</span>${ICON_CHEV}</button>
    <button class="cell" data-a="go" data-v="settings"><span class="tx"><span class="tt">Instellingen</span></span>${ICON_CHEV}</button></div>`,
    offline ? 'Geen verbinding: je ziet wat het laatst is opgehaald.' : 'Van het hele gezin: iedereen met de app ziet dezelfde lijst.');
  return h + '</main>';
}

// Kort genoeg voor 320 px breed: werkwoorden in plaats van Uitgeleend / Geleend / Doorgeleend
const KINDS = () => [['out', 'Uitlenen'], ['in', 'Lenen'], ...(feat('onward') ? [['through', 'Doorlenen']] : [])];
const namesList = () => `<datalist id="names">${L.names(data.items).map(n => `<option value="${esc(n)}">`).join('')}</datalist>`;
const nameField = (id, label, value, ph) => `<label class="cell field"><span class="fl">${label}</span><input type="text" id="${id}" value="${esc(value)}" maxlength="60" list="names" placeholder="${ph}" autocomplete="off" autocapitalize="words"></label>`;
function vItem() {
  const d = ui.draft, it = d.id && item(d.id), t = L.today();
  const title = it ? esc(it.what) : d.kind === 'in' ? 'Geleend' : d.kind === 'through' ? 'Doorgeleend' : 'Uitgeleend';
  let h = navBar(`<button class="nb" data-a="cancel">Annuleer</button>`, '', it && it.returned_at ? '' : `<button class="nb" data-a="save" style="font-weight:600">Bewaar</button>`) + '<main>' + lt(title, it ? esc(L.whoLine(it)) : '');
  if (it && it.returned_at) return h + vReturned(it) + '</main>';
  h += seg(KINDS(), d.kind, 'kind');
  h += `<div class="grp" style="margin-top:12px"><label class="cell field"><span class="fl">Wat</span><input type="text" id="f-what" value="${esc(d.what)}" maxlength="80" placeholder="bijv. boormachine" autocomplete="off"></label>
    ${d.kind !== 'out' ? nameField('f-from', 'Van wie', d.from_name, 'naam') : ''}
    ${d.kind !== 'in' ? nameField('f-to', d.kind === 'through' ? 'Nu bij' : 'Aan wie', d.to_name, 'naam') : ''}
    <label class="cell field"><span class="fl">Sinds</span><input type="date" id="f-since" value="${esc(d.since)}" max="${t}"></label>
    <label class="cell field"><span class="fl">Terug op</span><input type="date" id="f-due" value="${esc(d.due || '')}" placeholder="niet afgesproken"></label>
    ${many() ? `<label class="cell field"><span class="fl">Wie van ons</span><select id="f-member">${data.members.map(m => `<option value="${esc(m.user_id)}" ${d.member_id === m.user_id ? 'selected' : ''}>${esc(m.user_id === me.userId ? `${m.name || 'Ik'} (jij)` : m.name || 'Gezinslid')}</option>`).join('')}</select></label>` : ''}
    ${feat('reminders') ? `<label class="cell field"><span class="fl">Herinnering</span><select id="f-remind"><option value="" ${d.remind_days ? '' : 'selected'}>Nooit</option>${L.RHYTHMS.map(([n, l]) => `<option value="${n}" ${d.remind_days === n ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
    <label class="cell field"><span class="fl">Notitie</span><input type="text" id="f-note" value="${esc(d.note)}" maxlength="300" placeholder="bijv. lader erbij"></label></div>`;
  h += namesList();
  h += `<p class="sec-f">${d.kind === 'through' ? 'Doorgeleend: je hebt het geleend en het ligt nu bij iemand anders. ' : ''}${feat('reminders') && d.remind_days ? `Met een herinnering vraagt de app ${L.rhythmLabel(d.remind_days).toLowerCase()} of het er nog is${many() ? ', aan wie het regelt' : ''}.` : ''}</p>`;
  if (it) {
    const k = L.kindOf(it), acts = [];
    if (k === 'out') acts.push(`<button class="cell tint" data-a="tick" data-id="${esc(it.id)}" data-l="out"><span class="tx"><span class="tt">Terug</span><span class="st">Weg uit de lijst, blijft in de historie</span></span></button>`);
    if (k === 'in') acts.push(`<button class="cell tint" data-a="tick" data-id="${esc(it.id)}" data-l="in"><span class="tx"><span class="tt">Teruggegeven aan ${esc(it.from_name)}</span><span class="st">Weg uit de lijst, blijft in de historie</span></span></button>`);
    if (k === 'in' && feat('onward')) acts.push(`<button class="cell tint" data-a="onward"><span class="tx"><span class="tt">Doorlenen aan iemand anders</span><span class="st">Het blijft van ${esc(it.from_name)}</span></span></button>`);
    if (k === 'through') acts.push(`<button class="cell tint" data-a="tick" data-id="${esc(it.id)}" data-l="out"><span class="tx"><span class="tt">Terug van ${esc(it.to_name)}</span><span class="st">Weer bij jullie, nog wel van ${esc(it.from_name)}</span></span></button>`,
      `<button class="cell tint" data-a="tick" data-id="${esc(it.id)}" data-l="in"><span class="tx"><span class="tt">Teruggegeven aan ${esc(it.from_name)}</span><span class="st">Weg uit de lijst, blijft in de historie</span></span></button>`);
    if (feat('reminders') && L.needsCheck(it)) acts.push(`<button class="cell" data-a="still" data-id="${esc(it.id)}"><span class="tx"><span class="tt">${k === 'in' ? 'Nog hier' : 'Nog daar'}</span><span class="st">Volgende herinnering: ${L.fmtDay(L.nextReminder(it.remind_days, it.due))}</span></span></button>`);
    h += sec('', `<div class="grp">${acts.join('')}</div>`, feat('reminders') && it.remind_days && it.remind_next && !L.needsCheck(it) ? `Volgende herinnering: ${L.fmtDay(it.remind_next)}.` : '');
    h += logSection(it);
    h += `<div style="margin-top:18px"><button class="btn danger" data-a="del">Verwijderen (per ongeluk ingevoerd)</button></div>`;
  }
  return h + '</main>';
}
function logSection(it) {
  const t = L.today(), rows = (it.log || []).slice().reverse().map(e => `<div class="cell"><span class="tx"><span class="tt">${esc(L.logText(e))}</span></span><span class="tr">${L.fmtDate(String(e.at).slice(0, 10), t)}</span></div>`);
  return rows.length ? sec('Verloop', `<div class="grp">${rows.join('')}</div>`) : '';
}
function vReturned(it) {
  const t = L.today(), back = String(it.returned_at).slice(0, 10);
  let h = `<div class="card"><p>Terug op <b>${L.fmtDate(back, t)}</b>, na ${L.duration(it.since, back)}${it.returned_by && many() ? ` · afgevinkt door ${esc(memberName(it.returned_by))}` : ''}.</p>${it.note ? `<p class="muted">${esc(it.note)}</p>` : ''}</div>`;
  h += logSection(it);
  h += sec('', `<div class="grp"><button class="cell tint" data-a="reopen"><span class="tx"><span class="tt">Toch nog niet terug</span><span class="st">Weer in de lijst</span></span></button></div>`);
  return h;
}
function readDraft() {
  const d = ui.draft, v = id => { const el = document.getElementById(id); return el ? el.value : undefined; };
  for (const [k, id] of [['what', 'f-what'], ['from_name', 'f-from'], ['to_name', 'f-to'], ['since', 'f-since'], ['due', 'f-due'], ['member_id', 'f-member'], ['note', 'f-note']]) { const x = v(id); if (x !== undefined) d[k] = x; }
  const r = v('f-remind'); if (r !== undefined) d.remind_days = r ? +r : null;
}

function vHistory() {
  const t = L.today(), q = ui.q.trim().toLowerCase();
  const all = L.history(data.items), list = all.filter(it => !q || [it.what, it.from_name, it.to_name, it.note].some(s => String(s || '').toLowerCase().includes(q)));
  let h = navBar(backTo('list', 'Uitlenen'), 'Historie') + '<main>' + lt('Historie', 'Wat terug is');
  if (all.length > 6) h += `<input type="search" class="search" id="h-q" value="${esc(ui.q)}" placeholder="Zoek op wat of naam" aria-label="Zoek in de historie">`;
  h += `<div class="grp" id="h-list">${histList(list, t)}</div>`;
  return h + '</main>';
}
const histList = (list, t) => list.map(it => { const back = String(it.returned_at).slice(0, 10); return `<button class="cell" data-a="item" data-id="${esc(it.id)}"><span class="tx"><span class="tt">${esc(it.what)}</span><span class="st">${esc(L.whoLine(it))} · ${L.fmtDate(it.since, t)} – ${L.fmtDate(back, t)} (${L.duration(it.since, back)})</span></span>${ICON_CHEV}</button>`; }).join('')
  || `<div class="cell"><span class="tx muted">${ui.q ? 'Niets gevonden.' : 'Nog niets terug. Wat je afvinkt, komt hier.'}</span></div>`;

function pushSection() {
  if (!feat('reminders')) return '';
  const head = 'Meldingen op deze telefoon';
  if (!PUSH_OK || (IS_IOS && !isStandalone())) return sec(head, `<div class="grp"><div class="cell"><span class="tx"><span class="tt">Meldingen</span><span class="st">${IS_IOS ? 'Werkt alleen vanuit de app op het beginscherm: Safari → Deel → Zet op beginscherm.' : 'Deze browser ondersteunt geen meldingen.'}</span></span></div></div>`,
    'Zonder meldingen zie je herinneringen bovenaan in de app, bij Even nagaan.');
  if (Notification.permission === 'denied') return sec(head, `<div class="grp"><div class="cell"><span class="tx"><span class="tt">Meldingen staan uit</span><span class="st">Zet ze aan via Instellingen van de iPhone → Meldingen → Thuis.</span></span></div></div>`);
  const p = pushState();
  if (!p || Notification.permission !== 'granted') return sec(head, `<div class="grp"><button class="cell tint" data-a="pushon"><span class="tx"><span class="tt">Zet meldingen aan</span><span class="st">Een seintje als je moet nagaan of iets er nog is</span></span></button></div>`,
    'De melding gaat naar wie het regelt (Wie van ons). Zonder meldingen zie je herinneringen bovenaan in de app.');
  return sec(head, `<div class="grp"><label class="cell field"><span class="fl">Tijdstip</span><select id="push-time">${TIMES.map(x => `<option ${x === p.time ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
    <button class="cell tint" data-a="pushtest"><span class="tx"><span class="tt">Stuur een testmelding</span></span></button>
    <button class="cell red" data-a="pushoff"><span class="tx"><span class="tt">Meldingen van Uitlenen uit</span></span></button></div>`,
    'Op de dag van een herinnering krijg je rond dit tijdstip één melding met alles wat je moet nagaan.');
}
function vSettings() {
  return navBar(backTo('list', 'Uitlenen'), 'Instellingen') + '<main>' + lt('Instellingen', 'Uitlenen') + pushSection() + SET.section(sec) + '</main>';
}

const VIEWS = { list: vList, item: vItem, history: vHistory, settings: vSettings };
function render() {
  const g = gate(), a = $('#app');
  if (ui.view === 'item' && ui.draft && ui.draft.kind === 'through' && !feat('onward') && !ui.draft.id) ui.draft.kind = 'out';
  a.innerHTML = g ? navBar(hubLink()) + '<main>' + lt('Uitlenen') + `<div class="card"><p>${g}</p></div></main>` : (VIEWS[ui.view] || vList)();
  onScroll();
}
function go(view, extra) { Object.assign(ui, { view }, extra || {}); render(); window.scrollTo(0, 0); }
function onScroll() { const n = document.getElementById('nav'); if (n) n.classList.toggle('scrolled', window.scrollY > 4); }
addEventListener('scroll', onScroll, { passive: true });

const blank = kind => ({ id: null, kind, what: '', from_name: '', to_name: '', since: L.today(), due: '', member_id: me.userId, remind_days: feat('reminders') ? L.DEFAULT_REMIND : null, note: '' });
const draftOf = it => ({ id: it.id, kind: L.kindOf(it), what: it.what, from_name: it.from_name, to_name: it.to_name, since: it.since, due: it.due || '', member_id: it.member_id || me.userId, remind_days: it.remind_days, note: it.note || '' });
function focusWhat() { const el = $('#f-what'); if (el && !el.value) el.focus(); }

async function save() {
  need();
  const d = ui.draft, it = d.id && item(d.id), t = L.today();
  const what = d.what.trim(), from = d.kind === 'out' ? '' : d.from_name.trim(), to = d.kind === 'in' ? '' : d.to_name.trim();
  if (!what) throw new Error('Wat heb je uitgeleend of geleend?');
  if (d.kind !== 'out' && !from) throw new Error('Van wie is het?');
  if (d.kind !== 'in' && !to) throw new Error(d.kind === 'through' ? 'Bij wie ligt het nu?' : 'Aan wie heb je het uitgeleend?');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.since || '') || d.since > t) throw new Error('Kies bij Sinds een datum, vandaag of eerder.');
  const due = /^\d{4}-\d{2}-\d{2}$/.test(d.due || '') ? d.due : null;
  if (due && due < d.since) throw new Error('Terug op kan niet vóór Sinds liggen.');
  const remind = feat('reminders') ? d.remind_days : (it ? it.remind_days : null);
  const body = { what, from_name: from, to_name: to, since: d.since, due, member_id: d.member_id || me.userId, remind_days: remind, note: d.note.trim() };
  if (!it || remind !== it.remind_days || due !== (it.due || null)) Object.assign(body, { remind_next: L.nextReminder(remind, due, t), reminded_on: null });
  if (!it) {
    const log = d.kind === 'out' ? [L.logEntry('out', to)] : d.kind === 'in' ? [L.logEntry('in', from)] : [L.logEntry('in', from), L.logEntry('on', to)];
    const [row] = await post({ ...body, team_id: FAMILY, log });
    upsertLocal(row);
    ui.tab = L.isOut(row) ? 'out' : 'in';
    go('list', { draft: null }); toast(`${row.what} staat erin.`);
    return;
  }
  // Wat er veranderd is aan wie het heeft, komt in het verloop.
  const log = [];
  if (to && to !== it.to_name) log.push(L.logEntry(from ? 'on' : 'out', to));
  if (!to && it.to_name && from) log.push(L.logEntry('home', it.to_name));
  if (from && from !== it.from_name) log.push(L.logEntry('in', from));
  const [row] = await patch(it.id, log.length ? { ...body, log: (it.log || []).concat(log) } : body);
  upsertLocal(row);
  go('list', { draft: null }); toast('Bewaard.');
}

document.addEventListener('input', ev => {
  if (ev.target.id === 'h-q') { ui.q = ev.target.value; const q = ui.q.trim().toLowerCase(); $('#h-list').innerHTML = histList(L.history(data.items).filter(it => !q || [it.what, it.from_name, it.to_name, it.note].some(s => String(s || '').toLowerCase().includes(q))), L.today()); }
});
document.addEventListener('change', ev => {
  if (ev.target.id === 'f-remind') { readDraft(); render(); }
  if (ev.target.id === 'push-time') run(null, async () => {
    need();
    const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
    if (!sub) { await pushOn(ev.target.value); } else await pushSave(sub, { time: ev.target.value });
    toast(`Meldingen rond ${ev.target.value}.`);
  });
});
document.addEventListener('submit', ev => ev.preventDefault());

document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-a]'); if (!el || el.disabled) return;
  const a = el.dataset.a, v = ui.view;
  if (v === 'item' && ui.draft) readDraft();
  switch (a) {
    case 'go': go(el.dataset.v, { draft: null, q: '' }); break;
    case 'feature': run(el, () => SET.setFeature(el.dataset.f, el.dataset.v)); break;
    case 'toastact': { const f = toastAction; $('#toast').innerHTML = ''; toastAction = null; if (f) run(null, f.fn); break; }
    case 'tab': ui.tab = el.dataset.v; render(); break;
    case 'new': go('item', { draft: blank(el.dataset.v) }); focusWhat(); break;
    case 'kind': ui.draft.kind = el.dataset.v; render(); break;
    case 'item': { const it = item(el.dataset.id); if (it) go('item', { draft: draftOf(it), back: v }); break; }
    case 'cancel': go(ui.back === 'history' && ui.draft && ui.draft.id && item(ui.draft.id) && item(ui.draft.id).returned_at ? 'history' : 'list', { draft: null, back: null }); break;
    case 'save': run(el, save); break;
    case 'tick': run(el, async () => { need(); await tick(el.dataset.id, el.dataset.l); if (ui.view === 'item') go('list', { draft: null }); }); break;
    case 'still': run(el, async () => { await stillThere(el.dataset.id); if (ui.view === 'item') go('list', { draft: null }); }); break;
    case 'onward': ui.draft.kind = 'through'; render(); { const i = $('#f-to'); if (i) i.focus(); } toast('Vul in bij wie het nu ligt en tik op Bewaar.'); break;
    case 'reopen': run(el, async () => {
      const it = item(ui.draft.id); if (!it) return;
      await change(it, { returned_at: null, remind_next: L.nextReminder(it.remind_days, it.due), reminded_on: null }, L.logEntry('reopen'));
      ui.tab = L.isOut(it) ? 'out' : 'in'; go('list', { draft: null }); toast(`${it.what} staat weer in de lijst.`);
    }); break;
    case 'del': if (confirm(`${ui.draft.what} verwijderen? Het komt ook niet in de historie.`)) run(el, async () => {
      const it = item(ui.draft.id); if (!it) return;
      await change(it, { deleted: true }); go('list', { draft: null }); toast('Verwijderd.');
    }); break;
    case 'pushon': run(el, async () => { await pushOn('19:00'); render(); toast('Meldingen staan aan, rond 19:00.'); }); break;
    case 'pushoff': run(el, async () => { await pushOff(); render(); toast('Meldingen van Uitlenen staan uit.'); }); break;
    case 'pushtest': run(el, async () => { need(); await api('/functions/v1/push', { method: 'POST', body: { mode: 'test', app: 'lending' } }); toast('Testmelding verstuurd.'); }); break;
  }
});

document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
addEventListener('online', () => load());

render();
load().then(() => pushRefresh());

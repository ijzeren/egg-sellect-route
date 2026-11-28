// Training — app met meerdere programma's (zie programs.js):
//   - Pilates 30: 30 lessen in vaste volgorde, ingepland op je vaste trainingsdagen (program.js)
//   - Bio-circuit: steeds hetzelfde circuit van 30 min op de toestellen, op je vaste dagen, met gewichten per toestel
//   - op een andere dag mag je altijd trainen: dat is een bonustraining
//   - trainingen per gezin: samen (meerdere deelnemers) of apart; Supabase-tabel training_tracks, lokaal eerst.
//     Niet iedereen hoeft mee te doen: wie een programma nooit opent, heeft er geen training in.
//   - gezondheid (v3.17): gewicht en stappen van de iPhone, alleen met toestemming; privé tenzij je deelt (health.js)
//   - functies aan/uit per gezin (shared/features.js): gezondheid, stem bij Pilates
import { storage, account, api, applyTheme, esc, registerSW, canUse, CFG } from '../shared/family.js';
import { appSettings } from '../shared/app-settings.js';
import * as H from './health.js';
import * as P from './program.js';
import { PROGRAMS, programById } from './programs.js';
import { E, WEEKS, DAYS, PHASES, planFor, lessonTitle } from './sports/pilates/index.js';
import * as BIO from './sports/biocircuit/index.js';
import * as SP from './sports/sport/index.js';
import { GUIDE } from './sports/pilates/guide.js';
import { FIG } from './sports/pilates/figures.js';
import { figureSVG, animateFigures } from './sports/pilates/rig.js';
import * as V from './voice.js';

applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
registerSW('../');

let PROGRAM = null, TOTAL = 0;
const isCircuit = () => PROGRAM && PROGRAM.kind === 'circuit';
const isSport = () => PROGRAM && PROGRAM.kind === 'sport';   // Sport (v3.28): padel, tennis, …; elke sport een eigen training
const sportNow = () => SP.sportOf(prog);
const progName = () => isSport() ? sportNow().n : PROGRAM.name;
// Waar opent een programma: sport altijd op het overzicht (vaste dagen zijn niet verplicht), anders eerst de dagen kiezen.
const homeOrDays = () => isSport() || P.hasSchedule(prog) ? 'home' : 'days';
// Programma's die dit gezin ziet (Sport kan uit bij Instellingen → Functies)
const shownPrograms = () => PROGRAMS.filter(pg => pg.kind !== 'sport' || feat('sports'));
const APP = 'training';
const fmt = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const blockName = w => WEEKS[w].t.split(' · ')[1];
const ICON_BACK = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
const ICON_CHEV = '<svg class="i chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';

/* ---------- trainingen per gezin ----------
   Een "training" (track) is één voortgang in een programma, met één of meer deelnemers uit het gezin:
   samen trainen = één training met meerdere deelnemers, apart = ieder een eigen training.
   Lokaal eerst (werkt offline), gesynchroniseerd met Supabase (tabel training_tracks, per gezin).
   Zonder login of gezin: één training op deze telefoon. */
const me = account();
const FAMILY = me && me.teamId ? me.teamId : null;
const SCOPE = FAMILY || 'local';
const TKEY = `${SCOPE}:tracks`, MKEY = `${SCOPE}:members`, PKEY = `${SCOPE}:program`;
const AKEY = pid => `${SCOPE}:active:${pid}`;
const nowIso = () => new Date().toISOString();
// Tijden van telefoon (…Z) en server (…+00:00, microseconden) vergelijkbaar maken.
const ms = s => s ? Date.parse(String(s).replace(/(\.\d{3})\d+/, '$1').replace(' ', 'T')) || 0 : 0;
const defaultId = (pid = PROGRAM.id) => me && FAMILY ? `${pid}:${me.userId}` : `${pid}:local`;
let tracks = storage.get(APP, TKEY, {}) || {};
let members = storage.get(APP, MKEY, []) || [];   // [{ user_id, name }]
const isEmpty = t => !t.data.log.length && !t.data.settings.days.length && !t.data.resetAt && !Object.keys(t.data.plans || {}).length && !t.data.settings.sport;
const newTrack = (id, participants, pid = PROGRAM.id) => ({ id, program: pid, name: '', participants, data: P.emptyProgress(), deleted: false, u: nowIso(), dirty: true });
for (const t of Object.values(tracks)) t.data = P.normalize(t.data);
const mine = (pid = PROGRAM.id) => Object.values(tracks).filter(t => t.program === pid && !t.deleted && (!FAMILY || t.participants.includes(me.userId)));

// Eerder zonder gezin getraind op deze telefoon: die voortgang gaat mee naar je eigen training in het gezin.
if (FAMILY) {
  for (const loc of Object.values(storage.get(APP, 'local:tracks', {}) || {})) {
    const pid = loc && loc.program, id = pid && defaultId(pid);
    if (!id || isEmpty({ data: P.normalize(loc.data) })) continue;
    if (!tracks[id]) tracks[id] = newTrack(id, [me.userId], pid);
    tracks[id].data = P.merge(tracks[id].data, loc.data); tracks[id].dirty = true;
  }
  storage.remove(APP, 'local:tracks');
}
let activeId = null, prog = null;
// Actieve training binnen het gekozen programma; zonder training (nog nooit geopend) een eigen, lege training.
function pickActive() {
  const list = mine();
  if (!list.length) { // nergens (meer) deelnemer: eigen training terugzetten
    const id = defaultId(), t = tracks[id] || newTrack(id, []);
    tracks[id] = Object.assign(t, { deleted: false, participants: FAMILY ? [...new Set([...t.participants, me.userId])] : [] });
  }
  if (!mine().some(t => t.id === activeId)) activeId = (mine().find(t => !isEmpty(t)) || mine()[0]).id;
}
function openProgram(pid) {
  PROGRAM = programById(pid); TOTAL = PROGRAM.total || 0;
  activeId = storage.get(APP, AKEY(pid));
  pickActive(); prog = tracks[activeId].data;
  storage.set(APP, PKEY, pid);
}
const track = () => tracks[activeId];
const persist = () => { if (!storage.set(APP, TKEY, tracks)) alert('Opslaan op deze telefoon is mislukt.'); if (PROGRAM) storage.set(APP, AKEY(PROGRAM.id), activeId); };
// Actieve training van de gebruiker in een programma, zonder iets aan te maken (voor het programma-overzicht).
const activeOf = pid => { const list = mine(pid); return list.find(t => t.id === storage.get(APP, AKEY(pid))) || list.find(t => !isEmpty(t)) || null; };
const statusOf = (pg, data) => pg.kind === 'circuit' ? P.circuitStatus(data) : pg.kind === 'sport' ? P.sportStatus(data) : P.status(data, pg.total);
let localVersion = 0;

function save() {
  localVersion++;
  track().data = prog; track().dirty = true;
  persist();
  scheduleSync(800);
}
function switchTrack(id) { activeId = id; prog = track().data; persist(); }

// Naam van een gezinslid; namen van alle deelnemers vormen de naam van een training.
const memberName = id => (id === (me && me.userId) ? me.memberName : (members.find(m => m.user_id === id) || {}).name) || 'Gezinslid';
const trackName = t => !FAMILY ? 'Ik' : t.participants.length ? t.participants.map(memberName).join(' & ') : (t.name || 'Training');

let sync = { state: FAMILY ? 'idle' : 'local' }, syncing = false, syncTimer = null;
function scheduleSync(ms) { clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, ms); }
async function syncNow() {
  if (!FAMILY || syncing) return;
  syncing = true;
  const v = localVersion;
  let changedHere = false;
  try {
    const [rows, mem] = await Promise.all([
      api(`/rest/v1/training_tracks?team_id=eq.${FAMILY}&select=id,program,name,participants,data,deleted,updated_at`),
      api(`/rest/v1/team_members?team_id=eq.${FAMILY}&select=user_id,name&order=joined_at`).catch(() => null),
    ]);
    if (mem) { members = mem; storage.set(APP, MKEY, members); }
    const remote = new Map((rows || []).map(r => [r.id, r]));
    for (const r of remote.values()) {
      const t = tracks[r.id];
      if (!t) { tracks[r.id] = { id: r.id, program: r.program, name: r.name, participants: r.participants || [], data: P.normalize(r.data), deleted: r.deleted, u: r.updated_at }; changedHere = true; continue; }
      const merged = P.merge(t.data, r.data);
      if (!P.same(merged, t.data)) { t.data = merged; changedHere = true; }
      if (ms(r.updated_at) > ms(t.u)) { Object.assign(t, { name: r.name, participants: r.participants || [], deleted: r.deleted, u: r.updated_at }); changedHere = true; }
    }
    // Wat hier nieuwer of anders is: terugschrijven. Een lege eigen training sturen we niet mee.
    const out = [];
    for (const t of Object.values(tracks)) {
      const r = remote.get(t.id);
      if (!r && isEmpty(t) && t.participants.length <= 1 && !t.deleted) continue;
      if (r && P.same(r.data, t.data) && ms(r.updated_at) >= ms(t.u)) { delete t.dirty; continue; }
      out.push({ team_id: FAMILY, id: t.id, program: t.program, name: trackName(t), participants: t.participants, data: t.data, deleted: !!t.deleted, updated_at: t.u });
    }
    if (out.length) await api('/rest/v1/training_tracks?on_conflict=team_id,id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: out });
    if (v === localVersion) for (const t of Object.values(tracks)) delete t.dirty; else scheduleSync(500);
    if (PROGRAM) { const before = activeId; pickActive(); if (before !== activeId) changedHere = true; prog = track().data; }
    persist();
    sync = { state: 'ok', at: new Date() };
  } catch (e) {
    sync = { state: e.auth ? 'auth' : (e instanceof TypeError || !navigator.onLine) ? 'offline' : 'error', msg: e.message };
  } finally { syncing = false; }
  if (changedHere && view !== 'session') render();
  else { const el = document.getElementById('syncline'); if (el) el.innerHTML = syncText(); }
}
function syncText() {
  if (!me) return 'Alleen op deze telefoon. <a href="../?login">Log in</a> om samen te trainen en je voortgang op al je telefoons te bewaren.';
  if (!FAMILY) return 'Alleen op deze telefoon. <a href="../?view=family">Sluit je aan bij een gezin</a> om samen te trainen.';
  const who = `Gezin ${esc(me.teamName)}`;
  if (sync.state === 'ok') return `${who} · bijgewerkt om ${sync.at.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}`;
  if (sync.state === 'offline') return `${who} · geen verbinding, wordt later bijgewerkt`;
  if (sync.state === 'auth') return 'Je bent uitgelogd. <a href="../?login">Log opnieuw in</a>; je voortgang blijft op deze telefoon bewaard.';
  if (sync.state === 'error') return `${who} · bijwerken mislukt: ${esc(sync.msg)}`;
  return `${who} · bijwerken…`;
}

/* ---------- gezondheid ----------
   Gewicht en stappen komen van de iPhone via een automatisering in Opdrachten (zie kennisbank 'gezondheid').
   Alleen met toestemming; standaard privé, delen met het gezin is een eigen keuze. Gegevens staan in Supabase
   (health_samples); de app leest ze alleen. Lezen mag offline uit de kopie op de telefoon. */
const HKEY = `${SCOPE}:health`, HLINK = `${SCOPE}:healthLink`;
let health = storage.get(APP, HKEY, null) || { mine: null, shared: [], samples: [], allowed: false, child: false, at: null };
let hPrev = 'programs', hBusy = false, hConsent = false;
async function loadHealth() {
  if (!FAMILY || !me || !feat('health')) return;
  try {
    const since = P.addDays(P.today(), -45);
    const [ints, samples, perms, role] = await Promise.all([
      api(`/rest/v1/integrations?team_id=eq.${FAMILY}&type=eq.apple_health&select=id,user_id,enabled,config,status,last_sync_at,last_error,last_count,secret_hint`),
      api(`/rest/v1/health_samples?team_id=eq.${FAMILY}&day=gte.${since}&select=user_id,kind,day,value&order=day`),
      api(`/rest/v1/health_permissions?team_id=eq.${FAMILY}&user_id=eq.${me.userId}&select=user_id`),
      api(`/rest/v1/team_members?team_id=eq.${FAMILY}&user_id=eq.${me.userId}&select=role`),
    ]);
    const mine = (ints || []).find(i => i.user_id === me.userId) || null;
    const child = !!(role && role[0] && role[0].role === 'child');
    health = { mine, shared: (ints || []).filter(i => i.user_id !== me.userId), samples: samples || [], allowed: !child || !!(perms && perms.length), child, at: new Date().toISOString() };
    if (!mine) storage.remove(APP, HLINK);
    storage.set(APP, HKEY, health);
    if (['programs', 'home', 'health'].includes(view)) render();
  } catch (e) { /* offline of geen toegang: de laatste kopie blijft staan */ }
}
const hLink = () => storage.get(APP, HLINK, null);
const ago = iso => { if (!iso) return ''; const d = new Date(iso), t = P.today(), day = P.ymd(d), hm = d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }); return day === t ? `vandaag ${hm}` : day === P.addDays(t, -1) ? `gisteren ${hm}` : `${P.fmtShort(day)} ${hm}`; };
function bars(week) {
  const max = Math.max(1, ...week.map(x => x.value || 0));
  return `<div class="hbars" aria-hidden="true">${week.map(x => `<span style="height:${x.value ? Math.max(6, Math.round(x.value / max * 100)) : 0}%" class="${x.day === P.today() ? 'now' : ''}${x.value ? '' : ' empty'}"></span>`).join('')}</div>`;
}
function healthLine(s) {
  return [s.weight ? `${H.fmtKg(s.weight.value)}${s.weight.delta ? ` (${s.weight.delta > 0 ? '+' : '−'}${String(Math.abs(s.weight.delta)).replace('.', ',')})` : ''}` : '', s.steps.today != null ? `${H.fmtSteps(s.steps.today)} stappen vandaag` : s.steps.avg != null ? `gem. ${H.fmtSteps(s.steps.avg)} stappen` : ''].filter(Boolean).join(' · ');
}
function healthSection() {
  if (!FAMILY || !me || !feat('health')) return '';
  const t = P.today(), m = health.mine;
  let body;
  if (!m) body = `<button class="cell" data-a="health"><span class="tx"><span class="tt">Gewicht en stappen bijhouden</span><span class="st">Van je iPhone, alleen met jouw toestemming</span></span>${ICON_CHEV}</button>`;
  else {
    const s = H.summary(health.samples, me.userId, t);
    body = `<button class="cell hcell" data-a="health"><span class="tx"><span class="tt">${s.empty ? 'Nog geen metingen' : esc(healthLine(s)) || 'Geen meting van vandaag'}</span><span class="st">${m.status === 'error' && m.last_error ? '⚠︎ ' + esc(m.last_error) : m.last_sync_at ? 'Laatste meting ' + ago(m.last_sync_at) : 'Zet de opdracht op je iPhone klaar'}${m.config && m.config.share ? ' · gedeeld met het gezin' : ''}</span></span>${s.empty ? '' : bars(s.steps.week)}${ICON_CHEV}</button>`;
  }
  for (const o of health.shared) {
    const s = H.summary(health.samples, o.user_id, t);
    if (s.empty) continue;
    body += `<div class="cell hcell"><span class="tx"><span class="tt">${esc(memberName(o.user_id))}</span><span class="st">${esc(healthLine(s))}</span></span>${bars(s.steps.week)}</div>`;
  }
  return `<section class="sec"><h2 class="sec-h">Gezondheid</h2><div class="grp">${body}</div></section>`;
}
function healthView() {
  const m = health.mine, link = hLink();
  let h = navBar(backTo('hback', 'Terug'), 'Gezondheid') + '<main>' + lt('Gezondheid', 'Gewicht en stappen van je iPhone');
  if (!FAMILY || !me) return h + `<div class="card"><p>Log in en sluit je aan bij een gezin om gezondheid bij te houden.</p></div></main>`;
  if (!m) {
    if (!health.allowed) return h + `<div class="card"><p>Voor kinderen geeft eerst een beheerder van het gezin toestemming. Vraag het je ouder: <b>Gezin → jouw naam → Gezondheid</b> in het startscherm.</p></div></main>`;
    h += `<div class="card"><h2>Wat gebeurt er?</h2><ul class="hlist"><li>Een automatisering op je iPhone (Opdrachten) stuurt één keer per dag je <b>gewicht</b> en <b>aantal stappen</b> naar Thuis.</li>
      <li>Alleen jij ziet ze, hier in Training. Met het gezin delen kan, als je dat zelf kiest.</li>
      <li>Je kunt altijd stoppen: dan wordt alles gewist.</li></ul>
      <label class="hconsent"><input type="checkbox" id="hconsent" ${hConsent ? 'checked' : ''}><span>Ik geef toestemming dat Thuis mijn gewicht en stappen per dag bewaart.</span></label>
      <button class="btn" data-a="hon" ${hBusy ? 'disabled' : ''}>Aanzetten</button></div>`;
    h += `<p class="sec-f">Gezondheidsgegevens zijn bijzondere persoonsgegevens. Thuis bewaart alleen het getal per dag, geen andere gegevens uit Gezondheid. <a href="../?article=gezondheid">Meer uitleg</a></p>`;
    return h + '</main>';
  }
  const s = H.summary(health.samples, me.userId, P.today());
  h += `<div class="grp"><div class="cell"><span class="tx"><span class="tt">${s.empty ? 'Nog geen metingen ontvangen' : esc(healthLine(s))}</span><span class="st">${m.status === 'error' && m.last_error ? '⚠︎ ' + esc(m.last_error) : m.last_sync_at ? 'Laatste meting ' + ago(m.last_sync_at) : 'Wacht op de eerste meting'}</span></span></div>
    ${s.steps.avg != null ? `<div class="cell stack"><span class="st">Stappen, afgelopen 7 dagen · gemiddeld ${H.fmtSteps(s.steps.avg)} per dag</span>${bars(s.steps.week)}</div>` : ''}</div>`;
  h += `<section class="sec"><h2 class="sec-h">Opdracht op je iPhone</h2><div class="grp">
    ${link ? `<div class="cell stack"><span class="st">Je persoonlijke link (geheim, alleen voor jouw opdracht)</span><code class="hlink">${esc(link)}</code></div>
    <button class="cell tint" data-a="hcopy"><span class="tx"><span class="tt">Kopieer link</span></span></button>`
      : `<div class="cell"><span class="tx"><span class="tt">Link ingesteld (${esc(m.secret_hint || '')})</span><span class="st">De link staat op de telefoon waarop je hem maakte. Nodig op deze telefoon? Maak een nieuwe; de oude werkt dan niet meer.</span></span></div>`}
    <a class="cell" href="../?article=gezondheid" style="text-decoration:none;color:inherit"><span class="tx"><span class="tt">Opdracht maken in Opdrachten</span><span class="st">Stap voor stap, 5 minuten</span></span>${ICON_CHEV}</a>
    <button class="cell" data-a="hnew"><span class="tx"><span class="tt">Nieuwe link maken</span></span></button></div></section>`;
  h += `<section class="sec"><div class="grp"><div class="cell"><span class="tx"><span class="tt">Delen met het gezin</span><span class="st">${m.config && m.config.share ? 'Gezinsleden die Training gebruiken, zien je gewicht en stappen' : 'Alleen jij ziet je gegevens'}</span></span><button class="toggle" role="switch" data-a="hshare" aria-checked="${!!(m.config && m.config.share)}" aria-label="Delen met het gezin"></button></div></div></section>`;
  h += `<div style="margin-top:18px"><button class="btn danger" data-a="hoff">Stoppen en alles wissen</button></div><p class="sec-f">Stoppen wist je toestemming, je link en alle metingen. Haal daarna ook de automatisering weg in Opdrachten.</p>`;
  return h + '</main>';
}
async function healthAct(a) {
  if (hBusy) return; hBusy = true;
  try {
    if (a === 'hon' || a === 'hnew') {
      if (a === 'hon' && !(document.getElementById('hconsent') || {}).checked) { alert('Vink eerst aan dat je toestemming geeft.'); return; }
      if (a === 'hnew' && !confirm('Een nieuwe link maken? De oude link werkt dan niet meer; pas hem aan in je opdracht.')) return;
      const tok = await api('/rest/v1/rpc/health_enable', { method: 'POST', body: { p_team: FAMILY, p_share: false } });
      storage.set(APP, HLINK, `${CFG.supabaseUrl.replace(/\/+$/, '')}/functions/v1/integrations?t=${tok}`);
    } else if (a === 'hshare') {
      await api('/rest/v1/rpc/health_set_share', { method: 'POST', body: { p_team: FAMILY, p_share: !(health.mine.config && health.mine.config.share) } });
    } else if (a === 'hoff') {
      if (!confirm('Stoppen en alles wissen? Je metingen worden verwijderd. Dit kan niet ongedaan worden.')) return;
      await api('/rest/v1/rpc/health_delete', { method: 'POST', body: { p_team: FAMILY } });
      storage.remove(APP, HLINK);
    } else if (a === 'hcopy') {
      await navigator.clipboard.writeText(hLink()); alert('Gekopieerd. Plak de link in de opdracht (Haal inhoud op van URL).'); return;
    }
    await loadHealth();
  } catch (e) { alert(e.message || String(e)); }
  finally { hBusy = false; render(); }
}

/* ---------- scherm ---------- */
const $ = s => document.querySelector(s);
let view = 'programs', checkDay = null, cur = 1, S = null, timer = null, AC = null, muted = false, confirmBox = '', pick = null, pickTimes = {}, lastDone = null;

const navBar = (left, title = '') => `<header class="nav" id="nav"><div class="nav-l">${left || ''}</div><div class="nav-t">${title}</div><div class="nav-r"></div></header>`;
const hubLink = () => `<a class="nb back" href="../" aria-label="Naar alle apps">${ICON_BACK}<span>Apps</span></a>`;
const backTo = (a, txt) => `<button class="nb back" data-a="${a}">${ICON_BACK}<span>${txt}</span></button>`;
const lt = (t, sub) => `<div class="lt"><h1 tabindex="-1">${t}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
const daysText = days => P.WEEK_ORDER.filter(d => days.includes(d)).map(d => P.DSH[d]).join(', ');

// Uitleg bij Pilates (v3.18): uitgebreid (stappen, figuurtje, tips) of beknopt. Per telefoon onthouden, standaard uitgebreid.
let guide = storage.get(APP, 'guide', 'full') === 'short' ? 'short' : 'full';
let voiceOn = storage.get(APP, 'voice', true) !== false;
// Functies aan/uit voor dit gezin (team_apps.settings.features). Test = alleen beheerders.
// Niet opnieuw tekenen tijdens een les: dan springt het scherm.
const SET = appSettings(APP, () => { if (feat('health') && !health.at) loadHealth(); if (['programs', 'home', 'settings'].includes(view)) render(); });
const feat = id => SET.feat(id);
let featErr = '';
// Stem: alleen als de functie aan staat én je hem zelf aan hebt
const voice = () => voiceOn && feat('voice');
const full = () => guide === 'full';
const fig = (id, extra = '') => FIG[id] ? figureSVG(FIG[id], { id }).replace('<svg class="fig"', `<svg class="fig${extra}"`) : '';
const videoUrl = id => { const en = GUIDE[id] && GUIDE[id].en; return en ? 'https://www.youtube.com/results?search_query=' + encodeURIComponent((/pilates/.test(en) ? en : 'pilates ' + en) + ' beginner') : ''; };
function guideHTML(id) {
  const e = E[id], g = GUIDE[id];
  if (!g) return `<p>${e.d}<br><i>${e.p} · ${e.r}</i></p>`;
  return `<div class="guide"><p class="gs"><b>Beginhouding</b>${g.start}</p>
  <ol class="steps">${g.steps.map(x => `<li>${x}</li>`).join('')}</ol>
  <p class="gr">${e.p} · ${e.r}${e.s && !/per kant/i.test(e.r) ? ' · per kant' : ''}</p>
  <div class="tips"><p><b>Voel je</b>${g.feel}</p><p><b>Let op</b>${g.avoid}</p><p><b>Makkelijker</b>${g.easier}</p></div></div>`;
}
const videoLink = id => videoUrl(id) ? `<a class="vid" href="${videoUrl(id)}" target="_blank" rel="noopener">Bekijk een video (YouTube)</a>` : '';
const guideSwitch = () => `<div class="segc gsw" role="group" aria-label="Uitleg"><button data-a="guide" data-v="full" aria-pressed="${full()}">Uitgebreid</button><button data-a="guide" data-v="short" aria-pressed="${!full()}">Beknopt</button></div>`;

function cues(e) {
  if (e.h || e.z) return `<div class="cues"><div class="cue h"><b>Hij</b>${e.h || 'Zoals hierboven.'}</div><div class="cue z"><b>Zij</b>${e.z || 'Zoals hierboven.'}</div></div>`;
  return `<div class="same">Hetzelfde voor jullie allebei.</div>`;
}

function render() {
  const a = $('#app');
  if (!canUse('training')) { a.innerHTML = navBar(hubLink()) + '<main>' + lt('Training', esc(me.teamName)) + '<div class="card"><p>Training staat niet aan voor jou in dit gezin. Een beheerder kan de app aanzetten bij <b>Gezin → Apps</b> in het startscherm.</p><a class="btn" href="../?view=family">Naar gezin</a></div></main>'; return; }
  const c = isCircuit();
  if (view === 'health' && !feat('health')) view = 'programs';
  if (view === 'check' && (!feat('checkin') || !checkDay)) view = PROGRAM ? 'home' : 'programs';
  if ((PROGRAM && isSport() && !feat('sports')) || (['addsport', 'editsport'].includes(view) && !feat('sports'))) view = 'programs';
  if (view === 'settings') a.innerHTML = settingsView();
  else if (view === 'health') a.innerHTML = healthView();
  else if (view === 'programs' || (!PROGRAM && view !== 'addsport')) a.innerHTML = programsView();
  else if (view === 'home') a.innerHTML = c ? circuitHome() : isSport() ? sportHome() : home();
  else if (view === 'days') a.innerHTML = daysView();
  else if (view === 'people') a.innerHTML = peopleView();
  else if (view === 'stations') a.innerHTML = stationsView();
  else if (view === 'day') a.innerHTML = c ? circuitDay() : dayView();
  else if (view === 'session') { a.innerHTML = c ? circuitSessionView() : sessionView(); updateSession(); }
  else if (view === 'done') a.innerHTML = c ? circuitDone() : doneView();
  else if (view === 'check') a.innerHTML = checkView();
  else if (view === 'addsport' || view === 'editsport') a.innerHTML = sportForm();
  window.scrollTo(0, 0);
  onScroll();
  animateFigures(id => FIG[id]);
}

function programsView() {
  let h = navBar(hubLink()) + '<main>' + lt('Training', FAMILY ? esc(me.teamName) : 'Kies een programma');
  h += '<div class="grp">' + shownPrograms().map(pg => {
    if (pg.kind === 'sport') return sportRows();
    const t = activeOf(pg.id), s = t ? statusOf(pg, t.data) : null;
    const line = s ? s.line : pg.tagline, sub = s ? [FAMILY ? trackName(t) : '', s.sub].filter(Boolean).join(' · ') : 'Nog niet begonnen';
    return `<button class="cell prog${s && s.today ? ' now' : ''}" data-a="program" data-id="${pg.id}"><span class="pic" aria-hidden="true">${pg.icon}</span><span class="tx"><span class="tt"><b>${esc(pg.name)}</b></span><span class="st">${esc(line)}</span>${sub ? `<span class="st">${esc(sub)}</span>` : ''}</span>${ICON_CHEV}</button>`;
  }).join('') + '</div>';
  h += `<p class="sec-f">Ieder kiest zelf aan welke programma's hij of zij meedoet. Samen trainen of apart regel je per programma bij "Wie doen er mee?".</p>`;
  h += healthSection();
  if (FAMILY) h += `<section class="sec"><div class="grp"><button class="cell" data-a="settings"><span class="tx"><span class="tt">Instellingen</span><span class="st">Functies aan of uit voor het gezin</span></span>${ICON_CHEV}</button></div></section>`;
  h += `<p class="sec-f" id="syncline">${syncText()}</p>`;
  return h + '</main>';
}

// Instellingen van Training voor het hele gezin: functies aan/uit
function settingsView() {
  const sec = (head, body, foot) => `<section class="sec">${head ? `<h2 class="sec-h">${head}</h2>` : ''}${body}${foot ? `<p class="sec-f">${foot}</p>` : ''}</section>`;
  return navBar(backTo('programs', 'Training'), 'Instellingen') + '<main>' + lt('Instellingen', 'Training')
    + (featErr ? `<div class="card"><p>${esc(featErr)}</p></div>` : '') + SET.section(sec) + '</main>';
}

function stats() {
  return `<div class="stats"><div class="stat"><b>${P.doneCount(prog, TOTAL)}/${TOTAL}</b><span>lessen klaar</span></div>
  <div class="stat"><b>${P.streak(prog)}</b><span>op rij</span></div>
  <div class="stat"><b>${P.bonusCount(prog)}</b><span>bonus</span></div>
  <div class="stat"><b>${prog.log.length * PROGRAM.minutes}</b><span>minuten</span></div></div>`;
}

// Met Afvinken (functie checkin) is elke dag een knop: tik om af te vinken, over te slaan of af te melden.
const STATE_TXT = { done: 'gedaan', bonus: 'bonustraining', skip: 'overgeslagen', off: 'afgemeld', missed: 'nog afvinken', today: 'vandaag', planned: 'gepland' };
function weekStrip() {
  const t = P.today(), ws = P.weekStart(t), ck = feat('checkin');
  let h = '<div class="week" aria-label="Deze week">';
  for (let i = 0; i < 7; i++) {
    const d = P.addDays(ws, i), s = P.sessionsOn(prog, d), train = P.isTrainingDay(prog, d), st = ck ? P.dayState(prog, d, t) : '';
    const cls = [train ? 'train' : '', s.length ? (s.some(x => !x.bonus) ? 'done' : 'bonus') : '', ck && ['skip', 'off', 'missed'].includes(st) ? st : '', d === t ? 'today' : ''].join(' ');
    const lbl = `${P.DAYNAMES[P.dow(d)]}${train ? ', trainingsdag' : ''}${s.length ? ', getraind' : st && STATE_TXT[st] ? ', ' + STATE_TXT[st] : ''}`;
    const inner = `${P.DSH[P.dow(d)]}<b>${P.pd(d).getDate()}</b><span class="dot"></span>`;
    h += ck ? `<button class="wd ${cls}" data-a="check" data-d="${d}" aria-label="${lbl}">${inner}</button>` : `<div class="wd ${cls}" aria-label="${lbl}">${inner}</div>`;
  }
  return h + '</div>';
}

// Inzet: deze maand, de laatste 8 weken en wat nog afgevinkt moet worden.
function effortSection() {
  if (!feat('checkin') || (!P.hasSchedule(prog) && !(isSport() && Object.keys(prog.plans || {}).length))) return '';
  const t = P.today(), m = P.effort(prog, P.monthStart(t), t, t), weeks = P.effortWeeks(prog, 8, t), open = P.toCheck(prog, 14, t);
  const max = Math.max(1, ...weeks.map(w => w.planned + w.bonus));
  const MONTHS = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  let h = `<section class="sec"><h2 class="sec-h">Inzet</h2>`;
  if (open.length) h += `<div class="grp">${open.slice(0, 5).map(d => `<button class="cell" data-a="check" data-d="${d}"><span class="tx"><span class="tt">${P.fmtShort(d)}</span><span class="st">Nog afvinken: gedaan, overgeslagen of afgemeld?</span></span>${ICON_CHEV}</button>`).join('')}</div><div style="height:10px"></div>`;
  h += `<div class="card effort"><div class="eh"><b>${m.pct == null ? '–' : m.pct + '%'}</b><span>${MONTHS[+t.slice(5, 7) - 1]}: ${m.done} van ${m.planned - m.off} gedaan${m.bonus ? ` · ${m.bonus} bonus` : ''}</span></div>`;
  h += `<div class="ebars" aria-label="Gedaan per week, laatste 8 weken">${weeks.map(w => `<div class="eb" title="week van ${P.fmtShort(w.ws)}: ${w.done} van ${w.planned - w.off}"><i class="ok" style="height:${Math.round(w.done / max * 100)}%"></i><i class="bo" style="height:${Math.round(w.bonus / max * 100)}%"></i><i class="no" style="height:${Math.round((w.skip + w.missed) / max * 100)}%"></i></div>`).join('')}</div>`;
  h += `<div class="elg"><span><i class="ok"></i>gedaan</span><span><i class="bo"></i>bonus</span><span><i class="no"></i>overgeslagen of gemist</span></div>`;
  const parts = [m.skip && `${m.skip} overgeslagen`, m.missed && `${m.missed} niet afgevinkt`, m.off && `${m.off} afgemeld`].filter(Boolean);
  if (parts.length) h += `<p class="muted small" style="margin-top:8px">Deze maand: ${parts.join(' · ')}.</p>`;
  return h + `</div><p class="sec-f">Afgemeld (ziek, vakantie) telt niet mee. Tik op een dag in de week om af te vinken.</p></section>`;
}

// Afvinken voor één dag
function checkView() {
  const d = checkDay, t = P.today(), st = P.dayState(prog, d, t), time = P.timeOnDate(prog, d), past = d <= t;
  const title = `${P.DAYNAMES[P.dow(d)]} ${P.fmtShort(d).split(' ').slice(1).join(' ')}`;
  let h = navBar(backTo('home', 'Overzicht')) + '<main>' + lt(title.charAt(0).toUpperCase() + title.slice(1), `${esc(progName())}${time && P.plannedOn(prog, d) ? ' · ' + time : ''}${FAMILY ? ' · ' + esc(trackName(track())) : ''}`);
  const badge = { done: '✓ Gedaan', bonus: '⭐ Bonustraining', skip: 'Overgeslagen', off: 'Afgemeld', missed: 'Nog niet afgevinkt', today: 'Vandaag', planned: 'Gepland' }[st] || 'Geen trainingsdag';
  h += `<div class="card"><span class="badge${st === 'skip' || st === 'missed' ? ' bonus' : st === 'off' ? ' rest' : ''}">${badge}</span>`;
  if (st === 'done' || st === 'bonus') {
    const s = P.sessionsOn(prog, d);
    h += `<p class="muted small" style="margin-top:8px">${s.length === 1 ? 'Eén training' : s.length + ' trainingen'} op deze dag${s.some(x => x.manual) ? ', afgevinkt zonder de app' : ''}. Een training die is afgevinkt kun je niet terugdraaien.</p></div>`;
    return h + '</main>';
  }
  h += `<div class="ckbtns">`;
  if (past) h += `<button class="btn" data-a="ckdone">Gedaan</button>`;
  if (past && st !== 'skip') h += `<button class="btn sec" data-a="ckmark" data-s="skip">Overgeslagen</button>`;
  if (st !== 'off') h += `<button class="btn sec" data-a="ckmark" data-s="off">Afgemeld <span class="muted small">(ziek, vakantie)</span></button>`;
  if (st === 'skip' || st === 'off') h += `<button class="btn plain" data-a="ckmark" data-s="">Wissen</button>`;
  h += `</div>`;
  if (d === t && P.plannedOn(prog, d) && !isSport()) h += `<p class="muted small" style="margin-top:10px">Nog trainen? <button class="lnk" data-a="open" data-n="${isCircuit() ? 0 : P.nextLesson(prog, TOTAL) || 1}">Bekijk &amp; start</button></p>`;
  h += `</div><p class="sec-f">${past ? 'Gedaan zonder de app telt gewoon mee.' : 'Vooruit kun je alleen afmelden, bijvoorbeeld voor een vakantie.'} Afgemeld telt niet mee voor je inzet en breekt je reeks niet; overgeslagen wel.</p>`;
  return h + '</main>';
}
function recordOn(d) {
  lastDone = P.record(prog, PROGRAM.kind === 'lessons' ? (P.nextLesson(prog, TOTAL) || TOTAL) : P.nextSessionNo(prog), d, true);
  if (P.markOn(prog, d)) P.setMark(prog, d, '');
  save();
}

function nextCard() {
  const t = P.today(), nl = P.nextLesson(prog, TOTAL);
  if (!nl) return `<div class="card"><h2>Programma voltooid 🎉</h2><p class="muted">Alle ${TOTAL} lessen gedaan. Je kunt elke les opnieuw doen.</p></div>`;
  const d = DAYS[nl - 1], plan = P.schedule(prog, TOTAL, t)[0], trainedToday = P.sessionsOn(prog, t).length > 0;
  const meta = `<p class="muted small">${blockName(d.w)} · ${PROGRAM.minutes} min${d.rest ? ' · rustig' : ''}</p>`;
  if (P.isTrainingDay(prog, t) && !trainedToday) {
    return `<div class="card"><span class="badge">${P.doneCount(prog, TOTAL) ? 'Vandaag' : 'Begin hier'}</span><h2>Les ${nl}: ${esc(lessonTitle(nl))}</h2>${meta}
    <button class="btn" data-a="open" data-n="${nl}">Bekijk &amp; start</button></div>`;
  }
  if (trainedToday) {
    return `<div class="card"><span class="badge">Vandaag gedaan ✓</span><h2>Volgende: les ${nl} op ${P.fmtShort(plan.d)}</h2><p class="muted small">${esc(lessonTitle(nl))}</p>
    <button class="btn sec" data-a="open" data-n="${nl}">Bekijk les ${nl}</button></div>`;
  }
  return `<div class="card"><span class="badge bonus">Vrije dag</span><h2>Volgende: les ${nl} op ${P.fmtShort(plan.d)}</h2>
  <p class="muted small">Komt het vandaag beter uit? Doe les ${nl} nu als bonustraining. Je loopt dan voor op je schema.</p>
  <button class="btn sec" data-a="open" data-n="${nl}">Bonustraining: les ${nl}</button></div>`;
}

function home() {
  const nl = P.nextLesson(prog, TOTAL), done = P.doneMap(prog);
  const planned = Object.fromEntries(P.schedule(prog, TOTAL).map(x => [x.les, x.d]));
  let h = navBar(backTo('programs', 'Training')) + '<main>' + lt(PROGRAM.name, `Training · ${PROGRAM.sport}${FAMILY ? ' · ' + esc(trackName(track())) : ''}`);
  h += nextCard() + weekStrip() + stats() + effortSection();
  WEEKS.forEach((w, wi) => {
    const ls = DAYS.map((d, i) => [d, i + 1]).filter(x => x[0].w === wi);
    h += `<div class="blk"><b>Blok ${wi + 1} · ${blockName(wi)}</b><span>${ls.filter(x => done[x[1]]).length}/${ls.length}</span></div><div class="blk-i">${w.i}</div><div class="grid">`;
    ls.forEach(([d, i]) => {
      const lbl = `Les ${i}${done[i] ? ', gedaan' : planned[i] ? ', gepland op ' + P.fmtShort(planned[i]) : ''}`;
      h += `<button class="tile${d.rest ? ' rest' : ''}${done[i] ? ' done' : ''}${i === nl ? ' cur' : ''}" data-a="open" data-n="${i}" aria-label="${lbl}">${done[i] ? '✓' : i}</button>`;
    });
    h += '</div>';
  });
  h += healthSection();
  h += `<section class="sec"><h2 class="sec-h">Instellingen</h2><div class="grp">
    <button class="cell" data-a="days"><span class="tx"><span class="tt">Trainingsdagen</span></span><span class="tr">${daysText(prog.settings.days)}</span>${ICON_CHEV}</button>
    <button class="cell" data-a="people"><span class="tx"><span class="tt">Wie doen er mee?</span></span><span class="tr">${esc(trackName(track()))}</span>${ICON_CHEV}</button>
  </div><p class="sec-f" id="syncline">${syncText()}</p></section>`;
  h += `<section class="sec info"><h2 class="sec-h">Goed om te weten</h2>
  <details><summary><span>Man &amp; vrouw</span><span>+</span></summary><p>Pilates is in de basis voor iedereen hetzelfde. Waar het verschil maakt, zie je bij de oefening aparte tips voor <b style="color:var(--him)">hem</b> en <b style="color:var(--her)">haar</b>. Dat zijn algemene tendensen (bijvoorbeeld strakkere hamstrings en heupen, of accent op billen en bekkenbodem). Jullie eigen lichaam telt zwaarder dan de tendens.</p></details>
  <details><summary><span>Hoe is een les opgebouwd?</span><span>+</span></summary><p>5 min warming-up, 20 min hoofdtraining, 5 min cooldown. Elk blok wordt het zwaarder, en elke 7e les is een rustige mobiliteitsles. Bij oefeningen op één kant wisselt de app halverwege met een geluid.</p></details>
  <details><summary><span>Trainingsdagen en bonus</span><span>+</span></summary><p>De lessen worden ingepland op jouw vaste trainingsdagen. Mis je een dag, dan schuift de rest gewoon op. Op een andere dag kun je altijd een les doen: dat is een bonustraining en je loopt dan voor op schema.</p></details>
  <details><summary><span>Veiligheid</span><span>+</span></summary><p>Stop bij pijn (spierbrand mag) en kies de makkelijkere variant. Bij blessures, rugklachten, zwangerschap of twijfel: overleg eerst met je huisarts of fysiotherapeut.</p></details>
  <details><summary><span>Wat heb je nodig?</span><span>+</span></summary><p>Een mat of zacht tapijt, een handdoek, water en ruimte om naast elkaar te liggen. Zet geluid aan voor de pieptonen.</p></details>
  </section>`;
  h += confirmBox === 'reset'
    ? `<div class="card"><p>Alle voortgang van ${PROGRAM.name} wissen${me ? ', ook op je andere telefoons' : ''}? De trainingsdagen blijven staan.</p><div class="row"><button class="btn sec" data-a="noreset">Annuleren</button><button class="btn" style="background:var(--red);color:#fff" data-a="yesreset">Wissen</button></div></div>`
    : `<div style="margin-top:18px"><button class="btn danger" data-a="reset">Voortgang resetten</button></div>`;
  return h + '</main>';
}

function daysView() {
  if (!pick) { pick = prog.settings.days.slice(); pickTimes = { ...(prog.settings.times || {}) }; }
  const first = !P.hasSchedule(prog) && !isSport(), label = isSport() ? 'Vaste dagen' : 'Trainingsdagen', ask = isSport() ? 'Op welke dagen speel je vast?' : 'Op welke dagen train je meestal?';
  let h = navBar(first && mine().length <= 1 ? backTo('programs', 'Training') : backTo('home', 'Overzicht'), first ? '' : label) + '<main>';
  h += lt(first ? PROGRAM.name : label, ask);
  h += `<div class="card"><div class="daypick">${P.WEEK_ORDER.map(d => `<button data-a="pick" data-d="${d}" aria-pressed="${pick.includes(d)}" aria-label="${P.DAYNAMES[d]}">${P.DSH[d]}</button>`).join('')}</div>`;
  if (pick.length && (isCircuit() || isSport())) {
    const tmp = P.normalize(prog); tmp.settings.days = pick.slice();
    h += `<p class="muted small" style="margin-top:12px">${pick.length} keer per week · eerste ${isSport() ? 'keer' : 'training'} ${P.fmtShort(P.nextCircuitDay(tmp))}.</p>`;
  } else if (pick.length) {
    const tmp = P.normalize(prog); tmp.settings.days = pick.slice();
    const s = P.schedule(tmp, TOTAL), end = s.length ? s[s.length - 1].d : null;
    h += `<p class="muted small" style="margin-top:12px">${pick.length} ${pick.length === 1 ? 'dag' : 'dagen'} per week${end ? ` · klaar rond ${P.fmtShort(end)}` : ''}${s.length ? ` · eerste les ${P.fmtShort(s[0].d)}` : ''}.</p>`;
  } else h += `<p class="muted small" style="margin-top:12px">${isSport() ? 'Geen vaste dag? Laat alles uit en plan losse keren op het overzicht.' : 'Kies minstens één dag.'}</p>`;
  if (pick.length) h += `<div class="dtimes"><div class="muted small">Starttijd <span>(optioneel, per dag)</span></div>${P.WEEK_ORDER.filter(d => pick.includes(d)).map(d =>
    `<label class="dtime"><span>${P.DAYNAMES[d]}</span><input type="time" id="dt-${d}" data-day="${d}" value="${pickTimes[d] || ''}"></label>`).join('')}</div>`;
  h += `<button class="btn" data-a="savedays" ${pick.length || isSport() ? '' : 'disabled'} style="margin-top:14px">${first && !isSport() ? 'Begin' : 'Bewaren'}</button></div>`;
  h += `<p class="sec-f">Met een starttijd staat ${isSport() ? esc(PROGRAM.name) : 'de training'} in de agenda van wie meedoet; elke dag kan een andere tijd hebben. De eerste tijd die je invult, komt ook bij de dagen die nog leeg zijn. Dit stel je één keer in en pas je alleen aan als je week verandert. Op andere dagen kun je altijd ${isCircuit() ? 'trainen' : 'een les doen'} als bonustraining.</p>`;
  return h + '</main>';
}

// Starttijden uit het scherm Trainingsdagen lezen (vóór elke render, zodat getypte tijden blijven staan).
function readDayTimes() { document.querySelectorAll('.dtime input').forEach(el => { pickTimes[el.dataset.day] = el.value; }); }
// Eerste tijd invullen → ook bij de gekozen dagen die nog leeg zijn.
document.addEventListener('change', ev => {
  const el = ev.target; if (!el.matches || !el.matches('.dtime input') || !el.value) return;
  readDayTimes();
  document.querySelectorAll('.dtime input').forEach(x => { if (!x.value) { x.value = el.value; pickTimes[x.dataset.day] = el.value; } });
});

function peopleView() {
  let h = navBar(backTo('home', 'Overzicht'), 'Wie doen er mee?') + '<main>' + lt('Wie doen er mee?', 'Samen trainen of ieder apart');
  if (!FAMILY) return h + `<div class="card"><p>${me ? '<a href="../?view=family">Sluit je aan bij een gezin</a>' : '<a href="../?login">Log in</a> en sluit je aan bij een gezin'} om samen te trainen. Iedereen die meedoet aan een training heeft dan dezelfde voortgang, op elke telefoon.</p></div></main>`;
  const list = isSport() ? [] : mine();
  if (list.length) h += `<section class="sec"><h2 class="sec-h">Jouw trainingen</h2><div class="grp">${list.map(t => `<button class="cell" data-a="track" data-id="${esc(t.id)}"><span class="tx"><span class="tt">${esc(trackName(t))}</span><span class="st">${esc(P.status(t.data, TOTAL).line)}</span></span>${t.id === activeId ? '<span class="tr" aria-label="actief">✓</span>' : ''}</button>`).join('')}</div>
  <p class="sec-f">Tik om te wisselen. Samen en apart kan naast elkaar: bijvoorbeeld samen met je partner én een eigen training.</p></section>`;
  const parts = track().participants;
  h += `<section class="sec"><h2 class="sec-h">Doen mee aan ${esc(trackName(track()))}</h2><div class="grp">`;
  h += members.length ? members.map(m => {
    const self = m.user_id === me.userId, on = parts.includes(m.user_id);
    return `<button class="cell" data-a="member" data-id="${esc(m.user_id)}" ${self ? 'disabled' : ''} aria-pressed="${on}"><span class="tx"><span class="tt">${esc(memberName(m.user_id))}${self ? ' (jij)' : ''}</span></span><span class="tr">${on ? '✓' : ''}</span></button>`;
  }).join('') : '<div class="cell"><span class="tx muted">Gezinsleden laden…</span></div>';
  h += `</div><p class="sec-f">Wie meedoet, ziet deze training en de voortgang op de eigen telefoon. Jij blijft altijd deelnemer.</p></section>`;
  if (!isSport()) h += `<div style="margin-top:18px"><button class="btn sec" data-a="newtrack">Nieuwe training, alleen ik</button></div>`;
  return h + '</main>';
}

function dayView() {
  const d = DAYS[cur - 1], items = planFor(cur), t = P.today(), done = P.doneMap(prog)[cur];
  const plan = P.schedule(prog, TOTAL).find(x => x.les === cur), bonus = P.isBonusDay(prog, t);
  let h = navBar(backTo('home', 'Overzicht')) + '<main>' + lt(`Les ${cur}`, esc(lessonTitle(cur)));
  h += `<div style="padding:0 4px"><span class="badge">${blockName(d.w)}</span><span class="badge">${PROGRAM.minutes} min</span>${d.rest ? '<span class="badge rest">Rustig</span>' : ''}${done ? `<span class="badge">✓ gedaan ${P.fmtShort(done)}</span>` : plan ? `<span class="badge rest">Gepland ${P.fmtShort(plan.d)}</span>` : ''}${bonus ? '<span class="badge bonus">Vandaag = bonus</span>' : ''}</div>`;
  h += `<button class="btn" style="margin:10px 0" data-a="start">${done ? 'Opnieuw doen' : bonus ? 'Start als bonustraining' : 'Start les'}</button>`;
  h += `<div class="gbar"><span class="muted small">Uitleg</span>${guideSwitch()}</div>`;
  if (full()) h += `<p class="sec-f">Tik op een oefening voor een bewegend voorbeeld en uitleg stap voor stap. Nieuw met Pilates? <a href="../?article=pilates-beginnen">Lees eerst de basis</a>.</p>`;
  [0, 1, 2].forEach(p => {
    const it = items.filter(x => x.ph === p);
    h += `<div class="ph"><span>${PHASES[p]}</span><span>${fmt(it.reduce((a, x) => a + x.s, 0))}</span></div>`;
    it.forEach(x => {
      const e = E[x.id];
      h += `<details><summary><span>${e.n}${x.side ? ' ⇄' : ''}</span><span>${fmt(x.s)}</span></summary>`
        + (full() ? `${fig(x.id)}${guideHTML(x.id)}${cues(e)}${videoLink(x.id)}` : `<p>${e.d}<br><i>${e.p} · ${e.r}</i></p>${cues(e)}`) + '</details>';
    });
  });
  h += `<p class="sec-f">⇄ = oefening per kant; de app geeft halverwege een signaal.</p>`;
  if (!done) h += `<button class="btn plain" style="margin-top:14px" data-a="mark">Markeer als gedaan zonder de app</button>`;
  return h + '</main>';
}

const soundButtons = () => `<span class="snd"><button class="nb" data-a="mute" aria-pressed="${!muted}">${muted ? '🔇' : '🔊'} Piep</button>${V.available() && feat('voice') ? `<button class="nb" data-a="voice" aria-pressed="${voiceOn}">${voiceOn ? '🗣️' : '🤐'} Stem</button>` : ''}</span>`;
function sessionView() {
  const it = S.items[S.i], e = E[it.id], nx = S.items[S.i + 1], big = full();
  const ring = `<div class="ring${big ? ' sm' : ''}"><svg width="200" height="200" viewBox="0 0 120 120"><circle cx="60" cy="60" r="54" fill="none" stroke="var(--fill)" stroke-width="8"/><circle id="rg" cx="60" cy="60" r="54" fill="none" stroke="var(--green)" stroke-width="8" stroke-linecap="round" stroke-dasharray="339.29" stroke-dashoffset="0"/></svg><div class="t" id="tm">0:00</div></div>`;
  const sides = it.side ? `<div class="side" id="sd"></div><div class="flip" id="fl" style="display:none">Wissel van kant ⇄</div>` : '';
  const ctl = `<div class="ctl"><button class="btn sec" data-a="prev" aria-label="Vorige">◀◀</button><button class="btn" id="pp" data-a="pause">${S.run ? 'Pauze' : 'Verder'}</button><button class="btn sec" data-a="skip" aria-label="Volgende">▶▶</button></div>
  <div class="next">${nx ? 'Straks: ' + E[nx.id].n : 'Laatste oefening'}</div>`;
  const stop = confirmBox === 'stop' ? `<div class="card"><p>Les stoppen? Deze les telt dan niet mee.</p><div class="row"><button class="btn sec" data-a="nostop">Doorgaan</button><button class="btn" data-a="yesstop">Stoppen</button></div></div>` : `<button class="btn plain" style="margin-top:16px" data-a="stop">Stoppen</button>`;
  const head = `<div class="phead"><span class="muted small">Les ${cur} · ${PHASES[it.ph]}</span>${soundButtons()}</div>
  <div class="bar"><i id="tb"></i></div><div class="tot"><span id="te">0:00</span><span id="tr">30:00</span></div>`;
  if (!big) return `<main class="player">${head}
  <div class="ex"><span class="badge">${e.p}</span><h1>${e.n}</h1>${ring}${sides}
  <p>${e.d}</p><p class="muted"><i>${e.r}</i></p></div>
  ${cues(e)}${ctl}${stop}<button class="btn plain" data-a="guide" data-v="full">Uitgebreide uitleg</button></main>`;
  // Uitgebreid: figuurtje naast een kleinere klok, bediening bovenaan, uitleg eronder.
  return `<main class="player">${head}
  <div class="ex"><span class="badge">${e.p}</span><h1>${e.n}</h1>
  <div class="duo">${fig(it.id, S.flip ? ' mirror' : '').replace('<svg class="fig', '<svg id="fg" class="fig')}${ring}</div>${sides}</div>
  ${ctl}
  <div class="card gcard">${guideHTML(it.id)}${cues(e)}${videoLink(it.id)}</div>
  ${stop}<button class="btn plain" data-a="guide" data-v="short">Beknopte weergave</button></main>`;
}

function updateSession() {
  if (!S) return; const it = S.items[S.i];
  const done = S.items.slice(0, S.i).reduce((a, x) => a + x.s, 0) + (it.s - S.left);
  const q = (i, f) => { const x = $(i); if (x) f(x); };
  q('#tm', x => x.textContent = fmt(Math.ceil(S.left)));
  q('#rg', x => x.setAttribute('stroke-dashoffset', (339.29 * (1 - S.left / it.s)).toFixed(1)));
  q('#tb', x => x.style.width = (done / S.total * 100) + '%');
  q('#te', x => x.textContent = fmt(done)); q('#tr', x => x.textContent = '−' + fmt(S.total - done));
  q('#sd', x => x.textContent = S.flip ? 'Kant 2 van 2' : 'Kant 1 van 2');
  q('#fl', x => x.style.display = (S.flip && S.flashUntil > performance.now()) ? 'block' : 'none');
  q('#fg', x => x.classList.toggle('mirror', !!S.flip));   // tweede kant: figuurtje gespiegeld
}

function doneView() {
  const nl = P.nextLesson(prog, TOTAL), all = !nl, plan = P.schedule(prog, TOTAL)[0];
  return `<main><div class="big">${all ? '🏆' : lastDone && lastDone.bonus ? '⭐' : '🌿'}</div><div class="lt center"><h1 tabindex="-1">${all ? `${TOTAL} lessen gehaald!` : 'Les ' + cur + ' klaar'}</h1></div>
  <p class="muted center">${all ? 'Wat een prestatie, jullie hebben het samen volgehouden.' : lastDone && lastDone.bonus ? 'Bonustraining gedaan: je loopt voor op schema. Drink wat water en rek jullie even uit.' : 'Goed gedaan, samen. Drink wat water en rek jullie even uit.'}</p>
  ${stats()}
  <div style="height:16px"></div>${nl ? `<button class="btn" data-a="open" data-n="${nl}">Volgende: les ${nl}${plan ? ` · ${P.fmtShort(plan.d)}` : ''}</button>` : ''}<button class="btn sec" style="margin-top:10px" data-a="home">Naar overzicht</button></main>`;
}

/* ---------- Sport (kind 'sport'): padel, tennis, … op vaste dagen en losse keren (v3.28) ---------- */
// In het programma-overzicht: elke sport van jou een eigen regel, plus "Sport toevoegen".
function sportRows() {
  const list = mine('sport').filter(t => t.data.settings.sport).sort((a, b) => SP.sportOf(a.data).n.localeCompare(SP.sportOf(b.data).n));
  return list.map(t => {
    const sp = SP.sportOf(t.data), s = P.sportStatus(t.data);
    return `<button class="cell prog${s.today ? ' now' : ''}" data-a="opensport" data-id="${esc(t.id)}"><span class="pic" aria-hidden="true">${esc(sp.i)}</span><span class="tx"><span class="tt"><b>${esc(sp.n)}</b></span><span class="st">${esc(s.line)}</span>${s.sub ? `<span class="st">${esc([FAMILY && t.participants.length > 1 ? trackName(t) : '', s.sub].filter(Boolean).join(' · '))}</span>` : ''}</span>${ICON_CHEV}</button>`;
  }).join('') + `<button class="cell prog" data-a="addsport"><span class="pic" aria-hidden="true">🏅</span><span class="tx"><span class="tt"><b>Sport toevoegen</b></span><span class="st">Padel, tennis of iets anders</span></span>${ICON_CHEV}</button>`;
}
// Sport toevoegen (of naam, icoon en duur wijzigen)
let sportDraft = null;
function sportForm() {
  const edit = view === 'editsport';
  if (!sportDraft) sportDraft = edit ? { ...sportNow() } : { n: '', i: SP.ICONS[0], min: 60 };
  const d = sportDraft;
  let h = navBar(edit ? backTo('home', 'Overzicht') : backTo('programs', 'Training'), edit ? 'Sport' : '') + '<main>' + lt(edit ? 'Sport wijzigen' : 'Sport toevoegen', edit ? esc(d.n) : 'Kies een sport of typ een eigen naam');
  if (!edit) h += `<div class="chips sportpick">${SP.PRESETS.map(x => `<button data-a="sppreset" data-n="${esc(x.n)}" aria-pressed="${d.n === x.n}">${x.i} ${esc(x.n)}</button>`).join('')}</div>`;
  h += `<section class="sec"><div class="grp"><label class="cell field"><span class="fl">Naam</span><input type="text" id="sp-n" maxlength="30" value="${esc(d.n)}" placeholder="bijv. Squash"></label>
    <label class="cell field"><span class="fl">Duur (min)</span><input type="number" id="sp-min" inputmode="numeric" min="10" max="300" step="5" value="${d.min}"></label></div></section>`;
  h += `<section class="sec"><h2 class="sec-h">Icoon</h2><div class="icons">${SP.ICONS.map(i => `<button data-a="spicon" data-i="${i}" aria-pressed="${d.i === i}" aria-label="icoon ${i}">${i}</button>`).join('')}</div></section>`;
  h += `<button class="btn" data-a="savesport" style="margin-top:16px">${edit ? 'Bewaren' : 'Toevoegen'}</button>`;
  if (edit) h += confirmBox === 'delsport'
    ? `<div class="card" style="margin-top:16px"><p>${esc(d.n)} verwijderen? De sport verdwijnt uit Training en uit de agenda${track().participants.length > 1 ? ', ook voor wie meedoet' : ''}.</p><div class="row"><button class="btn sec" data-a="nodelsport">Annuleren</button><button class="btn" style="background:var(--red);color:#fff" data-a="yesdelsport">Verwijderen</button></div></div>`
    : `<div style="margin-top:18px"><button class="btn danger" data-a="delsport">Sport verwijderen</button></div>`;
  h += `<p class="sec-f">Daarna kies je vaste dagen, of plan je losse keren op een datum. Een keer iets anders gedaan? Voeg de sport toe en tik op <b>Vandaag gespeeld</b>.</p>`;
  return h + '</main>';
}
const readSportForm = () => { if (!sportDraft) return; const n = document.getElementById('sp-n'), m = document.getElementById('sp-min'); if (n) sportDraft.n = n.value; if (m) sportDraft.min = +m.value || sportDraft.min; };
function sportStats() {
  const n = P.sessionCount(prog), w = P.thisWeek(prog), hrs = Math.round(n * sportNow().min / 6) / 10;
  return `<div class="stats"><div class="stat"><b>${n}</b><span>keer gespeeld</span></div>
  <div class="stat"><b>${P.streak(prog)}</b><span>op rij</span></div>
  <div class="stat"><b>${w.done}${w.planned ? '/' + w.planned : ''}</b><span>deze week</span></div>
  <div class="stat"><b>${String(hrs).replace('.', ',')}</b><span>uur</span></div></div>`;
}
function sportCard() {
  const t = P.today(), played = P.sessionsOn(prog, t).length > 0, planned = P.plannedOn(prog, t) && P.markOn(prog, t) !== 'off';
  const next = P.nextPlannedDay(prog, played || planned ? P.addDays(t, 1) : t), at = d => { const x = P.timeOnDate(prog, d); return x ? ` · ${x}` : ''; };
  if (played) return `<div class="card"><span class="badge">Vandaag gespeeld ✓</span><h2>${next ? `Volgende keer ${P.fmtShort(next)}${at(next)}` : 'Goed gespeeld'}</h2></div>`;
  if (planned) return `<div class="card"><span class="badge">Vandaag${at(t)}</span><h2>${esc(sportNow().i)} ${esc(sportNow().n)}</h2><p class="muted small">${sportNow().min} minuten</p>
    <div class="row" style="margin-top:12px"><button class="btn" data-a="played">Gespeeld</button><button class="btn sec" data-a="check" data-d="${t}">Anders…</button></div></div>`;
  return `<div class="card"><span class="badge bonus">${next ? 'Gepland' : 'Nog niets gepland'}</span><h2>${next ? `Volgende keer ${P.fmtShort(next)}${at(next)}` : 'Kies een vaste dag of plan een losse keer'}</h2>
    <p class="muted small">Vandaag toch gespeeld? Dat telt als extra keer.</p><button class="btn sec" data-a="played" style="margin-top:10px">Vandaag gespeeld</button></div>`;
}
function sportHome() {
  const t = P.today(), ahead = P.plansFrom(prog, t), recent = prog.log.slice(-5).reverse();
  const sp = sportNow();
  let h = navBar(backTo('programs', 'Training')) + '<main>' + lt(`${esc(sp.i)} ${esc(sp.n)}`, `Sport · ${sp.min} min${FAMILY ? ' · ' + esc(trackName(track())) : ''}`);
  h += sportCard() + weekStrip() + sportStats() + effortSection();
  h += `<section class="sec"><h2 class="sec-h">Losse keren</h2><div class="grp">${ahead.map(x => `<div class="cell"><span class="tx"><span class="tt">${P.fmtShort(x.d)}${x.t ? ' · ' + x.t : ''}</span>${P.markOn(prog, x.d) === 'off' ? '<span class="st">afgemeld</span>' : ''}</span><button class="nb" data-a="delplan" data-d="${x.d}" aria-label="Losse keer ${P.fmtShort(x.d)} weghalen" style="color:var(--red)">✕</button></div>`).join('')}
    <label class="cell field"><span class="fl">Datum</span><input type="date" id="pl-d" min="${t}" value=""></label>
    <label class="cell field"><span class="fl">Tijd</span><input type="time" id="pl-t" value=""></label>
    <button class="cell tint" data-a="addplan"><span class="tx"><span class="tt">Losse keer plannen</span></span></button></div>
    <p class="sec-f">Speel je een keer op een andere dag? Plan hem hier; hij komt in de agenda van wie meedoet en telt mee als gepland.</p></section>`;
  if (recent.length) h += `<section class="sec"><h2 class="sec-h">Laatste keren</h2><div class="grp">${recent.map(x => `<div class="cell"><span class="tx"><span class="tt">${P.fmtShort(x.d)}</span><span class="st">${P.plannedOn(prog, x.d) ? 'Gepland' : 'Extra keer'}${x.manual ? ' · afgevinkt' : ''}</span></span></div>`).join('')}</div></section>`;
  h += healthSection();
  h += `<section class="sec"><h2 class="sec-h">Instellingen</h2><div class="grp">
    <button class="cell" data-a="days"><span class="tx"><span class="tt">Vaste dagen</span></span><span class="tr">${prog.settings.days.length ? daysText(prog.settings.days) : 'geen'}</span>${ICON_CHEV}</button>
    <button class="cell" data-a="people"><span class="tx"><span class="tt">Wie doen er mee?</span></span><span class="tr">${esc(trackName(track()))}</span>${ICON_CHEV}</button>
    <button class="cell" data-a="editsport"><span class="tx"><span class="tt">Naam, icoon en duur</span></span><span class="tr">${esc(sp.i)} ${sp.min} min</span>${ICON_CHEV}</button>
  </div><p class="sec-f" id="syncline">${syncText()}</p></section>`;
  h += confirmBox === 'reset'
    ? `<div class="card"><p>Alle keren van ${esc(sp.n)} wissen${me ? ', ook op je andere telefoons' : ''}? Vaste dagen blijven staan.</p><div class="row"><button class="btn sec" data-a="noreset">Annuleren</button><button class="btn" style="background:var(--red);color:#fff" data-a="yesreset">Wissen</button></div></div>`
    : `<div style="margin-top:18px"><button class="btn danger" data-a="reset">Gespeelde keren wissen</button></div>`;
  return h + '</main>';
}

/* ---------- Bio-circuit (kind 'circuit'): steeds hetzelfde circuit op vaste dagen ---------- */
const stations = () => BIO.stationsOf(prog);
const kg = v => v === '' || v == null ? '' : `${String(v).replace('.', ',')} kg`;

function circuitStats() {
  const n = P.sessionCount(prog), w = P.thisWeek(prog);
  return `<div class="stats"><div class="stat"><b>${n}</b><span>trainingen</span></div>
  <div class="stat"><b>${P.streak(prog)}</b><span>op rij</span></div>
  <div class="stat"><b>${w.done}/${w.planned}</b><span>deze week</span></div>
  <div class="stat"><b>${n * PROGRAM.minutes}</b><span>minuten</span></div></div>`;
}

function circuitCard() {
  const t = P.today(), trainedToday = P.sessionsOn(prog, t).length > 0, next = P.nextCircuitDay(prog, t);
  const meta = `<p class="muted small">${stations().length} toestellen · ${BIO.ROUNDS} rondes · ${PROGRAM.minutes} min</p>`;
  if (P.isTrainingDay(prog, t) && !trainedToday) return `<div class="card"><span class="badge">${P.sessionCount(prog) ? 'Vandaag' : 'Begin hier'}</span><h2>${esc(PROGRAM.name)}</h2>${meta}<button class="btn" data-a="open">Bekijk &amp; start</button></div>`;
  if (trainedToday) return `<div class="card"><span class="badge">Vandaag gedaan ✓</span><h2>Volgende training ${P.fmtShort(next)}</h2>${meta}<button class="btn sec" data-a="open">Bekijk circuit</button></div>`;
  return `<div class="card"><span class="badge bonus">Vrije dag</span><h2>Volgende training ${P.fmtShort(next)}</h2>
  <p class="muted small">Komt het vandaag beter uit? Train nu als bonustraining.</p><button class="btn sec" data-a="open">Bonustraining</button></div>`;
}

function circuitHome() {
  const last = P.lastWeights(prog), recent = prog.log.slice(-5).reverse();
  let h = navBar(backTo('programs', 'Training')) + '<main>' + lt(PROGRAM.name, `Training · ${PROGRAM.sport}${FAMILY ? ' · ' + esc(trackName(track())) : ''}`);
  h += circuitCard() + weekStrip() + circuitStats() + effortSection();
  h += `<section class="sec"><h2 class="sec-h">Toestellen en gewicht</h2><div class="grp">${stations().map((st, i) => `<div class="cell"><span class="tx"><span class="tt">${i + 1}. ${esc(st.n)}</span>${BIO.stationInfo(st.id) ? `<span class="st">${esc(BIO.stationInfo(st.id).g)}</span>` : ''}</span><span class="tr">${last[st.id] ? kg(last[st.id].w) : '–'}</span></div>`).join('')}</div>
  <p class="sec-f">Het gewicht dat je het laatst noteerde. Dat doe je na elke training.</p></section>`;
  if (recent.length) h += `<section class="sec"><h2 class="sec-h">Laatste trainingen</h2><div class="grp">${recent.map(x => `<div class="cell"><span class="tx"><span class="tt">${P.fmtShort(x.d)}</span><span class="st">${x.bonus ? 'Bonustraining' : 'Trainingsdag'}${x.manual ? ' · zonder de app' : ''}</span></span><span class="tr">${Object.values(x.w || {}).filter(v => v !== '').length ? '✓ gewichten' : ''}</span></div>`).join('')}</div></section>`;
  h += healthSection();
  h += `<section class="sec"><h2 class="sec-h">Instellingen</h2><div class="grp">
    <button class="cell" data-a="days"><span class="tx"><span class="tt">Trainingsdagen</span></span><span class="tr">${daysText(prog.settings.days)}</span>${ICON_CHEV}</button>
    <button class="cell" data-a="stations"><span class="tx"><span class="tt">Toestellen</span></span><span class="tr">${stations().length}</span>${ICON_CHEV}</button>
    <button class="cell" data-a="people"><span class="tx"><span class="tt">Wie doen er mee?</span></span><span class="tr">${esc(trackName(track()))}</span>${ICON_CHEV}</button>
  </div><p class="sec-f" id="syncline">${syncText()}</p></section>`;
  h += `<section class="sec info"><h2 class="sec-h">Goed om te weten</h2>
  <details><summary><span>Hoe werkt het circuit?</span><span>+</span></summary><p>Je gaat ${BIO.ROUNDS} keer langs alle toestellen, in een vaste volgorde. Per toestel werk je ongeveer een minuut in een rustig, gelijkmatig tempo; daarna heb je tijd om naar het volgende toestel te gaan. Samen precies ${PROGRAM.minutes} minuten. Geeft het toestel zelf tempo of tijd aan? Volg dan het toestel.</p></details>
  <details><summary><span>Gewicht kiezen</span><span>+</span></summary><p>Kies een gewicht waarmee je de hele minuut netjes kunt blijven bewegen; de laatste herhalingen mogen zwaar voelen. Lukt dat twee trainingen achter elkaar makkelijk, ga dan een stapje omhoog.</p></details>
  <details><summary><span>Trainingsdagen en bonus</span><span>+</span></summary><p>Op je vaste dagen staat het circuit klaar. Mis je een dag, dan is de volgende trainingsdag gewoon de volgende. Op een andere dag trainen kan altijd: dat is een bonustraining.</p></details>
  <details><summary><span>Veiligheid</span><span>+</span></summary><p>Laat je de eerste keer de toestellen instellen door een trainer. Stop bij pijn (spierbrand mag). Bij blessures, hartklachten of twijfel: overleg eerst met je huisarts.</p></details>
  </section>`;
  h += confirmBox === 'reset'
    ? `<div class="card"><p>Alle trainingen en gewichten van ${PROGRAM.name} wissen${me ? ', ook op je andere telefoons' : ''}? Trainingsdagen en toestellen blijven staan.</p><div class="row"><button class="btn sec" data-a="noreset">Annuleren</button><button class="btn" style="background:var(--red);color:#fff" data-a="yesreset">Wissen</button></div></div>`
    : `<div style="margin-top:18px"><button class="btn danger" data-a="reset">Trainingen wissen</button></div>`;
  return h + '</main>';
}

function circuitDay() {
  const items = BIO.planFor(stations()), t = P.today(), bonus = P.isBonusDay(prog, t), last = P.lastWeights(prog);
  const work = items.find(x => x.ph === 0), sw = items.find(x => x.ph === 1);
  let h = navBar(backTo('home', 'Overzicht')) + '<main>' + lt(PROGRAM.name, `${stations().length} toestellen · ${BIO.ROUNDS} rondes · ${PROGRAM.minutes} min`);
  h += `<div style="padding:0 4px"><span class="badge">${fmt(work.s)} werken</span><span class="badge rest">${fmt(sw ? sw.s : 0)} wisselen</span>${bonus ? '<span class="badge bonus">Vandaag = bonus</span>' : ''}</div>`;
  h += `<button class="btn" style="margin:10px 0" data-a="start">${bonus ? 'Start als bonustraining' : 'Start training'}</button>`;
  h += `<div class="ph"><span>Per ronde</span><span>${fmt(items.filter(x => x.round === 1).reduce((a, x) => a + x.s, 0))}</span></div>`;
  stations().forEach((st, i) => {
    const info = BIO.stationInfo(st.id);
    h += `<details><summary><span>${i + 1}. ${esc(st.n)}</span><span>${last[st.id] ? kg(last[st.id].w) : ''}</span></summary><p>${info ? `${esc(info.t)}<br><i>${esc(info.g)}</i>` : 'Eigen toestel.'}${last[st.id] ? `<br>Laatst: ${kg(last[st.id].w)} op ${P.fmtShort(last[st.id].d)}` : ''}</p></details>`;
  });
  h += `<button class="btn plain" style="margin-top:14px" data-a="mark">Getraind zonder de app</button>`;
  return h + '</main>';
}

function circuitSessionView() {
  const it = S.items[S.i], n = stations().length, last = P.lastWeights(prog)[it.id], info = BIO.stationInfo(it.id);
  const nextWork = S.items.slice(S.i + 1).find(x => x.ph === 0);
  const head = `<div class="row" style="margin-bottom:6px"><span class="muted small">Ronde ${it.round} van ${BIO.ROUNDS} · toestel ${it.k} van ${n}</span><span style="text-align:right"><button class="nb" data-a="mute" style="min-height:32px;padding:0">${muted ? '🔇 Geluid uit' : '🔊 Geluid aan'}</button></span></div>
  <div class="bar"><i id="tb"></i></div><div class="tot"><span id="te">0:00</span><span id="tr">30:00</span></div>`;
  const ring = color => `<div class="ring"><svg width="200" height="200" viewBox="0 0 120 120"><circle cx="60" cy="60" r="54" fill="none" stroke="var(--fill)" stroke-width="8"/><circle id="rg" cx="60" cy="60" r="54" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round" stroke-dasharray="339.29" stroke-dashoffset="0"/></svg><div class="t" id="tm">0:00</div></div>`;
  const body = it.ph === 0
    ? `<div class="ex"><span class="badge">${BIO.PHASES[0]}</span><h1>${esc(it.n)}</h1>${ring('var(--green)')}${last ? `<div class="side">Vorige keer: ${kg(last.w)}</div>` : ''}${info ? `<p>${esc(info.t)}</p>` : ''}</div>`
    : `<div class="ex"><span class="badge rest">${BIO.PHASES[1]}</span><h1>Naar ${esc(nextWork ? nextWork.n : '')}</h1>${ring('var(--blue)')}${nextWork && P.lastWeights(prog)[nextWork.id] ? `<div class="side">Vorige keer: ${kg(P.lastWeights(prog)[nextWork.id].w)}</div>` : ''}<p class="muted">Stel het toestel in en adem even rustig door.</p></div>`;
  return `<main class="player">${head}${body}
  <div class="ctl"><button class="btn sec" data-a="prev" aria-label="Vorige">◀◀</button><button class="btn" id="pp" data-a="pause">${S.run ? 'Pauze' : 'Verder'}</button><button class="btn sec" data-a="skip" aria-label="Volgende">▶▶</button></div>
  <div class="next">${nextWork && it.ph === 0 ? 'Straks: ' + esc(nextWork.n) : !nextWork && it.ph === 0 ? 'Laatste toestel' : ''}</div>
  ${confirmBox === 'stop' ? `<div class="card"><p>Training stoppen? Hij telt dan niet mee.</p><div class="row"><button class="btn sec" data-a="nostop">Doorgaan</button><button class="btn" data-a="yesstop">Stoppen</button></div></div>` : `<button class="btn plain" style="margin-top:16px" data-a="stop">Stoppen</button>`}</main>`;
}

function circuitDone() {
  const prev = P.lastWeights({ log: prog.log.filter(x => x !== lastDone) }), cur = (lastDone && lastDone.w) || {};
  let h = `<main><div class="big">${lastDone && lastDone.bonus ? '⭐' : '💪'}</div><div class="lt center"><h1 tabindex="-1">Training klaar</h1></div>
  <p class="muted center">${lastDone && lastDone.bonus ? 'Bonustraining gedaan. Drink wat water.' : 'Goed gedaan. Drink wat water.'} Noteer je gewichten, dan zie je volgende keer waar je stond.</p>`;
  h += `<section class="sec"><h2 class="sec-h">Gewicht per toestel (kg)</h2><div class="grp">${stations().map(st => {
    const v = cur[st.id] ?? (prev[st.id] ? prev[st.id].w : '');
    return `<label class="cell field"><span class="fl">${esc(st.n)}</span><input type="text" inputmode="decimal" data-w="${esc(st.id)}" value="${esc(String(v).replace('.', ','))}" placeholder="–"></label>`;
  }).join('')}</div><p class="sec-f">Ingevuld met je gewicht van de vorige keer; pas aan wat anders was. Leeg laten mag.</p></section>`;
  h += `<div style="height:12px"></div><button class="btn" data-a="saveweights">Bewaren</button>${circuitStats()}`;
  return h + '</main>';
}
function saveWeights() {
  if (!lastDone) { view = 'home'; render(); return; }
  const w = {};
  document.querySelectorAll('[data-w]').forEach(el => { const v = el.value.trim().replace(',', '.'); if (v !== '' && !isNaN(+v)) w[el.dataset.w] = +v; });
  lastDone.w = w; lastDone.u = nowIso();
  save(); view = 'home'; render();
}

function stationsView() {
  const list = stations(), custom = Array.isArray(prog.settings.stations);
  let h = navBar(backTo('home', 'Overzicht'), 'Toestellen') + '<main>' + lt('Toestellen', 'In de volgorde van je circuit');
  h += `<div class="grp">${list.map((st, i) => `<div class="cell"><span class="tx"><span class="tt">${i + 1}. ${esc(st.n)}</span></span>
    <button class="nb" data-a="st-up" data-i="${i}" ${i ? '' : 'disabled'} aria-label="${esc(st.n)} eerder">↑</button>
    <button class="nb" data-a="st-del" data-i="${i}" ${list.length > 1 ? '' : 'disabled'} aria-label="${esc(st.n)} weghalen" style="color:var(--red)">✕</button></div>`).join('')}</div>`;
  h += `<section class="sec"><div class="grp"><label class="cell field"><span class="fl">Toestel</span><input type="text" id="stName" placeholder="bijv. Glute" maxlength="40"></label><button class="cell tint" data-a="st-add"><span class="tx"><span class="tt">Voeg toe</span></span></button></div>
  <p class="sec-f">Elke sportschool heeft een eigen opstelling. Zet de toestellen in de volgorde waarin jullie ze doen; de tijd per toestel past zich aan zodat het samen ${PROGRAM.minutes} minuten blijft.</p></section>`;
  if (custom) h += `<div style="margin-top:18px"><button class="btn plain" data-a="st-reset">Standaardtoestellen terugzetten</button></div>`;
  return h + '</main>';
}
function editStations(a, b) {
  const list = stations().map(x => ({ ...x })), i = +b.dataset.i;
  if (a === 'st-up' && i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
  else if (a === 'st-del' && list.length > 1) list.splice(i, 1);
  else if (a === 'st-add') {
    const n = (document.getElementById('stName').value || '').trim(); if (!n) return;
    const base = n.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'station';
    let id = base, k = 2; while (list.some(x => x.id === id)) id = `${base}-${k++}`;
    list.push({ id, n });
  }
  prog.settings = { ...prog.settings, stations: a === 'st-reset' ? undefined : list.map(({ id, n }) => ({ id, n })), u: nowIso() };
  if (a === 'st-reset') delete prog.settings.stations;
  save(); render();
}

/* ---------- speler ---------- */
function beep(f, d) { if (muted || !AC) return; try { const o = AC.createOscillator(), g = AC.createGain(); o.frequency.value = f; g.gain.value = .18; o.connect(g); g.connect(AC.destination); o.start(); o.stop(AC.currentTime + d); } catch (e) {} }
function buzz() { try { navigator.vibrate && navigator.vibrate(200); } catch (e) {} }
function goTo(i) {
  if (i >= S.items.length) { finish(); return; }
  const prev = S.items[S.i];
  S.i = Math.max(0, i); S.left = S.items[S.i].s; S.flip = false; S.lc = null; S.last = performance.now(); S.flashUntil = 0; render();
  announce(prev);
}

/* ---------- stem (alleen Pilates): oefening, houding, andere kant, ademhaling ---------- */
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
function talk(t) { if (voice() && S && !isCircuit()) V.say(t); }
function announce(prev) {
  if (!voice() || isCircuit()) return;
  const it = S.items[S.i], e = E[it.id], first = !S.said;
  const phase = first || (prev && prev.ph !== it.ph) ? PHASES[it.ph] + '. ' : '';
  const moved = first || !prev || E[prev.id].p !== e.p;
  const pre = S.said && S.said.pre;   // houding is al aangekondigd
  S.said = {};
  talk(`${first ? `Les ${cur}. ` : ''}${phase}${V.spoken(e.n)}. ${moved && !pre ? cap(V.position(e.p)) + '. ' : ''}${V.spoken(e.r)}.${it.side && !/per kant/i.test(e.r) ? ' Per kant.' : ''}`);
}
function voiceTick(it) {
  if (!voice() || isCircuit() || !S.said) return;
  const nx = S.items[S.i + 1], f = 1 - S.left / it.s;
  if (nx && it.s >= 40 && S.left <= 10 && !S.said.pre) {
    S.said.pre = 1; const a = E[it.id], b = E[nx.id];
    talk(`Nog tien seconden. Hierna: ${V.spoken(b.n)}${a.p !== b.p ? ', ' + V.position(b.p) : ''}.`);
  } else if (it.s >= 90 && f >= .3 && !S.said.r1 && S.left > 15) {
    S.said.r1 = 1; talk(V.REMINDERS[(cur + S.i) % V.REMINDERS.length]);
  } else if (it.s >= 150 && f >= .75 && !S.said.r2 && S.left > 15) {
    S.said.r2 = 1; talk(V.REMINDERS[(cur + S.i + 2) % V.REMINDERS.length]);
  }
}
function tick() {
  if (!S || !S.run) return; const now = performance.now(); S.left -= (now - S.last) / 1000; S.last = now;
  const it = S.items[S.i], c = Math.ceil(S.left);
  if (c !== S.lc) { if (c >= 1 && c <= 3) beep(660, .08); S.lc = c; }
  if (it.side && !S.flip && S.left <= it.s / 2) { S.flip = true; S.flashUntil = now + 4000; beep(990, .15); setTimeout(() => beep(990, .15), 230); buzz(); talk('Andere kant.'); }
  if (S.left <= 0) { beep(520, .4); goTo(S.i + 1); return; }
  voiceTick(it);
  updateSession();
}
async function lock() { try { if (navigator.wakeLock && S) S.wl = await navigator.wakeLock.request('screen'); } catch (e) {} }
function unlock() { try { S && S.wl && S.wl.release(); } catch (e) {} }
// Scherm-wakker-houden vervalt als de app even naar de achtergrond gaat: opnieuw aanvragen.
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
  if (S) lock();
  // Na een uur weg (bijv. de volgende dag) opnieuw het meest relevante programma tonen, tenzij je midden in iets zit.
  if (!S && hiddenAt && Date.now() - hiddenAt > 3600e3 && ['home', 'programs'].includes(view)) { startProgram(); render(); }
  scheduleSync(300);
});
window.addEventListener('online', () => scheduleSync(300));
function startSession() {
  try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
  const items = isCircuit() ? BIO.planFor(BIO.stationsOf(prog)) : planFor(cur);
  S = { items, total: items.reduce((a, x) => a + x.s, 0), i: 0, left: 0, run: true, flip: false, last: performance.now() };
  view = 'session'; confirmBox = ''; lock(); goTo(0); clearInterval(timer); timer = setInterval(tick, 200); beep(700, .2);
}
function endSession() { clearInterval(timer); timer = null; unlock(); V.stop(); S = null; }
function complete(manual) {
  lastDone = P.record(prog, isCircuit() ? P.nextSessionNo(prog) : cur, P.today(), manual);
  save();
}
function finish() { const pil = !isCircuit(); endSession(); complete(false); view = 'done'; render(); if (pil && voice()) V.say('Les klaar. Goed gedaan!'); }

function onScroll() { const n = document.getElementById('nav'); if (n) n.classList.toggle('scrolled', window.scrollY > 4); }
window.addEventListener('scroll', onScroll, { passive: true });

document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
  if (a === 'program') { openProgram(b.dataset.id); pick = null; confirmBox = ''; view = homeOrDays(); render(); }
  else if (a === 'programs') { view = 'programs'; confirmBox = ''; render(); }
  else if (a === 'settings') { view = 'settings'; featErr = ''; render(); }
  else if (a === 'feature') { featErr = ''; SET.setFeature(b.dataset.f, b.dataset.v).catch(e => { featErr = e.message || String(e); if (view === 'settings') render(); }); }
  else if (a === 'health') { if (view !== 'health') hPrev = view; view = 'health'; render(); loadHealth(); }
  else if (a === 'hback') { view = hPrev === 'health' ? 'programs' : hPrev; render(); }
  else if (['hon', 'hnew', 'hshare', 'hoff', 'hcopy'].includes(a)) { if (a === 'hon') hConsent = !!(document.getElementById('hconsent') || {}).checked; healthAct(a); }
  else if (a === 'open') { cur = +b.dataset.n || 0; view = 'day'; render(); }
  else if (a === 'home') { view = 'home'; confirmBox = ''; render(); }
  else if (a === 'days') { pick = null; view = 'days'; render(); }
  else if (a === 'pick') { readDayTimes(); const d = +b.dataset.d; pick = pick.includes(d) ? pick.filter(x => x !== d) : [...pick, d]; render(); }
  else if (a === 'savedays') { if (!pick.length && !isSport()) return; readDayTimes(); P.setDays(prog, pick, pickTimes); pick = null; save(); view = 'home'; render(); }
  else if (a === 'people') { view = 'people'; render(); scheduleSync(0); }
  else if (a === 'track') { switchTrack(b.dataset.id); pick = null; view = homeOrDays(); render(); }
  else if (a === 'member') {
    const id = b.dataset.id, t = track();
    t.participants = t.participants.includes(id) ? t.participants.filter(x => x !== id) : [...t.participants, id];
    t.u = nowIso(); save(); render();
  }
  else if (a === 'newtrack') {
    const id = `${PROGRAM.id}:${P.uid()}`;
    tracks[id] = newTrack(id, [me.userId]); switchTrack(id); pick = null; view = 'days'; render();
  }
  else if (a === 'start') startSession();
  else if (a === 'mark') { complete(true); view = isCircuit() ? 'done' : 'home'; render(); }
  else if (a === 'check') { checkDay = b.dataset.d; view = 'check'; render(); }
  else if (a === 'ckdone') { recordOn(checkDay); view = isCircuit() ? 'done' : 'home'; render(); }
  else if (a === 'played') { recordOn(P.today()); render(); }
  else if (a === 'opensport') { openProgram('sport'); if (b.dataset.id !== activeId) switchTrack(b.dataset.id); pick = null; confirmBox = ''; view = 'home'; render(); }
  else if (a === 'addsport') { sportDraft = null; confirmBox = ''; view = 'addsport'; render(); }
  else if (a === 'editsport') { sportDraft = null; confirmBox = ''; view = 'editsport'; render(); }
  else if (a === 'sppreset') { readSportForm(); const x = SP.PRESETS.find(p => p.n === b.dataset.n); if (x) sportDraft = { ...x }; render(); }
  else if (a === 'spicon') { readSportForm(); sportDraft.i = b.dataset.i; render(); }
  else if (a === 'savesport') {
    readSportForm(); const sp = SP.cleanSport(sportDraft);
    if (!sp) { alert('Geef de sport een naam.'); return; }
    if (view === 'addsport') {
      const id = `sport:${P.uid()}`;
      PROGRAM = programById('sport'); TOTAL = 0;
      tracks[id] = newTrack(id, FAMILY ? [me.userId] : [], 'sport'); switchTrack(id);
    }
    prog.settings = { ...prog.settings, sport: sp, u: nowIso() };
    sportDraft = null; save(); view = 'home'; render();
  }
  else if (a === 'delsport') { readSportForm(); confirmBox = 'delsport'; render(); }
  else if (a === 'nodelsport') { confirmBox = ''; render(); }
  else if (a === 'yesdelsport') { const t = track(); t.deleted = true; t.u = nowIso(); t.dirty = true; persist(); scheduleSync(0); confirmBox = ''; sportDraft = null; PROGRAM = null; view = 'programs'; render(); }
  else if (a === 'addplan') {
    const d = (document.getElementById('pl-d') || {}).value, t = (document.getElementById('pl-t') || {}).value || '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) { alert('Kies een datum.'); return; }
    P.setPlan(prog, d, t, true); if (P.markOn(prog, d) === 'off') P.setMark(prog, d, ''); save(); render();
  }
  else if (a === 'delplan') { P.setPlan(prog, b.dataset.d, '', false); save(); render(); }
  else if (a === 'ckmark') { P.setMark(prog, checkDay, b.dataset.s); save(); view = 'home'; render(); }
  else if (a === 'stations') { view = 'stations'; render(); }
  else if (a === 'st-up' || a === 'st-del' || a === 'st-reset' || a === 'st-add') editStations(a, b);
  else if (a === 'saveweights') saveWeights();
  else if (a === 'pause') { S.run = !S.run; S.last = performance.now(); $('#pp').textContent = S.run ? 'Pauze' : 'Verder'; if (!S.run) V.stop(); }
  else if (a === 'skip') goTo(S.i + 1);
  else if (a === 'prev') { const it = S.items[S.i]; if (it.s - S.left > 3) goTo(S.i); else goTo(S.i - 1); }
  else if (a === 'mute') { muted = !muted; if (view === 'session' && !isCircuit()) render(); else b.textContent = muted ? '🔇 Geluid uit' : '🔊 Geluid aan'; }
  else if (a === 'voice') { voiceOn = !voiceOn; storage.set(APP, 'voice', voiceOn); if (!voiceOn) V.stop(); else V.say('Stem aan.'); render(); }
  else if (a === 'guide') { guide = b.dataset.v === 'short' ? 'short' : 'full'; storage.set(APP, 'guide', guide); const y = window.scrollY; render(); if (view === 'day') window.scrollTo(0, y); }
  else if (a === 'stop') { confirmBox = 'stop'; if (S) S.run = false; render(); }
  else if (a === 'nostop') { confirmBox = ''; S.run = true; S.last = performance.now(); render(); }
  else if (a === 'yesstop') { confirmBox = ''; endSession(); view = 'day'; render(); }
  else if (a === 'reset') { confirmBox = 'reset'; render(); }
  else if (a === 'noreset') { confirmBox = ''; render(); }
  else if (a === 'yesreset') { P.reset(prog); save(); confirmBox = ''; render(); }
});

// Openen: het meest relevante programma (P.pickProgram): vandaag een training die nog moet, anders de eerstvolgende,
// anders het laatst gebruikte. Doe je nergens aan mee, dan de keuze uit de programma's.
function startProgram() {
  // uit de Agenda: ?program=pilates30 opent dat programma
  // ?program=biocircuit&track=<id>&day=2026-11-23 opent het afvinken van die training op die dag
  const q = new URLSearchParams(location.search), want = q.get('program'), wantTrack = q.get('track'), wantDay = q.get('day');
  if (want && shownPrograms().some(pg => pg.id === want)) {
    openProgram(want);
    if (wantTrack && wantTrack !== activeId && mine().some(t => t.id === wantTrack)) switchTrack(wantTrack);
    view = homeOrDays();
    if (wantDay && /^\d{4}-\d{2}-\d{2}$/.test(wantDay) && (P.hasSchedule(prog) || isSport())) { checkDay = wantDay; view = 'check'; }
    history.replaceState(null, '', location.pathname); return;
  }
  const entries = shownPrograms().map(pg => { const t = activeOf(pg.id); return t && !isEmpty(t) ? { id: pg.id, kind: pg.kind, total: pg.total || 0, data: t.data } : null; });
  const id = P.pickProgram(entries, storage.get(APP, PKEY));
  if (id) { openProgram(id); view = homeOrDays(); }
  else view = 'programs';
}
startProgram();
render();
syncNow();
loadHealth();
SET.load();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { loadHealth(); SET.load(); } });

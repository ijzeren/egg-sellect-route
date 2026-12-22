// Paklijsten — paklijsten en checklists voor vakanties, samen afvinken.
//   - pack_lists met daarin pack_items; gedeeld met het gezin, of alleen voor jezelf (shared = false)
//   - afvinken gaat meteen op het scherm en daarna naar de server (vlug achter elkaar tikken kan); lukt het niet,
//     dan springt het vinkje terug
//   - terwijl een lijst open staat, haalt de app elke 15 seconden op wat de anderen afvinken
//   - pack_trips: een vakantie met een of meer lijsten; staat ook in de Agenda. Per ding kan een naam: wie neemt het mee
//   - rekenwerk en voorbeeldlijsten: plan.js
import { storage, api, esc, canUse } from '../shared/family.js';
import { appSettings } from '../shared/app-settings.js';
import { shell, navBar, hubLink, backTo, lt, sec, field, toggle, val, typing, need, CHEV } from '../shared/shell.js';
import * as P from './plan.js';

const APP = 'packing', POLL_MS = 15000;
const S = shell(APP, 'Paklijsten');
const { me, FAMILY, toast, run } = S;
const SET = appSettings(APP, () => { if (!typing()) render(); });
const feat = id => SET.feat(id);
const DKEY = `${FAMILY}:data`;
let data = Object.assign({ lists: [], members: [], trips: [], people: [] }, (FAMILY && storage.get(APP, DKEY)) || {});
let ui = { view: 'lists', id: null, item: null, draft: null, section: '', who: '', trip: null, only: null, pick: null, hide: !!storage.get(APP, 'hide') };
let loaded = false, loading = false, offline = false, pending = 0, writes = 0;
const persist = () => { data.lists = P.linkDates(data.lists, data.trips); storage.set(APP, DKEY, data); };
const start = new URLSearchParams(location.search).get('trip'); // vanuit de agenda
if (start) Object.assign(ui, { view: 'trip', trip: start });
const trip = () => feat('trips') ? P.tripName(data.trips, ui.trip) : null;
const whoNames = () => P.whoNames(data.members, data.people, data.lists);
const list = () => data.lists.find(l => l.id === ui.id);
const nameOf = id => id === me.userId ? 'jij' : (data.members.find(m => m.user_id === id) || {}).name || '';
const REP = { Prefer: 'return=representation' };

async function load() {
  if (loading || pending || S.gate()) return;
  loading = true;
  const w = writes;
  try {
    const [rows, members, trips, people] = await Promise.all([
      api(`/rest/v1/pack_lists?team_id=eq.${FAMILY}&deleted=is.false&select=*,items:pack_items(*)&items.deleted=is.false&order=created_at.desc&limit=500`),
      api(`/rest/v1/team_members?team_id=eq.${FAMILY}&select=user_id,name&order=joined_at`),
      api(`/rest/v1/pack_trips?team_id=eq.${FAMILY}&deleted=is.false&select=*&order=start_on`),
      canUse('agenda') ? api(`/rest/v1/agenda_people?team_id=eq.${FAMILY}&deleted=is.false&select=name,user_id&order=sort,name`).catch(() => null) : null,
      SET.load(),
    ]);
    if (w !== writes) return; // ondertussen iets veranderd op deze telefoon: dit antwoord is al oud
    data = { lists: rows || [], members: members || [], trips: trips || [], people: people || data.people || [] };
    persist(); offline = false;
  } catch (e) {
    offline = e instanceof TypeError || !navigator.onLine;
    if (!offline) toast(S.text(e), 'err');
  } finally { loading = false; loaded = true; }
  if (['lists', 'list', 'trip', 'divide'].includes(ui.view) && !typing()) render();
}
const send = async (path, opts) => { need(); pending++; writes++; try { return await api('/rest/v1/' + path, { headers: REP, ...opts }); } finally { pending--; writes++; } };
async function patchList(id, body) {
  const rows = await send(`pack_lists?id=eq.${id}`, { method: 'PATCH', body });
  if (!rows.length) throw new Error('Deze lijst is er niet meer.');
  const i = data.lists.findIndex(l => l.id === id);
  if (rows[0].deleted) data.lists.splice(i, 1); else data.lists[i] = { ...rows[0], items: data.lists[i].items };
  persist();
}
async function patchItem(l, id, body) {
  const rows = await send(`pack_items?id=eq.${id}`, { method: 'PATCH', body });
  if (!rows.length) throw new Error('Dit staat niet meer op de lijst.');
  l = data.lists.find(x => x.id === l.id) || l;
  l.items = l.items.map(i => i.id === id ? rows[0] : i).filter(i => !i.deleted); persist();
}
async function addRows(l, rows) {
  if (!rows.length) return;
  const made = await send('pack_items', { method: 'POST', body: rows.map(r => ({ list_id: l.id, team_id: FAMILY, title: r.title, section: r.section || '', who: r.who || '', sort: r.sort })) });
  l = data.lists.find(x => x.id === l.id) || l;
  l.items = (l.items || []).concat(made); persist();
}
// Afvinken: meteen zichtbaar, daarna opslaan. Per regel wint de laatste tik.
const tickSeq = new Map();
async function tick(id) {
  const it = data.lists.flatMap(l => l.items || []).find(i => i.id === id); if (!it) return;
  const before = it.done_at, seq = (tickSeq.get(id) || 0) + 1; tickSeq.set(id, seq);
  it.done_at = before ? null : new Date().toISOString(); it.done_by = it.done_at ? me.userId : null;
  const want = it.done_at; render();
  try {
    need(); pending++; writes++;
    try { await api(`/rest/v1/pack_items?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { done_at: want } }); } finally { pending--; writes++; }
    persist();
  } catch (e) {
    if (tickSeq.get(id) === seq) { it.done_at = before; render(); }
    toast(S.text(e), 'err');
  }
}

// Verdelen: meteen zichtbaar, daarna opslaan (één ding, of een heel kopje tegelijk).
async function assign(ids, who) {
  const l = list(), its = l.items.filter(i => ids.includes(i.id)), before = new Map(its.map(i => [i.id, i.who]));
  its.forEach(i => { i.who = who; }); render();
  try { await send(`pack_items?id=in.(${ids.join(',')})`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { who } }); persist(); }
  catch (e) { its.forEach(i => { if (i.who === who) i.who = before.get(i.id); }); render(); throw e; }
}
async function saveTrip() {
  readDraft();
  const d = ui.draft, err = P.validTrip(d); if (err) throw new Error(err);
  const body = { name: d.name.trim(), start_on: d.start_on, end_on: d.end_on };
  const rows = d.id ? await send(`pack_trips?id=eq.${d.id}`, { method: 'PATCH', body }) : await send('pack_trips', { method: 'POST', body: { ...body, team_id: FAMILY } });
  if (!rows.length) throw new Error('Deze vakantie is er niet meer.');
  data.trips = data.trips.filter(t => t.id !== rows[0].id).concat(rows[0]); persist();
  d.id = ui.trip = rows[0].id; // lukt het koppelen hieronder niet, dan maakt opnieuw bewaren geen tweede vakantie
  for (const l of data.lists.slice()) {
    const on = d.lists.includes(l.id), was = l.trip_id === d.id;
    if (on !== was) await patchList(l.id, { trip_id: on ? d.id : null });
  }
  go('trip', { draft: null, only: null });
}
const listBody = d => { const t = d.trip_id && P.tripName(data.trips, d.trip_id); return { trip_id: t ? t.id : null, on_date: t ? t.start_on : d.on_date }; };

/* ---------- scherm ---------- */
const bar = p => `<div class="bar" role="img" aria-label="${p.done} van ${p.total}"><i style="width:${p.pct}%"></i></div>`;
function listCell(l) {
  const p = P.progress(l), s = [p.total ? `${p.done} van ${p.total}` : 'nog leeg', l.on_date ? P.when(l.on_date) : '', l.shared ? '' : '🔒 alleen jij'].filter(Boolean).join(' · ');
  return `<button class="cell" data-a="open" data-id="${esc(l.id)}"><span class="tx"><span class="tt">${esc(l.name)}</span><span class="st">${s}</span>${p.total && !l.archived_at ? bar(p) : ''}</span>${CHEV}</button>`;
}
function vLists() {
  const open = P.openLists(data.lists), old = P.archived(data.lists);
  let h = navBar(hubLink()) + '<main>' + lt('Paklijsten', esc(me.teamName));
  if (feat('trips')) h += sec('Vakanties', `<div class="grp">${P.comingTrips(data.trips).map(tripCell).join('')}<button class="cell tint" data-a="newtrip">＋ Nieuwe vakantie</button></div>`) + '<h2 class="sec-h">Lijsten</h2>';
  h += '<button class="btn mb" data-a="new">＋ Nieuwe lijst</button>';
  h += open.length ? `<div class="grp">${open.map(listCell).join('')}</div>` : `<div class="card"><h2>Nog geen lijsten</h2><p class="muted">Maak een lijst voor de vakantie, een weekend weg of iets anders wat je wilt afvinken.${feat('templates') ? ' Je kunt beginnen met een voorbeeld.' : ''}</p></div>`;
  if (old.length) h += sec('Klaar', `<div class="grp">${old.map(listCell).join('')}</div>`, 'Weer op vakantie? Open een oude lijst en kies Kopieer.');
  const past = feat('trips') ? P.pastTrips(data.trips).slice(0, 10) : [];
  if (past.length) h += sec('Vakanties die geweest zijn', `<div class="grp">${past.map(tripCell).join('')}</div>`);
  return h + sec('', `<div class="grp"><button class="cell" data-a="go" data-v="settings"><span class="tx"><span class="tt">Instellingen</span></span>${CHEV}</button></div>`, offline ? 'Geen verbinding: je ziet wat het laatst is opgehaald.' : '') + '</main>';
}
function tripCell(t) {
  const ls = P.tripLists(data.lists, t.id), p = P.total(ls);
  return `<button class="cell" data-a="trip" data-id="${esc(t.id)}"><span class="ico" aria-hidden="true">🧳</span><span class="tx"><span class="tt">${esc(t.name)}</span><span class="st">${[P.range(t), P.tripWhen(t), ls.length ? p.left ? `nog ${p.left} in te pakken` : p.total ? 'alles ingepakt' : '' : 'geen lijst'].filter(Boolean).join(' · ')}</span></span>${CHEV}</button>`;
}
/* vakantie: gekoppelde lijsten, en alles wat mee moet per persoon */
function vTrip() {
  const t = trip(); if (!t) { if (ui.trip === start && !loaded) return navBar(backTo('lists', 'Lijsten')) + '<main><p class="sec-f">Laden…</p></main>'; ui.view = 'lists'; return vLists(); }
  const ls = P.tripLists(data.lists, t.id), p = P.total(ls), order = whoNames(), all = P.byPerson(ls, order);
  if (ui.only !== null && !all.some(g => g.who.toLowerCase() === ui.only.toLowerCase())) ui.only = null;
  let h = navBar(backTo('lists', 'Lijsten'), '', '<button class="nb" data-a="edittrip">Wijzig</button>') + '<main>' + lt(`🧳 ${esc(t.name)}`, `${P.range(t)} · ${P.tripWhen(t)}`);
  if (p.total) h += bar(p);
  h += sec('Paklijsten', `<div class="grp">${ls.map(listCell).join('')}<button class="cell tint" data-a="newfortrip">＋ Nieuwe lijst voor deze vakantie</button><button class="cell tint" data-a="edittrip">Bestaande lijst koppelen</button></div>`);
  if (p.total) {
    h += '<h2 class="sec-h">Wat moet er mee, en wie neemt het mee</h2>';
    if (all.length > 1) h += `<div class="chips" role="group" aria-label="Voor wie">${[[null, 'Alles'], ...all.map(g => [g.who, g.who || 'Nog verdelen'])].map(([v, n]) => `<button class="chip" data-a="only" data-v="${v === null ? '*' : esc(v)}" aria-pressed="${ui.only === v}">${esc(n)}</button>`).join('')}</div>`;
    if (p.done) h += `<button class="link" data-a="hide">${ui.hide ? `Toon wat klaar is (${p.done})` : 'Verberg wat klaar is'}</button>`;
    for (const g of P.byPerson(ls, order, { hideDone: ui.hide, who: ui.only })) h += sec(`${esc(g.who || 'Nog niet verdeeld')}${g.left ? ` · nog ${g.left}` : ' ✓'}`, g.items.length ? `<div class="grp">${g.items.map(i => itemCell(i, i.list, [i.section, ls.length > 1 ? i.list.name : ''])).join('')}</div>` : '',
      g.who ? '' : 'Open een lijst en kies Verdelen om te kiezen wie wat meeneemt.');
  } else if (!ls.length) h += '<p class="sec-f">Koppel een of meer lijsten. Hier zie je dan alles wat mee moet, per persoon.</p>';
  return h + '</main>';
}
function vTripEdit() {
  const d = ui.draft, ls = P.openLists(data.lists).filter(l => !l.trip_id || l.trip_id === d.id || !P.tripName(data.trips, l.trip_id)).concat(P.archived(data.lists).filter(l => d.id && l.trip_id === d.id));
  let h = navBar('<button class="nb" data-a="cancel">Annuleer</button>', '', '<button class="nb" data-a="savetrip" style="font-weight:600">Bewaar</button>') + '<main>' + lt(d.id ? 'Vakantie wijzigen' : 'Nieuwe vakantie');
  h += `<div class="grp">${field('t-name', 'Naam', d.name, 'maxlength="60" placeholder="bijv. Frankrijk"')}${field('t-start', 'Eerste dag', d.start_on || '', 'type="date"')}${field('t-end', 'Laatste dag', d.end_on || '', `type="date" min="${esc(d.start_on || '')}"`)}</div><p class="sec-f">De vakantie staat ook in de agenda van iedereen in het gezin.</p>`;
  if (ls.length) h += sec('Paklijsten bij deze vakantie', `<div class="grp">${ls.map(l => `<button class="cell" data-a="triplist" data-id="${esc(l.id)}" aria-pressed="${d.lists.includes(l.id)}"><span class="tx"><span class="tt">${esc(l.name)}</span><span class="st">${P.live(l).length} dingen${l.shared ? '' : ' · 🔒 alleen jij'}</span></span><span class="tr">${d.lists.includes(l.id) ? '✓' : ''}</span></button>`).join('')}</div>`, 'Je kunt er meer kiezen.');
  if (d.id) h += sec('', '<div class="grp"><button class="cell red" data-a="deltrip">Verwijder deze vakantie</button></div>', 'De lijsten blijven bewaard.');
  return h + '</main>';
}
/* verdelen: kies een naam en tik aan wat die meeneemt */
function vDivide() {
  const l = list(); if (!l) { ui.view = 'lists'; return vLists(); }
  const names = whoNames(); if (ui.pick && !names.includes(ui.pick)) names.push(ui.pick);
  if (ui.pick === null) ui.pick = names[1] || names[0];
  return navBar(backTo('list', 'Lijst'), '', '<button class="nb" data-a="go" data-v="list" style="font-weight:600">Klaar</button>') + '<main>' + lt('Verdelen', esc(l.name))
    + `<div class="chips stick" role="group" aria-label="Wie">${names.map(n => `<button class="chip" data-a="pickwho" data-v="${esc(n)}" aria-pressed="${ui.pick === n}">${esc(n)}</button>`).join('')}<button class="chip" data-a="newwho">＋ Naam</button></div><p class="sec-f">Kies een naam en tik aan wat die meeneemt. Nog een keer tikken haalt de naam weg.</p>`
    + P.groups(l).map(g => sec(g.name ? esc(g.name) : '', `<div class="grp">${g.items.map(i => `<button class="cell" data-a="assign" data-id="${esc(i.id)}" aria-pressed="${i.who === ui.pick}"><span class="tx"><span class="tt">${esc(i.title)}</span></span><span class="tr">${esc(i.who || '–')}</span></button>`).join('')}${g.items.length > 1 ? `<button class="cell tint" data-a="assignall" data-ids="${g.items.map(i => esc(i.id)).join(',')}">Alles hierboven: ${esc(ui.pick)}</button>` : ''}</div>`)).join('') + '</main>';
}
function itemCell(i, l, extra) {
  const by = i.done_at && l.shared && i.done_by && i.done_by !== me.userId ? nameOf(i.done_by) : '';
  const st = [...(extra || [i.who]), by ? `✓ ${by}` : ''].filter(Boolean).map(esc).join(' · ');
  return `<div class="cell item ${i.done_at ? 'done' : ''}"><button class="check" data-a="tick" data-id="${esc(i.id)}" role="checkbox" aria-checked="${!!i.done_at}" aria-label="${esc(i.title)}"></button>
    <button class="tx" data-a="item" data-id="${esc(i.id)}" data-list="${esc(l.id)}"><span class="tt">${esc(i.title)}</span>${st ? `<span class="st">${st}</span>` : ''}</button></div>`;
}
function vList() {
  const l = list(); if (!l) { ui.view = 'lists'; return vLists(); }
  const p = P.progress(l), gs = P.groups(l, ui.hide), names = P.sections(l);
  if (ui.section && ui.section !== '+' && !names.includes(ui.section)) names.push(ui.section);
  const tr = feat('trips') && l.trip_id ? P.tripName(data.trips, l.trip_id) : null;
  let h = navBar(backTo('lists', 'Lijsten'), '', '<button class="nb" data-a="edit">Wijzig</button>') + '<main>';
  h += lt(esc(l.name), [l.on_date ? P.when(l.on_date) : '', p.total ? `${p.done} van ${p.total}` : '', l.shared ? '' : '🔒 alleen jij'].filter(Boolean).join(' · '));
  if (p.total) h += bar(p);
  if (tr) h += `<div class="grp" style="margin-bottom:14px"><button class="cell" data-a="trip" data-id="${esc(tr.id)}"><span class="ico" aria-hidden="true">🧳</span><span class="tx"><span class="tt">${esc(tr.name)}</span><span class="st">Alles voor deze vakantie, per persoon</span></span>${CHEV}</button></div>`;
  if (l.archived_at) h += `<div class="banner mb"><div>Deze lijst is klaar.</div></div><button class="btn mb" data-a="copy">Kopieer voor een nieuwe vakantie</button><button class="btn gray mb" data-a="unarchive">Weer openen</button>`;
  else {
    h += `<form class="add" data-f="add"><input id="new" placeholder="Wat moet mee?" aria-label="Wat moet mee?" autocomplete="off" enterkeyhint="done"><button class="btn" type="submit" aria-label="Zet op de lijst">＋</button></form>`;
    h += `<div class="add sect"><select id="sect" aria-label="Onder welk kopje">${[['', 'Zonder kopje'], ...names.map(n => [n, `Bij: ${n}`]), ['+', 'Nieuw kopje…']].map(([v, t]) => `<option value="${esc(v)}" ${ui.section === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select><select id="who" aria-label="Wie neemt het mee">${[['', 'Wie: later'], ...whoNames().map(n => [n, `Wie: ${n}`])].map(([v, t]) => `<option value="${esc(v)}" ${ui.who === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
    if (p.total) h += '<button class="btn gray mb" data-a="divide">Verdelen: wie neemt wat mee?</button>';
  }
  if (p.done) h += `<button class="link" data-a="hide">${ui.hide ? `Toon wat klaar is (${p.done})` : 'Verberg wat klaar is'}</button>`;
  for (const g of gs) h += sec(g.name ? `${esc(g.name)}${g.left ? ` · nog ${g.left}` : ' ✓'}` : '', g.items.length ? `<div class="grp">${g.items.map(i => itemCell(i, l)).join('')}</div>` : '');
  if (p.total && !p.left && !l.archived_at) h += `<div class="card"><h2>Alles afgevinkt 🎉</h2><p class="muted">Klaar met deze lijst? Dan bewaren we hem voor de volgende keer.</p></div><button class="btn" data-a="archive">Lijst is klaar</button>`;
  if (!p.total) h += '<p class="sec-f">Je kunt meer dingen tegelijk toevoegen, met komma’s ertussen. Met een kopje houd je het overzicht, bijv. Kleding, of de naam van een kind.</p>';
  return h + '</main>';
}
function vEdit() {
  const d = ui.draft, l = d.id && list(), owner = !l || l.created_by === me.userId, tr = d.trip_id && P.tripName(data.trips, d.trip_id);
  const trips = feat('trips') ? P.comingTrips(data.trips).concat(tr && tr.end_on < P.today() ? [tr] : []) : [];
  let h = navBar('<button class="nb" data-a="cancel">Annuleer</button>', '', `<button class="nb" data-a="save" style="font-weight:600">${l ? 'Bewaar' : 'Maak'}</button>`) + '<main>' + lt(l ? 'Lijst wijzigen' : d.from ? 'Lijst kopiëren' : 'Nieuwe lijst');
  h += `<div class="grp">${field('f-name', 'Naam', d.name, 'maxlength="60" placeholder="bijv. Frankrijk"')}${trips.length ? `<label class="cell field"><span class="fl">Vakantie</span><select id="f-trip"><option value="">Geen</option>${trips.map(t => `<option value="${esc(t.id)}" ${t.id === d.trip_id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>` : ''}${tr ? '' : field('f-date', 'Vertrek', d.on_date || '', 'type="date"')}
    <div class="cell"><span class="tx"><span class="tt">Delen met het gezin</span><span class="st">${owner ? 'Iedereen met deze app ziet de lijst en vinkt mee' : 'Dit kiest wie de lijst maakte'}</span></span>${toggle(d.shared, 'shared', 'Delen met het gezin', !owner)}</div></div>`;
  if (!l && !d.from) {
    const src = [['', 'Lege lijst', ''], ...(feat('templates') ? P.TEMPLATES.map(t => ['t:' + t.id, t.name, `Voorbeeld met ${P.rowsFromTemplate(t).length} dingen`]) : []), ...data.lists.filter(x => P.live(x).length).slice(0, 10).map(x => ['l:' + x.id, x.name, `Kopie van jullie lijst, ${P.live(x).length} dingen`])];
    if (src.length > 1) h += sec('Beginnen met', `<div class="grp">${src.map(([v, n, s]) => `<button class="cell" data-a="src" data-v="${esc(v)}" aria-pressed="${d.src === v}"><span class="tx"><span class="tt">${esc(n)}</span>${s ? `<span class="st">${esc(s)}</span>` : ''}</span><span class="tr">${d.src === v ? '✓' : ''}</span></button>`).join('')}</div>`, 'Alles kun je daarna aanpassen of weghalen.');
  }
  if (l) h += sec('', `<div class="grp"><button class="cell tint" data-a="copy">Kopieer deze lijst</button><button class="cell tint" data-a="reset">Alle vinkjes weghalen</button>${l.archived_at ? '' : '<button class="cell tint" data-a="archive">Lijst is klaar</button>'}<button class="cell red" data-a="dellist">Verwijder deze lijst</button></div>`);
  return h + '</main>';
}
function vItem() {
  const i = ui.item;
  return navBar('<button class="nb" data-a="cancel">Annuleer</button>', '', '<button class="nb" data-a="saveitem" style="font-weight:600">Bewaar</button>') + '<main>' + lt('Wijzigen')
    + `<div class="grp">${field('i-title', 'Wat', i.title, 'maxlength="100"')}${field('i-sect', 'Kopje', i.section, 'maxlength="40" list="sects" placeholder="geen"')}${field('i-who', 'Wie', i.who || '', 'maxlength="40" list="whos" placeholder="nog niet verdeeld"')}</div><datalist id="whos">${whoNames().map(n => `<option value="${esc(n)}">`).join('')}</datalist><datalist id="sects">${P.sections(list()).map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    ${sec('', '<div class="grp"><button class="cell red" data-a="delitem">Haal van de lijst</button></div>')}</main>`;
}
const vSettings = () => navBar(backTo('lists', 'Lijsten'), 'Instellingen') + '<main>' + lt('Instellingen', 'Paklijsten')
  + (feat('reminders') ? sec('Herinneringen', `<div class="grp"><a class="cell" href="../?view=push"><span class="tx"><span class="tt">Melding op je telefoon</span><span class="st">Hooguit één per avond, samen met andere apps</span></span>${CHEV}</a></div>`, 'Je krijgt 3 dagen en 1 dag voor vertrek een seintje, als er nog iets open staat.') : '') + SET.section(sec) + '</main>';

const VIEWS = { lists: vLists, list: vList, edit: vEdit, item: vItem, trip: vTrip, tripedit: vTripEdit, divide: vDivide, settings: vSettings };
// Functie uit: het scherm zelf ook niet tonen
const VIEW_FEATURE = { trip: 'trips', tripedit: 'trips' };
const render = () => { if (VIEW_FEATURE[ui.view] && !feat(VIEW_FEATURE[ui.view])) Object.assign(ui, { view: 'lists', draft: null }); const n = val('new'); S.mount(VIEWS[ui.view]); if (n && S.$('#new')) S.$('#new').value = n; };
function go(view, extra) { Object.assign(ui, { view }, extra); S.mount(VIEWS[ui.view]); window.scrollTo(0, 0); }
function readDraft() {
  const d = ui.draft; if (!d) return;
  if (ui.view === 'tripedit') { d.name = val('t-name'); d.start_on = val('t-start') || null; d.end_on = val('t-end') || null; }
  if (ui.view !== 'edit') return;
  d.name = val('f-name'); if (val('f-date') !== undefined) d.on_date = val('f-date') || null; if (val('f-trip') !== undefined) d.trip_id = val('f-trip') || null;
}

async function addNew(text) {
  const l = list(), rows = P.splitInput(text); let n = P.nextSort(l);
  await addRows(l, rows.map(title => ({ title, section: ui.section === '+' ? '' : ui.section, who: ui.who, sort: n++ })));
  render(); const i = S.$('#new'); if (i) i.focus();
}
async function save() {
  readDraft();
  const d = ui.draft, name = d.name.trim(); if (!name) throw new Error('Geef de lijst een naam.');
  if (d.id) { const l = list(); await patchList(d.id, { name, ...listBody(d), ...(l.created_by === me.userId ? { shared: d.shared } : {}) }); go('list', { draft: null }); return; }
  const src = d.from ? 'l:' + d.from : d.src, from = src.slice(2);
  const rows = src.startsWith('t:') ? P.rowsFromTemplate(P.TEMPLATES.find(t => t.id === from)) : src.startsWith('l:') ? P.rowsFromList(data.lists.find(l => l.id === from)) : [];
  const [l] = await send('pack_lists', { method: 'POST', body: { team_id: FAMILY, name, ...listBody(d), shared: d.shared } });
  data.lists.unshift({ ...l, items: [] }); persist();
  go('list', { id: l.id, draft: null, section: '' });
  await addRows(list(), rows); render();
}
async function archive(on) {
  const id = ui.id; await patchList(id, { archived_at: on ? new Date().toISOString() : null });
  if (!on) return render();
  go('lists', { draft: null });
  toast('Bewaard bij Klaar.', '', { label: 'Ongedaan', fn: async () => { await patchList(id, { archived_at: null }); render(); } });
}
async function reset() {
  const l = list(); await send(`pack_items?list_id=eq.${l.id}&done_at=not.is.null`, { method: 'PATCH', body: { done_at: null } });
  l.items.forEach(i => { i.done_at = null; i.done_by = null; }); persist(); go('list', { draft: null }); toast('Alles staat weer open.');
}

document.addEventListener('submit', ev => { ev.preventDefault(); if (ev.target.dataset.f === 'add') { const i = S.$('#new'), t = i.value; if (t.trim()) run(null, async () => { i.value = ''; try { await addNew(t); } catch (e) { const n = S.$('#new'); if (n) n.value = t; throw e; } }); } });
// Geplakt lijstje met regels: een invoerveld maakt er één regel van, dus zelf splitsen.
document.addEventListener('paste', ev => {
  if (ev.target.id !== 'new') return;
  const t = ev.clipboardData.getData('text'), n = P.splitInput(t).length;
  if (!/\n/.test(t.trim()) || n < 2) return;
  ev.preventDefault(); if (n > 200) { toast('Dat is te veel in één keer.', 'err'); return; }
  run(null, async () => { await addNew(t); toast(`${n} dingen toegevoegd.`); });
});
document.addEventListener('change', ev => {
  if (ev.target.id === 'who') { ui.who = ev.target.value; ev.target.blur(); const i = S.$('#new'); if (i) i.focus(); return; }
  if (ev.target.id === 'f-trip') { readDraft(); ev.target.blur(); render(); return; } // de vertrekdatum komt dan van de vakantie
  if (ev.target.id === 't-start') { readDraft(); const e = S.$('#t-end'); e.min = ui.draft.start_on || ''; if (ui.draft.start_on && (!e.value || e.value < ui.draft.start_on)) e.value = ui.draft.start_on; return; }
  if (ev.target.id !== 'sect') return;
  let v = ev.target.value;
  if (v === '+') v = (prompt('Naam van het kopje, bijv. Kleding of een naam') || '').trim().slice(0, 40);
  ui.section = v; ev.target.blur(); render(); const i = S.$('#new'); if (i) i.focus();
});
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-a]'); if (!el || el.disabled) return;
  const id = el.dataset.id; readDraft();
  switch (el.dataset.a) {
    case 'go': go(el.dataset.v, { draft: null }); break;
    case 'feature': run(el, () => SET.setFeature(el.dataset.f, el.dataset.v)); break;
    case 'toastact': S.toastAct(); break;
    case 'trip': go('trip', { trip: id, id: null, only: null }); break;
    case 'newtrip': go('tripedit', { trip: null, draft: { id: null, name: '', start_on: null, end_on: null, lists: [] } }); S.$('#t-name').focus(); break;
    case 'edittrip': { const t = trip(); go('tripedit', { draft: { id: t.id, name: t.name, start_on: t.start_on, end_on: t.end_on, lists: P.tripLists(data.lists, t.id).map(l => l.id) } }); break; }
    case 'triplist': { const d = ui.draft; d.lists = d.lists.includes(id) ? d.lists.filter(x => x !== id) : d.lists.concat(id); const y = scrollY; render(); scrollTo(0, y); break; }
    case 'savetrip': run(el, saveTrip); break;
    case 'deltrip': if (confirm(`${trip().name} verwijderen? De lijsten blijven bewaard.`)) run(el, async () => { await send(`pack_trips?id=eq.${ui.trip}`, { method: 'PATCH', body: { deleted: true } }); data.trips = data.trips.filter(t => t.id !== ui.trip); persist(); go('lists', { draft: null, trip: null }); toast('Verwijderd.'); }); break;
    case 'newfortrip': { const t = trip(); go('edit', { id: null, draft: { id: null, name: '', on_date: t.start_on, trip_id: t.id, shared: true, src: '' } }); S.$('#f-name').focus(); break; }
    case 'only': ui.only = el.dataset.v === '*' ? null : el.dataset.v; { const y = scrollY; render(); scrollTo(0, y); } break;
    case 'divide': go('divide'); break;
    case 'pickwho': { ui.pick = el.dataset.v; const y = scrollY; render(); scrollTo(0, y); break; }
    case 'newwho': { const n = (prompt('Wie neemt het mee?') || '').trim().slice(0, 40); if (n) { ui.pick = whoNames().find(x => x.toLowerCase() === n.toLowerCase()) || n; render(); } break; }
    case 'assign': { const i = list().items.find(x => x.id === id), y = scrollY; assign([id], i.who === ui.pick ? '' : ui.pick).catch(e => toast(S.text(e), 'err')); scrollTo(0, y); break; }
    case 'assignall': { const y = scrollY; assign(el.dataset.ids.split(','), ui.pick).catch(e => toast(S.text(e), 'err')); scrollTo(0, y); break; }
    case 'open': go('list', { id, section: '', who: '' }); break;
    case 'new': go('edit', { id: null, draft: { id: null, name: '', on_date: null, trip_id: null, shared: true, src: '' } }); S.$('#f-name').focus(); break;
    case 'edit': { const l = list(); go('edit', { draft: { id: l.id, name: l.name, on_date: l.on_date, trip_id: l.trip_id || null, shared: l.shared } }); break; }
    case 'copy': { const l = list(); go('edit', { draft: { id: null, from: l.id, name: l.name, on_date: null, trip_id: null, shared: l.shared } }); break; }
    case 'src': { const d = ui.draft, v = el.dataset.v, t = P.TEMPLATES.find(x => 't:' + x.id === v), old = P.TEMPLATES.some(x => x.name === d.name); if (t && (!d.name.trim() || old)) d.name = t.name; d.src = v; render(); break; }
    case 'shared': ui.draft.shared = !ui.draft.shared; render(); break;
    case 'cancel': go(ui.view !== 'tripedit' && ui.id && list() && !ui.back ? 'list' : (ui.view === 'tripedit' || ui.back || (ui.draft && ui.draft.trip_id)) && trip() ? 'trip' : 'lists', { draft: null, item: null, back: null }); break;
    case 'save': run(el, save); break;
    case 'tick': tick(id); break;
    case 'item': { const back = ui.view === 'trip' ? 'trip' : null; ui.id = el.dataset.list; const i = list() && list().items.find(x => x.id === id); if (i) go('item', { item: { ...i }, back }); break; }
    case 'saveitem': run(el, async () => { const title = val('i-title').trim(); if (!title) throw new Error('Wat moet er mee?'); await patchItem(list(), ui.item.id, { title, section: val('i-sect').trim(), who: val('i-who').trim() }); go(ui.back || 'list', { item: null, back: null }); }); break;
    case 'delitem': run(el, async () => { await patchItem(list(), ui.item.id, { deleted: true }); go(ui.back || 'list', { item: null, back: null }); toast('Van de lijst gehaald.'); }); break;
    case 'hide': ui.hide = !ui.hide; storage.set(APP, 'hide', ui.hide); render(); break;
    case 'archive': run(el, () => archive(true)); break;
    case 'unarchive': run(el, () => archive(false)); break;
    case 'reset': run(el, reset); break;
    case 'dellist': if (confirm(`${list().name} verwijderen? Dit kan niet terug.`)) run(el, async () => { await patchList(ui.id, { deleted: true }); go('lists', { draft: null, id: null }); toast('Verwijderd.'); }); break;
  }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
addEventListener('online', load);
setInterval(() => { if (document.visibilityState === 'visible' && ['list', 'trip', 'divide'].includes(ui.view) && !S.busy()) load(); }, POLL_MS);
render(); load();

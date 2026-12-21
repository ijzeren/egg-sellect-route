// Paklijsten — paklijsten en checklists voor vakanties, samen afvinken.
//   - pack_lists met daarin pack_items; gedeeld met het gezin, of alleen voor jezelf (shared = false)
//   - afvinken gaat meteen op het scherm en daarna naar de server (vlug achter elkaar tikken kan); lukt het niet,
//     dan springt het vinkje terug
//   - terwijl een lijst open staat, haalt de app elke 15 seconden op wat de anderen afvinken
//   - rekenwerk en voorbeeldlijsten: plan.js
import { storage, api, esc } from '../shared/family.js';
import { appSettings } from '../shared/app-settings.js';
import { shell, navBar, hubLink, backTo, lt, sec, field, toggle, val, typing, need, CHEV } from '../shared/shell.js';
import * as P from './plan.js';

const APP = 'packing', POLL_MS = 15000;
const S = shell(APP, 'Paklijsten');
const { me, FAMILY, toast, run } = S;
const SET = appSettings(APP, () => { if (!typing()) render(); });
const feat = id => SET.feat(id);
const DKEY = `${FAMILY}:data`;
let data = Object.assign({ lists: [], members: [] }, (FAMILY && storage.get(APP, DKEY)) || {});
let ui = { view: 'lists', id: null, item: null, draft: null, section: '', hide: !!storage.get(APP, 'hide') };
let loading = false, offline = false, pending = 0, writes = 0;
const persist = () => storage.set(APP, DKEY, data);
const list = () => data.lists.find(l => l.id === ui.id);
const nameOf = id => id === me.userId ? 'jij' : (data.members.find(m => m.user_id === id) || {}).name || '';
const REP = { Prefer: 'return=representation' };

async function load() {
  if (loading || pending || S.gate()) return;
  loading = true;
  const w = writes;
  try {
    const [rows, members] = await Promise.all([
      api(`/rest/v1/pack_lists?team_id=eq.${FAMILY}&deleted=is.false&select=*,items:pack_items(*)&items.deleted=is.false&order=created_at.desc&limit=500`),
      api(`/rest/v1/team_members?team_id=eq.${FAMILY}&select=user_id,name`),
      SET.load(),
    ]);
    if (w !== writes) return; // ondertussen iets veranderd op deze telefoon: dit antwoord is al oud
    data = { lists: rows || [], members: members || [] };
    persist(); offline = false;
  } catch (e) {
    offline = e instanceof TypeError || !navigator.onLine;
    if (!offline) toast(S.text(e), 'err');
  } finally { loading = false; }
  if (['lists', 'list'].includes(ui.view) && !typing()) render();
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
  const made = await send('pack_items', { method: 'POST', body: rows.map(r => ({ list_id: l.id, team_id: FAMILY, title: r.title, section: r.section || '', sort: r.sort })) });
  l = data.lists.find(x => x.id === l.id) || l;
  l.items = (l.items || []).concat(made); persist();
}
// Afvinken: meteen zichtbaar, daarna opslaan. Per regel wint de laatste tik.
const tickSeq = new Map();
async function tick(id) {
  const l = list(), it = l && l.items.find(i => i.id === id); if (!it) return;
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

/* ---------- scherm ---------- */
const bar = p => `<div class="bar" role="img" aria-label="${p.done} van ${p.total}"><i style="width:${p.pct}%"></i></div>`;
function listCell(l) {
  const p = P.progress(l), s = [p.total ? `${p.done} van ${p.total}` : 'nog leeg', l.on_date ? P.when(l.on_date) : '', l.shared ? '' : '🔒 alleen jij'].filter(Boolean).join(' · ');
  return `<button class="cell" data-a="open" data-id="${esc(l.id)}"><span class="tx"><span class="tt">${esc(l.name)}</span><span class="st">${s}</span>${p.total && !l.archived_at ? bar(p) : ''}</span>${CHEV}</button>`;
}
function vLists() {
  const open = P.openLists(data.lists), old = P.archived(data.lists);
  let h = navBar(hubLink()) + '<main>' + lt('Paklijsten', esc(me.teamName)) + '<button class="btn mb" data-a="new">＋ Nieuwe lijst</button>';
  h += open.length ? `<div class="grp">${open.map(listCell).join('')}</div>` : `<div class="card"><h2>Nog geen lijsten</h2><p class="muted">Maak een lijst voor de vakantie, een weekend weg of iets anders wat je wilt afvinken.${feat('templates') ? ' Je kunt beginnen met een voorbeeld.' : ''}</p></div>`;
  if (old.length) h += sec('Klaar', `<div class="grp">${old.map(listCell).join('')}</div>`, 'Weer op vakantie? Open een oude lijst en kies Kopieer.');
  return h + sec('', `<div class="grp"><button class="cell" data-a="go" data-v="settings"><span class="tx"><span class="tt">Instellingen</span></span>${CHEV}</button></div>`, offline ? 'Geen verbinding: je ziet wat het laatst is opgehaald.' : '') + '</main>';
}
function itemCell(i, l) {
  return `<div class="cell item ${i.done_at ? 'done' : ''}"><button class="check" data-a="tick" data-id="${esc(i.id)}" role="checkbox" aria-checked="${!!i.done_at}" aria-label="${esc(i.title)}"></button>
    <button class="tx" data-a="item" data-id="${esc(i.id)}"><span class="tt">${esc(i.title)}</span>${i.done_at && l.shared && i.done_by && i.done_by !== me.userId && nameOf(i.done_by) ? `<span class="st">${esc(nameOf(i.done_by))}</span>` : ''}</button></div>`;
}
function vList() {
  const l = list(); if (!l) { ui.view = 'lists'; return vLists(); }
  const p = P.progress(l), gs = P.groups(l, ui.hide), names = P.sections(l);
  if (ui.section && ui.section !== '+' && !names.includes(ui.section)) names.push(ui.section);
  let h = navBar(backTo('lists', 'Lijsten'), '', '<button class="nb" data-a="edit">Wijzig</button>') + '<main>';
  h += lt(esc(l.name), [l.on_date ? P.when(l.on_date) : '', p.total ? `${p.done} van ${p.total}` : '', l.shared ? '' : '🔒 alleen jij'].filter(Boolean).join(' · '));
  if (p.total) h += bar(p);
  if (l.archived_at) h += `<div class="banner mb"><div>Deze lijst is klaar.</div></div><button class="btn mb" data-a="copy">Kopieer voor een nieuwe vakantie</button><button class="btn gray mb" data-a="unarchive">Weer openen</button>`;
  else {
    h += `<form class="add" data-f="add"><input id="new" placeholder="Wat moet mee?" aria-label="Wat moet mee?" autocomplete="off" enterkeyhint="done"><button class="btn" type="submit" aria-label="Zet op de lijst">＋</button></form>`;
    h += `<div class="add sect"><select id="sect" aria-label="Onder welk kopje">${[['', 'Zonder kopje'], ...names.map(n => [n, `Bij: ${n}`]), ['+', 'Nieuw kopje…']].map(([v, t]) => `<option value="${esc(v)}" ${ui.section === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
  }
  if (p.done) h += `<button class="link" data-a="hide">${ui.hide ? `Toon wat klaar is (${p.done})` : 'Verberg wat klaar is'}</button>`;
  for (const g of gs) h += sec(g.name ? `${esc(g.name)}${g.left ? ` · nog ${g.left}` : ' ✓'}` : '', g.items.length ? `<div class="grp">${g.items.map(i => itemCell(i, l)).join('')}</div>` : '');
  if (p.total && !p.left && !l.archived_at) h += `<div class="card"><h2>Alles afgevinkt 🎉</h2><p class="muted">Klaar met deze lijst? Dan bewaren we hem voor de volgende keer.</p></div><button class="btn" data-a="archive">Lijst is klaar</button>`;
  if (!p.total) h += '<p class="sec-f">Je kunt meer dingen tegelijk toevoegen, met komma’s ertussen. Met een kopje houd je het overzicht, bijv. Kleding, of de naam van een kind.</p>';
  return h + '</main>';
}
function vEdit() {
  const d = ui.draft, l = d.id && list(), owner = !l || l.created_by === me.userId;
  let h = navBar('<button class="nb" data-a="cancel">Annuleer</button>', '', `<button class="nb" data-a="save" style="font-weight:600">${l ? 'Bewaar' : 'Maak'}</button>`) + '<main>' + lt(l ? 'Lijst wijzigen' : d.from ? 'Lijst kopiëren' : 'Nieuwe lijst');
  h += `<div class="grp">${field('f-name', 'Naam', d.name, 'maxlength="60" placeholder="bijv. Frankrijk"')}${field('f-date', 'Vertrek', d.on_date || '', 'type="date"')}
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
    + `<div class="grp">${field('i-title', 'Wat', i.title, 'maxlength="100"')}${field('i-sect', 'Kopje', i.section, 'maxlength="40" list="sects" placeholder="geen"')}</div><datalist id="sects">${P.sections(list()).map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    ${sec('', '<div class="grp"><button class="cell red" data-a="delitem">Haal van de lijst</button></div>')}</main>`;
}
const vSettings = () => navBar(backTo('lists', 'Lijsten'), 'Instellingen') + '<main>' + lt('Instellingen', 'Paklijsten') + SET.section(sec) + '</main>';

const VIEWS = { lists: vLists, list: vList, edit: vEdit, item: vItem, settings: vSettings };
const render = () => { const n = val('new'); S.mount(VIEWS[ui.view]); if (n && S.$('#new')) S.$('#new').value = n; };
function go(view, extra) { Object.assign(ui, { view }, extra); S.mount(VIEWS[ui.view]); window.scrollTo(0, 0); }
function readDraft() { const d = ui.draft; if (ui.view !== 'edit' || !d) return; d.name = val('f-name'); d.on_date = val('f-date') || null; }

async function addNew(text) {
  const l = list(), rows = P.splitInput(text); let n = P.nextSort(l);
  await addRows(l, rows.map(title => ({ title, section: ui.section === '+' ? '' : ui.section, sort: n++ })));
  render(); const i = S.$('#new'); if (i) i.focus();
}
async function save() {
  readDraft();
  const d = ui.draft, name = d.name.trim(); if (!name) throw new Error('Geef de lijst een naam.');
  if (d.id) { const l = list(); await patchList(d.id, { name, on_date: d.on_date, ...(l.created_by === me.userId ? { shared: d.shared } : {}) }); go('list', { draft: null }); return; }
  const src = d.from ? 'l:' + d.from : d.src, from = src.slice(2);
  const rows = src.startsWith('t:') ? P.rowsFromTemplate(P.TEMPLATES.find(t => t.id === from)) : src.startsWith('l:') ? P.rowsFromList(data.lists.find(l => l.id === from)) : [];
  const [l] = await send('pack_lists', { method: 'POST', body: { team_id: FAMILY, name, on_date: d.on_date, shared: d.shared } });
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
    case 'open': go('list', { id, section: '' }); break;
    case 'new': go('edit', { id: null, draft: { id: null, name: '', on_date: null, shared: true, src: '' } }); S.$('#f-name').focus(); break;
    case 'edit': { const l = list(); go('edit', { draft: { id: l.id, name: l.name, on_date: l.on_date, shared: l.shared } }); break; }
    case 'copy': { const l = list(); go('edit', { draft: { id: null, from: l.id, name: l.name, on_date: null, shared: l.shared } }); break; }
    case 'src': { const d = ui.draft, v = el.dataset.v, t = P.TEMPLATES.find(x => 't:' + x.id === v), old = P.TEMPLATES.some(x => x.name === d.name); if (t && (!d.name.trim() || old)) d.name = t.name; d.src = v; render(); break; }
    case 'shared': ui.draft.shared = !ui.draft.shared; render(); break;
    case 'cancel': go(ui.id && list() ? 'list' : 'lists', { draft: null, item: null }); break;
    case 'save': run(el, save); break;
    case 'tick': tick(id); break;
    case 'item': { const i = list().items.find(x => x.id === id); if (i) go('item', { item: { ...i } }); break; }
    case 'saveitem': run(el, async () => { const title = val('i-title').trim(); if (!title) throw new Error('Wat moet er mee?'); await patchItem(list(), ui.item.id, { title, section: val('i-sect').trim() }); go('list', { item: null }); }); break;
    case 'delitem': run(el, async () => { await patchItem(list(), ui.item.id, { deleted: true }); go('list', { item: null }); toast('Van de lijst gehaald.'); }); break;
    case 'hide': ui.hide = !ui.hide; storage.set(APP, 'hide', ui.hide); render(); break;
    case 'archive': run(el, () => archive(true)); break;
    case 'unarchive': run(el, () => archive(false)); break;
    case 'reset': run(el, reset); break;
    case 'dellist': if (confirm(`${list().name} verwijderen? Dit kan niet terug.`)) run(el, async () => { await patchList(ui.id, { deleted: true }); go('lists', { draft: null, id: null }); toast('Verwijderd.'); }); break;
  }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
addEventListener('online', load);
setInterval(() => { if (document.visibilityState === 'visible' && ui.view === 'list' && !S.busy()) load(); }, POLL_MS);
render(); load();

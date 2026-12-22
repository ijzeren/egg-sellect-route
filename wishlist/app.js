// Verlanglijstje — onthouden wat je wilt hebben voor je verjaardag of kerst.
//   - ieder gezinslid heeft één of meer lijsten en beheert alleen die; voor iemand zonder account kan iedereen een lijst
//     bijhouden
//   - een lijst is privé, voor het gezin, of openbaar: dan kan iedereen met de link erbij (list.html, zonder account)
//   - de anderen kunnen "Ik koop dit" kiezen. Dat zie jij van je eigen lijst nooit: de database geeft het niet
//     (wish_claims, RLS wish_can_claim). Toon het dus ook nergens indirect, bijv. in een foutmelding of telling.
//   - rekenwerk: plan.js
import { storage, api, esc } from '../shared/family.js';
import { appSettings } from '../shared/app-settings.js';
import { shell, navBar, hubLink, backTo, lt, sec, seg, field, val, typing, need, CHEV } from '../shared/shell.js';
import * as W from './plan.js';

const APP = 'wishlist';
const S = shell(APP, 'Verlanglijstje');
const { me, FAMILY, toast, run } = S;
const SET = appSettings(APP, () => { if (!typing()) render(); });
const feat = id => SET.feat(id);
const DKEY = `${FAMILY}:data`;

// data = { lists, wishes, claims [{ wish_id, user_id|null, guest_name }] (nooit van je eigen wensen), members }
let data = Object.assign({ lists: [], wishes: [], claims: [], members: [] }, (FAMILY && storage.get(APP, DKEY)) || {});
// view: home (alle lijsten), list (één lijst: id), edit (lijst maken of aanpassen: form), item (wens: draft), history, settings
let ui = { view: 'home', id: '', occ: '', draft: null, form: null };
let loading = false, offline = false;
const persist = () => storage.set(APP, DKEY, data);
const wish = id => data.wishes.find(w => w.id === id);
const listOf = id => data.lists.find(l => l.id === id);
const claimOf = id => data.claims.find(c => c.wish_id === id);
const nameOf = id => { const m = data.members.find(x => x.user_id === id); return (m && m.name) || 'iemand'; };
const buyer = c => c.user_id ? nameOf(c.user_id) : c.guest_name || 'iemand met de link';
const isMine = l => l.user_id === me.userId;
const canEdit = l => isMine(l) || !l.user_id;

async function load() {
  if (loading || S.gate()) return;
  loading = true;
  try {
    const [lists, wishes, claims, members] = await Promise.all([
      api(`/rest/v1/wish_lists?team_id=eq.${FAMILY}&deleted=is.false&select=*&order=created_at&limit=1000`),
      api(`/rest/v1/wishes?team_id=eq.${FAMILY}&deleted=is.false&select=*&order=created_at.desc&limit=1000`),
      api(`/rest/v1/wish_claims?team_id=eq.${FAMILY}&select=wish_id,user_id,guest_name&limit=1000`),
      api(`/rest/v1/team_members?team_id=eq.${FAMILY}&select=user_id,name&order=joined_at`),
      SET.load(),
    ]);
    data = { lists: lists || [], wishes: wishes || [], claims: claims || [], members: members || [] };
    persist(); offline = false;
  } catch (e) {
    offline = e instanceof TypeError || !navigator.onLine;
    if (!offline) toast(S.text(e), 'err');
  } finally { loading = false; }
  if (!['item', 'edit'].includes(ui.view) && !typing() && !S.busy()) render();
}
function keep(row) {
  data.wishes = data.wishes.filter(w => w.id !== row.id);
  if (!row.deleted) data.wishes.push(row);
  persist();
}
function keepList(row) {
  data.lists = data.lists.filter(l => l.id !== row.id);
  if (row.deleted) data.wishes = data.wishes.filter(w => w.list_id !== row.id); else data.lists.push(row);
  persist();
}
const REP = { Prefer: 'return=representation' };
async function patch(id, body) { need(); const rows = await api(`/rest/v1/wishes?id=eq.${id}`, { method: 'PATCH', headers: REP, body }); if (!rows.length) throw new Error('Deze wens is er niet meer.'); keep(rows[0]); return rows[0]; }

async function add(title) {
  need();
  const t = title.trim(); if (!t) return;
  const l = listOf(ui.id); if (!l) throw new Error('Deze lijst is er niet meer.');
  const [row] = await api('/rest/v1/wishes', { method: 'POST', headers: REP, body: { team_id: FAMILY, list_id: l.id, user_id: l.user_id, for_name: l.for_name, title: t, occasion: ui.occ } });
  keep(row); render(); const i = S.$('#new'); if (i) i.focus();
}
async function gotIt(id) {
  const w = await patch(id, { received_at: new Date().toISOString() });
  go('list', { draft: null });
  toast(`${w.title}: gekregen!`, '', { label: 'Ongedaan', fn: async () => { await patch(id, { received_at: null }); render(); } });
}
// Weer vrijgeven kan bij je eigen keuze, en bij een vinkje van een bezoeker via de link (die bewaakt de database).
async function claim(id, on) {
  need();
  if (on) {
    try { await api('/rest/v1/wish_claims', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: { wish_id: id, team_id: FAMILY, user_id: me.userId } }); }
    catch (e) { if (e.status === 409) { await load(); throw new Error('Iemand anders was je net voor.'); } throw e; }
    data.claims.push({ wish_id: id, user_id: me.userId, guest_name: '' });
  } else {
    await api(`/rest/v1/wish_claims?wish_id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    data.claims = data.claims.filter(c => c.wish_id !== id);
  }
  persist(); render();
  toast(on ? 'Jij koopt dit. De anderen zien dat het geregeld is.' : 'Weer vrij voor de anderen.');
}
async function send(payload, text) {
  if (navigator.share) { try { await navigator.share(payload); } catch (e) { if (e.name !== 'AbortError') throw e; } }
  else { await navigator.clipboard.writeText(text); toast('Gekopieerd. Plak het in een bericht.'); }
}
const whose = l => isMine(l) ? me.memberName : W.ownerName(l, data.members);
const urlOf = l => W.shareUrl(location.href, l.token);
async function share() {
  const text = W.shareText(whose(listOf(ui.id)), W.openList(data.wishes, ui.id, ui.occ));
  await send({ text }, text);
}
async function shareLink() {
  const l = listOf(ui.id), url = urlOf(l), text = `Lijstje van ${whose(l)}: ${l.title}`;
  await send({ text, url }, `${text}\n${url}`);
}
async function copyLink() { await navigator.clipboard.writeText(urlOf(listOf(ui.id))); toast('Link gekopieerd.'); }

// Lijst maken of aanpassen
const blank = named => ({ id: '', title: '', visibility: 'family', named, for_name: '' });
function readForm() { const f = ui.form; f.title = (val('l-title') || '').trim(); if (f.named && !f.id) f.for_name = (val('l-name') || '').trim(); return f; }
async function saveList() {
  need();
  const f = readForm();
  if (f.named && !f.for_name) throw new Error('Voor wie is de lijst?');
  if (!f.title) throw new Error('Geef de lijst een naam.');
  const body = { title: f.title, visibility: f.visibility };
  const rows = f.id ? await api(`/rest/v1/wish_lists?id=eq.${f.id}`, { method: 'PATCH', headers: REP, body })
    : await api('/rest/v1/wish_lists', { method: 'POST', headers: REP, body: { team_id: FAMILY, ...(f.named ? { user_id: null, for_name: f.for_name } : { user_id: me.userId }), ...body } });
  if (!rows.length) throw new Error('Deze lijst is er niet meer.');
  keepList(rows[0]); go('list', { id: rows[0].id, form: null });
  toast(f.id ? 'Bewaard.' : 'Lijst gemaakt. Zet er iets op.');
}
async function newLink() {
  need();
  const patchList = async visibility => { const rows = await api(`/rest/v1/wish_lists?id=eq.${ui.form.id}`, { method: 'PATCH', headers: REP, body: { visibility } }); if (!rows.length) throw new Error('Deze lijst is er niet meer.'); keepList(rows[0]); };
  await patchList('family'); await patchList('public'); // de database maakt bij opnieuw openbaar een nieuwe link
  go('list', { form: null }); toast('Nieuwe link gemaakt. De oude werkt niet meer.');
}
async function delList() {
  need();
  const rows = await api(`/rest/v1/wish_lists?id=eq.${ui.form.id}`, { method: 'PATCH', headers: REP, body: { deleted: true } });
  keepList(rows[0] || { id: ui.form.id, deleted: true }); go('home', { id: '', form: null }); toast('Lijst verwijderd.');
}

/* ---------- scherm ---------- */
const sub = w => [w.price_cents != null ? W.fmtPrice(w.price_cents) : '', W.occasionLabel(w.occasion), w.note].filter(Boolean).map(esc).join(' · ');
const link = w => w.url ? `<a class="link" href="${esc(w.url)}" target="_blank" rel="noopener noreferrer">Bekijk bij ${esc(W.host(w.url))}</a>` : '';
function claimPart(w) {
  if (!feat('claims') || w.user_id === me.userId) return '';
  const c = claimOf(w.id);
  if (!c) return `<button class="btn gray small-btn" data-a="claim" data-id="${esc(w.id)}">Ik koop dit</button>`;
  return c.user_id === me.userId ? `<span class="st claimed">✓ Jij koopt dit</span><button class="link" data-a="unclaim" data-id="${esc(w.id)}">Toch niet</button>` : `<span class="st claimed">✓ Geregeld door ${esc(buyer(c))}</span>${c.user_id ? '' : `<button class="link" data-a="unclaim" data-guest="1" data-id="${esc(w.id)}">Vrijgeven</button>`}`;
}
function cell(w, edit) {
  const s = sub(w), extra = [link(w), claimPart(w)].filter(Boolean).join('');
  const tx = `<span class="tt">${esc(w.title)}</span>${s ? `<span class="st">${s}</span>` : ''}`;
  return `<div class="cell item">${edit ? `<button class="check" data-a="got" data-id="${esc(w.id)}" role="checkbox" aria-checked="false" aria-label="${esc(w.title)} gekregen"></button>` : ''}
    <div class="tx">${edit ? `<button class="tx" style="width:100%" data-a="item" data-id="${esc(w.id)}">${tx}</button>` : tx}${extra ? `<div class="links">${extra}</div>` : ''}</div></div>`;
}
const occSeg = id => W.openList(data.wishes, id).some(w => w.occasion) || ui.occ ? `<div style="margin:0 0 12px">${seg([['', 'Alles'], ['birthday', 'Verjaardag'], ['xmas', 'Kerst']], ui.occ, 'occ')}</div>` : '';
const count = l => W.openList(data.wishes, l.id).length;
const listCell = (l, name) => `<button class="cell" data-a="list" data-id="${esc(l.id)}"><span class="tx"><span class="tt">${name ? `${esc(name)}: ` : ''}${esc(l.title)}</span>${canEdit(l) ? `<span class="st">${W.visLabel(l.visibility)}</span>` : ''}</span><span class="tr">${count(l) || 'leeg'}</span>${CHEV}</button>`;
function vHome() {
  const own = W.mine(data.lists, me.userId), got = W.received(data.wishes, me.userId).length;
  let h = navBar(hubLink()) + '<main>' + lt('Verlanglijstje');
  h += sec('Mijn lijsten', `${own.length ? '' : '<div class="card"><p class="muted">Maak je eerste lijst, bijvoorbeeld voor je verjaardag. Jij kiest wie hem mag zien.</p></div>'}<div class="grp">${own.map(l => listCell(l)).join('')}
    <button class="cell tint" data-a="newlist"><span class="tx"><span class="tt">Nieuwe lijst</span></span></button></div>`);
  h += sec('Van de anderen', `<div class="grp">${W.others(data.lists, data.members, me.userId).map(p => p.lists.length ? p.lists.map(l => listCell(l, p.name)).join('') : `<div class="cell"><span class="tx"><span class="tt">${esc(p.name)}</span></span><span class="tr">nog geen lijst</span></div>`).join('')}
    <button class="cell tint" data-a="newlist" data-named="1"><span class="tx"><span class="tt">Lijst voor iemand zonder account</span></span></button></div>`,
    feat('claims') ? 'Koop je iets voor een ander? Kies daar <b>Ik koop dit</b>. Van wie de lijst is, ziet dat niet. Bij je eigen lijst zie jij het dus ook niet.' : '');
  h += sec('', `<div class="grp">${got ? `<button class="cell" data-a="go" data-v="history"><span class="tx"><span class="tt">Gekregen</span></span><span class="tr">${got}</span>${CHEV}</button>` : ''}
    <button class="cell" data-a="go" data-v="settings"><span class="tx"><span class="tt">Instellingen</span></span>${CHEV}</button></div>`, offline ? 'Geen verbinding: je ziet wat het laatst is opgehaald.' : '');
  return h + '</main>';
}
function linkPart(l) {
  if (!feat('share') || !canEdit(l)) return '';
  if (l.visibility !== 'public') return '';
  return sec('Link om te delen', `<div class="grp"><div class="cell"><span class="tx"><span class="st linkurl">${esc(urlOf(l))}</span></span></div>
    <button class="cell tint" data-a="sharelink"><span class="tx"><span class="tt">Deel de link</span></span></button>
    <button class="cell tint" data-a="copylink"><span class="tx"><span class="tt">Kopieer de link</span></span></button>
    <a class="cell" href="${esc(urlOf(l))}"><span class="tx"><span class="tt">Bekijk de pagina</span></span>${CHEV}</a></div>`,
    `Iedereen met deze link ziet het lijstje${feat('claims') ? ' en kan afvinken wat al geregeld is' : ''}, zonder account.${feat('claims') && isMine(l) ? ' Wat is afgevinkt, zie jij niet: het blijft een verrassing.' : ''}`);
}
function vList() {
  const l = listOf(ui.id); if (!l) { ui.view = 'home'; return vHome(); }
  const edit = canEdit(l), name = W.ownerName(l, data.members), list = W.openList(data.wishes, l.id, ui.occ);
  let h = navBar(backTo('home', 'Lijsten'), '', edit ? '<button class="nb" data-a="editlist">Wijzig</button>' : '') + '<main>'
    + lt(esc(l.title), `${isMine(l) ? 'Mijn lijst' : `Van ${esc(name)}`}${edit ? ` · ${W.visLabel(l.visibility)}` : ''}`);
  if (edit) h += `<form class="add" data-f="add"><input id="new" maxlength="100" placeholder="${isMine(l) ? 'Ik wil graag…' : `${esc(name)} wil graag…`}" aria-label="Nieuwe wens" autocomplete="off" enterkeyhint="done"><button class="btn" type="submit" aria-label="Zet op de lijst">＋</button></form>`;
  h += occSeg(l.id);
  h += list.length ? `<div class="grp">${list.map(w => cell(w, edit)).join('')}</div>`
    : `<div class="card"><p class="muted">${ui.occ ? 'Niets voor deze gelegenheid.' : isMine(l) ? 'Zie je iets wat je wilt hebben? Typ het hierboven en tik op ＋. Een link, prijs of notitie kan later.' : `${esc(name)} heeft nog niets op deze lijst.`}</p></div>`;
  if (edit && list.length) h += '<p class="sec-f">Gekregen? Tik op het rondje. Tik op een wens voor een link, prijs of notitie.</p>';
  h += linkPart(l);
  if (!l.user_id) h += `<p class="sec-f">${l.visibility === 'private' ? 'Alleen jij ziet deze lijst.' : `Iedereen in het gezin met deze app kan deze lijst aanpassen${feat('claims') ? ' en ziet wie wat koopt. Kijkt degene zelf mee, dan is het geen verrassing meer' : ''}.`}</p>`;
  if (list.length && !(l.visibility === 'public' && edit && feat('share'))) h += '<div class="sec"><button class="btn gray" data-a="share">Deel deze lijst als bericht</button></div>';
  return h + '</main>';
}
function vEdit() {
  const f = ui.form, l = f.id && listOf(f.id);
  // Bij een lijst zonder account mag alleen de maker hem privé maken (dan ziet de rest hem niet meer)
  const opts = W.VISIBILITY.filter(([v]) => v === f.visibility || ((v !== 'public' || feat('share')) && (v !== 'private' || !l || isMine(l) || l.created_by === me.userId)));
  return navBar('<button class="nb" data-a="cancellist">Annuleer</button>', '', '<button class="nb" data-a="savelist" style="font-weight:600">Bewaar</button>') + '<main>' + lt(f.id ? 'Lijst' : 'Nieuwe lijst')
    + `<div class="grp">${f.named && !f.id ? field('l-name', 'Voor wie', f.for_name, 'maxlength="40" placeholder="bijv. Opa"') : ''}${field('l-title', 'Naam', f.title, 'maxlength="60" placeholder="bijv. Verjaardag"')}</div>`
    + sec('Wie mag deze lijst zien?', seg(opts, f.visibility, 'vis'), W.VIS_ABOUT[f.visibility] + (l && l.visibility === 'public' && f.visibility !== 'public' ? ' De link die je deelde, werkt straks niet meer.' : ''))
    + (l ? sec('', `<div class="grp">${l.visibility === 'public' && f.visibility === 'public' ? '<button class="cell tint" data-a="newlink"><span class="tx"><span class="tt">Maak een nieuwe link</span><span class="st">De oude link werkt dan niet meer</span></span></button>' : ''}<button class="cell red" data-a="dellist">Verwijder deze lijst</button></div>`) : '') + '</main>';
}
function vItem() {
  const d = ui.draft, own = listOf(d.list_id), to = own ? data.lists.filter(l => W.sameOwner(l, own)) : [];
  return navBar('<button class="nb" data-a="cancel">Annuleer</button>', '', '<button class="nb" data-a="save" style="font-weight:600">Bewaar</button>') + '<main>' + lt('Wens')
    + `<div class="grp">${field('f-title', 'Wat', d.title, 'maxlength="100"')}${field('f-price', 'Prijs', d.price, 'inputmode="decimal" placeholder="ongeveer"')}${field('f-url', 'Link', d.url, 'inputmode="url" autocapitalize="off" maxlength="1000" placeholder="plak een link"')}
    <label class="cell field"><span class="fl">Voor</span><select id="f-occ">${W.OCCASIONS.map(([v, l]) => `<option value="${v}" ${d.occasion === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    ${to.length > 1 ? `<label class="cell field"><span class="fl">Lijst</span><select id="f-list">${to.map(l => `<option value="${esc(l.id)}" ${l.id === d.list_id ? 'selected' : ''}>${esc(l.title)}</option>`).join('')}</select></label>` : ''}
    ${field('f-note', 'Notitie', d.note, 'maxlength="300" placeholder="maat, kleur…"')}</div>
    ${sec('', `<div class="grp"><button class="cell tint" data-a="got" data-id="${esc(d.id)}"><span class="tx"><span class="tt">Gekregen</span><span class="st">Weg van de lijst, blijft bewaard bij Gekregen</span></span></button><button class="cell red" data-a="del">Verwijder deze wens</button></div>`)}</main>`;
}
function vHistory() {
  return navBar(backTo('home', 'Lijsten')) + '<main>' + lt('Gekregen') + `<div class="grp">${W.received(data.wishes, me.userId).map(w => `<div class="cell"><span class="tx"><span class="tt">${esc(w.title)}</span><span class="st">${new Date(w.received_at).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' })}</span></span><button class="link" data-a="ungot" data-id="${esc(w.id)}">Terug</button></div>`).join('') || '<div class="cell"><span class="tx muted">Nog niets.</span></div>'}</div></main>`;
}
const vSettings = () => navBar(backTo('home', 'Lijsten'), 'Instellingen') + '<main>' + lt('Instellingen', 'Verlanglijstje') + SET.section(sec) + '</main>';

const VIEWS = { home: vHome, list: vList, edit: vEdit, item: vItem, history: vHistory, settings: vSettings };
const render = () => { const n = val('new'); S.mount(VIEWS[ui.view]); if (n && S.$('#new')) S.$('#new').value = n; };
function go(view, extra) {
  Object.assign(ui, { view }, extra);
  if (view === 'home') ui.occ = '';
  S.mount(VIEWS[ui.view]); window.scrollTo(0, 0);
}
// Terug naar de lijst waar de wens op staat
const home = () => go('list', { draft: null });
async function save() {
  const title = val('f-title').trim(), price = W.parsePrice(val('f-price')), url = W.cleanUrl(val('f-url'));
  if (!title) throw new Error('Wat wil je hebben?');
  if (Number.isNaN(price)) throw new Error('Vul de prijs in als 29,95 of laat hem leeg.');
  if (url === null) throw new Error('Dat is geen link. Kopieer het adres uit je browser.');
  await patch(ui.draft.id, { title, price_cents: price, url, occasion: val('f-occ'), note: val('f-note').trim(), ...(val('f-list') ? { list_id: val('f-list') } : {}) });
  home(); toast('Bewaard.');
}

document.addEventListener('submit', ev => { ev.preventDefault(); if (ev.target.dataset.f === 'add') { const i = S.$('#new'), t = i.value; if (t.trim()) run(null, async () => { i.value = ''; try { await add(t); } catch (e) { const n = S.$('#new'); if (n) n.value = t; throw e; } }); } });
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-a]'); if (!el || el.disabled) return;
  const id = el.dataset.id;
  switch (el.dataset.a) {
    case 'go': go(el.dataset.v, { draft: null }); break;
    case 'feature': run(el, () => SET.setFeature(el.dataset.f, el.dataset.v)); break;
    case 'toastact': S.toastAct(); break;
    case 'occ': ui.occ = el.dataset.v; render(); break;
    case 'list': go('list', { id, occ: '' }); break;
    case 'newlist': go('edit', { form: blank(!!el.dataset.named), id: '' }); { const i = S.$('#l-name') || S.$('#l-title'); if (i) i.focus(); } break;
    case 'editlist': { const l = listOf(ui.id); if (l) go('edit', { form: { ...l, named: !l.user_id } }); break; }
    case 'vis': readForm().visibility = el.dataset.v; render(); break;
    case 'cancellist': go(ui.form.id ? 'list' : 'home', { form: null }); break;
    case 'savelist': run(el, saveList); break;
    case 'newlink': if (confirm('Een nieuwe link maken? Wie de oude link heeft, kan er dan niet meer bij.')) run(el, newLink); break;
    case 'dellist': if (confirm('Deze lijst met alle wensen verwijderen?')) run(el, delList); break;
    case 'sharelink': run(el, shareLink); break;
    case 'copylink': run(el, copyLink); break;
    case 'item': { const w = wish(id); if (w) go('item', { draft: { ...w, price: w.price_cents == null ? '' : W.fmtPrice(w.price_cents).slice(2) } }); break; }
    case 'cancel': home(); break;
    case 'save': run(el, save); break;
    case 'got': run(el, async () => { await gotIt(id); home(); }); break;
    case 'ungot': run(el, async () => { await patch(id, { received_at: null }); render(); toast('Staat weer op je lijst.'); }); break;
    case 'del': if (confirm('Deze wens verwijderen?')) run(el, async () => { await patch(ui.draft.id, { deleted: true }); home(); toast('Verwijderd.'); }); break;
    case 'claim': run(el, () => claim(id, true)); break;
    case 'unclaim': if (!el.dataset.guest || confirm('Weer vrijgeven? Doe dit alleen als iemand zich vergiste.')) run(el, () => claim(id, false)); break;
    case 'share': run(el, share); break;
  }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
addEventListener('online', load);
render(); load();

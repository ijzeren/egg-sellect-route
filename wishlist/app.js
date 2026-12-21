// Verlanglijstje — onthouden wat je wilt hebben voor je verjaardag of kerst.
//   - ieder gezinslid heeft één lijst en beheert alleen die; voor iemand zonder account kan iedereen een lijst bijhouden
//   - de anderen zien je lijst en kunnen "Ik koop dit" kiezen. Dat zie jij zelf nooit: de database geeft het niet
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
const MINE = me ? `u:${me.userId}` : '';

// data = { wishes, claims [{ wish_id, user_id }] (nooit van je eigen wensen), members }
let data = Object.assign({ wishes: [], claims: [], members: [] }, (FAMILY && storage.get(APP, DKEY)) || {});
let ui = { view: 'list', key: MINE, occ: '', draft: null, extra: null };
let loading = false, offline = false;
const persist = () => storage.set(APP, DKEY, data);
const wish = id => data.wishes.find(w => w.id === id);
const claimOf = id => data.claims.find(c => c.wish_id === id);
const nameOf = id => { const m = data.members.find(x => x.user_id === id); return (m && m.name) || 'iemand'; };
const lists = () => { const l = W.others(data.wishes, data.members, me.userId); return ui.extra && !l.some(x => x.key === ui.extra.key) ? l.concat(ui.extra) : l; };
const canEdit = key => key === MINE || key.startsWith('n:');

async function load() {
  if (loading || S.gate()) return;
  loading = true;
  try {
    const [wishes, claims, members] = await Promise.all([
      api(`/rest/v1/wishes?team_id=eq.${FAMILY}&deleted=is.false&select=*&order=created_at.desc&limit=1000`),
      api(`/rest/v1/wish_claims?team_id=eq.${FAMILY}&select=wish_id,user_id&limit=1000`),
      api(`/rest/v1/team_members?team_id=eq.${FAMILY}&select=user_id,name&order=joined_at`),
      SET.load(),
    ]);
    data = { wishes: wishes || [], claims: claims || [], members: members || [] };
    persist(); offline = false;
  } catch (e) {
    offline = e instanceof TypeError || !navigator.onLine;
    if (!offline) toast(S.text(e), 'err');
  } finally { loading = false; }
  if (ui.view !== 'item' && !typing() && !S.busy()) render();
}
function keep(row) {
  data.wishes = data.wishes.filter(w => w.id !== row.id);
  if (!row.deleted) data.wishes.push(row);
  persist();
}
const REP = { Prefer: 'return=representation' };
async function patch(id, body) { need(); const rows = await api(`/rest/v1/wishes?id=eq.${id}`, { method: 'PATCH', headers: REP, body }); if (!rows.length) throw new Error('Deze wens is er niet meer.'); keep(rows[0]); return rows[0]; }

async function add(title) {
  need();
  const t = title.trim(); if (!t) return;
  const l = lists().find(x => x.key === ui.key);
  const owner = ui.key === MINE ? { user_id: me.userId } : { user_id: null, for_name: l.name };
  const [row] = await api('/rest/v1/wishes', { method: 'POST', headers: REP, body: { team_id: FAMILY, ...owner, title: t, occasion: ui.occ } });
  keep(row); render(); const i = S.$('#new'); if (i) i.focus();
}
async function gotIt(id) {
  const w = await patch(id, { received_at: new Date().toISOString() });
  go(ui.view === 'item' ? 'list' : ui.view, { draft: null });
  toast(`${w.title}: gekregen!`, '', { label: 'Ongedaan', fn: async () => { await patch(id, { received_at: null }); render(); } });
}
async function claim(id, on) {
  need();
  if (on) {
    try { await api('/rest/v1/wish_claims', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: { wish_id: id, team_id: FAMILY, user_id: me.userId } }); }
    catch (e) { if (e.status === 409) { await load(); throw new Error('Iemand anders was je net voor.'); } throw e; }
    data.claims.push({ wish_id: id, user_id: me.userId });
  } else {
    await api(`/rest/v1/wish_claims?wish_id=eq.${id}&user_id=eq.${me.userId}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    data.claims = data.claims.filter(c => c.wish_id !== id);
  }
  persist(); render();
  toast(on ? 'Jij koopt dit. De anderen zien dat het geregeld is.' : 'Weer vrij voor de anderen.');
}
async function share() {
  const list = W.openList(data.wishes, ui.key, ui.occ), name = ui.key === MINE ? me.memberName : lists().find(l => l.key === ui.key).name;
  const text = W.shareText(name, list);
  if (navigator.share) { try { await navigator.share({ text }); } catch (e) { if (e.name !== 'AbortError') throw e; } }
  else { await navigator.clipboard.writeText(text); toast('Gekopieerd. Plak het in een bericht.'); }
}

/* ---------- scherm ---------- */
const sub = w => [w.price_cents != null ? W.fmtPrice(w.price_cents) : '', W.occasionLabel(w.occasion), w.note].filter(Boolean).map(esc).join(' · ');
const link = w => w.url ? `<a class="link" href="${esc(w.url)}" target="_blank" rel="noopener noreferrer">Bekijk bij ${esc(W.host(w.url))}</a>` : '';
function claimPart(w) {
  if (!feat('claims') || w.user_id === me.userId) return '';
  const c = claimOf(w.id);
  if (!c) return `<button class="btn gray small-btn" data-a="claim" data-id="${esc(w.id)}">Ik koop dit</button>`;
  return c.user_id === me.userId ? `<span class="st claimed">✓ Jij koopt dit</span><button class="link" data-a="unclaim" data-id="${esc(w.id)}">Toch niet</button>` : `<span class="st claimed">✓ Geregeld door ${esc(nameOf(c.user_id))}</span>`;
}
function cell(w, edit) {
  const s = sub(w), extra = [link(w), claimPart(w)].filter(Boolean).join('');
  const tx = `<span class="tt">${esc(w.title)}</span>${s ? `<span class="st">${s}</span>` : ''}`;
  return `<div class="cell item">${edit ? `<button class="check" data-a="got" data-id="${esc(w.id)}" role="checkbox" aria-checked="false" aria-label="${esc(w.title)} gekregen"></button>` : ''}
    <div class="tx">${edit ? `<button class="tx" style="width:100%" data-a="item" data-id="${esc(w.id)}">${tx}</button>` : tx}${extra ? `<div class="links">${extra}</div>` : ''}</div></div>`;
}
const occSeg = key => W.openList(data.wishes, key).some(w => w.occasion) || ui.occ ? `<div style="margin:0 0 12px">${seg([['', 'Alles'], ['birthday', 'Verjaardag'], ['xmas', 'Kerst']], ui.occ, 'occ')}</div>` : '';
function listBody(key, name) {
  const edit = canEdit(key), list = W.openList(data.wishes, key, ui.occ);
  let h = edit ? `<form class="add" data-f="add"><input id="new" maxlength="100" placeholder="${key === MINE ? 'Ik wil graag…' : `${esc(name)} wil graag…`}" aria-label="Nieuwe wens" autocomplete="off" enterkeyhint="done"><button class="btn" type="submit" aria-label="Zet op de lijst">＋</button></form>` : '';
  h += occSeg(key);
  h += list.length ? `<div class="grp">${list.map(w => cell(w, edit)).join('')}</div>`
    : `<div class="card"><p class="muted">${ui.occ ? 'Niets voor deze gelegenheid.' : key === MINE ? 'Zie je iets wat je wilt hebben? Typ het hierboven en tik op ＋. Een link, prijs of notitie kan later.' : `${esc(name)} heeft nog niets op de lijst.`}</p></div>`;
  if (edit && list.length) h += `<p class="sec-f">Gekregen? Tik op het rondje. Tik op een wens voor een link, prijs of notitie.</p>`;
  if (list.length) h += `<div class="sec"><button class="btn gray" data-a="share">Deel deze lijst als bericht</button></div>`;
  return h;
}
function vList() {
  const got = W.received(data.wishes, MINE).length;
  let h = navBar(hubLink()) + '<main>' + lt('Verlanglijstje', 'Mijn lijst') + listBody(MINE, me.memberName);
  h += sec('Van de anderen', `<div class="grp">${lists().map(l => `<button class="cell" data-a="person" data-k="${esc(l.key)}"><span class="tx"><span class="tt">${esc(l.name)}</span></span><span class="tr">${l.count || 'leeg'}</span>${CHEV}</button>`).join('')}
    <button class="cell tint" data-a="newname"><span class="tx"><span class="tt">Lijst voor iemand zonder account</span></span></button></div>`,
    feat('claims') ? 'Koop je iets voor een ander? Kies daar <b>Ik koop dit</b>. Van wie de lijst is, ziet dat niet. Bij je eigen lijst zie jij het dus ook niet.' : '');
  h += sec('', `<div class="grp">${got ? `<button class="cell" data-a="go" data-v="history"><span class="tx"><span class="tt">Gekregen</span></span><span class="tr">${got}</span>${CHEV}</button>` : ''}
    <button class="cell" data-a="go" data-v="settings"><span class="tx"><span class="tt">Instellingen</span></span>${CHEV}</button></div>`, offline ? 'Geen verbinding: je ziet wat het laatst is opgehaald.' : '');
  return h + '</main>';
}
function vPerson() {
  const l = lists().find(x => x.key === ui.key); if (!l) { ui.view = 'list'; ui.key = MINE; return vList(); }
  return navBar(backTo('list', 'Mijn lijst')) + '<main>' + lt(esc(l.name), l.account ? 'Verlanglijstje' : 'Lijst zonder account') + listBody(l.key, l.name)
    + (l.account ? '' : `<p class="sec-f">Iedereen in het gezin met deze app kan deze lijst aanpassen${feat('claims') ? ' en ziet wie wat koopt. Kijkt degene zelf mee, dan is het geen verrassing meer' : ''}.</p>`) + '</main>';
}
function vItem() {
  const d = ui.draft;
  return navBar('<button class="nb" data-a="cancel">Annuleer</button>', '', '<button class="nb" data-a="save" style="font-weight:600">Bewaar</button>') + '<main>' + lt('Wens')
    + `<div class="grp">${field('f-title', 'Wat', d.title, 'maxlength="100"')}${field('f-price', 'Prijs', d.price, 'inputmode="decimal" placeholder="ongeveer"')}${field('f-url', 'Link', d.url, 'inputmode="url" autocapitalize="off" maxlength="1000" placeholder="plak een link"')}
    <label class="cell field"><span class="fl">Voor</span><select id="f-occ">${W.OCCASIONS.map(([v, l]) => `<option value="${v}" ${d.occasion === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    ${field('f-note', 'Notitie', d.note, 'maxlength="300" placeholder="maat, kleur…"')}</div>
    ${sec('', `<div class="grp"><button class="cell tint" data-a="got" data-id="${esc(d.id)}"><span class="tx"><span class="tt">Gekregen</span><span class="st">Weg van de lijst, blijft bewaard bij Gekregen</span></span></button><button class="cell red" data-a="del">Verwijder deze wens</button></div>`)}</main>`;
}
function vHistory() {
  return navBar(backTo('list', 'Mijn lijst')) + '<main>' + lt('Gekregen') + `<div class="grp">${W.received(data.wishes, MINE).map(w => `<div class="cell"><span class="tx"><span class="tt">${esc(w.title)}</span><span class="st">${new Date(w.received_at).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' })}</span></span><button class="link" data-a="ungot" data-id="${esc(w.id)}">Terug</button></div>`).join('') || '<div class="cell"><span class="tx muted">Nog niets.</span></div>'}</div></main>`;
}
const vSettings = () => navBar(backTo('list', 'Mijn lijst'), 'Instellingen') + '<main>' + lt('Instellingen', 'Verlanglijstje') + SET.section(sec) + '</main>';

const VIEWS = { list: vList, person: vPerson, item: vItem, history: vHistory, settings: vSettings };
const render = () => { const n = val('new'); S.mount(VIEWS[ui.view]); if (n && S.$('#new')) S.$('#new').value = n; };
function go(view, extra) {
  Object.assign(ui, { view }, extra);
  if (view === 'list') { if (ui.key !== MINE) ui.occ = ''; ui.key = MINE; }
  S.mount(VIEWS[ui.view]); window.scrollTo(0, 0);
}
// Terug naar de lijst waar de wens op staat
const home = () => go(ui.key === MINE ? 'list' : 'person', { draft: null });
async function save() {
  const title = val('f-title').trim(), price = W.parsePrice(val('f-price')), url = W.cleanUrl(val('f-url'));
  if (!title) throw new Error('Wat wil je hebben?');
  if (Number.isNaN(price)) throw new Error('Vul de prijs in als 29,95 of laat hem leeg.');
  if (url === null) throw new Error('Dat is geen link. Kopieer het adres uit je browser.');
  await patch(ui.draft.id, { title, price_cents: price, url, occasion: val('f-occ'), note: val('f-note').trim() });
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
    case 'person': go('person', { key: el.dataset.k, occ: '' }); break;
    case 'newname': { const n = (prompt('Voor wie is de lijst?') || '').trim().slice(0, 40); if (n) go('person', { key: `n:${n.toLowerCase()}`, occ: '', extra: { key: `n:${n.toLowerCase()}`, name: n, account: false, count: 0 } }); break; }
    case 'item': { const w = wish(id); if (w) go('item', { draft: { ...w, price: w.price_cents == null ? '' : W.fmtPrice(w.price_cents).slice(2) } }); break; }
    case 'cancel': home(); break;
    case 'save': run(el, save); break;
    case 'got': run(el, async () => { await gotIt(id); home(); }); break;
    case 'ungot': run(el, async () => { await patch(id, { received_at: null }); render(); toast('Staat weer op je lijst.'); }); break;
    case 'del': if (confirm('Deze wens verwijderen?')) run(el, async () => { await patch(ui.draft.id, { deleted: true }); home(); toast('Verwijderd.'); }); break;
    case 'claim': run(el, () => claim(id, true)); break;
    case 'unclaim': run(el, () => claim(id, false)); break;
    case 'share': run(el, share); break;
  }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
addEventListener('online', load);
render(); load();

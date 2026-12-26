// Brawl Stars-vergelijker — welke knokker heeft de meeste kans om te winnen, per speltype en per speler.
//   - brawl_players: wie er speelt en welke knokkers die heeft (per gezin); vanzelf met een spelerstag of zelf aangevinkt
//   - knokkers, winstkansen en wat er nu te spelen is: van de server (Edge Function brawl); rekenen: plan.js
import { storage, api, esc } from '../shared/family.js';
import { appSettings } from '../shared/app-settings.js';
import { shell, navBar, hubLink, backTo, lt, sec, field, toggle, val, typing, need, CHEV } from '../shared/shell.js';
import * as B from './plan.js';

const APP = 'brawl', NAME = 'Brawl Stars-vergelijker';
const S = shell(APP, NAME);
const { me, FAMILY, toast, run } = S;
const SET = appSettings(APP, () => { if (!typing()) render(); });
const feat = id => SET.feat(id);
const DKEY = `${FAMILY}:data`;
let data = Object.assign({ players: [], members: [], brawlers: [], stats: {}, info: {} }, (FAMILY && storage.get(APP, DKEY)) || {});
let ui = { view: 'home', who: storage.get(APP, `${FAMILY}:who`), mode: null, id: null, player: null, from: 'home', q: '', strong: storage.get(APP, 'strong', true), more: false, before: null, owned: null };
let loading = false, offline = false, loaded = false, writes = 0;
const persist = () => storage.set(APP, DKEY, data);
const REP = { Prefer: 'return=representation' };
const STALE = 6 * 3600e3; // gekoppelde spelers zo vaak opnieuw ophalen

async function load() {
  if (loading || S.gate()) return;
  loading = true; const w = writes; let same = false;
  try {
    const [players, members, brawlers, stats, info] = await Promise.all([
      api(`/rest/v1/brawl_players?team_id=eq.${FAMILY}&deleted=is.false&select=*&order=created_at`),
      api(`/rest/v1/team_members?team_id=eq.${FAMILY}&select=user_id,name&order=joined_at`),
      api('/rest/v1/brawl_brawlers?select=id,name,class,rarity,image&order=name'),
      api('/rest/v1/rpc/brawl_rates', { method: 'POST', body: {} }),
      api('/rest/v1/brawl_state?key=eq.public&select=value'),
      SET.load(),
    ]);
    loaded = true;
    if (w !== writes) return;
    const next = { players: players || [], members: members || [], brawlers: brawlers || [], stats: stats || {}, info: (info && info[0] && info[0].value) || {} };
    same = JSON.stringify(next) === JSON.stringify(data) && !offline; // niets nieuws: niet opnieuw tekenen onder je vinger
    data = next; persist(); offline = false;
  } catch (e) {
    offline = e instanceof TypeError || !navigator.onLine;
    if (!offline) toast(S.text(e), 'err');
  } finally { loading = false; }
  if (!same && !['add', 'link', 'owned'].includes(ui.view) && !typing() && !S.busy()) render();
  refresh();
}
// Gekoppelde spelers van langer dan 6 uur geleden op de achtergrond bijwerken; lukt het niet, dan blijft de oude lijst staan.
let refreshed = 0;
async function refresh() {
  if (offline || !data.info.connected || !feat('sync') || Date.now() - refreshed < 6e5) return;
  refreshed = Date.now();
  for (const p of data.players.filter(x => x.tag && !(Date.now() - Date.parse(x.synced_at) < STALE))) try { await sync(p.id); } catch (e) { return; }
  if (!['add', 'link', 'owned'].includes(ui.view) && !typing() && !S.busy()) render();
}
const keep = row => { writes++; data.players = row.deleted ? data.players.filter(p => p.id !== row.id) : data.players.some(p => p.id === row.id) ? data.players.map(p => p.id === row.id ? row : p) : data.players.concat(row); persist(); return row; };
async function sync(id, tag) { writes++; const r = await api('/functions/v1/brawl', { method: 'POST', body: { mode: 'sync', team: FAMILY, player: id, ...(tag ? { tag } : {}) } }); return keep(r.player); }
async function patch(id, body) {
  need(); writes++;
  const rows = await api(`/rest/v1/brawl_players?id=eq.${id}`, { method: 'PATCH', headers: REP, body });
  if (!rows.length) throw new Error('Deze speler is er niet meer.');
  return keep(rows[0]);
}
async function addPlayer(name, user_id) {
  need(); const n = name.trim();
  if (!n) throw new Error('Vul een naam in.');
  if (data.players.some(p => p.name.trim().toLowerCase() === n.toLowerCase())) throw new Error(`${n} staat er al.`);
  writes++;
  const [row] = await api('/rest/v1/brawl_players', { method: 'POST', headers: REP, body: { team_id: FAMILY, name: n.slice(0, 30), user_id: user_id || null } });
  keep(row); setWho(row.id); go('player', { player: row.id });
}
// Aangevinkte knokkers bewaren op de nieuwste versie van de server, zodat twee telefoons elkaars vinkjes niet wissen.
async function saveOwned() {
  need();
  for (let i = 0; i < 4; i++) {
    const [p] = await api(`/rest/v1/brawl_players?id=eq.${ui.player}&deleted=is.false&select=*`);
    if (!p) throw new Error('Deze speler is er niet meer.');
    writes++;
    const rows = await api(`/rest/v1/brawl_players?id=eq.${p.id}&updated_at=eq.${encodeURIComponent(p.updated_at)}`, { method: 'PATCH', headers: REP, body: { brawlers: B.applyOwned(p.brawlers, ui.before, ui.owned) } });
    if (rows.length) { keep(rows[0]); go('player', { before: null, owned: null }); toast('Bewaard.'); return; }
  }
  throw new Error('Er werd tegelijk iets anders bewaard. Probeer het nog een keer.');
}

/* ---------- bouwstenen ---------- */
const player = id => data.players.find(p => p.id === id);
const setWho = id => { ui.who = id; storage.set(APP, `${FAMILY}:who`, id); };
// Voor wie kijken we: gekozen speler, anders jezelf, anders de eerste. 'all' = iedereen.
const who = () => ui.who === 'all' && data.players.length > 1 ? null : player(ui.who) || data.players.find(p => p.user_id === me.userId) || data.players[0] || null;
const brawler = id => data.brawlers.find(b => b.id === id) || { id, name: 'Nieuwe knokker', class: '', rarity: '', image: '' };
const face = b => `<span class="face" aria-hidden="true">${esc(b.name[0])}${b.image ? `<img src="${esc(b.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}</span>`;
const plural = (n, a, b) => `${n.toLocaleString('nl-NL')} ${n === 1 ? a : b}`;
const names = l => new Intl.ListFormat('nl').format(l);
const lvl = (p, id) => { const l = B.level(p, id); return l ? `niveau ${l}` : ''; };
const link = (v, text, sub, attrs = '') => `<button class="cell" data-a="go" data-v="${v}" ${attrs}><span class="tx"><span class="tt">${text}</span>${sub ? `<span class="st">${sub}</span>` : ''}</span>${CHEV}</button>`;
const people = () => data.players.length ? `<div class="chips" role="group" aria-label="Voor wie">${data.players.map(p => `<button class="chip" data-a="who" data-v="${p.id}" aria-pressed="${who() === p}">${esc(p.name)}</button>`).join('')}${data.players.length > 1 ? `<button class="chip" data-a="who" data-v="all" aria-pressed="${!who()}">Iedereen</button>` : ''}</div>` : '';
const strongRow = () => `<div class="grp"><div class="cell"><span class="tx"><span class="tt">Alleen sterke knokkers</span><span class="st">Verbergt knokkers die 3 of meer niveaus lager zijn dan je sterkste</span></span>${toggle(ui.strong, 'strong', 'Alleen sterke knokkers')}</div></div>`;
const hasLevels = p => !!p && Object.values(p.brawlers).some(l => l > 0);
const row = (r, i, sub) => { const b = brawler(r.id); return `<button class="cell" data-a="brawler" data-id="${r.id}"><span class="rank">${i + 1}</span>${face(b)}<span class="tx"><span class="tt">${esc(b.name)}</span>${sub ? `<span class="st">${sub}</span>` : ''}</span><span class="rate">${B.pct(r.rate)}</span></button>`; };
const top3 = (list, p) => `<div class="top3">${list.slice(0, 3).map((r, i) => { const b = brawler(r.id); return `<button data-a="brawler" data-id="${r.id}">${face(b)}<b>${['🥇', '🥈', '🥉'][i]} ${esc(b.name)}</b><span class="big">${B.pct(r.rate)}</span><small>${lvl(p, r.id) || '&nbsp;'}</small></button>`; }).join('')}</div>`;
const when = t => t ? new Date(t).toLocaleString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
function noStats() {
  if (!loaded && !offline) return '<div class="card"><p class="muted">Even ophalen…</p></div>';
  return `<div class="card"><h2>Nog geen winstkansen</h2><p class="muted">${data.info.connected ? 'De app is net begonnen met potjes tellen. Kijk over een paar uur nog eens.' : 'De koppeling met Brawl Stars staat nog niet aan. Je kunt wel alvast invullen wie welke knokkers heeft.'}</p></div>`;
}

/* ---------- schermen ---------- */
function vHome() {
  const p = who(), list = B.modes(data.stats, feat('rotation') ? data.info.rotation : []);
  let h = navBar(hubLink()) + '<main>' + lt(NAME, esc(me.teamName));
  h += data.players.length ? people() : `<div class="card"><h2>Wie speelt er?</h2><p class="muted">Voeg een speler toe. Dan laat de app zien welke eigen knokker de meeste kans heeft om te winnen.</p><div class="sec"><button class="btn" data-a="go" data-v="add">Speler toevoegen</button></div></div>`;
  if (p && !B.count(p)) h += `<div class="sec"><div class="card"><h2>Welke knokkers heeft ${esc(p.name)}?</h2><p class="muted">Dat is nog niet ingevuld.</p><div class="sec"><button class="btn" data-a="player" data-id="${p.id}">Knokkers invullen</button></div></div></div>`;
  const cell = m => { const r = (p && B.count(p) ? B.picks(data.stats, m.id, p, ui.strong) : B.rates(data.stats, m.id))[0], b = r && brawler(r.id);
    return `<button class="cell" data-a="mode" data-m="${esc(m.id)}"><span class="ico" aria-hidden="true">${m.icon}</span><span class="tx"><span class="tt">${esc(m.name)}</span><span class="st">${m.maps.length ? `${esc(m.maps.join(', '))}<br>` : ''}${b ? `Kies <b>${esc(b.name)}</b> · ${B.pct(r.rate)}` : 'Nog geen geschikte knokker'}</span></span>${b ? face(b) : ''}${CHEV}</button>`; };
  const now = list.filter(m => m.now), rest = list.filter(m => !m.now);
  if (!list.length) h += sec('Welk spel ga je spelen?', noStats());
  if (now.length) h += sec('Nu te spelen', `<div class="grp">${now.map(cell).join('')}</div>`);
  if (rest.length) h += sec(now.length ? 'Andere speltypes' : 'Welk spel ga je spelen?', `<div class="grp">${rest.map(cell).join('')}</div>`);
  if (list.length) h += `<p class="sec-f">${p && B.count(p) ? `De beste knokker van ${esc(p.name)} per speltype.` : 'De beste van alle knokkers per speltype.'} Winstkansen bijgewerkt: ${when(data.info.stats_at)}. <a href="../?article=brawl-vergelijker">Hoe werkt het?</a></p>`;
  h += sec('', `<div class="grp">${link('brawlers', 'Alle knokkers', data.brawlers.length ? `${data.brawlers.length} knokkers, met hun beste speltype` : '')}${link('players', 'Spelers', data.players.map(x => `${esc(x.name)} ${B.count(x)}`).join(' · '))}${link('settings', 'Instellingen')}</div>`, offline ? 'Geen verbinding: je ziet wat het laatst is opgehaald.' : '');
  return h + '<p class="sec-f">Deze app is niet van Supercell en wordt niet door Supercell gesteund.</p></main>';
}
function vMode() {
  const m = B.modes(data.stats, data.info.rotation).find(x => x.id === ui.mode); if (!m) { ui.view = 'home'; return vHome(); }
  const p = who(), all = B.rates(data.stats, m.id), text = B.winText(m.id);
  let h = navBar(backTo('home', 'Speltypes')) + '<main>' + lt(`${m.icon} ${esc(m.name)}`, m.maps.length && feat('rotation') ? `Nu op ${esc(m.maps.join(', '))}` : `Wie heeft de meeste ${text}?`) + people();
  if (!p) {
    // Iedereen: per speler de beste drie, daarna alle knokkers met wie ze heeft
    for (const x of data.players) { const l = B.picks(data.stats, m.id, x, ui.strong); h += sec(esc(x.name), l.length ? top3(l, x) : '<div class="card" style="margin:0"><p class="muted">Nog geen geschikte knokker.</p></div>'); }
  } else {
    const l = B.picks(data.stats, m.id, p, ui.strong), miss = feat('missing') ? B.missing(data.stats, m.id, p) : [];
    h += sec(`Beste keuze voor ${esc(p.name)}`, l.length ? top3(l, p) : `<div class="card" style="margin:0"><p class="muted">${B.count(p) ? 'Nog geen geschikte knokker.' : `Vul eerst in welke knokkers ${esc(p.name)} heeft.`}</p></div>`);
    if (hasLevels(p)) h += sec('', strongRow());
    if (l.length > 3) h += sec('Daarna', `<div class="grp">${l.slice(3, ui.more ? undefined : 10).map((r, i) => row(r, i + 3, lvl(p, r.id))).join('')}${!ui.more && l.length > 10 ? `<button class="cell tint center" data-a="more">Toon alle ${l.length}</button>` : ''}</div>`);
    if (miss.length) h += sec('Sterk, maar nog niet in bezit', `<div class="grp">${miss.map((r, i) => row(r, i, esc(brawler(r.id).rarity))).join('')}</div>`, `Deze knokkers doen het hier beter dan de beste van ${esc(p.name)}.`);
  }
  if (!p || !B.count(p)) h += sec('Alle knokkers', `<div class="grp">${all.slice(0, ui.more ? undefined : 10).map((r, i) => row(r, i, esc(owners(r.id)))).join('')}${!ui.more && all.length > 10 ? `<button class="cell tint center" data-a="more">Toon alle ${all.length}</button>` : ''}</div>`);
  return h + `<p class="sec-f">Het percentage is de ${text}, geteld in potjes van topspelers uit de laatste 14 dagen. Twee procent verschil of minder is ongeveer gelijk.</p></main>`;
}
const owners = id => { const l = data.players.filter(p => B.owns(p, id)).map(p => p.name); return l.length ? names(l) : ''; };
const found = () => { const q = ui.q.trim().toLowerCase(); return data.brawlers.filter(b => !q || b.name.toLowerCase().includes(q)); };
const search = () => `<div class="add search"><input id="q" type="search" value="${esc(ui.q)}" placeholder="Zoek een knokker" aria-label="Zoek een knokker" autocomplete="off" enterkeyhint="search"></div>`;
const empty = () => `<div class="card"><p class="muted">${ui.q.trim() ? 'Geen knokker gevonden.' : 'De lijst met knokkers is nog niet opgehaald.'}</p></div>`;
const brawlerList = () => { const l = found(); return l.length ? `<div class="grp">${l.map(b => { const t = B.byMode(data.stats, b.id)[0], o = owners(b.id); return `<button class="cell" data-a="brawler" data-id="${b.id}">${face(b)}<span class="tx"><span class="tt">${esc(b.name)}</span><span class="st">${[t ? `Goed in ${esc(t.mode.name)}` : esc(b.class), esc(o)].filter(Boolean).join(' · ')}</span></span>${CHEV}</button>`; }).join('')}</div>` : empty(); };
const vBrawlers = () => navBar(backTo('home', 'Speltypes')) + '<main>' + lt('Alle knokkers', data.info.brawlers_at ? `Bijgewerkt: ${when(data.info.brawlers_at)}` : '') + search() + `<div id="list">${brawlerList()}</div></main>`;
function vBrawler() {
  const b = brawler(ui.id), l = B.byMode(data.stats, b.id, data.info.rotation), max = Math.max(...l.map(x => x.rate), .01);
  return navBar(`<button class="nb" data-a="back">Terug</button>`) + '<main>' + lt(esc(b.name), esc([b.class, b.rarity].filter(Boolean).join(' · ')))
    + sec('Waar is deze knokker goed in?', l.length ? `<div class="grp">${l.map(x => `<button class="cell" data-a="mode" data-m="${esc(x.mode.id)}"><span class="ico" aria-hidden="true">${x.mode.icon}</span><span class="tx"><span class="tt">${esc(x.mode.name)}</span><span class="st">Nummer ${x.place} van ${x.of} · ${plural(x.games, 'potje', 'potjes')}</span><span class="bar"><i style="width:${Math.round(x.rate / max * 100)}%"></i></span></span><span class="rate">${B.pct(x.rate)}</span></button>`).join('')}</div>`
      : Object.keys(data.stats).length ? '<div class="card" style="margin:0"><p class="muted">Deze knokker is nog te weinig gespeeld om iets te zeggen.</p></div>' : noStats(), l.length ? 'Het speltype waarin deze knokker het hoogst staat, staat bovenaan.' : '')
    + (data.players.length ? sec('Wie heeft deze knokker?', `<div class="grp">${data.players.map(p => `<div class="cell"><span class="tx"><span class="tt">${esc(p.name)}</span></span><span class="tr">${B.owns(p, b.id) ? lvl(p, b.id) || 'Ja' : 'Nee'}</span></div>`).join('')}</div>`) : '') + '</main>';
}
const vPlayers = () => navBar(backTo('home', 'Speltypes')) + '<main>' + lt('Spelers') + (data.players.length ? `<div class="grp">${data.players.map(p => `<button class="cell" data-a="player" data-id="${p.id}"><span class="tx"><span class="tt">${esc(p.name)}</span><span class="st">${plural(B.count(p), 'knokker', 'knokkers')}${p.tag ? ` · gekoppeld met #${esc(p.tag)}` : ''}</span></span>${CHEV}</button>`).join('')}</div>` : '') + '<div class="sec"><button class="btn" data-a="go" data-v="add">Speler toevoegen</button></div></main>';
function vAdd() {
  const left = data.members.filter(m => !data.players.some(p => p.user_id === m.user_id));
  return navBar(backTo(data.players.length ? 'players' : 'home', data.players.length ? 'Spelers' : 'Terug')) + '<main>' + lt('Speler toevoegen')
    + (left.length ? sec('Uit het gezin', `<div class="chips">${left.map(m => `<button class="chip" data-a="member" data-id="${esc(m.user_id)}">${esc(m.name || 'Gezinslid')}</button>`).join('')}</div>`) : '')
    + sec('Iemand anders', '<form class="add" data-f="add"><input id="name" maxlength="30" placeholder="Naam" aria-label="Naam" autocomplete="off" autocapitalize="words" enterkeyhint="done"><button class="btn" type="submit" aria-label="Toevoegen">＋</button></form>', 'Handig voor een kind zonder account.') + '</main>';
}
function vPlayer() {
  const p = player(ui.player); if (!p) { ui.view = 'players'; return vPlayers(); }
  const top = Object.keys(p.brawlers).map(id => ({ b: brawler(+id), l: B.level(p, id) })).sort((a, b) => b.l - a.l || a.b.name.localeCompare(b.b.name, 'nl'));
  let h = navBar(backTo('players', 'Spelers')) + '<main>' + lt(esc(p.name), plural(B.count(p), 'knokker', 'knokkers'));
  if (p.tag && feat('sync')) h += sec('Koppeling', `<div class="grp"><div class="cell"><span class="tx"><span class="tt">${esc(p.tag_name || p.name)} · #${esc(p.tag)}</span><span class="st">Bijgewerkt: ${when(p.synced_at)}</span></span></div><button class="cell tint" data-a="sync">Nu bijwerken</button><button class="cell tint" data-a="link">Andere spelerstag</button><button class="cell red" data-a="unlink">Ontkoppelen</button></div>`, 'Nieuwe knokkers en niveaus komen er vanzelf bij als je de app opent.');
  else h += sec('', `<div class="grp">${feat('sync') ? '<button class="cell" data-a="link"><span class="tx"><span class="tt">Ophalen met spelerstag</span><span class="st">Alle knokkers en niveaus in één keer</span></span>' + CHEV + '</button>' : ''}<button class="cell" data-a="edit"><span class="tx"><span class="tt">Zelf aanvinken</span><span class="st">Zonder niveaus</span></span>${CHEV}</button></div>`);
  if (top.length) h += sec('Knokkers', `<div class="grp">${top.map(({ b, l }) => `<button class="cell" data-a="brawler" data-id="${b.id}">${face(b)}<span class="tx"><span class="tt">${esc(b.name)}</span></span><span class="tr">${l ? `niveau ${l}` : ''}</span></button>`).join('')}</div>`);
  return h + '<div class="sec"><button class="btn danger" data-a="del">Verwijder deze speler</button></div></main>';
}
const vLink = () => { const p = player(ui.player); return navBar(backTo('player', 'Terug')) + '<main>' + lt('Spelerstag', esc(p.name)) + `<form data-f="link"><div class="grp">${field('tag', 'Spelerstag', p.tag ? '#' + p.tag : '', 'maxlength="20" placeholder="#ABC123" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="done"')}</div><p class="sec-f">Open Brawl Stars en tik linksboven op je profiel. De tag staat onder je plaatje en begint met #. Er zit nooit een letter O in, alleen het cijfer 0.</p><div class="sec"><button class="btn big" type="submit">Knokkers ophalen</button></div></form>${data.info.connected ? '' : '<p class="sec-f">De koppeling met Brawl Stars staat misschien nog niet aan. Lukt het niet? Vink de knokkers dan zelf aan.</p>'}</main>`; };
const ownedGrid = () => { const l = found(); return l.length ? `<div class="pick">${l.map(b => `<button data-a="own" data-id="${b.id}" aria-pressed="${ui.owned.has(String(b.id))}">${face(b)}${esc(b.name)}</button>`).join('')}</div>` : empty(); };
const ownedCount = () => plural(ui.owned.size, 'knokker', 'knokkers');
const vOwned = () => navBar('<button class="nb" data-a="cancel">Annuleer</button>', '', '<button class="nb" data-a="saveowned" style="font-weight:600">Bewaar</button>') + '<main>' + lt(`Welke knokkers heeft ${esc(player(ui.player).name)}?`, `<span id="n">${ownedCount()}</span>`) + search() + `<div id="list">${ownedGrid()}</div><div class="sec"><button class="btn big" data-a="saveowned">Bewaar</button></div></main>`;
const vSettings = () => navBar(backTo('home', 'Terug'), 'Instellingen') + '<main>' + lt('Instellingen', NAME) + SET.section(sec) + '</main>';

const VIEWS = { home: vHome, mode: vMode, brawlers: vBrawlers, brawler: vBrawler, players: vPlayers, add: vAdd, player: vPlayer, link: vLink, owned: vOwned, settings: vSettings };
const VIEW_FEATURE = { link: 'sync' };
function render() {
  if (VIEW_FEATURE[ui.view] && !feat(VIEW_FEATURE[ui.view])) ui.view = 'player';
  if (['link', 'owned'].includes(ui.view) && !player(ui.player)) ui.view = 'players';
  S.mount(VIEWS[ui.view]);
}
function go(view, extra) { Object.assign(ui, { view, more: false, q: '' }, extra); render(); window.scrollTo(0, 0); }
// Plaatje niet te laden (geen verbinding): dan blijft de eerste letter staan
document.addEventListener('error', ev => { if (ev.target.matches && ev.target.matches('.face img')) ev.target.remove(); }, true);
const trail = []; // vanaf waar een knokker of speltype geopend is
const open = (view, extra) => { trail.push({ view: ui.view, mode: ui.mode, id: ui.id, q: ui.q, y: window.scrollY }); go(view, extra); };

document.addEventListener('submit', ev => {
  ev.preventDefault(); const btn = ev.target.querySelector('[type=submit]');
  if (ev.target.dataset.f === 'add') run(btn, () => addPlayer(val('name')));
  if (ev.target.dataset.f === 'link') run(btn, async () => {
    need(); const tag = val('tag').trim(); if (!tag) throw new Error('Vul de spelerstag in.');
    const p = await sync(ui.player, tag); go('player'); toast(`${plural(B.count(p), 'knokker', 'knokkers')} opgehaald van ${p.tag_name}.`);
  });
});
document.addEventListener('input', ev => { if (ev.target.id === 'q') { ui.q = ev.target.value; S.$('#list').innerHTML = ui.view === 'owned' ? ownedGrid() : brawlerList(); } });
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-a]'); if (!el || el.disabled) return;
  switch (el.dataset.a) {
    case 'go': trail.length = 0; go(el.dataset.v); break;
    case 'feature': run(el, () => SET.setFeature(el.dataset.f, el.dataset.v)); break;
    case 'toastact': S.toastAct(); break;
    case 'who': setWho(el.dataset.v); render(); break;
    case 'mode': go('mode', { mode: el.dataset.m }); break;
    case 'brawler': open('brawler', { id: +el.dataset.id }); break;
    case 'back': { const t = trail.pop() || { view: 'home' }; go(t.view, t); window.scrollTo(0, t.y || 0); break; }
    case 'more': { const y = window.scrollY; ui.more = true; render(); window.scrollTo(0, y); break; }
    case 'strong': { const y = window.scrollY; ui.strong = !ui.strong; storage.set(APP, 'strong', ui.strong); render(); window.scrollTo(0, y); break; }
    case 'player': go('player', { player: el.dataset.id }); break;
    case 'member': { const m = data.members.find(x => x.user_id === el.dataset.id); run(el, () => addPlayer(m.name || 'Gezinslid', m.user_id)); break; }
    case 'link': go('link'); break;
    case 'sync': run(el, async () => { need(); await sync(ui.player); render(); toast('Bijgewerkt.'); }); break;
    case 'unlink': if (confirm('Ontkoppelen? De knokkers blijven staan, maar worden niet meer vanzelf bijgewerkt.')) run(el, async () => { await patch(ui.player, { tag: null, tag_name: '', synced_at: null }); render(); toast('Ontkoppeld.'); }); break;
    case 'edit': { const ids = Object.keys(player(ui.player).brawlers); go('owned', { before: new Set(ids), owned: new Set(ids) }); break; }
    case 'own': { const id = el.dataset.id, on = !ui.owned.has(id); if (on) ui.owned.add(id); else ui.owned.delete(id); el.setAttribute('aria-pressed', on); S.$('#n').textContent = ownedCount(); break; }
    case 'saveowned': run(el, saveOwned); break;
    case 'cancel': go('player', { before: null, owned: null }); break;
    case 'del': if (confirm(`${player(ui.player).name} verwijderen uit deze app?`)) run(el, async () => { await patch(ui.player, { deleted: true }); go('players'); toast('Verwijderd.'); }); break;
  }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
addEventListener('online', load);
render(); load();

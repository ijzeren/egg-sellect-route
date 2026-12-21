// Spelscores — scores bijhouden. Elk spel telt anders: de puntentelling, het invulscherm en de regels staan per spel in
// games/. Deze app regelt de rest: spelers kiezen, rondes bewaren, uitslag, stand en eerdere potjes.
//   - gegevens per gezin: score_matches (alleen wat er is ingevuld; punten rekent de app uit)
import { storage, api, esc } from '../shared/family.js';
import { appSettings } from '../shared/app-settings.js';
import { shell, navBar, hubLink, backTo, lt, sec, toggle, typing, need, CHEV } from '../shared/shell.js';
import { GAMES, gameOf } from './games/index.js';
import * as R from './plan.js';

const APP = 'scores';
const S = shell(APP, 'Spelscores');
const { me, FAMILY, toast, run } = S;
const SET = appSettings(APP, () => { if (!typing()) render(); });
const feat = id => SET.feat(id);
const DKEY = `${FAMILY}:data`;
let data = Object.assign({ matches: [], members: [] }, (FAMILY && storage.get(APP, DKEY)) || {});
let ui = { view: 'home', id: null, game: null, picked: [], guests: [], round: null, input: null, player: null, open: null, follow: storage.get(APP, 'follow', true) };
let loading = false, offline = false, writes = 0;
const persist = () => storage.set(APP, DKEY, data);
const match = () => data.matches.find(m => m.id === ui.id);
const REP = { Prefer: 'return=representation' };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmtDate = s => new Date(s + 'T12:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: s.slice(0, 4) === today().slice(0, 4) ? undefined : 'numeric' });

async function load() {
  if (loading || S.gate()) return;
  loading = true; const w = writes; let same = false;
  try {
    const [matches, members] = await Promise.all([
      api(`/rest/v1/score_matches?team_id=eq.${FAMILY}&deleted=is.false&select=*&order=played_on.desc,created_at.desc&limit=1000`),
      api(`/rest/v1/team_members?team_id=eq.${FAMILY}&select=user_id,name&order=joined_at`),
      SET.load(),
    ]);
    if (w !== writes) return;
    const next = { matches: matches || [], members: members || [] };
    same = JSON.stringify(next) === JSON.stringify(data) && !offline; // niets nieuws: niet opnieuw tekenen onder je vinger
    data = next; persist(); offline = false;
  } catch (e) {
    offline = e instanceof TypeError || !navigator.onLine;
    if (!offline) toast(S.text(e), 'err');
  } finally { loading = false; }
  if (!same && ['home', 'match'].includes(ui.view) && !typing() && !S.busy()) render();
}
async function patch(id, body) {
  need(); writes++;
  const rows = await api(`/rest/v1/score_matches?id=eq.${id}`, { method: 'PATCH', headers: REP, body });
  writes++;
  if (!rows.length) throw new Error('Dit potje is er niet meer.');
  data.matches = data.matches.filter(m => m.id !== id); if (!rows[0].deleted) data.matches.unshift(rows[0]);
  persist();
}
// Scorekaart wijzigen: altijd op de nieuwste versie van de server, zodat twee telefoons elkaars vakjes niet wissen.
// change(match) geeft de nieuwe rounds. updated_at in het filter: is er net iets anders bewaard, dan opnieuw.
async function mutate(id, change) {
  need();
  for (let i = 0; i < 4; i++) {
    const [m] = await api(`/rest/v1/score_matches?id=eq.${id}&deleted=is.false&select=*`);
    if (!m) throw new Error('Dit potje is er niet meer.');
    const rounds = change(m), done = gameOf(m.game).done({ ...m, rounds });
    writes++;
    const rows = await api(`/rest/v1/score_matches?id=eq.${id}&updated_at=eq.${encodeURIComponent(m.updated_at)}`, { method: 'PATCH', headers: REP, body: { rounds, finished_at: done ? m.finished_at || new Date().toISOString() : null } });
    writes++;
    if (rows.length) { data.matches = data.matches.map(x => x.id === id ? rows[0] : x); persist(); return rows[0]; }
  }
  throw new Error('Er werd tegelijk iets anders ingevuld. Probeer het nog een keer.');
}
const playerName = (m, id) => m.players.find(p => p.id === id).name;
async function fillBox(box, value) {
  const m = match(), g = gameOf(m.game), p = ui.player || g.next(m), before = g.value(m, p, box);
  const put = (from, to) => mutate(m.id, x => { if (g.value(x, p, box) !== from) throw new Error('Dit vakje is net op een andere telefoon ingevuld.'); return g.fill(x, p, box, to); });
  let row;
  try { row = await put(before, value); } catch (e) { load(); throw e; }
  ui.open = null;
  // Nieuw vakje: door naar wie nu aan de beurt is (tenzij uitgezet). Verbeteren of leegmaken: hier blijven.
  ui.player = before === null && value !== null && ui.follow && !row.finished_at ? g.next(row) : p;
  render(); if (ui.player !== p || row.finished_at) window.scrollTo(0, 0);
  toast(`${playerName(m, p)}: ${g.boxName(box)} ${value === null ? 'leeg' : value}.`, '', { label: 'Ongedaan', fn: async () => { await put(value, before); ui.player = p; ui.open = null; render(); } });
}
async function start(game, players) {
  need();
  const g = gameOf(game);
  if (players.length < g.minPlayers || players.length > g.maxPlayers) throw new Error(`${g.name} speel je met ${g.minPlayers} tot ${g.maxPlayers} spelers.`);
  writes++;
  const [m] = await api('/rest/v1/score_matches', { method: 'POST', headers: REP, body: { team_id: FAMILY, game, played_on: today(), players: players.map((p, i) => ({ id: `p${i + 1}`, name: p.name, user_id: p.user_id || null })) } });
  writes++;
  data.matches.unshift(m); persist(); go('match', { id: m.id, player: null, open: null });
}
async function saveRound() {
  const m = match(), g = gameOf(m.game), err = g.check(m, ui.input); if (err) throw new Error(err);
  const rounds = m.rounds.slice(); rounds[ui.round] = ui.input;
  const done = g.done({ ...m, rounds });
  await patch(m.id, { rounds, finished_at: done ? m.finished_at || new Date().toISOString() : null });
  go('match', { round: null, input: null });
}

/* ---------- scherm ---------- */
const title = m => { const g = gameOf(m.game); return m.finished_at ? `🏆 ${R.winners(m).map(p => esc(p.name)).join(' en ')}` : `${g.icon} ${g.name}`; };
const cell = m => { const g = gameOf(m.game); return `<button class="cell" data-a="open" data-id="${esc(m.id)}"><span class="tx"><span class="tt">${title(m)}</span><span class="st">${m.finished_at ? `${g.name} · ` : `${g.progress(m)} · `}${fmtDate(m.played_on)} · ${m.players.map(p => esc(p.name)).join(', ')}</span></span>${CHEV}</button>`; };
function rankTable(game) {
  const r = R.ranking(data.matches, game); if (!r.length) return '';
  return `<table class="board"><thead><tr><th scope="col">Speler</th><th scope="col">Winst</th><th scope="col">Keer</th><th scope="col">Gem.</th><th scope="col">Beste</th></tr></thead><tbody>${r.map(x => `<tr><th scope="row">${esc(x.name)}</th><td class="tot">${x.won}</td><td>${x.played}</td><td>${R.fmtAvg(x.avg)}</td><td>${x.best}</td></tr>`).join('')}</tbody></table>`;
}
function vHome() {
  const act = R.active(data.matches), fin = R.finished(data.matches);
  let h = navBar(hubLink()) + '<main>' + lt('Spelscores', esc(me.teamName));
  if (act.length) h += sec('Nog bezig', `<div class="grp">${act.map(cell).join('')}</div>`);
  h += sec('Nieuw potje', `<div class="grp">${GAMES.map(g => `<button class="cell" data-a="new" data-g="${g.id}"><span class="ico" aria-hidden="true">${g.icon}</span><span class="tx"><span class="tt">${g.name}</span><span class="st">${g.minPlayers} tot ${g.maxPlayers} spelers · ${g.rounds} ${g.kind === 'sheet' ? 'beurten' : 'rondes'}</span></span>${CHEV}</button>`).join('')}</div>`);
  if (feat('ranking')) for (const g of GAMES) { const t = rankTable(g.id); if (t) h += sec(`Stand ${g.name}`, t); }
  if (fin.length) h += sec('Eerdere potjes', `<div class="grp">${fin.slice(0, 50).map(cell).join('')}</div>`);
  return h + sec('', `<div class="grp">${GAMES.map(g => `<button class="cell" data-a="rules" data-g="${g.id}"><span class="tx"><span class="tt">Hoe telt ${g.name}?</span></span>${CHEV}</button>`).join('')}<button class="cell" data-a="go" data-v="settings"><span class="tx"><span class="tt">Instellingen</span></span>${CHEV}</button></div>`, offline ? 'Geen verbinding: je ziet wat het laatst is opgehaald.' : '') + '</main>';
}
const candidates = () => { const l = R.people(data.matches, data.members), seen = new Set(l.map(R.personKey)); return l.concat(ui.guests.filter(g => !seen.has(R.personKey(g)))); };
function vNew() {
  const g = gameOf(ui.game), n = ui.picked.length, ok = n >= g.minPlayers && n <= g.maxPlayers;
  return navBar(backTo('home', 'Scores')) + '<main>' + lt(`${g.icon} ${g.name}`, 'Wie doen er mee?')
    + `<div class="chips">${candidates().map(p => { const k = R.personKey(p); return `<button class="chip" data-a="pickp" data-k="${esc(k)}" aria-pressed="${ui.picked.includes(k)}">${esc(p.name)}</button>`; }).join('')}</div>
    <form class="add" data-f="guest" style="margin-top:16px"><input id="guest" maxlength="30" placeholder="Andere naam" aria-label="Andere naam" autocomplete="off" autocapitalize="words" enterkeyhint="done"><button class="btn" type="submit" aria-label="Speler toevoegen">＋</button></form>
    <button class="btn big" data-a="start" ${ok ? '' : 'disabled'}>Start${n ? ` met ${n} ${n === 1 ? 'speler' : 'spelers'}` : ''}</button><p class="sec-f">${g.minPlayers} tot ${g.maxPlayers} spelers.</p></main>`;
}
function vMatch() {
  const m = match(); if (!m) { ui.view = 'home'; return vHome(); }
  const g = gameOf(m.game), st = g.standing(m);
  let h = navBar(backTo('home', 'Scores')) + '<main>' + lt(`${g.icon} ${g.name}`, fmtDate(m.played_on));
  if (m.finished_at) { const w = R.winners(m); h += `<div class="card win"><div class="big" aria-hidden="true">🏆</div><h2>${w.map(p => esc(p.name)).join(' en ')} ${w.length > 1 ? 'winnen' : 'wint'} met ${st[0].total} ${Math.abs(st[0].total) === 1 ? 'punt' : 'punten'}</h2>${g.tieText && st[1] && st[1].total === st[0].total && st[1].place === 2 ? `<p class="muted">${g.tieText}</p>` : ''}</div>`; }
  if (g.kind === 'sheet') return h + sheetBody(m, g) + bottom(m) + '</main>';
  const tb = g.table(m), nr = m.rounds.length;
  h += `<table class="board"><thead><tr><th scope="col">Speler</th>${Array.from({ length: g.rounds }, (_, i) => `<th scope="col">${i < nr ? `<button data-a="round" data-r="${i}" aria-label="Ronde ${i + 1} wijzigen">R${i + 1}</button>` : `R${i + 1}`}</th>`).join('')}<th scope="col">Tot.</th></tr></thead><tbody>${st.map(x => `<tr><th scope="row">${esc(x.player.name)}</th>${Array.from({ length: g.rounds }, (_, i) => { const c = tb[i] && tb[i][x.player.id]; return `<td>${c ? `${esc(c.text)}${c.note ? `<small>${esc(c.note)}</small>` : ''}` : '–'}</td>`; }).join('')}<td class="tot">${x.total}</td></tr>`).join('')}</tbody></table>`;
  if (nr) h += '<p class="sec-f">Foutje? Tik op R1, R2 of R3 om die ronde te wijzigen.</p>';
  if (!m.finished_at) {
    const rem = g.reminders(m);
    if (rem.length) h += sec('Let op in deze ronde', `<div class="card" style="margin:0"><ul class="rules">${rem.map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>`);
    h += `<div class="sec"><button class="btn big" data-a="round" data-r="${nr}">Ronde ${nr + 1} invullen</button></div>`;
  }
  return h + bottom(m) + '</main>';
}
const bottom = m => `${m.finished_at ? '<div class="sec"><button class="btn big" data-a="again">Nog een potje</button></div>' : ''}<div class="sec"><button class="btn danger" data-a="del">Verwijder dit potje</button></div>`;
// Scorekaart per speler: bovenaan kies je wie, met het totaal erbij.
function sheetBody(m, g) {
  const cur = ui.player && m.players.some(p => p.id === ui.player) ? ui.player : g.next(m), tot = new Map(g.standing(m).map(x => [x.player.id, x.total]));
  return `<div class="chips">${m.players.map(p => `<button class="chip" data-a="player" data-p="${esc(p.id)}" aria-pressed="${p.id === cur}">${esc(p.name)} <b class="num">${tot.get(p.id)}</b></button>`).join('')}</div>
    <p class="sec-f">${m.finished_at ? 'Alle vakjes zijn ingevuld.' : `${esc(g.progress(m))} · aan de beurt: <b>${esc(playerName(m, g.next(m)))}</b>.`} Tik op een vakje om het in te vullen of te verbeteren.</p>
    ${g.sheet(m, cur, ui.open, esc)}
    ${m.finished_at ? '' : `<div class="sec"><div class="grp"><div class="cell"><span class="tx"><span class="tt">Door naar de volgende speler</span><span class="st">Na het invullen. Zet uit als ieder op de eigen telefoon invult.</span></span>${toggle(ui.follow, 'follow', 'Door naar de volgende speler')}</div></div></div>`}`;
}
function vRound() {
  const m = match(), g = gameOf(m.game);
  return navBar('<button class="nb" data-a="back">Annuleer</button>', '', '<button class="nb" data-a="saveround" style="font-weight:600">Bewaar</button>') + '<main>' + lt(`Ronde ${ui.round + 1}`, g.name)
    + g.input(m, ui.input, esc) + `<p class="sec-f">${g.inputHelp}</p><div class="sec"><button class="btn big" data-a="saveround">Bewaar ronde ${ui.round + 1}</button></div></main>`;
}
function vRules() {
  const g = gameOf(ui.game);
  return navBar(backTo('home', 'Scores')) + '<main>' + lt(`Hoe telt ${g.name}?`) + `<div class="card"><ul class="rules">${g.rules.map(r => `<li>${r}</li>`).join('')}</ul></div></main>`;
}
const vSettings = () => navBar(backTo('home', 'Scores'), 'Instellingen') + '<main>' + lt('Instellingen', 'Spelscores') + SET.section(sec) + '</main>';

const VIEWS = { home: vHome, new: vNew, match: vMatch, round: vRound, rules: vRules, settings: vSettings };
const render = () => S.mount(VIEWS[ui.view]);
function go(view, extra) { Object.assign(ui, { view }, extra); render(); window.scrollTo(0, 0); }

document.addEventListener('submit', ev => {
  ev.preventDefault(); if (ev.target.dataset.f !== 'guest') return;
  const name = S.$('#guest').value.trim(); if (!name) return;
  // Bestaat de naam al (gezinslid of eerdere gast)? Dan die kiezen in plaats van een dubbele.
  let p = candidates().find(x => x.name.trim().toLowerCase() === name.toLowerCase());
  if (!p) { p = { name, user_id: null }; ui.guests.push(p); }
  const k = R.personKey(p); if (!ui.picked.includes(k)) ui.picked.push(k);
  render(); S.$('#guest').focus();
});
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-a]'); if (!el || el.disabled) return;
  switch (el.dataset.a) {
    case 'go': go(el.dataset.v); break;
    case 'feature': run(el, () => SET.setFeature(el.dataset.f, el.dataset.v)); break;
    case 'toastact': S.toastAct(); break;
    case 'open': go('match', { id: el.dataset.id, player: null, open: null }); break;
    case 'rules': go('rules', { game: el.dataset.g }); break;
    case 'new': go('new', { game: el.dataset.g, picked: [], guests: [] }); break;
    case 'pickp': { const k = el.dataset.k; ui.picked = ui.picked.includes(k) ? ui.picked.filter(x => x !== k) : ui.picked.concat(k); render(); break; }
    case 'start': run(el, () => start(ui.game, candidates().filter(p => ui.picked.includes(R.personKey(p))))); break;
    case 'again': run(el, () => start(match().game, match().players)); break;
    case 'round': { const m = match(), r = +el.dataset.r; go('round', { round: r, input: JSON.parse(JSON.stringify(m.rounds[r] || gameOf(m.game).emptyRound())) }); break; }
    case 'pick': { const y = window.scrollY; ui.input = gameOf(match().game).pick(ui.input, el.dataset.p, +el.dataset.v); render(); window.scrollTo(0, y); break; }
    case 'player': ui.player = el.dataset.p; ui.open = null; render(); break;
    case 'box': ui.player = ui.player || gameOf(match().game).next(match()); ui.open = ui.open === el.dataset.b ? null : el.dataset.b; render(); break;
    case 'fill': run(el, () => fillBox(ui.open, +el.dataset.v)); break;
    case 'clear': run(el, () => fillBox(ui.open, null)); break;
    case 'extra': run(el, async () => { const m = match(), g = gameOf(m.game), p = ui.player || g.next(m); await mutate(m.id, x => g.addExtra(x, p, +el.dataset.v)); ui.player = p; render(); }); break;
    case 'follow': ui.follow = !ui.follow; storage.set(APP, 'follow', ui.follow); render(); break;
    case 'back': go('match', { round: null, input: null }); break;
    case 'saveround': run(el, saveRound); break;
    case 'del': if (confirm('Dit potje verwijderen? Het telt dan ook niet meer mee in de stand.')) run(el, async () => { await patch(ui.id, { deleted: true }); go('home', { id: null }); toast('Verwijderd.'); }); break;
  }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
addEventListener('online', load);
// Lopend potje: ophalen wat op een andere telefoon is ingevuld
setInterval(() => { if (document.visibilityState === 'visible' && ui.view === 'match' && match() && !match().finished_at && !S.busy()) load(); }, 10000);
render(); load();

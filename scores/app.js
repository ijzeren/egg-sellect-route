// Spelscores — scores bijhouden. Elk spel telt anders: de puntentelling, het invulscherm en de regels staan per spel in
// games/. Deze app regelt de rest: spelers kiezen, rondes bewaren, uitslag, stand en eerdere potjes.
//   - gegevens per gezin: score_matches (alleen wat er is ingevuld; punten rekent de app uit)
import { storage, api, esc } from '../shared/family.js';
import { appSettings } from '../shared/app-settings.js';
import { shell, navBar, hubLink, backTo, lt, sec, seg, field, toggle, val, typing, need, CHEV } from '../shared/shell.js';
import { GAMES, QUICK, gameOf } from './games/index.js';
import * as R from './plan.js';

const APP = 'scores';
const S = shell(APP, 'Spelscores');
const { me, FAMILY, toast, run } = S;
const SET = appSettings(APP, () => { if (!typing()) render(); });
const feat = id => SET.feat(id);
const DKEY = `${FAMILY}:data`;
let data = Object.assign({ matches: [], members: [] }, (FAMILY && storage.get(APP, DKEY)) || {});
let ui = { view: 'home', id: null, game: null, picked: [], guests: [], round: null, input: null, player: null, open: null, follow: storage.get(APP, 'follow', true), span: storage.get(APP, 'span', 'year'), every: storage.get(APP, 'every', false), sort: storage.get(APP, 'sort', {}), quick: null };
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
      api(`/rest/v1/team_members?team_id=eq.${FAMILY}&select=user_id,name,role&order=joined_at`),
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
  ui.player = g.turns(row, p) > g.turns(m, p) && ui.follow && !row.finished_at ? g.next(row) : p;
  render(); if (ui.player !== p || row.finished_at) window.scrollTo(0, 0);
  toast(`${playerName(m, p)}: ${g.boxName(box)} ${value === null ? 'leeg' : value || 'weggestreept'}.`, '', { label: 'Ongedaan', fn: async () => { await put(value, before); ui.player = p; ui.open = null; render(); } });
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
  const done = g.done({ ...m, rounds }) || (g.open && !!m.finished_at);
  await patch(m.id, { rounds, finished_at: done ? m.finished_at || new Date().toISOString() : null });
  go('match', { round: null, input: null });
}

/* ---------- scherm ---------- */
const title = m => { const g = gameOf(m.game); return m.finished_at ? `🏆 ${esc(R.names(R.winners(m)))}` : `${g.icon} ${g.name}`; };
const cell = m => { const g = gameOf(m.game); return `<button class="cell" data-a="open" data-id="${esc(m.id)}"><span class="tx"><span class="tt">${title(m)}</span><span class="st">${m.finished_at ? `${esc(R.gameName(m))} · ` : `${g.progress(m)} · `}${fmtDate(m.played_on)} · ${m.players.map(p => esc(p.name)).join(', ')}</span></span>${CHEV}</button>`; };
/* stand als tabel; tik op een kop om op die kolom te sorteren. cols = [[sleutel, kop, uitleg voor schermlezers, waarde]] */
const sorted = (which, cols) => cols.some(c => c[0] === ui.sort[which]) ? ui.sort[which] : cols[0][0];
function board(which, cols, list, name) {
  const key = sorted(which, cols);
  return `<table class="board sort"><thead><tr><th scope="col">Speler</th>${cols.map(([k, t, l]) => `<th scope="col" ${k === key ? `aria-sort="${k === 'spot' ? 'ascending' : 'descending'}"` : ''}><button data-a="sort" data-t="${which}" data-k="${k}" aria-label="Sorteer op ${l}">${t}</button></th>`).join('')}</tr></thead><tbody>${R.sortBy(list, key).map(x =>
    `<tr><th scope="row">${name(x)}</th>${cols.map(([k, , , f]) => `<td${k === key ? ' class="tot"' : ''}>${f(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
const PLAYED = ['played', 'Potjes', 'aantal gespeelde potjes', x => x.played], WON = ['won', 'Winst', 'aantal keer gewonnen', x => x.won];
function rankTable(key) {
  const r = R.ranking(data.matches, key); if (!r.length) return '';
  const pts = r.some(x => x.best != null);
  return board('game', pts ? [WON, PLAYED, ['avg', 'Gem.', 'gemiddelde score per potje', x => R.fmtAvg(x.avg)], ['best', 'Beste', 'beste score', x => x.best]]
    : [WON, PLAYED, ['spot', 'Plek', 'gemiddelde plek', x => R.fmtAvg(x.spot)]], r, x => esc(x.name))
    + `<p class="sec-f">Tik op een kop om te sorteren. ${pts ? 'Gem. is de gemiddelde score per potje.' : 'Plek is de gemiddelde plek waarop iemand eindigt.'}</p>`;
}
/* stand van één spel */
function vRank() {
  const x = R.played(data.matches).find(p => p.key === ui.rank);
  if (!x) return navBar(backTo('home', 'Scores')) + '<main>' + lt('Stand per spel') + '<div class="card"><p class="muted">Dit spel is nog niet gespeeld.</p></div></main>';
  const ms = R.finished(data.matches).filter(m => R.rankKey(m) === x.key);
  return navBar(backTo('home', 'Scores')) + '<main>' + lt(`${x.icon} ${esc(x.name)}`, `${x.count} ${x.count === 1 ? 'potje' : 'potjes'}`) + rankTable(x.key)
    + sec('Potjes', `<div class="grp">${ms.slice(0, 50).map(cell).join('')}</div>`)
    + (x.game === QUICK.id ? '' : sec('', `<div class="grp"><button class="cell" data-a="rules" data-g="${x.game}"><span class="tx"><span class="tt">Hoe telt ${x.name}?</span></span>${CHEV}</button></div>`)) + '</main>';
}
const people = () => SET.get().people || {};
const points = () => SET.get().points || {};
const personOf = p => R.personOf(people(), p, R.rolesOf(data.members));
const since = () => ui.span === 'year' ? today().slice(0, 4) + '-01-01' : '';
const fmtFactor = n => n.toLocaleString('nl-NL');
function familySection() {
  const r = R.family(data.matches, data.members, people(), points(), since(), !ui.every), all = R.household(data.matches, data.members, people()).map(p => p.name);
  if (!r.length && !R.finished(data.matches).length) return '';
  return sec(ui.every ? 'Stand van alle spelers' : 'Familiestand', `${seg([['year', 'Dit jaar'], ['all', 'Altijd']], ui.span, 'span')}<div style="height:10px"></div>
    <div class="grp"><div class="cell"><span class="tx"><span class="tt">Alle potjes en spelers</span><span class="st">${ui.every ? 'Zet uit voor de familiestand' : `Nu telt alleen wat ${all.length ? esc(new Intl.ListFormat('nl').format(all)) : 'het hele gezin'} samen speelden`}</span></span>${toggle(ui.every, 'every', 'Alle potjes en alle spelers tonen')}</div></div><div style="height:10px"></div>`
    + (r.length ? board('family', [['points', 'Punten', 'alle winstpunten samen', x => x.points], ['avg', 'Gem.', 'gemiddelde winstpunten per potje', x => R.fmtAvg(x.avg)], PLAYED, WON], r,
      x => `${x.place <= 3 ? ['🥇', '🥈', '🥉'][x.place - 1] : `${x.place}.`} ${esc(x.name)}${x.factor !== 1 ? `<small>× ${fmtFactor(x.factor)}</small>` : ''}`) : `<div class="card"><p class="muted">${ui.every ? 'Nog geen uitslagen in deze periode.' : 'Nog geen potjes met het hele gezin in deze periode. Zet de schakelaar aan om alle potjes te zien.'}</p></div>`),
    `Tik op een kop om te sorteren. Gem. is het aantal winstpunten per potje. Hoe hoger je eindigt, hoe meer winstpunten. <button class="link" data-a="go" data-v="people" style="min-height:0">Spelers en factor</button> · <button class="link" data-a="go" data-v="points" style="min-height:0">Winstpunten per spel</button>`);
}
function vPeople() {
  const adm = SET.famAdmin(), list = candidates();
  return navBar(backTo('home', 'Scores')) + '<main>' + lt('Familiestand', 'Wie hoort bij het gezin en met welke factor')
    + `<div class="grp">${list.map(p => { const k = R.personKey(p), s = personOf(p); return `<div class="cell"><span class="tx"><span class="tt">${esc(p.name)}</span>${p.user_id ? '' : '<span class="st">Geen account</span>'}</span>
      <select class="factor" data-c="factor" data-k="${esc(k)}" aria-label="Factor van ${esc(p.name)}" ${adm ? '' : 'disabled'}>${R.FACTORS.map(f => `<option value="${f}" ${f === s.factor ? 'selected' : ''}>× ${fmtFactor(f)}</option>`).join('')}</select>
      <button class="toggle" role="switch" aria-checked="${s.on}" aria-label="${esc(p.name)} hoort bij het gezin" data-a="counts" data-k="${esc(k)}" ${adm ? '' : 'disabled'}></button></div>`; }).join('')}</div>`
    + (adm ? `<form class="add" data-f="person" style="margin-top:12px"><input id="person" maxlength="30" placeholder="Iemand zonder account" aria-label="Iemand zonder account" autocomplete="off" autocapitalize="words" enterkeyhint="done"><button class="btn" type="submit" aria-label="Toevoegen">＋</button></form>` : '')
    + `<p class="sec-f">Volwassenen hebben factor 1, kinderen 1,3. Je winstpunten gaan keer je factor, altijd naar boven afgerond. Een kind dat één plek lager eindigt, krijgt zo bijna evenveel. De uitslag van een potje zelf verandert niet. Een nieuwe factor geldt ook voor eerdere potjes. Wie hier aan staat, hoort bij het gezin en staat in de familiestand.${adm ? '' : ' Dit stelt de gezinsbeheerder in.'}</p></main>`;
}
async function setPerson(key, change) {
  const p = candidates().find(x => R.personKey(x) === key);
  await SET.setValue('people', old => ({ ...(old || {}), [key]: { ...((old || {})[key] || {}), ...change, ...(p.user_id ? {} : { name: p.name }) } }));
  render();
}
/* winstpunten per spel: soort spel en punten voor de winnaar per aantal spelers */
function vPoints() {
  return navBar(backTo('home', 'Scores')) + '<main>' + lt('Winstpunten per spel') + `<div class="grp">${GAMES.map(g => `<button class="cell" data-a="gpoints" data-g="${g.id}"><span class="ico" aria-hidden="true">${g.icon}</span><span class="tx"><span class="tt">${g.name}</span><span class="st">${R.SIZES[R.sizeOf(points(), g)].name} · winnaar ${R.winPoints(points(), g, g.minPlayers)} tot ${R.winPoints(points(), g, g.maxPlayers)}</span></span>${CHEV}</button>`).join('')}</div>
    <p class="sec-f">Dit telt voor de familiestand. Bij een losse uitslag kies je zelf of het een kort, gemiddeld of lang spel was.</p></main>`;
}
function vGamePoints() {
  const g = gameOf(ui.game), adm = SET.famAdmin(), size = R.sizeOf(points(), g), own = (points()[g.id] || {}), dis = adm ? '' : 'disabled';
  return navBar('<button class="nb" data-a="go" data-v="points">Terug</button>') + '<main>' + lt(`${g.icon} ${g.name}`, `Winstpunten · ${R.timeOf(g)}`)
    + sec('Soort spel', `<div class="chips">${Object.entries(R.SIZES).map(([k, s]) => `<button class="chip" data-a="size" data-v="${k}" aria-pressed="${k === size}" ${dis}>${s.name}</button>`).join('')}</div>`, `${R.SIZES[size].name}: ${R.SIZES[size].about}. Kies je een ander soort, dan gelden weer de standaardpunten.`)
    + sec('Punten voor de winnaar', `<div class="grp">${Array.from({ length: g.maxPlayers - g.minPlayers + 1 }, (_, i) => { const n = g.minPlayers + i, w = R.winPoints(points(), g, n); return `<div class="cell"><span class="tx"><span class="tt">${n} spelers</span><span class="st">Daarna ${Array.from({ length: n - 1 }, (_, j) => R.award(w, j + 2)).join(', ')}</span></span><input class="numin" data-c="win" data-n="${n}" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="Winnaar bij ${n} spelers" value="${w}" ${dis}></div>`; }).join('')}</div>`,
      `Dit is met factor 1. Pas je een getal aan, dan verandert de rest mee. Het geldt ook voor eerdere potjes.${adm ? '' : ' Dit stelt de gezinsbeheerder in.'}`)
    + (adm && Object.keys(own).length ? '<div class="sec"><button class="btn gray" data-a="stdpoints">Terug naar standaard</button></div>' : '') + '</main>';
}
async function setPoints(change) {
  const id = ui.game;
  await SET.setValue('points', old => { const next = { ...(old || {}) }, v = change(next[id] || {}); if (v && Object.keys(v).length) next[id] = v; else delete next[id]; return next; });
  render();
}
async function setWin(n, text) {
  const t = text.trim(), w = +t;
  if (t && (!/^\d{1,2}$/.test(t) || w < 1)) throw new Error('Vul een getal in van 1 tot en met 99.');
  await setPoints(o => { const win = { ...(o.win || {}) }; if (t) win[n] = w; else delete win[n]; const { win: _, ...rest } = o; return Object.keys(win).length ? { ...rest, win } : rest; });
}
/* losse uitslag: tik de spelers aan in de volgorde van de uitslag */
function vQuick() {
  const q = ui.quick, place = []; q.order.forEach((o, i) => { place.push(i && o.tie ? place[i - 1] : i + 1); });
  const nr = new Map(q.order.map((o, i) => [R.personKey(o.player), place[i]]));
  return navBar('<button class="nb" data-a="quickback">Annuleer</button>', '', '<button class="nb" data-a="quicksave" style="font-weight:600">Bewaar</button>') + '<main>' + lt(q.id ? 'Uitslag wijzigen' : 'Losse uitslag')
    + `<div class="grp">${field('q-title', 'Spel', q.title, 'maxlength="40" list="titles" placeholder="bijv. Mens erger je niet"')}${field('q-date', 'Datum', q.date, `type="date" max="${today()}"`)}</div>${sec('Hoe lang duurde het?', seg(Object.entries(R.SIZES).map(([k, s]) => [k, s.name]), q.size, 'qsize'), 'Kort is tot 30 minuten, lang is meer dan een uur. Een langer spel levert meer winstpunten op.')}<datalist id="titles">${R.titles(data.matches).map(t => `<option value="${esc(t)}">`).join('')}</datalist>
    ${sec('Uitslag', `<div class="chips">${candidates().map(p => { const k = R.personKey(p), n = nr.get(k); return `<button class="chip" data-a="rank" data-k="${esc(k)}" aria-pressed="${!!n}">${n ? `<b class="num" style="margin:0 6px 0 0">${n}</b>` : ''}${esc(p.name)}</button>`; }).join('')}</div>
    <form class="add" data-f="guest" style="margin-top:12px"><input id="guest" maxlength="30" placeholder="Andere naam" aria-label="Andere naam" autocomplete="off" autocapitalize="words" enterkeyhint="done"><button class="btn" type="submit" aria-label="Speler toevoegen">＋</button></form>`, 'Tik de spelers aan in de volgorde van de uitslag: eerst de winnaar. Nog een keer tikken haalt iemand weg.')}
    ${q.order.length > 1 ? sec('Volgorde', `<div class="grp">${q.order.map((o, i) => `<div class="cell"><span class="tx"><span class="tt">${place[i]}. ${esc(o.player.name)}</span></span>${i ? `<button class="chip" data-a="tie" data-i="${i}" aria-pressed="${!!o.tie}">Gelijk met vorige</button>` : ''}</div>`).join('')}</div>`) : ''}
    <div class="sec"><button class="btn big" data-a="quicksave">Bewaar uitslag</button></div></main>`;
}
const readQuick = () => { if (ui.view === 'quick' && val('q-title') !== undefined) { ui.quick.title = val('q-title'); ui.quick.date = val('q-date'); } };
async function saveQuick() {
  need(); readQuick(); const q = ui.quick;
  if (!q.title.trim()) throw new Error('Welk spel speelden jullie?');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(q.date) || q.date > today()) throw new Error('Kies een datum, vandaag of eerder.');
  if (q.order.length < QUICK.minPlayers || q.order.length > QUICK.maxPlayers) throw new Error(`Tik ${QUICK.minPlayers} tot ${QUICK.maxPlayers} spelers aan.`);
  const body = { ...QUICK.build(q.title, q.order, q.size), played_on: q.date };
  if (q.id) await patch(q.id, body);
  else { writes++; const [m] = await api('/rest/v1/score_matches', { method: 'POST', headers: REP, body: { team_id: FAMILY, game: QUICK.id, finished_at: new Date().toISOString(), ...body } }); writes++; data.matches.unshift(m); persist(); }
  go('home', { quick: null }); toast('Uitslag bewaard.');
}

function vHome() {
  const act = R.active(data.matches), fin = R.finished(data.matches);
  let h = navBar(hubLink()) + '<main>' + lt('Spelscores', esc(me.teamName));
  if (act.length) h += sec('Nog bezig', `<div class="grp">${act.map(cell).join('')}</div>`);
  if (feat('family')) h += familySection();
  h += sec('Nieuw potje', `<div class="grp">${R.recentFirst(GAMES, data.matches).map(g => `<button class="cell" data-a="new" data-g="${g.id}"><span class="ico" aria-hidden="true">${g.icon}</span><span class="tx"><span class="tt">${g.name}</span><span class="st">${g.minPlayers} tot ${g.maxPlayers} spelers · ${R.timeOf(g)}</span></span>${CHEV}</button>`).join('')}
    ${feat('quick') ? `<button class="cell" data-a="quick"><span class="ico" aria-hidden="true">${QUICK.icon}</span><span class="tx"><span class="tt">Losse uitslag</span><span class="st">Een ander spel: alleen wie er won</span></span>${CHEV}</button>` : ''}</div>`);
  const pl = feat('ranking') ? R.played(data.matches) : [];
  if (pl.length) h += sec('Stand per spel', `<div class="grp">${pl.map(x => `<button class="cell" data-a="rank1" data-k="${esc(x.key)}"><span class="ico" aria-hidden="true">${x.icon}</span><span class="tx"><span class="tt">${esc(x.name)}</span><span class="st">${x.top.length ? `${esc(R.names(x.top))}: ${x.top[0].won} keer gewonnen` : `${x.count} keer gespeeld`}</span></span>${CHEV}</button>`).join('')}</div>`);
  if (fin.length) h += sec('Eerdere potjes', `<div class="grp">${fin.slice(0, 50).map(cell).join('')}</div>`);
  return h + sec('', `<div class="grp"><button class="cell" data-a="go" data-v="allrules"><span class="tx"><span class="tt">Hoe tellen de spellen?</span></span>${CHEV}</button><button class="cell" data-a="go" data-v="settings"><span class="tx"><span class="tt">Instellingen</span></span>${CHEV}</button></div>`, offline ? 'Geen verbinding: je ziet wat het laatst is opgehaald.' : '') + '</main>';
}
const candidates = () => { const l = R.people(data.matches, data.members, people()), seen = new Set(l.map(R.personKey)); return l.concat(ui.guests.filter(g => !seen.has(R.personKey(g)))); };
function vNew() {
  const g = gameOf(ui.game), n = ui.picked.length, ok = n >= g.minPlayers && n <= g.maxPlayers;
  return navBar(backTo('home', 'Scores')) + '<main>' + lt(`${g.icon} ${g.name}`, `Wie doen er mee? · ${R.timeOf(g)}`)
    + `<div class="chips">${candidates().map(p => { const k = R.personKey(p); return `<button class="chip" data-a="pickp" data-k="${esc(k)}" aria-pressed="${ui.picked.includes(k)}">${esc(p.name)}</button>`; }).join('')}</div>
    <form class="add" data-f="guest" style="margin-top:16px"><input id="guest" maxlength="30" placeholder="Andere naam" aria-label="Andere naam" autocomplete="off" autocapitalize="words" enterkeyhint="done"><button class="btn" type="submit" aria-label="Speler toevoegen">＋</button></form>
    <button class="btn big" data-a="start" ${ok ? '' : 'disabled'}>Start${n ? ` met ${n} ${n === 1 ? 'speler' : 'spelers'}` : ''}</button><p class="sec-f">${g.minPlayers} tot ${g.maxPlayers} spelers.${ok && feat('family') ? ` De winnaar krijgt ${R.winPoints(points(), g, n)} winstpunten.` : ''}</p></main>`;
}
function vMatch() {
  const m = match(); if (!m) { ui.view = 'home'; return vHome(); }
  const g = gameOf(m.game), st = g.standing(m);
  let h = navBar(backTo('home', 'Scores')) + '<main>' + lt(`${g.icon} ${esc(R.gameName(m))}`, fmtDate(m.played_on));
  if (m.finished_at) { const w = R.winners(m); h += `<div class="card win"><div class="big" aria-hidden="true">🏆</div><h2>${esc(R.names(w))} ${w.length > 1 ? 'winnen' : 'wint'}${w.length && g.kind !== 'quick' ? ` met ${st[0].total} ${(g.unit || ['punt', 'punten'])[Math.abs(st[0].total) === 1 ? 0 : 1]}` : ''}</h2>${g.tieNote && g.tieNote(m) ? `<p class="muted">${g.tieNote(m)}</p>` : ''}${g.tieText && st[1] && st[1].total === st[0].total && st[1].place === 2 ? `<p class="muted">${g.tieText}</p>` : ''}</div>`; }
  if (m.finished_at && feat('family')) { const aw = R.awards(m, people(), points(), R.rolesOf(data.members)); if (aw.length) h += `<p class="sec-f" style="margin-bottom:14px">Winstpunten: ${aw.map(a => `${esc(a.player.name)} <b>${a.points}</b>${a.factor !== 1 ? ` (× ${fmtFactor(a.factor)})` : ''}`).join(', ')}.</p>`; }
  if (g.kind === 'quick') return h + `<div class="grp">${st.map(x => `<div class="cell"><span class="tx"><span class="tt">${x.place}. ${esc(x.player.name)}</span></span></div>`).join('')}</div><div class="sec"><button class="btn gray" data-a="quickedit">Wijzig deze uitslag</button></div>` + bottom(m) + '</main>';
  if (g.kind === 'sheet') return h + sheetBody(m, g) + bottom(m) + '</main>';
  if (g.single) return h + (m.finished_at ? `<div class="grp">${st.map(x => `<div class="cell"><span class="tx"><span class="tt">${x.place}. ${esc(x.player.name)}</span><span class="st">${g.detail(m, x.player.id)}</span></span><span class="pts">${x.total}</span></div>`).join('')}</div><div class="sec"><button class="btn gray" data-a="round" data-r="0">Wijzig de telling</button></div>`
    : `<div class="card"><p class="muted">Speel eerst het spel. Tel daarna hier de punten van ${esc(m.players.map(p => p.name).join(', '))}.</p></div><div class="sec"><button class="btn big" data-a="round" data-r="0">Punten tellen</button></div>`) + bottom(m) + '</main>';
  const tb = g.table(m), nr = m.rounds.length, cols = g.open ? Math.min(g.rounds, Math.max(3, nr + (m.finished_at ? 0 : 1))) : g.rounds;
  const from = Math.max(0, cols - 6), ix = Array.from({ length: cols - from }, (_, i) => from + i); // hoogstens 6 rondes naast elkaar
  h += `<table class="board${cols > 4 ? ' many' : ''}"><thead><tr><th scope="col">Speler</th>${ix.map(i => `<th scope="col">${i < nr ? `<button data-a="round" data-r="${i}" aria-label="Ronde ${i + 1} wijzigen">R${i + 1}</button>` : `R${i + 1}`}</th>`).join('')}<th scope="col">Tot.</th></tr></thead><tbody>${st.map(x => `<tr><th scope="row">${esc(x.player.name)}</th>${ix.map(i => { const c = tb[i] && tb[i][x.player.id]; return `<td>${c ? `${esc(c.text)}${c.note ? `<small>${esc(c.note)}</small>` : ''}` : '–'}</td>`; }).join('')}<td class="tot">${x.total}</td></tr>`).join('')}</tbody></table>`;
  if (from) h += `<div class="chips" style="margin-top:10px">${Array.from({ length: from }, (_, i) => `<button class="chip" data-a="round" data-r="${i}">Ronde ${i + 1}</button>`).join('')}</div>`;
  if (nr) h += '<p class="sec-f">Foutje? Tik op R1 of een andere ronde om die te wijzigen.</p>';
  if (!m.finished_at) {
    const rem = g.reminders(m);
    if (rem.length) h += sec('Let op in deze ronde', `<div class="card" style="margin:0"><ul class="rules">${rem.map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>`);
    h += `<div class="sec"><button class="btn big" data-a="round" data-r="${nr}">Ronde ${nr + 1} invullen</button></div>`;
    if (g.open && nr) h += '<div class="sec"><button class="btn gray big" data-a="finish">Klaar, dit is de uitslag</button></div>';
  } else if (g.open && !g.done(m)) h += '<div class="sec"><button class="btn gray" data-a="reopen">Toch nog een ronde</button></div>';
  return h + bottom(m) + '</main>';
}
const bottom = m => `${m.finished_at && gameOf(m.game).kind !== 'quick' ? '<div class="sec"><button class="btn big" data-a="again">Nog een potje</button></div>' : ''}<div class="sec"><button class="btn danger" data-a="del">Verwijder dit potje</button></div>`;
// Scorekaart per speler: bovenaan kies je wie, met het totaal erbij.
function sheetBody(m, g) {
  const cur = ui.player && m.players.some(p => p.id === ui.player) ? ui.player : g.next(m), tot = new Map(g.standing(m).map(x => [x.player.id, x.total]));
  return `<div class="chips">${m.players.map(p => `<button class="chip" data-a="player" data-p="${esc(p.id)}" aria-pressed="${p.id === cur}">${esc(p.name)} <b class="num">${tot.get(p.id)}</b></button>`).join('')}</div>
    <p class="sec-f">${m.finished_at ? 'Het potje is klaar.' : `${esc(g.progress(m))} · aan de beurt: <b>${esc(playerName(m, g.next(m)))}</b>.`} Tik op een vakje om het in te vullen of te verbeteren.</p>
    ${g.sheet(m, cur, ui.open, esc)}
    ${m.finished_at ? '' : `<div class="sec"><div class="grp"><div class="cell"><span class="tx"><span class="tt">Door naar de volgende speler</span><span class="st">Na het invullen. Zet uit als ieder op de eigen telefoon invult.</span></span>${toggle(ui.follow, 'follow', 'Door naar de volgende speler')}</div></div></div>`}`;
}
function vRound() {
  const m = match(), g = gameOf(m.game);
  return navBar('<button class="nb" data-a="back">Annuleer</button>', '', '<button class="nb" data-a="saveround" style="font-weight:600">Bewaar</button>') + '<main>' + lt(g.single ? 'Punten tellen' : `Ronde ${ui.round + 1}`, g.name)
    + g.input(m, ui.input, esc, ui.round) + `<p class="sec-f">${g.inputHelp}</p><div class="sec"><button class="btn big" data-a="saveround">Bewaar ${g.single ? 'de uitslag' : `ronde ${ui.round + 1}`}</button></div></main>`;
}
function vAllRules() {
  return navBar(backTo('home', 'Scores')) + '<main>' + lt('Hoe tellen de spellen?') + `<div class="grp">${GAMES.map(g => `<button class="cell" data-a="rules" data-g="${g.id}"><span class="ico" aria-hidden="true">${g.icon}</span><span class="tx"><span class="tt">${g.name}</span></span>${CHEV}</button>`).join('')}</div></main>`;
}
function vRules() {
  const g = gameOf(ui.game);
  return navBar(backTo('home', 'Scores')) + '<main>' + lt(`Hoe telt ${g.name}?`) + `<div class="card"><ul class="rules">${g.rules.map(r => `<li>${r}</li>`).join('')}</ul></div></main>`;
}
const vSettings = () => navBar(backTo('home', 'Scores'), 'Instellingen') + '<main>' + lt('Instellingen', 'Spelscores') + (feat('family') ? sec('', `<div class="grp"><button class="cell" data-a="go" data-v="people"><span class="tx"><span class="tt">Familiestand</span><span class="st">Wie hoort bij het gezin en met welke factor</span></span>${CHEV}</button><button class="cell" data-a="go" data-v="points"><span class="tx"><span class="tt">Winstpunten per spel</span></span>${CHEV}</button></div>`) : '') + SET.section(sec) + '</main>';

const VIEWS = { home: vHome, people: vPeople, points: vPoints, gpoints: vGamePoints, rank: vRank, allrules: vAllRules, quick: vQuick, new: vNew, match: vMatch, round: vRound, rules: vRules, settings: vSettings };
const render = () => S.mount(VIEWS[ui.view]);
function go(view, extra) { Object.assign(ui, { view }, extra); render(); window.scrollTo(0, 0); }

document.addEventListener('submit', ev => {
  ev.preventDefault();
  if (ev.target.dataset.f === 'person') {
    const n = val('person').trim(); if (!n) return;
    const key = R.personKey({ name: n });
    if (candidates().some(x => x.name.trim().toLowerCase() === n.toLowerCase())) { toast('Die staat er al.'); return; }
    ui.guests.push({ name: n, user_id: null }); run(null, () => setPerson(key, { on: true })); return;
  }
  if (ev.target.dataset.f !== 'guest') return;
  readQuick();
  const name = S.$('#guest').value.trim(); if (!name) return;
  // Bestaat de naam al (gezinslid of eerdere gast)? Dan die kiezen in plaats van een dubbele.
  let p = candidates().find(x => x.name.trim().toLowerCase() === name.toLowerCase());
  if (!p) { p = { name, user_id: null }; ui.guests.push(p); }
  const k = R.personKey(p);
  if (ui.view === 'quick') { if (!ui.quick.order.some(o => R.personKey(o.player) === k)) ui.quick.order.push({ player: p, tie: false }); render(); return; }
  if (!ui.picked.includes(k)) ui.picked.push(k);
  render(); S.$('#guest').focus();
});
// Tekstvelden van een ronde (Bokken Schieten): bijhouden zonder opnieuw te tekenen
document.addEventListener('input', ev => { if (ui.view === 'round' && ev.target.dataset.k) {
  const m = match(), g = gameOf(m.game); ui.input = g.set(ui.input, ev.target.dataset.k, ev.target.value);
  if (g.live) for (const [k, html] of Object.entries(g.live(m, ui.input, esc))) { const el = document.querySelector(`[data-live=${k}]`); if (el && el.innerHTML !== html) el.innerHTML = html; }
} });
document.addEventListener('change', ev => { const el = ev.target; if (el.dataset.c === 'win') run(el, async () => { try { await setWin(el.dataset.n, el.value); } catch (e) { render(); throw e; } }); if (el.dataset.c === 'factor') run(el, async () => { try { await setPerson(el.dataset.k, { factor: +el.value }); } catch (e) { render(); throw e; } }); });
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
    case 'round': { const m = match(), r = +el.dataset.r; go('round', { round: r, input: JSON.parse(JSON.stringify(m.rounds[r] || gameOf(m.game).emptyRound(m))) }); break; }
    case 'pick': { const y = window.scrollY; ui.input = gameOf(match().game).pick(ui.input, el.dataset.p, +el.dataset.v); render(); window.scrollTo(0, el.dataset.p === 'at' ? 0 : y); break; }
    case 'sort': ui.sort = { ...ui.sort, [el.dataset.t]: el.dataset.k }; storage.set(APP, 'sort', ui.sort); render(); break;
    case 'rank1': go('rank', { rank: el.dataset.k }); break;
    case 'qsize': readQuick(); ui.quick.size = el.dataset.v; render(); break;
    case 'gpoints': go('gpoints', { game: el.dataset.g }); break;
    case 'size': run(el, () => setPoints(() => ({ size: el.dataset.v }))); break;
    case 'stdpoints': run(el, () => setPoints(() => null)); break;
    case 'every': ui.every = !ui.every; storage.set(APP, 'every', ui.every); render(); break;
    case 'span': ui.span = el.dataset.v; storage.set(APP, 'span', ui.span); render(); break;
    case 'counts': { const p = candidates().find(x => R.personKey(x) === el.dataset.k); run(el, () => setPerson(el.dataset.k, { on: !personOf(p).on })); break; }
    case 'quick': go('quick', { guests: [], quick: { id: null, title: '', date: today(), size: 'short', order: [] } }); break;
    case 'quickedit': { const m = match(); go('quick', { guests: m.players.filter(p => !p.user_id), quick: { id: m.id, title: R.gameName(m), date: m.played_on, size: QUICK.size(m), order: QUICK.order(m) } }); break; }
    case 'quickback': go(ui.quick.id ? 'match' : 'home', { quick: null }); break;
    case 'quicksave': run(el, saveQuick); break;
    case 'rank': { readQuick(); const k = el.dataset.k, o = ui.quick.order, i = o.findIndex(x => R.personKey(x.player) === k); if (i >= 0) o.splice(i, 1); else o.push({ player: candidates().find(p => R.personKey(p) === k), tie: false }); if (o[0]) o[0].tie = false; render(); break; }
    case 'tie': { readQuick(); const o = ui.quick.order[+el.dataset.i]; o.tie = !o.tie; render(); break; }
    case 'finish': run(el, async () => { await patch(ui.id, { finished_at: new Date().toISOString() }); go('match'); }); break;
    case 'reopen': run(el, async () => { await patch(ui.id, { finished_at: null }); go('match'); }); break;
    case 'player': ui.player = el.dataset.p; ui.open = null; render(); break;
    case 'box': ui.player = ui.player || gameOf(match().game).next(match()); ui.open = ui.open === el.dataset.b ? null : el.dataset.b; render(); break;
    case 'fill': run(el, () => fillBox(ui.open, +el.dataset.v)); break;
    case 'clear': run(el, () => fillBox(ui.open, null)); break;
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

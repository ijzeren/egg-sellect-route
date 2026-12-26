// Spelscores — rekenwerk dat voor elk spel geldt (testbaar met node --test, zie tests/scores.test.mjs).
// De puntentelling van een spel zelf staat in games/<id>.js.
import { GAMES, QUICK, gameOf } from './games/index.js';

const alive = m => !m.deleted && gameOf(m.game);
const byDate = (a, b) => String(b.played_on).localeCompare(String(a.played_on)) || String(b.created_at).localeCompare(String(a.created_at));
export const active = ms => (ms || []).filter(m => alive(m) && !m.finished_at).sort(byDate);
export const finished = ms => (ms || []).filter(m => alive(m) && m.finished_at).sort(byDate);
export const winners = m => gameOf(m.game).standing(m).filter(x => x.place === 1).map(x => x.player);

// Naam van het gespeelde spel; bij een losse uitslag wat er is ingevuld
export const gameName = m => { const g = gameOf(m.game); return g.title ? g.title(m) || g.name : g.name; };
export const names = ps => ps.length ? ps.map(p => p.name).join(' en ') : 'Niemand';

// Dezelfde speler in verschillende potjes: gezinslid op account, gast op naam.
export const personKey = p => p.user_id ? `u:${p.user_id}` : `n:${p.name.trim().toLowerCase()}`;

// Stand van een spel over alle uitgespeelde potjes: gewonnen, gespeeld, gemiddeld en beste score.
// Een losse uitslag heeft geen punten: daar is het spel de ingevulde naam (title) en zijn avg en best null; spot = gemiddelde plek.
export const rankKey = m => m.game === QUICK.id ? `${m.game}:${gameName(m).trim().toLowerCase()}` : m.game;
export function ranking(ms, key) {
  const map = new Map();
  for (const m of finished(ms).filter(x => rankKey(x) === key)) for (const s of gameOf(m.game).standing(m)) {
    const k = personKey(s.player), r = map.get(k) || { key: k, name: s.player.name, played: 0, won: 0, sum: 0, places: 0, best: null };
    r.played++; r.places += s.place; if (s.place === 1) r.won++;
    if (s.total != null) { r.sum += s.total; r.best = r.best == null ? s.total : Math.max(r.best, s.total); }
    map.set(k, r);
  }
  return [...map.values()].map(r => ({ ...r, avg: r.best == null ? null : r.sum / r.played, spot: r.places / r.played })).sort((a, b) => b.won - a.won || (b.avg ?? 0) - (a.avg ?? 0) || a.name.localeCompare(b.name, 'nl'));
}
// Alle gespeelde spellen, laatst gespeeld eerst → [{ key, game, name, icon, count, top: [namen met de meeste winst] }]
export function played(ms) {
  const map = new Map();
  for (const m of finished(ms)) { const key = rankKey(m), g = gameOf(m.game); if (!map.has(key)) map.set(key, { key, game: m.game, name: gameName(m), icon: g.icon, count: 0 }); map.get(key).count++; }
  return [...map.values()].map(x => { const r = ranking(ms, x.key); return { ...x, top: r.filter(p => p.won && p.won === r[0].won) }; });
}
// Wie kan er meedoen: gezinsleden, dan gasten uit eerdere potjes (laatste eerst).
export function people(ms, members, settings) {
  const out = (members || []).map(m => ({ name: m.name || 'Gezinslid', user_id: m.user_id })), seen = new Set(out.map(personKey));
  for (const m of (ms || []).filter(x => !x.deleted).sort(byDate)) for (const p of m.players) { const k = personKey(p); if (!p.user_id && !seen.has(k)) { seen.add(k); out.push({ name: p.name, user_id: null }); } }
  for (const [k, s] of Object.entries(settings || {})) if (k.startsWith('n:') && s.name && !seen.has(k)) { seen.add(k); out.push({ name: s.name, user_id: null }); }
  return out;
}
// Winstpunten voor de familiestand (verdeling op verzoek van Marien, 22 dec 2026).
// De winnaar krijgt een aantal dat afhangt van het soort spel (kort, gemiddeld, lang) en van het aantal spelers. De rest
// krijgt daar een deel van, op plaats. Keer de factor van de speler, en altijd naar boven afgerond. De delen zijn zo gekozen
// dat een kind (× 1,3) dat één plek lager eindigt bijna evenveel krijgt, maar winnen altijd meer oplevert.
//   settings = instelling van het gezin: { <spel>: { size, win: { <aantal spelers>: punten } } }; leeg = standaard
export const SIZES = { short: { name: 'Kort', about: 'tot 30 minuten', win: 10 }, mid: { name: 'Gemiddeld', about: '30 tot 60 minuten', win: 15 }, long: { name: 'Lang', about: 'meer dan een uur', win: 20 } };
const SHARE = [1, .65, .45, .3, .2, .15, .1], PER_PLAYER = 2;
export const sizeOf = (settings, g) => { const s = ((settings || {})[g.id] || {}).size; return SIZES[s] ? s : g.minutes <= 30 ? 'short' : g.minutes <= 60 ? 'mid' : 'long'; };
export const defaultWin = (size, n) => SIZES[size].win + PER_PLAYER * Math.max(0, n - 2);
export const winPoints = (settings, g, n) => { const w = (((settings || {})[g.id] || {}).win || {})[n]; return Number.isInteger(w) && w > 0 ? w : defaultWin(sizeOf(settings, g), n); };
export const award = (win, place, factor = 1) => Math.ceil(+(win * SHARE[Math.min(place, SHARE.length) - 1] * factor).toFixed(6)); // toFixed: 10 × 1,1 is anders net 11,000…2
export const timeOf = g => g.time || `± ${g.minutes} min`;
// Winstpunten van één potje → [{ player, place, points, factor, on }]; on = hoort bij het gezin
export function awards(m, people, settings, roles) {
  const g = gameOf(m.game), n = m.players.length, win = g.id === QUICK.id ? defaultWin(SIZES[g.size(m)] ? g.size(m) : 'mid', n) : winPoints(settings, g, n);
  return g.standing(m).map(s => ({ ...s, ...personOf(people, s.player, roles) })).map(s => ({ player: s.player, place: s.place, factor: s.factor, on: s.on, points: award(win, s.place, s.factor) }));
}
// Wie hoort bij het gezin (on) en met welke factor. people = { <personKey>: { name, on, factor } }. Zonder instelling: gezinsleden wel, gasten
// niet; volwassenen 1, kinderen (gezinsrol child) 1,3. roles = Map personKey → rol.
export const CHILD = 1.3;
export const FACTORS = [1, 1.1, 1.2, CHILD, 1.4, 1.5, 1.75, 2, 2.5, 3];
export const rolesOf = members => new Map((members || []).map(m => [`u:${m.user_id}`, m.role]));
export function personOf(people, p, roles) {
  const k = personKey(p), s = (people || {})[k] || {}, f = s.factor === 1.25 ? CHILD : s.factor; // 1,25 bestond tot 3.34
  return { on: s.on ?? !!p.user_id, factor: FACTORS.includes(f) ? f : roles && roles.get(k) === 'child' ? CHILD : 1 };
}
// Het hele gezin: gezinsleden, en namen zonder account die zijn aangezet.
export const household = (ms, members, settings) => people(ms, members, settings).filter(p => personOf(settings, p).on);
export const withAll = (m, ps) => { const ks = new Set(m.players.map(personKey)); return ps.every(p => ks.has(personKey(p))); };
// Alle potjes samen. since = 'JJJJ-MM-DD' of '' (alles). whole = alleen potjes waar het hele gezin aan meedeed,
// met alleen het gezin in de lijst. Anders alle potjes, met iedereen die meedeed (ook gasten).
export function family(ms, members, people, settings, since = '', whole = false) {
  const map = new Map(), named = new Map((members || []).map(m => [`u:${m.user_id}`, m.name])), roles = rolesOf(members);
  const all = whole ? household(ms, members, people) : [];
  for (const m of finished(ms).filter(x => x.played_on >= since && withAll(x, all))) for (const a of awards(m, people, settings, roles).filter(a => a.on || !whole)) {
    const k = personKey(a.player), r = map.get(k) || { key: k, name: named.get(k) || a.player.name.trim(), factor: a.factor, played: 0, won: 0, points: 0 };
    r.played++; if (a.place === 1) r.won++; r.points += a.points; map.set(k, r);
  }
  const list = [...map.values()].map(r => ({ ...r, avg: r.points / r.played })).sort((a, b) => b.points - a.points || b.won - a.won || a.name.localeCompare(b.name, 'nl'));
  return sortBy(list, 'points');
}
// Zet een stand op volgorde van één kolom en deel de plaatsen uit; gelijk op het scherm = zelfde plaats, in de volgorde die er al
// was. Hoogste eerst, behalve bij de gemiddelde plek (spot): daar is laag het best.
export function sortBy(list, key) {
  const v = r => Math.round((r[key] ?? 0) * 10) * (key === 'spot' ? -1 : 1), out = list.slice().sort((a, b) => v(b) - v(a));
  let place = 0; return out.map((r, i) => { if (!i || v(out[i - 1]) !== v(r)) place = i + 1; return { ...r, place }; });
}
// Spellen die je het laatst speelde bovenaan; de rest op de gewone volgorde
export function recentFirst(games, ms) {
  const at = new Map(); for (const m of ms) if (!m.deleted && (m.created_at || '') > (at.get(m.game) || '')) at.set(m.game, m.created_at);
  return games.slice().sort((a, b) => (at.get(b.id) || '').localeCompare(at.get(a.id) || ''));
}
// Namen van spellen voor een losse uitslag: eerder gebruikte eerst, daarna de spellen met een eigen telling
export function titles(ms) {
  const seen = new Map();
  for (const m of finished(ms).filter(x => x.game === QUICK.id)) { const t = gameName(m), k = t.toLowerCase(); if (!seen.has(k)) seen.set(k, t); }
  for (const g of GAMES) if (!seen.has(g.name.toLowerCase())) seen.set(g.name.toLowerCase(), g.name);
  return [...seen.values()];
}
export const fmtAvg = n => (Math.round(n * 10) / 10).toLocaleString('nl-NL');

export function tileStatus(ms) {
  const a = active(ms)[0], f = finished(ms);
  if (a) return { line: `${gameOf(a.game).name}: nog bezig`, sub: gameOf(a.game).progress(a), today: true };
  if (!f.length) return { line: 'Wie wint er vanavond?', sub: GAMES.map(g => g.name).join(' of ') };
  return { line: `${names(winners(f[0]))} ${winners(f[0]).length > 1 ? 'wonnen' : 'won'} ${gameName(f[0])}`, sub: `${f.length} ${f.length === 1 ? 'potje' : 'potjes'} gespeeld` };
}

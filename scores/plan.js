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
// Een losse uitslag heeft geen punten: daar is het spel de ingevulde naam (title) en zijn avg en best null.
export const rankKey = m => m.game === QUICK.id ? `${m.game}:${gameName(m).trim().toLowerCase()}` : m.game;
export function ranking(ms, key) {
  const map = new Map();
  for (const m of finished(ms).filter(x => rankKey(x) === key)) for (const s of gameOf(m.game).standing(m)) {
    const k = personKey(s.player), r = map.get(k) || { key: k, name: s.player.name, played: 0, won: 0, sum: 0, best: null };
    r.played++; if (s.place === 1) r.won++;
    if (s.total != null) { r.sum += s.total; r.best = r.best == null ? s.total : Math.max(r.best, s.total); }
    map.set(k, r);
  }
  return [...map.values()].map(r => ({ ...r, avg: r.best == null ? null : r.sum / r.played })).sort((a, b) => b.won - a.won || (b.avg ?? 0) - (a.avg ?? 0) || a.name.localeCompare(b.name, 'nl'));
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
// Familiestand over alle spellen samen. Per potje: 1 punt voor meedoen en 1 punt voor elke speler die je verslaat
// (gelijk telt niet als verslagen), keer de factor van die speler. Zo telt elk spel even zwaar, hoe er ook geteld wordt.
//   people = instelling van het gezin: { <personKey>: { name, on, factor } }. Zonder instelling: gezinsleden wel,
//   gasten niet; factor 1. since = 'JJJJ-MM-DD' of '' (alles).
export const FACTORS = [1, 1.25, 1.5, 1.75, 2, 2.5, 3];
export const personOf = (people, p) => { const s = (people || {})[personKey(p)] || {}; return { on: s.on ?? !!p.user_id, factor: FACTORS.includes(s.factor) ? s.factor : 1 }; };
export function family(ms, members, people, since = '') {
  const map = new Map(), named = new Map((members || []).map(m => [`u:${m.user_id}`, m.name]));
  for (const m of finished(ms).filter(x => x.played_on >= since)) {
    const st = gameOf(m.game).standing(m);
    for (const s of st) {
      const k = personKey(s.player), set = personOf(people, s.player); if (!set.on) continue;
      const r = map.get(k) || { key: k, name: named.get(k) || s.player.name.trim(), factor: set.factor, played: 0, won: 0, raw: 0 };
      r.played++; if (s.place === 1) r.won++; r.raw += 1 + st.filter(o => o.place > s.place).length;
      map.set(k, r);
    }
  }
  const list = [...map.values()].map(r => ({ ...r, points: r.raw * r.factor })).sort((a, b) => b.points - a.points || b.won - a.won || a.name.localeCompare(b.name, 'nl'));
  list.forEach((r, i) => { const q = list[i - 1]; r.place = q && q.points === r.points ? q.place : i + 1; });
  return list;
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

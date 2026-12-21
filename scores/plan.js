// Spelscores — rekenwerk dat voor elk spel geldt (testbaar met node --test, zie tests/scores.test.mjs).
// De puntentelling van een spel zelf staat in games/<id>.js.
import { gameOf } from './games/index.js';

const alive = m => !m.deleted && gameOf(m.game);
const byDate = (a, b) => String(b.played_on).localeCompare(String(a.played_on)) || String(b.created_at).localeCompare(String(a.created_at));
export const active = ms => (ms || []).filter(m => alive(m) && !m.finished_at).sort(byDate);
export const finished = ms => (ms || []).filter(m => alive(m) && m.finished_at).sort(byDate);
export const isDone = m => m.rounds.length >= gameOf(m.game).rounds;
export const winners = m => gameOf(m.game).standing(m).filter(x => x.place === 1).map(x => x.player);

// Dezelfde speler in verschillende potjes: gezinslid op account, gast op naam.
export const personKey = p => p.user_id ? `u:${p.user_id}` : `n:${p.name.trim().toLowerCase()}`;

// Stand van een spel over alle uitgespeelde potjes: gewonnen, gespeeld, gemiddeld en beste score.
export function ranking(ms, game) {
  const map = new Map();
  for (const m of finished(ms).filter(x => x.game === game)) for (const s of gameOf(game).standing(m)) {
    const k = personKey(s.player), r = map.get(k) || { key: k, name: s.player.name, played: 0, won: 0, sum: 0, best: -Infinity };
    r.played++; r.sum += s.total; if (s.place === 1) r.won++; r.best = Math.max(r.best, s.total);
    map.set(k, r);
  }
  return [...map.values()].map(r => ({ ...r, avg: r.sum / r.played })).sort((a, b) => b.won - a.won || b.avg - a.avg || a.name.localeCompare(b.name, 'nl'));
}
// Wie kan er meedoen: gezinsleden, dan gasten uit eerdere potjes (laatste eerst).
export function people(ms, members) {
  const out = (members || []).map(m => ({ name: m.name || 'Gezinslid', user_id: m.user_id })), seen = new Set(out.map(personKey));
  for (const m of (ms || []).filter(x => !x.deleted).sort(byDate)) for (const p of m.players) { const k = personKey(p); if (!p.user_id && !seen.has(k)) { seen.add(k); out.push({ name: p.name, user_id: null }); } }
  return out;
}
export const fmtAvg = n => (Math.round(n * 10) / 10).toLocaleString('nl-NL');

export function tileStatus(ms) {
  const a = active(ms)[0], f = finished(ms);
  if (a) return { line: `${gameOf(a.game).name}: ronde ${Math.min(a.rounds.length + 1, gameOf(a.game).rounds)}`, sub: 'Nog bezig', today: true };
  if (!f.length) return { line: 'Wie wint er vanavond?', sub: 'Begin met Swapybara' };
  return { line: `${winners(f[0]).map(p => p.name).join(' en ')} won ${gameOf(f[0].game).name}`, sub: `${f.length} ${f.length === 1 ? 'potje' : 'potjes'} gespeeld` };
}

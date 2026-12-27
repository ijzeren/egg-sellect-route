// Brawl Stars-vergelijker — rekenwerk (testbaar met node --test, zie tests/brawl.test.mjs).
//   stats   = { <speltype>: { <knokker-id>: [potjes, gewonnen] } }, van de server (brawl_rates, laatste 14 dagen)
//   player  = { name, brawlers: { <knokker-id>: niveau } }, niveau 0 = onbekend (zelf aangevinkt)

// Speltypes in de volgorde van het scherm, met de code van Brawl Stars (die heet soms anders dan in het spel). Een onbekend (nieuw) speltype krijgt vanzelf een naam uit zijn code.
const MODES = [
  ['gemGrab', 'Gem Grab', '💎'], ['brawlBall', 'Brawl Ball', '⚽'], ['knockout', 'Knockout', '👊'], ['hotZone', 'Hot Zone', '🔥'],
  ['heist', 'Heist', '💰'], ['bounty', 'Bounty', '⭐'], ['deathmatch', 'Wipeout', '💥'], ['tagTeam', 'Duels', '🤺'], ['airHockey', 'Brawl Hockey', '🏒'], ['basketBrawl', 'Basket Brawl', '🏀'],
  ['deathmatch5v5', 'Wipeout 5v5', '💥'], ['brawlBall5V5', 'Brawl Ball 5v5', '⚽'], ['knockout5V5', 'Knockout 5v5', '👊'],
  ['soloShowdown', 'Solo Showdown', '💀'], ['duoShowdown', 'Duo Showdown', '👥'], ['trioShowdown', 'Trio Showdown', '👪'],
];
const KNOWN = new Map(MODES.map(([id, name, icon], i) => [id, { id, name, icon, i }]));
export function modeOf(id) {
  const words = String(id).replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/(\d) ?V ?(\d)/i, '$1v$2');
  return KNOWN.get(id) || { id, name: words[0].toUpperCase() + words.slice(1), icon: '🎮', i: 99 };
}
// Bij Showdown is er geen winnaar maar een plek
export const winText = mode => mode === 'soloShowdown' ? 'kans op de top 4' : /Showdown$/.test(mode) ? 'kans op de top 2' : 'winstkans';

export const MIN_GAMES = 30;     // minder potjes: te weinig om iets over een knokker te zeggen
const MIN_MODE = 1000;           // minder metingen: het speltype nog niet tonen
const PULL = 100;                // zoveel gemiddelde potjes tellen we erbij, zodat toeval bij weinig potjes niet bovenaan komt

const sum = (o, i) => Object.values(o || {}).reduce((n, x) => n + x[i], 0);
// Winstkansen van alle knokkers in een speltype, hoogste eerst → [{ id, games, rate }]
export function rates(stats, mode) {
  const m = (stats || {})[mode], total = sum(m, 0); if (!total) return [];
  const avg = sum(m, 1) / total;
  return Object.entries(m).filter(([, [g]]) => g >= MIN_GAMES).map(([id, [g, w]]) => ({ id: +id, games: g, rate: (w + PULL * avg) / (g + PULL) }))
    .sort((a, b) => b.rate - a.rate || b.games - a.games || a.id - b.id);
}
export const pct = r => `${Math.round(r * 100)}%`;

// Speltypes waar genoeg over bekend is; wat nu te spelen is eerst → [{ …modeOf, maps: [kaart] }]
export function modes(stats, rotation, now = Date.now()) {
  const maps = new Map();
  for (const r of rotation || []) if (Date.parse(r.until) > now && !(Date.parse(r.from) > now)) maps.set(r.mode, [...(maps.get(r.mode) || []), r.map].filter(Boolean));
  return Object.keys(stats || {}).filter(id => sum(stats[id], 0) >= MIN_MODE).map(id => ({ ...modeOf(id), now: maps.has(id), maps: maps.get(id) || [] }))
    .sort((a, b) => b.now - a.now || a.i - b.i || a.name.localeCompare(b.name));
}

export const owns = (p, id) => !!p && Object.hasOwn(p.brawlers || {}, id);
export const count = p => Object.keys((p && p.brawlers) || {}).length;
export const level = (p, id) => (p && p.brawlers && p.brawlers[id]) || 0;
// Veel lager dan de sterkste knokker van deze speler: dan zegt de winstkans weinig, want je bent zwakker dan de rest.
const GAP = 2;
export function weak(p, id) { const l = level(p, id); return l > 0 && l < Math.max(...Object.values(p.brawlers)) - GAP; }

// Beste knokkers van een speler in een speltype. strong = knokkers met een laag niveau overslaan.
export const picks = (stats, mode, p, strong) => rates(stats, mode).filter(r => owns(p, r.id) && !(strong && weak(p, r.id)));
// Sterker dan de beste van de speler, maar nog niet in bezit
export function missing(stats, mode, p, n = 5) {
  const top = picks(stats, mode, p)[0];
  return rates(stats, mode).filter(r => !owns(p, r.id) && (!top || r.rate > top.rate)).slice(0, n);
}
// Speltypes waar een knokker goed in is, beste eerst → [{ mode, rate, games, place, of }]
export function byMode(stats, id, rotation) {
  return modes(stats, rotation).map(m => { const l = rates(stats, m.id), i = l.findIndex(r => r.id === id); return i < 0 ? null : { mode: m, ...l[i], place: i + 1, of: l.length }; })
    .filter(Boolean).sort((a, b) => a.place / a.of - b.place / b.of);
}

// Wijziging van het aanvinkscherm op de nieuwste gegevens van de server zetten: alleen wat er aan of uit ging.
export function applyOwned(server, before, after) {
  const out = { ...server };
  for (const id of after) if (!before.has(id) && !(id in out)) out[id] = 0;
  for (const id of before) if (!after.has(id)) delete out[id];
  return out;
}

export function tileStatus(d) {
  const ps = (d && d.players) || [];
  if (!ps.length) return { line: 'Welke knokker kies je?', sub: '' };
  return { line: 'Wie kies je vandaag?', sub: ps.slice(0, 3).map(p => `${p.name}: ${count(p)}`).join(' · ') + ' knokkers' };
}

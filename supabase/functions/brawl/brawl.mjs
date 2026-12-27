// Brawl Stars: antwoorden van de API's omzetten naar wat wij bewaren.
// Puur (geen netwerk), zodat tests/brawl.test.mjs het met node kan testen. De aanroepen zelf staan in index.ts.
//
// Bronnen:
//   - api.brawlapi.com (van Brawlify, zonder sleutel): alle knokkers met plaatje, soort en zeldzaamheid.
//   - de officiële API van Supercell (met sleutel): knokkers van een speler, laatste 25 potjes, ranglijst, wat er nu te spelen is.
// Winstkansen geeft geen van beide. Die tellen we zelf uit de potjes van spelers op de ranglijst.

export const MAX_AGE_DAYS = 3;   // oudere potjes tellen niet mee; brawl_seen bewaart 5 dagen, dus nooit dubbel
const DAY = 864e5;

// "#2pp o8" → "2PP08". Supercell gebruikt de letter O niet, wel het cijfer 0: fout getypt = verbeteren.
export function normTag(text) {
  const t = String(text ?? '').trim().toUpperCase().replace(/^#/, '').replace(/[\s-]/g, '').replace(/O/g, '0');
  return /^[0289PYLQGRJCUV]{3,14}$/.test(t) ? t : null;
}

// "MR. P" → "Mr. P", "8-BIT" → "8-Bit", "R-T" blijft "R-T" (de officiële API geeft alles in hoofdletters)
export const niceName = s => String(s ?? '').trim().toLowerCase().replace(/(^|[\s\-&.])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).slice(0, 40);

const https = u => typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : '';

// Lijst van BrawlAPI, aangevuld met wat alleen de officiële API kent (nieuwe knokkers staan daar soms eerder in).
export function brawlerRows(list, official = []) {
  const map = new Map();
  for (const b of Array.isArray(list) ? list : []) {
    if (!b || !Number.isInteger(b.id) || !b.name || b.released === false) continue;
    map.set(b.id, { id: b.id, name: String(b.name).trim().slice(0, 40), class: String(b.class?.name ?? '').slice(0, 40), rarity: String(b.rarity?.name ?? '').slice(0, 40), image: https(b.imageUrl2) || https(b.imageUrl) });
  }
  for (const b of Array.isArray(official) ? official : []) {
    if (b && Number.isInteger(b.id) && b.name && !map.has(b.id)) map.set(b.id, { id: b.id, name: niceName(b.name), class: '', rarity: '', image: '' });
  }
  return [...map.values()];
}

// Knokkers van een speler → { "16000000": 11, … } (niveau 1 tot en met 11)
export function ownedOf(player) {
  const out = {};
  for (const b of player?.brawlers ?? []) if (Number.isInteger(b?.id)) out[b.id] = Math.min(99, Math.max(0, Math.trunc(b.power) || 0));
  return out;
}

// "20261226T101500.000Z" → milliseconden, of NaN
export const battleMs = t => { const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)/.exec(String(t ?? '')); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : NaN; };

// Showdown heeft geen winnaar maar een plek. Dit telt bij ons als gewonnen: top 4 van 10, of top 2 bij teams.
const TOP = { soloShowdown: 4, duoShowdown: 2, trioShowdown: 2 };
const TYPES = new Set(['ranked', 'soloRanked', 'teamRanked']); // 'ranked' = gewoon om bekers; geen vriendschappelijke potjes of toernooien
const modeId = m => typeof m === 'string' && /^[A-Za-z][A-Za-z0-9]{1,39}$/.test(m) && m !== 'unknown' ? m : null;
const ids = p => (p?.brawlers ?? [p?.brawler]).map(b => b?.id).filter(Number.isInteger);

// Eén potje uit de potjeslijst van speler `tag` → { k, d, m, s: [[knokker, 1 of 0], …] }, of null als het niet meetelt.
// k herkent hetzelfde potje als we het ook bij een andere speler tegenkomen.
export function battleOf(item, tag, now = Date.now()) {
  const b = item?.battle, at = battleMs(item?.battleTime);
  if (!b || !(at <= now + DAY) || at < now - MAX_AGE_DAYS * DAY || !TYPES.has(b.type)) return null;
  const mode = modeId(item.event?.mode) || modeId(b.mode); // battle.mode is te grof: Brawl Hockey heet daar ook brawlBall
  if (!mode) return null;
  const sides = Array.isArray(b.teams) ? b.teams : (Array.isArray(b.players) ? b.players.map(p => [p]) : []);
  const own = '#' + tag, mine = sides.findIndex(t => Array.isArray(t) && t.some(p => p?.tag === own));
  if (mine < 0) return null;
  let s, who;
  if (mode in TOP) {
    // Alleen de plek van deze speler (en zijn team) staat erin: de anderen tellen we niet, en elke speler is een eigen meting.
    if (!Number.isInteger(b.rank) || b.rank < 1) return null;
    const win = b.rank <= TOP[mode] ? 1 : 0;
    s = sides[mine].filter(p => p.tag === own).flatMap(ids).map(id => [id, win]);
    who = own;
  } else {
    if (sides.length !== 2 || !['victory', 'defeat'].includes(b.result)) return null; // gelijkspel of tegen robots
    const won = b.result === 'victory' ? mine : 1 - mine;
    s = sides.flatMap((t, i) => t.flatMap(ids).map(id => [id, i === won ? 1 : 0]));
    who = sides.flat().map(p => p.tag).sort().join('');
  }
  return s.length ? { k: `${item.battleTime.slice(0, 15)}:${hash(who)}`, d: new Date(at).toISOString().slice(0, 10), m: mode, s } : null;
}
// Korte vaste code (cyrb53) zodat we geen spelerstags van vreemden bewaren
function hash(str) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

// Wat er nu te spelen is → [{ mode, map, until }]
export function rotationOf(list) {
  return (Array.isArray(list) ? list : []).map(x => ({ mode: modeId(x?.event?.mode), map: String(x?.event?.map ?? '').slice(0, 60), from: battleMs(x?.startTime), until: battleMs(x?.endTime) }))
    .filter(x => x.mode && x.until).map(x => ({ mode: x.mode, map: x.map, from: new Date(x.from || 0).toISOString(), until: new Date(x.until).toISOString() }));
}

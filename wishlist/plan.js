// Verlanglijstje — rekenwerk zonder scherm (testbaar met node --test, zie tests/wishlist.test.mjs).
//
// Een wens (wishes) hoort bij een gezinslid (user_id) of bij een naam zonder account (for_name).
// Een lijst heeft een sleutel: 'u:<user_id>' of 'n:<naam>'.
// Wie iets koopt (wish_claims) komt van de server; van je eigen wensen krijg je die nooit te zien.

export const OCCASIONS = [['', 'Maakt niet uit'], ['birthday', 'Verjaardag'], ['xmas', 'Kerst']];
export const occasionLabel = o => o ? (OCCASIONS.find(x => x[0] === o) || ['', ''])[1] : '';

export const keyOf = w => w.user_id ? `u:${w.user_id}` : `n:${String(w.for_name).trim().toLowerCase()}`;
export const isOpen = w => !w.deleted && !w.received_at;
const byNew = (a, b) => String(b.created_at).localeCompare(String(a.created_at));
// Open wensen van één lijst, nieuwste eerst. Met een gelegenheid: ook wat voor beide mag.
export const openList = (wishes, key, occasion = '') => (wishes || []).filter(w => isOpen(w) && keyOf(w) === key && (!occasion || !w.occasion || w.occasion === occasion)).sort(byNew);
export const received = (wishes, key) => (wishes || []).filter(w => !w.deleted && w.received_at && keyOf(w) === key).sort((a, b) => String(b.received_at).localeCompare(String(a.received_at)));

// Lijsten van de anderen: eerst de gezinsleden, dan namen zonder account.
export function others(wishes, members, userId) {
  const out = (members || []).filter(m => m.user_id !== userId).map(m => ({ key: `u:${m.user_id}`, name: m.name || 'Gezinslid', account: true }));
  const names = new Map();
  for (const w of wishes || []) if (!w.deleted && !w.user_id && !names.has(keyOf(w))) names.set(keyOf(w), { key: keyOf(w), name: String(w.for_name).trim(), account: false });
  return out.concat([...names.values()].sort((a, b) => a.name.localeCompare(b.name, 'nl'))).map(l => ({ ...l, count: openList(wishes, l.key).length }));
}

// '29,95' / '€ 1.299' / '15' → centen; leeg → null; onzin → NaN
export function parsePrice(s) {
  let t = String(s || '').replace(/[€\s]/g, '').replace(/,-+$/, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  return /^\d{1,6}(\.\d{1,2})?$/.test(t) ? Math.round(parseFloat(t) * 100) : NaN;
}
export const fmtPrice = c => c == null ? '' : `€ ${Math.floor(c / 100).toLocaleString('nl-NL')}${c % 100 ? ',' + String(c % 100).padStart(2, '0') : ''}`;

// Link: https:// erbij als het ontbreekt; alleen http(s). Leeg → '', geen link → null.
export function cleanUrl(s) {
  const t = String(s || '').trim(); if (!t) return '';
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[^/]+\.[^/]+:\d/.test(t) ? t : 'https://' + t);
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') && u.href.length <= 1000 ? u.href : null;
  } catch (e) { return null; }
}
export const host = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };

// Tekst om te delen, bijv. met opa en oma in WhatsApp.
export const shareText = (name, list) => [`Verlanglijstje van ${name}`, ...list.map(w => `• ${w.title}${w.price_cents != null ? ` (${fmtPrice(w.price_cents)})` : ''}${w.note ? ` – ${w.note}` : ''}${w.url ? `\n  ${w.url}` : ''}`)].join('\n');

// Tegel in de hub. Bewust niets over wat er al gekocht is: iemand kan meekijken.
export function tileStatus(wishes, userId) {
  const mine = openList(wishes, `u:${userId}`).length, rest = (wishes || []).filter(w => isOpen(w) && w.user_id !== userId).length;
  return { line: mine ? `${mine} ${mine === 1 ? 'wens' : 'wensen'} op je lijst` : 'Wat wil jij graag hebben?', sub: rest ? `${rest} van de anderen` : '' };
}

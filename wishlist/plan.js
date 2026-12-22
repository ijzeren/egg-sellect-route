// Verlanglijstje — rekenwerk zonder scherm (testbaar met node --test, zie tests/wishlist.test.mjs).
//
// Een lijst (wish_lists) hoort bij een gezinslid (user_id) of bij een naam zonder account (for_name); iemand kan er meer
// hebben. Een wens (wishes) staat op één lijst (list_id). Wie iets koopt (wish_claims) komt van de server; van je eigen
// wensen krijg je die nooit te zien.

export const OCCASIONS = [['', 'Maakt niet uit'], ['birthday', 'Verjaardag'], ['xmas', 'Kerst']];
export const occasionLabel = o => o ? (OCCASIONS.find(x => x[0] === o) || ['', ''])[1] : '';
export const VISIBILITY = [['private', 'Privé'], ['family', 'Gezin'], ['public', 'Openbaar']];
export const VIS_ABOUT = {
  private: 'Alleen jij ziet deze lijst.',
  family: 'Iedereen in je gezin met deze app ziet deze lijst.',
  public: 'Je gezin en iedereen met de link ziet deze lijst, ook zonder account.',
};
export const visLabel = v => (VISIBILITY.find(x => x[0] === v) || ['', ''])[1];

export const isOpen = w => !w.deleted && !w.received_at;
const byNew = (a, b) => String(b.created_at).localeCompare(String(a.created_at));
const byOld = (a, b) => String(a.created_at).localeCompare(String(b.created_at));
// Open wensen van één lijst, nieuwste eerst. Met een gelegenheid: ook wat voor beide mag.
export const openList = (wishes, listId, occasion = '') => (wishes || []).filter(w => isOpen(w) && w.list_id === listId && (!occasion || !w.occasion || w.occasion === occasion)).sort(byNew);
export const received = (wishes, userId) => (wishes || []).filter(w => !w.deleted && w.received_at && w.user_id === userId).sort((a, b) => String(b.received_at).localeCompare(String(a.received_at)));

export const mine = (lists, userId) => (lists || []).filter(l => !l.deleted && l.user_id === userId).sort(byOld);
export const sameOwner = (a, b) => a.user_id ? a.user_id === b.user_id : !b.user_id && String(a.for_name).trim().toLowerCase() === String(b.for_name).trim().toLowerCase();
export const ownerName = (list, members) => list.user_id ? ((members || []).find(m => m.user_id === list.user_id) || {}).name || 'Gezinslid' : String(list.for_name).trim();
// Lijsten van de anderen per persoon: eerst de gezinsleden (ook zonder lijst), dan namen zonder account.
export function others(lists, members, userId) {
  const out = (members || []).filter(m => m.user_id !== userId).map(m => ({ name: m.name || 'Gezinslid', account: true, lists: mine(lists, m.user_id) }));
  const names = [];
  for (const l of (lists || []).filter(x => !x.deleted && !x.user_id).sort(byOld)) {
    const g = names.find(x => sameOwner(x.lists[0], l));
    if (g) g.lists.push(l); else names.push({ name: String(l.for_name).trim(), account: false, lists: [l] });
  }
  return out.concat(names.sort((a, b) => a.name.localeCompare(b.name, 'nl')));
}

// Adres van de openbare pagina. Het geheime deel staat achter de # en gaat dus nooit mee naar een server.
export const shareUrl = (base, token) => new URL('list.html#' + token, base).href;
export const tokenFrom = hash => (String(hash || '').match(/^#([0-9a-f]{32})$/) || [])[1] || '';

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
  const own = (wishes || []).filter(w => isOpen(w) && w.user_id === userId).length, rest = (wishes || []).filter(w => isOpen(w) && w.user_id !== userId).length;
  return { line: own ? `${own} ${own === 1 ? 'wens' : 'wensen'} van jou` : 'Wat wil jij graag hebben?', sub: rest ? `${rest} van de anderen` : '' };
}

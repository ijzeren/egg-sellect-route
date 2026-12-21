// Paklijsten — rekenwerk zonder scherm (testbaar met node --test, zie tests/packing.test.mjs).
//
// Een lijst (pack_lists) heeft regels (pack_items) met een kopje (section), bijv. 'Kleding' of een naam.

const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => iso(new Date());
const pd = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d, 12); };
const DAYS = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'], MON = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
export const daysTo = (s, now = today()) => Math.round((pd(s) - pd(now)) / 864e5);
// "vandaag", "morgen", "over 5 dagen (za 4 jul)", "za 4 jul"
export function when(s, now = today()) {
  if (!s) return '';
  const n = daysTo(s, now), d = pd(s), day = `${DAYS[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}${d.getFullYear() !== pd(now).getFullYear() && n > 60 ? ` ${d.getFullYear()}` : ''}`;
  return n === 0 ? 'vandaag' : n === 1 ? 'morgen' : n > 1 && n <= 14 ? `over ${n} dagen (${day})` : day;
}

export const live = l => (l.items || []).filter(i => !i.deleted);
export const progress = l => { const it = live(l), done = it.filter(i => i.done_at).length; return { done, total: it.length, left: it.length - done, pct: it.length ? Math.round(done / it.length * 100) : 0 }; };
// Open lijsten: eerst met een datum die nog komt (eerste vertrek boven), daarna de nieuwste.
export function openLists(lists, now = today()) {
  const k = l => l.on_date && l.on_date >= now ? l.on_date : '9999';
  return (lists || []).filter(l => !l.deleted && !l.archived_at).sort((a, b) => k(a).localeCompare(k(b)) || String(b.created_at).localeCompare(String(a.created_at)));
}
export const archived = lists => (lists || []).filter(l => !l.deleted && l.archived_at).sort((a, b) => String(b.archived_at).localeCompare(String(a.archived_at)));

const bySort = (a, b) => a.sort - b.sort || String(a.created_at).localeCompare(String(b.created_at)) || String(a.id).localeCompare(String(b.id));
// Per kopje, in de volgorde waarin de kopjes op de lijst kwamen; zonder kopje eerst.
export function groups(l, hideDone = false) {
  const out = new Map([['', { name: '', items: [], left: 0, total: 0 }]]);
  for (const i of live(l).sort(bySort)) {
    const key = i.section.trim().toLowerCase();
    if (!out.has(key)) out.set(key, { name: i.section.trim(), items: [], left: 0, total: 0 });
    const g = out.get(key); g.total++; if (!i.done_at) g.left++;
    if (!hideDone || !i.done_at) g.items.push(i);
  }
  return [...out.values()].filter(g => g.total);
}
export const sections = l => groups(l).map(g => g.name).filter(Boolean);

// Invoer splitsen: elke regel (geplakt lijstje) of komma is een eigen ding. '1,5 liter water' blijft heel.
export const splitInput = s => String(s || '').split(/\n|,(?!\d)/).map(x => x.replace(/^\s*(?:[-•*]|\[[ x]?\])\s+/i, '').trim().slice(0, 100)).filter(Boolean);
export const nextSort = l => live(l).reduce((m, i) => Math.max(m, i.sort), 0) + 1;

// Nieuwe regels uit een voorbeeld of een bestaande lijst (alles weer open)
export const rowsFromTemplate = t => t.sections.flatMap(([section, items]) => items.map(title => ({ section, title }))).map((r, i) => ({ ...r, sort: i + 1 }));
export const rowsFromList = l => groups(l).flatMap(g => g.items).map((i, n) => ({ section: i.section, title: i.title, sort: n + 1 }));

const BASE = [['Papieren en geld', ['Paspoort of ID-kaart', 'Zorgpas', 'Bankpas', 'Reservering']], ['Toilettas', ['Tandenborstels', 'Tandpasta', 'Shampoo', 'Deodorant', 'Medicijnen', 'Pleisters']], ['Elektronica', ['Telefoonopladers', 'Powerbank', 'Koptelefoon']]];
const LEAVE = ['Voor vertrek', ['Afval buiten', 'Ramen en deuren dicht', 'Verwarming lager', 'Koelkast nakijken', 'Planten water geven']];
export const TEMPLATES = [
  { id: 'summer', name: 'Zomervakantie', sections: [...BASE, ['Kleding', ['Ondergoed', 'Sokken', 'T-shirts', 'Korte broeken', 'Trui of vest', 'Pyjama', 'Slippers', 'Regenjas']], ['Zon en strand', ['Zwemkleding', 'Zonnebrand', 'Zonnebril', 'Pet of hoed', 'Strandlakens', 'Aftersun']], ['Onderweg', ['Eten en drinken', 'Spelletjes', 'Boeken']], LEAVE] },
  { id: 'winter', name: 'Wintersport', sections: [...BASE, ['Kleding', ['Thermokleding', 'Skisokken', 'Skibroek', 'Ski-jas', 'Truien', 'Pyjama', 'Warme schoenen']], ['Op de piste', ['Handschoenen', 'Muts', 'Skibril', 'Helm', 'Nekwarmer', 'Zonnebrand', 'Lippenbalsem', 'Skipas']], ['Auto', ['Sneeuwkettingen', 'IJskrabber', 'Tolvignet']], LEAVE] },
  { id: 'camping', name: 'Kamperen', sections: [...BASE, ['Kleding', ['Ondergoed', 'Sokken', 'T-shirts', 'Lange broek', 'Warme trui', 'Regenjas', 'Slippers', 'Pyjama']], ['Tent en slapen', ['Tent', 'Haringen en hamer', 'Slaapzakken', 'Matjes', 'Pomp', 'Kussens', 'Zaklamp']], ['Koken', ['Kooktoestel', 'Gas', 'Aansteker', 'Pannen', 'Borden en bestek', 'Blikopener', 'Afwasspullen', 'Theedoeken']], LEAVE] },
  { id: 'weekend', name: 'Weekend weg', sections: [['Mee', ['ID-kaart', 'Bankpas', 'Telefoonoplader', 'Tandenborstel', 'Toilettas', 'Medicijnen']], ['Kleding', ['Ondergoed', 'Sokken', 'Shirts', 'Trui', 'Pyjama', 'Jas']], LEAVE] },
];

// Tegel in de hub: de eerste lijst die nog niet klaar is.
export function tileStatus(lists, now = today()) {
  const open = openLists(lists, now);
  if (!open.length) return { line: 'Nieuwe vakantie? Maak een lijst', sub: '' };
  const l = open[0], p = progress(l), soon = !!l.on_date && daysTo(l.on_date, now) >= 0 && daysTo(l.on_date, now) <= 3;
  return { line: p.total ? (p.left ? `${l.name}: nog ${p.left}` : `${l.name}: alles afgevinkt`) : l.name, sub: l.on_date ? when(l.on_date, now) : open.length > 1 ? `${open.length} lijsten` : '', today: soon && p.left > 0 };
}

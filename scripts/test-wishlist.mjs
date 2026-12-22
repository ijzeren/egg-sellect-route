#!/usr/bin/env node
// Rechtentest (lokaal) voor Verlanglijstje: privé, gezin, openbaar met een link, afvinken door bezoekers, en een vreemde
// met een eigen gezin die niets van andere gezinnen ziet. Maakt zelf twee testgezinnen; heeft geen productiekopie nodig.
//
//   npx supabase start … && node scripts/test-wishlist.mjs
//
// Praat alleen met de lokale Supabase (127.0.0.1).
const URL = 'http://127.0.0.1:54321', KEY = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH', run = Date.now();
async function login(name) {
  const r = await fetch(URL + '/auth/v1/signup', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${name}-${run}@test.local`, password: 'lokaal-123456' }) });
  const d = await r.json(); return { tok: d.access_token, id: d.user.id };
}
async function call(u, path, body, method = body ? 'POST' : 'GET', prefer = 'return=representation') {
  const r = await fetch(`${URL}/rest/v1/${path}`, { method, headers: { apikey: KEY, 'Content-Type': 'application/json', Prefer: prefer, ...(u ? { Authorization: 'Bearer ' + u.tok } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let d; try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  return { ok: r.ok, d };
}
const res = [], check = (name, cond, extra) => { res.push(!!cond); console.log(`${cond ? '✓' : '✗'} ${name}${cond ? '' : ' ' + JSON.stringify(extra)}`); };
const none = r => !r.ok || !Array.isArray(r.d) || r.d.length === 0;

const A = await login('anna'), B = await login('bram'), X = await login('vreemde');
const T = (await call(A, 'rpc/create_team', { p_name: 'Test A', p_member_name: 'Anna', p_apps: ['wishlist'] })).d;
const code = (await call(A, 'rpc/create_invite', { p_team: T })).d;
await call(B, 'rpc/join_team', { p_code: code, p_member_name: 'Bram' });
const TX = await call(X, 'rpc/create_team', { p_name: 'Test X', p_member_name: 'Xena', p_apps: ['wishlist', 'eggs', 'finance', 'packing', 'scores', 'agenda', 'groceries', 'lending', 'recipes', 'rentals', 'training'] });
check('vreemde maakt zelf een gezin', TX.ok, TX);

const list = async (u, o) => (await call(u, 'wish_lists', { team_id: T, user_id: u.id, ...o })).d[0];
const fam = await list(A, { title: 'Verjaardag' }), priv = await list(A, { title: 'Geheim', visibility: 'private' }), pub = await list(A, { title: 'Kerst', visibility: 'public', token: '0'.repeat(32) });
check('drie lijsten voor één persoon', fam && priv && pub);
check('alleen de openbare lijst heeft een link, en die maakt de database', !fam.token && !priv.token && /^[0-9a-f]{32}$/.test(pub.token) && pub.token !== '0'.repeat(32));
const wish = async (u, l, title) => { const r = await call(u, 'wishes', { team_id: T, user_id: u.id, list_id: l.id, title }); return r.ok ? r.d[0] : null; };
const wf = await wish(A, fam, 'Boek'), wp = await wish(A, priv, 'Ring'), wk = await wish(A, pub, 'Lego'), wk2 = await wish(A, pub, 'Bal');
check('wensen op elke lijst', wf && wp && wk && wk2);

const seen = await call(B, 'wish_lists?select=id'), sw = await call(B, 'wishes?select=id');
check('gezinslid ziet gezin en openbaar, niet privé', seen.d.length === 2 && !seen.d.some(l => l.id === priv.id) && sw.d.length === 3 && !sw.d.some(w => w.id === wp.id), [seen, sw]);
check('gezinslid mag niets op andermans lijst zetten', !(await wish(B, fam, 'x')));
check('gezinslid mag andermans lijst niet aanpassen', none(await call(B, `wish_lists?id=eq.${fam.id}`, { visibility: 'public' }, 'PATCH')));
check('gezinslid kan geen privéwens kiezen', !(await call(B, 'wish_claims', { wish_id: wp.id, team_id: T, user_id: B.id }, 'POST', 'return=minimal')).ok);
check('geen lijst op naam van een ander', !(await call(B, 'wish_lists', { team_id: T, user_id: A.id, title: 'x' })).ok);

check('vreemde ziet geen lijsten, wensen of leden', (await Promise.all(['wish_lists', 'wishes', 'wish_claims?select=wish_id', `team_members?team_id=eq.${T}`, `teams?id=eq.${T}`].map(p => call(X, p)))).every(none));
check('vreemde kan niets toevoegen', !(await wish(X, fam, 'x')) && !(await call(X, 'wish_lists', { team_id: T, user_id: X.id, title: 'x' })).ok);
check('zonder account geen tabellen', (await Promise.all(['wish_lists', 'wishes', 'wish_claims', 'teams', 'team_members'].map(p => call(null, p)))).every(r => !r.ok));
check('hulpfuncties niet van buiten te gebruiken', !(await call(null, 'rpc/wish_public_find', { p_token: pub.token })).ok && !(await call(X, 'rpc/wish_public_find', { p_token: pub.token })).ok);

const K1 = crypto.randomUUID(), K2 = crypto.randomUUID();
const view = async (u, k, extra) => (await call(u, 'rpc/wish_public_list', { p_token: pub.token, p_key: k, ...extra })).d;
const tick = (u, k, w, on = true, extra) => call(u, 'rpc/wish_public_claim', { p_token: pub.token, p_wish: w.id, p_key: k, p_name: 'Oma', p_on: on, ...extra });
let v = await view(null, K1);
check('openbare lijst zonder account', v && v.name === 'Anna' && v.title === 'Kerst' && v.wishes.length === 2 && v.claims, v);
check('geen id’s van personen of gezin naar buiten', !JSON.stringify(v).includes(A.id) && !JSON.stringify(v).includes(T));
check('verkeerde of lege link geeft niets', (await call(null, 'rpc/wish_public_list', { p_token: 'f'.repeat(32) })).d === null && (await call(null, 'rpc/wish_public_list', { p_token: null })).d === null);
check('bezoeker vinkt af', (await tick(null, K1, wk)).d === 'ok');
check('tweede bezoeker: al geregeld', (await tick(null, K2, wk)).d === 'taken');
v = await view(null, K2); const row = v.wishes.find(w => w.id === wk.id);
check('ander ziet geregeld, zonder naam', row.taken && !row.mine && !JSON.stringify(v).includes('Oma'));
check('eigen vinkje herkend', (await view(null, K1)).wishes.find(w => w.id === wk.id).mine);
await tick(null, K2, wk, false);
check('ander kan het vinkje niet weghalen', (await view(null, K1)).wishes.find(w => w.id === wk.id).taken);
check('wens van een andere lijst kan niet via deze link', !(await tick(null, K1, wf)).ok && !(await tick(null, K1, wp)).ok);

const own = await view(A, K1), own2 = await view(null, K1, { p_viewer: A.id });
check('eigenaar ziet nooit wat is afgevinkt', own.own && own2.own && !JSON.stringify([own, own2]).match(/taken|mine|Oma/), own);
const e1 = await tick(A, K1, wk), e2 = await tick(A, K1, wk2);
check('eigenaar krijgt altijd dezelfde fout', !e1.ok && !e2.ok && e1.d.message === e2.d.message);
check('eigenaar ziet geen wish_claims', none(await call(A, 'wish_claims?select=wish_id')));
const fc = await call(B, 'wish_claims?select=wish_id,user_id,guest_name');
check('gezin ziet wie (Oma)', fc.d.length === 1 && fc.d[0].guest_name === 'Oma' && fc.d[0].user_id === null, fc);
check('sleutel van de bezoeker blijft op de server', !(await call(B, 'wish_claims?select=guest_key')).ok);
check('gezinslid geeft een vergissing vrij', (await call(B, `wish_claims?wish_id=eq.${wk.id}`, null, 'DELETE', 'return=minimal')).ok && !(await view(null, K1)).wishes.find(w => w.id === wk.id).taken);
await tick(B, K2, wk);
check('gezinslid vinkt via de link af als zichzelf', (await call(B, 'wish_claims?select=user_id')).d[0].user_id === B.id);

const features = f => call(A, `team_apps?team_id=eq.${T}&app=eq.wishlist`, { settings: { features: f } }, 'PATCH');
await features({ share: 'off' }); check('functie delen uit: link werkt niet', (await view(null, K1)) === null);
await features({ claims: 'off' }); check('functie Ik koop dit uit: niet afvinken', !(await view(null, K1)).claims && !(await tick(null, K1, wk2)).ok);
await features({});
const off = (await call(A, `wish_lists?id=eq.${pub.id}`, { visibility: 'private' }, 'PATCH')).d[0];
check('niet meer openbaar: oude link werkt niet', off.token === null && (await view(null, K1)) === null);
const again = (await call(A, `wish_lists?id=eq.${pub.id}`, { visibility: 'public' }, 'PATCH')).d[0];
check('opnieuw openbaar: nieuwe link', again.token && again.token !== pub.token && (await view(null, K1)) === null);

const opa = (await call(B, 'wish_lists', { team_id: T, for_name: 'Opa', title: 'Opa 80', visibility: 'private' })).d[0];
check('privélijst voor iemand zonder account: alleen de maker', opa && none(await call(A, `wish_lists?id=eq.${opa.id}`)));
check('wens verhuizen kan niet naar een lijst van een ander', !(await call(A, `wishes?id=eq.${wk.id}`, { list_id: opa.id }, 'PATCH')).ok);
check('wens verhuizen naar eigen lijst', (await call(A, `wishes?id=eq.${wf.id}`, { list_id: priv.id }, 'PATCH')).d[0].list_id === priv.id);
const oldApp = await call(B, 'wishes', { team_id: T, user_id: B.id, title: 'Zonder lijst' });
check('vorige versie van de app (zonder lijst) blijft werken', oldApp.ok && oldApp.d[0].list_id, oldApp);
check('vorige versie: niet op naam van een ander', !(await call(B, 'wishes', { team_id: T, user_id: A.id, title: 'x' })).ok);
await call(A, `wish_lists?id=eq.${again.id}`, { deleted: true }, 'PATCH');
check('verwijderde lijst: link en wensen weg', (await call(null, 'rpc/wish_public_list', { p_token: again.token })).d === null && none(await call(B, `wishes?list_id=eq.${again.id}`)));

console.log(`\n${res.filter(Boolean).length} van ${res.length} goed`);
process.exit(res.every(Boolean) ? 0 : 1);

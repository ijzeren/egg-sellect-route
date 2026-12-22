// Verlanglijstje: lijsten, prijs en link lezen, delen en de tegel (wishlist/plan.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../wishlist/plan.js';

const w = o => ({ id: o.title, list_id: 'l1', user_id: 'a', for_name: '', title: 'x', note: '', url: '', price_cents: null, occasion: '', received_at: null, deleted: false, created_at: '2026-12-01', ...o });
const l = o => ({ id: 'l1', user_id: 'a', for_name: '', title: 'Verjaardag', visibility: 'family', token: null, deleted: false, created_at: '2026-12-01', ...o });

test('wensen per lijst, met gelegenheid en gekregen', () => {
  const ws = [w({ title: 'Lego' }), w({ title: 'Boek', occasion: 'xmas', created_at: '2026-12-02' }), w({ title: 'Ring', list_id: 'l2' }), w({ title: 'Oud', received_at: '2026-12-01' })];
  assert.deepEqual(W.openList(ws, 'l1').map(x => x.title), ['Boek', 'Lego']);
  assert.deepEqual(W.openList(ws, 'l1', 'birthday').map(x => x.title), ['Lego'], 'maakt niet uit telt overal mee');
  assert.deepEqual(W.received(ws, 'a').map(x => x.title), ['Oud']);
});

test('meer lijsten per persoon; anderen gegroepeerd, ook zonder account', () => {
  const ls = [l({}), l({ id: 'l2', title: 'Kerst', created_at: '2026-12-02' }), l({ id: 'l3', deleted: true }), l({ id: 'o1', user_id: null, for_name: 'Opa ' }), l({ id: 'o2', user_id: null, for_name: 'opa' })];
  assert.deepEqual(W.mine(ls, 'a').map(x => x.id), ['l1', 'l2']);
  assert.deepEqual(W.others(ls, [{ user_id: 'a', name: 'A' }, { user_id: 'b', name: 'B' }], 'b').map(p => [p.name, p.lists.length]), [['A', 2], ['Opa', 2]]);
  assert.deepEqual(W.others(ls, [{ user_id: 'a', name: 'A' }, { user_id: 'b', name: 'B' }], 'a').map(p => [p.name, p.lists.length]), [['B', 0], ['Opa', 2]]);
});

test('deellink: geheim deel achter de #, alleen een geldige vorm', () => {
  const t = '0123456789abcdef0123456789abcdef', u = W.shareUrl('https://x.nl/app/wishlist/', t);
  assert.equal(u, `https://x.nl/app/wishlist/list.html#${t}`);
  assert.equal(W.tokenFrom(new URL(u).hash), t);
  for (const h of ['', '#', '#kort', `#${t}0`, `#${t.toUpperCase()}`]) assert.equal(W.tokenFrom(h), '', h);
});

test('prijs lezen en tonen', () => {
  for (const [s, c] of [['29,95', 2995], ['€ 1.299', 129900], ['1.299,50', 129950], ['12.5', 1250], ['15,-', 1500], ['', null]]) assert.equal(W.parsePrice(s), c, s);
  for (const s of ['duur', '1,2,3', '-5']) assert.ok(Number.isNaN(W.parsePrice(s)), s);
  assert.equal(W.parsePrice(W.fmtPrice(129905)), 129905);
});

test('link: alleen http(s), https erbij', () => {
  assert.equal(W.cleanUrl('www.bol.com/p/1'), 'https://www.bol.com/p/1');
  assert.equal(W.cleanUrl(''), '');
  for (const s of ['javascript:alert(1)', 'data:text/html,x', 'geen link', 'lego']) assert.equal(W.cleanUrl(s), null, s);
});

test('verrassing: nergens in tegel of gedeelde tekst wat gekocht is; claims staan los van de wens', () => {
  const ws = [w({ title: 'Lego', price_cents: 1000, claimed_by: 'b' })];
  assert.doesNotMatch(JSON.stringify(W.tileStatus(ws, 'a')) + W.shareText('A', ws), /geregeld|gekocht|claim/i);
  const sql = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  assert.match(sql, /w\.user_id is distinct from auth\.uid\(\) and public\.wish_can_see\(w\.list_id\)/);
  assert.match(sql, /create policy claims_read on public\.wish_claims for select using \(public\.wish_can_claim\(wish_id, team_id\)\)/);
});

test('openbare pagina: niet voor zoekmachines, installeert de app niet, zegt niets over wie koopt', () => {
  const html = readFileSync(new URL('../wishlist/list.html', import.meta.url), 'utf8'), js = readFileSync(new URL('../wishlist/list.js', import.meta.url), 'utf8');
  assert.match(html, /name="robots" content="noindex/);
  assert.match(html, /name="referrer" content="no-referrer"/);
  assert.doesNotMatch(js, /registerSW|guest_name/);
});

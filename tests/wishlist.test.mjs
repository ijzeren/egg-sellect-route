// Verlanglijstje: lijsten, prijs en link lezen, delen en de tegel (wishlist/plan.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../wishlist/plan.js';

const w = o => ({ id: o.title, user_id: 'a', for_name: '', title: 'x', note: '', url: '', price_cents: null, occasion: '', received_at: null, deleted: false, created_at: '2026-12-01', ...o });

test('lijsten: eigen, van anderen en van iemand zonder account', () => {
  const ws = [w({ title: 'Lego' }), w({ title: 'Boek', occasion: 'xmas', created_at: '2026-12-02' }), w({ title: 'Bal', user_id: null, for_name: 'Opa ' }), w({ title: 'Sok', user_id: null, for_name: 'opa' }), w({ title: 'Oud', received_at: '2026-12-01' })];
  assert.deepEqual(W.openList(ws, 'u:a').map(x => x.title), ['Boek', 'Lego']);
  assert.deepEqual(W.openList(ws, 'u:a', 'birthday').map(x => x.title), ['Lego'], 'maakt niet uit telt overal mee');
  assert.deepEqual(W.received(ws, 'u:a').map(x => x.title), ['Oud']);
  assert.deepEqual(W.others(ws, [{ user_id: 'a', name: 'A' }, { user_id: 'b', name: 'B' }], 'b').map(l => [l.key, l.count]), [['u:a', 2], ['n:opa', 2]]);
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
  assert.match(sql, /w\.user_id is distinct from auth\.uid\(\) and public\.has_app\(w\.team_id, 'wishlist'\)/);
  assert.match(sql, /create policy claims_read on public\.wish_claims for select using \(public\.wish_can_claim\(wish_id, team_id\)\)/);
});

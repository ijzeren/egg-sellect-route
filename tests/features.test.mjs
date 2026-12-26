// shared/features.js: functies aan/uit per app. De lijst klopt en de standen werken zoals beschreven.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import '../shared/features.js';
import { APPS } from '../shared/apps.js';

const root = new URL('../', import.meta.url).pathname;
const F = globalThis.ThuisFeatures;

test('elke functie hoort bij een bestaande app, met een unieke id en een geldige standaard', () => {
  const seen = new Set();
  for (const f of F.FEATURES) {
    assert.ok(APPS.some(a => a.id === f.app), `app ${f.app}`);
    assert.ok(!seen.has(f.app + ':' + f.id), `dubbel: ${f.id}`); seen.add(f.app + ':' + f.id);
    assert.ok(f.def in F.STATES, `${f.id}: def`);
    assert.ok(f.name && f.about, `${f.id}: naam en uitleg`);
    if (f.parent) assert.ok(F.FEATURES.some(p => p.app === f.app && p.id === f.parent && !p.parent), `${f.id}: parent ${f.parent}`);
  }
});

test('standen: aan, test (alleen beheerders), uit; een uitbreiding volgt haar functie', () => {
  const s = features => ({ features });
  assert.equal(F.on({}, 'eggs', 'boxes', false), true);
  assert.equal(F.on(s({ boxes: 'off' }), 'eggs', 'boxes', true), false);
  assert.equal(F.on(s({ boxes: 'test' }), 'eggs', 'boxes', false), false);
  assert.equal(F.on(s({ boxes: 'test' }), 'eggs', 'boxes', true), true);
  assert.equal(F.on(s({ wafels: 'off' }), 'eggs', 'wafelAnnounce', true), false);
  assert.equal(F.on(s({ wafels: 'test' }), 'eggs', 'wafelAnnounce', false), false);
  assert.equal(F.on({}, 'eggs', 'bestaatniet', true), false);
  assert.deepEqual(F.set(s({ boxes: 'off' }), 'eggs', 'boxes', 'on'), {}, 'standaard wordt niet bewaard');
  assert.deepEqual(F.set({}, 'eggs', 'boxes', 'test'), { boxes: 'test' });
});

test('elke functie wordt in haar app nagevraagd, en features.js werkt offline', () => {
  const eggs = readFileSync(join(root, 'eggs/index.html'), 'utf8');
  assert.match(eggs, /<script src="\.\.\/shared\/features\.js"><\/script>/);
  for (const f of F.list('eggs')) assert.match(eggs, new RegExp(`feat\\('${f.id}'\\)`), f.id);
  const sw = readFileSync(join(root, 'sw.js'), 'utf8');
  assert.match(sw, /'\.\/shared\/features\.js'/);
  assert.match(sw, /'\.\/shared\/app-settings\.js'/);
});

test('de andere apps: features laden, elke functie navragen en een sectie Functies met schakelaars', () => {
  const apps = [...new Set(F.FEATURES.map(f => f.app))].filter(a => a !== 'eggs');
  for (const app of ['training', 'recipes', 'agenda', 'finance', 'rentals', 'groceries', 'lending', 'wishlist', 'packing', 'scores', 'brawl']) assert.ok(apps.includes(app), `${app} heeft functies`);
  for (const app of apps) {
    const src = readFileSync(join(root, app, 'app.js'), 'utf8');
    assert.match(src, /import \{ appSettings \} from '\.\.\/shared\/app-settings\.js';/, `${app}: app-settings.js`);
    assert.match(src, new RegExp(`appSettings\\(APP,`), `${app}: instellingen van deze app`);
    assert.match(src, /SET\.section\(sec\)/, `${app}: sectie Functies`);
    assert.match(src, /'feature'.*SET\.setFeature\(\w+\.dataset\.f, \w+\.dataset\.v\)/, `${app}: actie feature`);
    for (const f of F.list(app)) assert.match(src, new RegExp(`feat\\('${f.id}'\\)`), `${app}: ${f.id} wordt nergens nagevraagd`);
  }
  const ui = readFileSync(join(root, 'shared/app-settings.js'), 'utf8');
  assert.match(ui, /import '\.\/features\.js';/);
  assert.match(ui, /data-a="feature"/);
});

test('instellingen van een app: alleen features wijzigen, de standaard niet bewaren', () => {
  const settings = { walkers: ['a'], features: { menu: 'off' } };
  const next = { ...settings, features: F.set(settings, 'groceries', 'menu', 'on') };
  assert.deepEqual(next, { walkers: ['a'], features: {} });
  assert.equal(F.on(next, 'groceries', 'menu', false), true);
  assert.equal(F.on({ features: { prices: 'off' } }, 'groceries', 'alternatives', true), false, 'uitbreiding volgt prijzen');
  assert.equal(F.on({ features: { prices: 'test' } }, 'groceries', 'alternatives', false), false);
  assert.equal(F.on({ features: { prices: 'test' } }, 'groceries', 'alternatives', true), true);
});

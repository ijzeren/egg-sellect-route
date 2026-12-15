// Agenda: afspraken uit Egg-sellent (ronde, leveringen) en Training, afgeleid zonder ze op te slaan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { externalItems, dayItems, WALK_END, deliveryLabel, EGG_STOCK_FROM } from '../agenda/plan.js';
import { readFileSync } from 'node:fs';

const people = [{ id: 'p-lynn', user_id: 'u-lynn', name: 'Lynn' }, { id: 'p-marien', user_id: 'u-marien', name: 'Marien' }, { id: 'p-kind', user_id: null, name: 'Kind' }];
const programs = [{ id: 'pilates30', name: 'Pilates 30', minutes: 30 }];

test('eierronde op de loopdagen, met starttijd tot 21:00, in de agenda van de lopers', () => {
  const ext = externalItems({ eggs: true, walkDays: [3, 4], walkStart: { 3: '15:30' }, walkers: ['u-lynn'], people });
  const wo = dayItems(ext, '2026-11-25', 'p-lynn'), do_ = dayItems(ext, '2026-11-26', 'p-lynn');
  assert.equal(wo.length, 1); assert.equal(wo[0].title, 'Eierronde'); assert.equal(wo[0].start, '15:30'); assert.equal(wo[0].end, WALK_END);
  assert.equal(do_[0].start, '', 'zonder starttijd geen tijd'); assert.equal(do_[0].end, '');
  assert.equal(dayItems(ext, '2026-11-25', 'p-marien').length, 0, 'niet bij wie niet loopt');
  assert.equal(dayItems(ext, '2026-11-27', 'p-lynn').length, 0, 'vrijdag geen loopdag');
});

test('afwezige dag: de ronde gaat niet door', () => {
  const ext = externalItems({ eggs: true, walkDays: [3], walkStart: { 3: '15:30' }, walkers: ['u-lynn'], absences: ['2026-11-25'], people });
  assert.equal(dayItems(ext, '2026-11-25', 'p-lynn').length, 0);
  assert.equal(dayItems(ext, '2026-12-02', 'p-lynn').length, 1);
});

test('leveringen op de leverdatum, besteld of geleverd (min kapot); verwijderde niet', () => {
  const ext = externalItems({ eggs: true, walkers: ['u-lynn'], people, deliveries: [
    { id: 'a', kind: 'delivery', date: '2026-11-25', ordered: 780, delivered: null },
    { id: 'b', kind: 'delivery', date: '2026-11-18', ordered: 690, delivered: 690, broken: 6 },
    { id: 'c', kind: 'delivery', date: '2026-11-25', ordered: 780, deleted: true },
    { id: 'd', kind: 'count', date: '2026-11-25', counted: 10 },
    { id: 'e', kind: 'delivery', date: '2026-11-25', ordered: 0, delivered: null },
  ] });
  assert.deepEqual(dayItems(ext, '2026-11-25', 'p-lynn').map(x => [x.title, x.notes]), [['Levering eieren · nog open', '780 besteld']], 'open, van vóór de update');
  assert.deepEqual(dayItems(ext, '2026-11-18', 'p-lynn').map(x => [x.title, x.notes]), [['Levering eieren · binnen', '684 erbij (6 kapot)']]);
});

test('levering: dezelfde vier namen als in Egg-sellent (besteld, nog niet bevestigd, binnen, niet gekomen)', () => {
  const now = '2026-12-10';
  const t = e => { const l = deliveryLabel({ kind: 'delivery', ...e }, now, '2026-12-01'); return l && [l.status, l.notes]; };
  assert.deepEqual(t({ date: '2026-12-16', ordered: 600, delivered: null }), ['besteld', '600 besteld']);
  assert.deepEqual(t({ date: '2026-12-09', ordered: 600, delivered: null }), ['nog niet bevestigd', '600 besteld']);
  assert.deepEqual(t({ date: '2026-12-10', ordered: 600, delivered: null }), ['nog niet bevestigd', '600 besteld']);
  assert.deepEqual(t({ date: '2026-12-02', ordered: 600, delivered: 600 }), ['binnen', '600 erbij']);
  assert.deepEqual(t({ date: '2026-12-09', ordered: 600, delivered: 600, broken: 12 }), ['binnen', '588 erbij (12 kapot)']);
  assert.deepEqual(t({ date: '2026-12-09', ordered: 600, delivered: 0 }), ['niet gekomen', '600 besteld']);
  assert.equal(t({ date: '2026-12-09', ordered: 0, delivered: null }), null);
  assert.equal(deliveryLabel({ kind: 'delivery', date: '2026-11-25', ordered: 600, delivered: null }, now, '2026-12-01').status, 'nog open', 'van vóór de update');
  const eggs = readFileSync(new URL('../eggs/index.html', import.meta.url), 'utf8');
  assert.equal(EGG_STOCK_FROM, eggs.match(/const STOCK_FROM_DEFAULT = '([\d-]+)'/)[1], 'zelfde datum als Egg-sellent');
  const ext = externalItems({ eggs: true, walkers: ['u-lynn'], people, now, deliveries: [{ id: 'x', kind: 'delivery', date: '2026-12-09', ordered: 600, delivered: 0 }] });
  assert.deepEqual(dayItems(ext, '2026-12-09', 'p-lynn').map(x => x.title), ['Levering eieren · niet gekomen'], 'niet gekomen blijft zichtbaar');
});

test('zonder toegang tot Egg-sellent: geen ronde en geen leveringen', () => {
  const ext = externalItems({ eggs: false, walkDays: [3], walkStart: { 3: '15:30' }, walkers: ['u-lynn'], people, deliveries: [{ id: 'a', kind: 'delivery', date: '2026-11-25', ordered: 1 }] });
  assert.equal(ext.length, 0);
});

test('trainingen op de trainingsdagen, in de agenda van de deelnemers, met eindtijd uit de duur', () => {
  const tracks = [
    { id: 't1', program: 'pilates30', participants: ['u-lynn', 'u-marien'], data: { settings: { days: [1, 3], time: '07:15' } } },
    { id: 't2', program: 'pilates30', participants: ['u-marien'], data: { settings: { days: [] } } },
    { id: 't3', program: 'onbekend', participants: ['u-lynn'], deleted: true, data: { settings: { days: [2] } } },
  ];
  const ext = externalItems({ tracks, programs, people });
  const ma = dayItems(ext, '2026-11-23', 'p-marien');
  assert.equal(ma.length, 1); assert.equal(ma[0].title, 'Pilates 30'); assert.equal(ma[0].start, '07:15'); assert.equal(ma[0].end, '07:45');
  assert.equal(dayItems(ext, '2026-11-23', 'p-kind').length, 0);
  assert.equal(dayItems(ext, '2026-11-24', 'p-lynn').length, 0, 'verwijderd programma niet');
  assert.ok(ext.every(x => x.ext && x.ext.href), 'elke afspraak verwijst naar de app');
});

test('training: starttijd per dag', () => {
  const tracks = [{ id: 't1', program: 'pilates30', participants: ['u-lynn'], data: { settings: { days: [1, 3, 5], times: { 1: '07:15', 3: '19:30' } } } }];
  const ext = externalItems({ tracks, programs, people });
  assert.equal(dayItems(ext, '2026-11-23', 'p-lynn')[0].start, '07:15', 'maandag');
  assert.equal(dayItems(ext, '2026-11-25', 'p-lynn')[0].start, '19:30', 'woensdag');
  assert.equal(dayItems(ext, '2026-11-25', 'p-lynn')[0].end, '20:00');
  assert.equal(dayItems(ext, '2026-11-27', 'p-lynn')[0].start, '', 'vrijdag zonder tijd');
});

// Tegel op het startscherm: "Vandaag niets gepland" klopte niet als er alleen een training of de eierronde was.
test('tegel Agenda telt trainingen en de eierronde mee, trainingen uit de kopie van Training', async () => {
  const { APPS } = await import('../shared/apps.js');
  const agenda = APPS.find(a => a.id === 'agenda');
  const MA = '2026-11-23', account = { teamId: 'fam', userId: 'u-marien' };
  const store = (agendaData, tracks) => ({ get: (app, key, def) => app === 'agenda' && key === 'fam:data' ? agendaData : app === 'training' && key === 'fam:tracks' ? tracks : def, raw: () => null });
  const track = days => ({ t1: { id: 't1', program: 'biocircuit', participants: ['u-marien'], deleted: false, data: { settings: { days, times: { 1: '19:00' } }, log: [] } } });
  const oldExt = externalItems({ tracks: [{ id: 't1', program: 'biocircuit', participants: ['u-marien'], data: { settings: { days: [1], times: { 1: '19:00' } } } }], programs: [{ id: 'biocircuit', name: 'Bio-circuit', minutes: 45 }], people });
  // alleen de kopie van de agenda (Training nooit geopend op deze telefoon)
  let s = agenda.status({ today: MA, account, storage: store({ people, items: [], tasks: [], ext: oldExt }, undefined) });
  assert.match(s.sub, /^1 afspraak vandaag/); // de regel zelf hangt af van hoe laat het nu is
  // Training is nieuwer: maandag is geen trainingsdag meer → niets
  s = agenda.status({ today: MA, account, storage: store({ people, items: [], tasks: [], ext: oldExt }, track([3])) });
  assert.equal(s.line, 'Vandaag niets gepland');
  // net een trainingsdag toegevoegd in Training, Agenda nog niet geopend → toch zichtbaar
  s = agenda.status({ today: MA, account, storage: store({ people, items: [], tasks: [], ext: [] }, track([1, 3])) });
  assert.match(s.sub, /^1 afspraak vandaag/); // de regel zelf hangt af van hoe laat het nu is
});

test('training in de agenda: stand per dag uit Training (gedaan, overgeslagen, afgemeld) en vanaf wanneer', async () => {
  const { trainingState, trainingDayState } = await import('../agenda/plan.js');
  const data = { settings: { days: [1, 3], hist: [{ f: '2026-11-16', days: [1, 3] }] }, log: [{ id: 'a', les: 1, d: '2026-11-23', at: '2026-11-23T19:40:00Z' }],
    marks: { '2026-11-25': { s: 'off', u: '2026-11-24T10:00:00Z' }, '2026-11-18': { s: 'skip', u: '2026-11-18T20:00:00Z' }, '2026-11-30': { s: '', u: '2026-11-27T08:00:00Z' } } };
  const r = trainingState(data);
  assert.deepEqual(r.state, { '2026-11-23': 'done', '2026-11-25': 'off', '2026-11-18': 'skip' });
  assert.equal(r.from, '2026-11-16');
  const ext = externalItems({ tracks: [{ id: 't1', program: 'pilates30', participants: ['u-marien'], data }], programs, people });
  const it = ext.find(x => x.days[0] === 1);
  assert.equal(it.from, '2026-11-16'); assert.equal(it.ext.track, 't1'); assert.deepEqual(it.ext.uids, ['u-marien']);
  assert.equal(dayItems(ext, '2026-11-09', 'p-marien').length, 0, 'vóór de trainingsdagen geen training in de agenda');
  const now = '2026-11-28';
  assert.equal(trainingDayState(it, '2026-11-23', now), 'done');
  assert.equal(trainingDayState(it, '2026-11-25', now), 'off');
  assert.equal(trainingDayState(it, '2026-11-16', now), 'open', 'voorbij en niet afgevinkt');
  assert.equal(trainingDayState(it, '2026-11-30', now), '', 'gewist en nog niet geweest');
  // oude gegevens zonder hist: vanaf de eerste training
  assert.equal(trainingState({ settings: { days: [1], u: '2026-11-22T22:49:45Z' }, log: [{ id: 'b', les: 1, d: '2026-11-20', at: 'z' }] }).from, '2026-11-20');
  // reset: wat ervoor was telt niet
  assert.deepEqual(trainingState({ ...data, resetAt: '2026-11-24T00:00:00Z' }).state, { '2026-11-25': 'off' });
});

test('sport in de agenda (padel): vaste dag en losse keer met eigen naam, tijd, duur en icoon', () => {
  const padel = [{ id: 'sport', name: 'Sport', minutes: 60, icon: '🏅' }];
  const data = { settings: { days: [2], times: { 2: '19:00' }, hist: [{ f: '2026-11-01', days: [2] }], sport: { n: 'Padel', i: '🎾', min: 90 } },
    plans: { '2026-11-28': { t: '10:00', on: true, u: '2026-11-20T10:00:00Z' }, '2026-11-24': { t: '08:00', on: true, u: 'a' }, '2026-11-26': { t: '', on: false, u: 'b' } } };
  const ext = externalItems({ tracks: [{ id: 'pd', program: 'sport', participants: ['u-marien'], data }], programs: padel, people });
  const za = dayItems(ext, '2026-11-28', 'p-marien');
  assert.equal(za.length, 1); assert.equal(za[0].icon, '🎾'); assert.equal(za[0].title, 'Padel'); assert.equal(za[0].start, '10:00'); assert.equal(za[0].end, '11:30');
  assert.equal(dayItems(ext, '2026-11-24', 'p-marien').length, 1, 'losse keer op een vaste dag: niet dubbel');
  assert.equal(dayItems(ext, '2026-11-26', 'p-marien').length, 0, 'weggehaalde losse keer');
  // alleen losse keren, geen vaste dagen
  const only = externalItems({ tracks: [{ id: 'tn', program: 'sport', participants: ['u-marien'], data: { settings: { days: [], sport: { n: 'Tennis', i: '🎾', min: 60 } }, plans: { '2026-12-05': { t: '14:00', on: true, u: 'c' } } } }], programs: padel, people });
  assert.equal(only.length, 1, 'een keer tennis'); assert.equal(only[0].date, '2026-12-05'); assert.equal(only[0].title, 'Tennis'); assert.equal(only[0].end, '15:00');
});

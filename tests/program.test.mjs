// Planning met vaste trainingsdagen, bonustraining, reeks en samenvoegen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../training/program.js';

// 2026-11-23 is een maandag.
const MA = '2026-11-23', DI = '2026-11-24', WO = '2026-11-25', DO = '2026-11-26', VR = '2026-11-27', ZA = '2026-11-28';
const prog = days => { const p = P.emptyProgress(); P.setDays(p, days, undefined, '2026-11-01'); return p; };  // dagen gekozen vóór de testweek

test('zonder trainingsdagen: geen planning, wel status', () => {
  const p = P.emptyProgress();
  assert.deepEqual(P.schedule(p, 30, MA), []);
  assert.equal(P.status(p, 30, MA).line, 'Kies je trainingsdagen');
});

test('lessen vallen op de trainingsdagen (ma/wo/vr)', () => {
  const p = prog([1, 3, 5]);
  const s = P.schedule(p, 30, MA);
  assert.equal(s.length, 30);
  assert.deepEqual(s.slice(0, 4), [{ les: 1, d: MA }, { les: 2, d: WO }, { les: 3, d: VR }, { les: 4, d: '2026-11-30' }]);
  assert.equal(s[29].d, '2027-01-29'); // vrijdag van week 10 bij 3 dagen per week
});

test('op een rustdag start de planning op de volgende trainingsdag', () => {
  const p = prog([1, 3, 5]);
  assert.equal(P.schedule(p, 30, DI)[0].d, WO);
  assert.equal(P.status(p, 30, DI).line, 'Les 1 op wo 25 nov');
});

test('vandaag getraind: volgende les op de volgende trainingsdag', () => {
  const p = prog([1, 3, 5]);
  P.record(p, 1, MA);
  assert.equal(P.nextLesson(p, 30), 2);
  assert.deepEqual(P.schedule(p, 30, MA)[0], { les: 2, d: WO });
  assert.match(P.status(p, 30, MA).line, /^Vandaag gedaan/);
});

test('gemiste trainingsdag schuift door zonder strafpunten', () => {
  const p = prog([1, 3, 5]);
  P.record(p, 1, MA);
  assert.deepEqual(P.schedule(p, 30, DO)[0], { les: 2, d: VR });
});

test('bonustraining op een vrije dag telt mee en loopt voor op schema', () => {
  const p = prog([1, 3, 5]);
  P.record(p, 1, MA);
  const x = P.record(p, 2, DI);
  assert.equal(x.bonus, true);
  assert.equal(P.record(p, 3, WO).bonus, false);
  assert.equal(P.bonusCount(p), 1);
  assert.deepEqual(P.schedule(p, 30, WO)[0], { les: 4, d: VR });
});

test('reeks telt trainingsdagen; bonusdagen breken niets', () => {
  const p = prog([1, 3, 5]);
  P.record(p, 1, MA); P.record(p, 2, DI); P.record(p, 3, WO);
  assert.equal(P.streak(p, DO), 2);
  assert.equal(P.streak(p, VR), 2, 'vandaag nog niet getraind telt niet als gemist');
  assert.equal(P.streak(p, ZA), 0, 'vrijdag gemist');
});

test('opnieuw doen van een les verandert de volgende les niet', () => {
  const p = prog([1, 3, 5]);
  P.record(p, 1, MA); P.record(p, 1, WO);
  assert.equal(P.nextLesson(p, 30), 2);
  assert.equal(P.doneCount(p, 30), 1);
});

test('week: trainingen deze week van het aantal trainingsdagen', () => {
  const p = prog([1, 3, 5]);
  P.record(p, 1, MA); P.record(p, 2, DI);
  assert.deepEqual(P.thisWeek(p, ZA), { done: 2, planned: 3 });
});

test('samenvoegen: log wordt verenigd, nieuwste instellingen winnen', async () => {
  const a = prog([1, 3, 5]); P.record(a, 1, MA);
  const b = JSON.parse(JSON.stringify(a));
  P.record(b, 2, WO);
  await new Promise(r => setTimeout(r, 5));
  P.setDays(a, [2, 4]); P.record(a, 2, DO);
  const m = P.merge(a, b);
  assert.equal(m.log.length, 3);
  assert.deepEqual(m.settings.days, [2, 4]);
  assert.ok(P.same(m, P.merge(b, a)), 'volgorde maakt niet uit');
});

test('resetten komt ook door op een andere telefoon', async () => {
  const a = prog([1, 3, 5]); P.record(a, 1, MA);
  const b = JSON.parse(JSON.stringify(a));
  await new Promise(r => setTimeout(r, 5));
  P.reset(a);
  assert.equal(P.merge(a, b).log.length, 0);
  await new Promise(r => setTimeout(r, 5));
  P.record(b, 1, WO);
  assert.equal(P.merge(a, b).log.length, 1, 'na de reset gedaan blijft staan');
});

test('Training opent het meest relevante programma', () => {
  const pil = days => { const p = prog(days); return { id: 'pilates30', kind: 'lessons', total: 30, data: p }; };
  const bio = days => { const p = prog(days); return { id: 'biocircuit', kind: 'circuit', total: 0, data: p }; };
  // MA = maandag. Pilates op wo, Bio-circuit op ma → vandaag Bio-circuit.
  assert.equal(P.pickProgram([pil([3]), bio([1])], 'pilates30', MA), 'biocircuit');
  // Vandaag al getraind in Bio-circuit → eerstvolgende: Pilates woensdag (Bio-circuit pas volgende maandag).
  const b = bio([1]); P.record(b.data, 1, MA);
  assert.equal(P.pickProgram([pil([3]), b], 'biocircuit', MA), 'pilates30');
  // Zelfde dag → het laatst gebruikte wint.
  assert.equal(P.pickProgram([pil([3]), bio([3])], 'biocircuit', MA), 'biocircuit');
  assert.equal(P.pickProgram([pil([3]), bio([3])], 'pilates30', MA), 'pilates30');
  // Geen trainingsdagen ingesteld → laatst gebruikte, anders de eerste.
  assert.equal(P.pickProgram([pil([]), bio([])], 'biocircuit', MA), 'biocircuit');
  assert.equal(P.pickProgram([pil([])], null, MA), 'pilates30');
  assert.equal(P.pickProgram([], 'pilates30', MA), null);
});

test('starttijd per trainingsdag: bewaard, opgeschoond en weg te halen', () => {
  const a = prog([1, 3]);
  P.setDays(a, [1, 3], '07:15'); assert.deepEqual(a.settings.times, { 1: '07:15', 3: '07:15' }, 'één tijd voor alle dagen');
  P.setDays(a, [1, 3], { 1: '07:15', 3: '19:30' });
  assert.equal(P.timeOn(a, 1), '07:15'); assert.equal(P.timeOn(a, 3), '19:30');
  assert.deepEqual(P.normalize(a).settings.times, { 1: '07:15', 3: '19:30' }, 'blijft na normaliseren');
  P.setDays(a, [3, 5]); assert.deepEqual(a.settings.times, { 3: '19:30' }, 'zonder tijden: tijd van een dag die blijft, blijft');
  P.setDays(a, [3], ''); assert.equal(a.settings.times, undefined, 'leeg haalt de tijden weg');
  assert.equal(P.normalize({ settings: { days: [1], times: { 1: 'ochtend' } } }).settings.times, undefined, 'ongeldige tijd valt weg');
  assert.deepEqual(P.normalize({ settings: { days: [1, 4], time: '07:00' } }).settings.times, { 1: '07:00', 4: '07:00' }, 'oude instelling: één tijd wordt per dag');
  assert.deepEqual(P.normalize({ settings: { days: [1], times: { 1: '07:00', 2: '08:00' } } }).settings.times, { 1: '07:00' }, 'alleen tijden van trainingsdagen');
});


/* ---------- afvinken en inzet (v3.27) ---------- */
test('stand per dag: gedaan, bonus, overgeslagen, afgemeld, niet afgevinkt, vandaag en gepland', () => {
  const p = prog([1, 3, 5]);   // ma, wo, vr
  P.record(p, 1, MA); P.record(p, 2, DI); P.setMark(p, WO, 'skip');
  assert.equal(P.dayState(p, MA, ZA), 'done');
  assert.equal(P.dayState(p, DI, ZA), 'bonus');
  assert.equal(P.dayState(p, WO, ZA), 'skip');
  assert.equal(P.dayState(p, VR, ZA), 'missed');
  assert.equal(P.dayState(p, ZA, ZA), '', 'zaterdag is geen trainingsdag');
  assert.equal(P.dayState(p, VR, VR), 'today', 'vandaag is nooit gemist');
  assert.equal(P.dayState(p, '2026-11-30', ZA), 'planned');
  P.setMark(p, '2026-11-30', 'off');
  assert.equal(P.dayState(p, '2026-11-30', ZA), 'off', 'vooruit afmelden (vakantie) mag');
  P.setMark(p, WO, '');
  assert.equal(P.dayState(p, WO, ZA), 'missed', 'markering gewist');
});

test('gepland volgt de dagen die toen golden', () => {
  const p = prog([1, 3]);
  P.setDays(p, [2, 4], undefined, WO);            // vanaf woensdag di en do
  assert.equal(P.plannedOn(p, MA), true);
  assert.equal(P.plannedOn(p, WO), false, 'woensdag hoort niet meer bij het nieuwe schema');
  assert.equal(P.plannedOn(p, DO), true);
  assert.equal(P.plannedOn(p, '2026-10-26'), false, 'vóór het kiezen van dagen niets gepland');
  // oude gegevens zonder geschiedenis: vanaf de eerste training
  const old = P.normalize({ settings: { days: [1], u: '2026-11-20T10:00:00Z' }, log: [{ id: 'a', les: 1, d: '2026-11-16', at: 'x' }] });
  assert.equal(P.plannedOn(old, '2026-11-16'), true); assert.equal(P.plannedOn(old, '2026-11-09'), false);
});

test('afmelden breekt de reeks niet, overslaan wel; afgemeld telt niet als gepland deze week', () => {
  const p = prog([1, 3, 5]);
  P.record(p, 1, MA); P.setMark(p, WO, 'off'); P.record(p, 2, VR);
  assert.equal(P.streak(p, ZA), 2);
  assert.deepEqual(P.thisWeek(p, ZA), { done: 2, planned: 2 });
  P.setMark(p, WO, 'skip');
  assert.equal(P.streak(p, ZA), 1);
});

test('inzet: percentage zonder afgemelde dagen, vandaag pas als hij is afgevinkt', () => {
  const p = prog([1, 3, 5]);
  P.record(p, 1, MA); P.setMark(p, WO, 'off');
  let e = P.effort(p, MA, '2026-11-29', VR);
  assert.deepEqual({ ...e }, { planned: 2, done: 1, skip: 0, off: 1, missed: 0, bonus: 0, pct: 100 }, 'vrijdag (vandaag) telt nog niet');
  P.record(p, 2, ZA);
  e = P.effort(p, MA, '2026-11-29', '2026-11-29');
  assert.deepEqual({ ...e }, { planned: 3, done: 1, skip: 0, off: 1, missed: 1, bonus: 1, pct: 50 });
  assert.deepEqual(P.toCheck(p, 6, '2026-11-29'), [VR]); assert.equal(P.toCheck(p, 14, '2026-11-29')[1], '2026-11-20', 'nieuwste eerst, ook de week ervoor');
  const w = P.effortWeeks(p, 2, '2026-11-29');
  assert.equal(w.length, 2); assert.equal(w[1].ws, MA); assert.equal(w[1].done, 1); assert.equal(w[0].planned, 3);
});

test('samenvoegen: per dag de nieuwste markering, ook een wissing; reset wist markeringen', () => {
  const a = prog([1, 3]), b = P.normalize(JSON.parse(JSON.stringify(a)));
  P.setMark(a, MA, 'skip');
  b.marks[MA] = { s: 'off', u: '2099-01-01T00:00:00Z' };
  assert.equal(P.markOn(P.merge(a, b), MA), 'off');
  b.marks[MA] = { s: '', u: '2099-01-02T00:00:00Z' };
  assert.equal(P.markOn(P.merge(a, b), MA), '', 'gewist blijft gewist');
  assert.equal(P.merge(b, a).marks[MA].s, '', 'volgorde maakt niet uit');
  const c = P.normalize({ ...a, resetAt: '2100-01-01T00:00:00Z' });
  assert.deepEqual(c.marks, {});
});

/* ---------- sport: Padel met vaste dagen en losse keren (v3.28) ---------- */
test('padel: losse keer telt als gepland, met eigen tijd; weghalen en samenvoegen', () => {
  const p = prog([2]);                     // vast op dinsdag
  P.setPlan(p, ZA, '10:00');               // losse keer zaterdag
  assert.equal(P.plannedOn(p, ZA), true);
  assert.equal(P.timeOnDate(p, ZA), '10:00');
  assert.equal(P.dayState(p, ZA, ZA), 'today');
  assert.deepEqual(P.thisWeek(p, ZA), { done: 0, planned: 2 }, 'dinsdag + losse keer');
  assert.equal(P.nextPlannedDay(p, VR), ZA);
  assert.deepEqual(P.plansFrom(p, MA), [{ d: ZA, t: '10:00' }]);
  P.record(p, 1, ZA, true);
  assert.equal(P.dayState(p, ZA, ZA), 'done');
  const other = P.normalize(JSON.parse(JSON.stringify(p)));
  P.setPlan(p, ZA, '', false); p.plans[ZA].u = '2099-01-01T00:00:00Z';   // weggehaald op deze telefoon, later
  assert.equal(P.plannedOn(P.merge(other, p), ZA), false, 'weghalen wint als nieuwste');
  assert.equal(P.dayState(P.merge(other, p), ZA, ZA), 'bonus', 'gespeeld zonder plan = extra keer');
});

test('padel: status zonder vaste dagen, alleen losse keren', () => {
  const p = P.emptyProgress();
  assert.equal(P.sportStatus(p, MA).line, 'Plan een vaste dag of een losse keer');
  P.setPlan(p, DO, '20:00');
  assert.equal(P.sportStatus(p, MA).line, 'Volgende keer do 26 nov · 20:00');
  assert.equal(P.sportStatus(p, DO).line, 'Vandaag · 20:00');
  assert.equal(P.sportStatus(p, DO).today, true);
  P.record(p, 1, DO, true);
  assert.match(P.sportStatus(p, DO).line, /^Vandaag gespeeld/);
  assert.equal(P.nextPlanned(p, 'sport', 0, MA), DO);
});

test('sport: naam, icoon en duur blijven bewaard en worden opgeschoond', async () => {
  const SP = await import('../training/sports/sport/index.js');
  assert.deepEqual(SP.cleanSport({ n: '  Squash  ', i: '🏸', min: '45' }), { n: 'Squash', i: '🏸', min: 45 });
  assert.equal(SP.cleanSport({ n: '   ' }), null);
  assert.equal(SP.cleanSport({ n: 'X', min: 2000 }).min, 300);
  const p = P.normalize({ settings: { days: [], sport: { n: 'Tennis', i: '🎾', min: 60 } } });
  assert.deepEqual(SP.sportOf(p), { n: 'Tennis', i: '🎾', min: 60 });
  assert.deepEqual(SP.sportOf(P.emptyProgress()), { n: 'Sport', i: '🏅', min: 60 });
});

// Bouwdoos voor spellen die je één keer telt, aan het eind (Catan, Dominion, El Dorado, Carcassonne, Agricola, Machiavelli).
// tally({ id, name, icon, minPlayers, maxPlayers, rules, fields, … }) geeft een spelmodule van kind 'rounds' met single: true.
//   fields: [{ key, label, hint, group, each | table | flag }] — per speler in te vullen
//     each: 3                → punten per stuk
//     table: [-1, -1, 1, …]  → punten bij 0, 1, 2, … stuks; het laatste getal geldt ook voor meer
//     flag: 2                → ja/nee, zoveel punten; one: true = hoogstens één speler; not: 'sleutel' = sluit die ander uit
//   tie: uitleg bij gelijk; dan kun je zelf de winnaar aanwijzen (anders winnen jullie samen)
//   rank(v, total) → volgorde als die niet het totaal is; unit: ['punt', 'punten']; verify(match, vals) → fout of ''
//
// Opslag: match.rounds = [{ at, win, vals: { <speler>: { <sleutel>: tekst | true } } }]. at = open speler, win = gekozen bij gelijk.
const int = v => /^\d{1,3}$/.test(String(v ?? '').trim()) ? +v : 0;
const worth = (f, v) => f.flag ? (v ? f.flag : 0) : f.table ? f.table[Math.min(int(v), f.table.length - 1)] : int(v) * f.each;

export function tally(def) {
  const { fields, unit = ['punt', 'punten'], tie = '', verify, rank = (v, total) => total } = def;
  const field = k => fields.find(f => f.key === k);
  const vals = (round, id) => (round && round.vals && round.vals[id]) || {};
  const total = v => fields.reduce((s, f) => s + worth(f, v[f.key]), 0);
  const count = v => def.count ? def.count(v) : total(v);
  const word = n => `${n} ${Math.abs(n) === 1 ? unit[0] : unit[1]}`;
  const top = (match, round) => { const r = match.players.map(p => [p, rank(vals(round, p.id), total(vals(round, p.id)))]), max = Math.max(...r.map(x => x[1])); return r.filter(x => x[1] === max).map(x => x[0]); };
  const filled = v => fields.some(f => f.flag ? v[f.key] : String(v[f.key] ?? '').trim() !== '');
  const liveTotal = (round, id) => word(count(vals(round, id)));
  const liveTie = (match, round, esc) => {
    const t = top(match, round);
    if (!tie || t.length < 2 || !t.some(p => filled(vals(round, p.id)))) return '';
    return `<h2 class="sec-h">Gelijk bovenaan</h2><div class="chips">${t.map(p => `<button class="chip" data-a="pick" data-p="win|${esc(p.id)}" data-v="1" aria-pressed="${round.win === p.id}">${esc(p.name)}</button>`).join('')}</div><p class="sec-f">${tie} Wijs de winnaar aan. Kies je niemand, dan winnen jullie samen.</p>`;
  };

  return {
    ...def, kind: 'rounds', single: true, rounds: 1, length: 'telling aan het eind', tieText: '', unit,
    tieNote(match) { const r = match.rounds[0]; return r && r.win && top(match, r).length > 1 && top(match, r).some(p => p.id === r.win) ? 'Gelijk bovenaan. Jullie hebben de winnaar aangewezen.' : ''; },
    standing(match) {
      const r = match.rounds[0], t = r ? top(match, r) : [], win = t.length > 1 && t.some(p => p.id === (r && r.win)) ? r.win : null;
      const list = match.players.map(player => { const v = vals(r, player.id); return { player, total: count(v), k: rank(v, total(v)) + (player.id === win ? .5 : 0) }; }).sort((a, b) => b.k - a.k);
      list.forEach((x, i) => { const q = list[i - 1]; x.place = q && q.k === x.k ? q.place : i + 1; });
      return list.map(({ player, total: n, place }) => ({ player, total: n, place }));
    },
    done: match => match.rounds.length > 0,
    progress: () => 'Nog niet geteld',
    table: match => match.rounds.map(r => Object.fromEntries(match.players.map(p => [p.id, { text: String(count(vals(r, p.id))), note: '' }]))),
    // Waar de punten vandaan komen: 'Steden 3 × , …' voor onder de naam in de uitslag
    detail: (match, id) => { const v = vals(match.rounds[0], id); return fields.filter(f => f.flag ? v[f.key] : int(v[f.key])).map(f => f.flag ? f.label : `${f.label} ${int(v[f.key])}`).join(' · '); },
    emptyRound: () => ({ at: 0, win: '', vals: {} }),
    pick(round, p, value) {
      if (p === 'at') return { ...round, at: value };
      const [key, id] = p.split('|');
      if (key === 'win') return { ...round, win: round.win === id ? '' : id };
      const f = field(key), all = { ...round.vals }, on = !vals(round, id)[key];
      if (f.one && on) for (const o of Object.keys(all)) all[o] = { ...all[o], [key]: false };
      all[id] = { ...all[id], [key]: on, ...(f.not && on ? { [f.not]: false } : {}) };
      return { ...round, vals: all };
    },
    set(round, p, value) { const [key, id] = p.split('|'); return { ...round, vals: { ...round.vals, [id]: { ...vals(round, id), [key]: value } } }; },
    live: (match, round, esc) => ({ total: liveTotal(round, match.players[round.at].id), tie: liveTie(match, round, esc) }),
    check(match, round) {
      for (const p of match.players) for (const f of fields) if (!f.flag && String(vals(round, p.id)[f.key] ?? '').trim() && !/^\d{1,3}$/.test(String(vals(round, p.id)[f.key]).trim())) return `${f.label} van ${p.name}: vul een heel getal in.`;
      if (verify) return verify(match, id => vals(round, id));
      const miss = match.players.filter(p => !filled(vals(round, p.id)));
      return miss.length ? `Nog niets ingevuld bij ${miss.map(p => p.name).join(', ')}. Geen punten? Vul dan een 0 in.` : '';
    },
    input(match, round, esc) {
      const at = Math.min(round.at || 0, match.players.length - 1), p = match.players[at], v = vals(round, p.id), next = match.players[at + 1];
      const row = f => `<div class="cell"><span class="tx"><span class="tt">${f.label}</span>${f.hint ? `<span class="st">${f.hint}</span>` : ''}</span>${f.flag
        ? `<button class="toggle" role="switch" aria-checked="${!!v[f.key]}" aria-label="${f.label}" data-a="pick" data-p="${f.key}|${esc(p.id)}" data-v="1"></button>`
        : `<input class="numin" data-k="${f.key}|${esc(p.id)}" inputmode="numeric" maxlength="3" autocomplete="off" aria-label="${f.label}" value="${esc(v[f.key] ?? '')}" placeholder="0">`}</div>`;
      const groups = [...new Set(fields.map(f => f.group || ''))];
      return `<div class="chips">${match.players.map((x, i) => `<button class="chip" data-a="pick" data-p="at" data-v="${i}" aria-pressed="${i === at}">${esc(x.name)}</button>`).join('')}</div>`
        + groups.map(g => `<section class="sec">${g ? `<h2 class="sec-h">${g}</h2>` : ''}<div class="grp">${fields.filter(f => (f.group || '') === g).map(row).join('')}</div></section>`).join('')
        + `<div class="card total"><span>${esc(p.name)}</span><b data-live="total">${liveTotal(round, p.id)}</b></div>`
        + (next ? `<button class="btn gray big" data-a="pick" data-p="at" data-v="${at + 1}">Verder met ${esc(next.name)}</button>` : '')
        + `<section class="sec" data-live="tie">${liveTie(match, round, esc)}</section>`;
    },
    inputHelp: 'Niets ingevuld telt als 0.',
    reminders: () => [],
  };
}

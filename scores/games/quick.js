// Losse uitslag — van elk spel, zonder puntentelling: alleen de naam van het spel en de volgorde (kind: 'quick').
// Staat niet in de lijst Nieuw potje; de app heeft er een eigen invulscherm voor (vQuick in app.js).
//
// Opslag: match.rounds = [{ title, size: 'short' | 'mid' | 'long', places: { <speler>: 1, 2, … } }]; zelfde plaats = gelijk.
const res = match => match.rounds[0] || { title: '', places: {} };
export default {
  id: 'quick',
  kind: 'quick',
  name: 'Losse uitslag',
  icon: '🏅',
  minPlayers: 2,
  maxPlayers: 12,
  rounds: 1,
  rules: ['Vul in welk spel jullie speelden en tik de spelers aan in de volgorde van de uitslag.'],
  size: match => res(match).size || 'mid',
  title: match => res(match).title,
  standing: match => match.players.map(player => ({ player, place: res(match).places[player.id] })).sort((a, b) => a.place - b.place),
  done: () => true,
  progress: () => '',
  // order = [{ player, tie }] in volgorde; tie = gelijk met de vorige → { players, rounds }
  build(title, order, size = 'mid') {
    const places = {}; let place = 1;
    const players = order.map((o, i) => { if (i && !o.tie) place = i + 1; const id = `p${i + 1}`; places[id] = place; return { id, name: o.player.name, user_id: o.player.user_id || null }; });
    return { players, rounds: [{ title: title.trim(), size, places }] };
  },
  // en terug, om te wijzigen
  order(match) { const st = this.standing(match); return st.map((s, i) => ({ player: s.player, tie: i > 0 && st[i - 1].place === s.place })); },
};

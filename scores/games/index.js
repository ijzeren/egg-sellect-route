// Alle spellen van Spelscores. Een spel toevoegen = een module in deze map met dezelfde vorm als swapybara.js,
// hieronder in de lijst, en in ASSETS in sw.js. De database hoeft niet mee te veranderen (score_matches.rounds is vrij).
//   id, name, icon, minPlayers, maxPlayers, rounds (vast aantal), rules (regels in gewone taal, HTML),
//   tieText (uitleg als een gelijke stand toch een winnaar heeft)
//   standing(match)  → [{ player, total, place }] beste eerst      table(match) → per ronde { <speler>: { text, note } }
//   emptyRound(), pick(round, speler, waarde), check(match, round), input(match, round, esc), inputHelp
//   reminders(match) → regels om op te letten in de volgende ronde
import swapybara from './swapybara.js';

export const GAMES = [swapybara];
export const gameOf = id => GAMES.find(g => g.id === id);

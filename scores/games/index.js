// Alle spellen van Spelscores. Een spel toevoegen = een module in deze map met dezelfde vorm als swapybara.js,
// hieronder in de lijst, en in ASSETS in sw.js. De database hoeft niet mee te veranderen (score_matches.rounds is vrij).
//   id, name, icon, minPlayers, maxPlayers, rounds (vast aantal), rules (regels in gewone taal, HTML),
//   tieText (uitleg als een gelijke stand toch een winnaar heeft)
//   standing(match) → [{ player, total, place }] beste eerst, done(match), progress(match) → 'Ronde 2 van 3'
// Er zijn twee soorten (kind):
// 'rounds' — na elke ronde vul je in wat iedereen heeft:
//   table(match) → per ronde { <speler>: { text, note } }
//   emptyRound(), pick(round, speler, waarde), check(match, round), input(match, round, esc), inputHelp
//   reminders(match) → regels om op te letten in de volgende ronde
// 'sheet' — elke speler heeft een eigen scorekaart met vakjes:
//   next(match) → speler die aan de beurt is, value(match, speler, vakje), fill(match, speler, vakje, waarde|null) en
//   addExtra(match, speler, +1|-1) → nieuwe rounds, boxName(vakje), sheet(match, speler, open, esc) → HTML
import swapybara from './swapybara.js';
import yahtzee from './yahtzee.js';

export const GAMES = [swapybara, yahtzee];
export const gameOf = id => GAMES.find(g => g.id === id);

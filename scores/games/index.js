// Alle spellen van Spelscores. Een spel toevoegen = een module in deze map met dezelfde vorm als swapybara.js,
// hieronder in de lijst, en in ASSETS in sw.js. De database hoeft niet mee te veranderen (score_matches.rounds is vrij).
//   id, name, icon, minPlayers, maxPlayers, rounds (vast aantal), minutes (speelduur; bepaalt ook kort/gemiddeld/lang) en eventueel time (tekst daarvoor), rules (regels in gewone taal, HTML),
//   tieText (uitleg als een gelijke stand toch een winnaar heeft)
//   standing(match) → [{ player, total, place }] beste eerst, done(match), progress(match) → 'Ronde 2 van 3'
// Er zijn twee soorten (kind):
// 'rounds' — na elke ronde vul je in wat iedereen heeft:
//   table(match) → per ronde { <speler>: { text, note } }
//   emptyRound(match), pick(round, speler, waarde), check(match, round), input(match, round, esc, index), inputHelp
//   reminders(match) → regels om op te letten in de volgende ronde
//   open: true → het aantal rondes ligt niet vast (rounds = hoogstens); afronden doe je zelf
//   single: true → één telling aan het eind; zulke spellen maak je met tally() uit tally.js: alleen velden en regels
//   live(match, round, esc) → { <data-live>: html } dat tijdens het typen meeloopt
//   set(round, sleutel, tekst) → als input() tekstvelden heeft (data-k=sleutel)
// 'sheet' — elke speler heeft een eigen scorekaart met vakjes:
//   next(match) → speler die aan de beurt is, value(match, speler, vakje), fill(match, speler, vakje, waarde|null) → nieuwe rounds,
//   turns(match, speler) → aantal beurten, boxName(vakje), sheet(match, speler, open, esc) → HTML
import swapybara from './swapybara.js';
import yahtzee from './yahtzee.js';
import bokkenschieten from './bokkenschieten.js';
import catan from './catan.js';
import dominion from './dominion.js';
import eldorado from './eldorado.js';
import carcassonne from './carcassonne.js';
import frankszoo from './frankszoo.js';
import agricola from './agricola.js';
import machiavelli from './machiavelli.js';
import wingspan from './wingspan.js';
import vogelvrij from './vogelvrij.js';
import quick from './quick.js';

export const GAMES = [swapybara, yahtzee, bokkenschieten, catan, dominion, eldorado, carcassonne, frankszoo, agricola, machiavelli, wingspan, vogelvrij];
export const QUICK = quick;
export const gameOf = id => id === quick.id ? quick : GAMES.find(g => g.id === id);

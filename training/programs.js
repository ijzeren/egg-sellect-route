// Training — alle programma's. Een programma toevoegen = een map in sports/ met een PROGRAM-object en hier één regel.
//   kind 'lessons'  genummerde lessen in vaste volgorde (Pilates 30)
//   kind 'circuit'  steeds dezelfde training op vaste dagen (Bio-circuit)
//   kind 'sport'    geen training maar sport (padel, tennis, …): elke sport een eigen training, vaste dagen en losse keren
import { PROGRAM as PILATES } from './sports/pilates/index.js';
import { PROGRAM as BIOCIRCUIT } from './sports/biocircuit/index.js';
import { PROGRAM as SPORT } from './sports/sport/index.js';

export const PROGRAMS = [PILATES, BIOCIRCUIT, SPORT];
export const programById = id => PROGRAMS.find(p => p.id === id) || null;

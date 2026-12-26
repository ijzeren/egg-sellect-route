// Familie-app — de apps onder de hub. Een app toevoegen = één item in deze lijst (plus zijn eigen map).
//   id      vaste naam (Engels, ook gebruikt in opslagsleutels)
//   name    naam op de tegel
//   route   map vanaf de root (Engelse slug), bijv. 'eggs/'
//   icon    emoji op de tegel
//   status(ctx) → { line, sub } korte stand van zaken; ctx = { today, account, storage }
import * as P from '../training/program.js';
import { PROGRAMS } from '../training/programs.js';
import { ratingOf, fmtStars } from '../recipes/recipe.js';
import { dayItems, dueSoon, kindOf, externalItems } from '../agenda/plan.js';
import { isStay, nights, declarationDue } from '../rentals/tax.js';
import { tileStatus as lendTile } from '../lending/plan.js';
import { tileStatus as wishTile } from '../wishlist/plan.js';
import { tileStatus as packTile } from '../packing/plan.js';
import { tileStatus as scoreTile } from '../scores/plan.js';
import { tileStatus as brawlTile } from '../brawl/plan.js';
import './features.js';

const DSH = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
const MON = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const short = s => { const d = P.pd(s); return `${DSH[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`; };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// Functie aan voor deze gebruiker? Uit de kopie van team_apps.settings die de app op de telefoon bewaart (shared/app-settings.js).
const featOn = (account, storage, app, id) => globalThis.ThuisFeatures.on(storage.get(app, `${account.teamId}:appSettings`) || {}, app, id,
  account.role === 'admin' || !!(account.apps && account.apps[app] && account.apps[app].role === 'admin'));

//   about   één zin voor het aanzetten van de app
//   roles   rollen binnen de app (optioneel); 'member' is de standaard voor wie geen gezinsbeheerder is
export const APPS = [
  {
    id: 'eggs',
    name: 'Egg-sellent',
    route: 'eggs/',
    icon: '🥚',
    about: 'Eierronde langs de deur: afspraken, planning en besteladvies.',
    roles: { admin: 'Beheerder', member: 'Bezorger', walker: 'Bezorger' },
    status({ today, storage }) {
      const db = storage.raw('eggselent-data-v1');
      const sync = storage.raw('eggselent-sync-v1', {}) || {};
      if (!db || !Array.isArray(db.addresses)) return { line: 'Eierronde, afspraken en besteladvies', sub: '' };
      const active = db.addresses.filter(a => !a.excluded).length;
      const team = sync.team ? sync.team.name : '';
      const sub = [team, plural(active, 'adres', 'adressen')].filter(Boolean).join(' · ');
      const walk = (db.settings && db.settings.walkDays) || [], off = new Set(db.absences || []);
      const isWalk = d => walk.includes(P.dow(d)) && !off.has(d);
      if (isWalk(today)) {
        const n = (db.visits || []).filter(v => v.date === today).length;
        return { line: n ? `Ronde vandaag · ${plural(n, 'adres', 'adressen')} gedaan` : 'Vandaag ronde', sub, today: true };
      }
      for (let i = 1; i <= 28; i++) { const d = P.addDays(today, i); if (isWalk(d)) return { line: `Volgende ronde: ${short(d)}`, sub }; }
      return { line: 'Geen ronde gepland', sub };
    },
  },
  {
    id: 'training',
    name: 'Training',
    route: 'training/',
    icon: '🧘',
    about: 'Pilates 30 en Bio-circuit: trainen op je vaste dagen, samen of apart.',
    // Toont de actieve trainingen van deze gebruiker (zie training/app.js: tracks per gezin, per programma).
    status({ today, account, storage }) {
      const scope = account && account.teamId ? account.teamId : 'local';
      const tracks = storage.get('training', `${scope}:tracks`, {}) || {};
      const mine = t => t && !t.deleted && (!account || !account.teamId || (t.participants || []).includes(account.userId));
      const list = [];
      for (const pg of PROGRAMS) {
        // Sport (v3.28): elke sport is een eigen training; die tellen allemaal mee
        if (pg.kind === 'sport') {
          for (const t of Object.values(tracks).filter(x => x && x.program === pg.id && mine(x))) {
            const d = P.normalize(t.data), n = (d.settings.sport && d.settings.sport.n) || pg.name;
            if (!d.log.length && !d.settings.days.length && !P.plansFrom(d, today).length) continue;
            const s = P.sportStatus(d, today);
            list.push({ ...s, line: `${n}: ${s.line}` });
          }
          continue;
        }
        const t = tracks[storage.get('training', `${scope}:active:${pg.id}`)];
        if (!mine(t)) continue;
        const d = P.normalize(t.data);
        if (!d.log.length && !d.settings.days.length) continue;
        const s = pg.kind === 'circuit' ? P.circuitStatus(d, today) : P.status(d, pg.total, today);
        list.push({ ...s, line: `${pg.name}: ${s.line}` });
      }
      if (!list.length) return { line: 'Kies een programma', sub: 'Pilates 30 of Bio-circuit' };
      list.sort((a, b) => (b.today ? 1 : 0) - (a.today ? 1 : 0));
      return { line: list[0].line, sub: list[1] ? list[1].line : list[0].sub, today: list[0].today };
    },
  },
  {
    id: 'recipes',
    name: 'Gerechten',
    route: 'recipes/',
    icon: '🍲',
    about: 'Recepten van het gezin met bereidingsschema, sterren en een gezondheidsscore.',
    roles: { admin: 'Beheerder', member: 'Lid' },
    // Uit de kopie op de telefoon (recipes/app.js): favoriet van het gezin en aantal gerechten.
    status({ account, storage }) {
      const d = account && account.teamId ? storage.get('recipes', `${account.teamId}:data`) : null;
      const list = (d && d.recipes) || [];
      if (!list.length) return { line: 'Zet jullie favoriete gerechten erin', sub: '' };
      const best = list.map(x => ({ x, r: ratingOf(d.ratings, x.id) })).filter(o => o.r.count).sort((a, b) => b.r.avg - a.r.avg || b.r.count - a.r.count)[0];
      const sub = plural(list.length, 'gerecht', 'gerechten');
      return best ? { line: `Favoriet: ${best.x.title} ★ ${fmtStars(best.r.avg)}`, sub } : { line: 'Geef sterren aan je favorieten', sub };
    },
  },
  {
    id: 'agenda',
    name: 'Agenda',
    route: 'agenda/',
    icon: '📅',
    about: 'Schoolrooster, trainingen, wedstrijden en huiswerk van de kinderen in één weekoverzicht.',
    // Uit de kopie op de telefoon (agenda/app.js). Gekoppeld aan een persoon in de agenda? Dan alleen die planning.
    // Telt mee: eigen afspraken én wat uit de andere apps komt (eierronde, leveringen, trainingen). Trainingen uit de
    // kopie van Training als die er is: die is nieuwer als je net je trainingsdagen hebt veranderd.
    status({ today, account, storage }) {
      const d = account && account.teamId ? storage.get('agenda', `${account.teamId}:data`) : null;
      if (!d || !(d.people || []).length) return { line: 'Rooster, sport en huiswerk', sub: '' };
      const p = d.people.find(x => x.user_id && x.user_id === account.userId), pid = p ? p.id : null;
      const tr = Object.values(storage.get('training', `${account.teamId}:tracks`, {}) || {}).filter(t => t && t.data);
      const on = id => featOn(account, storage, 'agenda', id);
      const ext = !on('apps') ? [] : tr.length
        ? (d.ext || []).filter(x => !(x.ext && x.ext.app === 'training')).concat(externalItems({ tracks: tr, programs: PROGRAMS, people: d.people }))
        : d.ext || [];
      const own = on('links') ? d.items || [] : (d.items || []).filter(it => !it.integration_id);
      const items = dayItems(own.concat(ext), today, pid), soon = on('tasks') ? dueSoon(d.tasks, pid, today) : [];
      const hw = soon.length ? plural(soon.length, 'taak', 'taken') + ' huiswerk voor morgen' : '';
      if (!items.length) return { line: 'Vandaag niets gepland', sub: hw };
      const now = new Date(), hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const next = items.find(it => (it.end || it.start || '24:00') >= hm);
      const line = next ? `${next.meet || next.start || ''} ${next.icon || kindOf(next.kind)[2]} ${next.title}`.trim() : `Vandaag: ${plural(items.length, 'afspraak', 'afspraken')}`;
      return { line, sub: [plural(items.length, 'afspraak', 'afspraken') + ' vandaag', hw].filter(Boolean).join(' · '), today: !!next };
    },
  },
  {
    id: 'finance',
    name: 'Financiën',
    route: 'finance/',
    icon: '💶',
    about: 'Bij- en afschrijvingen van je bankrekeningen, vanzelf ingedeeld. Alleen jij ziet je rekening, tenzij je hem deelt.',
    // Uit de samenvatting op de telefoon (finance/app.js). Bewust zonder bedragen op het startscherm.
    status({ account, storage }) {
      const t = account && account.teamId ? storage.get('finance', `${account.teamId}:tile`) : null;
      if (!t || !t.accounts) return { line: 'Lees een export van je bank in', sub: 'Rabobank CSV of CAMT.053' };
      const sub = t.imported ? `${t.bank === 'ok' ? 'Laatst bijgewerkt' : 'Laatst ingelezen'} ${short(t.imported.slice(0, 10))}` : '';
      if (t.bank === 'renew') return { line: 'Bankkoppeling vernieuwen', sub, today: true };
      return t.open ? { line: `${plural(t.open, 'transactie', 'transacties')} nog in te delen`, sub } : { line: 'Alles ingedeeld', sub };
    },
  },
  {
    id: 'rentals',
    name: 'Verhuur',
    route: 'rentals/',
    icon: '🏡',
    about: 'Vakantiehuis: boekingen, eigen gebruik en de aangifte van de toeristenbelasting.',
    roles: { admin: 'Beheerder', member: 'Kijker' },
    // Uit de kopie op de telefoon (rentals/app.js): wie is er nu, wie komt er; beheerder: aangifte van vorige maand.
    status({ today, account, storage }) {
      const d = account && account.teamId ? storage.get('rentals', `${account.teamId}:data`) : null;
      const houses = (d && d.houses) || [];
      if (!houses.length) return { line: 'Boekingen en toeristenbelasting', sub: '' };
      const hid = storage.get('rentals', `${account.teamId}:house`), h = houses.find(x => x.id === hid) || houses[0];
      const list = (d.bookings || []).filter(b => b.house_id === h.id && isStay(b));
      const now = list.find(b => b.arrival <= today && today < b.departure), next = list.find(b => b.arrival > today);
      const admin = !!(account.apps && account.apps.rentals && account.apps.rentals.role === 'admin');
      const due = declarationDue(today, (d.declarations || []).filter(x => x.house_id === h.id).map(x => String(x.month).slice(0, 7)));
      const sub = admin && featOn(account, storage, 'rentals', 'decl') && (due.late || (due.open && +today.slice(8, 10) <= 5)) ? 'Aangifte toeristenbelasting doen' : h.name;
      if (now) return { line: `Bezet tot ${short(now.departure)} · ${plural(now.guests, 'persoon', 'personen')}`, sub, today: true };
      if (next) return { line: `Aankomst ${short(next.arrival)} · ${plural(nights(next), 'nacht', 'nachten')}`, sub, today: next.arrival === today };
      return { line: 'Geen boekingen gepland', sub };
    },
  },
  {
    id: 'groceries',
    name: 'Boodschappen',
    route: 'groceries/',
    icon: '🛒',
    about: 'Eén boodschappenlijst voor het gezin, met vaste boodschappen en een weekmenu uit Gerechten.',
    // Uit de kopie op de telefoon (groceries/app.js): wat er op de lijst staat en het weekmenu van deze week.
    status({ today, account, storage }) {
      const d = account && account.teamId ? storage.get('groceries', `${account.teamId}:data`) : null;
      if (!d) return { line: 'Eén lijst voor het hele gezin', sub: '' };
      // zelfde week als het weekmenu in de app: op zondag de week die komt
      const open = (d.items || []).filter(it => !it.checked_at).length, ws = P.weekStart(P.dow(today) === 0 ? P.addDays(today, 1) : today);
      const menu = featOn(account, storage, 'groceries', 'menu') ? (d.menu || []).filter(m => m.week === ws && !m.deleted).length : 0;
      const sub = menu ? plural(menu, 'gerecht', 'gerechten') + ' op het weekmenu' : '';
      return { line: open ? plural(open, 'boodschap', 'boodschappen') + ' op de lijst' : 'De lijst is leeg', sub };
    },
  },
  {
    id: 'lending',
    name: 'Uitlenen',
    route: 'lending/',
    icon: '🤝',
    about: 'Wat je uitleent of leent, en aan wie. Af en toe een herinnering, afvinken als het terug is.',
    // Uit de kopie op de telefoon (lending/app.js): hoeveel er weg is, en wat je moet nagaan.
    status({ today, account, storage }) {
      const d = account && account.teamId ? storage.get('lending', `${account.teamId}:data`) : null;
      if (!d) return { line: 'Uitgeleend en geleend', sub: '' };
      return lendTile(d.items || [], account.userId, today, featOn(account, storage, 'lending', 'reminders'));
    },
  },
  {
    id: 'wishlist',
    name: 'Verlanglijstje',
    route: 'wishlist/',
    icon: '🎁',
    about: 'Lijstjes voor je verjaardag of kerst. Privé, voor het gezin, of met een link voor iedereen.',
    // Uit de kopie op de telefoon (wishlist/app.js). Nooit iets over wat al gekocht is.
    status({ account, storage }) {
      const d = account && account.teamId ? storage.get('wishlist', `${account.teamId}:data`) : null;
      return wishTile((d && d.wishes) || [], account && account.userId);
    },
  },
  {
    id: 'packing',
    name: 'Paklijsten',
    route: 'packing/',
    icon: '🧳',
    about: 'Paklijsten en checklists voor vakanties, samen afvinken met het gezin.',
    status({ today, account, storage }) {
      const d = account && account.teamId ? storage.get('packing', `${account.teamId}:data`) : null;
      return packTile((d && d.lists) || [], today);
    },
  },
  {
    id: 'scores',
    name: 'Spelscores',
    route: 'scores/',
    icon: '🎲',
    about: 'Scores bijhouden bij spelletjes, met de telling van het spel zelf. Met twaalf spellen, van Yahtzee tot Catan, en een familiestand.',
    status({ account, storage }) {
      const d = account && account.teamId ? storage.get('scores', `${account.teamId}:data`) : null;
      return scoreTile((d && d.matches) || []);
    },
  },
  {
    id: 'brawl',
    name: 'Brawl Stars-vergelijker',
    route: 'brawl/',
    icon: '🥊',
    about: 'Welke knokker heeft per speltype de meeste kans om te winnen? Met de knokkers die ieder zelf heeft.',
    status({ account, storage }) {
      return brawlTile(account && account.teamId ? storage.get('brawl', `${account.teamId}:data`) : null);
    },
  },
];

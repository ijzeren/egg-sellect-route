// Functies aan/uit per app (feature toggles). Eén lijst voor alle apps; elk gezin kiest per functie.
//
// Afspraken (zie ook CLAUDE.md):
// - Een functie die je los kunt aan- of uitzetten, of eerst wilt uitproberen, krijgt hier een regel.
//   app     id uit shared/apps.js
//   id      vaste naam (Engels, verandert niet: staat in de database)
//   parent  optioneel: uitbreiding op een andere functie van dezelfde app; staat die uit, dan deze ook
//   name    korte naam in Instellingen
//   about   één zin: wat zie je als hij aan staat
//   def     standaardstand: 'on' (aan), 'test' (alleen beheerders) of 'off' (uit)
// - De stand per gezin staat in team_apps.settings.features: { boxes: 'off', ... }. Alleen wat afwijkt van def.
// - De app vraagt het na met ThuisFeatures.on(settings, app, id, isAdmin) en de schakelaars staan in de app zelf
//   (app-specifieke instellingen blijven in de app).
// Werkt als gewoon script (window.ThuisFeatures) én als module-import: import '../shared/features.js'.
(function (g) {
  const FEATURES = [
    { app: 'eggs', id: 'boxes', name: 'Doosjes bijhouden', about: 'Lege doosjes van 6 en 10: uitgegeven, terug van klanten, gekocht en geteld.', def: 'on' },
    { app: 'eggs', id: 'wafels', name: 'Stroopwafels', about: 'Stroopwafelweken plannen, verkoop aan de deur en voorraad pakjes.', def: 'on' },
    { app: 'eggs', id: 'wafelAnnounce', parent: 'wafels', name: 'Aankondigen aan de deur', about: 'In de weken vóór een stroopwafelweek vraagt de app aan de deur hoeveel pakjes iemand wil.', def: 'on' },
    { app: 'eggs', id: 'sumup', name: 'Afrekenen met SumUp', about: 'Wie wil, zet het daarna op de eigen telefoon aan bij Afrekenen met SumUp.', def: 'on' },
    { app: 'training', id: 'health', name: 'Gezondheid', about: 'Gewicht en stappen van de iPhone, alleen met toestemming van ieder zelf.', def: 'on' },
    { app: 'training', id: 'checkin', name: 'Afvinken en inzet', about: 'Per trainingsdag afvinken: gedaan, overgeslagen of afgemeld. Met een overzicht van je inzet, ook in de Agenda.', def: 'on' },
    { app: 'training', id: 'sports', name: 'Sport', about: 'Padel, tennis of een andere sport: vaste dagen en losse keren, met afvinken en in de agenda.', def: 'on' },
    { app: 'training', id: 'voice', name: 'Stem bij Pilates', about: 'Tijdens een Pilates-les leest een stem de oefeningen voor. Ieder zet de stem zelf aan of uit.', def: 'on' },
    { app: 'recipes', id: 'import', name: 'Gerechten importeren', about: 'Recepten in één keer inlezen uit een bestand of tekst.', def: 'on' },
    { app: 'recipes', id: 'health', name: 'Gezondheidsscore', about: 'Een cijfer en uitleg per gerecht van de Assistent, sorteren en filteren op gezond.', def: 'on' },
    { app: 'agenda', id: 'tasks', name: 'Huiswerk en toetsen', about: 'Huiswerk en toetsen per kind, met een datum en afvinken.', def: 'on' },
    { app: 'agenda', id: 'timetable', name: 'Schoolrooster invoeren', about: 'Het rooster per dag plakken of typen.', def: 'on' },
    { app: 'agenda', id: 'links', name: 'Agendalinks', about: 'Rooster uit Magister of een andere agenda vanzelf in de agenda.', def: 'on' },
    { app: 'agenda', id: 'apps', name: 'Uit andere apps', about: 'De eierronde, leveringen, trainingen en vakanties uit de andere apps in de agenda.', def: 'on' },
    { app: 'finance', id: 'bank', name: 'Bankkoppeling', about: 'Rabobank-rekening koppelen: nieuwe transacties komen elke dag vanzelf binnen.', def: 'on' },
    { app: 'finance', id: 'recurring', name: 'Vaste lasten', about: 'Wat elke maand terugkomt, met de volgende datum.', def: 'on' },
    { app: 'finance', id: 'payouts', name: 'Uitbetalingen verhuur', about: 'Uitbetalingen van Booking.com en Airbnb koppelen aan boekingen in Verhuur.', def: 'on' },
    { app: 'rentals', id: 'decl', name: 'Aangifte toeristenbelasting', about: 'Per maand de aangifte klaarzetten en afvinken.', def: 'on' },
    { app: 'rentals', id: 'costs', name: 'Kosten en begroting', about: 'Kosten invoeren, een begroting per jaar en het jaaroverzicht.', def: 'on' },
    { app: 'rentals', id: 'payouts', name: 'Uitbetalingen', about: 'Wat Booking.com en Airbnb hebben uitbetaald, en wat nog niet binnen is.', def: 'on' },
    { app: 'groceries', id: 'staples', name: 'Vaste boodschappen', about: 'Boodschappen met een ritme komen vanzelf op de lijst.', def: 'on' },
    { app: 'groceries', id: 'menu', name: 'Weekmenu', about: 'Gerechten kiezen voor de week; de ingrediënten gaan met één tik op de lijst.', def: 'on' },
    { app: 'groceries', id: 'prices', name: 'Prijzen van Albert Heijn', about: 'Per boodschap een product bij AH kiezen, met prijs, bonus en geschat totaal.', def: 'on' },
    { app: 'lending', id: 'reminders', name: 'Herinneringen', about: 'De dag voor de terugdatum, en af en toe de vraag of iets er nog is. In de app en in de avondmelding.', def: 'on' },
    { app: 'lending', id: 'ask', name: 'Vraag het terug', about: 'Een berichtje klaarzetten voor wie iets van jullie heeft.', def: 'on' },
    { app: 'lending', id: 'onward', name: 'Doorlenen', about: 'Iets wat je geleend hebt, uitlenen aan iemand anders, en bijhouden bij wie het ligt.', def: 'on' },
    { app: 'wishlist', id: 'claims', name: 'Ik koop dit', about: 'Bij een wens van een ander aangeven dat jij het koopt. Van wie de lijst is, ziet dat niet.', def: 'on' },
    { app: 'packing', id: 'trips', name: 'Vakanties', about: 'Een vakantie met een of meer paklijsten, ook te zien in de agenda.', def: 'on' },
    { app: 'packing', id: 'reminders', name: 'Herinneringen', about: 'Een seintje in de avondmelding, 3 dagen en 1 dag voor vertrek, als er nog iets open staat.', def: 'on' },
    { app: 'wishlist', id: 'share', name: 'Openbaar delen', about: 'Een lijst delen met een link, voor mensen zonder account. Uit: links die al gedeeld zijn, werken niet.', def: 'on' },
    { app: 'packing', id: 'templates', name: 'Voorbeeldlijsten', about: 'Een nieuwe lijst beginnen met een voorbeeld, zoals Zomervakantie of Kamperen.', def: 'on' },
    { app: 'scores', id: 'family', name: 'Familiestand', about: 'Eén stand over alle spellen samen, met een factor per persoon om leeftijd gelijk te trekken.', def: 'on' },
    { app: 'scores', id: 'quick', name: 'Losse uitslag', about: 'Van elk spel snel vastleggen wie er won, zonder punten bij te houden.', def: 'on' },
    { app: 'scores', id: 'ranking', name: 'Stand per spel', about: 'Wie er het vaakst wint, met gemiddelde en beste score.', def: 'on' },
    { app: 'brawl', id: 'sync', name: 'Koppelen met spelerstag', about: 'Knokkers en niveaus van een speler vanzelf ophalen uit Brawl Stars.', def: 'on' },
    { app: 'brawl', id: 'rotation', name: 'Nu te spelen', about: 'De speltypes die nu in het spel staan bovenaan, met de kaart.', def: 'on' },
    { app: 'brawl', id: 'missing', name: 'Nog niet in bezit', about: 'Per speltype sterke knokkers die een speler nog niet heeft.', def: 'on' },
    { app: 'groceries', id: 'alternatives', parent: 'prices', name: 'Goedkoper of gezonder', about: 'Bij een boodschap een goedkoper of gezonder product van hetzelfde soort.', def: 'on' },
  ];
  const STATES = { on: 'Aan', test: 'Test', off: 'Uit' };
  const find = (app, id) => FEATURES.find(f => f.app === app && f.id === id);
  // Stand voor dit gezin: wat het gezin koos, anders de standaard
  function state(settings, app, id){
    const f = find(app, id); if (!f) return 'off';
    const s = settings && settings.features && settings.features[id];
    return s in STATES ? s : f.def;
  }
  // Ziet deze gebruiker de functie? 'test' = alleen beheerders. Een uitbreiding werkt alleen als de functie erboven ook werkt.
  function on(settings, app, id, isAdmin){
    for (let f = find(app, id); f; f = f.parent ? find(app, f.parent) : null) {
      const s = state(settings, app, f.id);
      if (s === 'off' || (s === 'test' && !isAdmin)) return false;
    }
    return !!find(app, id);
  }
  const list = app => FEATURES.filter(f => f.app === app);
  // Nieuwe settings.features na het kiezen van een stand: de standaard hoeft niet bewaard
  function set(settings, app, id, value){
    const f = find(app, id), next = { ...((settings && settings.features) || {}) };
    if (!f || !(value in STATES)) return next;
    if (value === f.def) delete next[id]; else next[id] = value;
    return next;
  }
  g.ThuisFeatures = { FEATURES, STATES, state, on, list, set };
})(globalThis);

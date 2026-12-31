// Release notes van Thuis (de huis-gezinsapp, voorheen familie-app): wat gebruikers zien bij "Wat is nieuw" in de hub.
//
// Afspraken (zie ook CLAUDE.md):
// - Elke wijziging die live gaat krijgt een nieuwe versie, bovenaan deze lijst. Semantische versies:
//     major (4.0.0)  grote omslag of iets wat gebruikers opnieuw moeten doen (opnieuw inloggen, nieuwe werkwijze)
//     minor (3.2.0)  nieuwe functie of nieuwe app
//     patch (3.1.1)  foutoplossing of kleine verbetering
// - Dezelfde versie staat in sw.js (VERSION) en eggs/index.html (APP_VERSION); `npm test` controleert dat.
// - Notities in gewone taal voor gebruikers, per app: 'hub' (algemeen), 'eggs', 'training', …
// - Ingewikkelde functie? Schrijf er ook een kennisbankartikel bij (shared/kb.js) en verwijs ernaar met `kb`.
export const RELEASES = [
  {
    version: '3.40.2', date: '2026-12-31', title: 'Eieren: besteldatum en leverdatum uit elkaar',
    notes: [
      { app: 'eggs', text: 'Voeg je een levering toe, dan vraagt de app of de eieren er al zijn. Nog niet? Dan krijgt de bestelling de eerstvolgende leverdag als datum, niet de dag van vandaag.', kb: 'eggs-voorraad' },
      { app: 'eggs', text: 'Komt een levering later dan gepland, dan kies je zelf of hij vandaag kwam of op de geplande dag.', kb: 'eggs-voorraad' },
    ],
  },
  {
    version: '3.40.1', date: '2026-12-27', title: 'Brawl Stars: juiste namen van speltypes',
    notes: [
      { app: 'brawl', text: 'De koppeling met Brawl Stars staat aan. Speltypes zoals Brawl Hockey, Duels en Wipeout hebben nu hun gewone naam.', kb: 'brawl-vergelijker' },
    ],
  },
  {
    version: '3.40.0', date: '2026-12-26', title: 'Nieuwe app: Brawl Stars-vergelijker',
    notes: [
      { app: 'brawl', text: 'Nieuw: kies een speltype en zie welke van jouw knokkers de meeste kans heeft om te winnen. Een beheerder zet de app aan bij Gezin → Apps.', kb: 'brawl-vergelijker' },
      { app: 'brawl', text: 'Vul je spelerstag in en al je knokkers met hun niveau staan er meteen in. Zelf aanvinken kan ook.', kb: 'brawl-vergelijker' },
      { app: 'brawl', text: 'Nieuwe knokkers en winstkansen komen er vanzelf bij.', kb: 'brawl-vergelijker' },
    ],
  },
  {
    version: '3.39.1', date: '2026-12-26', title: 'Ook gasten in de stand',
    notes: [
      { app: 'scores', text: 'Zet Alle potjes en spelers aan en je ziet iedereen die meedeed, ook gasten. Staat hij uit, dan zie je de familiestand.', kb: 'familiestand' },
    ],
  },
  {
    version: '3.39.0', date: '2026-12-25', title: 'Familiestand met het hele gezin',
    notes: [
      { app: 'scores', text: 'De familiestand telt nu alleen potjes waar het hele gezin aan meedeed. Wil je alles meenemen? Zet Alle potjes meetellen aan.', kb: 'familiestand' },
    ],
  },
  {
    version: '3.38.1', date: '2026-12-22', title: 'Standen sorteren in Spelscores',
    notes: [
      { app: 'scores', text: 'In de familiestand zie je nu hoeveel potjes iemand speelde, en het gemiddelde aantal winstpunten per potje.', kb: 'familiestand' },
      { app: 'scores', text: 'Tik op een kop, zoals Gem. of Potjes, om de stand daarop te sorteren. Dat kan ook in de stand per spel.', kb: 'familiestand' },
    ],
  },
  {
    version: '3.38.0', date: '2026-12-22', title: 'Eén avondmelding, en Uitlenen onthoudt de terugdatum',
    notes: [
      { app: 'hub', text: 'Nieuw: de avondmelding. Hooguit één seintje per avond, en alleen als er iets is. Zet hem aan bij Gezin → Avondmelding. Je ziet er meteen een voorbeeld.', kb: 'meldingen' },
      { app: 'packing', text: 'Bijna op vakantie? 3 dagen en 1 dag van tevoren hoor je wat jij nog moet inpakken.', kb: 'meldingen' },
      { app: 'lending', text: 'Met een terugdatum krijg je nu altijd de dag ervoor een herinnering. Die werd soms overgeslagen.', kb: 'uitlenen' },
      { app: 'lending', text: 'Kies de terugdatum met één tik: 1 week, 2 weken of 1 maand.', kb: 'uitlenen' },
      { app: 'lending', text: 'Nieuw: Vraag het terug. De app zet een berichtje klaar dat je kunt sturen.', kb: 'uitlenen' },
    ],
  },
  {
    version: '3.37.0', date: '2026-12-22', title: 'Meer verlanglijstjes, en delen met een link',
    notes: [
      { app: 'wishlist', text: 'Je kunt nu meer lijstjes maken, bijvoorbeeld één voor je verjaardag en één voor kerst.', kb: 'verlanglijstje' },
      { app: 'wishlist', text: 'Per lijstje kies je wie het ziet: alleen jij, je gezin, of iedereen met de link.', kb: 'verlanglijstje' },
      { app: 'wishlist', text: 'Met de link ziet opa of een vriendin jouw lijstje zonder account. Ze vinken af wat ze kopen; jij ziet dat niet.', kb: 'verlanglijstje-delen' },
      { app: 'hub', text: 'Wie een lijstje bekijkt, kan daar zelf een account en een eigen gezin maken.', kb: 'verlanglijstje-delen' },
    ],
  },
  {
    version: '3.36.0', date: '2026-12-22', title: 'Vakanties met paklijsten, ook in de agenda',
    notes: [
      { app: 'packing', text: 'Nieuw: maak een vakantie en koppel er een of meer paklijsten aan. Je ziet alles wat mee moet bij elkaar.', kb: 'vakantie-paklijst' },
      { app: 'packing', text: 'Kies per ding wie het meeneemt. Met Verdelen gaat dat snel, ook voor een heel kopje tegelijk.', kb: 'vakantie-paklijst' },
      { app: 'agenda', text: 'Vakanties staan nu in de agenda. Vanaf twee dagen van tevoren staat er ook een ingang naar de paklijst.', kb: 'vakantie-paklijst' },
    ],
  },
  {
    version: '3.35.0', date: '2026-12-22', title: 'Eerlijke winstpunten en betere Yahtzee',
    notes: [
      { app: 'scores', text: 'De familiestand telt nu met winstpunten. Hoe hoger je eindigt, hoe meer je krijgt. Een lang spel of meer spelers levert meer op.', kb: 'familiestand' },
      { app: 'scores', text: 'Kinderen hebben standaard factor 1,3 en volwassenen 1. Punten ronden we altijd naar boven af.', kb: 'familiestand' },
      { app: 'scores', text: 'Een gezinsbeheerder kan de winstpunten per spel en per aantal spelers aanpassen.', kb: 'familiestand' },
      { app: 'scores', text: 'Bij elk spel zie je hoelang het ongeveer duurt.' },
      { app: 'scores', text: 'Yahtzee: vakjes kun je wegstrepen, en Yahtzee kun je vaker scoren: 50, 100, 150 of 200.', kb: 'spelscores' },
      { app: 'scores', text: 'Yahtzee stopt in de ronde waarin iemand geen leeg vakje meer heeft. Iedereen gooit even vaak.', kb: 'spelscores' },
    ],
  },
  {
    version: '3.34.0', date: '2026-12-21', title: 'Wingspan en Vogelvrij in Spelscores',
    notes: [
      { app: 'scores', text: 'Nieuw: Wingspan en Vogelvrij. Vul na de laatste ronde per speler in wat die heeft; de app telt de punten.', kb: 'spelscores' },
    ],
  },
  {
    version: '3.33.0', date: '2026-12-21', title: 'Zeven spellen erbij in Spelscores',
    notes: [
      { app: 'scores', text: 'Nieuw: Catan, Dominion, El Dorado, Carcassonne, Agricola en Machiavelli. Vul aan het eind per speler in wat die heeft; de app telt de punten.', kb: 'spelscores' },
      { app: 'scores', text: 'Nieuw: Frank’s Zoo, met partners, leeuwen en egels. De app zegt wie er samen spelen en stopt als twee spelers 19 punten hebben.', kb: 'spelscores' },
      { app: 'scores', text: 'De spellen die je het laatst speelde, staan bovenaan.' },
    ],
  },
  {
    version: '3.32.0', date: '2026-12-21', title: 'Familiestand, losse uitslagen en Bokken Schieten',
    notes: [
      { app: 'scores', text: 'Nieuw: Familiestand, over alle spellen samen. Je krijgt 1 punt voor meedoen en 1 punt voor elke speler die je verslaat.', kb: 'familiestand' },
      { app: 'scores', text: 'Een gezinsbeheerder kan kinderen een factor geven, bijvoorbeeld × 1,5. Zo maken ze ook kans in de familiestand.', kb: 'familiestand' },
      { app: 'scores', text: 'Nieuw: Losse uitslag. Leg van elk spel snel vast wie er won: tik de spelers aan in volgorde.', kb: 'familiestand' },
      { app: 'scores', text: 'De stand per spel staat nu in een lijst. Tik op een spel voor de stand en alle potjes, ook bij losse uitslagen.', kb: 'familiestand' },
      { app: 'scores', text: 'Nieuw spel: Bokken Schieten. Vul de limiet en de geiten in; de app ziet wie erboven zit.', kb: 'spelscores' },
    ],
  },
  {
    version: '3.31.0', date: '2026-12-21', title: 'Yahtzee in Spelscores',
    notes: [
      { app: 'scores', text: 'Nieuw: Yahtzee. Ieder heeft een eigen scorekaart. Tik op een vakje en kies de punten; de app telt op en rekent de bonus van 35 en extra Yahtzee’s mee.', kb: 'spelscores' },
      { app: 'scores', text: 'Invullen kan op één telefoon, of ieder op de eigen telefoon.', kb: 'spelscores' },
    ],
  },
  {
    version: '3.30.1', date: '2026-12-21', title: 'Swapybara vanaf 4 spelers',
    notes: [
      { app: 'scores', text: 'Swapybara begin je nu met 4 tot 8 spelers. Met 3 spelers kan niet meer.', kb: 'spelscores' },
    ],
  },
  {
    version: '3.30.0', date: '2026-12-21', title: 'Drie nieuwe apps: Verlanglijstje, Paklijsten en Spelscores',
    notes: [
      { app: 'hub', text: 'Er zijn drie nieuwe apps. Een beheerder zet ze aan bij Gezin → Apps, en voor kinderen per kind.' },
      { app: 'wishlist', text: 'Nieuw: Verlanglijstje. Typ wat je wilt hebben voor je verjaardag of kerst. Een link, prijs of notitie kan erbij.', kb: 'verlanglijstje' },
      { app: 'wishlist', text: 'Koop je iets voor een ander? Kies Ik koop dit. De rest ziet dat het geregeld is, maar van wie de lijst is niet.', kb: 'verlanglijstje' },
      { app: 'packing', text: 'Nieuw: Paklijsten. Maak zoveel lijsten als je wilt, begin met een voorbeeld en vink samen af. Een lijst kan ook alleen voor jezelf zijn.', kb: 'paklijsten' },
      { app: 'scores', text: 'Nieuw: Spelscores, te beginnen met Swapybara. Kies de kaart van iedereen; de app telt de punten en houdt bij wie het vaakst wint.', kb: 'spelscores' },
    ],
  },
  {
    version: '3.29.2', date: '2026-12-14', title: 'Adres weghalen zonder de voorraad te veranderen',
    notes: [
      { app: 'eggs', text: 'Een adres weghalen laat de verkochte eieren in de voorraad staan. Uitsluiten heet nu Weghalen: uitgesloten adressen vind je onderaan Route bij Weggehaald. Daar zet je ze ook terug.', kb: 'eggs-adressen' },
      { app: 'eggs', text: 'Bij Weghalen kun je ook de naam en het e-mailadres wissen. Dat kan niet terug.', kb: 'eggs-adressen' },
      { app: 'eggs', text: 'Levering ontvangen openen slaat niets meer op. Pas met Alles is binnen of een ingevuld aantal telt de levering mee. Kapot kan niet meer zijn dan geleverd.', kb: 'eggs-voorraad' },
      { app: 'eggs', text: 'De app onthoudt nu wanneer een verkoop of correctie is ingevoerd. Dat is voor een eenvoudigere voorraad in een volgende versie; je merkt er nu nog niets van.' },
    ],
  },
  {
    version: '3.29.1', date: '2026-12-09', title: 'Meer pakjes stroopwafels',
    notes: [
      { app: 'eggs', text: 'Stroopwafels aan de deur tel je nu met plus en min, zonder maximum. Meer dan 5 pakjes kan dus gewoon.' },
    ],
  },
  {
    version: '3.29.0', date: '2026-12-08', title: 'Nieuwe app: Uitlenen',
    notes: [
      { app: 'lending', text: 'Nieuw: Uitlenen. Leg in een paar tikken vast wat je uitleent en aan wie, of wat je van iemand leent. Een beheerder zet de app aan bij Gezin → Apps.', kb: 'uitlenen' },
      { app: 'lending', text: 'Doorlenen: iets wat je geleend hebt, leen je uit aan iemand anders. Je ziet dan van wie het is en bij wie het nu ligt.', kb: 'uitlenen' },
      { app: 'lending', text: 'Af en toe een herinnering: ligt het nog daar? Antwoord met Ja of vink af. Met meldingen aan krijg je een seintje op je telefoon.', kb: 'uitlenen' },
      { app: 'lending', text: 'Terug? Tik op het rondje. Het verdwijnt uit de lijst en blijft bewaard bij Historie.', kb: 'uitlenen' },
    ],
  },
  {
    version: '3.28.1', date: '2026-11-30', title: 'Verwachte verkoop en voorraad nauwkeuriger',
    notes: [
      { app: 'eggs', text: 'De verwachte verkoop was te hoog: de app rekende met 100% van de afspraken tot er 3 weken historie was. Nu rekent hij met wat er echt van de afspraken verkocht wordt, zodra er een week met afspraken is. Week 50 gaat daardoor van 840 naar ongeveer 630, en het besteladvies zakt mee.', kb: 'eggs-besteladvies' },
      { app: 'eggs', text: 'Bij de verwachte verkoop staat nu ook wat er de afgelopen weken echt verkocht is, zodat je het kunt vergelijken.' },
      { app: 'eggs', text: 'Pas je een levering achteraf aan (bijv. meer kapot) en is er die dag vóór de ronde geteld? Dan zie je bij de levering dat de telling niet meer klopt, en pas je hem met één tik aan.', kb: 'eggs-voorraad' },
    ],
  },
  {
    version: '3.28.0', date: '2026-11-28', title: 'Sport: padel, tennis of iets anders',
    notes: [
      { app: 'training', text: 'Nieuw: Sport. Voeg padel, tennis of een andere sport toe. Plan vaste dagen of losse keren op een datum, en vink af wat je gespeeld hebt.', kb: 'sport' },
      { app: 'agenda', text: 'Je sport staat in de agenda, op vaste dagen en losse keren, met de juiste naam en het juiste icoon.', kb: 'sport' },
    ],
  },
  {
    version: '3.27.0', date: '2026-11-28', title: 'Trainingen afvinken en je inzet',
    notes: [
      { app: 'training', text: 'Vink per trainingsdag af: gedaan, overgeslagen of afgemeld (ziek, vakantie). Tik daarvoor op een dag in de week.', kb: 'afvinken-inzet' },
      { app: 'training', text: 'Nieuw: Inzet. Je ziet hoeveel trainingen je deze maand deed, de laatste 8 weken in staafjes, en welke dagen je nog moet afvinken. Afgemeld telt niet mee.', kb: 'afvinken-inzet' },
      { app: 'agenda', text: 'Bij een training in de agenda staat nu of hij gedaan is. Doe je mee, tik dan op de training om hem af te vinken.', kb: 'afvinken-inzet' },
    ],
  },
  {
    version: '3.26.0', date: '2026-11-28', title: 'Functies aan of uit in alle apps',
    notes: [
      { app: 'hub', text: 'In elke app staat nu Instellingen → Functies. De gezinsbeheerder zet daar onderdelen aan, uit of op Test (alleen beheerders zien het). Wat al is ingevoerd, blijft bewaard.', kb: 'functies' },
      { app: 'training', text: 'Functies: Gezondheid (gewicht en stappen) en de stem bij Pilates kun je voor het gezin uitzetten. Instellingen vind je onder de programma\'s.', kb: 'functies' },
      { app: 'recipes', text: 'Functies: Gerechten importeren en de gezondheidsscore kun je uitzetten. Instellingen staat onder aan de lijst.', kb: 'functies' },
      { app: 'agenda', text: 'Functies: huiswerk, schoolrooster invoeren, agendalinks en afspraken uit Egg-sellent en Training kun je los uitzetten.', kb: 'functies' },
      { app: 'finance', text: 'Functies: bankkoppeling, vaste lasten en uitbetalingen verhuur kun je los uitzetten.', kb: 'functies' },
      { app: 'rentals', text: 'Functies: aangifte toeristenbelasting, kosten en begroting en de uitbetalingen kun je los uitzetten.', kb: 'functies' },
      { app: 'groceries', text: 'Functies: vaste boodschappen, weekmenu en prijzen van AH kun je uitzetten. "Goedkoper of gezonder" is een uitbreiding op de prijzen.', kb: 'functies' },
    ],
  },
  {
    version: '3.25.0', date: '2026-11-28', title: 'Voorraad klopt weer, en functies aan of uit',
    notes: [
      { app: 'eggs', text: 'Voorraad: een telling direct na een levering telt nu als "vóór de ronde". Wat je daarna verkoopt, gaat er meteen af. Daardoor stond de voorraad sinds 25 november 334 eieren te hoog; dat is hersteld.', kb: 'eggs-voorraad' },
      { app: 'eggs', text: 'Nieuw: Voorraad corrigeren (eieren erbij of eraf, met een reden) en Voorraad per dag. Leveringen, tellingen en correcties kun je achteraf wijzigen.', kb: 'eggs-voorraad' },
      { app: 'eggs', text: 'Nieuw: Instellingen → Functies. Zet Doosjes bijhouden, Stroopwafels of SumUp uit, of eerst op Test (alleen beheerders zien het).', kb: 'functies' },
    ],
  },
  {
    version: '3.24.0', date: '2026-11-28', title: 'Nieuwe app: Boodschappen',
    notes: [
      { app: 'groceries', text: 'Eén boodschappenlijst voor het hele gezin. Typ wat er bij moet ("2 uien") en vink af in de winkel. De lijst staat per afdeling en ververst vanzelf, ook als iemand anders iets toevoegt.', kb: 'boodschappen' },
      { app: 'groceries', text: 'Vaste boodschappen: melk elke week, wc-papier om de 2 weken. Ze komen vanzelf op de lijst als ze aan de beurt zijn. Koop je iets vaker of minder vaak, dan stelt de app een ander ritme voor.', kb: 'boodschappen' },
      { app: 'groceries', text: 'Weekmenu: kies gerechten uit Gerechten en voor hoeveel personen. Met één tik staan de ingrediënten op de lijst, opgeteld en omgerekend. Wat je altijd in huis hebt, slaat de app over.', kb: 'boodschappen' },
      { app: 'groceries', text: 'Tik op een boodschap en kies het product bij Albert Heijn. Dan zie je de prijs, de bonus van deze week en de Nutri-Score. De keuze geldt voor het hele gezin.', kb: 'boodschappen-prijzen' },
      { app: 'groceries', text: 'Is er een goedkoper of gezonder product van hetzelfde soort, dan zie je dat bij de boodschap. Eén tik en je wisselt. Wil je een vast merk? Zet "Alleen dit merk" aan.', kb: 'boodschappen-prijzen' },
      { app: 'groceries', text: 'Bovenaan de lijst staat wat de boodschappen ongeveer kosten bij AH en wat de bonus scheelt.' },
      { app: 'hub', text: 'Een beheerder zet Boodschappen aan bij Gezin → Apps.', kb: 'apps-aanzetten' },
    ],
  },
  {
    version: '3.23.0', date: '2026-11-26', title: 'Rabobank koppelen in Financiën',
    notes: [
      { app: 'finance', text: 'Koppel je Rabobank-rekening: nieuwe transacties komen dan elke nacht vanzelf binnen, met het saldo. Geen export meer nodig.', kb: 'financien-bank' },
      { app: 'finance', text: 'De toestemming bij de bank geldt 180 dagen. Twee weken ervoor vraagt de app je om te vernieuwen.', kb: 'financien-bank' },
      { app: 'finance', text: 'Lees je daarna toch nog een export in, dan slaat de app over wat de bank al bracht (en andersom).', kb: 'financien-inlezen' },
      { app: 'hub', text: 'Rabobank koppelen kan voorlopig alleen in ons eigen gezin. Inlezen van een export kan iedereen.' },
    ],
  },
  {
    version: '3.22.0', date: '2026-11-25', title: 'Verhuur: kosten, begroting en jaaroverzicht',
    notes: [
      { app: 'rentals', text: 'Nieuw in Verhuur: Jaaroverzicht. Per jaar de opbrengst, de kosten per boeking, de vaste lasten, het deel eigen gebruik en het resultaat. Ook hoeveel van de begroting de verhuur dekt.', kb: 'verhuur-kosten' },
      { app: 'rentals', text: 'Kosten invoeren: elektra, stookolie (met liters), tuinman, reparaties en meer. Investeringen staan apart, zodat ze het resultaat niet vertekenen.', kb: 'verhuur-kosten' },
      { app: 'rentals', text: 'Begroting per jaar per kostensoort. Neem met één tik de begroting van vorig jaar over.', kb: 'verhuur-kosten' },
      { app: 'rentals', text: 'Bij een boeking zie je nu ook wat hij netto oplevert: na schoonmaak, bedlinnen, makelaar en vaste kosten.', kb: 'verhuur-kosten' },
    ],
  },
  {
    version: '3.21.0', date: '2026-11-25', title: 'Uitbetalingen van Booking.com en Airbnb',
    notes: [
      { app: 'finance', text: 'Uitbetalingen van Booking.com en Airbnb herkent de app nu. Koppel ze met één tik aan de boeking in Verhuur. Betaalt Booking.com meerdere boekingen in één keer uit, dan zoekt de app welke boekingen samen dat bedrag zijn.', kb: 'verhuur-uitbetalingen' },
      { app: 'rentals', text: 'Bij een boeking zie je wanneer het geld binnenkwam, en of dat klopt met de uitbetaling die je verwachtte. Nieuw lijstje: Nog niet uitbetaald.', kb: 'verhuur-uitbetalingen' },
      { app: 'finance', text: 'Beheerders van Verhuur zien bij de boeking alleen de datum en het bedrag van een uitbetaling, niet de rest van je rekening.', kb: 'financien-privacy' },
    ],
  },
  {
    version: '3.20.0', date: '2026-11-25', title: 'Nieuwe app: Verhuur',
    notes: [
      { app: 'rentals', text: 'Nieuwe app Verhuur voor jullie vakantiehuis. Zet hem aan bij Gezin → Apps. Voer boekingen in van Booking.com, Airbnb of direct, en ook jullie eigen verblijven.', kb: 'verhuur' },
      { app: 'rentals', text: 'Bij een directe boeking rekent de app uit wat de gast betaalt: huur, schoonmaak, bedlinnen en de toeristenbelasting.', kb: 'verhuur' },
      { app: 'rentals', text: 'Aangifte toeristenbelasting: per maand alle verblijven in de volgorde van het portaal, met een kopieerknop per waarde. Je ziet ook wat je zelf moet betalen.', kb: 'verhuur' },
      { app: 'rentals', text: 'Een kijker ziet wie wanneer komt, zonder bedragen of namen. Handig voor de schoonmaak.', kb: 'verhuur' },
    ],
  },
  {
    version: '3.19.0', date: '2026-11-25', title: 'Nieuwe app: Financiën',
    notes: [
      { app: 'finance', text: 'Nieuw: Financiën. Download je transacties in Rabo Online Bankieren als CSV en lees ze in. Je ziet per maand wat er binnenkwam en wat eruit ging, per soort: boodschappen, energie, verzekeringen en zo verder.', kb: 'financien-inlezen' },
      { app: 'finance', text: 'Regels delen vanzelf in: kies bij een transactie een soort en tik op Altijd zo indelen. Vaste lasten herkent de app zelf.', kb: 'financien-indelen' },
      { app: 'finance', text: 'Een rekening die jij inleest, ziet alleen jij. Je kunt hem delen met de beheerders van het gezin, bijvoorbeeld de gezamenlijke rekening. Leden en kinderen zien nooit de rekening van een ander.', kb: 'financien-privacy' },
      { app: 'hub', text: 'Een beheerder zet Financiën aan bij Gezin → Apps.' },
    ],
  },
  {
    version: '3.18.0', date: '2026-11-24', title: 'Pilates: uitleg met voorbeeld en een stem',
    notes: [
      { app: 'training', text: 'Nieuw bij Pilates: bij elke oefening een bewegend voorbeeld en uitleg stap voor stap. Hoe kom je in de beginhouding, waar voel je het, waar let je op en wat is een makkelijkere variant.', kb: 'pilates-beginnen' },
      { app: 'training', text: 'Ken je de oefeningen al? Kies bij een les Beknopt voor de korte weergave van eerst. Uitgebreid staat standaard aan.', kb: 'pilates-beginnen' },
      { app: 'training', text: 'Tijdens de les zegt een stem wat er komt: de volgende oefening, of je op je rug of je knieën gaat, wanneer je van kant wisselt en af en toe een tip over je ademhaling. Zet hem uit met de knop Stem.', kb: 'pilates-beginnen' },
    ],
  },
  {
    version: '3.17.3', date: '2026-11-23', title: 'Tegel Agenda telt alles mee',
    notes: [
      { app: 'agenda', text: 'De tegel Agenda op het startscherm zei soms "Vandaag niets gepland", terwijl er wel een training of eierronde was. Die tellen nu mee, en een nieuwe trainingsdag zie je meteen.', kb: 'agenda-andere-apps' },
    ],
  },
  {
    version: '3.17.2', date: '2026-11-23', title: 'Gezondheid: duidelijkere uitleg voor gewicht',
    notes: [
      { app: 'training', text: 'De uitleg voor de opdracht op je iPhone klopt nu met iOS 27: de actie heet "Zoek gezondheidswaarden". Er staat ook stap voor stap hoe je je gewicht ophaalt.', kb: 'gezondheid' },
      { app: 'training', text: 'Een weging komt op de dag dat je echt woog, ook als je niet elke dag op de weegschaal staat. Zonder gewicht in Gezondheid krijg je geen foutmelding meer.', kb: 'gezondheid' },
    ],
  },
  {
    version: '3.17.1', date: '2026-11-23', title: 'Meldingen betrouwbaarder',
    notes: [
      { app: 'eggs', text: 'Herinneringen voor de loopdag en het bestellen komen betrouwbaarder op tijd binnen. De server wacht nu langer als hij even moet opstarten.' },
    ],
  },
  {
    version: '3.17.0', date: '2026-11-22', title: 'Gezondheid in Training',
    notes: [
      { app: 'training', text: 'Nieuw: houd je gewicht en stappen bij in Training, rechtstreeks van je iPhone. Een automatisering in Opdrachten stuurt ze één keer per dag. Alleen met jouw toestemming, en alleen jij ziet ze, tenzij je kiest om te delen met het gezin.', kb: 'gezondheid' },
      { app: 'hub', text: 'Voor kinderen geeft een beheerder eerst toestemming voor Gezondheid, bij Gezin → (kind).', kb: 'gezondheid' },
    ],
  },
  {
    version: '3.16.0', date: '2026-11-22', title: 'Agendalinks: rooster uit Magister in de agenda',
    notes: [
      { app: 'agenda', text: 'Nieuw: Agendalinks. Plak de agendalink van bijvoorbeeld het rooster in Magister, en de lessen komen vanzelf in de agenda. De app werkt ze elk half uur bij. Je kunt per persoon meerdere links toevoegen.', kb: 'agendalinks' },
    ],
  },
  {
    version: '3.15.0', date: '2026-11-22', title: 'Starttijd per dag',
    notes: [
      { app: 'training', text: 'Bij Trainingsdagen vul je nu per dag een starttijd in. Train je op maandag om 7:15 en op zaterdag om 9:30? Dan staat dat zo in de agenda. Had je al één tijd? Die staat nu bij al je trainingsdagen.', kb: 'agenda-andere-apps' },
      { app: 'agenda', text: 'Een afspraak die elke week terugkomt, kan nu op elke dag een andere tijd hebben. Kies de dagen en tik op Tijd per dag.', kb: 'agenda' },
    ],
  },
  {
    version: '3.14.1', date: '2026-11-22', title: 'Eieren: starttijden rustig invullen',
    notes: [
      { app: 'eggs', text: 'Het tijdwiel bij de starttijd van een loopdag sluit niet meer halverwege het invullen. De tijd wordt opgeslagen zodra je klaar bent.' },
    ],
  },
  {
    version: '3.14.0', date: '2026-11-22', title: 'Nieuwe naam: Thuis',
    notes: [
      { app: 'hub', text: 'De app heet nu Thuis en heeft een nieuw icoon: een huis met een hart. Alles werkt hetzelfde; je hoeft niets te doen.', kb: 'op-beginscherm' },
      { app: 'hub', text: 'Op de iPhone blijft het oude icoon met de naam Familie staan tot je de app opnieuw op je beginscherm zet. Dat hoeft niet. Wil je het toch? Lees eerst het artikel: je moet daarna opnieuw inloggen.', kb: 'op-beginscherm' },
    ],
  },
  {
    version: '3.13.0', date: '2026-11-22', title: 'Eierronde, leveringen en trainingen in de agenda',
    notes: [
      { app: 'agenda', text: 'De agenda toont nu ook de eierronde op de loopdagen (vanaf de starttijd tot 21:00), de leveringen eieren en de trainingen. Ze komen vanzelf mee uit Egg-sellent en Training; tik erop om die app te openen.', kb: 'agenda-andere-apps' },
      { app: 'eggs', text: 'Instellingen → Loopdagen: vul per loopdag de starttijd in. Bij Lopers kies je wie de ronde en de leveringen in de agenda krijgt.', kb: 'agenda-andere-apps' },
      { app: 'training', text: 'Bij Trainingsdagen kun je nu een starttijd invullen. Dan staat de training in de agenda van iedereen die meedoet.', kb: 'agenda-andere-apps' },
    ],
  },
  {
    version: '3.12.3', date: '2026-11-22', title: 'Eieren: melding "Dubbel ingevoerd?" klopt weer',
    notes: [
      { app: 'eggs', text: 'Een levering zonder aantal (niets besteld, niets geleverd) telt niet meer mee en verdwijnt vanzelf als je hem sluit. Daardoor bleef de melding "Dubbel ingevoerd?" soms staan terwijl er geen dubbele levering meer was.' },
    ],
  },
  {
    version: '3.12.2', date: '2026-11-22', title: 'Geen inzoomen meer',
    notes: [
      { app: 'hub', text: 'De app zoomt niet meer in of uit, ook niet bij dubbeltikken, knijpen met twee vingers of tikken in een invoerveld. De lettergrootte uit de instellingen van je iPhone blijft gewoon werken.' },
    ],
  },
  {
    version: '3.12.1', date: '2026-11-22', title: 'Eieren: leveringen onderweg in beeld',
    notes: [
      { app: 'eggs', text: 'Planning → Voorraad toont nu elke levering die nog onderweg is: datum, aantal en over hoeveel dagen. Tik erop om hem te wijzigen.', kb: 'eggs-besteladvies' },
      { app: 'eggs', text: 'Bij een levering staan Besteld en Ontvangen apart. Met "Alles is binnen" vul je in één tik het geleverde aantal in; daarna de kapotte eieren.' },
      { app: 'eggs', text: 'Staat er al een levering, dan vraagt "Levering toevoegen" eerst of je die bedoelt. Twee leveringen op dezelfde dag krijgen een waarschuwing "Dubbel ingevoerd?".' },
    ],
  },
  {
    version: '3.12.0', date: '2026-11-22', title: 'Eieren: afrekenen met SumUp',
    notes: [
      { app: 'eggs', text: 'Kies je bij een huis een aantal eieren, dan kan de app vragen of je wilt afrekenen en de SumUp-app openen. Het bedrag kies je in SumUp. Zet dit aan bij Instellingen → Afrekenen met SumUp (alleen op je eigen telefoon), met een testknop.', kb: 'eggs-sumup' },
    ],
  },
  {
    version: '3.11.4', date: '2026-11-22', title: 'Eieren: voorkeursdag wijzigen past de ronde aan',
    notes: [
      { app: 'eggs', text: 'Wijzig je een voorkeursdag (of voeg je er een toe), dan schuift de volgende keer mee als de app die zelf had gekozen. Zo staat het adres meteen op de goede dag in de ronde. Een datum die je aan de deur anders hebt afgesproken, blijft staan.' },
    ],
  },
  {
    version: '3.11.3', date: '2026-11-22', title: 'Eieren: menu onderaan terug',
    notes: [
      { app: 'eggs', text: 'Op de iPhone zijn het menu onderaan en de knoppen bij een huis weer zichtbaar, en je kunt weer tot onderaan scrollen (laatste adres, "Niet vandaag").' },
    ],
  },
  {
    version: '3.11.2', date: '2026-11-22', title: 'Eieren: NT en 0 in de ronde',
    notes: [
      { app: 'eggs', text: 'Ook in de lijst van de ronde staat nu een rode NT als iemand niet thuis was, en een grijze 0 als iemand geen eieren nam.' },
    ],
  },
  {
    version: '3.11.1', date: '2026-11-22', title: 'Eieren: duidelijker laatste keren',
    notes: [
      { app: 'eggs', text: 'Bij een huis zie je in de laatste 4 keer nu een grijze 0 als iemand geen eieren nam, en een rode NT als iemand niet thuis was (was een rood kruis).' },
    ],
  },
  {
    version: '3.11.0', date: '2026-11-22', title: 'Sauzen en "Past goed bij"',
    notes: [
      { app: 'recipes', text: 'Nieuwe soort: Saus en dip. Filter erop met Filter → Soort.', kb: 'gerechten' },
      { app: 'recipes', text: 'Elk gerecht heeft nu "Past goed bij": andere gerechten uit jullie verzameling en losse suggesties. Koppel je een saus aan een gerecht, dan zie je hem bij dat gerecht ook.', kb: 'gerechten' },
      { app: 'recipes', text: 'Receptpagina\'s in de stijl van jullie BBQ-recepten (.html) en Markdown met tabellen kun je nu ook importeren.', kb: 'gerechten-importeren' },
      { app: 'recipes', text: 'Nieuw in het gezin: pepersaus (steak au poivre), tzatziki en spareribs Memphis style.' },
    ],
  },
  {
    version: '3.10.1', date: '2026-11-22', title: 'Startscherm: groet bovenaan',
    notes: [
      { app: 'hub', text: 'De groet staat weer bovenaan het startscherm. Je gezin, leden, apps en account vind je onder de tegels.' },
      { app: 'hub', text: 'De melding "sessie verlopen" op het startscherm wordt weer netjes weergegeven.' },
    ],
  },
  {
    version: '3.10.0', date: '2026-11-22', title: 'Gerechten filteren',
    notes: [
      { app: 'recipes', text: 'Filter gerechten op soort, bereiding (smoker, oven, airfryer …), bereidingstijd, aantal personen, gezondheidsscore, sterren en ingrediënten (met of zonder).', kb: 'gerechten' },
      { app: 'recipes', text: 'De lijst laadt verder als je naar beneden scrolt, ook bij heel veel gerechten.' },
      { app: 'recipes', text: 'Alle gerechten hebben nu een gezondheidsscore.', kb: 'gezondheidsscore' },
    ],
  },
  {
    version: '3.9.1', date: '2026-11-22', title: 'Training opent het juiste programma',
    notes: [
      { app: 'training', text: 'Training opent meteen het programma dat er nu toe doet: waar je vandaag nog moet trainen, anders de eerstvolgende training, anders het programma dat je het laatst gebruikte.', kb: 'trainingsdagen-bonus' },
    ],
  },
  {
    version: '3.9.0', date: '2026-11-22', title: 'Gerechten met fases, temperaturen en tips',
    notes: [
      { app: 'recipes', text: 'Een gerecht toont de bereiding nu in fases, met genummerde stappen, de tijd per stap (ook een bereik, zoals 4–6 uur), de temperatuur en de kerntemperatuur.', kb: 'gerechten' },
      { app: 'recipes', text: 'Nieuw bij een gerecht: benodigdheden en tips. "Aan tafel om" plant nu ook gerechten die dagen van tevoren beginnen.', kb: 'gerechten' },
      { app: 'recipes', text: 'Importeren kan nu ook uit .json-bestanden (schema.org-recepten), en Markdown met fases, tijdregels en benodigdheden wordt beter herkend.', kb: 'gerechten-importeren' },
    ],
  },
  {
    version: '3.8.0', date: '2026-11-22', title: 'Geïmporteerde gerechten worden afgemaakt',
    notes: [
      { app: 'recipes', text: 'Een geïmporteerd gerecht wordt automatisch afgemaakt door de Assistent: duidelijke stappen, bereidingstijden en hoeveelheden, op basis van je originele bestand.', kb: 'gerechten-importeren' },
      { app: 'recipes', text: 'Daarna wordt het originele bestand verwijderd en krijgt het gerecht zijn gezondheidsscore. Tot die tijd staat er "Wordt verrijkt".', kb: 'gerechten-importeren' },
    ],
  },
  {
    version: '3.7.1', date: '2026-11-22', title: 'Past altijd op je telefoon',
    notes: [
      { app: 'hub', text: 'Geen schermen meer die breder zijn dan je telefoon. Lange woorden, zoals vakken, adressen en namen van gerechten, breken netjes af.' },
    ],
  },
  {
    version: '3.7.0', date: '2026-11-22', title: 'Gerechten importeren',
    notes: [
      { app: 'recipes', text: 'Importeer gerechten uit Markdown, tekst of een opgeslagen pagina, bijvoorbeeld recepten die Claude voor je schreef. Meerdere bestanden en meerdere recepten tegelijk.', kb: 'gerechten-importeren' },
      { app: 'recipes', text: 'De app herkent naam, personen, ingrediënten, bereiding en minuten per stap; je controleert alles voordat het erin gaat.', kb: 'gerechten-importeren' },
    ],
  },
  {
    version: '3.6.0', date: '2026-11-22', title: 'Beheer voor de hoofdbeheerder',
    notes: [
      { app: 'hub', text: 'Nieuw scherm Beheer voor de hoofdbeheerder van de app: apps voor alle gezinnen aan of uit, gezinnen uitschakelen of verwijderen, en hoofdbeheerders en de Assistent aanwijzen.', kb: 'hoofdbeheer' },
      { app: 'hub', text: 'Is je gezin uitgeschakeld, dan zie je dat op het startscherm. Er wordt niets verwijderd.' },
      { app: 'hub', text: 'Na het inloggen worden je gezin, hulp en beheer meteen geladen.' },
    ],
  },
  {
    version: '3.5.0', date: '2026-11-22', title: 'Nieuwe app: Agenda',
    notes: [
      { app: 'agenda', text: 'Nieuw: Agenda. Schoolrooster, trainingen, wedstrijden en afspraken van de kinderen in één dag- en weekoverzicht.', kb: 'agenda' },
      { app: 'agenda', text: 'Een kind hoeft geen eigen account te hebben om in de agenda te staan.', kb: 'agenda' },
      { app: 'agenda', text: 'Schoolrooster snel invoeren: per dag de lessen plakken.', kb: 'agenda-rooster-huiswerk' },
      { app: 'agenda', text: 'Huiswerk en toetsen bijhouden en afvinken; de app stelt de datum van de volgende les van dat vak voor.', kb: 'agenda-rooster-huiswerk' },
    ],
  },
  {
    version: '3.4.0', date: '2026-11-22', title: 'Nieuwe app: Gerechten',
    notes: [
      { app: 'recipes', text: 'Nieuw: Gerechten. Zet je favoriete gerechten erin met ingrediënten en bereidingsschema; de app rekent om naar het aantal personen en vertelt hoe laat je moet beginnen.', kb: 'gerechten' },
      { app: 'recipes', text: 'Geef sterren aan gerechten. Zo zie je wat het hele gezin het lekkerst vindt.', kb: 'gerechten' },
      { app: 'recipes', text: 'Elk gerecht krijgt automatisch een gezondheidsscore van 1 tot 10, met een tip om het gezonder te maken.', kb: 'gezondheidsscore' },
      { app: 'hub', text: 'Een beheerder zet Gerechten aan bij Gezin → Apps. Kinderen alleen als je het per kind aanzet.', kb: 'apps-aanzetten' },
    ],
  },
  {
    version: '3.3.0', date: '2026-11-22', title: 'Bio-circuit in Training',
    notes: [
      { app: 'training', text: 'Nieuw programma: Bio-circuit. 30 minuten op de toestellen in de sportschool, op je eigen vaste trainingsdagen.', kb: 'bio-circuit' },
      { app: 'training', text: 'Noteer na elke training je gewicht per toestel; volgende keer zie je wat je de vorige keer deed.', kb: 'bio-circuit' },
      { app: 'training', text: 'Training begint nu met een keuze uit de programma\'s. Ieder kiest zelf waar hij of zij aan meedoet.' },
    ],
  },
  {
    version: '3.2.0', date: '2026-11-22', title: 'Hulp: kennisbank, veelgestelde vragen en vragen stellen',
    notes: [
      { app: 'hub', text: 'Kennisbank met handleidingen bij alle apps, onder Hulp op het startscherm.' },
      { app: 'hub', text: 'Veelgestelde vragen voor alle gezinnen.' },
      { app: 'hub', text: 'Stel een vraag aan je gezin. Iedereen in het gezin kan antwoorden, en de Assistent zoekt ook een antwoord. Goede antwoorden komen in de veelgestelde vragen.', kb: 'vragen-stellen' },
      { app: 'hub', text: 'Wat is nieuw: na elke update zie je wat er veranderd is.' },
    ],
  },
  {
    version: '3.1.0', date: '2026-11-22', title: 'Gezinnen, rollen en één keer inloggen',
    notes: [
      { app: 'hub', text: 'Inloggen gebeurt nu in het startscherm en geldt voor alle apps.', kb: 'inloggen' },
      { app: 'hub', text: 'Gezinnen: maak een gezin, nodig anderen uit met een code en kies per lid de rol: beheerder, lid of kind.', kb: 'gezin-rollen' },
      { app: 'hub', text: 'Per gezin zet je apps aan of uit, en per lid kun je toegang en rol in een app regelen.', kb: 'apps-aanzetten' },
      { app: 'hub', text: 'Weergave (licht/donker) en passkeys staan nu bij Gezin en gelden voor alle apps.' },
      { app: 'eggs', text: 'Het eierteam is nu het gezin Dongstra. Alle adressen, bezoeken en voorraad zijn meegekomen.' },
      { app: 'eggs', text: 'Beheerder of bezorger stel je per gezinslid in bij Gezin.' },
    ],
  },
  {
    version: '3.0.0', date: '2026-11-22', title: 'De familie-app',
    notes: [
      { app: 'hub', text: 'Nieuw startscherm met een tegel per app en de stand van zaken.' },
      { app: 'eggs', text: 'Egg-sellent staat nu onder het startscherm; alles werkt zoals je gewend bent.' },
      { app: 'training', text: 'Nieuw: Training met Pilates 30. Kies je vaste trainingsdagen; op andere dagen kun je een bonustraining doen.', kb: 'trainingsdagen-bonus' },
      { app: 'training', text: 'Samen trainen of ieder apart, met de voortgang op al je telefoons.', kb: 'samen-trainen' },
    ],
  },
  { version: '2.8.0', date: '2026-11-20', title: 'Stroopwafels', notes: [{ app: 'eggs', text: 'Stroopwafelweken plannen, aankondigen aan de deur, afspraken, verkoop en voorraad per pakje.' }] },
  { version: '2.7.1', date: '2026-11-20', title: 'Besteladvies verbeterd', notes: [{ app: 'eggs', text: 'Advies voor de eerstvolgende levering zonder bestelling; de app vraagt wat er besteld is als de besteldag voorbij is.' }] },
  { version: '2.7.0', date: '2026-11-19', title: 'Reeks wijzigen', notes: [{ app: 'eggs', text: 'Voorkeursdag en frequentie van een adres wijzigen; doosjes van 6 en 10 bijhouden.' }] },
  { version: '2.6.0', date: '2026-11-19', title: 'Eierboekhouding', notes: [{ app: 'eggs', text: 'Voorraad, leveringen en tellingen; besteladvies binnen een marge.' }] },
  { version: '2.5.0', date: '2026-11-19', title: 'Frequentie per adres', notes: [{ app: 'eggs', text: 'Per adres elke week, of om de 2, 3 of 4 weken.' }] },
  { version: '2.4.0', date: '2026-11-19', title: 'Passkeys en meldingen', notes: [{ app: 'eggs', text: 'Inloggen met Face ID, meldingen op loopdagen en bij bestellen.' }] },
  { version: '2.0.0', date: '2026-11-19', title: 'Egg-sellent online', notes: [{ app: 'eggs', text: 'Accounts, teams en synchronisatie tussen telefoons.' }] },
];
export const VERSION = RELEASES[0].version;
export const APP_NAMES = { hub: 'Algemeen', eggs: 'Egg-sellent', training: 'Training', recipes: 'Gerechten', agenda: 'Agenda' };

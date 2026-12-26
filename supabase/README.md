# Egg-sellent koppelen aan Supabase

Hiermee krijgt de app inloggen (met een code per mail), teams en synchronisatie tussen
telefoons. Zonder deze stappen werkt de app gewoon lokaal op één telefoon.

Reken op ±30 minuten.

---

## 1. Project aanmaken
1. Maak een account op [supabase.com](https://supabase.com) en klik **New project**.
2. Kies als regio **Central EU (Frankfurt)**. De gegevens (adressen van klanten) blijven dan
   in de EU.
3. Bewaar het databasewachtwoord in je wachtwoordmanager. De app heeft het niet nodig.

## 2. Database inrichten
1. Ga naar **SQL Editor** → **New query**.
2. Plak de hele inhoud van [`schema.sql`](schema.sql) en klik **Run**.
   Het script kan veilig opnieuw worden uitgevoerd, bijvoorbeeld na een update.

Dit maakt de tabellen, de regels die ervoor zorgen dat elk team **alleen zijn eigen gegevens**
ziet, en de functies voor team aanmaken, uitnodigen en lid worden.

## 3. Inloggen met een code (belangrijk voor de iPhone)
Een inloglink in een mail opent in Safari, niet in de app op je beginscherm (die heeft een
eigen opslag). Daarom logt Egg-sellent in met een **6-cijferige code** die je in de app typt.
Supabase stuurt standaard alleen een link, dus de mailteksten moeten aangepast worden.
**Dat kan pas nadat stap 4 (eigen mailserver) is ingesteld.** Tot die tijd werkt de link uit
de standaardmail ook: tikken op de link logt in. Op de iPhone opent die link wel in Safari en
niet in de app op het beginscherm, dus voor dagelijks gebruik is de code nodig.

1. **Authentication → Emails → Templates**.
2. Pas **Magic Link** én **Confirm signup** allebei zo aan:
   - Onderwerp: `Je inlogcode voor Egg-sellent`
   - Inhoud: de inhoud van [`templates/code.html`](templates/code.html). Het belangrijkste is
     `{{ .Token }}`; dat wordt de code.
3. **Authentication → Sign In / Providers → Email**: laat *Email* aan staan.
   Stel bij *Email OTP Length* **6** in (of laat de standaard staan; de app accepteert 6–10 cijfers).

## 4. Eigen mailserver (nodig voordat anderen zich aanmelden)
De ingebouwde mailserver van Supabase is alleen om te testen: hij verstuurt een paar mails per
uur, en alleen naar e-mailadressen van leden van je Supabase-organisatie. Voor echte
gebruikers:

1. **Authentication → Emails → SMTP Settings → Enable custom SMTP**.
2. Vul de gegevens van je mailserver in (je eigen domein, of een dienst als Resend, Postmark of
   Brevo; bij dit volume meestal gratis). Afzender bijvoorbeeld `noreply@jouwdomein.nl`.
3. **Authentication → Rate Limits**: zet "emails per hour" op bijvoorbeeld 30.

Zet ook **Authentication → URL Configuration**: *Site URL* = het adres van de app
(bijv. `https://ijzeren.github.io/egg-sellect-route/`) en voeg dat adres met `**` erachter toe
bij *Redirect URLs*. Anders stuurt de inloglink naar de verkeerde plek.

## 5. App koppelen
1. **Project Settings → API Keys** (of de knop **Connect**): kopieer
   - de **Project URL** (`https://xxxx.supabase.co`)
   - de **publishable key** (`sb_publishable_…`) of, bij oudere projecten, de **anon key**.
2. Zet die in [`../config.js`](../config.js).
   **Nooit** de *secret* / *service_role* key gebruiken: die geeft volledige toegang.
3. Verhoog in [`../sw.js`](../sw.js) het versienummer (`VERSION`), zodat telefoons de nieuwe
   versie ophalen.

## 6. Online zetten
Upload naar je https-adres (bijv. `https://eieren.jouwdomein.nl/`):

```
index.html  sw.js  manifest.webmanifest  config.js  icon-180.png  icon-192.png  icon-512.png
```

De mappen `supabase/`, `tools/` en `docs/` zijn niet nodig op de server.

**Gebruik hetzelfde adres als het prototype**, als dat al op iemands telefoon staat. Dan blijven
de gegevens van het prototype staan en gaan ze bij "Nieuw eierbedrijf" mee naar het team.

## 7. Eerste keer gebruiken
1. **Beheerder** (bijv. Lynn): open de app → e-mailadres → code uit de mail →
   **Nieuw eierbedrijf**. Alles wat al op de telefoon stond, gaat mee naar het team.
2. **Instellingen → Team → Uitnodigingscode maken → Code delen** (bijv. via WhatsApp).
3. **Bezorger**: zet de app op het beginscherm → inloggen → **Ik heb een uitnodigingscode**.

Een bezorger kan rondes lopen, adressen beheren, afwezigheid melden en bestellingen invullen.
Alleen de beheerder kan loopdagen, afronding en de tekst bij afwezigheid wijzigen, en leden
uitnodigen of verwijderen.

## 8. Inloggen met passkeys (Face ID)
1. **Authentication → Passkeys**: zet aan.
2. Relying party: *ID* `ijzeren.github.io`, *naam* `Egg-sellent`, *origin* `https://ijzeren.github.io`.
3. In de app: eerst één keer inloggen met een code; de app vraagt daarna "Voortaan inloggen met
   Face ID?". Later ook via Instellingen → Passkeys.

Een passkey hoort bij het adres van de app. Verhuist de app naar een eigen domein, dan moet
iedereen opnieuw een passkey aanmaken.

## 9. Meldingen
1. **Databasetabellen**: zitten in [`schema.sql`](schema.sql) (opnieuw uitvoeren is veilig).
2. **Functie uitrollen** (eenmalig `npx supabase login`):
   ```bash
   npx supabase functions deploy push --project-ref istqegonfkfrkyddfajd --no-verify-jwt
   npx supabase secrets set --env-file supabase/functions/.env --project-ref istqegonfkfrkyddfajd
   ```
   `supabase/functions/.env` bevat het VAPID-sleutelpaar (staat niet in git). De publieke sleutel
   staat ook in [`../config.js`](../config.js). Nieuw paar maken: `npx web-push generate-vapid-keys`;
   dan moeten alle telefoons de meldingen opnieuw aanzetten.
3. **Tijdschema**: voer [`cron.sql`](cron.sql) uit in de SQL Editor (elke 15 minuten).
4. In de app (vanaf het beginscherm): Instellingen → Meldingen → *Zet meldingen aan*, en
   *Stuur testmelding*.

Wat er gestuurd wordt:
- **Ochtend van een loopdag**: aantal adressen en eieren. De getallen komen uit een samenvatting
  die de app na elke synchronisatie bijwerkt (`team_digest`).
- **Bestellen**: op de gekozen dag om 18:00, met het advies voor volgende week.
- **Teamberichten**: als iemand een dag afwezig meldt.
- **Avondmelding** (v3.38; instellen in de hub bij Gezin → Avondmelding): hooguit één per telefoon per avond, met wat er
  is bij Uitlenen en Paklijsten. Niets te melden = geen melding. Inhoud: [`functions/push/evening.js`](functions/push/evening.js).

---

## Goed om te weten
- **Gratis plan**: een project dat 7 dagen niet gebruikt wordt, wordt gepauzeerd (opnieuw
  aanzetten in het dashboard). De telefoons blijven dan gewoon werken en versturen hun
  wijzigingen zodra het project weer draait. Het Pro-plan (±$25/mnd) pauzeert niet en maakt
  dagelijkse backups.
- **Backup**: het gratis plan maakt geen automatische backups. Maak af en toe een backup via
  Instellingen in de app, of via **Database → Backups** (Pro).
- **Offline**: alles wordt eerst op de telefoon opgeslagen. Het bolletje rechtsboven toont de
  status: ✓ bijgewerkt · ⟳ 3 (wacht op versturen) · offline · ⚠️ (tik om opnieuw te proberen).
- **Conflict**: vullen twee mensen hetzelfde huis op dezelfde dag in, dan wint de laatste
  wijziging.

## Lokaal ontwikkelen
Vereist Docker. Draait de app op `localhost` of `127.0.0.1`, dan gebruikt hij automatisch de
lokale Supabase (zie `local` in [`../config.js`](../config.js)):

- **Er wordt geen mail verstuurd.** De inlogcode is altijd **123456**. Op het inlogscherm staat
  dan een blauwe melding "Lokaal testen".
- Achter de schermen maakt de app bij de eerste keer een lokaal account aan; daarna log je met
  hetzelfde adres en 123456 weer in.
- De vaste code werkt alleen als de app met een lokale Supabase praat (`http://127.0.0.1` of
  `http://localhost`), nooit met de online database.
- Het schema wordt bij het starten automatisch geladen
  (`migrations/…_eggselent_schema.sql` verwijst naar [`schema.sql`](schema.sql)).

```bash
npx supabase start -x studio,imgproxy,edge-runtime,logflare,vector,realtime,storage-api,postgres-meta,supavisor
python3 -m http.server 8765
```

Open daarna http://localhost:8765.

- Alles wissen en opnieuw beginnen: `npx supabase db reset`.
- Stoppen: `npx supabase stop`.
- Passkeys lokaal: alleen via `http://localhost:8765` (niet via 127.0.0.1; passkeys werken niet
  op een IP-adres).
- De meldingenfunctie draait lokaal mee; sleutels uit `supabase/functions/.env`.
- Twee telefoons nabootsen: `http://127.0.0.1:8765` en `http://telefoon-b.localhost:8765` hebben
  elk hun eigen opslag.
- Zonder Supabase testen (alleen op deze telefoon): in de console
  `localStorage.setItem('eggselent-config', JSON.stringify({supabaseUrl:''}))` en herladen.

### Productiegegevens lokaal gebruiken
Echte adressen en echte historie lokaal, om mee te testen:

```bash
node scripts/prod-naar-lokaal.mjs
```

- Leest productie **alleen-lezen** via de Supabase CLI (je eigen `npx supabase login`; geen
  databasewachtwoord of geheime sleutel). Productie wordt nooit gewijzigd.
- Zet het hele gezin in de lokale database: leden, apps per gezin en per lid, eieren (adressen,
  bezoeken ook verwijderde, afwezigheid, voorraad, doosjes, stroopwafels), training, gerechten, agenda en
  vragen; plus de FAQ en de apps voor alle gezinnen. Het script zoekt de tabellen zelf op (alles met
  `team_id`), dus nieuwe tabellen gaan vanzelf mee. Een eerdere kopie van hetzelfde gezin gaat eerst weg;
  andere lokale gezinnen blijven staan. Opnieuw draaien geeft een verse kopie.
- Verwijzingen naar gebruikers worden op e-mailadres gekoppeld aan dezelfde lokale gebruiker. Bestaat
  die lokaal nog niet: log lokaal één keer in met dat adres (code 123456) en draai het script opnieuw.
  Of geef een lokaal adres mee dat beheerder wordt, met alle apps:
  `node scripts/prod-naar-lokaal.mjs jij@voorbeeld.nl`.
- Daarna: open de app lokaal en kies het gezin.
- Niet gekopieerd: accounts, hoofdbeheerders, uitnodigingen en meldingen (`SKIP` in het script).
- De kopie bevat echte namen, adressen en e-mailadressen; ze staat alleen in de lokale database.
  `npx supabase db reset` wist alles weer.

---

## Van Egg-sellent 2.8 naar de familie-app 3.5 in één keer
Alle stappen hieronder samen, in deze volgorde, **vóór** de push naar `main` (een push gaat direct naar alle telefoons):
1. **SQL Editor**: voer [`schema.sql`](schema.sql) één keer uit (het bevat alles t/m v3.5).
2. **SQL Editor**: voer [`migrate-family-dongstra.sql`](migrate-family-dongstra.sql) één keer uit; controleer de laatste regel
   (Familie Dongstra, member:Lynn, admin:Marien, eggs:walker, eggs + training, 145 adressen, 183 bezoeken).
3. Maak het account voor de Assistent aan (zie v3.2.0, stap 2).
4. **Redirect URLs**: `https://ijzeren.github.io/egg-sellect-route/**` (met `**`).
5. Push naar `main`.
6. Na de push: zet in de app bij **Gezin → Apps** Gerechten en Agenda aan, en per kind bij **Gezin → (kind) → Apps**
   (zie v3.4.0 en v3.5.0). Plan de routine voor de gezondheidsscore (zie v3.4.0, stap 2).

Push je vóór stap 1–2, dan werken synchroniseren van Training en de rechten per app niet op de telefoons.
De losse secties hieronder beschrijven per versie wat er veranderde.

---

## Update naar de familie-app (v3.0.0)
Egg-sellent staat nu onder `/eggs/`, met een hub op de root en de app Training ernaast.
Doe dit **voordat** je de nieuwe versie naar GitHub pusht:

1. **SQL Editor**: voer [`schema.sql`](schema.sql) opnieuw uit. Dat voegt de tabel `training_tracks` toe
   (voortgang van trainingen per gezin); de bestaande tabellen blijven zoals ze zijn.
2. **Authentication → URL Configuration → Redirect URLs**: controleer dat er
   `https://ijzeren.github.io/egg-sellect-route/**` staat (met `**`). De inloglink stuurt nu terug naar
   `…/egg-sellect-route/eggs/`; zonder `**` werkt die link niet meer. (Inloggen met de code werkt pas als de eigen mailserver en het mailsjabloon
   uit stap 3–4 zijn ingesteld; tot dan stuurt Supabase alleen een link.)
3. Optioneel: deploy de push-functie opnieuw (`npx supabase functions deploy push`). Die stuurt dan
   direct naar `eggs/`. Niet verplicht: de app stuurt oude meldingslinks zelf door.

## Update naar gezinnen, rollen en apps (v3.1.0)
Inloggen gebeurt voortaan in het startscherm; gezinnen hebben rollen (beheerder, lid, kind) en apps per gezin.
Doe dit **vóór** je v3.1.0 pusht (na de stappen van v3.0.0 hierboven):

1. **SQL Editor**: voer [`schema.sql`](schema.sql) opnieuw uit. Nieuw: `team_apps`, `team_member_apps`, rechten per
   app. De rol "bezorger" wordt gezinsrol "lid" met de rol bezorger in Egg-sellent. Er gaat niets verloren.
2. **SQL Editor**: voer [`migrate-family-dongstra.sql`](migrate-family-dongstra.sql) uit. Het team "Lynn" heet daarna
   "Familie Dongstra" en Egg-sellent en Training staan aan. De laatste regel toont ter controle de rollen en aantallen.
3. Redirect URLs: de inloglink komt nu terug op het startscherm (`…/egg-sellect-route/`); met `**` (zie v3.0.0) is dat al goed.

Getest op een lokale kopie van productie (22 nov 2026): migratie twee keer achter elkaar, 20 rechtencontroles
(o.a. bezorger kan gezin en eierinstellingen niet wijzigen, app uit = geen toegang tot de gegevens).

## Update naar Hulp: kennisbank, FAQ en vragen (v3.2.0)
Doe dit vóór je v3.2.0 pusht. Push je 3.1.0 en 3.2.0 tegelijk, dan volstaat: `schema.sql` uitvoeren, daarna
`migrate-family-dongstra.sql`, daarna stap 2 hieronder.

1. **SQL Editor**: voer [`schema.sql`](schema.sql) opnieuw uit (nieuw: `platform_roles`, `faq`, `questions`, `answers`
   en de functies voor de Assistent en de hoofdbeheerder; plus 5 eerste veelgestelde vragen).
   Voer daarna [`migrate-family-dongstra.sql`](migrate-family-dongstra.sql) opnieuw uit: Marien wordt hoofdbeheerder
   (FAQ beheren). Controle: `select count(*) from platform_roles;` → 1.
2. **Account voor de Assistent** (de geplande Claude-routine die vragen beantwoordt):
   1. **Authentication → Users → Add user → Create new user**: e-mailadres bijv. `assistent@<jouw domein>`, een sterk
      wachtwoord, *Auto Confirm User* aan. Bewaar het wachtwoord in je wachtwoordmanager.
   2. **SQL Editor**: `insert into platform_roles (user_id, role) select id, 'runner' from auth.users where email = 'assistent@…';`
   3. Dit account kan alleen open vraagteksten lezen en antwoorden plaatsen (geen namen, gezinnen of gegevens).
      Gebruik: `RUNNER_EMAIL=… RUNNER_PASSWORD=… node scripts/runner.mjs list` — zie [`docs/runner.md`](../docs/runner.md).

## Update naar Bio-circuit in Training (v3.3.0)
Geen databasewijziging: Bio-circuit gebruikt dezelfde tabel `training_tracks` (programma `biocircuit`).
De app haalt nu de trainingen van alle programma's in één keer op; oudere telefoons blijven werken.

## Update naar Gerechten (v3.4.0)
Doe dit **vóór** je v3.4.0 pusht:

1. **SQL Editor**: voer [`schema.sql`](schema.sql) opnieuw uit. Nieuw: `recipes`, `recipe_ratings`, en voor de Assistent
   `runner_unscored_recipes()` en `runner_score_recipe()`. Gezinsleden kunnen de gezondheidsscore niet zelf zetten
   (geen schrijfrecht op die kolommen); wijzigt een recept, dan maakt de database de score leeg.
   Controle: `select count(*) from recipes;` → 0.
2. **Routine voor de gezondheidsscore**: de instructies staan in [`docs/recipe-scores.md`](../docs/recipe-scores.md).
   Ingesteld (22 nov 2026) als geplande taak "Gezondheidsscore gerechten" in de Claude-app op Mariens Mac, elke ochtend
   rond 07:30. Die gebruikt de Supabase CLI-login van die Mac (`npx supabase login`), geen runner-account. Draait de app
   niet, dan loopt de taak bij de volgende start. Liever in de cloud of los van de Mac? Gebruik dan het runner-account
   (v3.2.0, stap 2) met `RUNNER_EMAIL`/`RUNNER_PASSWORD`; het script kiest dat vanzelf.
3. Na de push: een beheerder zet **Gerechten** aan bij Gezin → Apps. Kinderen per kind.

Getest op de lokale database (22 nov 2026): schema twee keer achter elkaar; lid kan score niet zetten (ook niet bij
invoegen); ander lid kan andermans recept niet wijzigen, beheerder wel; sterren alleen op eigen naam; runner-functies
alleen voor de runner; score op een verouderde versie wordt geweigerd; recept wijzigen wist de score.

## Update naar Agenda (v3.5.0)
Doe dit **vóór** je v3.5.0 pusht:

1. **SQL Editor**: voer [`schema.sql`](schema.sql) opnieuw uit. Nieuw: `agenda_people`, `agenda_items`, `agenda_tasks`
   (alleen voor wie Agenda mag gebruiken in het gezin). Controle: `select count(*) from agenda_people;` → 0.
2. Na de push: een beheerder zet **Agenda** aan bij Gezin → Apps, en voor een kind met eigen account bij
   Gezin → (kind) → Apps. Kinderen zonder account zet je gewoon als persoon in de agenda.

## Update naar Beheer voor de hoofdbeheerder (v3.6.0)
**SQL Editor**: voer [`schema.sql`](schema.sql) opnieuw uit. Nieuw: `platform_apps` (apps voor alle gezinnen aan/uit),
`teams.disabled_at` (gezin uitschakelen) en de functies `platform_*` voor het scherm Beheer. Er verandert niets voor
gezinnen tot de hoofdbeheerder iets uitzet. Getest met `scripts/test-platform.mjs` (22 controles) op de lokale kopie.

## Update naar gerechten verrijken (v3.8.0)
Doe dit **vóór** je v3.8.0 pusht, en vóór de volgende run van de geplande taak "Gezondheidsscore gerechten"
(die vraagt nu naar de nieuwe kolom `status`):

1. **SQL Editor** (of `npx supabase db query --remote -f supabase/schema.sql`): voer [`schema.sql`](schema.sql) opnieuw uit.
   Nieuw op `recipes`: `status` ('import' of 'ready', bestaande gerechten worden 'ready'), `source` en `source_name`
   (de originele upload, tot het verrijken), en de functies `runner_import_recipes()` en `runner_enrich_recipe()`.
   `runner_unscored_recipes()` geeft voortaan alleen gerechten die klaar zijn. Gezinsleden kunnen status en upload niet
   zelf wijzigen. Controle: `select status, count(*) from recipes group by status;` → alleen 'ready'.
2. **Geplande taak "Gerechten verrijken"** (Claude-app op Mariens Mac): werkwijze in
   [`docs/recipe-enrich.md`](../docs/recipe-enrich.md), script `scripts/recipe-enrich.mjs` (CLI-login of runner-account).

Getest op de lokale database (22 nov 2026): schema twee keer; lid kan status en upload niet wijzigen; titel wijzigen
houdt het gerecht op 'import'; import zonder upload is meteen klaar; runner-functies alleen voor de runner; lege stap en
verouderde versie geweigerd; na verrijken upload weg, status klaar en pas dan in de lijst voor de gezondheidsscore.

## Update naar gerechten met fases en tips (v3.9.0)
Doe dit **vóór** je v3.9.0 pusht (staat al in productie sinds 22 nov 2026):

1. **SQL Editor** (of `npx supabase db query --remote -f supabase/schema.sql`): voer [`schema.sql`](schema.sql) opnieuw uit.
   Nieuw op `recipes`: `tools` en `tips` (lijsten). Stappen hebben optioneel `title`, `section`, `temp`, `core` en `max`
   (in de bestaande kolom `steps`). `runner_enrich_recipe()` krijgt `p_tools` en `p_tips`; de oude versie wordt eerst
   verwijderd, zodat er maar één is. Controle: `select count(*) from pg_proc where proname = 'runner_enrich_recipe';` → 1.
2. Let op: tot de push ziet de oude app (3.8) de nieuwe velden niet; wie in de oude app een gerecht wijzigt, verliest
   titels, fases, temperaturen, benodigdheden en tips van dat gerecht. Push dus snel na stap 1.

## Update naar sauzen en "Past goed bij" (v3.11.0)
Staat al in productie (22 nov 2026). Voor een nieuwe omgeving: voer [`schema.sql`](schema.sql) opnieuw uit.
Nieuw op `recipes`: `pairs` (lijst van `{ id?, text }`: een ander gerecht van het gezin of een vrije suggestie), plus de
rechten om die kolom te vullen. De soort `sauce` (Saus en dip) past binnen de bestaande controle op `category`.

## Eenmalige correctie: volgende keer na nieuwe voorkeursdag (v3.11.4)
Staat al in productie (22 nov 2026), geen schemawijziging. Wilhelminasingel 25, 31 en 33 kregen woensdag als extra
voorkeursdag nadat de app hun volgende keer al op do 26 nov had gezet; [`fix-2026-11-22-next-date.sql`](fix-2026-11-22-next-date.sql)
zet die op wo 25 nov (veilig om opnieuw te draaien). Vanaf 3.11.4 schuift de app zo'n zelfgekozen datum zelf mee.

## Update naar starttijd per dag (v3.15.0)
Doe dit **vóór** je v3.15.0 pusht (de Agenda bewaart anders geen afspraken meer):

```sql
alter table public.agenda_items add column if not exists day_times jsonb not null default '{}'::jsonb;
alter table public.agenda_items drop constraint if exists agenda_items_day_times_object;
alter table public.agenda_items add constraint agenda_items_day_times_object check (jsonb_typeof(day_times) = 'object');
```

Dit staat ook in [`schema.sql`](schema.sql) (opnieuw uitvoeren mag ook). Bestaande afspraken krijgen `{}`: dezelfde tijd
op elke dag, zoals voorheen. De starttijd per trainingsdag zit in de voortgang van Training (`settings.times`, geen
schemawijziging); een oude enkele tijd wordt vanzelf de tijd van elke trainingsdag.
Controle: `select count(*) from agenda_items where day_times <> '{}';` → 0.

## Update naar agendalinks (v3.16.0)
Staat in productie (22 nov 2026, samen met 3.15.0 en 3.17.0). Voor een nieuwe omgeving, vóór het pushen, in deze volgorde:

1. **SQL Editor**: voer [`schema.sql`](schema.sql) opnieuw uit (bevat ook de stap van 3.15.0). Nieuw:
   `platform_integrations`, `integrations`, `integration_secrets` (de links; alleen voor de server),
   `integration_runs`, op `agenda_items` de kolommen `integration_id` en `external_id`, en de functies
   `integration_save`, `integration_delete`, `platform_set_integration`, `platform_integration_stats`.
   Controle: `select count(*) from integrations;` → 0.
   Het schema geeft nu ook de **service role** (de server) rechten op alle tabellen in `public`. In productie had die
   rol geen rechten (ontdekt op 22 nov 2026); daardoor faalden ook de meldingen van Egg-sellent. Controle:
   `select count(*) filter (where has_table_privilege('service_role', c.oid, 'SELECT')) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r';`
   → gelijk aan het aantal tabellen.
2. **Functie deployen**:
   ```bash
   npx supabase functions deploy integrations --project-ref istqegonfkfrkyddfajd --no-verify-jwt
   ```
   Geen eigen geheimen nodig (SUPABASE_URL en de sleutels levert Supabase zelf).
3. **Tijdschema**: voer [`cron.sql`](cron.sql) opnieuw uit (maakt ook de job `thuis-integrations`, elke 30 minuten).
   Controle: `select jobname, schedule from cron.job;` → `egg-sellent-push` en `thuis-integrations`.

Lokaal getest met een eigen testagenda (http): `npx supabase functions serve integrations --no-verify-jwt --env-file <bestand>`
met `INTEGRATIONS_ALLOW_HTTP=1` in dat bestand, en in de lokale database (als `supabase_admin`):
`alter database postgres set app.integrations_allow_http = 'on';`. **Nooit in productie**: daar zijn alleen https-links
toegestaan. De link van een agenda komt nooit terug in de app, in foutmeldingen of in het logboek.

## Update naar Gezondheid in Training (v3.17.0)
Doe dit **vóór** je v3.17.0 pusht (na de stappen van 3.16.0):

1. **SQL Editor**: voer [`schema.sql`](schema.sql) opnieuw uit. Nieuw: `health_permissions` (toestemming voor kinderen),
   `health_samples` (gewicht en stappen per dag; alleen de gebruiker zelf, of het gezin als die deelt), type
   `apple_health` in `integrations`, de functies `health_enable`, `health_set_share`, `health_delete`, `health_allow`,
   `health_may`, en een trigger die gezondheid wist als iemand het gezin verlaat.
   Controle: `select count(*) from health_samples;` → 0.
2. **Functie opnieuw deployen** (de modus ingest is nieuw):
   ```bash
   npx supabase functions deploy integrations --project-ref istqegonfkfrkyddfajd --no-verify-jwt
   ```
De persoonlijke link is `…/functions/v1/integrations?t=<token>`; op de server staat alleen de sha256 van het token.
De hoofdbeheerder ziet in Beheer alleen aantallen, nooit metingen.

## Meldingen: langere wachttijd (v3.17.1)
Al gedaan in productie op 23 nov 2026. Bij een nieuw project: voer [`cron.sql`](cron.sql) opnieuw uit.

De geplande taak `egg-sellent-push` wacht nu 30 seconden op de functie `push` in plaats van 5 (de standaard van pg_net).
Bij een koude start duurde de functie soms langer dan 5 seconden, en dan stond er een time-out in `net._http_response`.
Controle: `select jobname, position('timeout_milliseconds := 30000' in command) > 0 from cron.job;` → `true` bij
`egg-sellent-push`.

## Avondmelding (v3.38.0)
Doe dit **vóór** je v3.38.0 pusht, in deze volgorde. Geen nieuwe tabellen; bestaande gegevens veranderen niet en de vorige
versie van de app blijft werken.

1. Voer [`schema.sql`](schema.sql) opnieuw uit (nieuw: de trigger `lend_touch` bewaart een herinnering voor de terugdatum
   ook zonder ritme, en `push_own` laat elk gezinslid zijn telefoon aanmelden).
   Controle: `select with_check from pg_policies where policyname = 'push_own';` → bevat `is_member`, niet `has_app`.
2. Rol de meldingenfunctie opnieuw uit (nieuw bestand `evening.js` gaat vanzelf mee):
   `npx supabase functions deploy push --project-ref istqegonfkfrkyddfajd --no-verify-jwt`

Het tijdschema (`cron.sql`) verandert niet. **Terug:** `git revert` en de functie van v3.37.0 opnieuw uitrollen.

## Verlanglijstjes delen (v3.37.0)
Doe dit **vóór** je v3.37.0 pusht. Een nieuwe tabel en nieuwe kolommen; bestaande wensen komen per persoon op één lijst
voor het gezin. De vorige versie van de app blijft werken.

1. Voer [`schema.sql`](schema.sql) opnieuw uit. In één keer met controle en live zetten: [`scripts/go-live.sh`](../scripts/go-live.sh).
   Nieuw: `wish_lists`, `wishes.list_id`, `wish_claims.guest_key` en `guest_name`, en de functies `wish_public_list` en
   `wish_public_claim`. Alleen die twee functies zijn zonder account te gebruiken, en alleen met de geheime link.
   Controle: `select count(*) from wish_lists; select count(*) from wishes where list_id is null;` → tweede is 0.
2. **Eigen mailserver** (stap 4 hierboven) is nodig voordat onbekenden zich aanmelden. De ingebouwde mailserver van
   Supabase verstuurt maar een paar mails per uur; daarna krijgt een nieuwe bezoeker "email rate limit exceeded".

Rechten testen (lokaal): `node scripts/test-wishlist.mjs`. **Terug:** `git revert` is genoeg; gedeelde links werken dan niet meer.

## Vakanties bij Paklijsten (v3.36.0)
Doe dit **vóór** je v3.36.0 pusht. Een nieuwe tabel en twee nieuwe kolommen; bestaande gegevens veranderen niet en de
vorige versie van de app blijft gewoon werken.

1. Voer [`schema.sql`](schema.sql) opnieuw uit, of alleen het deel `Paklijsten bij een vakantie (Thuis, v3.36)`.
   Nieuw: `pack_trips`, `pack_lists.trip_id`, `pack_items.who`, met triggers en rechten.
   Controle: `select count(*) from pack_trips; select trip_id from pack_lists limit 1; select who from pack_items limit 1;` → geen fout.

`pack_trips` is te lezen met Paklijsten of Agenda, en te wijzigen met Paklijsten. **Terug:** `git revert` is genoeg.

## Nieuwe app Brawl Stars-vergelijker (v3.40.0)
Doe dit **vóór** je v3.40.0 pusht. Alleen nieuwe tabellen; bestaande gegevens veranderen niet.

1. Op je telefoon: plak [`brawl-live.sql`](brawl-live.sql) in de SQL Editor (tabellen én cron, dus stap 1 en 4).
   Anders: **SQL Editor** (of `npx supabase db query --remote -f supabase/schema.sql`): voer [`schema.sql`](schema.sql) opnieuw uit.
   Nieuw: `brawl_players` (per gezin), `brawl_brawlers`, `brawl_stats`, `brawl_seen`, `brawl_state` en de functies
   `brawl_ingest` (alleen de server) en `brawl_rates`. Controle:
   `select has_table_privilege('authenticated', 'brawl_seen', 'select');` → `false`.
2. **Sleutel van Supercell** (doet de eigenaar zelf): op https://developer.brawlstars.com een sleutel maken met IP-adres
   `45.79.218.79`. Dat is de tussenserver van RoyaleAPI (https://docs.royaleapi.com): Supercell wil een vast adres en dat
   hebben Edge Functions niet. De sleutel gaat dus langs RoyaleAPI; hij geeft alleen toegang tot openbare spelgegevens.
   Zet hem bij Edge Functions → Secrets als `BRAWL_API_KEY`. Zonder sleutel werkt alleen de lijst met knokkers.
3. **Edge Function** uitrollen: `npx supabase functions deploy brawl --project-ref istqegonfkfrkyddfajd --no-verify-jwt`
4. **Cron**: voer [`cron.sql`](cron.sql) opnieuw uit (nieuw: `thuis-brawl`, elk half uur). Controle na een half uur:
   `select value from brawl_state where key = 'public';` → `connected: true` en een verse `stats_at`.
5. Na de push: een gezinsbeheerder zet de app aan bij **Gezin → Apps**.

Winstkansen komen niet uit een bestaande lijst: de functie telt de potjes van 60 spelers per keer (top 200 van de wereld en van
Nederland). Bewaard blijven alleen tellingen (30 dagen) en 5 dagen lang een code per potje; geen gegevens van die spelers.
**Terug:** `git revert`, en `select cron.unschedule('thuis-brawl');`. De tabellen mogen blijven.

Getest op een lokale Postgres 16 met PostgREST en de functie in Deno (26 dec 2026), met een nagebouwde Brawl Stars-server:
`schema.sql` twee keer zonder fouten; iemand buiten het gezin en een kind zonder toegang zien niets; de app kan tellingen niet
wijzigen; 25 rondes tellen zonder dubbele potjes. Nog niet getest met de echte servers of een kopie van productie.

## Nieuwe apps Verlanglijstje, Paklijsten en Spelscores (v3.30.0)
Doe dit **vóór** je v3.30.0 pusht. Alleen nieuwe tabellen; bestaande gegevens veranderen niet.
Alles in één keer (tabellen, controle en daarna live): [`scripts/go-live.sh`](../scripts/go-live.sh); het commando staat bovenin.

1. **SQL Editor** (of `npx supabase db query --remote -f supabase/schema.sql`): voer [`schema.sql`](schema.sql) opnieuw uit.
   Nieuw: `wishes` en `wish_claims` (verlanglijstje, en wie wat koopt), `pack_lists` en `pack_items` (paklijsten),
   `score_matches` (potjes), met hun triggers en de functies `wish_can_claim` en `pack_can_see`.
   Controle: `select count(*) from wishes, pack_lists, score_matches;` → 0, zonder fout.
2. Na de push: een gezinsbeheerder zet de apps aan bij **Gezin → Apps** (kinderen per kind).

Wie wat koopt (`wish_claims`) is nooit leesbaar voor wie de wens op zijn lijst heeft; `scripts/prod-naar-lokaal.mjs`
kopieert die tabel daarom ook niet. Wie de database zelf beheert, kan het met SQL wel zien.

**Terug:** `git revert` is genoeg; de tabellen mogen blijven.

Getest op een lokale Postgres 16 (21 dec 2026): `schema.sql` twee keer achter elkaar zonder fouten; de eigenaar van een
wens (ook als beheerder) ziet geen `wish_claims` en krijgt bij zelf kiezen altijd dezelfde fout, of de wens nu al gekozen is
of niet; een kind zonder toegang en iemand buiten het gezin zien niets; een lijst die niet gedeeld is, is alleen voor de maker.
Niet getest tegen een kopie van productie (`scripts/prod-naar-lokaal.mjs`).

## Voorraad: vaste tijdstippen en adres weghalen (v3.29.2)
Doe dit **vóór** je v3.29.2 pusht. Alleen nieuwe kolommen en een trigger; bestaande gegevens veranderen niet en de app
rekent nog precies zoals v3.29.1 (voorbereiding op de eenvoudige voorraad, R2).

1. Eerst op een verse lokale kopie: `node scripts/prod-naar-lokaal.mjs`, daarna [`schema.sql`](schema.sql) via psql in de
   container (twee keer mag), `npm test` en `node scripts/voorraad-vergelijk.mjs` (toont per gezin de voorraad per dag; de
   poort kan nu nog niet falen, want niemand heeft v3.29.2).
2. **SQL Editor** (of `npx supabase db query --remote -f supabase/schema.sql`): voer [`schema.sql`](schema.sql) opnieuw uit.
   Nieuw: `visits.sold_at` (eerste invoer van de verkoop), `stock_events.at` (moment van een correctie; later ook tellingen),
   `stock_events.dup_ok` (standaard `false`) en de trigger `times_guard` op `visits` en `stock_events`: een eerste `sold_at`
   wordt nooit overschreven, en `sold_at`/`at` kunnen niet later zijn dan de serverklok. De trigger draait na `sync_row`
   (alfabetisch), dus een oudere wijziging van een telefoon die offline was, wordt nog steeds genegeerd.
   Controle: `select count(*) from visits where sold_at is not null;` → 0 en
   `select tgname from pg_trigger where tgname = 'times_guard';` → 2 rijen.
3. Push naar `main`. Telefoons halen bezoeken en voorraad één keer helemaal opnieuw op (`full3292`).

**Terug:** `git revert` is genoeg; kolommen en trigger mogen blijven (oude app stuurt ze niet, de trigger doet niets bij
leeg). Helemaal weg: `drop trigger times_guard on public.visits; drop trigger times_guard on public.stock_events;`
(kolommen laten staan).

**Daarna: R2 (eenvoudige voorraad) pas na de poort.** Wacht tot alle telefoons op v3.29.2 staan (een paar dagen ronde),
maak een verse lokale kopie en draai `node scripts/voorraad-vergelijk.mjs` (zet `R1_DATE` in het script of geef
`--r1 <datum van deze push>`). Het script stopt met exit-code 1 als, per gezin: (a) er in de laatste 14 dagen sinds R1
verkoop is ingevoerd zonder `sold_at` (een telefoon op een oude versie), of (b) sinds R1 bezoeken met verkoop zijn
weggegooid omdat een oude telefoon een adres verwijderde. Bij elke overtreding staat wie het deed: laat die telefoon
bijwerken (app openen) en draai opnieuw. In R2 komt (c) erbij (verschil oud/nieuw zonder reden), via
`scripts/lib/stock-new.mjs`. De oude berekening staat bevroren in `scripts/lib/stock-old.mjs`.

Getest op een lokale Postgres 16 (14 dec 2026): `schema.sql` twee keer achter elkaar zonder fouten (ook met gegevens);
eerste `sold_at` blijft staan bij een tweede telefoon; upsert zonder `sold_at` laat hem staan; `sold_at` en `at` in de
toekomst worden servertijd; `at` bewust op null zetten kan; een oudere wijziging wordt door `sync_row` genegeerd;
2 triggers. Nog niet getest tegen een kopie van productie (`scripts/prod-naar-lokaal.mjs`).

## Nieuwe app Uitlenen (v3.29.0)
Doe dit **vóór** je v3.29.0 pusht. Eén nieuwe tabel; bestaande gegevens veranderen niet.

1. **SQL Editor** (of `npx supabase db query --remote -f supabase/schema.sql`): voer [`schema.sql`](schema.sql) opnieuw uit.
   Nieuw: `lend_items` (wat er is uitgeleend of geleend, met historie) en de trigger `lend_touch` (tijd van terugbrengen
   van de server, wie het regelt moet lid zijn van het gezin). Alleen voor wie Uitlenen mag gebruiken (`has_app(team_id, 'lending')`).
   Gewijzigd voor meldingen: de regel `push_own` op `push_subscriptions` laat nu ook Uitlenen toe (niet alleen
   Egg-sellent), en de trigger `push_prefs_merge` voegt de instellingen van beide apps samen in `prefs`, zodat de ene
   app die van de andere niet overschrijft. Controle: `select count(*) from lend_items;` → 0.
2. **Functie `push` opnieuw uitrollen**: `npx supabase functions deploy push --project-ref istqegonfkfrkyddfajd --no-verify-jwt`.
   Nieuw: herinneringen van Uitlenen in de ronde van elke 15 minuten (`egg-sellent-push`, geen nieuwe geplande taak nodig),
   een testmelding voor Uitlenen, en de melding over afwezigheid gaat alleen nog naar telefoons met meldingen van Egg-sellent.
3. Na de push: een gezinsbeheerder zet **Uitlenen** aan bij **Gezin → Apps** (kinderen per kind).

Getest op een lokale Postgres (8 dec 2026): `schema.sql` twee keer achter elkaar zonder fouten; regel zonder naam
geweigerd; wie het regelt buiten het gezin geweigerd; terugbrengen krijgt de tijd van de server en wie het deed;
iemand buiten het gezin ziet niets, met de app uit ziet niemand iets; meldingen: Uitlenen alleen aanzetten lukt
zonder Egg-sellent, en de instellingen van Egg-sellent (`walkday`, `team`) blijven staan als Uitlenen de zijne bewaart
(en andersom). Nog niet getest tegen een kopie van productie (`scripts/prod-naar-lokaal.mjs`).

## Nieuwe app Boodschappen (v3.24.0)
Doe dit **vóór** je v3.24.0 pusht. Alleen nieuwe tabellen; er verandert niets aan bestaande gegevens.

1. **SQL Editor** (of `npx supabase db query --remote -f supabase/schema.sql`): voer [`schema.sql`](schema.sql) opnieuw uit.
   Nieuw: `grocery_staples` (vaste boodschappen), `grocery_items` (de lijst), `grocery_menu` (weekmenu), de triggers
   `grocery_items_guard`, `grocery_menu_guard` en `grocery_bought` (houdt `last_bought` bij) en de functie
   `grocery_fill(team)` (zet vaste boodschappen die aan de beurt zijn op de lijst). Alleen voor wie Boodschappen mag
   gebruiken in het gezin (`has_app(team_id, 'groceries')`). Controle: `select count(*) from grocery_items;` → 0.
2. Een gezinsbeheerder zet de app aan bij **Gezin → Apps**. Het weekmenu gebruikt de gerechten uit Gerechten; wie
   Gerechten niet mag gebruiken, ziet het weekmenu zonder gerechten (met uitleg).

Getest op de lokale database (22 nov 2026): het nieuwe blok twee keer uitgevoerd; vaste boodschap komt één keer op de
lijst (ook bij twee keer vullen); afvinken zet `last_bought` op vandaag en de tijd van de server; weer uitvinken zet
`last_bought` terug; "altijd in huis" komt niet op de lijst; weekmenu op een dinsdag geweigerd; iemand buiten het gezin
ziet niets en kan de lijst niet vullen. Daarna het hele `schema.sql` (met 3.15–3.17) één keer gedraaid zonder fouten.

### Boodschappen: AH-prijzen (ook v3.24.0)
Ook **vóór** de push, na de stap hierboven. Alleen nieuwe tabellen en een nieuwe functie.

1. **SQL Editor**: voer [`schema.sql`](schema.sql) opnieuw uit. Nieuw: `grocery_choices` (gekozen AH-product per
   boodschap, per gezin; RLS `has_app(team_id, 'groceries')`), `grocery_products` (cache van AH-prijzen; geen
   gezinsgegevens, iedereen die is ingelogd mag lezen, alleen de server schrijft) en `grocery_store_state` (alleen de
   server: AH-token, tellers). Controle:
   `select has_table_privilege('authenticated', 'grocery_store_state', 'select');` → `false`.
2. **Edge Function** uitrollen (Verify JWT uit; de functie controleert zelf of je Boodschappen mag gebruiken):
   ```
   npx supabase functions deploy groceries-products --project-ref istqegonfkfrkyddfajd --no-verify-jwt
   ```
   Geen geheimen nodig: de functie haalt zelf een anoniem AH-token (zonder account) en bewaart dat in
   `grocery_store_state`.
3. Controle na de push: open Boodschappen, tik op een boodschap → **Kies een product bij AH**. Je ziet producten met
   prijs. In het logboek van de functie staan geen fouten (`ah …` met een statuscode betekent dat AH weigert).

Werkt AH niet meer (de API is onofficieel): de lijst blijft werken, alleen zonder nieuwe prijzen. Eerst proberen:
de app-versie in `AH_HEADERS` (index.ts) bijwerken naar de huidige AH-app.

Getest lokaal (23 nov 2026, met `npx supabase functions serve`): zoeken geeft producten zonder online meerpakken;
bijwerken haalt alleen wat nog niet van vandaag is en daarna dezelfde subcategorie (voor goedkoper en gezonder);
de app kan `grocery_products` niet beschrijven en `grocery_store_state` niet lezen; functie uit → lijst werkt, met
een melding in gewone taal. Het nieuwe blok twee keer gedraaid en daarna het hele `schema.sql` zonder fouten.

## Gezondheid: datum per meting (v3.17.2)
Geen databasewijziging. Wel de functie opnieuw uitrollen, **vóór** de push (de nieuwe uitleg stuurt `weight_date` mee):
`npx supabase functions deploy integrations --remote=istqegonfkfrkyddfajd --no-verify-jwt`.

De opdracht mag nu per soort een eigen datum meesturen (`weight_date`, `steps_date`, ook `gewicht_datum`/`weightDate`;
ISO 8601 mag). Een leeg veld (geen meting in Gezondheid) is geen fout meer. Het antwoord noemt de datum per meting,
en bij "Geen getal gevonden" ook wat er binnenkwam (alleen in het antwoord aan de telefoon, niet in de database).

## Update naar Financiën (v3.19.0)
Doe dit **vóór** je v3.19.0 pusht:

1. **SQL Editor**: voer [`schema.sql`](schema.sql) opnieuw uit. Nieuw: `finance_accounts`, `finance_transactions`,
   `finance_categories`, `finance_rules`, de functies `finance_can_see` en `finance_setup`, en een trigger op
   `team_members` (wie het gezin verlaat, neemt zijn rekeningen mee). Er verandert niets aan bestaande tabellen of
   gegevens. Controle: `select count(*) from finance_accounts;` → 0.
2. Na de push: een beheerder zet **Financiën** aan bij Gezin → Apps. Bij de eerste keer openen maakt de app de
   standaardsoorten aan (`finance_setup`).

Privacy: een rekening ziet alleen de eigenaar, tenzij die hem deelt met de beheerders van het gezin (`shared`).
Het rekeningnummer staat er niet in, alleen de laatste 4 tekens en een sha256-hash van gezin + IBAN. Hoofdbeheer
(`platform_*`) ziet niets van Financiën.

## Rabobank koppelen in Financiën (v3.23.0)
In deze volgorde. Stap 1 en 3 doet de eigenaar zelf (account en privésleutel).

1. **Enable Banking** (https://enablebanking.com, Control Panel): account maken, een **productie**-app registreren
   (sleutelpaar laten maken, de `.pem` bewaren, nooit in de repository), als redirect-adres
   `https://ijzeren.github.io/egg-sellect-route/finance/` toevoegen, en **Activate by linking accounts** met de eigen
   Rabobank-rekeningen (beperkte modus). Controleer daar dat de beperkte modus niets kost ("Restriction of Use" in de
   voorwaarden); kost het iets, stop dan hier (besluit 25 nov 2026: dan blijft het bij inlezen).
2. **SQL Editor**: voer [`schema.sql`](schema.sql) opnieuw uit. Nieuw: type `bank` in `integrations` (alleen zichtbaar
   voor wie hem maakte), kolom `finance_accounts.integration_id` (alleen de server zet hem), tabel
   `finance_bank_accounts` (alleen de server), en `finance_member_left` wist ook de bankkoppeling.
3. **Secrets** (terminal, in deze map; vul het app-id en het pad naar de `.pem` in):
   ```bash
   npx supabase secrets set --project-ref istqegonfkfrkyddfajd EB_APP_ID=<app-id> EB_TEAM_IDS=<team-id van het gezin> EB_REDIRECT_URLS=https://ijzeren.github.io/egg-sellect-route/finance/
   npx supabase secrets set --project-ref istqegonfkfrkyddfajd EB_PRIVATE_KEY="$(cat <pad-naar-sleutel.pem>)"
   ```
4. **Functie**: `npx supabase functions deploy integrations --project-ref istqegonfkfrkyddfajd` (de cron in
   `cron.sql` roept hem al elk half uur aan; de bank komt één keer per 20 uur aan de beurt).
5. Pushen. Daarna in de app: Financiën → Rekeningen → **Rabobank-rekening koppelen**.

Lokaal getest (25 nov 2026) met een nepbank: `node scripts/mock-enablebanking.mjs <map>` en
`npx supabase functions serve integrations --no-verify-jwt --env-file <map>/functions.env`: koppelen, terug van de bank,
weigeren, vernieuwen (oude sessie dicht), nu bijwerken, 's nachts ophalen (één keer), ontkoppelen, waarschuwing bij
verlopen. Rechten: `scripts/test-bank.mjs` (11 controles). Schema twee keer achter elkaar.

## Verhuur: kosten, begroting en jaaroverzicht (v3.22.0)
Doe dit **vóór** je v3.22.0 pusht (anders geeft Verhuur een fout bij het laden):

1. Voer [`schema.sql`](schema.sql) opnieuw uit (SQL Editor, of `npx supabase db query --remote=<ref> --yes -f supabase/schema.sql`).
   Nieuw: tabellen `rental_cost_categories`, `rental_costs`, `rental_budgets` (trigger `rental_cost_guard`, RLS: alleen
   `app_role(team, 'rentals') = 'admin'`) en kolom `rental_bookings.import_key` met een unieke index per huis. Bestaande
   gegevens veranderen niet.
2. Controle: `select tablename, rowsecurity from pg_tables where tablename in ('rental_cost_categories', 'rental_costs', 'rental_budgets');`
   → drie rijen, alle `t`.
3. Eenmalige import van de oude spreadsheet (pas na de push, het huis moet bestaan). Eerst droog en tegen productie
   controleren, dan schrijven:
   `node scripts/rentals-import.mjs <bestand.xlsx> --remote --house "Vacances au Bonhomme"` en daarna met `--write`.
   Opnieuw draaien overschrijft alleen wat eerder geïmporteerd is (`import_key`), niet wat in de app is ingevoerd.

Getest op de lokale database (25 nov 2026): schema twee keer achter elkaar, 15 rechtencontroles (beheerder maakt
soorten, kosten en begroting; kijker ziet niets en mag niets; soort per boeking zonder bron of dubbel geweigerd; geen
kosten op een soort uit de boekingen; soort of boeking van een ander huis geweigerd; huis van een kostenregel ligt vast),
en de import lokaal twee keer achter elkaar (zelfde aantallen, geen dubbele regels).

## Uitbetalingen koppelen aan Verhuur (v3.21.0)
Doe dit **vóór** je v3.21.0 pusht (anders geven Financiën en Verhuur een fout bij het laden van de uitbetalingen):

1. **SQL Editor** (of `npx supabase db query --remote=<ref> --yes -f supabase/schema.sql`): voer
   [`schema.sql`](schema.sql) opnieuw uit. Nieuw: tabel `rental_booking_payouts` met trigger `rental_payout_guard`
   en vier policies. Lezen: beheerder van Verhuur. Koppelen, wijzigen, ontkoppelen: beheerder van Verhuur die de
   transactie ook ziet. Verdwijnt de transactie, dan blijft de uitbetaling bij de boeking (`transaction_id` leeg).
2. Controle: `select count(*) from pg_policies where tablename = 'rental_booking_payouts';` → 4.

Getest op de lokale database (25 nov 2026): schema twee keer achter elkaar, 17 rechtencontroles
(`scripts/test-payouts.mjs`): koppelen, te veel of een afschrijving geweigerd, kijker ziet niets, beheerder Verhuur
zonder toegang tot de rekening ziet datum en bedrag maar kan niet koppelen of ontkoppelen, rekening weg = uitbetaling
blijft.

## Nieuwe app Verhuur (v3.20.0)
Doe dit **vóór** je v3.20.0 pusht (anders geeft de app een fout bij het laden):

1. **SQL Editor**: voer [`schema.sql`](schema.sql) opnieuw uit. Nieuw: de tabellen `rental_houses`,
   `rental_bookings`, `rental_booking_amounts` en `rental_declarations`, met RLS: lezen met `has_app(team, 'rentals')`,
   wijzigen alleen met `app_role(team, 'rentals') = 'admin'`. Bedragen, namen van gasten en de aangiftes zijn alleen
   voor beheerders van de app; de kijker (rol `member`) ziet huizen en verblijven.
2. Controle: `select tablename, rowsecurity from pg_tables where tablename like 'rental_%';` → vier rijen, alle `t`.
3. Daarna in de app: **Gezin → Apps → Verhuur** aanzetten, en per lid de rol Beheerder of Kijker kiezen.

Getest op de lokale database (25 nov 2026): schema twee keer achter elkaar, 17 rechtencontroles (beheerder maakt huis,
boeking, bedragen en aangifte; lid ziet huis en boeking maar geen bedragen of aangifte en kan niets wijzigen;
annuleren zet `cancelled_at`, terugzetten wist hem; `team_id` ligt vast; vertrek vóór aankomst en meer volwassenen dan
personen worden geweigerd).

## Update naar voorraad, correcties en functies aan/uit (v3.25.0)
Doe dit **vóór** je v3.25.0 pusht (anders kan de app tellingen en correcties niet opslaan):

1. **SQL Editor**: voer [`schema.sql`](schema.sql) opnieuw uit. Nieuw in `stock_events`: kolom `moment` (telling vóór
   (`start`) of na (`end`, leeg) de ronde), kolom `qty` (correctie, + of −) en soort `adjust`.
   Controle: `select count(*) filter (where moment is not null), count(*) filter (where kind = 'adjust') from stock_events;` → 0, 0.
2. **Eenmalige correctie**: voer [`fix-2026-11-28-count-moment.sql`](fix-2026-11-28-count-moment.sql) uit. Zet de telling
   van 779 op wo 25 nov op "vóór de ronde"; daarna staat de voorraad 334 lager (de verkoop van die ronde gaat er weer af).
   Geeft 1 rij terug.

Functies aan/uit (`shared/features.js`) staan in `team_apps.settings.features` (jsonb, geen schemawijziging).

#!/usr/bin/env bash
# Thuis — v3.37.0 live zetten: eerst de database in productie, daarna de app naar main.
#
# Starten vanuit de map van de repo (verandert niets aan de bestanden in die map):
#   git fetch origin claude/project-thread-0eed9k && git show FETCH_HEAD:scripts/go-live.sh > /tmp/go-live.sh && bash /tmp/go-live.sh
#
# 1. Haalt de nieuwste versie van de branch op en laat zien wat er gaat gebeuren; je bevestigt met j.
# 2. Voert alleen het nieuwe deel van supabase/schema.sql uit (vanaf Verlanglijstje), met je eigen `npx supabase login`.
#    Er gaan geen gegevens verloren; veilig om opnieuw te draaien.
# 3. Controleert of de nieuwe tabel en functies er zijn. Zo niet, dan stopt het script en gaat er niets live.
# 4. Zet de branch op main (nooit geforceerd). GitHub Pages publiceert hem daarna vanzelf.
set -euo pipefail
BRANCH=claude/project-thread-0eed9k
START='-- ---------- Verlanglijstje (Thuis, v3.30; meer lijsten en delen met een link v3.37) ----------'
stop() { echo; echo "✗ $1"; exit 1; }

cd "$(git rev-parse --show-toplevel 2>/dev/null)" 2>/dev/null || stop "Start dit script in de map van de app."
[ -f supabase/schema.sql ] || stop "Dit is niet de map van de app (supabase/schema.sql ontbreekt)."
command -v npx >/dev/null || stop "npx ontbreekt. Installeer Node.js."

echo "Ophalen…"
git fetch -q origin main || stop "Ophalen van GitHub mislukt."
MAIN=$(git rev-parse FETCH_HEAD)
git fetch -q origin "$BRANCH" || stop "Ophalen van GitHub mislukt."
NEW=$(git rev-parse FETCH_HEAD)
REF=$(git show "$NEW:config.js" | sed -nE "s#^ *supabaseUrl: 'https://([a-z0-9]+)\.supabase\.co.*#\1#p" | sed -n 1p)
[ -n "$REF" ] || stop "Productieproject niet gevonden in config.js."
git merge-base --is-ancestor "$MAIN" "$NEW" || stop "main heeft wijzigingen die de branch niet heeft. Vraag Claude om de branch bij te werken."

TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
git show "$NEW:supabase/schema.sql" | awk -v s="$START" 'index($0, s) == 1 { on = 1 } on' > "$TMP/new.sql"
grep -q 'public.wish_public_claim' "$TMP/new.sql" || stop "Het nieuwe deel van schema.sql is niet gevonden."

echo
echo "Dit gaat er gebeuren:"
echo "  1. Database in productie ($REF): nieuwe tabel wish_lists, wensen krijgen een lijst, functies voor de openbare pagina"
echo "  2. Naar main, dus live op alle telefoons:"
git log --format='       %h %s' "$MAIN..$NEW"
echo
read -r -p "Doorgaan? (j/n) " ANSWER
case "$ANSWER" in j|J|ja|Ja) ;; *) stop "Gestopt. Er is niets veranderd." ;; esac

echo; echo "Database bijwerken…"
npx --yes supabase db query "--remote=$REF" --yes -f "$TMP/new.sql" \
  || stop "Database bijwerken mislukt. Niet ingelogd? Doe eerst: npx supabase login   Start daarna dit script opnieuw."

echo "Controleren…"
CHECK="select 'ready_' || (select count(*) from information_schema.columns where table_schema = 'public' and (table_name, column_name) in (('wish_lists', 'token'), ('wishes', 'list_id'), ('wish_claims', 'guest_key'))) || (select count(*) from pg_proc where proname in ('wish_public_list', 'wish_public_claim')) as result"
OUT=$(npx --yes supabase db query "--remote=$REF" --read-only --output-format json "$CHECK") || stop "Controleren mislukt. De app is niet live gezet; start het script opnieuw."
case "$OUT" in *ready_32*) echo "✓ De database staat klaar." ;; *) stop "De database is niet compleet bijgewerkt. De app is niet live gezet." ;; esac

if [ "$MAIN" = "$NEW" ]; then echo "✓ main was al bij."; else
  echo "Live zetten…"
  git push origin "$NEW:refs/heads/main" || stop "Pushen naar main mislukt. De database is al goed; start het script gerust opnieuw."
fi
echo
echo "✓ Klaar. Over een paar minuten staat de nieuwe versie op de telefoons."
echo "  Zet de apps aan bij Gezin → Apps, en voor kinderen per kind."

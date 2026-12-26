-- Brawl Stars-vergelijker (v3.40.0) live zetten vanaf je telefoon: alles kopiëren, plakken in Supabase → SQL Editor, Run.
-- Zelfde inhoud als het deel in schema.sql en cron.sql. Alleen nieuwe tabellen; veilig om opnieuw uit te voeren.
begin;
-- ---------- Brawl Stars-vergelijker (Thuis, v3.40) ----------
-- brawl_players   wie er speelt, per gezin. brawlers = { "<knokker-id>": niveau } (0 = niveau onbekend, zelf aangevinkt).
--                 tag = spelerstag zonder #; dan vult de Edge Function brawl de knokkers. user_id = gezinslid, of null.
-- brawl_brawlers  alle knokkers van het spel; brawl_stats: getelde potjes per dag, speltype en knokker.
--                 Openbare spelgegevens, GEEN gezinsgegevens: iedereen die is ingelogd mag lezen, alleen de server schrijft.
-- brawl_seen      welke potjes al geteld zijn (een code, geen spelers). Alleen de server.
-- brawl_state     alleen de server, behalve de rij 'public': wat er nu te spelen is en wanneer er is bijgewerkt.
create table if not exists public.brawl_players (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 30),
  user_id uuid references auth.users(id) on delete set null,
  tag text check (tag ~ '^[0-9A-Z]{3,14}$'),
  tag_name text not null default '' check (length(tag_name) <= 40),
  brawlers jsonb not null default '{}'::jsonb check (jsonb_typeof(brawlers) = 'object' and length(brawlers::text) <= 20000),
  synced_at timestamptz,
  deleted boolean not null default false,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists brawl_players_user on public.brawl_players(team_id, user_id) where not deleted and user_id is not null;
create index if not exists brawl_players_team on public.brawl_players(team_id) where not deleted;
create or replace function public.brawl_players_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then new.team_id := old.team_id; new.created_at := old.created_at; new.created_by := old.created_by; end if;
  if new.user_id is not null and (tg_op = 'INSERT' or new.user_id is distinct from old.user_id)
     and not exists (select 1 from team_members m where m.team_id = new.team_id and m.user_id = new.user_id) then
    raise exception 'Deze persoon hoort niet bij dit gezin';
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.brawl_players_guard() from public, anon, authenticated;
drop trigger if exists brawl_players_guard on public.brawl_players;
create trigger brawl_players_guard before insert or update on public.brawl_players for each row execute function public.brawl_players_guard();
alter table public.brawl_players enable row level security;
drop policy if exists team_data on public.brawl_players;
create policy team_data on public.brawl_players for all using (public.has_app(team_id, 'brawl')) with check (public.has_app(team_id, 'brawl'));
revoke all on public.brawl_players from anon, authenticated;
grant select, insert, update on public.brawl_players to authenticated;
grant select, insert, update, delete on public.brawl_players to service_role;

create table if not exists public.brawl_brawlers (
  id int primary key,
  name text not null,
  class text not null default '',
  rarity text not null default '',
  image text not null default '',
  updated_at timestamptz not null default now()
);
create table if not exists public.brawl_stats (
  day date not null,
  mode text not null,
  brawler int not null,
  games int not null default 0,
  wins int not null default 0,
  primary key (day, mode, brawler)
);
create table if not exists public.brawl_seen (
  key text primary key,
  at timestamptz not null default now()
);
create index if not exists brawl_seen_at on public.brawl_seen(at);
create table if not exists public.brawl_state (
  key text primary key,
  value jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
insert into public.brawl_state (key, updated_at) values ('run', 'epoch') on conflict do nothing;
alter table public.brawl_brawlers enable row level security;
alter table public.brawl_stats enable row level security;
alter table public.brawl_seen enable row level security;
alter table public.brawl_state enable row level security;
drop policy if exists read_all on public.brawl_brawlers;
create policy read_all on public.brawl_brawlers for select to authenticated using (true);
drop policy if exists read_all on public.brawl_stats;
create policy read_all on public.brawl_stats for select to authenticated using (true);
drop policy if exists read_public on public.brawl_state;
create policy read_public on public.brawl_state for select to authenticated using (key = 'public');
revoke all on public.brawl_brawlers, public.brawl_stats, public.brawl_seen, public.brawl_state from anon, authenticated;
grant select on public.brawl_brawlers, public.brawl_stats, public.brawl_state to authenticated;
grant select, insert, update, delete on public.brawl_brawlers, public.brawl_stats, public.brawl_seen, public.brawl_state to service_role;

-- Potjes optellen: [{ k: code, d: dag, m: speltype, s: [[knokker, 1 of 0], …] }]. Een potje dat al geteld is, telt niet nog eens.
create or replace function public.brawl_ingest(p jsonb) returns int
language plpgsql set search_path = public as $$
declare n int;
begin
  with b as (select distinct on (x->>'k') x from jsonb_array_elements(p) x order by x->>'k'),
  fresh as (insert into brawl_seen (key) select x->>'k' from b on conflict do nothing returning key),
  add as (
    insert into brawl_stats as t (day, mode, brawler, games, wins)
    select (b.x->>'d')::date, b.x->>'m', (s->>0)::int, count(*), sum((s->>1)::int)
    from b join fresh f on f.key = b.x->>'k', jsonb_array_elements(b.x->'s') s
    group by 1, 2, 3
    on conflict (day, mode, brawler) do update set games = t.games + excluded.games, wins = t.wins + excluded.wins)
  select count(*) into n from fresh;
  return n;
end $$;
revoke all on function public.brawl_ingest(jsonb) from public, anon, authenticated;
grant execute on function public.brawl_ingest(jsonb) to service_role;

-- Laatste 14 dagen bij elkaar: { "gemGrab": { "16000000": [potjes, gewonnen] } }
create or replace function public.brawl_rates() returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_object_agg(mode, list), '{}'::jsonb) from (
    select mode, jsonb_object_agg(brawler, jsonb_build_array(games, wins)) as list from (
      select mode, brawler, sum(games) as games, sum(wins) as wins from brawl_stats where day > current_date - 14 group by mode, brawler) a
    group by mode) b;
$$;
revoke all on function public.brawl_rates() from public, anon;
grant execute on function public.brawl_rates() to authenticated;

-- Thuis (v3.40) — elk half uur Brawl Stars bijwerken: potjes tellen, wat er nu te spelen is en (1x per dag) de knokkers.
-- De functie doet hooguit één keer per 25 minuten iets. Veilig om opnieuw uit te voeren.
select cron.unschedule(jobid) from cron.job where jobname = 'thuis-brawl';

select cron.schedule(
  'thuis-brawl',
  '10,40 * * * *',
  $$
  select net.http_post(
    url := 'https://istqegonfkfrkyddfajd.supabase.co/functions/v1/brawl',
    body := '{"mode":"cron"}'::jsonb,
    headers := '{"Content-Type":"application/json","apikey":"sb_publishable_antF0IJbE25Ie9I3i_KmBQ_qxF0vR8q"}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
commit;

select count(*) as tabellen_moet_5_zijn from pg_tables where schemaname = 'public' and tablename like 'brawl\_%';

// Thuis — gegevens voor Brawl Stars-vergelijker (Supabase Edge Function `brawl`).
//
// Aanroepen (POST, JSON):
//   { "mode": "cron" }                                              elk half uur via pg_cron (cron.sql): knokkers (1x per dag),
//                                                                   wat er nu te spelen is, en potjes tellen voor de winstkansen
//   { "mode": "sync", "team": "<uuid>", "player": "<uuid>", "tag": "#ABC" }   ingelogd: knokkers van een speler ophalen.
//                                                                   tag mag weg als de speler al gekoppeld is
//
// Zet "Verify JWT" UIT (config.toml): de cron-aanroep heeft geen gebruiker; "sync" controleert zelf.
// De cron-modus mag iedereen aanroepen: hij doet hooguit één keer per 25 minuten iets en geeft geen gegevens terug.
//
// Geheim: BRAWL_API_KEY (developer.brawlstars.com). Supercell wil een vast IP-adres per sleutel en dat hebben Edge Functions
// niet. Daarom gaat het via de tussenserver van RoyaleAPI; de sleutel staat op hún adres (45.79.218.79).
// Zonder sleutel werkt alleen de lijst met knokkers.
import { createClient } from "npm:@supabase/supabase-js@2";
import { battleOf, brawlerRows, normTag, ownedOf, rotationOf } from "./brawl.mjs";

const env = (k: string) => Deno.env.get(k) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
class Fail extends Error { constructor(msg: string, public status = 400) { super(msg); } }

const KEY = env("BRAWL_API_KEY").trim();
const API = env("BRAWL_API_URL") || "https://bsproxy.royaleapi.dev/v1";
const LIST = env("BRAWL_LIST_URL") || "https://api.brawlapi.com/v1/brawlers";
const RUN_MINUTES = 25;        // cron: niet vaker dan dit
const LIST_HOURS = 20;         // knokkers en ranglijst: ongeveer één keer per dag
const PLAYERS_PER_RUN = 60;    // potjes van zoveel spelers per keer
const STAT_DAYS = 30;          // tellingen bewaren (de app gebruikt 14 dagen, zie brawl_rates)
const CALLS_PER_MIN = 20;      // spelers ophalen per gezin per minuut
const LATER = "Brawl Stars geeft nu geen antwoord. Probeer het later opnieuw.";

/* ---------- opslag voor de server ---------- */
async function getState(key: string) {
  const { data, error } = await db.from("brawl_state").select("value, updated_at").eq("key", key).maybeSingle();
  if (error) throw error;
  return data as { value: any; updated_at: string } | null;
}
async function setState(key: string, value: unknown) {
  const { error } = await db.from("brawl_state").upsert({ key, value, updated_at: new Date().toISOString() });
  if (error) throw error;
}
const older = (at: string | undefined, ms: number) => !at || Date.now() - Date.parse(at) > ms;

/* ---------- Supercell ---------- */
class ApiError extends Error { constructor(public status: number) { super(`brawl api ${status}`); } }
async function official(path: string): Promise<any> {
  const res = await fetch(API + path, { headers: { Authorization: `Bearer ${KEY}`, Accept: "application/json" }, signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!res || !res.ok) { await res?.body?.cancel(); throw new ApiError(res?.status ?? 0); }
  return await res.json();
}

/* ---------- cron ---------- */
async function updateBrawlers() {
  const res = await fetch(LIST, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(20000) }).catch(() => null);
  const list = res?.ok ? (await res.json())?.list : null;
  const extra = KEY ? (await official("/brawlers").catch(() => null))?.items : null;
  if (!list && !extra) throw new Error(`knokkers: ${res?.status ?? "geen antwoord"}`);
  const rows = brawlerRows(list, extra);
  if (rows.length < 50) throw new Error(`knokkers: maar ${rows.length}`); // iets mis bij de bron: de lijst laten staan
  const now = new Date().toISOString();
  // Zonder BrawlAPI geen plaatjes: dan alleen nieuwe knokkers toevoegen en niets overschrijven
  const { error } = await db.from("brawl_brawlers").upsert(rows.map((r: any) => ({ ...r, updated_at: now })), { onConflict: "id", ignoreDuplicates: !list });
  if (error) throw error;
  return rows.length;
}

async function pool(): Promise<{ tags: string[]; at: string; pos: number }> {
  const old = (await getState("pool"))?.value;
  if (old?.tags?.length && !older(old.at, LIST_HOURS * 3600e3)) return old;
  const got = await Promise.all(["global", "nl"].map((c) => official(`/rankings/${c}/players?limit=200`).catch((e) => e)));
  const tags = [...new Set(got.flatMap((g: any) => (g?.items ?? []).map((p: any) => normTag(p.tag))).filter(Boolean))] as string[];
  if (tags.length) return { tags, at: new Date().toISOString(), pos: 0 };
  if (old?.tags?.length) return old;
  throw got.find((g) => g instanceof Error) ?? new Error("lege ranglijst");
}

async function countBattles() {
  const p = await pool(), n = Math.min(PLAYERS_PER_RUN, p.tags.length);
  const turn = Array.from({ length: n }, (_, i) => p.tags[(p.pos + i) % p.tags.length]);
  const battles = new Map<string, any>(), kinds: Record<string, number> = {}; // kinds: controle welke namen en teams Brawl Stars stuurt
  let failed = 0, status = 0;
  for (let i = 0; i < turn.length; i += 6) {
    await Promise.all(turn.slice(i, i + 6).map(async (tag) => {
      try {
        for (const item of (await official(`/players/%23${tag}/battlelog`))?.items ?? []) {
          const b = battleOf(item, tag), x = item?.battle ?? {}, kind = [item?.event?.mode, x.mode, x.type, (x.teams ?? x.players ?? []).length, x.result ? "result" : x.rank ? "rank" : "-", b ? "telt" : "nee"].join("/");
          kinds[kind] = (kinds[kind] ?? 0) + 1;
          if (b) battles.set(b.k, b);
        }
      } catch (e) { failed++; if (e instanceof ApiError) status = e.status; }
    }));
    if (failed >= 6 && !battles.size) throw new ApiError(status); // sleutel geweigerd of storing: niet doorgaan
    if (status === 429) break;                                     // te snel: de rest de volgende keer
  }
  let added = 0;
  const all = [...battles.values()];
  for (let i = 0; i < all.length; i += 500) {
    const { data, error } = await db.rpc("brawl_ingest", { p: all.slice(i, i + 500) });
    if (error) throw error;
    added += Number(data) || 0;
  }
  await setState("pool", { ...p, pos: (p.pos + n) % p.tags.length });
  return { players: n, failed, battles: all.length, added, kinds };
}

async function cron() {
  // Eén aanroep tegelijk, en niet vaker dan elke 25 minuten (de database beslist)
  const { data: claim, error } = await db.from("brawl_state").update({ updated_at: new Date().toISOString() }).eq("key", "run").lt("updated_at", new Date(Date.now() - RUN_MINUTES * 60000).toISOString()).select("key");
  if (error) throw error;
  if (!claim?.length) return { skipped: true };
  const pub = { ...((await getState("public"))?.value ?? {}) }, out: any = {};
  const step = async (name: string, fn: () => Promise<void>) => { try { await fn(); return true; } catch (e) { out[name] = "fout"; console.error("brawl", name, String((e as any)?.message ?? e).slice(0, 200)); return false; } };
  if (older(pub.brawlers_at, LIST_HOURS * 3600e3)) await step("brawlers", async () => { out.brawlers = await updateBrawlers(); pub.brawlers_at = new Date().toISOString(); });
  if (KEY) {
    await step("rotation", async () => { pub.rotation = rotationOf(await official("/events/rotation")); });
    pub.connected = await step("stats", async () => { out.stats = await countBattles(); pub.stats_at = new Date().toISOString(); });
    await db.from("brawl_seen").delete().lt("at", new Date(Date.now() - 5 * 864e5).toISOString());
    await db.from("brawl_stats").delete().lt("day", new Date(Date.now() - STAT_DAYS * 864e5).toISOString().slice(0, 10));
  } else pub.connected = false;
  await setState("public", pub);
  return out;
}

/* ---------- knokkers van een speler ---------- */
async function allowed(req: Request, team: unknown) {
  if (typeof team !== "string" || !/^[0-9a-f-]{36}$/.test(team)) throw new Fail("Onbekend gezin.");
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) throw new Fail("Log eerst in.", 401);
  const user = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data, error } = await user.rpc("has_app", { t: team, a: "brawl" });
  if (error || data !== true) throw new Fail("De Brawl Stars-vergelijker staat niet aan voor jou in dit gezin.", 403);
  return team;
}
async function limit(team: string) {
  const key = `calls:${team}`, minute = new Date().toISOString().slice(0, 16), s = await getState(key);
  const n = s?.value?.minute === minute ? Number(s.value.n) || 0 : 0;
  if (n >= CALLS_PER_MIN) throw new Fail("Even rustig aan: probeer het over een minuut opnieuw.", 429);
  await setState(key, { minute, n: n + 1 });
}
async function sync(team: string, id: unknown, given: unknown) {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) throw new Fail("Onbekende speler.");
  if (!KEY) throw new Fail("De koppeling met Brawl Stars staat nog niet aan. Vink de knokkers zolang zelf aan.", 503);
  const { data: pl, error } = await db.from("brawl_players").select("id, tag").eq("id", id).eq("team_id", team).eq("deleted", false).maybeSingle();
  if (error) throw error;
  if (!pl) throw new Fail("Deze speler is er niet meer.", 409);
  const tag = normTag(given ?? pl.tag);
  if (!tag) throw new Fail("Dit is geen spelerstag. Hij begint met # en staat in het spel bij je profiel.");
  await limit(team);
  let p: any;
  try { p = await official(`/players/%23${tag}`); }
  catch (e) {
    const st = e instanceof ApiError ? e.status : 0;
    if (st === 404) throw new Fail(`Speler #${tag} bestaat niet. Kijk de tag nog eens na.`, 409);
    console.error("brawl sync", st);
    throw new Fail(LATER, 502);
  }
  const { data, error: e2 } = await db.from("brawl_players").update({ tag, tag_name: String(p?.name ?? "").slice(0, 40), brawlers: ownedOf(p), synced_at: new Date().toISOString() }).eq("id", id).eq("team_id", team).select().single();
  if (e2) throw e2;
  return { player: data };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Alleen POST" }, 405);
  let body: any = null;
  try { body = await req.json(); } catch { return json({ error: "Onbekende opdracht" }, 400); }
  try {
    if (body?.mode === "cron") return json(await cron());
    if (body?.mode === "sync") return json(await sync(await allowed(req, body.team), body.player, body.tag));
    return json({ error: "Onbekende opdracht" }, 400);
  } catch (e) {
    if (e instanceof Fail) return json({ error: e.message }, e.status);
    console.error("brawl", String((e as any)?.message ?? e).slice(0, 300));
    return json({ error: "Er ging iets mis. Probeer het later opnieuw." }, 500);
  }
});

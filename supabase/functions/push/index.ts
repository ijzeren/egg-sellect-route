// Thuis — meldingen versturen (Supabase Edge Function), voor Egg-sellent en de avondmelding (Uitlenen, Paklijsten).
//
// Aanroepen (POST, JSON):
//   { "mode": "cron" }                                   elke 15 min via pg_cron: herinneringen die nu aan de beurt zijn
//   { "mode": "team", "type": "absence", "date": "2026-11-24", "on": true }   teamgenoten laten weten (ingelogd)
//   { "mode": "test", "app": "hub" }                     testmelding naar je eigen telefoon(s) (ingelogd; app optioneel)
//
// Eén rij per telefoon in push_subscriptions; prefs bevat de instellingen:
//   Egg-sellent { walkday, order, team }   avondmelding (hub → Meldingen) { evening: { time, lend, pack } }
// Wat er in de avondmelding komt, staat in evening.js (de app gebruikt dat ook, voor het voorbeeld).
//
// Geheimen (Edge Functions → Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
// SUPABASE_URL en SUPABASE_SERVICE_ROLE_KEY levert Supabase zelf.
// Zet "Verify JWT" UIT voor deze functie: de cron-aanroep heeft geen gebruiker; ingelogde modi controleren zelf.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";
import { eveningBundle, eveningPrefs, nextReminder } from "./evening.js";

const env = (k: string) => Deno.env.get(k) ?? "";
webpush.setVapidDetails(env("VAPID_SUBJECT") || "https://ijzeren.github.io/egg-sellect-route/", env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY"));
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

const DAYS = ["zondag", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag"];
const DSH = ["zo", "ma", "di", "wo", "do", "vr", "za"];
const MON = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

type Sub = { endpoint: string; user_id: string; team_id: string; p256dh: string; auth: string; prefs: any; tz: string };

// Lokale datum/tijd in de tijdzone van de telefoon
function localNow(tz: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz || "Europe/Amsterdam", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date()).map((p) => [p.type, p.value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const d = new Date(`${date}T12:00:00Z`);
  return { date, hm: `${parts.hour}:${parts.minute}`, dow: d.getUTCDay() };
}
const addDays = (s: string, n: number) => { const d = new Date(`${s}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekStart = (s: string) => { const d = new Date(`${s}T12:00:00Z`); return addDays(s, -((d.getUTCDay() + 6) % 7)); };
const fmtShort = (s: string) => { const d = new Date(`${s}T12:00:00Z`); return `${DSH[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
const inWindow = (hm: string, at: string, minutes = 180) => { // tot 3 uur na het gekozen tijdstip, voor als een ronde van cron gemist is
  const m = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
  return m(hm) >= m(at) && m(hm) < m(at) + minutes;
};

async function deliver(sub: Sub, payload: Record<string, unknown>, kind?: string, day?: string): Promise<string> {
  if (kind && day) {
    const { error } = await db.from("push_log").insert({ endpoint: sub.endpoint, kind, day });
    if (error) return "al verstuurd";
  }
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 6 * 3600, urgency: "normal" });
    return "verstuurd";
  } catch (e: any) {
    const code = e?.statusCode;
    if (code === 404 || code === 410) await db.from("push_subscriptions").delete().eq("endpoint", sub.endpoint); // telefoon heeft meldingen uitgezet
    else if (kind && day) await db.from("push_log").delete().match({ endpoint: sub.endpoint, kind, day }); // volgende ronde opnieuw proberen
    return `fout ${code ?? e?.message}`;
  }
}

async function cron() {
  cache.clear(); // de functie kan warm blijven tussen twee rondes
  const { data: subs } = await db.from("push_subscriptions").select("*");
  if (!subs?.length) return { subs: 0 };
  const teamIds = [...new Set(subs.map((s: Sub) => s.team_id))];
  const { data: teams } = await db.from("teams").select("id, walk_days").in("id", teamIds);
  const walkDays = new Map((teams ?? []).map((t: any) => [t.id, t.walk_days ?? []]));
  const results: string[] = [];
  for (const sub of subs as Sub[]) {
    const now = localNow(sub.tz), p = sub.prefs || {};
    // ochtend van een loopdag
    if (p.walkday && inWindow(now.hm, p.walkday) && (walkDays.get(sub.team_id) ?? []).includes(now.dow)) {
      const [{ data: abs }, { data: dig }] = await Promise.all([
        db.from("absences").select("date").eq("team_id", sub.team_id).eq("date", now.date).eq("deleted", false),
        db.from("team_digest").select("payload").eq("team_id", sub.team_id).eq("key", `day:${now.date}`).maybeSingle(),
      ]);
      if (!abs?.length) {
        const d = dig?.payload;
        const body = d && d.open != null
          ? `${d.open} ${d.open === 1 ? "adres" : "adressen"} vandaag. Neem ongeveer ${d.eggs} eieren mee.`
          : "Vandaag is het loopdag. Open de app voor je ronde.";
        results.push(await deliver(sub, { title: `Ronde ${DAYS[now.dow]}`, body, tag: `walk-${now.date}`, url: "./eggs/" }, "walkday", now.date));
      }
    }
    // bestelherinnering
    if (p.order && p.order.dow === now.dow && inWindow(now.hm, p.order.time || "18:00")) {
      const next = addDays(weekStart(now.date), 7);
      const { data: dig } = await db.from("team_digest").select("payload").eq("team_id", sub.team_id).eq("key", `week:${next}`).maybeSingle();
      const d = dig?.payload;
      const body = d && d.advice != null ? `Advies voor week ${d.week}: ${d.advice} eieren.` : "Tijd om de eieren voor volgende week te bestellen.";
      results.push(await deliver(sub, { title: "Bestellen", body, tag: `order-${next}`, url: "./eggs/?v=order" }, "order", now.date));
    }
    // avondmelding: hooguit één per avond, en niet later dan anderhalf uur na het gekozen tijdstip
    const ev = eveningPrefs(p);
    if (ev && inWindow(now.hm, ev.time, 90)) {
      try { const r = await evening(sub, ev, now.date); if (r) results.push(r); }
      catch (e: any) { console.error("avondmelding", e); results.push(`fout ${e?.message}`); } // andere telefoons gaan gewoon door
    }
  }
  return { subs: subs.length, results };
}

// Mislukt het ophalen, dan een fout (en de volgende ronde opnieuw) in plaats van een halve melding.
const rows = async (q: any): Promise<any[]> => { const { data, error } = await q; if (error) throw new Error(error.message); return data ?? []; };
// Per ronde één keer ophalen, ook met meerdere telefoons.
const cache = new Map<string, Promise<any>>();
const once = <T>(key: string, fn: () => Promise<T>): Promise<T> => { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key) as Promise<T>; };

// Mag deze gebruiker de app gebruiken (zelfde regels als has_app in de database) en staat de functie aan?
const allowed = (sub: Sub, app: string, feature: string) => once(`may|${sub.user_id}|${sub.team_id}|${app}|${feature}`, async () => {
  const [[ta], [member], [access], [platform], [team]] = await Promise.all([
    rows(db.from("team_apps").select("enabled, settings").eq("team_id", sub.team_id).eq("app", app)),
    rows(db.from("team_members").select("role").eq("team_id", sub.team_id).eq("user_id", sub.user_id)),
    rows(db.from("team_member_apps").select("access, role").eq("team_id", sub.team_id).eq("user_id", sub.user_id).eq("app", app)),
    rows(db.from("platform_apps").select("enabled").eq("app", app)),
    rows(db.from("teams").select("disabled_at").eq("id", sub.team_id)),
  ]);
  const state = ta?.settings?.features?.[feature] ?? "on";
  const isAdmin = member?.role === "admin" || access?.role === "admin";
  return !!(ta?.enabled && member && (access?.access ?? member.role !== "child") && platform?.enabled !== false && team && !team.disabled_at
    && state !== "off" && (state !== "test" || isAdmin));
});
type LendItem = { id: string; what: string; from_name: string; to_name: string; since: string; due: string | null; remind_days: number | null };
async function evening(sub: Sub, ev: any, day: string): Promise<string | null> {
  const data = await eveningData(sub, ev, day), msg = eveningBundle(data);
  if (!msg) return null;
  const { lendIds, ...payload } = msg;
  const result = await deliver(sub, { ...payload, tag: `evening-${day}` }, "evening", day);
  // Pas na versturen: volgende herinnering klaarzetten. In de app staat het bij "Even nagaan" tot iemand antwoordt.
  if (result === "verstuurd") {
    for (const it of data.lend.filter((x) => lendIds.includes(x.id))) {
      const { error } = await db.from("lend_items").update({ remind_next: nextReminder(it.remind_days, it.due, day), reminded_on: day }).eq("id", it.id).is("returned_at", null);
      if (error) console.error("herinnering klaarzetten", error);
    }
  }
  return result;
}
async function eveningData(sub: Sub, ev: any, day: string) {
  const [lendOn, packOn] = await Promise.all([ev.lend && allowed(sub, "lending", "reminders"), ev.pack && allowed(sub, "packing", "reminders")]);
  const [lend, pack] = await Promise.all([
    !lendOn ? [] : once(`lend|${sub.user_id}|${sub.team_id}|${day}`, () => rows(db.from("lend_items")
      .select("id, member_id, what, from_name, to_name, since, due, remind_days, remind_next, reminded_on")
      .eq("team_id", sub.team_id).eq("member_id", sub.user_id).eq("deleted", false).is("returned_at", null)
      .or(`remind_next.lte.${day},reminded_on.eq.${day}`))),
    !packOn ? null : once(`pack|${sub.team_id}`, async () => {
      const [lists, trips, members] = await Promise.all([
        rows(db.from("pack_lists").select("id, name, on_date, shared, created_by, trip_id, items:pack_items(who, done_at, deleted)").eq("team_id", sub.team_id).eq("deleted", false).is("archived_at", null)),
        rows(db.from("pack_trips").select("id, name, start_on").eq("team_id", sub.team_id).eq("deleted", false)),
        rows(db.from("team_members").select("user_id, name").eq("team_id", sub.team_id)),
      ]);
      return { lists, trips, members };
    }),
  ]);
  return { day, userId: sub.user_id, lend: lend as LendItem[], ...(pack ?? {}) };
}

async function asUser(req: Request) {
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data } = await db.auth.getUser(jwt);
  return data?.user ?? null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Alleen POST" }, 405);
  let body: any = {};
  try { body = await req.json(); } catch (_) { /* leeg */ }
  try {
    if (body.mode === "cron") return json(await cron());

    const user = await asUser(req);
    if (!user) return json({ error: "Niet ingelogd" }, 401);

    if (body.mode === "test") {
      const { data: subs } = await db.from("push_subscriptions").select("*").eq("user_id", user.id);
      const msg = body.app === "hub"
        ? { title: "Thuis", body: "Meldingen werken. Je krijgt 's avonds hooguit één melding, en alleen als er iets is.", tag: "test-hub", url: "./?view=push" }
        : body.app === "lending"
        ? { title: "Uitlenen", body: "Meldingen werken. Je krijgt een seintje als je iets moet nagaan.", tag: "test-lend", url: "./lending/" }
        : { title: "Egg-sellent", body: "Meldingen werken. Vers aan de deur, slim gepland.", tag: "test", url: "./eggs/" };
      const results = await Promise.all((subs ?? []).map((s: Sub) => deliver(s, msg)));
      return json({ subs: subs?.length ?? 0, results });
    }

    if (body.mode === "team" && body.type === "absence" && /^\d{4}-\d{2}-\d{2}$/.test(body.date || "")) {
      const { data: me } = await db.from("team_members").select("team_id, name").eq("user_id", user.id).eq("team_id", body.team_id).maybeSingle();
      if (!me) return json({ error: "Geen lid van dit team" }, 403);
      const { data: subs } = await db.from("push_subscriptions").select("*").eq("team_id", me.team_id).neq("user_id", user.id);
      const who = me.name || "Een teamgenoot";
      const text = body.on ? `${who}: geen ronde op ${fmtShort(body.date)}.` : `${who}: ${fmtShort(body.date)} gaat de ronde toch door.`;
      // alleen telefoons met meldingen van Egg-sellent (die hebben altijd de sleutel walkday), niet alleen de avondmelding
      const targets = (subs ?? []).filter((s: Sub) => s.prefs && "walkday" in s.prefs && s.prefs.team !== false);
      const results = await Promise.all(targets.map((s: Sub) => deliver(s, { title: "Afwezigheid", body: text, tag: `abs-${body.date}`, url: "./eggs/?v=order" })));
      return json({ subs: targets.length, results });
    }
    return json({ error: "Onbekende opdracht" }, 400);
  } catch (e: any) {
    return json({ error: e?.message ?? String(e) }, 500);
  }
});

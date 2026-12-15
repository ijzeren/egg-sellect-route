// Thuis — meldingen versturen (Supabase Edge Function), voor Egg-sellent en Uitlenen.
//
// Aanroepen (POST, JSON):
//   { "mode": "cron" }                                   elke 15 min via pg_cron: herinneringen die nu aan de beurt zijn
//   { "mode": "team", "type": "absence", "date": "2026-11-24", "on": true }   teamgenoten laten weten (ingelogd)
//   { "mode": "test", "app": "lending" }                 testmelding naar je eigen telefoon(s) (ingelogd; app optioneel)
//
// Eén rij per telefoon in push_subscriptions; prefs bevat de instellingen van beide apps:
//   Egg-sellent { walkday, order, team }   Uitlenen { lend: { time } }
//
// Geheimen (Edge Functions → Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
// SUPABASE_URL en SUPABASE_SERVICE_ROLE_KEY levert Supabase zelf.
// Zet "Verify JWT" UIT voor deze functie: de cron-aanroep heeft geen gebruiker; ingelogde modi controleren zelf.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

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
const inWindow = (hm: string, at: string) => { // tot 3 uur na het gekozen tijdstip, voor als een ronde van cron gemist is
  const m = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
  return m(hm) >= m(at) && m(hm) < m(at) + 180;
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
  lendCache.clear(); lendSent.clear(); // de functie kan warm blijven tussen twee rondes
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
      results.push(await deliver(sub, { title: "Bestellen", body: await orderText(sub.team_id, now.date), tag: `order-${now.date}`, url: "./eggs/?v=order" }, "order", now.date));
    }
    // Uitlenen: herinnering op het gekozen tijdstip, voor wat deze gebruiker regelt
    if (p.lend && p.lend.time && inWindow(now.hm, p.lend.time)) {
      const items = await lendDue(sub, now.date);
      if (items.length) results.push(await deliver(sub, { title: "Uitlenen", body: lendText(items), tag: `lend-${now.date}`, url: "./lending/" }, "lend", now.date));
    }
  }
  // Verstuurde herinneringen: volgende keer na het ritme; in de app staan ze bij "Even nagaan" tot iemand antwoordt.
  for (const [day, items] of lendSent) for (const it of items) {
    await db.from("lend_items").update({ remind_next: addDays(day, it.remind_days), reminded_on: day }).eq("id", it.id).is("returned_at", null);
  }
  return { subs: subs.length, results };
}

// Tekst van de bestelherinnering. Egg-sellent v3.30+ schrijft order:<leverdag> = { delivery, orderDate, advice, stock,
// computedAt }: hetzelfde advies als in de app (Planning → Bestellen). Alleen gebruiken als de besteldag vandaag is en het
// advies minder dan 24 uur oud is; anders een algemene herinnering. Gezinnen zonder order:-regel (alleen telefoons van
// vóór v3.30) krijgen nog het oude week:<maandag>-getal.
async function orderText(teamId: string, today: string) {
  const { data: rows } = await db.from("team_digest").select("key, payload").eq("team_id", teamId).like("key", "order:%");
  if (rows?.length) {
    const cur = rows.map((r: any) => r.payload).filter((x: any) => x && x.computedAt).sort((a: any, b: any) => Date.parse(b.computedAt) - Date.parse(a.computedAt))[0];
    if (cur && cur.orderDate === today && Date.now() - Date.parse(cur.computedAt) < 24 * 3600e3 && cur.advice != null)
      return cur.advice > 0 ? `Advies: ${cur.advice} eieren voor de levering van ${fmtShort(cur.delivery)}.` : `Genoeg voorraad voor de levering van ${fmtShort(cur.delivery)}: niets bestellen.`;
    return "Vandaag eieren bestellen. Open de app voor het advies.";
  }
  const next = addDays(weekStart(today), 7);
  const { data: dig } = await db.from("team_digest").select("payload").eq("team_id", teamId).eq("key", `week:${next}`).maybeSingle();
  const d = dig?.payload;
  return d && d.advice != null ? `Advies voor week ${d.week}: ${d.advice} eieren.` : "Tijd om de eieren voor volgende week te bestellen.";
}

// Uitlenen — wat deze gebruiker in dit gezin moet nagaan (één keer per gebruiker per ronde opgehaald, ook met
// meerdere telefoons). Niet als de app voor het gezin of voor deze gebruiker uit staat, of de functie Herinneringen.
type LendItem = { id: string; what: string; from_name: string; to_name: string; since: string; remind_days: number };
const lendCache = new Map<string, LendItem[]>();
const lendSent = new Map<string, LendItem[]>();
async function lendDue(sub: Sub, day: string): Promise<LendItem[]> {
  const key = `${sub.user_id}|${sub.team_id}|${day}`;
  if (lendCache.has(key)) return lendCache.get(key)!;
  let list: LendItem[] = [];
  const [{ data: app }, { data: member }, { data: access }, { data: platform }, { data: team }] = await Promise.all([
    db.from("team_apps").select("enabled, settings").eq("team_id", sub.team_id).eq("app", "lending").maybeSingle(),
    db.from("team_members").select("role").eq("team_id", sub.team_id).eq("user_id", sub.user_id).maybeSingle(),
    db.from("team_member_apps").select("access, role").eq("team_id", sub.team_id).eq("user_id", sub.user_id).eq("app", "lending").maybeSingle(),
    db.from("platform_apps").select("enabled").eq("app", "lending").maybeSingle(),
    db.from("teams").select("disabled_at").eq("id", sub.team_id).maybeSingle(),
  ]);
  const feature = app?.settings?.features?.reminders ?? "on";
  const isAdmin = member?.role === "admin" || access?.role === "admin";
  const allowed = app?.enabled && member && (access?.access ?? member.role !== "child") && platform?.enabled !== false && team && !team.disabled_at
    && feature !== "off" && (feature !== "test" || isAdmin);
  if (allowed) {
    const { data } = await db.from("lend_items").select("id, what, from_name, to_name, since, remind_days")
      .eq("team_id", sub.team_id).eq("member_id", sub.user_id).eq("deleted", false).is("returned_at", null)
      .not("remind_days", "is", null).lte("remind_next", day).order("since");
    list = (data ?? []) as LendItem[];
  }
  lendCache.set(key, list);
  if (list.length) lendSent.set(day, [...(lendSent.get(day) ?? []).filter((x) => !list.some((y) => y.id === x.id)), ...list]);
  return list;
}
function lendText(items: LendItem[]) {
  const one = (it: LendItem) => it.from_name && it.to_name ? `${it.what} (van ${it.from_name}) bij ${it.to_name}` : it.to_name ? `${it.what} bij ${it.to_name}` : `${it.what} van ${it.from_name}`;
  if (items.length === 1) {
    const it = items[0];
    return it.to_name ? `Ligt ${one(it).replace(/ bij /, " nog bij ")}? Tik om af te vinken als het terug is.` : `Heb je ${it.what} van ${it.from_name} nog? Tik om af te vinken als je het hebt teruggegeven.`;
  }
  const list = items.slice(0, 3).map(one).join(", ");
  return `${items.length} dingen om na te gaan: ${list}${items.length > 3 ? " en meer" : ""}.`;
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
      const msg = body.app === "lending"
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
      // alleen telefoons met meldingen van Egg-sellent (die hebben altijd de sleutel walkday), niet alleen Uitlenen
      const targets = (subs ?? []).filter((s: Sub) => s.prefs && "walkday" in s.prefs && s.prefs.team !== false);
      const results = await Promise.all(targets.map((s: Sub) => deliver(s, { title: "Afwezigheid", body: text, tag: `abs-${body.date}`, url: "./eggs/?v=order" })));
      return json({ subs: targets.length, results });
    }
    return json({ error: "Onbekende opdracht" }, 400);
  } catch (e: any) {
    return json({ error: e?.message ?? String(e) }, 500);
  }
});

// Upwise server: JSON API under /api, built client served from client/dist.
import path from "node:path";
import http from "node:http";
import { config } from "./lib/config.js";
import { migrate, closeDb, databaseUrl, inSample } from "./lib/db.js";
import { sampleInUse } from "./lib/auth.js";
import { bootstrapAdmin } from "./lib/bootstrap.js";
import { startJobs, stopJobs } from "./services/jobs.js";
import { sweepExpired } from "./services/writing.js";
import { sweepWork } from "./services/work.js";
import { sendDueReminders, sendLessonReminders, sendOpeningNotices } from "./services/reminders.js";
import { sendPetWarnings } from "./services/pets.js";
import { createApp } from "./app.js";

export { createApp };

const isMain = process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join("src", "index.ts"));
if (isMain || process.env.UPWISE_BOOT === "demo") {
  // A failed background task is logged; it must never take the whole site down.
  process.on("unhandledRejection", (e) => console.error("[unhandled]", e));
  if (!databaseUrl) { console.error("DATABASE_URL is not set. Upwise stores everything in PostgreSQL: set DATABASE_URL to your database's connection string (see docs/DEPLOYMENT.md)."); process.exit(1); }

  // Start answering at once, even while the database is waking up (Neon's free plan sleeps when idle) or
  // unreachable. Exiting instead would make the host restart the server again and again, and visitors would only
  // see the host's own "502 Bad Gateway" page. Until the database is ready, pages say so and retry by themselves.
  const app = createApp();
  let ready = false, problem = "";
  const server = http.createServer((req, res) => {
    if (ready) return app(req, res);
    // The host's health check gets "alive, still starting": answering 503 here would make it restart the server.
    if (req.url?.startsWith("/api/health")) { res.setHeader("Content-Type", "application/json"); return res.end(JSON.stringify({ ok: true, ready: false, waiting_for: problem ? "database" : "start-up" })); }
    res.statusCode = 503; res.setHeader("Retry-After", "15"); res.setHeader("Cache-Control", "no-store");
    if (req.url?.startsWith("/api/")) { res.setHeader("Content-Type", "application/json"); return res.end(JSON.stringify({ error: "Upwise is starting up. Try again in a moment.", code: "starting" })); }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="15"><title>Upwise is starting</title><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:20vh auto;padding:0 1.5rem;text-align:center;color:#334"><h1 style="font-size:1.5rem">Upwise is starting up</h1><p>This usually takes less than a minute. The page will reload by itself.</p></body>`);
  });
  server.listen(config.port, () => console.log(`Upwise API on http://localhost:${config.port}`));

  for (let wait = 2_000; ; wait = Math.min(wait * 2, 60_000)) {
    try { await migrate(); break; }
    catch (e: any) { problem = String(e?.message ?? e); console.error(`[startup] can't reach the database yet (${problem}); trying again in ${wait / 1000} s`); await new Promise((r) => setTimeout(r, wait)); }
  }
  try { await bootstrapAdmin(); } catch (e: any) { console.error("[setup] first administrator not created:", e?.message ?? e); }
  await startJobs();
  ready = true;
  if (problem) console.log("[startup] database reachable again; Upwise is ready");

  const rounds = async () => { try { await sweepExpired(); } catch (e) { console.error("[sweep]", e); }
    try { await sweepWork(); } catch (e) { console.error("[time-up]", e); }
    try { await sendLessonReminders(); } catch (e) { console.error("[reminders]", e); }
    try { await sendPetWarnings(); } catch (e) { console.error("[pet warnings]", e); }
    try { await sendOpeningNotices(); } catch (e) { console.error("[opening notices]", e); }
    try { await sendDueReminders(); } catch (e) { console.error("[due reminders]", e); } };
  const sweep = setInterval(async () => { await rounds(); if (sampleInUse()) await inSample(rounds); }, 15_000);
  const stop = () => { clearInterval(sweep); stopJobs(); server.close(() => { void closeDb().finally(() => process.exit(0)); }); };
  process.on("SIGINT", stop); process.on("SIGTERM", stop);
}

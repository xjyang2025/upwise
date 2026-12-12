// Netlify adapter. Netlify has no always-running server, so Upwise runs there as three functions
// (wired up in netlify/functions/ and netlify.toml at the repository root):
//   api              every /api request: the same Express app the Docker/Render server runs
//   jobs-background  processes queued work (reading uploads, OCR, generating activities) for up to 15 minutes
//   scheduler        every minute: submits timed essays whose time ran out, sends lesson alerts, restarts stuck jobs
// All data stays in PostgreSQL (DATABASE_URL), so nothing is lost between requests or deploys.
import http from "node:http";
import type { AddressInfo } from "node:net";
import { migrate } from "./lib/db.js";
import { config } from "./lib/config.js";
import { bootstrapAdmin } from "./lib/bootstrap.js";
import { runPendingJobs, recoverStaleJobs, hasQueuedJobs, takePendingKick } from "./services/jobs.js";
import { sweepExpired } from "./services/writing.js";
import { sendLessonReminders, sendOpeningNotices } from "./services/reminders.js";
import { createApp } from "./app.js";

process.on("unhandledRejection", (e) => console.error("[unhandled]", e));

/** Migrate the schema and create the first admin once per function instance. Retried on the next call if it fails. */
let ready: Promise<void> | null = null;
export function ensureReady() {
  ready ??= (async () => { await migrate(); await bootstrapAdmin(); })().catch((e) => { ready = null; throw e; });
  return ready;
}

// The Express app listens on a private port inside the function; each request is passed to it unchanged
// (method, headers, body: uploads, cookies and file downloads behave exactly as on a normal server).
let local: Promise<string> | null = null;
function localServer() {
  local ??= new Promise<string>((resolve, reject) => {
    const server = http.createServer(createApp({ serveClient: false }));
    server.keepAliveTimeout = 60_000;
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`));
  }).catch((e) => { local = null; throw e; });
  return local;
}

/** Start the background worker. Returns false if the site can't run background functions (it then runs from the scheduler). */
export async function startBackgroundWorker(origin: string) {
  if (!origin) return false;
  try {
    const r = await fetch(`${origin}/.netlify/functions/jobs-background`, { method: "POST", headers: { "x-upwise": "1" }, signal: AbortSignal.timeout(5000) });
    return r.status === 202 || r.ok;
  } catch (e: any) { console.error("[jobs] could not start the background worker:", e?.message ?? e); return false; }
}

/**
 * Pass one request to the app. Uses node:http rather than fetch so that an early answer (e.g. "file too large",
 * sent before the whole upload was read) still comes back instead of a broken connection.
 */
function forward(base: string, method: string, path: string, headers: Record<string, string>, body?: Buffer) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
    let answered = false;
    const r = http.request(base + path, { method, headers }, (res) => {
      answered = true;
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 502, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on("error", reject);
    });
    r.on("error", (e) => { if (!answered) reject(e); });
    r.end(body);
  });
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** Netlify Function (v2) for /api/*. context.ip is the visitor's address. */
export async function apiHandler(req: Request, context: { ip?: string } = {}) {
  const url = new URL(req.url);
  if (url.pathname !== "/api/health") {
    try { await ensureReady(); }
    catch (e: any) {
      console.error("[setup] database not ready:", e?.message ?? e);
      return json(503, { error: "The database isn't reachable. Check DATABASE_URL in Netlify's environment variables, then redeploy.", code: "db_unavailable" });
    }
  }
  const headers: Record<string, string> = {};
  req.headers.forEach((v, k) => { if (!["host", "connection", "content-length", "transfer-encoding"].includes(k)) headers[k] = v; });
  // The app trusts one proxy hop: tell it who the visitor is and which address they used.
  headers["x-forwarded-for"] = context.ip || req.headers.get("x-nf-client-connection-ip") || "0.0.0.0";
  headers["x-forwarded-host"] = url.host;
  headers["x-forwarded-proto"] = url.protocol.replace(":", "");
  const body = ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.from(await req.arrayBuffer());
  if (body && body.length > config.maxUploadMb * 1024 * 1024 + 64 * 1024) return json(413, { error: `Files must be under ${config.maxUploadMb} MB.`, code: "too_large" });
  if (body) headers["content-length"] = String(body.length);
  let r: { status: number; headers: http.IncomingHttpHeaders; body: Buffer };
  try { r = await forward(await localServer(), req.method, url.pathname + url.search, headers, body); }
  catch (e: any) {
    console.error("[api]", req.method, url.pathname, e?.message ?? e);
    return json(502, { error: "Something went wrong on our side. Please try again.", code: "server" });
  }
  const out = new Headers();
  for (const [k, v] of Object.entries(r.headers)) {
    if (v === undefined || ["content-length", "transfer-encoding", "connection", "keep-alive"].includes(k)) continue;
    for (const one of Array.isArray(v) ? v : [v]) out.append(k, one);
  }
  const buf = req.method === "HEAD" || r.status === 204 || r.status === 304 ? null : new Uint8Array(r.body);
  // Work was queued during this request (and is committed now): hand it to the background worker straight away.
  if (takePendingKick()) await startBackgroundWorker(url.origin);
  return new Response(buf, { status: r.status, headers: out });
}

/** Background function: up to 15 minutes. Stops starting new jobs with 2 minutes left so none is cut off. */
export async function backgroundJobs() {
  await ensureReady();
  await recoverStaleJobs();
  const n = await runPendingJobs(13 * 60_000);
  if (n) console.log(`[jobs] processed ${n} job(s)`);
}

/** Scheduled every minute (a scheduled function may run for 30 seconds). */
export async function scheduledTick(origin: string) {
  await ensureReady();
  try { await sweepExpired(); } catch (e) { console.error("[sweep]", e); }
  try { await sendLessonReminders(); } catch (e) { console.error("[reminders]", e); }
  try { await sendOpeningNotices(); } catch (e) { console.error("[opening notices]", e); }
  try {
    await recoverStaleJobs();
    if (await hasQueuedJobs()) {
      // Normally the background worker does the work. If this site can't run background functions,
      // do quick jobs here instead, starting new ones only while there's time left.
      if (!(await startBackgroundWorker(origin))) await runPendingJobs(20_000, 12_000);
    }
  } catch (e) { console.error("[jobs]", e); }
}

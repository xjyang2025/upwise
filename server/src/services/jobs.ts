// DB-backed background jobs: survive restarts, dedupe identical work, retry with backoff,
// and record every outcome so the UI can show real processing states.
import { sampleInUse } from "../lib/auth.js";
import { one, all, run, insert, inReal, inSample, isSample } from "../lib/db.js";
import { nowIso, uid } from "../lib/util.js";

type Handler = (payload: any, job: { id: string; attempts: number }) => Promise<unknown>;
const handlers = new Map<string, Handler>();
export const registerJob = (type: string, h: Handler) => handlers.set(type, h);

export class PermanentJobError extends Error {}

export async function enqueue(type: string, payload: unknown, opts: { dedupeKey?: string; maxAttempts?: number; createdBy?: string; force?: boolean } = {}) {
  if (opts.dedupeKey) {
    const ex = await one<any>("SELECT * FROM jobs WHERE dedupe_key = ?", [opts.dedupeKey]);
    if (ex) {
      if (!opts.force && ex.status !== "failed") return ex.id as string;
      await run("UPDATE jobs SET status='queued', attempts=0, last_error=NULL, payload_json=?, run_after=?, updated_at=? WHERE id=?", [JSON.stringify(payload), nowIso(), nowIso(), ex.id]);
      kick();
      return ex.id as string;
    }
  }
  const id = uid("job_");
  await insert("jobs", { id, type, payload_json: JSON.stringify(payload), status: "queued", attempts: 0, max_attempts: opts.maxAttempts ?? 3, dedupe_key: opts.dedupeKey ?? null, run_after: nowIso(), created_by: opts.createdBy ?? null, created_at: nowIso(), updated_at: nowIso() });
  kick();
  return id;
}

let running = 0, timer: NodeJS.Timeout | null = null, started = false, ticking = false;
const CONCURRENCY = 2;

let sampleWork = false;
function kick() { if (isSample()) sampleWork = true; if (started) setImmediate(() => void tick()); }

/** Claims queued jobs up to the concurrency limit. One claim loop at a time; a database hiccup is logged and retried next second. */
async function tick() {
  if (ticking) return;
  ticking = true;
  try { await inReal(claim); if (sampleWork || sampleInUse()) { sampleWork = false; await inSample(claim); } } catch (e: any) { console.error("[jobs] could not check the queue:", e?.message ?? e); } finally { ticking = false; }
}
async function claim() {
  while (running < CONCURRENCY) {
    const job = await one<any>("SELECT * FROM jobs WHERE status = 'queued' AND run_after <= ? ORDER BY created_at LIMIT 1", [nowIso()]);
    if (!job) return;
    const claimed = (await run("UPDATE jobs SET status='running', attempts=attempts+1, updated_at=? WHERE id=? AND status='queued'", [nowIso(), job.id])).changes;
    if (!claimed) continue;
    running++;
    void execute(job).catch((e) => console.error("[jobs]", e?.message ?? e)).finally(() => { running--; kick(); });
  }
}

async function execute(job: any) {
  const h = handlers.get(job.type);
  const attempts = job.attempts + 1;
  try {
    if (!h) throw new PermanentJobError(`No handler for job type ${job.type}`);
    const result = await h(JSON.parse(job.payload_json), { id: job.id, attempts });
    await run("UPDATE jobs SET status='done', result_json=?, last_error=NULL, updated_at=? WHERE id=?", [JSON.stringify(result ?? null), nowIso(), job.id]);
  } catch (e: any) {
    const msg = String(e?.message ?? e).slice(0, 1000);
    const retryable = !(e instanceof PermanentJobError) && e?.retryable !== false && attempts < job.max_attempts;
    if (retryable) {
      const delay = Math.min(10 * 60_000, 5_000 * 3 ** (attempts - 1));
      await run("UPDATE jobs SET status='queued', last_error=?, run_after=?, updated_at=? WHERE id=?", [msg, new Date(Date.now() + delay).toISOString(), nowIso(), job.id]);
    } else {
      await run("UPDATE jobs SET status='failed', last_error=?, updated_at=? WHERE id=?", [msg, nowIso(), job.id]);
      const onFail = handlers.get(job.type + ":failed");
      if (onFail) await onFail(JSON.parse(job.payload_json), { id: job.id, attempts }).catch(() => undefined);
    }
  }
}

export async function startJobs() {
  if (started) return;
  started = true;
  try { await recoverInterrupted(); } catch (e: any) { console.error("[jobs] crash recovery failed:", e?.message ?? e); }
  timer = setInterval(() => void tick(), 1000);
  kick();
}
/**
 * Jobs left "running" were cut off when the server stopped. If a job was what stopped it (a scan too big for the
 * server's memory), running it again at once would stop it again, and keep the site down. So a job that has used
 * all its attempts fails with a message, and any other waits a minute, giving the site time to come back first.
 */
async function recoverInterrupted() {
  const later = new Date(Date.now() + 60_000).toISOString();
  for (const job of await all<any>("SELECT * FROM jobs WHERE status = 'running'")) {
    if (Number(job.attempts) >= Number(job.max_attempts)) {
      const msg = "This stopped the server while it was being processed, so it was not tried again. Try a smaller or clearer file.";
      await run("UPDATE jobs SET status='failed', last_error=?, updated_at=? WHERE id=?", [msg, nowIso(), job.id]);
      console.error(`[jobs] ${job.type} ${job.id} was interrupted ${job.attempts} times; marked failed`);
      const onFail = handlers.get(job.type + ":failed");
      if (onFail) await onFail(JSON.parse(job.payload_json), { id: job.id, attempts: Number(job.attempts) }).catch(() => undefined);
    } else await run("UPDATE jobs SET status='queued', run_after=?, updated_at=? WHERE id=?", [later, nowIso(), job.id]);
  }
}

export function stopJobs() { if (timer) clearInterval(timer); started = false; }

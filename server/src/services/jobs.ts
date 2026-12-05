// DB-backed background jobs: survive restarts, dedupe identical work, retry with backoff,
// and record every outcome so the UI can show real processing states.
import { one, all, run, insert } from "../lib/db.js";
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

// On serverless hosts there is no always-on worker: enqueue() only notes that work is waiting, and the request
// handler starts the background-jobs function once the response is ready (after the job row is committed).
let pendingKick = false;
export const takePendingKick = () => { const p = pendingKick; pendingKick = false; return p; };
function kick() { pendingKick = true; if (started) setImmediate(() => void tick()); }

/** Claims queued jobs up to the concurrency limit. One claim loop at a time; a database hiccup is logged and retried next second. */
async function tick() {
  if (ticking) return;
  ticking = true;
  try { await claim(); } catch (e: any) { console.error("[jobs] could not check the queue:", e?.message ?? e); } finally { ticking = false; }
}
async function claim() {
  while (running < CONCURRENCY) {
    const job = await one<any>("SELECT * FROM jobs WHERE status = 'queued' AND run_after <= ? ORDER BY created_at LIMIT 1", [nowIso()]);
    if (!job) return;
    const claimed = (await run("UPDATE jobs SET status='running', attempts=attempts+1, updated_at=? WHERE id=? AND status='queued'", [nowIso(), job.id])).changes;
    if (!claimed) continue;
    running++;
    void execute(job).finally(() => { running--; kick(); });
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
  try { await run("UPDATE jobs SET status='queued', updated_at=? WHERE status='running'", [nowIso()]); } // crash recovery
  catch (e: any) { console.error("[jobs] crash recovery failed:", e?.message ?? e); }
  timer = setInterval(() => void tick(), 1000);
  kick();
}
/** A job that has been "running" this long was cut off (a serverless function hit its time limit, or the server stopped). */
const STALE_MS = 16 * 60_000;
/** Put cut-off jobs back in the queue, or fail them once they have used all their attempts. Safe to run on many machines. */
export async function recoverStaleJobs() {
  const cutoff = new Date(Date.now() - STALE_MS).toISOString();
  const stale = await all<any>("SELECT * FROM jobs WHERE status = 'running' AND updated_at < ?", [cutoff]);
  for (const job of stale) {
    if (job.attempts >= job.max_attempts) {
      const msg = "This took too long to process and was stopped. Try a smaller or clearer file.";
      if ((await run("UPDATE jobs SET status='failed', last_error=?, updated_at=? WHERE id=? AND status='running' AND updated_at=?", [msg, nowIso(), job.id, job.updated_at])).changes) {
        const onFail = handlers.get(job.type + ":failed");
        if (onFail) await onFail(JSON.parse(job.payload_json), { id: job.id, attempts: job.attempts }).catch(() => undefined);
      }
    } else await run("UPDATE jobs SET status='queued', updated_at=? WHERE id=? AND status='running' AND updated_at=?", [nowIso(), job.id, job.updated_at]);
  }
}
export const hasQueuedJobs = async () => !!(await one("SELECT 1 FROM jobs WHERE status = 'queued' AND run_after <= ? LIMIT 1", [nowIso()]));

/**
 * Serverless worker: run queued jobs one after another until none are due or the time budget is spent.
 * A job is only started while at least minStartMs of the budget remains.
 */
export async function runPendingJobs(budgetMs: number, minStartMs = 0) {
  const end = Date.now() + budgetMs;
  let n = 0;
  while (end - Date.now() > minStartMs) {
    const job = await one<any>("SELECT * FROM jobs WHERE status = 'queued' AND run_after <= ? ORDER BY created_at LIMIT 1", [nowIso()]);
    if (!job) break;
    if (!(await run("UPDATE jobs SET status='running', attempts=attempts+1, updated_at=? WHERE id=? AND status='queued'", [nowIso(), job.id])).changes) continue;
    await execute(job);
    n++;
  }
  pendingKick = false;
  return n;
}

export function stopJobs() { if (timer) clearInterval(timer); started = false; }
export const jobStatus = async (id: string) => await one<any>("SELECT id, type, status, attempts, max_attempts, last_error, updated_at FROM jobs WHERE id = ?", [id]);

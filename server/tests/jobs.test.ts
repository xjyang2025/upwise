import { test, after } from "node:test";
import assert from "node:assert/strict";

// Needs a PostgreSQL server (DATABASE_URL). Runs in its own throwaway schema, dropped afterwards.
process.env.DATABASE_SCHEMA = `upwise_test_jobs_${process.pid}`;
const { migrate, insert, one, exec, closeDb } = await import("../src/lib/db.js");
const { registerJob, startJobs, stopJobs } = await import("../src/services/jobs.js");
await migrate();
after(async () => { stopJobs(); await exec(`DROP SCHEMA ${process.env.DATABASE_SCHEMA} CASCADE`); await closeDb(); });

const at = new Date().toISOString();
const job = (id: string, attempts: number) => insert("jobs", { id, type: "test.crashy", payload_json: JSON.stringify({ id }), status: "running", attempts, max_attempts: 3, dedupe_key: null, run_after: at, created_by: null, created_at: at, updated_at: at });

test("after a restart, a job that keeps stopping the server is failed, not run again", async () => {
  const failed: string[] = [];
  let ran = 0;
  registerJob("test.crashy", async () => { ran++; });
  registerJob("test.crashy:failed", async (p) => { failed.push(p.id); });
  await job("worn_out", 3); // interrupted on its last attempt
  await job("retry", 1);    // interrupted with attempts left
  await startJobs();
  const worn = await one<any>("SELECT * FROM jobs WHERE id='worn_out'");
  assert.equal(worn.status, "failed");
  assert.match(worn.last_error, /smaller or clearer file/);
  assert.deepEqual(failed, ["worn_out"], "the failure handler tells the uploader");
  const retry = await one<any>("SELECT * FROM jobs WHERE id='retry'");
  assert.equal(retry.status, "queued");
  assert.ok(retry.run_after > new Date(Date.now() + 30_000).toISOString(), "waits before running again, so the site comes back first");
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(ran, 0, "nothing runs straight after the restart");
});

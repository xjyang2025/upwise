// PostgreSQL data layer. Everything (records and uploaded files) lives in the database named by
// DATABASE_URL, so nothing is lost when the server restarts or is redeployed.
import pg from "pg";
import fs from "node:fs";
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { fileURLToPath } from "node:url";
import { EmbeddedPool } from "./embedded.js";
import "./config.js"; // loads server/.env before DATABASE_URL is read

const here = path.dirname(fileURLToPath(import.meta.url));

// COUNT(*) and SUM() come back as bigint/numeric strings by default; the app expects numbers.
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));

export const databaseUrl = process.env.DATABASE_URL ?? "";
/** Optional schema (default "public"). Tests use their own throwaway schema so they never touch real data. */
export const dbSchema = process.env.DATABASE_SCHEMA ?? "";
if (dbSchema && !/^[a-z_][a-z0-9_]*$/.test(dbSchema)) throw new Error("DATABASE_SCHEMA must be lower-case letters, digits and underscores.");

function sslFor(url: string): pg.PoolConfig["ssl"] {
  const mode = (process.env.DATABASE_SSL ?? "").toLowerCase();
  if (mode === "off") return false;
  if (mode === "no-verify") return { rejectUnauthorized: false };
  const host = (() => { try { return new URL(url).hostname; } catch { return ""; } })();
  return ["localhost", "127.0.0.1", "::1", ""].includes(host) || host.endsWith(".internal") || !host.includes(".") ? false : { rejectUnauthorized: true };
}
function cleanUrl(url: string) {
  // TLS is configured by sslFor(); drop sslmode so it does not override that.
  try { const u = new URL(url); u.searchParams.delete("sslmode"); u.searchParams.delete("channel_binding"); return u.toString(); } catch { return url; }
}

let _pool: pg.Pool | null = null;
export function pool(): pg.Pool {
  if (_pool) return _pool;
  if (!databaseUrl) throw new Error("DATABASE_URL is not set. Upwise stores everything in PostgreSQL: set DATABASE_URL to your database's connection string (see docs/DEPLOYMENT.md).");
  if (databaseUrl.startsWith("pglite:")) return (_pool = new EmbeddedPool(databaseUrl) as unknown as pg.Pool);
  _pool = new pg.Pool({ connectionString: cleanUrl(databaseUrl), ssl: sslFor(databaseUrl), max: Number(process.env.DATABASE_POOL_MAX || 8), options: dbSchema ? `-c search_path=${dbSchema}` : undefined, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 15_000 });
  _pool.on("error", (e) => console.error("[db] idle client error:", e.message));
  return _pool;
}
export async function closeDb() { if (_pool) { const p = _pool; _pool = null; await p.end(); } }

type P = unknown[] | Record<string, unknown>;

/** Turn `?` and `@name` placeholders into `$1…`, leaving text inside quotes alone. */
const cache = new Map<string, { text: string; names: string[] | null; count: number }>();
function compile(sql: string) {
  const hit = cache.get(sql); if (hit) return hit;
  let out = ""; let n = 0; const names: string[] = []; let named = false;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (c === "'" || c === '"') {
      const j = sql.indexOf(c, i + 1);
      const end = j < 0 ? sql.length : j;
      out += sql.slice(i, end + 1); i = end; continue;
    }
    if (c === "-" && sql[i + 1] === "-") { const j = sql.indexOf("\n", i); const end = j < 0 ? sql.length : j; out += sql.slice(i, end); i = end - 1; continue; }
    if (c === "?") { out += "$" + ++n; continue; }
    if (c === "@" && /[A-Za-z_]/.test(sql[i + 1] ?? "")) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(sql.slice(i + 1))!;
      named = true; let k = names.indexOf(m[0]);
      if (k < 0) { names.push(m[0]); k = names.length - 1; }
      out += "$" + (k + 1); i += m[0].length; continue;
    }
    out += c;
  }
  const r = { text: out, names: named ? names : null, count: n };
  cache.set(sql, r); return r;
}
const val = (v: unknown) => (typeof v === "boolean" ? (v ? 1 : 0) : v === undefined ? null : v);
function bind(sql: string, p?: P) {
  const c = compile(sql);
  if (p === undefined) return { text: c.text, values: [] as unknown[] };
  if (c.names) {
    const o = (Array.isArray(p) ? p[0] : p) as Record<string, unknown>;
    return { text: c.text, values: c.names.map((k) => val(o[k])) };
  }
  return { text: c.text, values: (Array.isArray(p) ? p : [p]).map(val) };
}

const txClient = new AsyncLocalStorage<pg.PoolClient | undefined>();

// The administrator's sample accounts live in a schema of their own beside the real one, with the same tables. A request
// is in one or the other, never both: inside inSample() no query can see or change a real record, and the other way round.
export const sampleSchema = `${dbSchema || "upwise"}_sample`;
const schemaStore = new AsyncLocalStorage<string | undefined>();
export const isSample = () => !!schemaStore.getStore();
export const inSample = <T>(fn: () => T): T => txClient.run(undefined, () => schemaStore.run(sampleSchema, fn));
export const inReal = <T>(fn: () => T): T => txClient.run(undefined, () => schemaStore.run(undefined, fn));
/** Opens a transaction in the right schema. SET LOCAL ends with it, so a shared connection never stays pointed at the sample. */
const begin = (client: pg.PoolClient) => client.query(isSample() ? `BEGIN; SET LOCAL search_path TO ${sampleSchema}` : "BEGIN");
async function q(sql: string, p?: P) {
  const { text, values } = bind(sql, p);
  const client = txClient.getStore();
  try {
    if (!client && isSample()) return await tx(() => txClient.getStore()!.query(text, values));
    return await (client ?? pool()).query(text, values);
  }
  catch (e: any) { e.message = `${e.message}\n  in SQL: ${text.replace(/\s+/g, " ").slice(0, 300)}`; throw e; }
}

export const one = async <T = any>(sql: string, p?: P) => (await q(sql, p)).rows[0] as T | undefined;
export const all = async <T = any>(sql: string, p?: P) => (await q(sql, p)).rows as T[];
export const run = async (sql: string, p?: P) => ({ changes: (await q(sql, p)).rowCount ?? 0 });
/** Raw query: for multi-statement SQL such as migrations. */
export const exec = async (sql: string): Promise<void> => { if (!txClient.getStore() && isSample()) return tx(() => exec(sql)); await (txClient.getStore() ?? pool()).query(sql); };

/** Run fn inside one transaction. Nested calls join the outer transaction. */
export async function tx<T>(fn: () => Promise<T>): Promise<T> {
  if (txClient.getStore()) return fn();
  const client = await pool().connect();
  try {
    await begin(client);
    const r = await txClient.run(client, fn);
    await client.query("COMMIT");
    return r;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally { client.release(); }
}

function migrations(): [string, string][] {
  const dir = path.join(here, "..", "db", "migrations");
  return fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort().map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")]);
}

export async function migrate() {
  await tx(async () => {
    // One server at a time applies migrations.
    await exec("SELECT pg_advisory_xact_lock(4242001)");
    const schema = schemaStore.getStore() ?? dbSchema;
    if (schema) await exec(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
    await exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
    const done = new Set((await all("SELECT name FROM schema_migrations")).map((r: any) => r.name));
    for (const [f, sql] of migrations()) {
      if (done.has(f)) continue;
      await exec(sql);
      await run("INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)", [f, new Date().toISOString()]);
      console.log(`[db] applied ${f}`);
    }
  });
}

/** Insert a row from an object (keys are trusted column names from code, never user input). */
export function insert(table: string, row: Record<string, unknown>) {
  const keys = Object.keys(row);
  return run(`INSERT INTO ${table} (${keys.join(",")}) VALUES (${keys.map((k) => "@" + k).join(",")})`, row);
}
export async function update(table: string, id: string, patch: Record<string, unknown>, idCol = "id") {
  const keys = Object.keys(patch);
  if (!keys.length) return;
  return run(`UPDATE ${table} SET ${keys.map((k) => `${k} = @${k}`).join(", ")} WHERE ${idCol} = @__id`, { ...patch, __id: id });
}

/** Inside tx(): wait for, then hold until commit, a lock named by key. Stops double-clicks and two tabs racing. */
export async function lock(key: string) {
  if (!txClient.getStore()) throw new Error("lock() must be called inside tx().");
  await run("SELECT pg_advisory_xact_lock(hashtext(?))", [key]);
}

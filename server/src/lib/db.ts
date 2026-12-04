import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.UPWISE_DB ?? path.join(config.dataDir, "upwise.db");

export const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");

export function migrate() {
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
  const dir = path.join(here, "..", "db", "migrations");
  const done = new Set(db.prepare("SELECT name FROM schema_migrations").all().map((r: any) => r.name));
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    if (done.has(f)) continue;
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    db.transaction(() => {
      db.exec(sql);
      db.prepare("INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)").run(f, new Date().toISOString());
    })();
    console.log(`[db] applied ${f}`);
  }
}

type P = unknown[] | Record<string, unknown>;
const norm = (p?: P) => (p === undefined ? [] : Array.isArray(p) ? p : [p]);
export const one = <T = any>(sql: string, p?: P) => db.prepare(sql).get(...norm(p)) as T | undefined;
export const all = <T = any>(sql: string, p?: P) => db.prepare(sql).all(...norm(p)) as T[];
export const run = (sql: string, p?: P) => db.prepare(sql).run(...norm(p));
export const tx = <T>(fn: () => T): T => db.transaction(fn)();

/** Insert a row from an object (keys are trusted column names from code, never user input). */
export function insert(table: string, row: Record<string, unknown>) {
  const keys = Object.keys(row);
  return run(`INSERT INTO ${table} (${keys.join(",")}) VALUES (${keys.map((k) => "@" + k).join(",")})`, normRow(row));
}
export function update(table: string, id: string, patch: Record<string, unknown>, idCol = "id") {
  const keys = Object.keys(patch);
  if (!keys.length) return;
  return run(`UPDATE ${table} SET ${keys.map((k) => `${k} = @${k}`).join(", ")} WHERE ${idCol} = @__id`, { ...normRow(patch), __id: id });
}
function normRow(r: Record<string, unknown>) {
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) o[k] = typeof v === "boolean" ? (v ? 1 : 0) : v === undefined ? null : v;
  return o;
}

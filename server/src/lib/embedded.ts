// A complete PostgreSQL inside this process (PGlite), so the demo and first look need no database at all.
// Used only when DATABASE_URL starts with "pglite:" ("pglite:" alone keeps everything in memory;
// "pglite:/some/folder" keeps it on disk). One connection, so work takes turns through a queue.
import type { PGlite } from "@electric-sql/pglite";

type Result = { rows: any[]; rowCount: number };
export class EmbeddedPool {
  private db: Promise<PGlite>;
  private turn: Promise<unknown> = Promise.resolve();
  constructor(url: string) {
    const dir = url.slice("pglite:".length);
    // Numbers come back as numbers, as they do from the pg driver's parsers in db.ts.
    // Loaded only here, so a real centre's server never carries it.
    this.db = import("@electric-sql/pglite").then((m) => m.PGlite.create({ ...(dir ? { dataDir: dir } : {}), parsers: { 20: Number, 1700: Number } }));
  }
  on() { return this; }
  private async raw(sql: string, params?: unknown[]): Promise<Result> {
    const db = await this.db;
    if (!params?.length) { const r = await db.exec(sql); const last = r[r.length - 1]; return { rows: last?.rows ?? [], rowCount: last?.rows.length || last?.affectedRows || 0 }; }
    const r = await db.query<any>(sql, params);
    return { rows: r.rows, rowCount: r.rows.length || r.affectedRows || 0 };
  }
  private acquire() {
    let release!: () => void;
    const before = this.turn;
    this.turn = new Promise<void>((r) => { release = r; });
    return before.then(() => release);
  }
  async query(sql: string, params?: unknown[]) {
    const release = await this.acquire();
    try { return await this.raw(sql, params); } finally { release(); }
  }
  async connect() {
    const release = await this.acquire();
    return { query: (sql: string, params?: unknown[]) => this.raw(sql, params), release };
  }
  async end() { await (await this.db).close(); }
}

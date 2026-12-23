// `npm run demo`: a full working copy of Upwise with sample classes, on a database that lives inside this process.
// It never looks at DATABASE_URL, so it can't touch a real centre's data, and it starts fresh each time.
// Set DEMO_DATA_DIR to keep what people do between restarts. A hosted demo sets DEMO_DATABASE_URL to an empty
// PostgreSQL of its own (render.demo.yaml does this), which needs much less memory.
process.env.DATABASE_URL = process.env.DEMO_DATABASE_URL || `pglite:${process.env.DEMO_DATA_DIR ?? ""}`;
process.env.DATABASE_SCHEMA = "";
process.env.DEMO_MODE = "1";
process.env.UPWISE_BOOT = "demo";
delete process.env.SMTP_HOST; // sample people have made-up addresses: never send them email

const { migrate, one } = await import("./lib/db.js");
await migrate();
if (!(await one<{ n: number }>("SELECT COUNT(*) n FROM users"))!.n) {
  process.argv.push("--force");
  await import("./seed.js");
}
await import("./index.js");
export {};

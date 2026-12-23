// Sample data for local development. Every sample account uses the @upwise.demo domain.
// Usage: npm run seed            (resets the sample database named by DATABASE_URL)
//        npm run seed -- --keep  (only seeds if the database is empty)
// No password or code is stored in the repository: they are generated on each run (or taken from SEED_PASSWORD /
// SEED_CENTRE_CODE) and printed in the terminal. Refuses to run with NODE_ENV=production unless --force is given.
import crypto from "node:crypto";
import { migrate, one, exec, closeDb, dbSchema } from "./lib/db.js";
import { buildSampleCentre, randomCode } from "./sample-centre.js";

if (process.env.NODE_ENV === "production" && !process.argv.includes("--force")) {
  console.error("Refusing to seed sample data: NODE_ENV is production. This would replace the real database. Use --force only on a throwaway copy.");
  process.exit(1);
}
const keep = process.argv.includes("--keep");

// Never wipe a database that holds real people: only sample (@upwise.demo) accounts may be replaced.
const hasUsers = await one<{ n: number }>("SELECT COUNT(*) n FROM information_schema.tables WHERE table_schema=? AND table_name='users'", [dbSchema || "public"]);
if (hasUsers?.n) {
  const real = await one<{ n: number }>("SELECT COUNT(*) n FROM users WHERE email NOT LIKE '%@upwise.demo'");
  const throwaway = /^upwise_(e2e|test)/.test(dbSchema); // the test suites' own schemas
  if (real && real.n > 0 && !keep && !throwaway) {
    console.error(`Refusing to reset: this database has ${real.n} real account(s). Seeding only replaces sample data. Point DATABASE_URL at an empty or sample database.`);
    process.exit(1);
  }
}
if (!keep) { const sc = dbSchema || "public"; await exec(`DROP SCHEMA IF EXISTS ${sc} CASCADE; CREATE SCHEMA ${sc};`); }

await migrate();
if (keep && (await one<{ n: number }>("SELECT COUNT(*) n FROM users"))!.n > 0) { console.log("Database already has data; --keep given, nothing to do."); process.exit(0); }

const password = process.env.SEED_PASSWORD || `Up${randomCode(4).toLowerCase()}${crypto.randomInt(1000, 9999)}!`, centreCode = process.env.SEED_CENTRE_CODE || `CTR-${randomCode(5)}`;
const { people, join } = await buildSampleCentre({ password, centreCode });
console.log(`\nSeeded sample data for local development. Password for every sample account: ${password}\n`);
for (const u of people) console.log(`  ${((await one<any>("SELECT role FROM users WHERE id=?", [u.id]))!.role).padEnd(8)} ${u.email}`);
console.log(`\nClass join codes: ${join.fr} (French), ${join.en} (English), ${join.am} (Add Maths). Teacher sign-up code: ${centreCode}`);
if (process.env.UPWISE_BOOT !== "demo") await closeDb();

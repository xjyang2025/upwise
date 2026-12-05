// Create the first administrator on a fresh installation (no demo data).
// Usage: npm run create-admin -- --email you@centre.com --name "Your Name"
// Prints a temporary password; it must be changed at first sign-in.
import { migrate, closeDb } from "./lib/db.js";
import { createAdmin, validEmail } from "./lib/bootstrap.js";

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > -1 ? process.argv[i + 1] : undefined; };
const email = arg("email")?.trim().toLowerCase(), name = arg("name")?.trim();
if (!email || !validEmail(email) || !name) {
  console.error('Usage: npm run create-admin -- --email you@centre.com --name "Your Name"');
  process.exit(1);
}
await migrate();
try {
  const pw = await createAdmin(email, name);
  console.log(`Administrator created: ${email}\nTemporary password: ${pw}\nSign in and choose a new password.`);
} catch (e) { console.error((e as Error).message); process.exit(1); }
await closeDb();

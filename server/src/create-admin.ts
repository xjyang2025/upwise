// Create the first administrator on a fresh installation (no demo data).
// Usage: npm run create-admin -- --email you@centre.com --name "Your Name"
// Prints a temporary password; it must be changed at first sign-in.
import crypto from "node:crypto";
import { migrate, one, insert } from "./lib/db.js";
import { hashPassword } from "./lib/auth.js";
import { uid, nowIso } from "./lib/util.js";

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > -1 ? process.argv[i + 1] : undefined; };
const email = arg("email")?.trim().toLowerCase(), name = arg("name")?.trim();
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name) {
  console.error('Usage: npm run create-admin -- --email you@centre.com --name "Your Name"');
  process.exit(1);
}
migrate();
if (one("SELECT 1 FROM users WHERE email=?", [email])) { console.error(`${email} already has an account.`); process.exit(1); }
const pw = `Up${crypto.randomInt(100000, 999999)}${"abcdefghjkmnpqrstuvwxyz"[crypto.randomInt(0, 23)]}!`;
insert("users", { id: uid("u_"), email, name, role: "admin", password_hash: await hashPassword(pw), status: "active", must_change_password: true, created_at: nowIso() });
console.log(`Administrator created: ${email}\nTemporary password: ${pw}\nSign in and choose a new password.`);

// Creates the first administrator on an empty installation. Used by `npm run create-admin` and, on hosts without
// a shell, at start-up from INITIAL_ADMIN_EMAIL / INITIAL_ADMIN_NAME (only while no admin exists).
import crypto from "node:crypto";
import { one, insert } from "./db.js";
import { hashPassword } from "./auth.js";
import { uid, nowIso } from "./util.js";

export const validEmail = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);

export async function createAdmin(emailRaw: string, nameRaw: string): Promise<string> {
  const email = emailRaw.trim().toLowerCase(), name = nameRaw.trim();
  if (!validEmail(email) || !name) throw new Error("A valid email and a name are required.");
  if (one("SELECT 1 FROM users WHERE email=?", [email])) throw new Error(`${email} already has an account.`);
  const pw = `Up${crypto.randomInt(100000, 999999)}${"abcdefghjkmnpqrstuvwxyz"[crypto.randomInt(0, 23)]}!`;
  insert("users", { id: uid("u_"), email, name, role: "admin", password_hash: await hashPassword(pw), status: "active", must_change_password: true, created_at: nowIso() });
  return pw;
}

/** If INITIAL_ADMIN_EMAIL is set and the database has no administrator, create one and print its temporary password once. */
export async function bootstrapAdmin() {
  const email = process.env.INITIAL_ADMIN_EMAIL?.trim();
  if (!email) return;
  if (one("SELECT 1 FROM users WHERE role='admin'")) return;
  try {
    const pw = await createAdmin(email, process.env.INITIAL_ADMIN_NAME?.trim() || "Administrator");
    console.log(`[setup] First administrator created: ${email.toLowerCase()}\n[setup] Temporary password: ${pw}\n[setup] Sign in and choose a new password. This is shown only once.`);
  } catch (e) { console.error("[setup] Could not create the first administrator:", (e as Error).message); }
}

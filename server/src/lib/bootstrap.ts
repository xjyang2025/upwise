// Creates the first administrator on an empty installation. Used by `npm run create-admin` and, on hosts without
// a shell, at start-up from INITIAL_ADMIN_EMAIL / INITIAL_ADMIN_NAME (only while no admin exists).
import crypto from "node:crypto";
import { one, insert, run } from "./db.js";
import { hashPassword, passwordProblems } from "./auth.js";
import { uid, nowIso } from "./util.js";

export const validEmail = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);

export async function createAdmin(emailRaw: string, nameRaw: string, chosen?: string): Promise<string> {
  const email = emailRaw.trim().toLowerCase(), name = nameRaw.trim();
  if (!validEmail(email) || !name) throw new Error("A valid email and a name are required.");
  if (await one("SELECT 1 FROM users WHERE lower(email) = lower(?)", [email])) throw new Error(`${email} already has an account.`);
  const pw = chosen ?? `Up${crypto.randomInt(100000, 999999)}${"abcdefghjkmnpqrstuvwxyz"[crypto.randomInt(0, 23)]}!`;
  await insert("users", { id: uid("u_"), email, name, role: "admin", password_hash: await hashPassword(pw), status: "active", must_change_password: !chosen, created_at: nowIso(), onboarded_at: nowIso() });
  return pw;
}

/**
 * First administrator, from the host's private settings (never from the code):
 * - INITIAL_ADMIN_EMAIL / INITIAL_ADMIN_NAME: created only while the site has no administrator.
 * - INITIAL_ADMIN_PASSWORD (optional): use this password instead of a printed temporary one. It is also applied to an
 *   existing account with that email that has never signed in (e.g. one created earlier whose temporary password was
 *   lost). Once the account has been used, this setting changes nothing, so it can't overwrite a later password.
 */
export async function bootstrapAdmin() {
  const email = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
  if (!email) return;
  const chosen = process.env.INITIAL_ADMIN_PASSWORD || undefined;
  if (chosen) { const p = passwordProblems(chosen); if (p) { console.error(`[setup] INITIAL_ADMIN_PASSWORD was not used: ${p}`); return; } }
  const existing = await one<any>("SELECT id, role, last_login_at FROM users WHERE lower(email) = lower(?)", [email]);
  try {
    if (existing) {
      if (chosen && !existing.last_login_at) {
        await run("UPDATE users SET password_hash = ?, must_change_password = 0, role = 'admin', status = 'active' WHERE id = ?", [await hashPassword(chosen), existing.id]);
        console.log(`[setup] Password from INITIAL_ADMIN_PASSWORD applied to ${email} (administrator, not yet signed in).`);
      }
      return;
    }
    if (await one("SELECT 1 FROM users WHERE role='admin'")) return;
    const pw = await createAdmin(email, process.env.INITIAL_ADMIN_NAME?.trim() || "Administrator", chosen);
    if (chosen) console.log(`[setup] First administrator created: ${email} (password from INITIAL_ADMIN_PASSWORD).`);
    else console.log(`[setup] First administrator created: ${email}\n[setup] Temporary password: ${pw}\n[setup] Sign in and choose a new password. This is shown only once.`);
  } catch (e) { console.error("[setup] Could not create the first administrator:", (e as Error).message); }
}

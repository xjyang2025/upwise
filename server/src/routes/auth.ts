import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { h, parse } from "../lib/http.js";
import { all, one, insert, run, tx } from "../lib/db.js";
import { closeSample, COOKIE, createSession, destroySession, hashPassword, passwordProblems, requireAuth, verifyPassword } from "../lib/auth.js";
import { badRequest, HttpError, nowIso, sha256, uid } from "../lib/util.js";
import { audit } from "../lib/audit.js";
import { getSettings } from "../lib/settings.js";
import { ensureStats } from "../services/rewards.js";
import { emailConfigured, notify, sendEmail } from "../services/notify.js";
import { config } from "../lib/config.js";
import crypto from "node:crypto";

export const auth = Router();
const limiter = rateLimit({ windowMs: 15 * 60_000, limit: process.env.NODE_ENV === "production" ? 30 : Number(process.env.AUTH_RATE_LIMIT) || 30, standardHeaders: true, legacyHeaders: false, message: { error: "Too many attempts. Please wait a few minutes and try again." } });

export async function publicUser(id: string) {
  const u = await one<any>("SELECT id, email, name, role, must_change_password, prefs_json, created_at, onboarded_at FROM users WHERE id = ?", [id]);
  if (!u) return null;
  const out: any = { ...u, prefs: JSON.parse(u.prefs_json || "{}"), onboarded: !!u.onboarded_at };
  delete out.prefs_json; delete out.onboarded_at;
  // An administrator with classes of their own (a one-teacher centre): the app opens on the teacher desk.
  if (u.role === "admin") out.teaches = !!await one("SELECT 1 FROM classes WHERE teacher_id=? AND archived=0", [id]);
  if (u.role === "teacher") out.teacher_profile = await one("SELECT subjects FROM teacher_profiles WHERE user_id = ?", [id]) ?? { subjects: null };
  if (u.role === "student") {
    out.profile = await one("SELECT year_level, onboarded FROM student_profiles WHERE user_id = ?", [id]);
    out.has_pet = !!await one("SELECT 1 FROM pets WHERE student_id = ?", [id]);
  }
  return out;
}

// A sample account has no sign-in of its own: signing out goes back to the administrator, and its password can't be changed.
auth.use((req, _res, next) => (req.sample && req.method === "POST" && req.path !== "/logout" ? next(new HttpError(403, "That isn't available in a sample account.", "sample")) : next()));

/** The sample centre's two front doors, or null on every real centre. */
const DEMO = { teacher: "rachel.tan@upwise.demo", student: "mei.chen@upwise.demo" } as const;
async function demoAccounts() {
  if (!config.demoMode || !((await getSettings()).centre as any).demo) return null;
  const rows = await all<any>("SELECT email, name, role FROM users WHERE email IN (?,?) AND status='active'", [DEMO.teacher, DEMO.student]);
  return rows.length ? { teacher: rows.find((r) => r.role === "teacher")?.name ?? null, student: rows.find((r) => r.role === "student")?.name ?? null } : null;
}

auth.get("/public", h(async () => {
  const s = await getSettings();
  const n = async (sql: string, p: unknown[] = []) => (await one<{ n: number }>(sql, p))!.n;
  const now = nowIso(), weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
  // Real centre numbers for the sign-in page (counts only, no personal data).
  return {
    demo: await demoAccounts(),
    centre: { name: s.centre.name, tagline: s.centre.tagline, allowStudentSignup: s.centre.allowStudentSignup, allowTeacherSignup: s.centre.allowTeacherSignup && s.centre.centreCode.length >= 4 },
    insights: {
      lessonsThisWeek: await n("SELECT COUNT(*) n FROM lessons WHERE status != 'cancelled' AND starts_at >= ? AND starts_at <= ?", [weekAgo, now]),
      submissionsThisWeek: await n("SELECT COUNT(*) n FROM submissions WHERE submitted_at >= ?", [weekAgo]),
      activitiesCompleted: await n("SELECT COUNT(*) n FROM activity_attempts WHERE finished_at >= ?", [weekAgo]),
    },
  };
}));

auth.post("/login", limiter, h(async (req, res) => {
  const b = parse(z.object({ email: z.string().email("Enter a valid email address."), password: z.string().min(1, "Enter your password.") }), req.body);
  const u = await one<any>("SELECT * FROM users WHERE lower(email) = lower(?)", [b.email.trim()]);
  if (!u || !(await verifyPassword(b.password, u.password_hash))) {
    await audit(req, "auth.login_failed", "user", u?.id, { email: b.email });
    throw new HttpError(401, "That email and password don't match.", "bad_credentials");
  }
  if (u.status !== "active") throw new HttpError(403, "This account has been disabled. Please contact the centre.", "disabled");
  await createSession(res, req, u.id);
  req.user = u;
  await audit(req, "auth.login", "user", u.id);
  return { user: await publicUser(u.id) };
}));

// One-click sign-in to the sample centre (see config.demoMode).
auth.post("/demo", limiter, h(async (req, res) => {
  const { role } = parse(z.object({ role: z.enum(["teacher", "student"]) }), req.body);
  if (!await demoAccounts()) throw new HttpError(404, "Demo sign-in isn't available here.", "not_found");
  const u = await one<any>("SELECT * FROM users WHERE email=? AND status='active'", [DEMO[role]]);
  if (!u) throw new HttpError(404, "Demo sign-in isn't available here.", "not_found");
  await createSession(res, req, u.id);
  return { user: await publicUser(u.id) };
}));

auth.post("/logout", h(async (req, res) => { if (req.sample) closeSample(res); else { await destroySession(req, res); closeSample(res); } return { ok: true }; }));

// Signed out is a normal answer here ({ user: null }), not an error: the app asks this on every first visit.
auth.get("/me", h(async (req) => ({ user: req.user ? { ...await publicUser(req.user.id), ...(req.sample ? { sample: true } : {}) } : null })));

auth.post("/register", limiter, h(async (req, res) => {
  const b = parse(z.object({
    role: z.enum(["student", "teacher"]), name: z.string().trim().min(2, "Enter your name.").max(80), email: z.string().trim().email("Enter a valid email address."),
    password: z.string(), joinCode: z.string().trim().optional(), centreCode: z.string().trim().optional(), yearLevel: z.string().max(40).optional(),
  }), req.body);
  const s = await getSettings();
  const pw = passwordProblems(b.password);
  if (pw) throw badRequest(pw);
  if (await one("SELECT 1 FROM users WHERE lower(email) = lower(?)", [b.email])) throw new HttpError(409, "An account with that email already exists. Try signing in.", "exists");
  let cls: any = null;
  if (b.role === "student") {
    if (!s.centre.allowStudentSignup) throw badRequest("Student sign-up is closed. Ask your centre for an account.");
    if (b.joinCode) {
      cls = await one("SELECT * FROM classes WHERE join_code = ? AND archived = 0", [b.joinCode.toUpperCase()]);
      if (!cls) throw badRequest("That class code wasn't recognised. Check it with your teacher.");
    }
  } else {
    if (!s.centre.allowTeacherSignup) throw badRequest("Teacher sign-up is closed. Ask the centre administrator for an account.");
    if (!s.centre.centreCode || s.centre.centreCode.length < 4) throw badRequest("Teacher sign-up isn't open yet. Ask the centre administrator for an account.");
    if ((b.centreCode ?? "").toUpperCase() !== s.centre.centreCode.toUpperCase()) throw badRequest("The centre code is incorrect. Ask your administrator for it.");
  }
  const id = uid("u_"), now = nowIso();
  const hash = await hashPassword(b.password);
  await tx(async () => {
    await insert("users", { id, email: b.email, password_hash: hash, name: b.name, role: b.role, created_at: now });
    if (b.role === "student") {
      await insert("student_profiles", { user_id: id, year_level: b.yearLevel ?? null });
      await ensureStats(id);
      if (cls) await insert("enrolments", { id: uid("en_"), class_id: cls.id, student_id: id, start_date: now.slice(0, 10) });
    } else await insert("teacher_profiles", { user_id: id });
  });
  await createSession(res, req, id);
  req.user = { id, role: b.role } as any;
  await audit(req, "auth.register", "user", id, { role: b.role, class: cls?.id });
  return { user: await publicUser(id), joined: cls ? { id: cls.id, name: cls.name } : null };
}));

auth.post("/password", requireAuth, h(async (req) => {
  const b = parse(z.object({ current: z.string(), next: z.string() }), req.body);
  const u = (await one<any>("SELECT * FROM users WHERE id = ?", [req.user!.id]))!;
  if (!(await verifyPassword(b.current, u.password_hash))) throw badRequest("Your current password is incorrect.");
  const pw = passwordProblems(b.next);
  if (pw) throw badRequest(pw);
  await run("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?", [await hashPassword(b.next), u.id]);
  await run("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?", [u.id, sha256(String(req.cookies?.[COOKIE] ?? ""))]); // sign out other devices
  await audit(req, "auth.password_change", "user", u.id);
  return { ok: true, signedOutOthers: true };
}));

const ListView = z.record(z.string().max(20), z.string().max(80)).refine((o) => Object.keys(o).length <= 12);
auth.patch("/prefs", requireAuth, h(async (req) => {
  const b = parse(z.object({ night: z.boolean().optional(), reduceMotion: z.boolean().optional(), largeText: z.boolean().optional(), lang: z.enum(["en", "zh"]).optional(),
    // How the tutor last filtered and sorted a long list: { status: "draft", sort: "title" }.
    list_activities: ListView.optional(), list_keys: ListView.optional(),
    // Guided tours the user has finished or skipped, and contextual hints they dismissed: { id: true }. Ids are short slugs.
    tours: z.record(z.string().max(60), z.boolean()).refine((o) => Object.keys(o).length <= 200).optional(),
    hints: z.record(z.string().max(60), z.boolean()).refine((o) => Object.keys(o).length <= 200).optional() }), req.body);
  // Merged in the database in one statement: two saves at once (a finished tour and a language change, say) both
  // keep their change. Reading, merging here and writing back let the slower one put the old language back.
  await run("UPDATE users SET prefs_json = (COALESCE(NULLIF(prefs_json, ''), '{}')::jsonb || ?::jsonb)::text WHERE id = ?", [JSON.stringify(b), req.user!.id]);
  const u = (await one<any>("SELECT prefs_json FROM users WHERE id = ?", [req.user!.id]))!;
  return { prefs: JSON.parse(u.prefs_json || "{}") };
}));

/** First-run setup for new students and teachers. Saves profile details; `done` marks onboarding complete. */
auth.post("/onboarding", requireAuth, h(async (req) => {
  const b = parse(z.object({
    yearLevel: z.string().trim().max(40).optional(),
    subjects: z.string().trim().max(200).optional(),
    done: z.boolean().optional(),
  }), req.body);
  const u = req.user!;
  await tx(async () => {
    if (u.role === "student" && b.yearLevel) await run("UPDATE student_profiles SET year_level = ? WHERE user_id = ?", [b.yearLevel, u.id]);
    if (u.role === "teacher" && b.subjects !== undefined)
      await run("INSERT INTO teacher_profiles (user_id, subjects) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET subjects = excluded.subjects", [u.id, b.subjects || null]);
    if (b.done) await run("UPDATE users SET onboarded_at = COALESCE(onboarded_at, ?) WHERE id = ?", [nowIso(), u.id]);
  });
  if (b.done) await audit(req, "user.onboarded", "user", u.id);
  return { user: await publicUser(u.id) };
}));

// ───────────────────────── forgotten password
// The answer is the same whether or not the email has an account, so the form can't be used to find accounts.
const RESET_MINUTES = 60;
const resetLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests. Please wait a while and try again." } });
const resetBase = (req: any) => config.publicUrl || (config.nodeEnv === "production" ? "" : `${req.protocol}://${req.get("host")}`);

auth.post("/forgot", resetLimiter, h(async (req) => {
  const b = parse(z.object({ email: z.string().trim().email("Enter a valid email address.") }), req.body);
  const u = await one<any>("SELECT id, email, name, status FROM users WHERE lower(email) = lower(?)", [b.email.toLowerCase()]);
  const done = { ok: true };
  if (!u || u.status !== "active") { await audit(req, "auth.reset_requested_unknown", "user", undefined, { email: b.email.toLowerCase() }); return done; }
  // At most 3 links per account per hour; quietly ignore extra requests.
  const recent = (await one<{ n: number }>("SELECT COUNT(*) n FROM password_resets WHERE user_id = ? AND created_at > ?", [u.id, new Date(Date.now() - 3600e3).toISOString()]))!.n;
  if (recent >= 3) return done;
  const base = resetBase(req);
  const canEmail = emailConfigured() && !!base;
  if (canEmail) {
    const token = crypto.randomBytes(32).toString("base64url");
    await tx(async () => {
      await run("DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL", [u.id]); // only the newest link works
      await insert("password_resets", { token_hash: sha256(token), user_id: u.id, created_at: nowIso(), expires_at: new Date(Date.now() + RESET_MINUTES * 60e3).toISOString(), ip: req.ip ?? null });
    });
    const link = `${base}/reset-password?token=${token}`;
    const text = (l: string) => `Hi ${u.name},\n\nSomeone (hopefully you) asked to reset your Upwise password. Open this link to choose a new one:\n\n${l}\n\nThe link works once and expires in ${RESET_MINUTES} minutes. If you didn't ask for this, you can ignore this email; your password hasn't changed.`;
    await sendEmail(u.email, "Reset your Upwise password", text(link), `password_reset:${u.id}`, u.id, text("[reset link removed from the log]"));
  } else {
    // No email on this server: ask the centre's admins to reset it (Admin › People › Reset password).
    for (const a of await all<{ id: string }>("SELECT id FROM users WHERE role = 'admin' AND status = 'active'"))
      await notify(a.id, "account", `${u.name} asked for a password reset`, `Email isn't set up on this server, so no link was sent. Reset their password under People and give them the temporary password.`, "/admin/users", `pwreset:${u.id}:${new Date().toISOString().slice(0, 13)}`);
  }
  await audit(req, "auth.reset_requested", "user", u.id, { emailed: canEmail });
  return done;
}));

async function findReset(token: string) {
  const r = await one<any>("SELECT pr.*, u.status FROM password_resets pr JOIN users u ON u.id = pr.user_id WHERE pr.token_hash = ?", [sha256(token)]);
  if (!r || r.used_at || r.expires_at < nowIso() || r.status !== "active") return null;
  return r;
}

auth.post("/reset/check", resetLimiter, h(async (req) => {
  const b = parse(z.object({ token: z.string().min(10).max(200) }), req.body);
  return { valid: !!await findReset(b.token) };
}));

auth.post("/reset", limiter, h(async (req, res) => {
  const b = parse(z.object({ token: z.string().min(10).max(200), password: z.string() }), req.body);
  const r = await findReset(b.token);
  if (!r) throw badRequest("This reset link has expired or was already used. Ask for a new one.");
  const pw = passwordProblems(b.password);
  if (pw) throw badRequest(pw);
  const hash = await hashPassword(b.password);
  await tx(async () => {
    await run("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?", [hash, r.user_id]);
    await run("UPDATE password_resets SET used_at = ? WHERE token_hash = ?", [nowIso(), r.token_hash]);
    await run("DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL", [r.user_id]);
    await run("DELETE FROM sessions WHERE user_id = ?", [r.user_id]); // sign out everywhere
  });
  await createSession(res, req, r.user_id);
  req.user = await one<any>("SELECT * FROM users WHERE id = ?", [r.user_id]);
  await audit(req, "auth.password_reset", "user", r.user_id);
  return { user: await publicUser(r.user_id) };
}));

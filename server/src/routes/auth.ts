import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { h, parse } from "../lib/http.js";
import { one, insert, run, tx } from "../lib/db.js";
import { COOKIE, createSession, destroySession, hashPassword, passwordProblems, requireAuth, verifyPassword } from "../lib/auth.js";
import { badRequest, HttpError, nowIso, sha256, uid } from "../lib/util.js";
import { audit } from "../lib/audit.js";
import { getSettings } from "../lib/settings.js";
import { ensureStats } from "../services/rewards.js";

export const auth = Router();
const limiter = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: "Too many attempts. Please wait a few minutes and try again." } });

export function publicUser(id: string) {
  const u = one<any>("SELECT id, email, name, role, must_change_password, prefs_json, created_at, onboarded_at FROM users WHERE id = ?", [id]);
  if (!u) return null;
  const out: any = { ...u, prefs: JSON.parse(u.prefs_json || "{}"), onboarded: !!u.onboarded_at };
  delete out.prefs_json; delete out.onboarded_at;
  if (u.role === "teacher") out.teacher_profile = one("SELECT subjects FROM teacher_profiles WHERE user_id = ?", [id]) ?? { subjects: null };
  if (u.role === "student") {
    out.profile = one("SELECT year_level, onboarded FROM student_profiles WHERE user_id = ?", [id]);
    out.has_pet = !!one("SELECT 1 FROM pets WHERE student_id = ?", [id]);
  }
  return out;
}

auth.get("/public", h(() => {
  const s = getSettings();
  const n = (sql: string) => one<{ n: number }>(sql)!.n;
  // Real centre numbers for the sign-in page (counts only, no personal data).
  return {
    centre: { name: s.centre.name, tagline: s.centre.tagline, allowStudentSignup: s.centre.allowStudentSignup, allowTeacherSignup: s.centre.allowTeacherSignup },
    insights: {
      lessonsThisWeek: n("SELECT COUNT(*) n FROM lessons WHERE status != 'cancelled' AND starts_at >= strftime('%Y-%m-%dT%H:%M:%S','now','-7 days') AND starts_at <= strftime('%Y-%m-%dT%H:%M:%S','now')"),
      submissionsThisWeek: n("SELECT COUNT(*) n FROM submissions WHERE submitted_at >= strftime('%Y-%m-%dT%H:%M:%S','now','-7 days')"),
      activitiesCompleted: n("SELECT COUNT(*) n FROM activity_attempts WHERE finished_at >= strftime('%Y-%m-%dT%H:%M:%S','now','-7 days')"),
    },
  };
}));

auth.post("/login", limiter, h(async (req, res) => {
  const b = parse(z.object({ email: z.string().email("Enter a valid email address."), password: z.string().min(1, "Enter your password.") }), req.body);
  const u = one<any>("SELECT * FROM users WHERE email = ?", [b.email.trim()]);
  if (!u || !(await verifyPassword(b.password, u.password_hash))) {
    audit(req, "auth.login_failed", "user", u?.id, { email: b.email });
    throw new HttpError(401, "That email and password don't match.", "bad_credentials");
  }
  if (u.status !== "active") throw new HttpError(403, "This account has been disabled. Please contact the centre.", "disabled");
  createSession(res, req, u.id);
  req.user = u;
  audit(req, "auth.login", "user", u.id);
  return { user: publicUser(u.id) };
}));

auth.post("/logout", h((req, res) => { destroySession(req, res); return { ok: true }; }));

auth.get("/me", requireAuth, h((req) => ({ user: publicUser(req.user!.id) })));

auth.post("/register", limiter, h(async (req, res) => {
  const b = parse(z.object({
    role: z.enum(["student", "teacher"]), name: z.string().trim().min(2, "Enter your name.").max(80), email: z.string().trim().email("Enter a valid email address."),
    password: z.string(), joinCode: z.string().trim().optional(), centreCode: z.string().trim().optional(), yearLevel: z.string().max(40).optional(),
  }), req.body);
  const s = getSettings();
  const pw = passwordProblems(b.password);
  if (pw) throw badRequest(pw);
  if (one("SELECT 1 FROM users WHERE email = ?", [b.email])) throw new HttpError(409, "An account with that email already exists. Try signing in.", "exists");
  let cls: any = null;
  if (b.role === "student") {
    if (!s.centre.allowStudentSignup) throw badRequest("Student sign-up is closed. Ask your centre for an account.");
    if (b.joinCode) {
      cls = one("SELECT * FROM classes WHERE join_code = ? AND archived = 0", [b.joinCode.toUpperCase()]);
      if (!cls) throw badRequest("That class code wasn't recognised. Check it with your teacher.");
    }
  } else {
    if (!s.centre.allowTeacherSignup) throw badRequest("Teacher sign-up is closed. Ask the centre administrator for an account.");
    if ((b.centreCode ?? "").toUpperCase() !== s.centre.centreCode.toUpperCase()) throw badRequest("The centre code is incorrect. Ask your administrator for it.");
  }
  const id = uid("u_"), now = nowIso();
  const hash = await hashPassword(b.password);
  tx(() => {
    insert("users", { id, email: b.email, password_hash: hash, name: b.name, role: b.role, created_at: now });
    if (b.role === "student") {
      insert("student_profiles", { user_id: id, year_level: b.yearLevel ?? null });
      ensureStats(id);
      if (cls) insert("enrolments", { id: uid("en_"), class_id: cls.id, student_id: id, start_date: now.slice(0, 10) });
    } else insert("teacher_profiles", { user_id: id });
  });
  createSession(res, req, id);
  req.user = { id, role: b.role } as any;
  audit(req, "auth.register", "user", id, { role: b.role, class: cls?.id });
  return { user: publicUser(id), joined: cls ? { id: cls.id, name: cls.name } : null };
}));

auth.post("/password", requireAuth, h(async (req) => {
  const b = parse(z.object({ current: z.string(), next: z.string() }), req.body);
  const u = one<any>("SELECT * FROM users WHERE id = ?", [req.user!.id])!;
  if (!(await verifyPassword(b.current, u.password_hash))) throw badRequest("Your current password is incorrect.");
  const pw = passwordProblems(b.next);
  if (pw) throw badRequest(pw);
  run("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?", [await hashPassword(b.next), u.id]);
  run("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?", [u.id, sha256(String(req.cookies?.[COOKIE] ?? ""))]); // sign out other devices
  audit(req, "auth.password_change", "user", u.id);
  return { ok: true, signedOutOthers: true };
}));

auth.patch("/prefs", requireAuth, h((req) => {
  const b = parse(z.object({ night: z.boolean().optional(), reduceMotion: z.boolean().optional(), largeText: z.boolean().optional(), lang: z.enum(["en", "zh"]).optional() }), req.body);
  const u = one<any>("SELECT prefs_json FROM users WHERE id = ?", [req.user!.id])!;
  const prefs = { ...JSON.parse(u.prefs_json || "{}"), ...b };
  run("UPDATE users SET prefs_json = ? WHERE id = ?", [JSON.stringify(prefs), req.user!.id]);
  return { prefs };
}));

/** First-run setup for new students and teachers. Saves profile details; `done` marks onboarding complete. */
auth.post("/onboarding", requireAuth, h((req) => {
  const b = parse(z.object({
    yearLevel: z.string().trim().max(40).optional(),
    subjects: z.string().trim().max(200).optional(),
    done: z.boolean().optional(),
  }), req.body);
  const u = req.user!;
  tx(() => {
    if (u.role === "student" && b.yearLevel) run("UPDATE student_profiles SET year_level = ? WHERE user_id = ?", [b.yearLevel, u.id]);
    if (u.role === "teacher" && b.subjects !== undefined)
      run("INSERT INTO teacher_profiles (user_id, subjects) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET subjects = excluded.subjects", [u.id, b.subjects || null]);
    if (b.done) run("UPDATE users SET onboarded_at = COALESCE(onboarded_at, ?) WHERE id = ?", [nowIso(), u.id]);
  });
  if (b.done) audit(req, "user.onboarded", "user", u.id);
  return { user: publicUser(u.id) };
}));

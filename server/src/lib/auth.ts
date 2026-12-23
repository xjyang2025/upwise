import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { one, run, insert, inSample } from "./db.js";
import { config } from "./config.js";
import { HttpError, nowIso, sha256 } from "./util.js";

export type Role = "student" | "teacher" | "admin";
export interface AuthUser { id: string; email: string; name: string; role: Role; must_change_password: number; prefs_json: string }
declare global { namespace Express { interface Request { user?: AuthUser; /** An administrator is trying a sample account; `admin` is who they really are. */ sample?: boolean; admin?: AuthUser } } }

export const COOKIE = "upwise_session";
export const hashPassword = (p: string) => bcrypt.hash(p, 11);
export const verifyPassword = (p: string, h: string) => bcrypt.compare(p, h);

export function passwordProblems(p: string): string | null {
  if (p.length < 8) return "Use at least 8 characters.";
  if (!/\d/.test(p)) return "Include at least one number.";
  if (!/[a-z]/.test(p) || !/[A-Z]/.test(p)) return "Mix upper and lower case letters.";
  return null;
}

export async function createSession(res: Response, req: Request, userId: string) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + config.sessionDays * 864e5);
  await insert("sessions", { token_hash: sha256(token), user_id: userId, created_at: nowIso(), expires_at: expires.toISOString(), ip: req.ip, user_agent: String(req.headers["user-agent"] ?? "").slice(0, 200) });
  await run("UPDATE users SET last_login_at = ? WHERE id = ?", [nowIso(), userId]);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: config.cookieSecure, expires, path: "/" });
}
export async function destroySession(req: Request, res: Response) {
  const t = req.cookies?.[COOKIE];
  if (t) await run("DELETE FROM sessions WHERE token_hash = ?", [sha256(t)]);
  res.clearCookie(COOKIE, { path: "/" });
}

const userFor = async (token: string) => {
  const u = await one<AuthUser & { expires_at: string; status: string }>(
    `SELECT u.id, u.email, u.name, u.role, u.status, u.must_change_password, u.prefs_json, s.expires_at
     FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`, [sha256(token)]);
  return u && u.status === "active" && u.expires_at > nowIso() ? u : undefined;
};
/** Attaches req.user when the session cookie is valid. Never throws. */
export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  const t = req.cookies?.[COOKIE];
  if (t) req.user = await userFor(t) ?? undefined;
  next();
}

export const SAMPLE_COOKIE = "upwise_sample";
const sampleCookie = () => ({ httpOnly: true, sameSite: "lax" as const, secure: config.cookieSecure, path: "/" });
let lastSample = 0;
/** Someone has used the sample lately, so its background work is worth doing. */
export const sampleInUse = () => Date.now() - lastSample < 2 * 36e5;
/** An administrator who opened a sample account sees Upwise as that person, inside the sample's own database schema.
 *  It hangs on the administrator's own sign-in: without it the sample's cookie opens nothing. */
export async function sampleMode(req: Request, res: Response, next: NextFunction) {
  const t = req.cookies?.[SAMPLE_COOKIE];
  if (!t) return next();
  const u = req.user?.role === "admin" ? await inSample(() => userFor(t)).catch(() => undefined) : undefined;
  if (!u) { res.clearCookie(SAMPLE_COOKIE, { path: "/" }); return next(); }
  lastSample = Date.now(); req.admin = req.user; req.user = u; req.sample = true;
  inSample(() => next());
}
/** Call inside inSample(). */
export async function openSample(req: Request, res: Response, userId: string) {
  const token = crypto.randomBytes(32).toString("base64url");
  await insert("sessions", { token_hash: sha256(token), user_id: userId, created_at: nowIso(), expires_at: new Date(Date.now() + 864e5).toISOString(), ip: req.ip, user_agent: null });
  res.cookie(SAMPLE_COOKIE, token, sampleCookie()); // gone when the browser closes
  lastSample = Date.now();
}
export function closeSample(res: Response) { res.clearCookie(SAMPLE_COOKIE, { path: "/" }); }

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new HttpError(401, "Please sign in again — your session has ended.", "unauthenticated"));
  next();
}
export const requireRole = (...roles: Role[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (!req.user) return next(new HttpError(401, "Please sign in.", "unauthenticated"));
  if (!roles.includes(req.user.role)) return next(new HttpError(403, "This area isn't available for your account.", "forbidden"));
  next();
};

/** CSRF defence: state-changing requests must be same-origin JSON/multipart from our client (custom header). */
export function csrfGuard(req: Request, _res: Response, next: NextFunction) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (req.headers["x-upwise"] !== "1") return next(new HttpError(403, "Request blocked (missing client header).", "csrf"));
  next();
}

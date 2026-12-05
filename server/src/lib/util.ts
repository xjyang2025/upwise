import crypto from "node:crypto";

export const uid = (prefix = "") => prefix + crypto.randomUUID().replace(/-/g, "").slice(0, 20);
export const nowIso = () => new Date().toISOString();
export const sha256 = (b: Buffer | string) => crypto.createHash("sha256").update(b).digest("hex");
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string, public details?: unknown) { super(message); }
}
export const badRequest = (m: string, details?: unknown) => new HttpError(400, m, "bad_request", details);
export const forbidden = (m = "You don't have permission to do that.") => new HttpError(403, m, "forbidden");
export const notFound = (m = "Not found.") => new HttpError(404, m, "not_found");
export const conflict = (m: string, details?: unknown) => new HttpError(409, m, "conflict", details);

export function parseJson<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
}

/** Local calendar day (YYYY-MM-DD) in the centre's timezone. */
export function dayKey(d: Date | string, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));
}

/** Convert a local wall-clock time in tz to a UTC Date. */
export function zonedTime(day: string, hhmm: string, tz: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const offset = tzOffsetMs(new Date(guess), tz);
  return new Date(guess - offset);
}
export function tzOffsetMs(at: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(at);
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}
export const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
/** 0 = Monday */
export const dowOf = (day: string) => (new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7;

export const words = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);
export const htmlToText = (h: string) =>
  h.replace(/<\/(p|h[1-6]|li|div|br)>/gi, "\n").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n").trim();

/** Allow only a safe subset of HTML from the essay editor. */
export function sanitizeHtml(html: string): string {
  const allowed = new Set(["p", "h1", "h2", "h3", "strong", "em", "u", "s", "ul", "ol", "li", "br", "blockquote", "mark", "code"]);
  return String(html || "")
    .replace(/<(script|style|iframe|object|embed)[\s\S]*?<\/\1>/gi, "")
    .replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (m, tag: string) => {
      const t = tag.toLowerCase();
      if (!allowed.has(t)) return "";
      return m.startsWith("</") ? `</${t}>` : `<${t}>`;
    });
}
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Array helpers for callbacks that query the database.
export const mapAsync = <T, R>(xs: readonly T[], fn: (x: T, i: number) => Promise<R>): Promise<R[]> => Promise.all(xs.map(fn));
export const flatMapAsync = async <T, R>(xs: readonly T[], fn: (x: T, i: number) => Promise<R | R[]>): Promise<R[]> => (await Promise.all(xs.map(fn))).flat() as R[];
export const filterAsync = async <T>(xs: readonly T[], fn: (x: T, i: number) => Promise<unknown>): Promise<T[]> => { const keep = await Promise.all(xs.map(fn)); return xs.filter((_, i) => keep[i]); };
export const someAsync = async <T>(xs: readonly T[], fn: (x: T, i: number) => Promise<unknown>): Promise<boolean> => { for (let i = 0; i < xs.length; i++) if (await fn(xs[i], i)) return true; return false; };
/** Runs one at a time, in order (for writes). */
export const forEachAsync = async <T>(xs: readonly T[], fn: (x: T, i: number) => Promise<unknown>): Promise<void> => { for (let i = 0; i < xs.length; i++) await fn(xs[i], i); };

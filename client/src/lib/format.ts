export const fmtDate = (d?: string | null, o: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) => (d ? new Date(d).toLocaleDateString("en-GB", o) : "—");
export const fmtDateTime = (d?: string | null) => (d ? new Date(d).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
export const fmtTime = (d?: string | null) => (d ? new Date(d).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "—");
export function relTime(d?: string | null) {
  if (!d) return "—";
  const ms = new Date(d).getTime() - Date.now(), a = Math.abs(ms), past = ms < 0;
  const m = Math.round(a / 60000), h = Math.round(a / 3600000), day = Math.round(a / 864e5);
  const s = m < 1 ? "just now" : m < 60 ? `${m} min` : h < 24 ? `${h} h` : day < 14 ? `${day} day${day > 1 ? "s" : ""}` : fmtDate(d);
  if (s === "just now" || day >= 14) return s;
  return past ? `${s} ago` : `in ${s}`;
}
export const dueLabel = (d: string) => { const ms = new Date(d).getTime() - Date.now(); if (ms < 0) return `Overdue · ${fmtDate(d)}`; if (ms < 864e5) return `Due ${relTime(d)}`; return `Due ${fmtDate(d, { weekday: "short", day: "numeric", month: "short" })}`; };
export const pct = (s?: number | null, m?: number | null) => (s === null || s === undefined || !m ? null : Math.round((s / m) * 100));
export const money = (cents: number, cur = "SGD") => new Intl.NumberFormat("en-SG", { style: "currency", currency: cur }).format(cents / 100);
export const fmtDuration = (sec?: number | null) => { if (sec === null || sec === undefined) return "—"; const m = Math.floor(sec / 60), s = sec % 60; return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m ${String(s).padStart(2, "0")}s`; };
export const isoLocalInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
/** A draft due soon (or already past) looks like live work; say plainly that students can't see it. */
export function draftWarning(a: { status: string; due_at?: string | null }): string | null {
  if (a.status !== "draft" || !a.due_at) return null;
  const days = Math.ceil((new Date(a.due_at).getTime() - Date.now()) / 864e5);
  if (days > 7) return null;
  return days < 0 ? "Due date passed, not published" : days === 0 ? "Due today, not published" : days === 1 ? "Due tomorrow, not published" : `Due in ${days} days, not published`;
}

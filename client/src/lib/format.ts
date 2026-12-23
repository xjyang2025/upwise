import { currentLang, tr } from "./i18n";

/** Locale for dates and numbers, following the interface language (not the browser's). */
export const dateLocale = () => (currentLang() === "zh" ? "zh-CN" : "en-GB");
export const fmtDate = (d?: string | null, o: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) => (d ? new Date(d).toLocaleDateString(dateLocale(), o) : "—");
export const fmtDateTime = (d?: string | null) => (d ? new Date(d).toLocaleString(dateLocale(), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
export const fmtTime = (d?: string | null) => (d ? new Date(d).toLocaleTimeString(dateLocale(), { hour: "2-digit", minute: "2-digit" }) : "—");
export function relTime(d?: string | null) {
  if (!d) return "—";
  const ms = new Date(d).getTime() - Date.now(), a = Math.abs(ms), past = ms < 0;
  const m = Math.round(a / 60000), h = Math.round(a / 3600000), day = Math.round(a / 864e5);
  if (m < 1) return tr("just now");
  if (day >= 14 && h >= 24) return fmtDate(d);
  const s = m < 60 ? tr("{n} min", { n: m }) : h < 24 ? tr("{n} h", { n: h }) : tr(day > 1 ? "{n} days" : "{n} day", { n: day });
  return past ? tr("{time} ago", { time: s }) : tr("in {time}", { time: s });
}
/** `mine` is the student's own unfinished work; for anyone else a past date is just when it was due. */
export const dueLabel = (d: string, mine = true) => { const ms = new Date(d).getTime() - Date.now(); if (ms < 0) return mine ? `${tr("Overdue")} · ${fmtDate(d)}` : tr("Was due {when}", { when: fmtDate(d) }); if (ms < 864e5) return tr("Due {when}", { when: relTime(d) }); return tr("Due {when}", { when: fmtDate(d, { weekday: "short", day: "numeric", month: "short" }) }); };
export const pct = (s?: number | null, m?: number | null) => (s === null || s === undefined || !m ? null : Math.round((s / m) * 100));
export const money = (cents: number, cur = "SGD") => new Intl.NumberFormat("en-SG", { style: "currency", currency: cur }).format(cents / 100);
export const fmtDuration = (sec?: number | null) => { if (sec === null || sec === undefined) return "—"; const m = Math.floor(sec / 60), s = sec % 60; return m >= 60 ? tr("{h}h {m}m", { h: Math.floor(m / 60), m: m % 60 }) : tr("{m}m {s}s", { m, s: String(s).padStart(2, "0") }); };
export const isoLocalInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
/** A draft due soon (or already past) looks like live work; say plainly that students can't see it. */
export function draftWarning(a: { status: string; due_at?: string | null }): string | null {
  if (a.status !== "draft" || !a.due_at) return null;
  const days = Math.ceil((new Date(a.due_at).getTime() - Date.now()) / 864e5);
  if (days > 7) return null;
  return days < 0 ? tr("Due date passed, not published") : days === 0 ? tr("Due today, not published") : days === 1 ? tr("Due tomorrow, not published") : tr("Due in {n} days, not published", { n: days });
}

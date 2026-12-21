// Lesson alerts: tells the teacher and enrolled students shortly before each lesson starts
// (30 minutes by default; set per class). In-app always; email too when SMTP is configured.
import { all, run } from "../lib/db.js";
import { config } from "../lib/config.js";
import { nowIso } from "../lib/util.js";
import { emailConfigured, notify, notifyAndEmail, sendEmail } from "./notify.js";
import { recipientsOf } from "../lib/access.js";

const MAX_ALERT_MIN = 10080; // one week — the largest alert the class editor offers

const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: config.timezone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const lead = (m: number) => (m === 0 ? "now" : m < 60 ? `in ${m} minutes` : m % 1440 === 0 ? `in ${m / 1440} day${m === 1440 ? "" : "s"}` : m % 60 === 0 ? `in ${m / 60} hour${m === 60 ? "" : "s"}` : `in ${m} minutes`);

/** Sends any alerts that are due. Safe to call often: each lesson is alerted once per start time. */
export async function sendLessonReminders(now = new Date()) {
  const horizon = new Date(now.getTime() + MAX_ALERT_MIN * 60_000).toISOString();
  const due = (await all<any>(`SELECT l.id, l.title, l.starts_at, l.room, l.link_url, l.class_id, k.name class_name, k.teacher_id, k.alert_min
    FROM lessons l JOIN classes k ON k.id=l.class_id
    WHERE l.status='scheduled' AND l.reminded_at IS NULL AND k.archived=0 AND k.alert_min IS NOT NULL AND l.starts_at > ? AND l.starts_at <= ?`, [now.toISOString(), horizon]))
    .filter((l) => new Date(l.starts_at).getTime() - l.alert_min * 60_000 <= now.getTime());
  let sent = 0;
  for (const l of due) {
    // Mark first so a slow email can't cause a second alert on the next sweep.
    if (!(await run("UPDATE lessons SET reminded_at=? WHERE id=? AND reminded_at IS NULL", [nowIso(), l.id])).changes) continue;
    const mins = Math.max(0, Math.round((new Date(l.starts_at).getTime() - now.getTime()) / 60_000));
    const title = `${l.class_name} starts ${lead(Math.min(mins, l.alert_min))}`;
    const body = [`${l.title} · ${when(l.starts_at)}`, l.room ? `Location: ${l.room}` : null, l.link_url ? `Link: ${l.link_url}` : null].filter(Boolean).join("\n");
    const people = await all<any>(`SELECT u.id, u.email, u.role FROM users u WHERE u.status='active' AND (u.id=? OR u.id IN (
      SELECT e.student_id FROM enrolments e WHERE e.class_id=? AND e.status='active' AND e.start_date <= substr(?,1,10)))`, [l.teacher_id, l.class_id, l.starts_at]);
    for (const p of people) {
      const link = p.role === "student" ? "/calendar" : `/teach/lessons/${l.id}`;
      if (await notify(p.id, "lesson", title, body, link, `remind:${l.id}:${l.starts_at}`) && emailConfigured())
        void sendEmail(p.email, title, `${body}\n\nSee it in Upwise${config.publicUrl ? `: ${config.publicUrl}${link}` : "."}`, `lesson:${l.id}`, null).catch(() => undefined);
      sent++;
    }
  }
  return sent;
}

/** Tells students about homework that was published ahead of time, once it opens. Each assignment is announced once. */
export async function sendOpeningNotices(now = new Date()) {
  const due = await all<any>("SELECT id, title, category, due_at FROM assignments WHERE status='published' AND notify_at IS NOT NULL AND notify_at <= ?", [now.toISOString()]);
  let sent = 0;
  for (const a of due) {
    if (!(await run("UPDATE assignments SET notify_at=NULL WHERE id=? AND notify_at IS NOT NULL", [a.id])).changes) continue;
    for (const s of await recipientsOf(a.id)) { await notifyAndEmail(s.id, "homework", `New ${a.category}: ${a.title}`, `Due ${dueText(a.due_at)}`, `/homework/${a.id}`, `asg:${a.id}`); sent++; }
  }
  return sent;
}
export const dueText = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: config.timezone });

const REMIND_BEFORE_MS = 24 * 3600_000;
const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: config.timezone, ...o }).format(new Date(iso));
const dayKey = (d: Date) => fmt(d.toISOString(), { year: "numeric", month: "2-digit", day: "2-digit" });

/** "Late work is not accepted." / "Late work loses 50%." / "Late work is accepted until 3 Mar, 18:00." — the homework's own rule. */
export function lateRule(a: { allow_late: any; late_penalty_pct?: number | null; late_cutoff_at?: string | null }) {
  if (!Number(a.allow_late)) return "Late work is not accepted.";
  const pct = Number(a.late_penalty_pct) || 0;
  const until = a.late_cutoff_at ? ` until ${fmt(a.late_cutoff_at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : "";
  if (pct > 0) return `Late work loses ${pct}%${until ? ` and is accepted only${until}` : ""}.`;
  return until ? `Late work is accepted${until}.` : "Late work is accepted.";
}

/** "Due tomorrow, 10:00. Late work loses 50%." (or "Due today, …" / the date when it is further off). */
export function reminderText(a: { due_at: string; allow_late: any; late_penalty_pct?: number | null; late_cutoff_at?: string | null }, now = new Date()) {
  const due = new Date(a.due_at);
  const time = fmt(a.due_at, { hour: "2-digit", minute: "2-digit" });
  const day = dayKey(due) === dayKey(now) ? "today" : dayKey(due) === dayKey(new Date(now.getTime() + 86400_000)) ? "tomorrow" : fmt(a.due_at, { weekday: "short", day: "numeric", month: "short" });
  return due < now ? `The deadline was ${dueText(a.due_at)}. ${lateRule(a)}` : `Due ${day}, ${time}. ${lateRule(a)}`;
}

/** Students on the assignment who haven't handed anything in. */
export async function notHandedIn(assignmentId: string) {
  const done = new Set((await all<{ student_id: string }>("SELECT DISTINCT student_id FROM submissions WHERE assignment_id=? AND submitted_at IS NOT NULL", [assignmentId])).map((r) => r.student_id));
  return (await recipientsOf(assignmentId)).filter((r) => !done.has(r.id));
}

/**
 * One day before the deadline, reminds students who haven't handed in. Once per due time; skipped when the work
 * was published (or opened) less than a day before it is due, since students were only just told about it,
 * and for paper work (kind offline), which isn't handed in through Upwise.
 */
export async function sendDueReminders(now = new Date()) {
  const due = await all<any>(`SELECT id, title, category, kind, due_at, allow_late, late_penalty_pct, late_cutoff_at, available_from, published_at FROM assignments
    WHERE status='published' AND auto_remind=1 AND kind <> 'offline' AND notify_at IS NULL AND due_at > ? AND due_at <= ? AND (due_reminded_for IS NULL OR due_reminded_for <> due_at)`,
    [now.toISOString(), new Date(now.getTime() + REMIND_BEFORE_MS).toISOString()]);
  let sent = 0;
  for (const a of due) {
    if (!(await run("UPDATE assignments SET due_reminded_for=due_at WHERE id=? AND (due_reminded_for IS NULL OR due_reminded_for <> due_at)", [a.id])).changes) continue;
    const toldAt = Math.max(new Date(a.published_at ?? 0).getTime(), a.available_from ? new Date(a.available_from).getTime() : 0);
    if (new Date(a.due_at).getTime() - toldAt < REMIND_BEFORE_MS) continue;
    const body = reminderText(a, now);
    for (const s of await notHandedIn(a.id)) if (await notifyAndEmail(s.id, "reminder", `Reminder: ${a.title}`, body, `/homework/${a.id}`, `due:${a.id}:${a.due_at}`)) sent++;
  }
  return sent;
}

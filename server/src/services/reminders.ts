// Lesson alerts: tells the teacher and enrolled students shortly before each lesson starts
// (30 minutes by default; set per class). In-app always; email too when SMTP is configured.
import { all, run } from "../lib/db.js";
import { config } from "../lib/config.js";
import { nowIso } from "../lib/util.js";
import { emailConfigured, notify, sendEmail } from "./notify.js";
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
    for (const s of await recipientsOf(a.id)) { await notify(s.id, "homework", `New ${a.category}: ${a.title}`, `Due ${dueText(a.due_at)}`, `/homework/${a.id}`, `asg:${a.id}`); sent++; }
  }
  return sent;
}
export const dueText = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: config.timezone });

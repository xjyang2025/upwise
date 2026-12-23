import nodemailer from "nodemailer";
import { all, insert, isSample, one, run } from "../lib/db.js";
import { config } from "../lib/config.js";
import { nowIso, uid } from "../lib/util.js";

/** In-app notification. dedupeKey prevents duplicates (e.g. one reminder per assignment per day). */
export async function notify(userId: string, type: string, title: string, body?: string | null, link?: string | null, dedupeKey?: string) {
  return (await run("INSERT INTO notifications (id, user_id, type, title, body, link, dedupe_key, created_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
    [uid("n_"), userId, type, title, body ?? null, link ?? null, dedupeKey ?? null, nowIso()])).changes === 1;
}

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;
/** The sample centre's people are made up, so nothing is ever emailed from it. */
export const emailConfigured = () => !!config.smtp.host && !isSample();
/** Guardian/parent email. Recorded in outbound_emails; sent only if SMTP is configured — never pretends. */
/** `storedBody` replaces the body in the outgoing-email log (e.g. to keep reset links out of it). */
export async function sendEmail(to: string, subject: string, body: string, related: string, createdBy: string | null, storedBody?: string) {
  const logBody = storedBody ?? body;
  const id = uid("em_");
  if (!emailConfigured()) {
    await insert("outbound_emails", { id, to_email: to, subject, body: logBody, status: "not_configured", error: isSample() ? "The sample never sends email." : "SMTP is not configured on this server.", related, created_by: createdBy, created_at: nowIso() });
    return { id, status: "not_configured" as const };
  }
  await insert("outbound_emails", { id, to_email: to, subject, body: logBody, status: "queued", related, created_by: createdBy, created_at: nowIso() });
  try {
    transport ??= nodemailer.createTransport({ host: config.smtp.host, port: config.smtp.port, secure: config.smtp.port === 465, auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined });
    await transport.sendMail({ from: config.smtp.from, to, subject, text: body });
    await run("UPDATE outbound_emails SET status='sent', sent_at=? WHERE id=?", [nowIso(), id]);
    return { id, status: "sent" as const };
  } catch (e: any) {
    await run("UPDATE outbound_emails SET status='failed', error=? WHERE id=?", [String(e?.message ?? e), id]);
    return { id, status: "failed" as const };
  }
}
/**
 * In-app notification, plus an email to the same person when email is set up on the server.
 * Until SMTP is configured, people only see it inside Upwise. The email goes once: only if the in-app one was new.
 */
export async function notifyAndEmail(userId: string, type: string, title: string, body: string | null, link: string, dedupeKey?: string) {
  const fresh = await notify(userId, type, title, body, link, dedupeKey);
  if (!fresh || !emailConfigured()) return fresh;
  const u = await one<{ email: string; status: string }>("SELECT email, status FROM users WHERE id=?", [userId]);
  if (u?.status === "active" && /@/.test(u.email ?? "") && !/@upwise\.demo$/i.test(u.email))
    void sendEmail(u.email, title, `${body ? `${body}\n\n` : ""}See it in Upwise${config.publicUrl ? `: ${config.publicUrl}${link}` : "."}`, `${type}:${link}`, null).catch(() => undefined);
  return fresh;
}
export const unreadCount = async (userId: string) => (await one<{ n: number }>("SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND read_at IS NULL", [userId]))!.n;

/**
 * Hand-ins are batched: one unread notification per teacher and assignment that counts up
 * ("3 new hand-ins: Unit 2 quiz") instead of one per student.
 */
export async function notifyHandIn(assignment: { id: string; title: string }, studentName: string, late: boolean) {
  const teachers = await all<{ id: string }>(`SELECT DISTINCT k.teacher_id id FROM assignment_classes ac JOIN classes k ON k.id=ac.class_id WHERE ac.assignment_id=? AND k.teacher_id IS NOT NULL`, [assignment.id]);
  const link = `/teach/assignments/${assignment.id}`;
  for (const t of teachers) {
    const open = await one<{ id: string; body: string | null; title: string }>("SELECT id, body, title FROM notifications WHERE user_id=? AND type='handin' AND link=? AND read_at IS NULL", [t.id, link]);
    if (open) {
      const first = open.title.match(/^(.+) handed in: /)?.[1];
      const n = (Number(open.title.match(/^(\d+) new/)?.[1]) || 1) + 1;
      const names = [studentName, ...(first ? [first] : String(open.body ?? "").replace(/ and \d+ more$/, "").split(", ").filter(Boolean))];
      await run("UPDATE notifications SET title=?, body=?, created_at=? WHERE id=?", [`${n} new hand-ins: ${assignment.title}`, names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${n - 3} more` : names.join(", "), nowIso(), open.id]);
    } else await notify(t.id, "handin", `${studentName} handed in: ${assignment.title}`, late ? "Late" : null, link);
  }
}

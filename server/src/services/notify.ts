import nodemailer from "nodemailer";
import { insert, one, run } from "../lib/db.js";
import { config } from "../lib/config.js";
import { nowIso, uid } from "../lib/util.js";

/** In-app notification. dedupeKey prevents duplicates (e.g. one reminder per assignment per day). */
export async function notify(userId: string, type: string, title: string, body?: string | null, link?: string | null, dedupeKey?: string) {
  try {
    await insert("notifications", { id: uid("n_"), user_id: userId, type, title, body: body ?? null, link: link ?? null, dedupe_key: dedupeKey ?? null, created_at: nowIso() });
    return true;
  } catch (e: any) {
    if (String(e?.message).includes("UNIQUE")) return false;
    throw e;
  }
}

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;
export const emailConfigured = () => !!config.smtp.host;
/** Guardian/parent email. Recorded in outbound_emails; sent only if SMTP is configured — never pretends. */
/** `storedBody` replaces the body in the outgoing-email log (e.g. to keep reset links out of it). */
export async function sendEmail(to: string, subject: string, body: string, related: string, createdBy: string | null, storedBody?: string) {
  const logBody = storedBody ?? body;
  const id = uid("em_");
  if (!emailConfigured()) {
    await insert("outbound_emails", { id, to_email: to, subject, body: logBody, status: "not_configured", error: "SMTP is not configured on this server.", related, created_by: createdBy, created_at: nowIso() });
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
export const unreadCount = async (userId: string) => (await one<{ n: number }>("SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND read_at IS NULL", [userId]))!.n;

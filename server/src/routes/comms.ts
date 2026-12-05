// Notifications, announcements (class or centre-wide, optional guardian email), direct messages.
import { Router } from "express";
import { z } from "zod";
import { h, parse } from "../lib/http.js";
import { all, insert, one, run, tx } from "../lib/db.js";
import { badRequest, forbidden, notFound, nowIso, uid } from "../lib/util.js";
import { staffClassIds, studentClassIds, teachesClass } from "../lib/access.js";
import { notify, sendEmail, unreadCount, emailConfigured } from "../services/notify.js";
import { audit } from "../lib/audit.js";

export const comms = Router();

comms.get("/notifications", h((req) => ({
  unread: unreadCount(req.user!.id),
  items: all<any>("SELECT id, type, title, body, link, read_at, created_at FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 60", [req.user!.id]),
})));
comms.post("/notifications/read", h((req) => {
  const b = parse(z.object({ ids: z.array(z.string()).optional() }), req.body ?? {});
  if (b.ids?.length) run(`UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL AND id IN (${b.ids.map(() => "?").join(",")})`, [nowIso(), req.user!.id, ...b.ids]);
  else run("UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL", [nowIso(), req.user!.id]);
  return { unread: unreadCount(req.user!.id) };
}));

// ───────────────────────── announcements
const visibleClassIds = (u: any) => (u.role === "student" ? studentClassIds(u.id) : staffClassIds(u));
comms.get("/announcements", h((req) => {
  const cls = visibleClassIds(req.user!);
  return all<any>(`SELECT a.*, u.name author, k.name class_name FROM announcements a JOIN users u ON u.id=a.author_id LEFT JOIN classes k ON k.id=a.class_id
    WHERE a.class_id IS NULL OR a.class_id IN (${cls.map(() => "?").join(",") || "''"}) ORDER BY a.pinned DESC, a.created_at DESC LIMIT 100`, cls);
}));
comms.post("/announcements", h(async (req) => {
  const u = req.user!;
  if (u.role === "student") throw forbidden();
  const b = parse(z.object({ class_id: z.string().nullable().optional(), title: z.string().trim().min(1).max(160), body: z.string().trim().min(1).max(5000), pinned: z.boolean().optional(), notify_guardians: z.boolean().optional() }), req.body);
  if (b.class_id ? !teachesClass(u, b.class_id) : u.role !== "admin") throw forbidden("Only administrators can post centre-wide announcements.");
  const id = uid("an_");
  insert("announcements", { id, class_id: b.class_id ?? null, author_id: u.id, title: b.title, body: b.body, pinned: !!b.pinned, notify_guardians: !!b.notify_guardians, created_at: nowIso() });
  const students = b.class_id ? all<any>("SELECT e.student_id id FROM enrolments e WHERE e.class_id=? AND e.status='active'", [b.class_id]) : all<any>("SELECT id FROM users WHERE role IN ('student','teacher') AND status='active' AND id != ?", [u.id]);
  for (const s of students) notify(s.id, "announcement", b.title, b.body.slice(0, 200), "/announcements", `an:${id}`);
  let emails = { sent: 0, not_configured: 0, failed: 0 };
  if (b.notify_guardians) {
    const ids = students.map((s) => s.id);
    const guardians = ids.length ? all<any>(`SELECT guardian_email FROM student_profiles WHERE guardian_email IS NOT NULL AND guardian_email != '' AND user_id IN (${ids.map(() => "?").join(",")})`, ids) : [];
    for (const g of guardians) { const r = await sendEmail(g.guardian_email, b.title, b.body, `announcement:${id}`, u.id); emails[r.status === "sent" ? "sent" : r.status === "failed" ? "failed" : "not_configured"]++; }
  }
  audit(req, "announcement.create", "announcement", id, { class: b.class_id, guardians: b.notify_guardians });
  return { id, notified: students.length, emails, email_configured: emailConfigured() };
}));
comms.delete("/announcements/:id", h((req) => {
  const a = one<any>("SELECT * FROM announcements WHERE id=?", [req.params.id]);
  if (!a) throw notFound();
  if (!(req.user!.role === "admin" || a.author_id === req.user!.id)) throw forbidden();
  run("DELETE FROM announcements WHERE id=?", [a.id]);
  return { ok: true };
}));

// ───────────────────────── messages
/** Who a user may message: students ↔ their teachers and admins; staff ↔ anyone in their classes and other staff. */
function canMessage(u: any, otherId: string) {
  const o = one<any>("SELECT id, role, status FROM users WHERE id=?", [otherId]);
  if (!o || o.status !== "active" || o.id === u.id) return false;
  if (u.role === "admin" || o.role === "admin") return true;
  if (u.role === "student") return o.role === "teacher" && !!one("SELECT 1 FROM enrolments e JOIN classes k ON k.id=e.class_id WHERE e.student_id=? AND k.teacher_id=? AND e.status='active'", [u.id, o.id]);
  if (o.role === "teacher") return true;
  return !!one("SELECT 1 FROM enrolments e JOIN classes k ON k.id=e.class_id WHERE e.student_id=? AND k.teacher_id=?", [o.id, u.id]);
}
comms.get("/contacts", h((req) => {
  const u = req.user!;
  const cand = u.role === "student"
    ? all<any>("SELECT DISTINCT u.id, u.name, u.role FROM enrolments e JOIN classes k ON k.id=e.class_id JOIN users u ON u.id=k.teacher_id WHERE e.student_id=? AND e.status='active' UNION SELECT id, name, role FROM users WHERE role='admin' AND status='active'", [u.id])
    : all<any>(`SELECT DISTINCT u.id, u.name, u.role FROM users u WHERE u.status='active' AND u.id != ? AND (u.role != 'student' OR ?='admin' OR u.id IN (SELECT e.student_id FROM enrolments e JOIN classes k ON k.id=e.class_id WHERE k.teacher_id=?)) ORDER BY u.role, u.name`, [u.id, u.role, u.id]);
  return cand;
}));
comms.get("/threads", h((req) => all<any>(`SELECT t.id, t.subject, t.updated_at, p.last_read_at,
  (SELECT body FROM messages m WHERE m.thread_id=t.id ORDER BY created_at DESC LIMIT 1) last_body,
  (SELECT GROUP_CONCAT(u.name, ', ') FROM thread_participants tp JOIN users u ON u.id=tp.user_id WHERE tp.thread_id=t.id AND tp.user_id != ?) others,
  (SELECT COUNT(*) FROM messages m WHERE m.thread_id=t.id AND m.sender_id != ? AND (p.last_read_at IS NULL OR m.created_at > p.last_read_at)) unread
  FROM threads t JOIN thread_participants p ON p.thread_id=t.id AND p.user_id=? ORDER BY t.updated_at DESC`, [req.user!.id, req.user!.id, req.user!.id])));
comms.post("/threads", h((req) => {
  const u = req.user!;
  const b = parse(z.object({ to: z.array(z.string()).min(1).max(30), subject: z.string().trim().min(1).max(160), body: z.string().trim().min(1).max(5000) }), req.body);
  for (const id of b.to) if (!canMessage(u, id)) throw badRequest("You can't message one of those people.");
  const id = uid("th_");
  tx(() => {
    insert("threads", { id, subject: b.subject, created_by: u.id, created_at: nowIso(), updated_at: nowIso() });
    for (const p of [u.id, ...b.to]) insert("thread_participants", { thread_id: id, user_id: p, last_read_at: p === u.id ? nowIso() : null });
    insert("messages", { id: uid("ms_"), thread_id: id, sender_id: u.id, body: b.body, created_at: nowIso() });
  });
  for (const p of b.to) notify(p, "message", `Message from ${u.name}`, b.subject, `/messages/${id}`);
  return { id };
}));
comms.get("/threads/:id", h((req) => {
  const p = one<any>("SELECT * FROM thread_participants WHERE thread_id=? AND user_id=?", [req.params.id, req.user!.id]);
  if (!p) throw notFound();
  run("UPDATE thread_participants SET last_read_at=? WHERE thread_id=? AND user_id=?", [nowIso(), req.params.id, req.user!.id]);
  return {
    ...one<any>("SELECT * FROM threads WHERE id=?", [req.params.id]),
    participants: all<any>("SELECT u.id, u.name, u.role FROM thread_participants tp JOIN users u ON u.id=tp.user_id WHERE tp.thread_id=?", [req.params.id]),
    messages: all<any>("SELECT m.id, m.body, m.created_at, m.sender_id, u.name sender FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.thread_id=? ORDER BY m.created_at", [req.params.id]),
  };
}));
comms.post("/threads/:id/messages", h((req) => {
  if (!one("SELECT 1 FROM thread_participants WHERE thread_id=? AND user_id=?", [req.params.id, req.user!.id])) throw notFound();
  const b = parse(z.object({ body: z.string().trim().min(1).max(5000) }), req.body);
  const id = uid("ms_");
  tx(() => {
    insert("messages", { id, thread_id: req.params.id, sender_id: req.user!.id, body: b.body, created_at: nowIso() });
    run("UPDATE threads SET updated_at=? WHERE id=?", [nowIso(), req.params.id]);
    run("UPDATE thread_participants SET last_read_at=? WHERE thread_id=? AND user_id=?", [nowIso(), req.params.id, req.user!.id]);
  });
  for (const p of all<any>("SELECT user_id FROM thread_participants WHERE thread_id=? AND user_id != ?", [req.params.id, req.user!.id]))
    notify(p.user_id, "message", `New message from ${req.user!.name}`, b.body.slice(0, 120), `/messages/${req.params.id}`);
  return { id };
}));

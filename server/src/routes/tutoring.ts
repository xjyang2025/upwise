// What a private tutor needs day to day: adding their own students, booking lessons with no fixed week, moving them,
// writing up what happened, and sending parents a progress report.
import { Router } from "express";
import crypto from "node:crypto";
import { z } from "zod";
import { h, parse, zDate } from "../lib/http.js";
import { all, insert, one, run, tx, update } from "../lib/db.js";
import { hashPassword, requireRole } from "../lib/auth.js";
import { badRequest, conflict, forbidden, notFound, nowIso, parseJson, uid } from "../lib/util.js";
import { canViewStudent, isStaff, staffClassIds, studentClassIds, teachesClass, teachesCourse } from "../lib/access.js";
import { audit } from "../lib/audit.js";
import { config } from "../lib/config.js";
import { getSettings } from "../lib/settings.js";
import { emailConfigured, notify, sendEmail } from "../services/notify.js";
import { ensureStats } from "../services/rewards.js";
import { pausePet, petView, resumePet } from "../services/pets.js";
import { compile, draft, type ReportContent } from "../services/reports.js";
import { findConflicts, joinCode, lessonWhen, tellLessonMoved } from "./academics.js";

export const tutoring = Router();
/** Pages that work without signing in: a parent opening a shared report. */
export const shared = Router();
const staff = requireRole("teacher", "admin");
const zDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const zText = (n: number) => z.string().trim().max(n).nullable().optional().transform((v) => (v === undefined ? undefined : v || null));
/** Tutors run their own students and classes unless the administrator has kept that for themselves. */
async function mayManage(u: any) { if (u.role !== "admin" && !(await getSettings()).centre.tutorsManage) throw forbidden("Your administrator adds students and classes here."); }

// ───────────────────────── students
const Guardian = { year_level: zText(40), guardian_name: zText(80), guardian_email: z.string().trim().email("Enter a valid email address.").nullable().optional().or(z.literal("").transform(() => null)), guardian_phone: zText(40) };
tutoring.get("/teach/students", staff, h(async (req) => {
  const ids = await staffClassIds(req.user!), inK = ids.map(() => "?").join(",") || "''";
  const rows = await all<any>(`SELECT u.id, u.name, u.email, p.year_level, p.guardian_name, p.guardian_email, p.guardian_phone FROM users u LEFT JOIN student_profiles p ON p.user_id=u.id
    WHERE u.status='active' AND u.id IN (SELECT student_id FROM enrolments WHERE status='active' AND class_id IN (${inK})) ORDER BY u.name`, ids);
  if (!rows.length) return [];
  const inS = rows.map(() => "?").join(","), S = rows.map((r) => r.id);
  const [cls, avg, att, next, rep] = await Promise.all([
    all<any>(`SELECT e.student_id, k.id, k.name, k.format, c.colour FROM enrolments e JOIN classes k ON k.id=e.class_id JOIN courses c ON c.id=k.course_id WHERE e.status='active' AND k.id IN (${inK}) AND e.student_id IN (${inS}) ORDER BY k.name`, [...ids, ...S]),
    all<any>(`SELECT s.student_id, AVG(s.score*100.0/NULLIF(s.max_score,0)) v FROM submissions s WHERE s.status='released' AND s.student_id IN (${inS}) AND EXISTS (SELECT 1 FROM assignment_classes ac WHERE ac.assignment_id=s.assignment_id AND ac.class_id IN (${inK})) GROUP BY s.student_id`, [...S, ...ids]),
    all<any>(`SELECT a.student_id, SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END)*100.0/COUNT(*) v FROM attendance a JOIN lessons l ON l.id=a.lesson_id WHERE l.class_id IN (${inK}) AND a.student_id IN (${inS}) GROUP BY a.student_id`, [...ids, ...S]),
    all<any>(`SELECT e.student_id, MIN(l.starts_at) v FROM enrolments e JOIN lessons l ON l.class_id=e.class_id WHERE e.status='active' AND l.status='scheduled' AND l.starts_at > ? AND l.class_id IN (${inK}) AND e.student_id IN (${inS}) GROUP BY e.student_id`, [nowIso(), ...ids, ...S]),
    all<any>(`SELECT student_id, MAX(created_at) v FROM reports WHERE student_id IN (${inS}) GROUP BY student_id`, S),
  ]);
  const pick = (l: any[], id: string) => l.find((x) => x.student_id === id)?.v ?? null, r = (v: any) => (v === null ? null : Math.round(v));
  return rows.map((s) => ({ ...s, classes: cls.filter((c) => c.student_id === s.id), average: r(pick(avg, s.id)), attendance: r(pick(att, s.id)), next_lesson_at: pick(next, s.id), last_report_at: pick(rep, s.id) }));
}));
/** Add a student: into a class that exists, or as a one-to-one student with their own class and no fixed week. */
tutoring.post("/teach/students", staff, h(async (req) => {
  const u = req.user!; await mayManage(u);
  const b = parse(z.object({ name: z.string().trim().min(2, "Enter the student's name.").max(80), email: z.string().trim().toLowerCase().email("Enter a valid email address."), ...Guardian,
    class_id: z.string().optional(), solo: z.object({ course_id: z.string().optional(), subject: z.string().trim().min(2).max(60).optional(), duration_min: z.number().int().min(15).max(480).default(60), room: zText(120), link_url: z.string().trim().regex(/^https?:\/\/\S+$/i, "Links must start with http:// or https://").nullable().optional() }).optional() }), req.body);
  if (!b.class_id && !b.solo) throw badRequest("Choose a class, or teach them one-to-one.");
  if (b.class_id && !await teachesClass(u, b.class_id)) throw forbidden();
  if (await one("SELECT 1 FROM users WHERE lower(email)=?", [b.email])) throw conflict("That email already has an account. Share the class's join code with them instead.");
  if (b.solo?.course_id && !await teachesCourse(u, b.solo.course_id)) throw forbidden("Choose a course you teach.");
  if (b.solo && !b.solo.course_id && !b.solo.subject) throw badRequest("Choose a subject.");
  const pw = `Up${crypto.randomInt(100000, 999999)}${"abcdefghjkmnpqrstuvwxyz"[crypto.randomInt(0, 23)]}!`, hash = await hashPassword(pw), id = uid("u_");
  let classId = b.class_id ?? "";
  await tx(async () => {
    await insert("users", { id, email: b.email, name: b.name, role: "student", password_hash: hash, status: "active", must_change_password: 1, created_at: nowIso() });
    await insert("student_profiles", { user_id: id, year_level: b.year_level ?? null, guardian_name: b.guardian_name ?? null, guardian_email: b.guardian_email ?? null, guardian_phone: b.guardian_phone ?? null });
    await ensureStats(id);
    if (b.solo) {
      const courseId = b.solo.course_id ?? await makeCourse(b.solo.subject!), c = (await one<any>("SELECT * FROM courses WHERE id=?", [courseId]))!;
      classId = await makeClass({ course_id: courseId, name: `${b.name} · ${c.subject}`, teacher_id: u.id, format: "solo", duration_min: b.solo.duration_min, room: b.solo.room ?? null, link_url: b.solo.link_url ?? null }, c.code);
    }
    await insert("enrolments", { id: uid("en_"), class_id: classId, student_id: id, start_date: nowIso().slice(0, 10) });
  });
  await audit(req, "user.create", "user", id, { role: "student", class: classId });
  return { id, class_id: classId, temp_password: pw };
}));
async function makeCourse(subject: string) {
  const base = subject.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 4).toUpperCase() || "UP";
  let code = base; while (await one("SELECT 1 FROM courses WHERE code=?", [code])) code = `${base}-${crypto.randomInt(10, 9999)}`;
  const id = uid("c_"), tones = ["lilac", "info", "success", "warn", "primary"];
  const n = (await one<any>("SELECT COUNT(*) n FROM courses"))!.n;
  await insert("courses", { id, code, name: subject, subject, colour: tones[n % tones.length], icon: "book", grading_json: JSON.stringify({ homework: 40, quiz: 20, exam: 30, essay: 10 }), created_at: nowIso() });
  return id;
}
async function makeClass(row: Record<string, unknown>, code: string) {
  const id = uid("k_"); let jc = joinCode(code); while (await one("SELECT 1 FROM classes WHERE join_code=?", [jc])) jc = joinCode(code);
  await insert("classes", { id, ...row, join_code: jc, fee_cents: 0, alert_min: 30, created_at: nowIso() });
  return id;
}
/** A tutor's own group class. Lessons are booked one by one, or from a repeat on the class page. */
tutoring.post("/teach/classes", staff, h(async (req) => {
  const u = req.user!; await mayManage(u);
  const b = parse(z.object({ name: z.string().trim().min(1, "Give the class a name.").max(80), course_id: z.string().optional(), subject: z.string().trim().min(2).max(60).optional(), duration_min: z.number().int().min(15).max(480).default(60), room: zText(120), format: z.enum(["solo", "group"]).default("group") }), req.body);
  if (b.course_id && !await teachesCourse(u, b.course_id)) throw forbidden("Choose a course you teach.");
  if (!b.course_id && !b.subject) throw badRequest("Choose a subject.");
  const id = await tx(async () => { const cid = b.course_id ?? await makeCourse(b.subject!); const c = (await one<any>("SELECT code FROM courses WHERE id=?", [cid]))!; return makeClass({ course_id: cid, name: b.name, teacher_id: u.id, format: b.format, duration_min: b.duration_min, room: b.room ?? null }, c.code); });
  await audit(req, "class.create", "class", id, b);
  return { id };
}));
tutoring.patch("/teach/students/:id", staff, h(async (req) => {
  if (!await canViewStudent(req.user!, req.params.id)) throw notFound("Student not found.");
  const b = parse(z.object(Guardian), req.body);
  await run("INSERT INTO student_profiles (user_id) VALUES (?) ON CONFLICT DO NOTHING", [req.params.id]);
  await update("student_profiles", req.params.id, Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined)), "user_id");
  await audit(req, "student.contact", "user", req.params.id, { fields: Object.keys(b) });
  return { ok: true };
}));
tutoring.post("/teach/students/:id/pet-break", staff, h(async (req) => {
  if (!await canViewStudent(req.user!, req.params.id)) throw notFound("Student not found.");
  const { days } = parse(z.object({ days: z.number().int().min(0).max(60) }), req.body);
  if (days) { await pausePet(req.params.id, days, "staff"); await notify(req.params.id, "pet", "Your tutor gave your pet a break", null, "/pet"); } else await resumePet(req.params.id);
  return { pet: await petView(req.params.id) };
}));

// ───────────────────────── booking lessons
/** Several lessons in one go, each at its own time. Clashes are reported first and saved only with `force`. */
tutoring.post("/classes/:id/lessons/book", staff, h(async (req) => {
  const k = await one<any>("SELECT * FROM classes WHERE id=?", [req.params.id]);
  if (!k || !await teachesClass(req.user!, k.id)) throw forbidden();
  const b = parse(z.object({ slots: z.array(z.object({ starts_at: zDate, duration_min: z.number().int().min(10).max(600) })).min(1).max(40), title: z.string().trim().max(120).optional(), topic_id: z.string().nullable().optional(), room: zText(120), link_url: z.string().trim().max(500).regex(/^https?:\/\/\S+$/i, "Links must start with http:// or https://").nullable().optional(), force: z.boolean().optional() }), req.body);
  const slots = b.slots.map((s) => ({ start: new Date(s.starts_at), end: new Date(Date.parse(s.starts_at) + s.duration_min * 60_000) })).sort((x, y) => +x.start - +y.start);
  const clash: string[] = [];
  for (const [i, s] of slots.entries()) {
    for (const c of await findConflicts(k.teacher_id, b.room ?? k.room, s.start.toISOString(), s.end.toISOString(), null)) clash.push(`${lessonWhen(s.start.toISOString())}: ${c}`);
    if (i && slots[i - 1].end > s.start) clash.push(`${lessonWhen(s.start.toISOString())}: overlaps the lesson before it.`);
  }
  if (clash.length && !b.force) throw conflict("Some of these times clash.", { conflicts: clash });
  const n = Number((await one<any>("SELECT COUNT(*) n FROM lessons WHERE class_id=?", [k.id]))!.n), ids: string[] = [];
  await tx(async () => { for (const [i, s] of slots.entries()) { const id = uid("l_"); ids.push(id); await insert("lessons", { id, class_id: k.id, topic_id: b.topic_id ?? null, title: b.title || `Lesson ${n + i + 1}`, starts_at: s.start.toISOString(), ends_at: s.end.toISOString(), room: b.room ?? k.room, link_url: b.link_url ?? k.link_url ?? null, status: "scheduled" }); } });
  const future = slots.filter((s) => s.end > new Date());
  if (future.length) for (const s of await all<any>("SELECT student_id FROM enrolments WHERE class_id=? AND status='active'", [k.id]))
    await notify(s.student_id, "lesson", future.length === 1 ? `Lesson booked: ${lessonWhen(future[0].start.toISOString())}` : `${future.length} lessons booked: ${k.name}`, future.length === 1 ? k.name : future.slice(0, 4).map((x) => lessonWhen(x.start.toISOString())).join(" · "), "/calendar");
  await audit(req, "lesson.book", "class", k.id, { count: ids.length });
  return { ids };
}));

// ───────────────────────── asking for another time
tutoring.post("/lessons/:id/reschedule", requireRole("student"), h(async (req) => {
  const u = req.user!, l = await one<any>("SELECT l.*, k.teacher_id, k.name class_name FROM lessons l JOIN classes k ON k.id=l.class_id WHERE l.id=?", [req.params.id]);
  if (!l || !(await studentClassIds(u.id)).includes(l.class_id)) throw notFound("Lesson not found.");
  if (l.status !== "scheduled" || Date.parse(l.starts_at) < Date.now()) throw badRequest("Only upcoming lessons can be moved.");
  const b = parse(z.object({ reason: zText(300), options: z.array(zDate).max(3) }), req.body);
  if (b.options.some((o) => Date.parse(o) < Date.now())) throw badRequest("Suggest times in the future.");
  if (await one("SELECT 1 FROM reschedule_requests WHERE lesson_id=? AND student_id=? AND status='open'", [l.id, u.id])) throw conflict("You've already asked about this lesson.");
  const id = uid("rq_");
  await insert("reschedule_requests", { id, lesson_id: l.id, student_id: u.id, reason: b.reason ?? null, options_json: JSON.stringify(b.options.map((o) => new Date(o).toISOString()).sort()), created_at: nowIso() });
  if (l.teacher_id) await notify(l.teacher_id, "lesson", `${u.name} asked to move a lesson`, `${l.class_name} · ${lessonWhen(l.starts_at)}`, `/teach/lessons/${l.id}`);
  return { id };
}));
tutoring.delete("/reschedule/:id", requireRole("student"), h(async (req) => {
  await run("UPDATE reschedule_requests SET status='withdrawn', decided_at=? WHERE id=? AND student_id=? AND status='open'", [nowIso(), req.params.id, req.user!.id]);
  return { ok: true };
}));
tutoring.post("/reschedule/:id/decide", staff, h(async (req) => {
  const r = await one<any>("SELECT r.*, l.class_id, l.title, l.starts_at, l.ends_at, l.room, l.series_at, k.teacher_id FROM reschedule_requests r JOIN lessons l ON l.id=r.lesson_id JOIN classes k ON k.id=l.class_id WHERE r.id=?", [req.params.id]);
  if (!r || !await teachesClass(req.user!, r.class_id)) throw notFound();
  if (r.status !== "open") throw conflict("This request has already been answered.");
  const b = parse(z.object({ starts_at: zDate.nullable(), reply: zText(300), force: z.boolean().optional() }), req.body);
  if (b.starts_at) {
    const start = new Date(b.starts_at), end = new Date(+start + Date.parse(r.ends_at) - Date.parse(r.starts_at));
    const cs = await findConflicts(r.teacher_id, r.room, start.toISOString(), end.toISOString(), r.lesson_id);
    if (cs.length && !b.force) throw conflict("The new time clashes with another booking.", { conflicts: cs });
    await update("lessons", r.lesson_id, { starts_at: start.toISOString(), ends_at: end.toISOString(), reminded_at: null, series_at: r.series_at ?? r.starts_at });
    await tellLessonMoved(r, start.toISOString(), req.user!.id);
  } else await notify(r.student_id, "lesson", `Your tutor can't move this lesson: ${r.title}`, b.reply ?? lessonWhen(r.starts_at), "/calendar");
  await update("reschedule_requests", r.id, { status: b.starts_at ? "accepted" : "declined", reply: b.reply ?? null, decided_by: req.user!.id, decided_at: nowIso() });
  await audit(req, "lesson.reschedule", "lesson", r.lesson_id, { accepted: !!b.starts_at });
  return { ok: true };
}));

// ───────────────────────── lesson write-up
tutoring.put("/lessons/:id/writeup", staff, h(async (req) => {
  const l = await one<any>("SELECT * FROM lessons WHERE id=?", [req.params.id]);
  if (!l || !await teachesClass(req.user!, l.class_id)) throw forbidden();
  const b = parse(z.object({ recap: zText(3000), notes: zText(5000), students: z.array(z.object({ student_id: z.string(), effort: z.number().int().min(1).max(5).nullable().optional(), went_well: zText(600), next_step: zText(600), private_note: zText(1000) })).max(100).optional() }), req.body);
  const roster = new Set((await all<any>("SELECT student_id FROM enrolments WHERE class_id=?", [l.class_id])).map((r) => r.student_id));
  if (b.students?.some((s) => !roster.has(s.student_id))) throw badRequest("A student in this list isn't enrolled in the class.");
  const told: string[] = [];
  await tx(async () => {
    await update("lessons", l.id, { ...(b.recap !== undefined ? { recap: b.recap } : {}), ...(b.notes !== undefined ? { notes: b.notes } : {}) });
    for (const s of b.students ?? []) {
      const old = await one<any>("SELECT * FROM lesson_feedback WHERE lesson_id=? AND student_id=?", [l.id, s.student_id]);
      const empty = !s.effort && !s.went_well && !s.next_step && !s.private_note;
      if (empty) { if (old) await run("DELETE FROM lesson_feedback WHERE lesson_id=? AND student_id=?", [l.id, s.student_id]); continue; }
      await run(`INSERT INTO lesson_feedback (lesson_id, student_id, effort, went_well, next_step, private_note, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?)
        ON CONFLICT(lesson_id, student_id) DO UPDATE SET effort=excluded.effort, went_well=excluded.went_well, next_step=excluded.next_step, private_note=excluded.private_note, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
        [l.id, s.student_id, s.effort ?? null, s.went_well ?? null, s.next_step ?? null, s.private_note ?? null, req.user!.id, nowIso()]);
      if ((s.went_well || s.next_step) && !old?.went_well && !old?.next_step) told.push(s.student_id);
    }
  });
  for (const id of told) await notify(id, "lesson", `Feedback from your lesson: ${l.title}`, null, "/calendar", `lfb:${l.id}`);
  return { ok: true };
}));

// ───────────────────────── progress reports
const zContent = z.object({ summary: z.string().max(4000), strengths: z.array(z.string().max(400)).max(12), improve: z.array(z.string().max(400)).max(12), next_steps: z.array(z.string().max(400)).max(12), message: z.string().max(4000),
  show: z.object({ attendance: z.boolean(), homework: z.boolean(), results: z.boolean(), topics: z.boolean(), practice: z.boolean(), lessons: z.boolean() }) });
const shareUrl = (t: string) => `${config.publicUrl}/r/${t}`;
async function reportFor(req: any) {
  const r = await one<any>("SELECT r.*, u.name student_name, a.name author_name FROM reports r JOIN users u ON u.id=r.student_id JOIN users a ON a.id=r.author_id WHERE r.id=?", [req.params.id]);
  if (!r || !(req.user.role === "admin" || r.author_id === req.user.id)) throw notFound("Report not found.");
  return r;
}
const live = (r: any) => !!r.share_token && (!r.share_until || r.share_until > nowIso());
const view = (r: any) => ({ id: r.id, student_id: r.student_id, student_name: r.student_name, author_name: r.author_name, title: r.title, period_from: r.period_from, period_to: r.period_to, lang: r.lang, data: JSON.parse(r.data_json), content: JSON.parse(r.content_json) as ReportContent,
  share: live(r) ? { path: `/r/${r.share_token}`, url: config.publicUrl ? shareUrl(r.share_token) : null, until: r.share_until } : null, views: r.views, last_viewed_at: r.last_viewed_at, emailed_to: r.emailed_to, emailed_at: r.emailed_at, created_at: r.created_at, updated_at: r.updated_at });

async function gather(req: any, b: { student_id: string; from: string; to: string; class_ids?: string[] }) {
  if (!await canViewStudent(req.user, b.student_id)) throw notFound("Student not found.");
  if (b.to < b.from) throw badRequest("The end date is before the start date.");
  if (Date.parse(b.to) - Date.parse(b.from) > 400 * 864e5) throw badRequest("Choose a period of up to 13 months.");
  // Only this tutor's own classes with the student, including ones the student has since left.
  const mine = await staffClassIds(req.user), theirs = (await all<any>("SELECT class_id FROM enrolments WHERE student_id=?", [b.student_id])).map((x) => x.class_id).filter((x) => mine.includes(x));
  const ids = b.class_ids?.length ? theirs.filter((x) => b.class_ids!.includes(x)) : theirs;
  if (!ids.length) throw badRequest("Choose at least one class.");
  return { ids, data: await compile(b.student_id, ids, b.from, b.to, req.user.name, (await getSettings()).centre.name) };
}
tutoring.get("/reports", staff, h(async (req) => {
  const q = parse(z.object({ student_id: z.string().optional() }), req.query), u = req.user!;
  return (await all<any>(`SELECT r.id, r.title, r.student_id, u.name student_name, r.period_from, r.period_to, r.lang, r.share_token, r.share_until, r.views, r.last_viewed_at, r.emailed_to, r.emailed_at, r.created_at, r.updated_at FROM reports r JOIN users u ON u.id=r.student_id
    WHERE (r.author_id=? OR ?='admin') ${q.student_id ? "AND r.student_id=?" : ""} ORDER BY r.updated_at DESC LIMIT 200`, [u.id, u.role, ...(q.student_id ? [q.student_id] : [])])).map(({ share_token, share_until, ...r }) => ({ ...r, shared: live({ share_token, share_until }) }));
}));
tutoring.post("/reports", staff, h(async (req) => {
  const b = parse(z.object({ student_id: z.string(), from: zDay, to: zDay, class_ids: z.array(z.string()).optional(), lang: z.enum(["en", "zh"]).default("en"), title: z.string().trim().max(120).optional() }), req.body);
  const { ids, data } = await gather(req, b), id = uid("rp_"), now = nowIso();
  await insert("reports", { id, student_id: b.student_id, author_id: req.user!.id, title: b.title || (b.lang === "zh" ? "学习进度报告" : "Progress report"), period_from: b.from, period_to: b.to, lang: b.lang, class_ids_json: JSON.stringify(ids), data_json: JSON.stringify(data), content_json: JSON.stringify(draft(data, b.lang)), created_at: now, updated_at: now });
  await audit(req, "report.create", "report", id, { student: b.student_id, from: b.from, to: b.to });
  return { id };
}));
tutoring.get("/reports/:id", staff, h(async (req) => { const r = await reportFor(req); return { ...view(r), guardian: await one("SELECT guardian_name name, guardian_email email, guardian_phone phone FROM student_profiles WHERE user_id=?", [r.student_id]) ?? null, email_ready: emailConfigured() }; }));
tutoring.patch("/reports/:id", staff, h(async (req) => {
  const r = await reportFor(req), b = parse(z.object({ title: z.string().trim().min(1).max(120).optional(), content: zContent.optional() }), req.body);
  await update("reports", r.id, { ...(b.title ? { title: b.title } : {}), ...(b.content ? { content_json: JSON.stringify(b.content) } : {}), updated_at: nowIso() });
  return { ok: true };
}));
/** Gather the figures again, for new dates or another language. The tutor's own words stay unless they ask for a new draft. */
tutoring.post("/reports/:id/refresh", staff, h(async (req) => {
  const r = await reportFor(req), b = parse(z.object({ from: zDay.optional(), to: zDay.optional(), lang: z.enum(["en", "zh"]).optional(), redraft: z.boolean().default(false) }), req.body);
  const from = b.from ?? r.period_from, to = b.to ?? r.period_to, lang = b.lang ?? r.lang;
  const { data } = await gather(req, { student_id: r.student_id, from, to, class_ids: parseJson(r.class_ids_json, []) });
  await update("reports", r.id, { period_from: from, period_to: to, lang, data_json: JSON.stringify(data), ...(b.redraft ? { content_json: JSON.stringify(draft(data, lang)) } : {}), updated_at: nowIso() });
  return view(await reportFor(req));
}));
tutoring.delete("/reports/:id", staff, h(async (req) => { const r = await reportFor(req); await run("DELETE FROM reports WHERE id=?", [r.id]); await audit(req, "report.delete", "report", r.id); return { ok: true }; }));
const openShare = async (r: any, days: number | null) => {
  const token = live(r) ? r.share_token : crypto.randomBytes(18).toString("base64url");
  await update("reports", r.id, { share_token: token, share_until: days ? new Date(Date.now() + days * 864e5).toISOString() : null });
  return token as string;
};
tutoring.post("/reports/:id/share", staff, h(async (req) => {
  const r = await reportFor(req), b = parse(z.object({ days: z.number().int().min(1).max(365).nullable().default(90) }), req.body);
  await openShare(r, b.days); await audit(req, "report.share", "report", r.id, b);
  return view(await reportFor(req));
}));
tutoring.delete("/reports/:id/share", staff, h(async (req) => { const r = await reportFor(req); await update("reports", r.id, { share_token: null, share_until: null }); await audit(req, "report.unshare", "report", r.id); return view(await reportFor(req)); }));
tutoring.post("/reports/:id/email", staff, h(async (req) => {
  const r = await reportFor(req), b = parse(z.object({ to: z.string().trim().email("Enter a valid email address."), message: z.string().trim().max(2000).optional() }), req.body);
  if (!emailConfigured() || !config.publicUrl) throw badRequest("Email isn't set up on this site yet. Copy the link and send it yourself.");
  if (/@upwise\.demo$/i.test(b.to)) throw badRequest("Sample addresses can't receive email.");
  const token = await openShare(r, r.share_until || !r.share_token ? 90 : null), zh = r.lang === "zh";
  const m = await sendEmail(b.to, `${r.title}: ${r.student_name}`, `${b.message ? `${b.message}\n\n` : ""}${zh ? "查看报告" : "Open the report"}: ${shareUrl(token)}\n\n${req.user!.name}`, `report:${r.id}`, req.user!.id);
  if (m.status !== "sent") throw badRequest("The email couldn't be sent. Copy the link and send it yourself.");
  await update("reports", r.id, { emailed_to: b.to, emailed_at: nowIso() });
  return view(await reportFor(req));
}));
shared.get("/shared/reports/:token", h(async (req, res) => {
  res.setHeader("X-Robots-Tag", "noindex"); res.setHeader("Cache-Control", "no-store");
  const r = await one<any>("SELECT r.*, u.name student_name, a.name author_name FROM reports r JOIN users u ON u.id=r.student_id JOIN users a ON a.id=r.author_id WHERE r.share_token=?", [req.params.token]);
  if (!r || !live(r)) throw notFound("This report link has ended. Ask the tutor for a new one.");
  if (!req.user || !isStaff(req.user)) await run("UPDATE reports SET views=views+1, last_viewed_at=? WHERE id=?", [nowIso(), r.id]);
  const v = view(r);
  // Hidden sections stay on the server.
  const d = v.data, s = v.content.show;
  if (!s.results) d.results = []; if (!s.topics) d.topics = []; if (!s.lessons) d.lessons = []; if (!s.homework) d.homework = { set: 0, handed_in: 0, on_time: 0, late: 0, missing: [] };
  if (!s.attendance) d.attendance = { total: 0, present: 0, late: 0, excused: 0, absent: 0, rate: null }; if (!s.practice) d.practice = { sessions: 0, minutes: 0, average: null };
  delete d.student.id;
  return { title: v.title, period_from: v.period_from, period_to: v.period_to, lang: v.lang, student_name: v.student_name, author_name: v.author_name, data: d, content: v.content, updated_at: v.updated_at };
}));

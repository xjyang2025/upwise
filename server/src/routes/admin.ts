// Centre administration: users (CRUD, bulk import, roles, resets, disable), settings, reports, fees, audit log, AI status, jobs.
import { Router } from "express";
import { z } from "zod";
import crypto from "node:crypto";
import { h, parse } from "../lib/http.js";
import { all, insert, one, run, tx, update } from "../lib/db.js";
import { requireRole, hashPassword, passwordProblems } from "../lib/auth.js";
import { config } from "../lib/config.js";
import { addDays, badRequest, conflict, dayKey, dowOf, notFound, nowIso, parseJson, uid, mapAsync, forEachAsync, zonedTime } from "../lib/util.js";
import { audit } from "../lib/audit.js";
import { getSettings, saveSetting, DEFAULT_SETTINGS } from "../lib/settings.js";
import { aiStatus } from "../services/ai/index.js";
import { emailConfigured } from "../services/notify.js";
import { ensureStats } from "../services/rewards.js";
import { courseDeletion, deleteCourse, deleteUser, userDeletion } from "../services/deletion.js";
import { CATALOG } from "../services/catalog.js";
import { attendanceSummary } from "../services/progress.js";
import { MONTH_RE, monthlyStatements, paymentBoard, thisMonth } from "../services/fees.js";

export const admin = Router();
admin.use(requireRole("admin"));

const tempPassword = () => `Up${crypto.randomInt(100000, 999999)}${"abcdefghjkmnpqrstuvwxyz"[crypto.randomInt(0, 23)]}!`;

admin.get("/admin/overview", h(async () => {
  const n = async (sql: string, p: unknown[] = []) => (await one<{ n: number }>(sql, p))!.n;
  // "This week" is the calendar week (Monday to Sunday) in the centre's time zone, not the last 7 days.
  const today = dayKey(new Date(), config.timezone), monday = addDays(today, -dowOf(today));
  const weekStart = zonedTime(monday, "00:00", config.timezone).toISOString(), weekEnd = zonedTime(addDays(monday, 7), "00:00", config.timezone).toISOString();
  return {
    users: await all<any>("SELECT role, status, COUNT(*) n FROM users GROUP BY role, status"),
    // Everyone who teaches: teacher accounts plus administrators who have a class of their own.
    teaching: await n("SELECT COUNT(*) n FROM users u WHERE u.status='active' AND (u.role='teacher' OR (u.role='admin' AND EXISTS (SELECT 1 FROM classes k WHERE k.teacher_id=u.id AND k.archived=0)))"),
    teaching_admins: await n("SELECT COUNT(*) n FROM users u WHERE u.status='active' AND u.role='admin' AND EXISTS (SELECT 1 FROM classes k WHERE k.teacher_id=u.id AND k.archived=0)"),
    classes: await n("SELECT COUNT(*) n FROM classes WHERE archived=0"), courses: await n("SELECT COUNT(*) n FROM courses WHERE archived=0"),
    // Lessons of active (not archived) classes, the whole week including those still to come.
    lessons_week: await n("SELECT COUNT(*) n FROM lessons l JOIN classes k ON k.id=l.class_id WHERE k.archived=0 AND l.starts_at >= ? AND l.starts_at < ? AND l.status!='cancelled'", [weekStart, weekEnd]),
    submissions_week: await n("SELECT COUNT(*) n FROM submissions WHERE submitted_at >= ? AND submitted_at < ?", [weekStart, weekEnd]),
    awaiting_review: await n("SELECT COUNT(*) n FROM submissions WHERE status='needs_review'"),
    attendance_rate: await (async () => { const r = await one<any>("SELECT SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) p, COUNT(*) t FROM attendance a JOIN lessons l ON l.id=a.lesson_id JOIN classes k ON k.id=l.class_id WHERE k.archived=0 AND l.starts_at >= ?", [new Date(Date.now() - 30 * 864e5).toISOString()]); return r.t ? Math.round((r.p / r.t) * 100) : null; })(),
    unrecorded_attendance: await n("SELECT COUNT(*) n FROM lessons l JOIN classes k ON k.id=l.class_id WHERE k.archived=0 AND l.ends_at < ? AND l.status!='cancelled' AND l.attendance_recorded_at IS NULL AND l.starts_at > ?", [nowIso(), new Date(Date.now() - 14 * 864e5).toISOString()]),
    stale_drafts: await all<any>(`SELECT a.id, a.title, a.due_at, u.name owner FROM assignments a LEFT JOIN users u ON u.id=a.created_by WHERE a.status='draft' AND a.due_at < ? ORDER BY a.due_at LIMIT 10`, [new Date(Date.now() + 7 * 864e5).toISOString()]),
    // Failures older than a week have usually been dealt with (the file re-uploaded); the system status page still lists them.
    jobs: await all<any>("SELECT status, COUNT(*) n FROM jobs WHERE status <> 'failed' OR updated_at >= ? GROUP BY status", [new Date(Date.now() - 7 * 86_400_000).toISOString()]),
    ai: aiStatus(), email: emailConfigured(),
    recent_audit: await all<any>("SELECT a.action, a.entity_type, a.created_at, u.name actor FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id WHERE a.action<>'auth.login' ORDER BY a.created_at DESC LIMIT 10"),
  };
}));

// ───────────────────────── users
admin.get("/admin/users", h(async (req) => {
  const q = parse(z.object({ role: z.enum(["student", "teacher", "admin"]).optional(), q: z.string().optional(), status: z.string().optional() }), req.query);
  return await all<any>(`SELECT u.id, u.email, u.name, u.role, u.status, u.created_at, u.must_change_password, sp.year_level, sp.guardian_name, sp.guardian_email, sp.guardian_phone,
    (SELECT MAX(created_at) FROM sessions s WHERE s.user_id=u.id) last_login,
    (SELECT string_agg(k.name, ', ') FROM enrolments e JOIN classes k ON k.id=e.class_id WHERE e.student_id=u.id AND e.status='active') classes,
    (SELECT string_agg(k.name, ', ') FROM classes k WHERE k.teacher_id=u.id AND k.archived=0) teaching
    FROM users u LEFT JOIN student_profiles sp ON sp.user_id=u.id WHERE 1=1 ${q.role ? "AND u.role=?" : ""} ${q.status ? "AND u.status=?" : ""} ${q.q ? "AND (u.name ILIKE ? OR u.email ILIKE ?)" : ""} ORDER BY u.role, u.name`,
    [...(q.role ? [q.role] : []), ...(q.status ? [q.status] : []), ...(q.q ? [`%${q.q}%`, `%${q.q}%`] : [])]);
}));
const UserBody = z.object({
  name: z.string().trim().min(1).max(80), email: z.string().trim().toLowerCase().email(), role: z.enum(["student", "teacher", "admin"]), password: z.string().optional(),
  year_level: z.string().max(40).nullable().optional(), guardian_name: z.string().max(80).nullable().optional(), guardian_email: z.string().email().nullable().optional().or(z.literal("")), guardian_phone: z.string().max(40).nullable().optional(),
  class_ids: z.array(z.string()).optional(), subjects: z.string().max(200).nullable().optional(),
});
async function createUser(b: z.infer<typeof UserBody>, by: string) {
  if (await one("SELECT 1 FROM users WHERE lower(email) = lower(?)", [b.email])) throw conflict(`${b.email} already has an account.`);
  const pw = b.password || tempPassword();
  if (b.password) { const p = passwordProblems(b.password); if (p) throw badRequest(p); }
  const id = uid("u_");
  const hash = await hashPassword(pw);
  await tx(async () => {
    await insert("users", { id, email: b.email, name: b.name, role: b.role, password_hash: hash, status: "active", must_change_password: !b.password, created_at: nowIso() });
    if (b.role === "student") {
      await insert("student_profiles", { user_id: id, year_level: b.year_level ?? null, guardian_name: b.guardian_name ?? null, guardian_email: b.guardian_email || null, guardian_phone: b.guardian_phone ?? null });
      await ensureStats(id);
      for (const k of b.class_ids ?? []) if (await one("SELECT 1 FROM classes WHERE id=?", [k])) await insert("enrolments", { id: uid("en_"), class_id: k, student_id: id, start_date: nowIso().slice(0, 10) });
    }
    if (b.role === "teacher") await insert("teacher_profiles", { user_id: id, subjects: b.subjects ?? null });
  });
  return { id, temp_password: b.password ? null : pw };
}
admin.post("/admin/users", h(async (req) => {
  const b = parse(UserBody, req.body);
  const r = await createUser(b, req.user!.id);
  await audit(req, "user.create", "user", r.id, { email: b.email, role: b.role });
  return r;
}));
// CSV-style bulk import: rows of {name,email,role,...}. Validates all rows first; nothing is created if any row fails.
admin.post("/admin/users/import", h(async (req) => {
  const b = parse(z.object({ rows: z.array(z.record(z.string(), z.any())).min(1).max(500), dry_run: z.boolean().optional() }), req.body);
  const errors: { row: number; error: string }[] = [], valid: z.infer<typeof UserBody>[] = [];
  const seen = new Set<string>();
  await forEachAsync(b.rows, async (raw, i) => {
        const classes = raw.classes ? String(raw.classes).split(/[;|]/).map((s: string) => s.trim()).filter(Boolean) : [];
        const classIds = await mapAsync(classes, async (c: string) => (await one<any>("SELECT id FROM classes WHERE name=? OR join_code=?", [c, c.toUpperCase()]))?.id);
        const r = UserBody.safeParse({ ...raw, role: String(raw.role ?? "student").toLowerCase().trim(), class_ids: classIds.filter(Boolean), password: undefined, guardian_email: raw.guardian_email || null });
        if (!r.success) errors.push({ row: i + 1, error: `${r.error.issues[0].path.join(".")}: ${r.error.issues[0].message}` });
        else if (await one("SELECT 1 FROM users WHERE lower(email) = lower(?)", [r.data.email]) || seen.has(r.data.email)) errors.push({ row: i + 1, error: `${r.data.email} already exists` });
        else if (classIds.some((x: any) => !x)) errors.push({ row: i + 1, error: `Unknown class in "${raw.classes}"` });
        else { valid.push(r.data); seen.add(r.data.email); }
      });
  if (errors.length || b.dry_run) return { ok: !errors.length, errors, valid: valid.length, created: [] };
  const created = [];
  for (const v of valid) created.push({ email: v.email, ...(await createUser(v, req.user!.id)) });
  await audit(req, "user.bulk_import", "user", undefined, { count: created.length });
  return { ok: true, errors: [], valid: valid.length, created };
}));
admin.patch("/admin/users/:id", h(async (req) => {
  const u = await one<any>("SELECT * FROM users WHERE id=?", [req.params.id]);
  if (!u) throw notFound();
  const b = parse(UserBody.partial().omit({ password: true, class_ids: true }).extend({ status: z.enum(["active", "disabled"]).optional() }), req.body);
  if (u.id === req.user!.id && (b.status === "disabled" || (b.role && b.role !== "admin"))) throw badRequest("You can't disable your own account or remove your own admin role.");
  if (b.role && b.role !== u.role && await one("SELECT 1 FROM classes WHERE teacher_id=? AND archived=0", [u.id]) && b.role === "student") throw badRequest("Reassign this teacher's classes first.");
  if (b.email && b.email !== u.email && await one("SELECT 1 FROM users WHERE lower(email) = lower(?)", [b.email])) throw conflict("That email is already in use.");
  const { year_level, guardian_name, guardian_email, guardian_phone, subjects, ...userPatch } = b;
  await tx(async () => {
    await update("users", u.id, userPatch);
    if ((b.role ?? u.role) === "student") {
      await run("INSERT INTO student_profiles (user_id) VALUES (?) ON CONFLICT DO NOTHING", [u.id]); await ensureStats(u.id);
      const p: any = {}; if (year_level !== undefined) p.year_level = year_level; if (guardian_name !== undefined) p.guardian_name = guardian_name; if (guardian_email !== undefined) p.guardian_email = guardian_email || null; if (guardian_phone !== undefined) p.guardian_phone = guardian_phone;
      if (Object.keys(p).length) await update("student_profiles", u.id, p, "user_id");
    }
    if ((b.role ?? u.role) === "teacher") { await run("INSERT INTO teacher_profiles (user_id) VALUES (?) ON CONFLICT DO NOTHING", [u.id]); if (subjects !== undefined) await update("teacher_profiles", u.id, { subjects }, "user_id"); }
    if (b.status === "disabled") await run("DELETE FROM sessions WHERE user_id=?", [u.id]);
  });
  await audit(req, b.role && b.role !== u.role ? "user.role_change" : b.status ? `user.${b.status}` : "user.update", "user", u.id, { ...b, old_role: u.role });
  return { ok: true };
}));
admin.post("/admin/users/:id/reset-password", h(async (req) => {
  const u = await one<any>("SELECT * FROM users WHERE id=?", [req.params.id]);
  if (!u) throw notFound();
  const pw = tempPassword();
  await run("UPDATE users SET password_hash=?, must_change_password=1 WHERE id=?", [await hashPassword(pw), u.id]);
  await run("DELETE FROM sessions WHERE user_id=?", [u.id]);
  await audit(req, "user.reset_password", "user", u.id);
  return { temp_password: pw };
}));

// ───────────────────────── settings
// Deleting for good. The page first shows what would go; the name typed there must match before anything does.
const same = (typed: string, name: string) => typed.trim().replace(/\s+/g, " ").toLowerCase() === name.trim().replace(/\s+/g, " ").toLowerCase();
const userToDelete = async (req: any) => {
  const u = await one<any>("SELECT id, name, email, role, status FROM users WHERE id=?", [req.params.id]);
  if (!u) throw notFound();
  if (u.id === req.user!.id) throw badRequest("You can't delete your own account."); // so an administrator always remains
  return u;
};
admin.get("/admin/users/:id/deletion", h(async (req) => { const u = await userToDelete(req); return { name: u.name, role: u.role, currency: (await getSettings()).centre.currency, ...await userDeletion(u.id) }; }));
admin.post("/admin/users/:id/delete", h(async (req) => {
  const b = parse(z.object({ confirm: z.string(), to: z.string().optional() }), req.body);
  const u = await userToDelete(req);
  if (!same(b.confirm, u.name)) throw badRequest("Type the name exactly as shown to delete it.");
  const heir = b.to ?? req.user!.id;
  if (heir === u.id || !await one("SELECT 1 FROM users WHERE id=? AND role IN ('teacher','admin') AND status='active'", [heir])) throw badRequest("Choose an active tutor or administrator to take over.");
  const { lose } = await userDeletion(u.id);
  await tx(async () => {
    // Two administrators can't delete each other at the same moment: whoever comes second is gone already.
    await all("SELECT id FROM users WHERE role='admin' ORDER BY id FOR UPDATE");
    if (!await one("SELECT 1 FROM users WHERE id=? AND role='admin' AND status='active'", [req.user!.id])) throw conflict("Your account has changed. Please sign in again.");
    await deleteUser(u.id, heir);
    await audit(req, "user.delete", "user", u.id, { name: u.name, role: u.role, submissions: lose.submissions, payments: lose.payments, payments_cents: lose.payments_cents, taken_over_by: heir });
  });
  return { ok: true };
}));
const courseToDelete = async (req: any) => { const c = await one<any>("SELECT id, name, code FROM courses WHERE id=?", [req.params.id]); if (!c) throw notFound("Course not found."); return c; };
admin.get("/admin/courses/:id/deletion", h(async (req) => { const c = await courseToDelete(req); return { name: c.name, currency: (await getSettings()).centre.currency, ...await courseDeletion(c.id) }; }));
admin.post("/admin/courses/:id/delete", h(async (req) => {
  const b = parse(z.object({ confirm: z.string() }), req.body);
  const c = await courseToDelete(req);
  if (!same(b.confirm, c.name)) throw badRequest("Type the name exactly as shown to delete it.");
  const { lose } = await courseDeletion(c.id);
  await tx(async () => { await deleteCourse(c.id); await audit(req, "course.delete", "course", c.id, { name: c.name, code: c.code, ...lose }); });
  return { ok: true };
}));

admin.get("/admin/settings", h(async () => ({ settings: await getSettings(), defaults: DEFAULT_SETTINGS, catalog: CATALOG.map((i) => ({ code: i.code, name: i.name, category: i.category, price: i.price, level: i.level })), ai: aiStatus(), email: emailConfigured() })));
const SettingsBody = z.object({
  centre: z.object({ name: z.string().trim().min(1).max(80), tagline: z.string().max(120), currency: z.string().max(5), centreCode: z.union([z.literal(""), z.string().trim().min(4).max(20)]), allowStudentSignup: z.boolean(), allowTeacherSignup: z.boolean(), tutorsManage: z.boolean() }).partial().optional(),
  rewards: z.record(z.string(), z.any()).optional(),
  missions: z.array(z.object({ code: z.enum(["activity", "homework", "review", "care", "planner"]), label: z.string().max(80), target: z.number().int().min(1).max(50), xp: z.number().int().min(0).max(500), coins: z.number().int().min(0).max(500) })).max(6).optional(),
  pets: z.object({ allowBreedSwitch: z.boolean(), lockSpecies: z.boolean(), care: z.enum(["full", "gentle"]) }).partial().optional(),
  shop: z.object({ disabled: z.array(z.string()), priceOverrides: z.record(z.string(), z.number().int().min(0).max(100000)) }).partial().optional(),
  marking: z.object({ autoReleaseWhenNoReview: z.boolean(), fuzzySpelling: z.boolean(), defaultConfidenceThreshold: z.number().min(0.6).max(1) }).partial().optional(),
});
admin.put("/admin/settings", h(async (req) => {
  const b = parse(SettingsBody, req.body);
  if (b.rewards) for (const [k, v] of Object.entries(b.rewards)) {
    if (typeof v === "number" ? v < 0 || v > 10000 : typeof v !== "object" || Object.values(v as any).some((x: any) => typeof x !== "number" || x < 0 || x > 10000)) throw badRequest(`Invalid reward value for ${k}.`);
  }
  const known = new Set(CATALOG.map((i) => i.code)), stored = (await getSettings()).shop.priceOverrides;
  // Prices saved for items that have since been retired are dropped rather than blocking the page.
  if (b.shop?.priceOverrides) b.shop.priceOverrides = Object.fromEntries(Object.entries(b.shop.priceOverrides).filter(([c]) => known.has(c) || !(c in stored)));
  if (b.shop?.priceOverrides) for (const code of Object.keys(b.shop.priceOverrides)) if (!CATALOG.some((i) => i.code === code && i.price !== null)) throw badRequest(`Unknown shop item: ${code}`);
  const cur = await getSettings();
  for (const [k, v] of Object.entries(b)) await saveSetting(k as any, Array.isArray(v) ? v : { ...(cur as any)[k], ...(v as any) }, req.user!.id);
  await audit(req, "settings.update", "settings", undefined, b);
  return { settings: await getSettings() };
}));

// ───────────────────────── fees
// Term fees: one fee per enrolment in a class billed by term.
admin.get("/admin/fees", h(async () => {
  const rows = (await paymentBoard(thisMonth(), null)).filter((r) => r.mode === "term" && r.active && r.total_cents > 0).sort((a, b) => a.class_name.localeCompare(b.class_name) || a.student_name.localeCompare(b.student_name));
  return { rows: rows.map((r) => ({ class_id: r.class_id, class_name: r.class_name, student_id: r.student_id, student_name: r.student_name, fee_cents: r.total_cents, paid_cents: r.paid_cents, outstanding_cents: r.outstanding_cents })), currency: (await getSettings()).centre.currency };
}));
const PayFields = { amount_cents: z.number().int().min(1), method: z.enum(["cash", "card", "transfer", "paynow", "other"]), paid_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), note: z.string().max(200).nullable().optional() };
admin.post("/admin/fees", h(async (req) => {
  const b = parse(z.object({ class_id: z.string(), student_id: z.string(), ...PayFields }), req.body);
  if (!await one("SELECT 1 FROM enrolments WHERE class_id=? AND student_id=?", [b.class_id, b.student_id])) throw badRequest("That student isn't enrolled in the class.");
  const id = uid("fp_");
  await insert("fee_payments", { id, ...b, recorded_by: req.user!.id, created_at: nowIso() });
  await audit(req, "fee.record", "fee_payment", id, b);
  return { id };
}));
admin.get("/admin/fees/:studentId", h(async (req) => await all<any>("SELECT f.*, k.name class_name, u.name recorded_by_name FROM fee_payments f LEFT JOIN classes k ON k.id=f.class_id JOIN users u ON u.id=f.recorded_by WHERE f.student_id=? ORDER BY f.paid_on DESC, f.created_at DESC", [req.params.studentId])));

// Monthly bills: lessons attended (or a flat monthly fee) across all of a student's classes, for one month.
const Month = z.string().regex(MONTH_RE, "Choose a month.");
const isStudent = async (id: string) => { if (!await one("SELECT 1 FROM users WHERE id=? AND role='student'", [id])) throw notFound("Student not found."); };
admin.get("/admin/fees/monthly/:month", h(async (req) => {
  const month = parse(Month, req.params.month);
  return { month, currency: (await getSettings()).centre.currency, students: await monthlyStatements(month) };
}));
admin.post("/admin/fees/monthly/:month/payments", h(async (req) => {
  const month = parse(Month, req.params.month);
  const b = parse(z.object({ student_id: z.string(), ...PayFields }), req.body);
  await isStudent(b.student_id);
  const id = uid("fp_");
  await insert("fee_payments", { id, class_id: null, month, ...b, recorded_by: req.user!.id, created_at: nowIso() });
  await audit(req, "fee.record", "fee_payment", id, { month, ...b });
  return { id };
}));
admin.post("/admin/fees/monthly/:month/adjustments", h(async (req) => {
  const month = parse(Month, req.params.month);
  const b = parse(z.object({ student_id: z.string(), amount_cents: z.number().int().refine((n) => n !== 0, "Enter an amount."), note: z.string().trim().min(1, "Say what it's for.").max(200) }), req.body);
  await isStudent(b.student_id);
  const id = uid("fa_");
  await insert("fee_adjustments", { id, month, ...b, recorded_by: req.user!.id, created_at: nowIso() });
  await audit(req, "fee.adjust", "fee_adjustment", id, { month, ...b });
  return { id };
}));
// Undo a mistaken payment or adjustment. The audit log keeps what was removed.
admin.delete("/admin/fees/payments/:id", h(async (req) => {
  const p = await one<any>("SELECT * FROM fee_payments WHERE id=?", [req.params.id]); if (!p) throw notFound();
  await run("DELETE FROM fee_payments WHERE id=?", [p.id]);
  await audit(req, "fee.delete", "fee_payment", p.id, p);
  return { ok: true };
}));
/** Several payments recorded by mistake, at once. The number and total the administrator agreed to must still be true. */
admin.post("/admin/fees/payments/delete", h(async (req) => {
  const b = parse(z.object({ ids: z.array(z.string()).min(1).max(500), total_cents: z.number().int() }), req.body);
  const ids = [...new Set(b.ids)];
  await tx(async () => {
    const rows = await all<any>(`SELECT * FROM fee_payments WHERE id IN (${ids.map(() => "?").join(",")}) FOR UPDATE`, ids);
    if (rows.length !== ids.length || rows.reduce((s, r) => s + Number(r.amount_cents), 0) !== b.total_cents) throw conflict("These payments have changed since you opened the page. Look again before you delete them.");
    for (const p of rows) { await run("DELETE FROM fee_payments WHERE id=?", [p.id]); await audit(req, "fee.delete", "fee_payment", p.id, p); }
  });
  return { deleted: ids.length };
}));
admin.delete("/admin/fees/adjustments/:id", h(async (req) => {
  const a = await one<any>("SELECT * FROM fee_adjustments WHERE id=?", [req.params.id]); if (!a) throw notFound();
  await run("DELETE FROM fee_adjustments WHERE id=?", [a.id]);
  await audit(req, "fee.delete", "fee_adjustment", a.id, a);
  return { ok: true };
}));

// ───────────────────────── reports
admin.get("/admin/reports", h(async () => {
  const classes = await mapAsync((await all<any>(`SELECT k.id, k.name, c.name course_name, u.name teacher_name, (SELECT COUNT(*) FROM enrolments e WHERE e.class_id=k.id AND e.status='active') students FROM classes k JOIN courses c ON c.id=k.course_id LEFT JOIN users u ON u.id=k.teacher_id WHERE k.archived=0 ORDER BY k.name`)), async (k) => {
        const att = await one<any>("SELECT SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) p, COUNT(*) t FROM attendance a JOIN lessons l ON l.id=a.lesson_id WHERE l.class_id=?", [k.id]);
        const avg = (await one<any>("SELECT AVG(s.score*100.0/NULLIF(s.max_score,0)) a FROM submissions s JOIN assignment_classes ac ON ac.assignment_id=s.assignment_id WHERE ac.class_id=? AND s.status='released'", [k.id]))?.a;
        const sub = (await one<any>(`SELECT COUNT(DISTINCT s.id) n FROM submissions s JOIN assignment_classes ac ON ac.assignment_id=s.assignment_id WHERE ac.class_id=? AND s.submitted_at IS NOT NULL`, [k.id]))!.n;
        const pendingMark = (await one<any>(`SELECT COUNT(DISTINCT s.id) n FROM submissions s JOIN assignment_classes ac ON ac.assignment_id=s.assignment_id WHERE ac.class_id=? AND s.status IN ('needs_review','ready')`, [k.id]))!.n;
        return { ...k, attendance_rate: att.t ? Math.round((att.p / att.t) * 100) : null, average: avg === null || avg === undefined ? null : Math.round(avg), submissions: sub, awaiting_release: pendingMark };
      });
  const atRisk = (await mapAsync((await all<any>("SELECT u.id, u.name FROM users u WHERE u.role='student' AND u.status='active'")), async (s) => ({ ...s, att: await attendanceSummary(s.id) }))).filter((s) => s.att.total >= 3 && (s.att.rate ?? 100) < 80);
  return { classes, at_risk: atRisk };
}));

// ───────────────────────── audit log, jobs, AI usage
admin.get("/admin/audit", h(async (req) => {
  const q = parse(z.object({ action: z.string().optional(), entity: z.string().optional(), before: z.string().optional() }), req.query);
  return (await all<any>(`SELECT a.*, u.name actor_name FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id WHERE 1=1 ${q.action ? "AND a.action ILIKE ?" : ""} ${q.entity ? "AND a.entity_id=?" : ""} ${q.before ? "AND a.created_at < ?" : ""} ORDER BY a.created_at DESC LIMIT 200`,
    [...(q.action ? [`${q.action}%`] : []), ...(q.entity ? [q.entity] : []), ...(q.before ? [q.before] : [])])).map((r) => ({ ...r, details: parseJson(r.details_json, null), details_json: undefined }));
}));
admin.get("/admin/system", h(async () => ({
  ai: aiStatus(), email: emailConfigured(),
  ai_calls: await all<any>("SELECT purpose, provider, status, COUNT(*) n, SUM(input_tokens) input_tokens, SUM(output_tokens) output_tokens FROM ai_calls WHERE created_at >= ? GROUP BY purpose, provider, status", [new Date(Date.now() - 30 * 864e5).toISOString()]),
  jobs: await all<any>("SELECT id, type, status, attempts, last_error, updated_at FROM jobs ORDER BY updated_at DESC LIMIT 50"),
  emails: await all<any>("SELECT id, to_email, subject, status, error, created_at FROM outbound_emails ORDER BY created_at DESC LIMIT 30"),
})));

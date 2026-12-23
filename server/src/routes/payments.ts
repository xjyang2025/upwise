// Payments a tutor records themselves. Each student or class can pay per lesson, per month, per term or by the tutor's own
// arrangement. This keeps a record only: no money moves through Upwise. Tutors reach their own classes, administrators all.
import { Router } from "express";
import { z } from "zod";
import { h, parse } from "../lib/http.js";
import { all, insert, one, run, update } from "../lib/db.js";
import { requireRole, type AuthUser } from "../lib/auth.js";
import { teachesClass } from "../lib/access.js";
import { badRequest, forbidden, notFound, nowIso, uid } from "../lib/util.js";
import { audit } from "../lib/audit.js";
import { getSettings } from "../lib/settings.js";
import { followClass, MONTH_RE, paymentBoard, setClassFee, setStudentPlan, thisMonth, type FeeMode } from "../services/fees.js";

export const payments = Router();
const staff = requireRole("teacher", "admin");
const zMonth = z.string().regex(MONTH_RE, "Choose a month."), zDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.");
const zAmount = z.number().int().min(1, "Enter an amount.").max(100_000_000);
const METHODS = ["cash", "card", "transfer", "paynow", "other"] as const;
const zNote = z.string().trim().max(200).nullable().optional().transform((v) => v || null);

/** The classes this person keeps the money for. Archived ones count too, so old payments stay in reach. */
async function mine(u: AuthUser): Promise<string[] | null> {
  if (u.role === "admin") return null;
  await allowed(u);
  return (await all<{ id: string }>("SELECT id FROM classes WHERE teacher_id=?", [u.id])).map((r) => r.id);
}
async function allowed(u: AuthUser) { if (u.role !== "admin" && !(await getSettings()).centre.tutorsManage) throw forbidden("Your administrator looks after payments here."); }
async function enrolment(u: AuthUser, classId: string, studentId: string) {
  await allowed(u);
  if (!await teachesClass(u, classId)) throw forbidden();
  if (!await one("SELECT 1 FROM enrolments WHERE class_id=? AND student_id=?", [classId, studentId])) throw badRequest("That student isn't enrolled in the class.");
}
/** Per lesson and per month belong to a month. Per term and own arrangements are a running balance. */
async function monthFor(classId: string, studentId: string, month: string) {
  const row = (await paymentBoard(month, [classId], studentId))[0];
  const mode: FeeMode = row?.mode ?? (await one<any>("SELECT fee_mode FROM classes WHERE id=?", [classId]))!.fee_mode;
  return mode === "lesson" || mode === "month" ? month : null;
}
/** A record a tutor may correct: in their own class and written by them. Administrators can correct any. */
async function editable(u: AuthUser, table: "fee_payments" | "fee_adjustments", id: string) {
  const x = await one<any>(`SELECT * FROM ${table} WHERE id=?`, [id]); if (!x) throw notFound();
  if (u.role === "admin") return x;
  await allowed(u);
  if (!x.class_id || !await teachesClass(u, x.class_id)) throw notFound();
  if (x.recorded_by !== u.id) throw forbidden("The office recorded this, so only an administrator can change it.");
  return x;
}

payments.get("/pay", staff, h(async (req) => {
  const month = parse(zMonth, req.query.month ?? thisMonth()), student = req.query.student ? String(req.query.student) : undefined;
  const ids = await mine(req.user!), rows = await paymentBoard(month, ids, student);
  const [y, m] = month.split("-").map(Number), before = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const earlier = (await paymentBoard(before, ids, student)).filter((r) => r.mode === "lesson" || r.mode === "month");
  const scope = ids ? ` AND f.class_id IN (${ids.map(() => "?").join(",") || "''"})` : "";
  const received = await one<any>(`SELECT COALESCE(SUM(amount_cents),0) n FROM fee_payments f WHERE substr(f.paid_on,1,7)=?${scope}${student ? " AND f.student_id=?" : ""}`, [month, ...(ids ?? []), ...(student ? [student] : [])]);
  return { month, this_month: thisMonth(), currency: (await getSettings()).centre.currency, me: req.user!.id, rows, received_cents: Number(received.n), before: { month: before, outstanding_cents: earlier.reduce((t, r) => t + r.outstanding_cents, 0) } };
}));
/** Payments as they came in, newest first: one month, or everything from one student. */
payments.get("/pay/history", staff, h(async (req) => {
  const ids = await mine(req.user!), where: string[] = [], p: unknown[] = [];
  if (ids) { where.push(`f.class_id IN (${ids.map(() => "?").join(",") || "''"})`); p.push(...ids); }
  if (req.query.student) { where.push("f.student_id=?"); p.push(String(req.query.student)); }
  if (req.query.month) { where.push("substr(f.paid_on,1,7)=?"); p.push(parse(zMonth, req.query.month)); }
  const rows = await all<any>(`SELECT f.id, f.student_id, f.class_id, f.month, f.amount_cents, f.method, f.paid_on, f.note, f.recorded_by, u.name student_name, k.name class_name, r.name recorded_by_name FROM fee_payments f
    JOIN users u ON u.id=f.student_id LEFT JOIN classes k ON k.id=f.class_id JOIN users r ON r.id=f.recorded_by ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY f.paid_on DESC, f.created_at DESC LIMIT 500`, p);
  return rows.map((r) => ({ ...r, amount_cents: Number(r.amount_cents) }));
}));

const Pay = z.object({ amount_cents: zAmount, method: z.enum(METHODS), paid_on: zDay, note: zNote });
payments.post("/pay/payments", staff, h(async (req) => {
  const b = parse(Pay.extend({ class_id: z.string(), student_id: z.string(), month: zMonth }), req.body);
  await enrolment(req.user!, b.class_id, b.student_id);
  const row = { ...b, id: uid("fp_"), month: await monthFor(b.class_id, b.student_id, b.month), recorded_by: req.user!.id, created_at: nowIso() };
  await insert("fee_payments", row);
  await audit(req, "fee.record", "fee_payment", row.id, row);
  return { id: row.id, month: row.month };
}));
payments.patch("/pay/payments/:id", staff, h(async (req) => {
  const x = await editable(req.user!, "fee_payments", String(req.params.id));
  const b = parse(Pay.partial().extend({ month: zMonth.optional() }), req.body);
  await update("fee_payments", x.id, { ...b, ...("note" in (req.body ?? {}) ? {} : { note: x.note }), month: b.month && x.month ? b.month : x.month });
  await audit(req, "fee.update", "fee_payment", x.id, { before: x, after: b });
  return { ok: true };
}));
payments.delete("/pay/payments/:id", staff, h(async (req) => {
  const x = await editable(req.user!, "fee_payments", String(req.params.id));
  await run("DELETE FROM fee_payments WHERE id=?", [x.id]);
  await audit(req, "fee.delete", "fee_payment", x.id, x); // the log keeps what was removed
  return { ok: true };
}));

/** Something owed (or, below zero, taken off): a pack of lessons, the next term, a book, a sibling discount. */
payments.post("/pay/charges", staff, h(async (req) => {
  const b = parse(z.object({ class_id: z.string(), student_id: z.string(), month: zMonth, amount_cents: z.number().int().min(-100_000_000).max(100_000_000).refine((n) => n !== 0, "Enter an amount."), note: z.string().trim().min(1, "Say what it's for.").max(200) }), req.body);
  await enrolment(req.user!, b.class_id, b.student_id);
  const row = { ...b, id: uid("fa_"), month: await monthFor(b.class_id, b.student_id, b.month), recorded_by: req.user!.id, created_at: nowIso() };
  await insert("fee_adjustments", row);
  await audit(req, "fee.adjust", "fee_adjustment", row.id, row);
  return { id: row.id };
}));
payments.delete("/pay/charges/:id", staff, h(async (req) => {
  const x = await editable(req.user!, "fee_adjustments", String(req.params.id));
  await run("DELETE FROM fee_adjustments WHERE id=?", [x.id]);
  await audit(req, "fee.delete", "fee_adjustment", x.id, x);
  return { ok: true };
}));

/** How a student pays, or the whole class when no student is named. Starts from a month, so earlier bills stay as they were. */
payments.put("/pay/plan", staff, h(async (req) => {
  const u = req.user!;
  const b = parse(z.object({ class_id: z.string(), student_id: z.string().nullable().optional(), follow_class: z.boolean().optional(), from_month: zMonth, fee_mode: z.enum(["lesson", "month", "term", "custom"]).default("custom"), fee_cents: z.number().int().min(0).max(100_000_000).default(0), note: zNote }), req.body);
  await allowed(u);
  if (!await teachesClass(u, b.class_id)) throw forbidden();
  const plan = { fee_mode: b.fee_mode, fee_cents: b.fee_mode === "custom" ? 0 : b.fee_cents, note: b.note };
  if (!b.follow_class && plan.fee_mode !== "custom" && !plan.fee_cents) throw badRequest("Enter an amount.");
  if (b.student_id) {
    await enrolment(u, b.class_id, b.student_id);
    if (b.follow_class) await followClass(b.class_id, b.student_id, b.from_month, u.id); else await setStudentPlan(b.class_id, b.student_id, b.from_month, plan, u.id);
  } else await setClassFee(b.class_id, b.from_month, plan, u.id);
  await audit(req, "fee.plan", "class", b.class_id, b);
  return { ok: true };
}));

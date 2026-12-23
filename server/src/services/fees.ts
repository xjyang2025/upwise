// Monthly fee statements: what each student owes for one month, across all their classes.
// - "lesson" classes charge the class fee for each lesson the student attended (present or late) that month.
// - "month" classes charge the class fee once for each month the student is enrolled.
// - "term" classes are billed separately (one fee per enrolment) and never appear here.
// Adjustments (discounts or extras) and payments are recorded per student and month, and may name one class.
// A student can have an arrangement of their own (fee_plans), which wins over the class's fee from its month on.
// "custom" is the tutor's own arrangement: only what the tutor adds is owed.
import { all, one, run, tx } from "../lib/db.js";
import { config } from "../lib/config.js";
import { addDays, dayKey, nowIso, uid, zonedTime } from "../lib/util.js";

export type FeeMode = "term" | "lesson" | "month" | "custom";
export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export interface FeeClass { id: string; name: string; fee_mode: FeeMode; fee_cents: number }
export interface Enrolment { class_id: string; student_id: string; student_name: string; start_date: string; end_date: string | null; status: string; fee_mode?: FeeMode; fee_cents?: number }
/** One lesson in the month for a student in the class, with their attendance (null when not taken yet). */
export interface LessonMark { class_id: string; student_id: string; lesson_id: string; starts_at: string; status: string | null }
export interface Adjustment { id: string; student_id: string; amount_cents: number; note: string }
export interface Payment { id: string; student_id: string; amount_cents: number; method: string; paid_on: string; note: string | null }

export interface StatementLine { class_id: string; class_name: string; mode: "lesson" | "month"; quantity: number; rate_cents: number; amount_cents: number; dates: string[] }
export interface Statement {
  student_id: string; student_name: string; lines: StatementLine[]; adjustments: Adjustment[]; payments: Payment[];
  /** Lessons that have taken place this month but whose register hasn't been taken: the bill may be incomplete. */
  unmarked: number; total_cents: number; paid_cents: number; outstanding_cents: number;
  /** Paid more than the bill (e.g. a discount added after paying). */
  credit_cents: number;
}

/** First day of the month and of the next month (YYYY-MM-DD). */
export function monthRange(month: string): [string, string] {
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return [`${month}-01`, `${next}-01`];
}

const ATTENDED = new Set(["present", "late"]);

/** Pure calculation, so it can be tested without a database. `now` decides which lessons have already happened. */
export function buildStatements(month: string, classes: FeeClass[], enrolments: Enrolment[], lessons: LessonMark[], adjustments: Adjustment[], payments: Payment[], now = new Date()): Statement[] {
  const [first, next] = monthRange(month); const last = addDays(next, -1);
  const known = new Map(classes.map((k) => [k.id, k])), own = new Map(enrolments.filter((e) => e.fee_mode).map((e) => [`${e.student_id}|${e.class_id}`, e]));
  /** The class with the fee this student pays, when it is billed by the month. */
  const billed = (student: string, cls: string): FeeClass | null => {
    const k = known.get(cls), e = own.get(`${student}|${cls}`); if (!k) return null;
    const f = e ? { ...k, fee_mode: e.fee_mode!, fee_cents: e.fee_cents ?? 0 } : k;
    return (f.fee_mode === "lesson" || f.fee_mode === "month") && f.fee_cents > 0 ? f : null;
  };
  const st = new Map<string, Statement>();
  const get = (id: string, name: string) => {
    let s = st.get(id);
    if (!s) st.set(id, s = { student_id: id, student_name: name, lines: [], adjustments: [], payments: [], unmarked: 0, total_cents: 0, paid_cents: 0, outstanding_cents: 0, credit_cents: 0 });
    return s;
  };
  const names = new Map(enrolments.map((e) => [e.student_id, e.student_name]));
  for (const e of enrolments) {
    const k = billed(e.student_id, e.class_id); if (!k) continue;
    // Enrolled for at least part of the month?
    if (e.start_date > last || (e.end_date && e.end_date < first)) continue;
    if (k.fee_mode === "month") {
      get(e.student_id, e.student_name).lines.push({ class_id: k.id, class_name: k.name, mode: "month", quantity: 1, rate_cents: k.fee_cents, amount_cents: k.fee_cents, dates: [] });
    }
  }
  const attended = new Map<string, string[]>();
  for (const l of lessons) {
    const k = billed(l.student_id, l.class_id); if (!k || k.fee_mode !== "lesson") continue;
    const s = get(l.student_id, names.get(l.student_id) ?? "");
    if (l.status && ATTENDED.has(l.status)) { const key = `${l.student_id}|${l.class_id}`; attended.set(key, [...(attended.get(key) ?? []), l.starts_at]); }
    else if (!l.status && new Date(l.starts_at) <= now) s.unmarked++;
  }
  for (const [key, dates] of attended) {
    const [sid, cid] = key.split("|"); const k = billed(sid, cid)!;
    get(sid, names.get(sid) ?? "").lines.push({ class_id: cid, class_name: k.name, mode: "lesson", quantity: dates.length, rate_cents: k.fee_cents, amount_cents: dates.length * k.fee_cents, dates: dates.sort() });
  }
  for (const a of adjustments) get(a.student_id, names.get(a.student_id) ?? "").adjustments.push(a);
  for (const p of payments) get(p.student_id, names.get(p.student_id) ?? "").payments.push(p);
  for (const s of st.values()) {
    s.lines.sort((a, b) => a.class_name.localeCompare(b.class_name));
    s.total_cents = Math.max(0, s.lines.reduce((t, l) => t + l.amount_cents, 0) + s.adjustments.reduce((t, a) => t + a.amount_cents, 0));
    s.paid_cents = s.payments.reduce((t, p) => t + p.amount_cents, 0);
    s.outstanding_cents = Math.max(0, s.total_cents - s.paid_cents);
    s.credit_cents = Math.max(0, s.paid_cents - s.total_cents);
  }
  // Students with nothing billed, adjusted or paid this month (e.g. every lesson still unmarked) stay listed so
  // the unmarked warning is visible.
  return [...st.values()].filter((s) => s.lines.length || s.adjustments.length || s.payments.length || s.unmarked).sort((a, b) => a.student_name.localeCompare(b.student_name));
}

/** Load everything for one month and build the statements. */
export async function monthlyStatements(month: string, studentId?: string): Promise<Statement[]> {
  const [first, next] = monthRange(month);
  const from = zonedTime(first, "00:00", config.timezone).toISOString(), to = zonedTime(next, "00:00", config.timezone).toISOString();
  const onlyStudent = studentId ? " AND e.student_id=?" : "";
  const sp = studentId ? [studentId] : [];
  const plans = await plansFor(month, studentId ? [studentId] : null);
  const classes = (await all<any>("SELECT id, name, fee_mode, fee_cents FROM classes")).map((k) => ({ ...k, fee_cents: Number(k.fee_cents) }));
  const enrolments = (await all<Enrolment>(`SELECT e.class_id, e.student_id, u.name student_name, e.start_date, e.end_date, e.status FROM enrolments e JOIN users u ON u.id=e.student_id
    WHERE 1=1${onlyStudent}`, sp)).map((e) => { const p = plans.get(`${e.student_id}|${e.class_id}`); return p ? { ...e, fee_mode: p.fee_mode, fee_cents: p.fee_cents } : e; });
  // Every non-cancelled lesson in the month, for each student enrolled in its class, with their attendance if taken.
  const lessons = await all<LessonMark>(`SELECT l.class_id, e.student_id, l.id lesson_id, l.starts_at, a.status FROM lessons l
    JOIN enrolments e ON e.class_id=l.class_id
    LEFT JOIN attendance a ON a.lesson_id=l.id AND a.student_id=e.student_id
    WHERE l.status <> 'cancelled' AND l.starts_at >= ? AND l.starts_at < ?${onlyStudent}
      AND (a.status IS NOT NULL OR (e.status='active' AND e.start_date <= substr(l.starts_at, 1, 10)))`, [from, to, ...sp]);
  const adjustments = (await all<any>(`SELECT id, student_id, amount_cents, note FROM fee_adjustments WHERE month=?${studentId ? " AND student_id=?" : ""} ORDER BY created_at`, [month, ...sp])).map((a) => ({ ...a, amount_cents: Number(a.amount_cents) }));
  const payments = (await all<any>(`SELECT id, student_id, amount_cents, method, paid_on, note FROM fee_payments WHERE month=?${studentId ? " AND student_id=?" : ""} ORDER BY paid_on`, [month, ...sp])).map((p) => ({ ...p, amount_cents: Number(p.amount_cents) }));
  return buildStatements(month, classes, enrolments, lessons, adjustments, payments);
}

// ───────────────────────── who pays how
export interface Plan { fee_mode: FeeMode; fee_cents: number; note: string | null; own: boolean }
/** Each student's arrangement for a month, keyed "student|class". Students who simply follow the class have none. */
export async function plansFor(month: string, studentIds: string[] | null): Promise<Map<string, Plan>> {
  if (studentIds && !studentIds.length) return new Map();
  const rows = await all<any>(`SELECT DISTINCT ON (class_id, student_id) class_id, student_id, fee_mode, fee_cents, note, own FROM fee_plans
    WHERE from_month <= ?${studentIds ? ` AND student_id IN (${studentIds.map(() => "?").join(",")})` : ""} ORDER BY class_id, student_id, from_month DESC`, [month, ...(studentIds ?? [])]);
  return new Map(rows.map((r) => [`${r.student_id}|${r.class_id}`, { fee_mode: r.fee_mode, fee_cents: Number(r.fee_cents), note: r.note, own: !!r.own }]));
}
export const thisMonth = () => dayKey(new Date(), config.timezone).slice(0, 7);
const BEGINNING = "0000-00";
export interface NewPlan { fee_mode: FeeMode; fee_cents: number; note?: string | null }
const savePlan = (classId: string, studentId: string, from: string, p: NewPlan, own: boolean, by: string) =>
  run(`INSERT INTO fee_plans (id, class_id, student_id, from_month, fee_mode, fee_cents, note, own, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT (class_id, student_id, from_month) DO UPDATE SET fee_mode=excluded.fee_mode, fee_cents=excluded.fee_cents, note=excluded.note, own=excluded.own, created_by=excluded.created_by, created_at=excluded.created_at`,
  [uid("fpl_"), classId, studentId, from, p.fee_mode, p.fee_cents, p.note ?? null, own ? 1 : 0, by, nowIso()]);

/** An arrangement with one student, from a month onwards. Earlier months keep what they were billed. */
export async function setStudentPlan(classId: string, studentId: string, from: string, plan: NewPlan, by: string) {
  await tx(async () => {
    await keepOldBills(classId, [studentId], by);
    await run("DELETE FROM fee_plans WHERE class_id=? AND student_id=? AND from_month > ?", [classId, studentId, from]);
    await savePlan(classId, studentId, from, plan, true, by);
  });
}
/** Before the first change, write down what the class charged until now. A class with no fee yet has no old bills to keep. */
async function keepOldBills(classId: string, students: string[], by: string) {
  const k = (await one<any>("SELECT fee_mode, fee_cents, fee_note FROM classes WHERE id=?", [classId]))!;
  if (!Number(k.fee_cents) && k.fee_mode !== "custom") return;
  for (const s of students) if (!await one("SELECT 1 FROM fee_plans WHERE class_id=? AND student_id=?", [classId, s])) await savePlan(classId, s, BEGINNING, { fee_mode: k.fee_mode, fee_cents: Number(k.fee_cents), note: k.fee_note }, false, by);
}
/** A new fee for the whole class, from a month onwards. Students with an arrangement of their own keep it. */
export async function setClassFee(classId: string, from: string, plan: NewPlan, by: string) {
  await tx(async () => {
    const enrolled = (await all<{ student_id: string }>("SELECT DISTINCT student_id FROM enrolments WHERE class_id=?", [classId])).map((r) => r.student_id);
    await keepOldBills(classId, enrolled, by);
    const latest = new Map((await all<any>("SELECT DISTINCT ON (student_id) student_id, own FROM fee_plans WHERE class_id=? ORDER BY student_id, from_month DESC", [classId])).map((r) => [r.student_id, !!r.own]));
    for (const s of enrolled) {
      if (latest.get(s) !== false) continue; // their own arrangement, or nothing written down: the class's fee applies as it is
      await run("DELETE FROM fee_plans WHERE class_id=? AND student_id=? AND from_month > ?", [classId, s, from]);
      await savePlan(classId, s, from, plan, false, by);
    }
    await run("UPDATE classes SET fee_mode=?, fee_cents=?, fee_note=? WHERE id=?", [plan.fee_mode, plan.fee_cents, plan.note ?? null, classId]);
  });
}
/** Go back to paying what the class pays, from a month onwards. */
export async function followClass(classId: string, studentId: string, from: string, by: string) {
  const k = (await one<any>("SELECT fee_mode, fee_cents, fee_note FROM classes WHERE id=?", [classId]))!;
  await tx(async () => {
    await run("DELETE FROM fee_plans WHERE class_id=? AND student_id=? AND from_month > ?", [classId, studentId, from]);
    await savePlan(classId, studentId, from, { fee_mode: k.fee_mode, fee_cents: Number(k.fee_cents), note: k.fee_note }, false, by);
  });
}

// ───────────────────────── one row per student and class: what a tutor works from
export interface BoardRow {
  student_id: string; student_name: string; class_id: string; class_name: string; solo: boolean; active: boolean;
  mode: FeeMode; fee_cents: number; note: string | null; own: boolean;
  /** lesson: lessons attended this month. custom: lessons attended since the last payment. */
  quantity: number; dates: string[]; unmarked: number;
  charges: { id: string; amount_cents: number; note: string; created_at: string; recorded_by: string }[];
  payments: { id: string; amount_cents: number; method: string; paid_on: string; month: string | null; note: string | null; recorded_by: string }[];
  /** Paid (or taken off) at the office for all of a student's classes together: this class's share. */
  office_cents: number;
  base_cents: number; total_cents: number; paid_cents: number; outstanding_cents: number; credit_cents: number;
}
/** Per lesson and per month: this month's bill. Per term and own arrangement: the running balance.
 *  `classIds` limits what is returned (a tutor's own classes); null means every class. */
export async function paymentBoard(month: string, classIds: string[] | null, studentId?: string): Promise<BoardRow[]> {
  if (classIds && !classIds.length) return [];
  const [first, next] = monthRange(month), last = addDays(next, -1);
  const from = zonedTime(first, "00:00", config.timezone).toISOString(), to = zonedTime(next, "00:00", config.timezone).toISOString(), now = nowIso();
  const marks = (l: unknown[]) => l.map(() => "?").join(",");
  // Every class of the students in view, so that payments made at the office for all of them can be shared out fairly.
  const enrolled = await all<any>(`SELECT e.class_id, e.student_id, e.start_date, e.end_date, e.status, u.name student_name, k.name class_name, k.format, k.archived, k.fee_mode, k.fee_cents, k.fee_note
    FROM enrolments e JOIN users u ON u.id=e.student_id JOIN classes k ON k.id=e.class_id
    WHERE ${studentId ? "e.student_id=?" : classIds ? `e.student_id IN (SELECT student_id FROM enrolments WHERE class_id IN (${marks(classIds)}))` : "1=1"} ORDER BY u.name, k.name`, studentId ? [studentId] : classIds ?? []);
  if (!enrolled.length) return [];
  const S = [...new Set(enrolled.map((e) => e.student_id as string))], inS = marks(S);
  const [plans, lessons, charges, payments] = await Promise.all([
    plansFor(month, S),
    all<any>(`SELECT l.class_id, e.student_id, l.starts_at, a.status, e.status e_status, e.start_date FROM lessons l JOIN enrolments e ON e.class_id=l.class_id LEFT JOIN attendance a ON a.lesson_id=l.id AND a.student_id=e.student_id
      WHERE l.status <> 'cancelled' AND l.starts_at >= ? AND l.starts_at < ? AND l.starts_at <= ? AND e.student_id IN (${inS}) ORDER BY l.starts_at`, [from, to, now, ...S]),
    all<any>(`SELECT id, student_id, class_id, month, amount_cents, note, created_at, recorded_by FROM fee_adjustments WHERE student_id IN (${inS}) AND (month=? OR month IS NULL) ORDER BY created_at`, [...S, month]),
    all<any>(`SELECT id, student_id, class_id, month, amount_cents, method, paid_on, note, recorded_by FROM fee_payments WHERE student_id IN (${inS}) AND (month=? OR month IS NULL) ORDER BY paid_on, created_at`, [...S, month]),
  ]);
  const rows: BoardRow[] = [];
  for (const e of enrolled) {
    const p = plans.get(`${e.student_id}|${e.class_id}`);
    const mode: FeeMode = p?.fee_mode ?? e.fee_mode, fee = p?.fee_cents ?? Number(e.fee_cents), monthly = mode === "lesson" || mode === "month";
    const mine = (x: any) => x.student_id === e.student_id && x.class_id === e.class_id;
    const c = charges.filter((x) => mine(x) && (monthly ? x.month === month : !x.month)).map((x) => ({ ...x, amount_cents: Number(x.amount_cents) }));
    const paid = payments.filter((x) => mine(x) && (monthly ? x.month === month : !x.month)).map((x) => ({ ...x, amount_cents: Number(x.amount_cents) }));
    const here = e.start_date <= last && (!e.end_date || e.end_date >= first), active = e.status === "active" && !e.archived;
    const held = mode === "lesson" ? lessons.filter(mine) : [], dates = held.filter((l) => ATTENDED.has(l.status)).map((l) => l.starts_at as string);
    const base = mode === "lesson" ? dates.length * fee : mode === "month" ? (here ? fee : 0) : mode === "term" ? fee : 0;
    const total = Math.max(0, base + c.reduce((t, x) => t + x.amount_cents, 0)), got = paid.reduce((t, x) => t + x.amount_cents, 0);
    const row: BoardRow = { student_id: e.student_id, student_name: e.student_name, class_id: e.class_id, class_name: e.class_name, solo: e.format === "solo", active, mode, fee_cents: fee, note: p ? p.note : e.fee_note, own: p?.own ?? false,
      quantity: dates.length, dates, unmarked: held.filter((l) => !l.status && l.e_status === "active" && l.start_date <= l.starts_at.slice(0, 10)).length, charges: c, payments: paid, office_cents: 0, base_cents: base, total_cents: total, paid_cents: got,
      outstanding_cents: Math.max(0, total - got), credit_cents: Math.max(0, got - total) };
    // Someone who has left, or hadn't started yet, is listed only while there is something to settle or look back on.
    if ((active && here) || c.length || paid.length || (monthly ? base > 0 : false)) rows.push(row);
  }
  // Office entries (no class) belong to a student's monthly bills together: fill what each class still needs, in order.
  for (const s of S) {
    const none = (x: any) => x.student_id === s && !x.class_id && x.month === month, sum = (l: any[]) => l.filter(none).reduce((t, x) => t + Number(x.amount_cents), 0);
    let pool = sum(payments) - sum(charges); if (!pool) continue;
    const bills = rows.filter((r) => r.student_id === s && (r.mode === "lesson" || r.mode === "month")); if (!bills.length) continue;
    if (pool < 0) { bills[0].total_cents -= pool; bills[0].office_cents = pool; pool = 0; }
    for (const r of bills) { const use = Math.min(pool, r.outstanding_cents); r.office_cents += use; pool -= use; }
    if (pool > 0) bills[0].office_cents += pool;
    for (const r of bills) { const paid = r.paid_cents + Math.max(0, r.office_cents); r.paid_cents = paid; r.outstanding_cents = Math.max(0, r.total_cents - paid); r.credit_cents = Math.max(0, paid - r.total_cents); }
  }
  const custom = rows.filter((r) => r.mode === "custom");
  if (custom.length) {
    const att = await all<any>(`SELECT l.class_id, a.student_id, l.starts_at FROM attendance a JOIN lessons l ON l.id=a.lesson_id WHERE a.status IN ('present','late') AND l.class_id IN (${marks(custom)}) ORDER BY l.starts_at`, custom.map((r) => r.class_id));
    for (const r of custom) { const since = r.payments.at(-1)?.paid_on ?? ""; r.dates = att.filter((a) => a.class_id === r.class_id && a.student_id === r.student_id && dayKey(new Date(a.starts_at), config.timezone) > since).map((a) => a.starts_at); r.quantity = r.dates.length; }
  }
  const scope = classIds ? new Set(classIds) : null;
  return scope ? rows.filter((r) => scope.has(r.class_id)) : rows;
}

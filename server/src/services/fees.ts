// Monthly fee statements: what each student owes for one month, across all their classes.
// - "lesson" classes charge the class fee for each lesson the student attended (present or late) that month.
// - "month" classes charge the class fee once for each month the student is enrolled.
// - "term" classes are billed separately (one fee per enrolment) and never appear here.
// Adjustments (discounts or extras) and payments are recorded per student and month.
import { all } from "../lib/db.js";
import { config } from "../lib/config.js";
import { addDays, zonedTime } from "../lib/util.js";

export type FeeMode = "term" | "lesson" | "month";
export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export interface FeeClass { id: string; name: string; fee_mode: FeeMode; fee_cents: number }
export interface Enrolment { class_id: string; student_id: string; student_name: string; start_date: string; end_date: string | null; status: string }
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
  const byClass = new Map(classes.filter((k) => k.fee_mode !== "term" && k.fee_cents > 0).map((k) => [k.id, k]));
  const st = new Map<string, Statement>();
  const get = (id: string, name: string) => {
    let s = st.get(id);
    if (!s) st.set(id, s = { student_id: id, student_name: name, lines: [], adjustments: [], payments: [], unmarked: 0, total_cents: 0, paid_cents: 0, outstanding_cents: 0, credit_cents: 0 });
    return s;
  };
  const names = new Map(enrolments.map((e) => [e.student_id, e.student_name]));
  for (const e of enrolments) {
    const k = byClass.get(e.class_id); if (!k) continue;
    // Enrolled for at least part of the month?
    if (e.start_date > last || (e.end_date && e.end_date < first)) continue;
    if (k.fee_mode === "month") {
      get(e.student_id, e.student_name).lines.push({ class_id: k.id, class_name: k.name, mode: "month", quantity: 1, rate_cents: k.fee_cents, amount_cents: k.fee_cents, dates: [] });
    }
  }
  const attended = new Map<string, string[]>();
  for (const l of lessons) {
    const k = byClass.get(l.class_id); if (!k || k.fee_mode !== "lesson") continue;
    const s = get(l.student_id, names.get(l.student_id) ?? "");
    if (l.status && ATTENDED.has(l.status)) { const key = `${l.student_id}|${l.class_id}`; attended.set(key, [...(attended.get(key) ?? []), l.starts_at]); }
    else if (!l.status && new Date(l.starts_at) <= now) s.unmarked++;
  }
  for (const [key, dates] of attended) {
    const [sid, cid] = key.split("|"); const k = byClass.get(cid)!;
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
  const classes = (await all<any>("SELECT id, name, fee_mode, fee_cents FROM classes WHERE fee_mode IN ('lesson','month') AND fee_cents > 0")).map((k) => ({ ...k, fee_cents: Number(k.fee_cents) }));
  const enrolments = await all<Enrolment>(`SELECT e.class_id, e.student_id, u.name student_name, e.start_date, e.end_date, e.status FROM enrolments e JOIN users u ON u.id=e.student_id JOIN classes k ON k.id=e.class_id
    WHERE k.fee_mode IN ('lesson','month') AND k.fee_cents > 0${onlyStudent}`, sp);
  // Every non-cancelled lesson in the month, for each student enrolled in its class, with their attendance if taken.
  const lessons = await all<LessonMark>(`SELECT l.class_id, e.student_id, l.id lesson_id, l.starts_at, a.status FROM lessons l
    JOIN classes k ON k.id=l.class_id AND k.fee_mode='lesson' AND k.fee_cents > 0
    JOIN enrolments e ON e.class_id=l.class_id
    LEFT JOIN attendance a ON a.lesson_id=l.id AND a.student_id=e.student_id
    WHERE l.status <> 'cancelled' AND l.starts_at >= ? AND l.starts_at < ?${onlyStudent}
      AND (a.status IS NOT NULL OR (e.status='active' AND e.start_date <= substr(l.starts_at, 1, 10)))`, [from, to, ...sp]);
  const adjustments = (await all<any>(`SELECT id, student_id, amount_cents, note FROM fee_adjustments WHERE month=?${studentId ? " AND student_id=?" : ""} ORDER BY created_at`, [month, ...sp])).map((a) => ({ ...a, amount_cents: Number(a.amount_cents) }));
  const payments = (await all<any>(`SELECT id, student_id, amount_cents, method, paid_on, note FROM fee_payments WHERE month=?${studentId ? " AND student_id=?" : ""} ORDER BY paid_on`, [month, ...sp])).map((p) => ({ ...p, amount_cents: Number(p.amount_cents) }));
  return buildStatements(month, classes, enrolments, lessons, adjustments, payments);
}

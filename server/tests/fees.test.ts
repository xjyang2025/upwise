import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStatements, monthRange, type FeeClass, type Enrolment, type LessonMark } from "../src/services/fees.js";

const classes: FeeClass[] = [
  { id: "en", name: "English", fee_mode: "lesson", fee_cents: 4500 },
  { id: "ma", name: "Maths", fee_mode: "month", fee_cents: 20000 },
  { id: "fr", name: "French", fee_mode: "term", fee_cents: 48000 },
];
const enrol = (class_id: string, student_id: string, extra: Partial<Enrolment> = {}): Enrolment =>
  ({ class_id, student_id, student_name: student_id === "mei" ? "Mei" : "Arjun", start_date: "2026-01-01", end_date: null, status: "active", ...extra });
const lesson = (class_id: string, student_id: string, day: string, status: string | null): LessonMark =>
  ({ class_id, student_id, lesson_id: `${class_id}-${day}`, starts_at: `2026-12-${day}T09:00:00.000Z`, status });
const NOW = new Date("2026-12-20T00:00:00Z");

test("month range handles December", () => assert.deepEqual(monthRange("2026-12"), ["2026-12-01", "2027-01-01"]));

test("charges per lesson attended (present or late), not absences", () => {
  const [s] = buildStatements("2026-12", classes, [enrol("en", "mei")], [lesson("en", "mei", "03", "present"), lesson("en", "mei", "10", "late"), lesson("en", "mei", "17", "absent"), lesson("en", "mei", "17", "excused")], [], [], NOW);
  assert.equal(s.lines.length, 1);
  assert.equal(s.lines[0].quantity, 2);
  assert.equal(s.total_cents, 9000);
  assert.equal(s.outstanding_cents, 9000);
});

test("adds every class into one monthly bill, with flat monthly fees; term classes are left out", () => {
  const [s] = buildStatements("2026-12", classes, [enrol("en", "mei"), enrol("ma", "mei"), enrol("fr", "mei")], [lesson("en", "mei", "03", "present")], [], [], NOW);
  assert.deepEqual(s.lines.map((l) => [l.class_name, l.amount_cents]), [["English", 4500], ["Maths", 20000]]);
  assert.equal(s.total_cents, 24500);
});

test("counts lessons that happened without a register as unmarked; future lessons are ignored", () => {
  const [s] = buildStatements("2026-12", classes, [enrol("en", "mei")], [lesson("en", "mei", "03", null), lesson("en", "mei", "24", null)], [], [], NOW);
  assert.equal(s.unmarked, 1);
  assert.equal(s.total_cents, 0);
});

test("adjustments and payments change what is outstanding", () => {
  const [s] = buildStatements("2026-12", classes, [enrol("ma", "mei")], [], [{ id: "a", student_id: "mei", amount_cents: -2000, note: "Sibling discount" }], [{ id: "p", student_id: "mei", amount_cents: 10000, method: "cash", paid_on: "2026-12-05", note: null }], NOW);
  assert.equal(s.total_cents, 18000);
  assert.equal(s.paid_cents, 10000);
  assert.equal(s.outstanding_cents, 8000);
  assert.equal(s.credit_cents, 0);
});

test("monthly fees only for months the student is enrolled", () => {
  const out = buildStatements("2026-12", classes, [enrol("ma", "mei", { start_date: "2027-01-05" }), enrol("ma", "arjun", { end_date: "2026-11-30", status: "left" })], [], [], [], NOW);
  assert.equal(out.length, 0);
});

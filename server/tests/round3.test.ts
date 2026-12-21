// Teacher feedback, round 3: overdue homework on the class page, "choose all" part marks and exact spelling.
import { test, after } from "node:test";
import assert from "node:assert/strict";

process.env.DATABASE_SCHEMA = `upwise_test_r3_${process.pid}`;
const { migrate, insert, exec, closeDb } = await import("../src/lib/db.js");
const { overdueHomework } = await import("../src/services/progress.js");
const { scoreItem, scoreAttempt, studentView } = await import("../src/services/activities/play.js");
await migrate();
after(async () => { await exec(`DROP SCHEMA ${process.env.DATABASE_SCHEMA} CASCADE`); await closeDb(); });

const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString();
for (const [id, role] of [["t1", "teacher"], ["s1", "student"], ["s2", "student"]]) await insert("users", { id, email: `${id}@example.test`, password_hash: "x", name: id, role, created_at: day(-100) });
await insert("courses", { id: "c1", name: "English", code: "EN", subject: "English", colour: "sky", created_at: day(-100) });
await insert("topics", { id: "tp1", course_id: "c1", title: "Paper 2", position: 1 });
await insert("classes", { id: "k1", course_id: "c1", name: "English A", teacher_id: "t1", join_code: "EN-1", duration_min: 60, created_at: day(-100) });
for (const s of ["s1", "s2"]) await insert("enrolments", { id: `e_${s}`, class_id: "k1", student_id: s, start_date: day(-60).slice(0, 10), status: "active" });
const asg = async (id: string, extra: Record<string, unknown>) => {
  await insert("assignments", { id, course_id: "c1", title: id, kind: "file", due_at: day(-2), status: "published", created_by: "t1", created_at: day(-10), ...extra });
  await insert("assignment_classes", { assignment_id: id, class_id: "k1" });
};
await asg("with_topic", { topic_id: "tp1" });
await asg("no_topic", {});
await asg("closed_one", { status: "closed" });
await asg("paper", { kind: "offline" });
await asg("not_due", { due_at: day(2) });
await asg("just_s2", {}); await insert("assignment_students", { assignment_id: "just_s2", student_id: "s2" });
await insert("submissions", { id: "x1", assignment_id: "with_topic", student_id: "s2", attempt: 1, status: "submitted", submitted_at: day(-3), created_at: day(-3), updated_at: day(-3) });

test("every overdue homework not handed in counts, with or without a topic", async () => {
  const m = await overdueHomework("k1", ["s1", "s2"]);
  assert.deepEqual(m.get("s1")!.map((a) => a.id).sort(), ["closed_one", "no_topic", "with_topic"]);
  assert.deepEqual(m.get("s2")!.map((a) => a.id).sort(), ["closed_one", "just_s2", "no_topic"]);
});

test("'choose all that apply' gives part marks, and says how many to choose", () => {
  const q = { id: "q", prompt: "Pick the primes", options: [1, 2, 3, 4, 5, 6].map((n) => ({ id: `o${n}`, text: String(n) })), correct: ["o2", "o3", "o5", "o1"].slice(0, 4), multi: true };
  assert.equal(scoreItem("mcq", q, ["o2"]).score, 0.25, "one of four right");
  assert.equal(scoreItem("mcq", q, ["o2", "o4"]).score, 0, "a wrong pick cancels a right one");
  assert.equal(scoreItem("mcq", q, ["o1", "o2", "o3", "o5"]).correct, true);
  assert.equal(studentView("mcq", { items: [q] }, "seed").items[0].choose, 4);
  const single = { id: "s", prompt: "?", options: [{ id: "a", text: "x" }, { id: "b", text: "y" }], correct: ["a"] };
  assert.equal(studentView("mcq", { items: [single] }, "seed").items[0].choose, undefined);
});

test("exact spelling marks a slip wrong and names the right spelling", () => {
  const item = { id: "v", prompt: "A benefit", answer: "advantage" };
  const lenient = scoreAttempt("short", { items: [item] }, { v: "advantge" }).results[0];
  assert.equal(lenient.correct, true); assert.equal(lenient.spelling, "advantage");
  const exact = scoreAttempt("short", { items: [item], exactSpelling: true }, { v: "advantge" }).results[0];
  assert.equal(exact.correct, false); assert.equal(exact.review, false); assert.equal(exact.spelling, "advantage");
  assert.equal(scoreAttempt("short", { items: [item], exactSpelling: true }, { v: "advantage" }).results[0].correct, true);
});

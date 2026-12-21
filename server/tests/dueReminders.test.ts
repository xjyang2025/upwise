// Teacher feedback, round 2: the day-before reminder, spelling slips and level hints.
import { test, after } from "node:test";
import assert from "node:assert/strict";

// Needs a PostgreSQL server (DATABASE_URL). Runs in its own throwaway schema, dropped afterwards.
process.env.DATABASE_SCHEMA = `upwise_test_due_${process.pid}`;
process.env.CENTRE_TIMEZONE = "Asia/Singapore";
const { migrate, insert, all, run, exec, closeDb } = await import("../src/lib/db.js");
const { sendDueReminders, lateRule, reminderText } = await import("../src/services/reminders.js");
const { spellingSlip } = await import("../src/services/marking/engine.js");
const { hintFor, scoreItem } = await import("../src/services/activities/play.js");
await migrate();
after(async () => { await exec(`DROP SCHEMA ${process.env.DATABASE_SCHEMA} CASCADE`); await closeDb(); });

// 09:00 in Singapore (UTC+8) on Monday 1 March 2027.
const now = new Date("2027-03-01T01:00:00Z");
const iso = (h: number) => new Date(now.getTime() + h * 3600_000).toISOString();

for (const [id, role] of [["t1", "teacher"], ["s1", "student"], ["s2", "student"], ["s3", "student"]]) await insert("users", { id, email: `${id}@example.test`, password_hash: "x", name: id, role, created_at: iso(-1e3) });
await insert("courses", { id: "c1", name: "Maths", code: "MA", subject: "Maths", colour: "sky", created_at: iso(-1e3) });
await insert("classes", { id: "k1", course_id: "c1", name: "Maths A", teacher_id: "t1", join_code: "MA-1", duration_min: 60, created_at: iso(-1e3) });
for (const s of ["s1", "s2", "s3"]) await insert("enrolments", { id: `e_${s}`, class_id: "k1", student_id: s, start_date: "2027-01-01", status: "active" });
const asg = async (id: string, dueIn: number, extra: Record<string, unknown> = {}) => {
  await insert("assignments", { id, course_id: "c1", title: id, kind: "file", due_at: iso(dueIn), status: "published", published_at: iso(-72), created_by: "t1", created_at: iso(-72), allow_late: 1, late_penalty_pct: 50, ...extra });
  await insert("assignment_classes", { assignment_id: id, class_id: "k1" });
};
await asg("tomorrow", 20);
await asg("later", 30);
await asg("rushed", 10, { published_at: iso(-2) });
await asg("paper", 20, { kind: "offline" });
await asg("off", 20, { auto_remind: 0 });
await insert("submissions", { id: "sub1", assignment_id: "tomorrow", student_id: "s1", attempt: 1, status: "submitted", submitted_at: iso(-1), created_at: iso(-1), updated_at: iso(-1) });
await insert("submissions", { id: "sub2", assignment_id: "tomorrow", student_id: "s2", attempt: 1, status: "draft", created_at: iso(-1), updated_at: iso(-1) });

test("the late rule is written from the homework's own settings", () => {
  assert.equal(lateRule({ allow_late: 0 }), "Late work is not accepted.");
  assert.equal(lateRule({ allow_late: 1, late_penalty_pct: 50 }), "Late work loses 50%.");
  assert.equal(lateRule({ allow_late: 1, late_penalty_pct: 0 }), "Late work is accepted.");
  assert.equal(lateRule({ allow_late: "1", late_penalty_pct: 0, late_cutoff_at: "2027-03-03T10:00:00Z" }), "Late work is accepted until 3 Mar, 18:00.");
  assert.equal(lateRule({ allow_late: 1, late_penalty_pct: 20, late_cutoff_at: "2027-03-03T10:00:00Z" }), "Late work loses 20% and is accepted only until 3 Mar, 18:00.");
});

test("the reminder says today or tomorrow in the centre's time zone", () => {
  // 10:00 Singapore on Tuesday = 02:00 UTC.
  assert.equal(reminderText({ due_at: "2027-03-02T02:00:00Z", allow_late: 1, late_penalty_pct: 50 }, now), "Due tomorrow, 10:00. Late work loses 50%.");
  assert.equal(reminderText({ due_at: "2027-03-01T10:00:00Z", allow_late: 0 }, now), "Due today, 18:00. Late work is not accepted.");
  // 23:30 UTC on 1 March is already 07:30 on 2 March in Singapore.
  assert.match(reminderText({ due_at: "2027-03-01T23:30:00Z", allow_late: 0 }, now), /^Due tomorrow, 07:30\./);
});

test("a day before the deadline, only students who haven't handed in are reminded, once", async () => {
  assert.equal(await sendDueReminders(now), 2);
  const n = await all<any>("SELECT user_id, title, body, link FROM notifications ORDER BY user_id");
  assert.deepEqual(n.map((x) => x.user_id), ["s2", "s3"], "s1 handed in; s2 only has a draft");
  assert.equal(n[0].title, "Reminder: tomorrow");
  assert.equal(n[0].body, `Due tomorrow, 05:00. Late work loses 50%.`);
  assert.equal(n[0].link, "/homework/tomorrow");
  assert.equal(await sendDueReminders(now), 0, "no repeat on the next sweep");
});

test("work published less than a day before it's due, paper work and reminders turned off are skipped", async () => {
  const titles = (await all<any>("SELECT DISTINCT title FROM notifications")).map((x) => x.title);
  assert.deepEqual(titles, ["Reminder: tomorrow"]);
});

test("later homework is reminded when its day comes, and a moved deadline gets a new reminder", async () => {
  assert.equal(await sendDueReminders(new Date(now.getTime() + 7 * 3600_000)), 3, "'later' is now within a day");
  await run("UPDATE assignments SET due_at=? WHERE id='tomorrow'", [iso(23)]);
  assert.equal(await sendDueReminders(now), 2);
  assert.equal(await sendDueReminders(now), 0);
});

test("a word answer accepted with a small slip gets the right spelling", () => {
  assert.equal(spellingSlip("photosynthesys", ["photosynthesis"]), "photosynthesis");
  assert.equal(spellingSlip("the Photosynthesis", ["photosynthesis"]), null, "exact apart from capitals and 'the'");
  assert.equal(spellingSlip("respiration", ["photosynthesis"]), null, "a different word, not a slip");
  assert.equal(spellingSlip("cat", ["cut"]), null, "short words have no spelling allowance");
  assert.equal(spellingSlip("x = 41", ["x = 4"]), null, "maths isn't spelling");
  const r = scoreItem("short", { id: "q", prompt: "Plants make food by…", answer: "photosynthesis" }, "fotosynthesis");
  assert.equal(r.correct, true); assert.equal(r.spelling, "photosynthesis");
  assert.equal(scoreItem("short", { id: "q", prompt: "?", answer: "photosynthesis" }, "photosynthesis").spelling, undefined);
});

test("a level hint never gives the answer away", () => {
  const mcq = { id: "m", prompt: "Pick the primes", options: [{ id: "a", text: "2" }, { id: "b", text: "3" }, { id: "c", text: "4" }], correct: ["a", "b"] };
  const h = hintFor("mcq", mcq, ["a"], scoreItem("mcq", mcq, ["a"]));
  assert.deepEqual(h, { hint: "Some of your choices are right. Choose {n} in all, and only right ones.", hint_vars: { n: 2 } });
  assert.deepEqual(hintFor("mcq", mcq, ["c"], scoreItem("mcq", mcq, ["c"])), { hint: "More than one option is right: choose {n}.", hint_vars: { n: 2 } });
  assert.deepEqual(hintFor("short", { id: "s", answer: "Paris" }, "", scoreItem("short", { id: "s", answer: "Paris" }, "")), { hint: "Not answered yet." });
  assert.deepEqual(hintFor("short", { id: "s", answer: "Paris", hint: "Think of the capital." }, "Lyon", scoreItem("short", { id: "s", answer: "Paris" }, "Lyon")), { hint: "Think of the capital." });
  for (const x of [hintFor("short", { id: "s", answer: "Paris" }, "Lyon", scoreItem("short", { id: "s", answer: "Paris" }, "Lyon"))]) assert.doesNotMatch(x.hint, /Paris/);
});

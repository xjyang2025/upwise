import { test, after } from "node:test";
import assert from "node:assert/strict";

// Needs a PostgreSQL server (DATABASE_URL). Runs in its own throwaway schema, dropped afterwards.
process.env.DATABASE_SCHEMA = `upwise_test_${process.pid}`;
const { migrate, insert, all, run, exec, closeDb } = await import("../src/lib/db.js");
const { sendLessonReminders } = await import("../src/services/reminders.js");
await migrate();
after(async () => { await exec(`DROP SCHEMA ${process.env.DATABASE_SCHEMA} CASCADE`); await closeDb(); });

const now = new Date("2027-03-01T09:00:00Z");
const iso = (min: number) => new Date(now.getTime() + min * 60_000).toISOString();
for (const [id, role] of [["t1", "teacher"], ["s1", "student"], ["s2", "student"]]) await insert("users", { id, email: `${id}@example.test`, password_hash: "x", name: id, role, created_at: iso(-1e5) });
await insert("courses", { id: "c1", name: "French", code: "FR", subject: "French", colour: "sky", created_at: iso(-1e5) });
await insert("classes", { id: "k1", course_id: "c1", name: "French A", teacher_id: "t1", join_code: "FR-1", duration_min: 60, alert_min: 30, created_at: iso(-1e5) });
await insert("enrolments", { id: "e1", class_id: "k1", student_id: "s1", start_date: "2027-01-01", status: "active" });
await insert("enrolments", { id: "e2", class_id: "k1", student_id: "s2", start_date: "2027-01-01", status: "left" });
const lesson = (id: string, at: number, status = "scheduled") => insert("lessons", { id, class_id: "k1", title: id, starts_at: iso(at), ends_at: iso(at + 60), status, room: "Room 2", link_url: "https://meet.example.test/x" });
await lesson("soon", 25); await lesson("later", 45); await lesson("past", -5); await lesson("off", 10, "cancelled");

test("alerts the teacher and active students for lessons within the alert window, once", async () => {
  assert.equal(await sendLessonReminders(now), 2);
  const n = await all<any>("SELECT user_id, title, body FROM notifications ORDER BY user_id");
  assert.deepEqual(n.map((x) => x.user_id), ["s1", "t1"]);
  assert.match(n[0].title, /French A starts in 25 minutes/);
  assert.match(n[0].body, /Location: Room 2/); assert.match(n[0].body, /Link: https:\/\/meet/);
  assert.equal(await sendLessonReminders(now), 0, "no repeat alert");
});
test("later lessons are alerted when their window opens", async () => {
  assert.equal(await sendLessonReminders(new Date(now.getTime() + 15 * 60_000)), 2);
});
test("a class with alerts off sends nothing", async () => {
  await run("UPDATE classes SET alert_min=NULL"); await lesson("quiet", 20);
  assert.equal(await sendLessonReminders(now), 0);
});

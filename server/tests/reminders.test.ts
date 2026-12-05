import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";

process.env.UPWISE_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "upw-rem-"));
const { migrate, insert, all, run } = await import("../src/lib/db.js");
const { sendLessonReminders } = await import("../src/services/reminders.js");
migrate();

const now = new Date("2027-03-01T09:00:00Z");
const iso = (min: number) => new Date(now.getTime() + min * 60_000).toISOString();
for (const [id, role] of [["t1", "teacher"], ["s1", "student"], ["s2", "student"]]) insert("users", { id, email: `${id}@example.test`, password_hash: "x", name: id, role, created_at: iso(-1e5) });
insert("courses", { id: "c1", name: "French", code: "FR", subject: "French", colour: "sky", created_at: iso(-1e5) });
insert("classes", { id: "k1", course_id: "c1", name: "French A", teacher_id: "t1", join_code: "FR-1", duration_min: 60, alert_min: 30, created_at: iso(-1e5) });
insert("enrolments", { id: "e1", class_id: "k1", student_id: "s1", start_date: "2027-01-01", status: "active" });
insert("enrolments", { id: "e2", class_id: "k1", student_id: "s2", start_date: "2027-01-01", status: "left" });
const lesson = (id: string, at: number, status = "scheduled") => insert("lessons", { id, class_id: "k1", title: id, starts_at: iso(at), ends_at: iso(at + 60), status, room: "Room 2", link_url: "https://meet.example.test/x" });
lesson("soon", 25); lesson("later", 45); lesson("past", -5); lesson("off", 10, "cancelled");

test("alerts the teacher and active students for lessons within the alert window, once", () => {
  assert.equal(sendLessonReminders(now), 2);
  const n = all<any>("SELECT user_id, title, body FROM notifications ORDER BY user_id");
  assert.deepEqual(n.map((x) => x.user_id), ["s1", "t1"]);
  assert.match(n[0].title, /French A starts in 25 minutes/);
  assert.match(n[0].body, /Location: Room 2/); assert.match(n[0].body, /Link: https:\/\/meet/);
  assert.equal(sendLessonReminders(now), 0, "no repeat alert");
});
test("later lessons are alerted when their window opens", () => {
  assert.equal(sendLessonReminders(new Date(now.getTime() + 15 * 60_000)), 2);
});
test("a class with alerts off sends nothing", () => {
  run("UPDATE classes SET alert_min=NULL"); lesson("quiet", 20);
  assert.equal(sendLessonReminders(now), 0);
});

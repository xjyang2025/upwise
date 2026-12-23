// Private tutoring, through the real API: one-to-one students, booking, moving, write-ups, reports and who may see them.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";

process.env.DATABASE_SCHEMA = `upwise_test_tut_${process.pid}`;
const { migrate, insert, one, exec, closeDb } = await import("../src/lib/db.js");
const { hashPassword } = await import("../src/lib/auth.js");
const { createApp } = await import("../src/app.js");
await migrate();
const server = createApp().listen(0, "127.0.0.1");
after(async () => { server.closeAllConnections(); server.close(); await exec(`DROP SCHEMA ${process.env.DATABASE_SCHEMA} CASCADE`); await closeDb(); });
await new Promise((r) => (server.listening ? r(0) : server.once("listening", r)));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

const day = (n: number, h = 0) => new Date(Math.floor(Date.now() / 36e5) * 36e5 + n * 864e5 + h * 36e5).toISOString(), date = (n: number) => day(n).slice(0, 10);
const pw = await hashPassword("Longenough1!");
for (const [id, role] of [["t1", "teacher"], ["t2", "teacher"], ["s1", "student"], ["s2", "student"]]) await insert("users", { id, email: `${id}@example.test`, password_hash: pw, name: `${id} Lee`, role, created_at: day(-100) });
await insert("courses", { id: "c1", name: "English", code: "EN", subject: "English", colour: "info", created_at: day(-100) });
await insert("courses", { id: "c2", name: "Maths", code: "MA", subject: "Maths", colour: "info", created_at: day(-100) });
await insert("topics", { id: "tp1", course_id: "c1", title: "Essays", position: 1 });
await insert("classes", { id: "k1", course_id: "c1", name: "English A", teacher_id: "t1", join_code: "EN-1", duration_min: 60, created_at: day(-100) });
await insert("classes", { id: "k2", course_id: "c2", name: "Maths A", teacher_id: "t2", join_code: "MA-1", duration_min: 60, created_at: day(-100) });
for (const s of ["s1", "s2"]) await insert("enrolments", { id: `e_${s}`, class_id: "k1", student_id: s, start_date: date(-60), status: "active" });
await insert("enrolments", { id: "e_m", class_id: "k2", student_id: "s1", start_date: date(-60), status: "active" });
for (const [i, st] of ["present", "present", "absent"].entries()) { await insert("lessons", { id: `past${i}`, class_id: "k1", title: `Past ${i}`, starts_at: day(-9 + i), ends_at: day(-9 + i, 1), status: "scheduled" }); await insert("attendance", { lesson_id: `past${i}`, student_id: "s1", status: st, recorded_by: "t1", recorded_at: day(-1) }); }
await insert("lessons", { id: "next", class_id: "k1", title: "Next", starts_at: day(3), ends_at: day(3, 1), status: "scheduled" });
const asg = async (id: string, cls: string, course: string, score: number | null, due: number, topic: string | null) => {
  await insert("assignments", { id, course_id: course, topic_id: topic, title: id, kind: "file", category: "homework", due_at: day(due), status: "published", created_by: "t1", created_at: day(-20) });
  await insert("assignment_classes", { assignment_id: id, class_id: cls });
  if (score !== null) await insert("submissions", { id: `sb_${id}`, assignment_id: id, student_id: "s1", attempt: 1, status: "released", score, max_score: 100, submitted_at: day(due - 1), released_at: day(due), created_at: day(due), updated_at: day(due) });
};
await asg("essay1", "k1", "c1", 90, -8, "tp1"); await asg("essay2", "k1", "c1", 80, -5, "tp1"); await asg("skipped", "k1", "c1", null, -4, null); await asg("algebra", "k2", "c2", 20, -5, null);

const jar: Record<string, string> = {};
const api = async (who: string | null, method: string, path: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", "x-upwise": "1", ...(who ? { cookie: jar[who] } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() as any };
};
const signIn = async (u: string) => { const r = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json", "x-upwise": "1" }, body: JSON.stringify({ email: `${u}@example.test`, password: "Longenough1!" }) }); assert.equal(r.status, 200); jar[u] = r.headers.get("set-cookie")!.split(";")[0]; };

test("a tutor adds a one-to-one student with no fixed week, then books lessons at any time", async () => {
  for (const u of ["t1", "t2", "s1", "s2"]) await signIn(u);
  const made = await api("t1", "POST", "/teach/students", { name: "Nia Tan", email: "nia@example.test", guardian_name: "Mrs Tan", guardian_email: "", solo: { subject: "Piano theory", duration_min: 45 } });
  assert.equal(made.status, 200, JSON.stringify(made.body)); assert.ok(made.body.temp_password);
  const k = await one<any>("SELECT * FROM classes WHERE id=?", [made.body.class_id]); assert.equal(k.format, "solo"); assert.equal(k.teacher_id, "t1");
  const slots = [{ starts_at: day(5), duration_min: 45 }, { starts_at: day(8, 3), duration_min: 90 }];
  assert.equal((await api("t2", "POST", `/classes/${k.id}/lessons/book`, { slots })).status, 403, "another tutor can't book here");
  assert.equal((await api("t1", "POST", `/classes/${k.id}/lessons/book`, { slots })).body.ids.length, 2);
  const clash = await api("t1", "POST", `/classes/k1/lessons/book`, { slots: [slots[0]] }); assert.equal(clash.status, 409);
  assert.ok((await api("t1", "GET", "/teach/students")).body.some((s: any) => s.name === "Nia Tan" && s.next_lesson_at));
  assert.ok(!(await api("t2", "GET", "/teach/students")).body.some((s: any) => s.name === "Nia Tan"));
});

test("a student suggests other times; the tutor accepts one and the lesson moves", async () => {
  const opts = [day(4), day(4, 5)];
  const r = await api("s1", "POST", "/lessons/next/reschedule", { reason: "Dentist", options: opts }); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await api("s1", "POST", "/lessons/next/reschedule", { reason: null, options: [] })).status, 409);
  assert.equal((await api("t1", "GET", "/lessons/next")).body.requests[0].reason, "Dentist");
  assert.ok((await api("t1", "GET", "/teach/dashboard")).body.queue.some((q: any) => q.kind === "reschedule"));
  assert.equal((await api("t2", "POST", `/reschedule/${r.body.id}/decide`, { starts_at: opts[1] })).status, 404);
  assert.equal((await api("t1", "POST", `/reschedule/${r.body.id}/decide`, { starts_at: opts[1] })).status, 200);
  const l = await one<any>("SELECT * FROM lessons WHERE id='next'"); assert.equal(l.starts_at, opts[1]); assert.equal(l.ends_at, day(4, 6));
  assert.ok(await one("SELECT 1 FROM notifications WHERE user_id='s2' AND title LIKE 'Lesson moved%'"), "the rest of the class hears too");
});

test("lesson feedback reaches the student, private notes don't", async () => {
  const w = await api("t1", "PUT", "/lessons/past0/writeup", { recap: "Planned an argument.", notes: "Class was tired", students: [{ student_id: "s1", effort: 5, went_well: "Clear thesis", next_step: "Vary sentence openings", private_note: "Call mum" }] });
  assert.equal(w.status, 200, JSON.stringify(w.body));
  const seen = await api("s1", "GET", "/lessons/past0"); assert.equal(seen.body.my_feedback.went_well, "Clear thesis"); assert.equal(seen.body.recap, "Planned an argument.");
  assert.ok(!JSON.stringify(seen.body).includes("Call mum") && !JSON.stringify(seen.body).includes("tired"));
});

test("a report covers the chosen dates and only the tutor's own classes", async () => {
  const id = (await api("t1", "POST", "/reports", { student_id: "s1", from: date(-10), to: date(0) })).body.id;
  const r = (await api("t1", "GET", `/reports/${id}`)).body, d = r.data;
  assert.deepEqual([d.attendance.present, d.attendance.absent, d.attendance.rate], [2, 1, 67]);
  assert.deepEqual([d.homework.set, d.homework.handed_in, d.homework.missing[0].title], [3, 2, "skipped"]);
  assert.equal(d.average, 85, "maths belongs to another tutor"); assert.equal(d.topics[0].title, "Essays");
  assert.ok(r.content.strengths.some((x: string) => x.includes("Essays"))); assert.ok(r.content.next_steps.includes("Vary sentence openings"));
  const early = (await api("t1", "POST", "/reports", { student_id: "s1", from: date(-40), to: date(-30), lang: "zh" })).body.id;
  const e = (await api("t1", "GET", `/reports/${early}`)).body; assert.equal(e.data.average, null); assert.match(e.content.summary, /没有课程/);
  assert.equal((await api("t2", "GET", `/reports/${id}`)).status, 404); assert.equal((await api("s1", "GET", `/reports/${id}`)).status, 403);
  assert.equal((await api("t2", "POST", "/reports", { student_id: "s2", from: date(-10), to: date(0) })).status, 404);
});

test("a parent opens the shared link without an account, and hidden sections stay hidden", async () => {
  const { id } = (await api("t1", "GET", "/reports?student_id=s1")).body.find((r: any) => r.period_to === date(0));
  const r = (await api("t1", "GET", `/reports/${id}`)).body;
  await api("t1", "PATCH", `/reports/${id}`, { content: { ...r.content, message: "Lovely term.", show: { ...r.content.show, homework: false } } });
  const token = (await api("t1", "POST", `/reports/${id}/share`, { days: 30 })).body.share.path.replace("/r/", "");
  const p = await api(null, "GET", `/shared/reports/${token}`); assert.equal(p.status, 200); assert.equal(p.body.content.message, "Lovely term."); assert.equal(p.body.data.homework.set, 0);
  assert.ok(!JSON.stringify(p.body).includes("Call mum") && !JSON.stringify(p.body).includes("example.test"));
  assert.equal((await api("t1", "GET", `/reports/${id}`)).body.views, 1);
  await api("t1", "DELETE", `/reports/${id}/share`); assert.equal((await api(null, "GET", `/shared/reports/${token}`)).status, 404);
  assert.equal((await api("t1", "POST", `/reports/${id}/email`, { to: "a@b.co" })).status, 400, "no email set up: says so");
});

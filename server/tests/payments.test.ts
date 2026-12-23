// Tutors recording payments their own way, through the real API: per lesson, per month, per term and own arrangements.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";

process.env.DATABASE_SCHEMA = `upwise_test_pay_${process.pid}`;
const { migrate, insert, one, exec, closeDb } = await import("../src/lib/db.js");
const { hashPassword } = await import("../src/lib/auth.js");
const { createApp } = await import("../src/app.js");
const { saveSetting, getSettings } = await import("../src/lib/settings.js");
await migrate();
const server = createApp().listen(0, "127.0.0.1");
after(async () => { server.closeAllConnections(); server.close(); await exec(`DROP SCHEMA ${process.env.DATABASE_SCHEMA} CASCADE`); await closeDb(); });
await new Promise((r) => (server.listening ? r(0) : server.once("listening", r)));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

const at = "2026-01-01T00:00:00.000Z", pw = await hashPassword("Longenough1!");
for (const [id, role] of [["boss", "admin"], ["t1", "teacher"], ["t2", "teacher"], ["ana", "student"], ["ben", "student"]]) await insert("users", { id, email: `${id}@example.test`, password_hash: pw, name: `${id} Lee`, role, created_at: at });
await insert("courses", { id: "c1", name: "English", code: "EN", subject: "English", colour: "info", created_at: at });
const cls = (id: string, teacher: string, mode: string, fee: number) => insert("classes", { id, course_id: "c1", name: id, teacher_id: teacher, join_code: id, duration_min: 60, fee_mode: mode, fee_cents: fee, created_at: at });
await cls("eng", "t1", "lesson", 5000); await cls("solo", "t1", "term", 0); await cls("other", "t2", "month", 20000);
for (const [k, s] of [["eng", "ana"], ["eng", "ben"], ["solo", "ben"], ["other", "ana"]]) await insert("enrolments", { id: `e_${k}_${s}`, class_id: k, student_id: s, start_date: "2026-01-01", status: "active" });
const lesson = async (id: string, k: string, day: string, marks: Record<string, string>) => {
  await insert("lessons", { id, class_id: k, title: id, starts_at: `${day}T04:00:00.000Z`, ends_at: `${day}T05:00:00.000Z`, status: "scheduled" });
  for (const [s, status] of Object.entries(marks)) await insert("attendance", { lesson_id: id, student_id: s, status, recorded_by: "t1", recorded_at: at });
};
await lesson("l1", "eng", "2026-03-02", { ana: "present", ben: "absent" }); await lesson("l2", "eng", "2026-03-09", { ana: "late", ben: "present" });
await lesson("l3", "eng", "2026-04-06", { ana: "present", ben: "present" }); await lesson("p1", "solo", "2026-03-05", { ben: "present" }); await lesson("p2", "solo", "2026-03-12", { ben: "present" });

const jar: Record<string, string> = {};
const api = async (who: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", "x-upwise": "1", cookie: jar[who] ?? "" }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() as any };
};
for (const u of ["boss", "t1", "t2", "ana"]) { const r = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json", "x-upwise": "1" }, body: JSON.stringify({ email: `${u}@example.test`, password: "Longenough1!" }) }); jar[u] = r.headers.get("set-cookie")!.split(";")[0]; }
const row = async (who: string, month: string, cls: string, s: string) => (await api(who, "GET", `/pay?month=${month}`)).body.rows.find((r: any) => r.class_id === cls && r.student_id === s);
const pay = (who: string, class_id: string, student_id: string, amount_cents: number, month = "2026-03", extra = {}) => api(who, "POST", "/pay/payments", { class_id, student_id, amount_cents, method: "cash", paid_on: "2026-03-10", month, ...extra });

test("per lesson: attended lessons are owed, and part payments count down", async () => {
  let a = await row("t1", "2026-03", "eng", "ana"); assert.deepEqual([a.mode, a.quantity, a.total_cents, a.outstanding_cents], ["lesson", 2, 10000, 10000]);
  assert.equal((await pay("t1", "eng", "ana", 5000)).status, 200);
  a = await row("t1", "2026-03", "eng", "ana"); assert.deepEqual([a.paid_cents, a.outstanding_cents], [5000, 5000]);
  assert.equal((await row("t1", "2026-03", "eng", "ben")).outstanding_cents, 5000, "an absence isn't charged");
  // The office sees the same money on the student's monthly bill.
  const s = (await api("boss", "GET", "/admin/fees/monthly/2026-03")).body.students.find((x: any) => x.student_id === "ana"); assert.equal(s.paid_cents, 5000);
});

test("a tutor reaches only their own classes, and students and other tutors nothing", async () => {
  const mine = (await api("t1", "GET", "/pay?month=2026-03")).body.rows; assert.ok(mine.length && mine.every((r: any) => r.class_id !== "other"));
  assert.equal((await pay("t1", "other", "ana", 100)).status, 403); assert.equal((await pay("t2", "eng", "ana", 100)).status, 403);
  assert.equal((await api("ana", "GET", "/pay")).status, 403);
  assert.equal((await api("t2", "GET", "/pay/history")).body.length, 0);
  assert.equal((await pay("t2", "other", "ben", 100)).status, 400, "not enrolled there");
});

test("one student can pay by the month from April, and March stays as it was billed", async () => {
  assert.equal((await api("t1", "PUT", "/pay/plan", { class_id: "eng", student_id: "ana", from_month: "2026-04", fee_mode: "month", fee_cents: 18000 })).status, 200);
  assert.equal((await row("t1", "2026-03", "eng", "ana")).total_cents, 10000);
  const apr = await row("t1", "2026-04", "eng", "ana"); assert.deepEqual([apr.mode, apr.total_cents, apr.own], ["month", 18000, true]);
  assert.equal((await row("t1", "2026-04", "eng", "ben")).mode, "lesson");
  const bill = (await api("boss", "GET", "/admin/fees/monthly/2026-04")).body.students.find((x: any) => x.student_id === "ana"); assert.equal(bill.total_cents, 18000 + 20000);
});

test("a new class fee starts from its month and leaves old bills and personal arrangements alone", async () => {
  assert.equal((await api("t1", "PUT", "/pay/plan", { class_id: "eng", from_month: "2026-04", fee_mode: "lesson", fee_cents: 6000 })).status, 200);
  assert.equal((await row("t1", "2026-03", "eng", "ben")).total_cents, 5000); assert.equal((await row("t1", "2026-04", "eng", "ben")).total_cents, 6000);
  assert.equal((await row("t1", "2026-04", "eng", "ana")).total_cents, 18000);
  await api("t1", "PUT", "/pay/plan", { class_id: "eng", student_id: "ana", follow_class: true, from_month: "2026-04" });
  const a = await row("t1", "2026-04", "eng", "ana"); assert.deepEqual([a.mode, a.total_cents, a.own], ["lesson", 6000, false]);
});

test("own arrangement: the tutor adds what is owed, and lessons since the last payment are counted", async () => {
  await api("t1", "PUT", "/pay/plan", { class_id: "solo", student_id: "ben", from_month: "2026-01", fee_mode: "custom", note: "Pays for 10 lessons at a time" });
  let r = await row("t1", "2026-03", "solo", "ben"); assert.deepEqual([r.mode, r.note, r.total_cents, r.quantity], ["custom", "Pays for 10 lessons at a time", 0, 2]);
  assert.equal((await api("t1", "POST", "/pay/charges", { class_id: "solo", student_id: "ben", month: "2026-03", amount_cents: 45000, note: "10 lessons" })).status, 200);
  assert.equal((await pay("t1", "solo", "ben", 45000)).body.month, null);
  r = await row("t1", "2026-05", "solo", "ben"); assert.deepEqual([r.outstanding_cents, r.quantity], [0, 1], "the balance runs on, whatever the month");
});

test("per term: the office's term page shows what the tutor recorded, and the next term can be added", async () => {
  await api("t2", "PUT", "/pay/plan", { class_id: "other", student_id: "ana", from_month: "2026-01", fee_mode: "term", fee_cents: 80000, note: null });
  await pay("t2", "other", "ana", 80000); assert.equal((await row("t2", "2026-06", "other", "ana")).outstanding_cents, 0);
  await api("t2", "POST", "/pay/charges", { class_id: "other", student_id: "ana", month: "2026-06", amount_cents: 80000, note: "Second semester" });
  const t = (await api("boss", "GET", "/admin/fees")).body.rows.find((x: any) => x.class_id === "other"); assert.deepEqual([t.fee_cents, t.paid_cents, t.outstanding_cents], [160000, 80000, 80000]);
});

test("mistakes can be put right by whoever recorded them, and the log remembers", async () => {
  const { id } = (await pay("t1", "eng", "ben", 700)).body;
  assert.equal((await api("t2", "PATCH", `/pay/payments/${id}`, { amount_cents: 1 })).status, 404);
  assert.equal((await api("t1", "PATCH", `/pay/payments/${id}`, { amount_cents: 5000, note: "Paid in full" })).status, 200);
  assert.equal((await row("t1", "2026-03", "eng", "ben")).outstanding_cents, 0);
  assert.equal((await api("t1", "PATCH", `/pay/payments/${id}`, { method: "card" })).status, 200);
  assert.equal((await one<any>("SELECT note FROM fee_payments WHERE id=?", [id])).note, "Paid in full", "changing one thing leaves the rest");
  assert.equal((await api("t1", "DELETE", `/pay/payments/${id}`)).status, 200);
  assert.ok(await one("SELECT 1 FROM audit_logs WHERE action='fee.delete' AND entity_id=?", [id]));
  const office = (await pay("boss", "eng", "ben", 500)).body.id; assert.equal((await api("t1", "DELETE", `/pay/payments/${office}`)).status, 403);
  await api("boss", "DELETE", `/pay/payments/${office}`);
});

test("money the office took for all classes is shared out once, never counted twice", async () => {
  await insert("fee_payments", { id: "whole", class_id: null, month: "2026-04", student_id: "ana", amount_cents: 6000, method: "transfer", paid_on: "2026-04-20", recorded_by: "boss", created_at: at });
  const a = await row("t1", "2026-04", "eng", "ana"); assert.deepEqual([a.office_cents, a.outstanding_cents], [6000, 0]);
  const all = (await api("boss", "GET", "/pay?month=2026-04")).body.rows.filter((r: any) => r.student_id === "ana"); assert.equal(all.reduce((t: number, r: any) => t + r.office_cents, 0), 6000);
});

test("bad amounts are refused, and the administrator can keep payments to the office", async () => {
  assert.equal((await pay("t1", "eng", "ana", 0)).status, 400); assert.equal((await pay("t1", "eng", "ana", 10.5)).status, 400);
  assert.equal((await api("t1", "PUT", "/pay/plan", { class_id: "eng", from_month: "2026-04", fee_mode: "month", fee_cents: 0 })).status, 400);
  await saveSetting("centre", { ...(await getSettings()).centre, tutorsManage: false }, "boss");
  assert.equal((await api("t1", "GET", "/pay")).status, 403); assert.equal((await pay("t1", "eng", "ana", 100)).status, 403); assert.equal((await api("boss", "GET", "/pay")).status, 200);
});

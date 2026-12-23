// Deleting accounts, courses and mistaken payments for good, through the real API.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";

process.env.DATABASE_SCHEMA = `upwise_test_del_${process.pid}`;
const { migrate, insert, one, all, exec, closeDb } = await import("../src/lib/db.js");
const { hashPassword } = await import("../src/lib/auth.js");
const { createApp } = await import("../src/app.js");
await migrate();
const server = createApp().listen(0, "127.0.0.1");
after(async () => { server.closeAllConnections(); server.close(); await exec(`DROP SCHEMA ${process.env.DATABASE_SCHEMA} CASCADE`); await closeDb(); });
await new Promise((r) => (server.listening ? r(0) : server.once("listening", r)));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

const at = "2026-01-01T00:00:00.000Z", pw = await hashPassword("Longenough1!");
for (const [id, role] of [["boss", "admin"], ["boss2", "admin"], ["t1", "teacher"], ["t2", "teacher"], ["ana", "student"], ["ben", "student"]]) await insert("users", { id, email: `${id}@example.test`, password_hash: pw, name: `${id} Lee`, role, created_at: at });
for (const [id, k, t] of [["c1", "eng", "t1"], ["c2", "maths", "t2"]]) {
  await insert("courses", { id, name: `Course ${id}`, code: id, subject: "English", colour: "info", created_at: at });
  await insert("classes", { id: k, course_id: id, name: k, teacher_id: t, join_code: k, duration_min: 60, fee_mode: "month", fee_cents: 10000, created_at: at });
  await insert("lessons", { id: `l_${k}`, class_id: k, title: k, starts_at: "2026-03-02T04:00:00.000Z", ends_at: "2026-03-02T05:00:00.000Z", status: "scheduled" });
  for (const s of ["ana", "ben"]) {
    await insert("enrolments", { id: `e_${k}_${s}`, class_id: k, student_id: s, start_date: "2026-01-01", status: "active" });
    await insert("attendance", { lesson_id: `l_${k}`, student_id: s, status: "present", recorded_by: t, recorded_at: at });
    await insert("fee_payments", { id: `p_${k}_${s}`, class_id: k, student_id: s, amount_cents: 2500, method: "cash", paid_on: "2026-03-10", month: "2026-03", recorded_by: t, created_at: at });
  }
  await insert("assignments", { id: `a_${k}`, course_id: id, title: k, kind: "file", status: "published", due_at: at, created_by: t, created_at: at });
}
// Ana's file shares its bytes with a material, so the bytes must outlive Ana. Ben's bytes are only Ben's.
const file = async (id: string, owner: string, sha256: string) => { await exec(`INSERT INTO file_blobs (sha256, data) VALUES ('${sha256}', 'x') ON CONFLICT DO NOTHING`); await insert("files", { id, owner_id: owner, original_name: id, mime: "text/plain", ext: "txt", size: 1, sha256, storage_path: "", purpose: "submission", created_at: at }); };
await file("f_ana", "ana", "shared"); await file("f_mat", "t2", "shared"); await file("f_ben", "ben", "bens");
await insert("materials", { id: "m1", course_id: "c2", title: "Notes", kind: "notes", file_id: "f_mat", uploaded_by: "t2", created_at: at });
for (const [id, a, s, f] of [["s1", "a_eng", "ana", "f_ana"], ["s2", "a_eng", "ben", "f_ben"]]) await insert("submissions", { id, assignment_id: a, student_id: s, attempt: 1, status: "released", score: 8, max_score: 10, file_id: f, marked_by: "t1", submitted_at: at, released_at: at, created_at: at, updated_at: at });

const jar: Record<string, string> = {};
const api = async (who: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", "x-upwise": "1", cookie: jar[who] ?? "" }, body: body ? JSON.stringify(body) : undefined });
  if (r.headers.get("set-cookie")) jar[who] = r.headers.get("set-cookie")!.split(";")[0];
  return { status: r.status, body: await r.json() as any };
};
for (const u of ["boss", "boss2", "t1", "ana"]) assert.equal((await api(u, "POST", "/auth/login", { email: `${u}@example.test`, password: "Longenough1!" })).status, 200);
const left = async (table: string, where = "TRUE") => Number((await one<any>(`SELECT COUNT(*) n FROM ${table} WHERE ${where}`))!.n);

test("mistaken payments go together, only if the total still matches, and balances come back", async () => {
  const owed = async () => (await api("boss", "GET", "/admin/fees/monthly/2026-03")).body.students.map((s: any) => [s.student_id, s.outstanding_cents]);
  assert.deepEqual(await owed(), [["ana", 15000], ["ben", 15000]]);
  const ids = ["p_eng_ana", "p_maths_ana"];
  assert.equal((await api("t1", "POST", "/admin/fees/payments/delete", { ids, total_cents: 5000 })).status, 404);
  assert.equal((await api("boss", "POST", "/admin/fees/payments/delete", { ids, total_cents: 4000 })).status, 409);
  assert.equal((await api("boss", "POST", "/admin/fees/payments/delete", { ids: [...ids, "gone"], total_cents: 5000 })).status, 409);
  assert.equal(await left("fee_payments"), 4, "a refusal deletes nothing");
  assert.equal((await api("boss", "POST", "/admin/fees/payments/delete", { ids, total_cents: 5000 })).body.deleted, 2);
  assert.deepEqual(await owed(), [["ana", 20000], ["ben", 15000]]);
  assert.equal(await left("audit_logs", "action='fee.delete' AND details_json LIKE '%2500%'"), 2, "the log keeps what was removed");
});

test("a student is deleted with their work and files, and nobody else's", async () => {
  for (const who of ["t1", "ana"]) assert.equal((await api(who, "POST", "/admin/users/ben/delete", { confirm: "ben Lee" })).status, 404);
  const d = (await api("boss", "GET", "/admin/users/ben/deletion")).body;
  assert.deepEqual([d.lose.submissions, d.lose.marks, d.lose.files, d.lose.payments, d.lose.payments_cents, d.lose.attendance], [1, 1, 1, 2, 5000, 2]);
  assert.equal((await api("boss", "POST", "/admin/users/ben/delete", { confirm: "ana Lee" })).status, 400);
  assert.equal(await left("users", "id='ben'"), 1);
  for (const id of ["ben", "ana"]) { const r = await api("boss", "POST", `/admin/users/${id}/delete`, { confirm: `${id} lee` }); assert.equal(r.status, 200, JSON.stringify(r.body)); }
  assert.deepEqual([await left("submissions"), await left("fee_payments"), await left("enrolments"), await left("attendance")], [0, 0, 0, 0]);
  assert.deepEqual((await all<any>("SELECT sha256 FROM file_blobs")).map((r) => r.sha256), ["shared"], "bytes a material still uses are kept");
  assert.deepEqual([await left("assignments"), await left("files")], [2, 1]);
  assert.equal((await api("ana", "GET", "/auth/me")).body.user ?? null, null, "signed out at once");
});

test("a tutor's classes and materials pass to the person chosen", async () => {
  assert.equal((await api("boss", "POST", "/admin/users/t2/delete", { confirm: "t2 Lee", to: "t2" })).status, 400);
  const r = await api("boss", "POST", "/admin/users/t2/delete", { confirm: "t2 Lee", to: "t1" }); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([(await one<any>("SELECT teacher_id x FROM classes WHERE id='maths'"))!.x, (await one<any>("SELECT uploaded_by x FROM materials"))!.x, (await one<any>("SELECT created_by x FROM assignments WHERE id='a_maths'"))!.x], ["t1", "t1", "t1"]);
});

test("an administrator can remove another, never themselves, so one always remains", async () => {
  assert.equal((await api("boss", "POST", "/admin/users/boss/delete", { confirm: "boss Lee" })).status, 400);
  const both = await Promise.all([api("boss", "POST", "/admin/users/boss2/delete", { confirm: "boss2 Lee" }), api("boss2", "POST", "/admin/users/boss/delete", { confirm: "boss Lee" })]);
  assert.equal(both.filter((r) => r.status === 200).length, 1); assert.equal(await left("users", "role='admin'"), 1);
});

test("a course is deleted with everything in it, and other courses stay", async () => {
  const who = await left("users", "id='boss'") ? "boss" : "boss2";
  const d = (await api(who, "GET", "/admin/courses/c2/deletion")).body; assert.deepEqual([d.lose.classes, d.lose.assignments, d.lose.materials, d.lose.lessons], [1, 1, 1, 1]);
  assert.equal((await api(who, "POST", "/admin/courses/c2/delete", { confirm: "course" })).status, 400);
  const r = await api(who, "POST", "/admin/courses/c2/delete", { confirm: "Course c2" }); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([await left("courses"), await left("classes"), await left("assignments"), await left("materials"), await left("files"), await left("file_blobs")], [1, 1, 1, 0, 0, 0]);
  assert.equal(await left("audit_logs", "action='course.delete'"), 1);
});

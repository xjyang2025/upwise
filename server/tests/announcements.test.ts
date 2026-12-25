// Announcements for teachers only or students only never reach the other side: not the list, the home page, a notification or an email.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";

process.env.DATABASE_SCHEMA = `upwise_test_ann_${process.pid}`;
const { migrate, insert, all, exec, closeDb } = await import("../src/lib/db.js");
const { hashPassword } = await import("../src/lib/auth.js");
const { createApp } = await import("../src/app.js");
await migrate();
const server = createApp().listen(0, "127.0.0.1");
after(async () => { server.closeAllConnections(); server.close(); await exec(`DROP SCHEMA ${process.env.DATABASE_SCHEMA} CASCADE`); await closeDb(); });
await new Promise((r) => (server.listening ? r(0) : server.once("listening", r)));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

const at = new Date().toISOString(), pw = await hashPassword("Longenough1!"), jar: Record<string, string> = {};
for (const [id, role] of [["boss", "admin"], ["boss2", "admin"], ["t1", "teacher"], ["s1", "student"]]) await insert("users", { id, email: `${id}@example.test`, password_hash: pw, name: id, role, created_at: at });
await insert("courses", { id: "c1", name: "English", code: "EN", subject: "English", colour: "info", created_at: at });
await insert("classes", { id: "k1", course_id: "c1", name: "English A", teacher_id: "t1", join_code: "EN-1", duration_min: 60, created_at: at });
await insert("enrolments", { id: "e1", class_id: "k1", student_id: "s1", start_date: at.slice(0, 10), status: "active" });
// Posted before audiences existed, so it carries no audience of its own.
await insert("announcements", { id: "old", author_id: "boss", title: "Old", body: "x", created_at: at });

const api = async (who: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "x-upwise": "1", "content-type": "application/json", cookie: jar[who] ?? "" }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.getSetCookie(); if (set.length) jar[who] = set.map((c) => c.split(";")[0]).join("; ");
  return { status: r.status, body: await r.json() as any };
};
for (const u of ["boss", "boss2", "t1", "s1"]) assert.equal((await api(u, "POST", "/auth/login", { email: `${u}@example.test`, password: "Longenough1!" })).status, 200);
const post = (who: string, title: string, more = {}) => api(who, "POST", "/announcements", { title, body: `${title} body`, ...more });
const titles = async (who: string) => (await api(who, "GET", "/announcements")).body.map((a: any) => a.title).sort();
const told = async (id: string) => (await all<any>("SELECT title FROM notifications WHERE user_id=? AND type='announcement' ORDER BY title", [id])).map((n) => n.title);

test("each side sees and is told about only its own announcements", async () => {
  assert.equal((await post("boss", "For teachers", { audience: "teachers" })).body.notified, 1);
  assert.equal((await post("boss", "For students", { audience: "students" })).body.notified, 1);
  assert.equal((await post("boss", "For all")).body.notified, 2);
  assert.equal((await post("t1", "For class", { class_id: "k1" })).body.notified, 1);
  assert.deepEqual(await titles("t1"), ["For all", "For class", "For teachers", "Old"]);
  assert.deepEqual(await titles("s1"), ["For all", "For class", "For students", "Old"]);
  assert.deepEqual(await titles("boss2"), ["For all", "For class", "For students", "For teachers", "Old"]);
  assert.deepEqual(await told("t1"), ["For all", "For teachers"]);
  assert.deepEqual(await told("s1"), ["For all", "For class", "For students"]);
  const home = await api("s1", "GET", "/me/dashboard");
  assert.equal(home.status, 200);
  assert.ok(home.body.announcements.length && !JSON.stringify(home.body.announcements).includes("For teachers"));
});

test("only an administrator picks a group, and a teachers' post is never emailed to parents", async () => {
  assert.equal((await post("t1", "No", { audience: "students" })).status, 403);
  assert.equal((await post("s1", "No", { audience: "students" })).status, 403);
  assert.equal((await post("boss", "No", { audience: "teachers", class_id: "k1" })).status, 400);
  assert.equal((await post("boss", "No", { audience: "teachers", notify_guardians: true })).status, 400);
  assert.equal((await post("boss", "No", { audience: "parents" })).status, 400);
});

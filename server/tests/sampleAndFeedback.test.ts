// The administrator's sample accounts stay apart from every real record, and feedback reaches administrators only.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";

process.env.DATABASE_SCHEMA = `upwise_test_smp_${process.pid}`; process.env.SMTP_HOST = "127.0.0.1"; process.env.SMTP_PORT = "9"; // email "works", so silence would be a choice
const { migrate, insert, one, all, exec, closeDb, inSample, isSample, sampleSchema, tx } = await import("../src/lib/db.js");
const { hashPassword } = await import("../src/lib/auth.js");
const { createApp } = await import("../src/app.js");
const { getSettings, saveSetting } = await import("../src/lib/settings.js");
const { sendEmail } = await import("../src/services/notify.js");
await migrate();
const server = createApp().listen(0, "127.0.0.1");
after(async () => { server.closeAllConnections(); server.close(); await exec(`DROP SCHEMA IF EXISTS ${sampleSchema} CASCADE; DROP SCHEMA ${process.env.DATABASE_SCHEMA} CASCADE`); await closeDb(); });
await new Promise((r) => (server.listening ? r(0) : server.once("listening", r)));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

const at = new Date().toISOString(), pw = await hashPassword("Longenough1!");
for (const [id, role] of [["boss", "admin"], ["boss2", "admin"], ["t1", "teacher"], ["s1", "student"], ["s2", "student"]]) await insert("users", { id, email: `${id}@example.test`, password_hash: pw, name: `${id} Lee`, role, created_at: at });
await insert("courses", { id: "c1", name: "English", code: "EN", subject: "English", colour: "info", created_at: at });
await insert("classes", { id: "k1", course_id: "c1", name: "English A", teacher_id: "t1", join_code: "EN-1", duration_min: 60, created_at: at });
await insert("enrolments", { id: "e1", class_id: "k1", student_id: "s1", start_date: at.slice(0, 10), status: "active" });

const jar: Record<string, Record<string, string>> = {};
const call = async (who: string, method: string, path: string, body?: unknown) => {
  const form = body instanceof FormData, r = await fetch(base + path, { method, headers: { "x-upwise": "1", ...(form || !body ? {} : { "content-type": "application/json" }), cookie: Object.entries(jar[who] ?? {}).map(([k, v]) => `${k}=${v}`).join("; ") }, body: form ? body as FormData : body ? JSON.stringify(body) : undefined });
  for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(";")[0].split("="); jar[who] ??= {}; if (v) jar[who][k] = v; else delete jar[who][k]; }
  return r;
};
const api = async (...a: Parameters<typeof call>) => { const r = await call(...a); return { status: r.status, body: await r.json() as any }; };
for (const u of ["boss", "boss2", "t1", "s1", "s2"]) assert.equal((await api(u, "POST", "/auth/login", { email: `${u}@example.test`, password: "Longenough1!" })).status, 200);
/** Every real table, counted and fingerprinted, apart from the two that are meant to change. */
const real = async (skip: string[] = []) => { const out: Record<string, string> = {};
  for (const { t } of await all<any>("SELECT table_name t FROM information_schema.tables WHERE table_schema=? ORDER BY 1", [process.env.DATABASE_SCHEMA])) if (!["audit_logs", ...skip].includes(t)) out[t] = (await one<any>(`SELECT COUNT(*) || ' ' || COALESCE(md5(string_agg(x::text, '|' ORDER BY x::text)), '') v FROM ${t} x`)).v;
  return out; };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const send = (message: string, file?: [Buffer, string]) => { const f = new FormData(); f.set("kind", "problem"); f.set("message", message); if (file) f.set("image", new Blob([new Uint8Array(file[0])]), file[1]); return f; };

test("only an administrator can open the sample, and it hangs on their own sign-in", async () => {
  for (const u of ["t1", "s1"]) { assert.equal((await api(u, "POST", "/sample/enter", { role: "teacher" })).status, 403); assert.equal((await api(u, "GET", "/sample")).status, 403); }
  assert.equal((await api("nobody", "POST", "/sample/enter", { role: "teacher" })).status, 401);
  assert.equal((await api("boss", "GET", "/sample")).body.ready, false);
  assert.equal((await api("boss", "POST", "/sample/enter", { role: "teacher" })).status, 200);
  const me = (await api("boss", "GET", "/auth/me")).body.user; assert.deepEqual([me.role, me.sample], ["teacher", true]);
  // The sample's cookie without an administrator behind it opens nothing.
  jar.thief = { ...jar.s1, upwise_sample: jar.boss.upwise_sample }; assert.equal((await api("thief", "GET", "/auth/me")).body.user.id, "s1");
  jar.thief = { upwise_sample: jar.boss.upwise_sample }; assert.equal((await api("thief", "GET", "/auth/me")).body.user, null);
  // The made-up people can't sign in at the front door, and the other administrator is still themselves.
  assert.equal((await api("x", "POST", "/auth/login", { email: "rachel.tan@upwise.demo", password: "x" })).status, 401);
  assert.equal((await api("boss2", "GET", "/auth/me")).body.user.role, "admin");
});

test("nothing done in the sample touches a real record", async () => {
  const before = await real();
  const students = (await api("boss", "GET", "/teach/students")).body; assert.ok(students.length > 5 && students.every((s: any) => s.email.endsWith("@upwise.demo")));
  assert.equal((await api("boss", "GET", "/classes/k1")).status, 404, "real classes can't be seen from inside");
  assert.equal((await api("boss", "GET", "/admin/users")).status, 404);
  const k = (await api("boss", "GET", "/classes")).body[0];
  assert.equal((await api("boss", "POST", "/teach/students", { name: "Made Up", email: "s1@example.test", class_id: k.id })).status, 200, "even a real person's address is free in there");
  const f = new FormData(); f.set("course_id", k.course_id); f.set("title", "Uploaded in the sample"); f.set("kind", "notes"); f.set("file", new Blob([new Uint8Array(png)]), "a.png"); // an upload loses its async context
  const up = await api("boss", "POST", "/materials", f); assert.equal(up.status, 200, JSON.stringify(up.body));
  const row = (await api("boss", "GET", "/pay")).body.rows.find((r: any) => r.active);
  assert.equal((await api("boss", "POST", "/pay/payments", { class_id: row.class_id, student_id: row.student_id, amount_cents: 100, method: "cash", paid_on: "2026-03-10", month: "2026-03" })).status, 200);
  await call("boss", "PATCH", "/auth/prefs", { night: true });
  assert.deepEqual(await real(), before);
  assert.ok(await inSample(() => one("SELECT 1 FROM materials WHERE title='Uploaded in the sample'")));
  // Real requests at the same moment stay real.
  const mixed = await Promise.all(Array.from({ length: 20 }, (_, i) => api(i % 2 ? "boss" : "t1", "GET", "/teach/students")));
  for (const [i, r] of mixed.entries()) assert.equal(r.body.some((s: any) => s.id === "s1"), !(i % 2));
});

test("the sample keeps its own settings, sends no email and has no password to change", async () => {
  await inSample(async () => { await saveSetting("centre", { ...(await getSettings()).centre, name: "Changed in the sample" }, "x"); assert.ok(isSample()); assert.equal((await sendEmail("a@example.test", "Hi", "x", "x", null)).status, "not_configured"); });
  assert.notEqual((await getSettings()).centre.name, "Changed in the sample");
  await tx(async () => { await inSample(async () => assert.equal((await getSettings()).centre.name, "Changed in the sample")); assert.equal((await one<any>("SELECT COUNT(*) n FROM users")).n, 5); });
  assert.equal((await api("boss", "POST", "/auth/password", { current: "a", next: "Another1234" })).status, 403);
});

test("switching to the student, leaving, and starting afresh", async () => {
  await api("boss", "POST", "/sample/enter", { role: "student" }); assert.equal((await api("boss", "GET", "/auth/me")).body.user.role, "student");
  await api("boss", "POST", "/sample/leave"); await api("boss", "PATCH", "/auth/prefs", { lang: "zh" });
  await api("boss", "POST", "/sample/enter", { role: "teacher" }); assert.equal((await api("boss", "GET", "/auth/me")).body.user.prefs.lang, "zh", "opens in the administrator's language");
  await api("boss", "POST", "/sample/enter", { role: "student" }); assert.equal((await api("boss", "GET", "/auth/me")).body.user.prefs.lang, "zh");
  assert.equal((await api("boss", "GET", "/pet")).status, 200);
  await api("boss", "POST", "/auth/logout"); const me = (await api("boss", "GET", "/auth/me")).body.user; assert.deepEqual([me.id, me.sample], ["boss", undefined], "signing out of the sample goes back to the administrator");
  const before = await real();
  assert.equal((await api("boss", "POST", "/sample/reset")).status, 200); assert.deepEqual(await real(), before);
  assert.equal(await inSample(() => one("SELECT 1 FROM materials WHERE title='Uploaded in the sample'")), undefined);
});

test("feedback with a picture reaches every administrator, and nobody else", async () => {
  const r = await api("s1", "POST", "/feedback", send("My tutor's page is hard to read", [png, "shot.png"])); assert.equal(r.status, 200);
  const list = (await api("boss2", "GET", "/admin/feedback")).body; assert.deepEqual([list.fresh, list.rows[0].sender_name, list.rows[0].has_image], [1, "s1 Lee", true]);
  for (const a of ["boss", "boss2"]) assert.ok(await one("SELECT 1 FROM notifications WHERE user_id=? AND type='feedback'", [a]));
  assert.equal(await one("SELECT 1 FROM notifications WHERE user_id='t1' AND type='feedback'"), undefined);
  const img = await call("boss", "GET", `/admin/feedback/${r.body.id}/image`); assert.equal(img.headers.get("content-type"), "image/png"); assert.deepEqual(Buffer.from(await img.arrayBuffer()), png);
  for (const u of ["t1", "s2", "s1"]) {
    assert.ok((await call(u, "GET", "/admin/feedback")).status >= 403); assert.equal((await call(u, "GET", `/admin/feedback/${r.body.id}/image`)).status, 404); assert.ok((await call(u, "PATCH", `/admin/feedback/${r.body.id}`, { status: "done" })).status >= 403);
  }
  assert.ok(!JSON.stringify((await api("t1", "GET", "/teach/students/s1")).body).includes("hard to read"));
  assert.equal((await api("t1", "GET", "/feedback/mine")).body.length, 0); assert.equal((await api("s1", "GET", "/feedback/mine")).body.length, 1);
  assert.equal((await api("boss", "PATCH", `/admin/feedback/${r.body.id}`, { status: "done" })).status, 200); assert.equal((await api("s1", "GET", "/feedback/mine")).body[0].status, "done");
});

test("only real pictures of a sensible size are taken, and not without end", async () => {
  assert.equal((await api("s2", "POST", "/feedback", send("Here is a picture", [Buffer.from("<svg onload=alert(1)>"), "x.png"]))).status, 400);
  assert.equal((await api("s2", "POST", "/feedback", send("Here is a picture", [Buffer.concat([png, Buffer.alloc(9 * 1024 * 1024)]), "x.png"]))).status, 400);
  assert.equal((await api("s2", "POST", "/feedback", send("  "))).status, 400);
  for (let i = 0; i < 10; i++) assert.equal((await api("s2", "POST", "/feedback", send(`Number ${i} of many`))).status, 200);
  assert.equal((await api("s2", "POST", "/feedback", send("One more"))).status, 429);
});

test("feedback sent while trying a sample account arrives marked as a sample", async () => {
  await api("boss", "POST", "/sample/enter", { role: "student" });
  assert.equal((await api("boss", "POST", "/feedback", send("Trying it out", [png, "a.png"]))).status, 200);
  await api("boss", "POST", "/sample/leave");
  const x = (await api("boss", "GET", "/admin/feedback")).body.rows.find((f: any) => f.message === "Trying it out"); assert.deepEqual([x.sample, x.user_id, x.sender_name], [1, null, "Mei Chen"]);
  assert.equal(await one("SELECT 1 FROM notifications WHERE user_id='boss2' AND body='Trying it out'"), undefined);
});

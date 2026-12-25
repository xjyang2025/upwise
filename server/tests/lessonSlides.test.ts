// Slide links on a lesson, through the real API: who may add and see them, what is refused, and that nothing else changes.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { pullLinks, slideName } from "../../client/src/lib/slides.js";

process.env.DATABASE_SCHEMA = `upwise_test_sld_${process.pid}`;
const { migrate, insert, one, all, exec, closeDb } = await import("../src/lib/db.js");
const { hashPassword } = await import("../src/lib/auth.js");
const { createApp } = await import("../src/app.js");
await migrate();
const server = createApp().listen(0, "127.0.0.1");
after(async () => { server.closeAllConnections(); server.close(); await exec(`DROP SCHEMA ${process.env.DATABASE_SCHEMA} CASCADE`); await closeDb(); });
await new Promise((r) => (server.listening ? r(0) : server.once("listening", r)));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

const day = (n: number, h = 0) => new Date(Math.floor(Date.now() / 36e5) * 36e5 + n * 864e5 + h * 36e5).toISOString();
const pw = await hashPassword("Longenough1!");
for (const [id, role] of [["t1", "teacher"], ["t2", "teacher"], ["s1", "student"], ["s2", "student"]]) await insert("users", { id, email: `${id}@example.test`, password_hash: pw, name: `${id} Lee`, role, created_at: day(-100) });
await insert("courses", { id: "c1", name: "English", code: "EN", subject: "English", colour: "info", created_at: day(-100) });
await insert("classes", { id: "k1", course_id: "c1", name: "English A", teacher_id: "t1", join_code: "EN-1", duration_min: 60, created_at: day(-100) });
await insert("enrolments", { id: "e1", class_id: "k1", student_id: "s1", start_date: day(-60).slice(0, 10), status: "active" });
await insert("lessons", { id: "old", class_id: "k1", title: "Before slides", starts_at: day(3), ends_at: day(3, 1), status: "scheduled", objectives: "Slides: https://docs.google.com/presentation/d/abc" });

const jar: Record<string, string> = {};
const api = async (who: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", "x-upwise": "1", cookie: jar[who] ?? "" }, body: body ? JSON.stringify(body) : undefined });
  if (path === "/auth/login") jar[who] = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  return { status: r.status, body: await r.json() as any };
};
for (const u of ["t1", "t2", "s1", "s2"]) assert.equal((await api(u, "POST", "/auth/login", { email: `${u}@example.test`, password: "Longenough1!" })).status, 200);
const deck = { title: "Week 1", url: "https://www.canva.com/design/abc/view" };

test("lessons made before slides existed are unchanged and show an empty list", async () => {
  const l = (await api("t1", "GET", "/lessons/old")).body;
  assert.deepEqual(l.slides, []); assert.match(l.objectives, /docs\.google/); assert.equal("slides_json" in l, false);
});

test("the class's tutor attaches slides, and its students see them", async () => {
  assert.equal((await api("t1", "PATCH", "/lessons/old", { slides: [deck, { url: "https://docs.google.com/presentation/d/abc" }] })).status, 200);
  const l = (await api("s1", "GET", "/lessons/old")).body;
  assert.deepEqual(l.slides, [deck, { title: "", url: "https://docs.google.com/presentation/d/abc" }]);
  assert.deepEqual((await api("s1", "GET", "/lessons")).body[0].slides[0], deck);
  assert.equal((await all("SELECT 1 FROM notifications WHERE user_id='s1'")).length, 0, "adding slides doesn't send alerts");
  // Changing something else leaves them alone; an empty list takes them away.
  await api("t1", "PATCH", "/lessons/old", { title: "Renamed" }); assert.equal((await api("t1", "GET", "/lessons/old")).body.slides.length, 2);
  await api("t1", "PATCH", "/lessons/old", { slides: [] }); assert.equal((await one<any>("SELECT slides_json FROM lessons WHERE id='old'")).slides_json, null);
});

test("a new lesson can start with slides", async () => {
  const made = await api("t1", "POST", "/classes/k1/lessons", { title: "New", starts_at: day(6), slides: [deck] });
  assert.equal(made.status, 200, JSON.stringify(made.body)); assert.deepEqual((await api("t1", "GET", `/lessons/${made.body.id}`)).body.slides, [deck]);
});

test("other people can't change or see them, and only web links are taken", async () => {
  assert.equal((await api("t2", "PATCH", "/lessons/old", { slides: [deck] })).status, 403);
  assert.equal((await api("s1", "PATCH", "/lessons/old", { slides: [deck] })).status, 403);
  assert.equal((await api("s2", "GET", "/lessons/old")).status, 404);
  for (const url of ["javascript:alert(1)", "slides.pptx", ""]) assert.equal((await api("t1", "PATCH", "/lessons/old", { slides: [{ title: "", url }] })).status, 400, url);
  assert.equal((await api("t1", "PATCH", "/lessons/old", { slides: Array(11).fill(deck) })).status, 400);
});

test("links are lifted out of objectives without losing the words around them", () => {
  assert.deepEqual(pullLinks("Know the tones\nSlides: https://a.com/x"), { slides: [{ title: "Slides", url: "https://a.com/x" }], rest: "Know the tones" });
  assert.deepEqual(pullLinks("https://a.com/x"), { slides: [{ title: "", url: "https://a.com/x" }], rest: "" });
  assert.deepEqual(pullLinks("课件：https://a.com/x。"), { slides: [{ title: "课件", url: "https://a.com/x" }], rest: "" });
  assert.deepEqual(pullLinks("Compare fractions (https://a.com/x) with a partner."), { slides: [{ title: "", url: "https://a.com/x" }], rest: "Compare fractions with a partner." });
  assert.deepEqual(pullLinks("Slides: https://a.com/x and https://a.com/x2"), { slides: [{ title: "", url: "https://a.com/x" }, { title: "", url: "https://a.com/x2" }], rest: "Slides:  and".replace("  ", " ") });
  assert.deepEqual(pullLinks("No links\n\nhere"), { slides: [], rest: "No links\n\nhere" });
  assert.equal(slideName({ title: "", url: "https://docs.google.com/presentation/d/1" }), "Google Slides");
  assert.equal(slideName({ title: "", url: "https://www.canva.com/design/1" }), "Canva");
});

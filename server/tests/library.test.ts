// Tidying activities and answer keys through the real API: nothing is lost, and what can't be done is left alone with a reason.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import type { AddressInfo } from "node:net";

process.env.DATABASE_SCHEMA = `upwise_test_lib_${process.pid}`;
const { migrate, insert, one, all, run, exec, closeDb } = await import("../src/lib/db.js");
const { hashPassword } = await import("../src/lib/auth.js");
const { createApp } = await import("../src/app.js");
const { currentOf } = await import("../src/services/answerKeys.js");
await migrate();
const server = createApp().listen(0, "127.0.0.1");
after(async () => { server.closeAllConnections(); server.close(); await exec(`DROP SCHEMA ${process.env.DATABASE_SCHEMA} CASCADE`); await closeDb(); });
await new Promise((r) => (server.listening ? r(0) : server.once("listening", r)));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

const day = (n: number) => `2026-01-${String(n).padStart(2, "0")}T00:00:00.000Z`, at = day(1), pw = await hashPassword("Longenough1!");
const PEOPLE = [["t1", "teacher"], ["t2", "teacher"], ["ana", "student"]];
for (const [id, role] of PEOPLE) await insert("users", { id, email: `${id}@example.test`, password_hash: pw, name: id, role, created_at: at });
for (const [c, k, tutor] of [["c1", "k1", "t1"], ["c2", "k2", "t1"], ["c3", "k3", "t2"]]) {
  await insert("courses", { id: c, name: `Course ${c}`, code: c, subject: "French", colour: "info", created_at: at });
  await insert("classes", { id: k, course_id: c, name: k, teacher_id: tutor, join_code: k, duration_min: 60, created_at: at });
}
await insert("enrolments", { id: "e1", class_id: "k1", student_id: "ana", start_date: "2026-01-01", status: "active" });
for (const [id, c] of [["m", "c1"], ["n", "c1"], ["z", "c2"]]) await insert("topics", { id, course_id: c, title: `Topic ${id}`, position: 0 });
const Q = { items: [{ id: "q1", prompt: "?", options: [{ id: "a", text: "yes" }, { id: "b", text: "no" }], correct: ["a"] }] };
const act = (id: string, x: any = {}) => insert("activities", { id, course_id: "c1", topic_id: "m", title: `Mouk ${id}`, type: "mcq", content_json: JSON.stringify(Q), status: "draft", created_by: "t1", created_at: at, updated_at: at, ...x });
const key = (id: string, title: string, x: any = {}) => insert("answer_keys", { id, title, course_id: "c1", owner_id: "t1", status: "confirmed", created_at: at, updated_at: at, ...x });
const hw = (id: string, x: any) => insert("assignments", { id, course_id: "c1", title: `Homework ${id}`, kind: "questions", status: "published", due_at: day(20), created_by: "t1", created_at: day(5), ...x });

const jar: Record<string, string> = {};
const api = async (who: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "x-upwise": "1", cookie: jar[who] ?? "", "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() as any };
};
for (const [u] of PEOPLE) { const r = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json", "x-upwise": "1" }, body: JSON.stringify({ email: `${u}@example.test`, password: "Longenough1!" }) }); jar[u] = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "); }
const ok = async (method: string, path: string, body?: unknown, who = "t1") => { const r = await api(who, method, path, body); assert.equal(r.status, 200, `${path}: ${JSON.stringify(r.body)}`); return r.body; };
const acts = async (q = "") => new Map<string, any>((await ok("GET", `/activities${q}`)).map((x: any) => [x.id, x]));
const keys = async () => new Map<string, any>((await ok("GET", "/answer-keys")).map((k: any) => [k.id, k]));

test("archiving keeps classes and scores, and restoring brings an activity back exactly", async () => {
  await act("live", { status: "published", published_at: day(2) }); await act("idle"); await act("busy", { status: "published" });
  await insert("activity_classes", { activity_id: "live", class_id: "k1", due_at: day(9), published_at: day(2) });
  await insert("activity_attempts", { id: "at1", activity_id: "live", student_id: "ana", started_at: day(3), finished_at: day(3), score: 1, max_score: 1 });
  await hw("open", { kind: "activity", activity_id: "busy" });
  const r = await ok("POST", "/activities/bulk/archive", { ids: ["live", "idle", "busy"] });
  assert.equal(r.done, 2); assert.deepEqual(r.skipped.map((s: any) => s.id), ["busy"], "open homework keeps its activity");
  assert.deepEqual([...(await acts()).keys()], ["busy"], "other pages don't offer archived activities");
  assert.equal((await acts("?all=1")).get("live").status, "archived");
  assert.equal((await one<any>("SELECT COUNT(*) n FROM activity_attempts"))!.n, 1);
  assert.deepEqual((await ok("GET", "/activities", undefined, "ana")).map((x: any) => x.id), []);
  assert.equal((await ok("POST", "/activities/bulk/restore", { ids: ["live", "idle"] })).done, 2);
  const now = await acts();
  assert.deepEqual([now.get("live").status, now.get("live").class_ids, now.get("live").players, now.get("live").last_used, now.get("idle").status], ["published", ["k1"], 1, day(3), "draft"]);
  assert.equal((await one<any>("SELECT due_at FROM activity_classes WHERE activity_id='live'"))!.due_at, day(9));
});

test("moving: any topic of the course, but another course only for what nobody has used", async () => {
  assert.equal((await ok("POST", "/activities/bulk/move", { ids: ["live", "idle"], course_id: "c1", topic_id: "n" })).done, 2);
  assert.equal((await acts()).get("live").topic_title, "Topic n");
  const r = await ok("POST", "/activities/bulk/move", { ids: ["live", "idle"], course_id: "c2", topic_id: "z" });
  assert.deepEqual([r.done, r.skipped.map((s: any) => s.id)], [1, ["live"]]);
  assert.deepEqual([(await acts()).get("live").course_id, (await acts()).get("idle").course_id], ["c1", "c2"]);
  assert.equal((await api("t1", "POST", "/activities/bulk/move", { ids: ["live"], course_id: "c1", topic_id: "z" })).status, 400, "a topic of another course");
  assert.equal((await api("t1", "POST", "/activities/bulk/move", { ids: ["live"], course_id: "c3", topic_id: null })).status, 400, "a course of another tutor");
});

test("only the tutor's own things can be changed", async () => {
  for (const path of ["archive", "restore"]) assert.equal((await api("t2", "POST", `/activities/bulk/${path}`, { ids: ["live"] })).status, 404);
  assert.equal((await api("ana", "POST", "/activities/bulk/archive", { ids: ["live"] })).status, 403);
  await key("mine", "Mine");
  for (const [p, b] of [["bulk/archive", { ids: ["mine"] }], ["bulk/group", { ids: ["mine", "mine"] }], ["mine/ungroup", {}], ["mine/make-current", {}]] as const) assert.equal((await api("t2", "POST", `/answer-keys/${p}`, b)).status, 404, p);
  await run("DELETE FROM answer_keys");
});

test("a key says where it is used, and sits in the topic of its homework until it is given one", async () => {
  await key("old", "Lesson 2"); await key("new", "Lesson 2 fixed", { created_at: day(2) });
  await hw("h1", { answer_key_id: "new", topic_id: "m" }); await insert("assignment_classes", { assignment_id: "h1", class_id: "k1" });
  await act("made", { settings_json: JSON.stringify({ answer_key_id: "new" }) });
  let k = await keys();
  assert.deepEqual(k.get("new").uses.map((u: any) => [u.kind, u.title]), [["homework", "Homework h1"], ["activity", "Mouk made"]]);
  assert.deepEqual([k.get("new").topic_title, k.get("new").class_ids, k.get("old").uses, k.get("old").topic_title], ["Topic m", ["k1"], [], null]);
  await ok("POST", "/answer-keys/bulk/move", { ids: ["old", "new"], course_id: "c1", topic_id: "n" });
  k = await keys(); assert.deepEqual([k.get("old").topic_title, k.get("new").topic_title], ["Topic n", "Topic n"]);
  const r = await ok("POST", "/answer-keys/bulk/move", { ids: ["old", "new"], course_id: "c2", topic_id: null });
  assert.deepEqual([r.done, r.skipped.map((s: any) => s.id)], [1, ["new"]]);
  await ok("POST", "/answer-keys/bulk/move", { ids: ["old"], course_id: "c1", topic_id: "n" });
});

test("versions: the one confirmed last is current, and homework keeps the version it has", async () => {
  await insert("key_items", { id: "i1", answer_key_id: "new", position: 0, label: "1", qtype: "short", answer: "oui", marks: 1 });
  const { id: copy } = await ok("POST", "/answer-keys/new/duplicate");
  let k = await keys();
  assert.deepEqual([k.get("new").current, k.get(copy).current, k.get(copy).version, k.get(copy).versions], [true, false, 2, 2], "a copy isn't current until it is confirmed");
  assert.equal((await api("t1", "POST", `/answer-keys/${copy}/make-current`)).status, 400);
  await ok("POST", `/answer-keys/${copy}/confirm`);
  k = await keys(); assert.deepEqual([k.get("new").current, k.get(copy).current], [false, true]);
  assert.equal((await one<any>("SELECT answer_key_id FROM assignments WHERE id='h1'"))!.answer_key_id, "new");
  await ok("POST", "/answer-keys/new/make-current"); assert.equal((await keys()).get("new").current, true);

  await ok("POST", "/answer-keys/bulk/group", { ids: ["old", copy] });
  k = await keys(); assert.equal(new Set(["old", "new", copy].map((id) => k.get(id).family)).size, 1, "grouping one version brings the others along");
  assert.deepEqual((await ok("GET", "/answer-keys/old")).versions.map((v: any) => [v.id, v.current]), [["old", false], ["new", true], [copy, false]]);
  await ok("POST", "/answer-keys/old/ungroup"); // the key whose id named the group
  k = await keys(); assert.deepEqual([k.get("old").versions, k.get("new").versions, k.get(copy).versions], [1, 2, 2]);
  await key("far", "Other", { course_id: "c2" });
  assert.equal((await api("t1", "POST", "/answer-keys/bulk/group", { ids: ["old", "far"] })).status, 400);
});

test("archiving a key hides it from lists and reminders, and homework still marks with it", async () => {
  await key("draftkey", "Draft's key", { status: "review" }); await hw("d1", { answer_key_id: "draftkey", status: "draft" });
  const r = await ok("POST", "/answer-keys/bulk/archive", { ids: ["new", "draftkey"] });
  assert.deepEqual([r.done, r.skipped.map((s: any) => s.id)], [1, ["draftkey"]]);
  assert.ok((await keys()).get("new").archived_at);
  assert.equal((await ok("GET", "/assignments/h1")).questions.length, 1);
  await ok("POST", "/answer-keys/bulk/restore", { ids: ["new"] });
  assert.equal((await keys()).get("new").archived_at, null);
});

test("copies made before versions existed are grouped, and nothing else is", async () => {
  await run("DELETE FROM assignments"); await run("DELETE FROM answer_keys");
  await insert("files", { id: "f1", owner_id: "t1", original_name: "k.txt", mime: "text/plain", ext: "txt", size: 1, sha256: "s", storage_path: "", purpose: "answer_key", created_at: at });
  await key("a", "Quiz"); await key("a2", "Quiz (copy)", { created_at: day(2) }); await key("a3", "Quiz (copy) (copy)", { created_at: day(3) });
  await key("b", "Scan", { source_file_id: "f1" }); await key("b2", "Scan, corrected", { source_file_id: "f1", created_at: day(2) });
  await key("s1", "Same name"); await key("s2", "Same name", { created_at: day(2) }); await key("o", "Quiz (copy)", { course_id: "c2" });
  await exec(fs.readFileSync(new URL("../src/db/migrations/018_activity_library.sql", import.meta.url), "utf8"));
  const fam = Object.fromEntries((await all<any>("SELECT id, COALESCE(family_id, id) f FROM answer_keys")).map((r) => [r.id, r.f]));
  assert.deepEqual(fam, { a: "a", a2: "a", a3: "a", b: "b", b2: "b", s1: "s1", s2: "s2", o: "o" });
});

test("which version is current", () => {
  const v = (id: string, status: string, created: number, current?: number, archived?: boolean) => ({ id, status, created_at: day(created), current_at: current ? day(current) : null, archived_at: archived ? at : null });
  assert.equal(currentOf([v("a", "confirmed", 1, 9), v("b", "confirmed", 2, 3)]).id, "a", "the last one confirmed, not the last one made");
  assert.equal(currentOf([v("a", "confirmed", 1, 1), v("b", "review", 2)]).id, "a", "an unconfirmed copy never takes over");
  assert.equal(currentOf([v("a", "review", 1), v("b", "review", 2)]).id, "b");
  assert.equal(currentOf([v("a", "confirmed", 1, 9, true), v("b", "confirmed", 2, 3)]).id, "b", "archived versions step aside");
});

test("the tutor's last filters are kept, each list on its own", async () => {
  await ok("PATCH", "/auth/prefs", { list_activities: { status: "draft", sort: "new" } });
  const { prefs } = await ok("PATCH", "/auth/prefs", { list_keys: { use: "unused" } });
  assert.deepEqual([prefs.list_activities, prefs.list_keys], [{ status: "draft", sort: "new" }, { use: "unused" }]);
});

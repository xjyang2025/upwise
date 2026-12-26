// When students see correct answers, practice replays, open questions, and what the tutor sees, through the real API.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";

process.env.DATABASE_SCHEMA = `upwise_test_answers_${process.pid}`;
const { migrate, insert, one, run, exec, closeDb } = await import("../src/lib/db.js");
const { hashPassword } = await import("../src/lib/auth.js");
const { createApp } = await import("../src/app.js");
await migrate();
const server = createApp().listen(0, "127.0.0.1");
after(async () => { server.closeAllConnections(); server.close(); await exec(`DROP SCHEMA ${process.env.DATABASE_SCHEMA} CASCADE`); await closeDb(); });
await new Promise((r) => (server.listening ? r(0) : server.once("listening", r)));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

const at = "2026-01-01T00:00:00.000Z", pw = await hashPassword("Longenough1!");
const later = (h: number) => new Date(Date.now() + h * 36e5).toISOString();
const PEOPLE = [["t1", "teacher"], ["t2", "teacher"], ["ana", "student"], ["ben", "student"], ["cy", "student"]];
for (const [id, role] of PEOPLE) await insert("users", { id, email: `${id}@example.test`, password_hash: pw, name: `${id} Lee`, role, created_at: at });
await insert("courses", { id: "c1", name: "Maths", code: "MA", subject: "Maths", colour: "info", created_at: at });
for (const [k, tutor] of [["k1", "t1"], ["k2", "t2"]]) await insert("classes", { id: k, course_id: "c1", name: k, teacher_id: tutor, join_code: k, duration_min: 60, created_at: at });
for (const s of ["ana", "ben"]) await insert("enrolments", { id: `e_${s}`, class_id: "k1", student_id: s, start_date: "2026-01-01", status: "active" });
await insert("enrolments", { id: "e_cy", class_id: "k2", student_id: "cy", start_date: "2026-01-01", status: "active" });
for (const [i, id] of ["now", "soon", "free"].entries()) await insert("topics", { id, course_id: "c1", title: `Topic ${id}`, position: i });
const lesson = (id: string, topic: string, h: number) => insert("lessons", { id, class_id: "k1", topic_id: topic, title: id, starts_at: later(h), ends_at: later(h + 1) });
await lesson("l1", "now", -48); await lesson("l2", "soon", 48);
const Qs = (n: number, tag: string) => Array.from({ length: n }, (_, i) => ({ id: `${tag}${i}`, prompt: `${tag} ${i}?`, options: [{ id: "a", text: "yes" }, { id: "b", text: "no" }], correct: ["a"], explanation: "because" }));
const game = async (id: string, topic: string | null, day: number, items: any[] = Qs(5, id), type = "mcq") => {
  const when = `2026-01-0${day}T00:00:00.000Z`;
  await insert("activities", { id, course_id: "c1", topic_id: topic, title: `Game ${id}`, type, content_json: JSON.stringify({ items }), status: "published", created_by: "t1", created_at: when, updated_at: when, published_at: when });
  await insert("activity_classes", { activity_id: id, class_id: "k1", published_at: when });
};

const jar: Record<string, string> = {};
const api = async (who: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "x-upwise": "1", cookie: jar[who] ?? "", "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() as any };
};
for (const [u] of PEOPLE) { const r = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json", "x-upwise": "1" }, body: JSON.stringify({ email: `${u}@example.test`, password: "Longenough1!" }) }); jar[u] = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "); }
const ok = async (...a: Parameters<typeof api>) => { const r = await api(...a); assert.equal(r.status, 200, `${a[1]} ${a[2]}: ${JSON.stringify(r.body)}`); return r.body; };

const play = async (id: string, picks: string[], who = "ana") => {
  const s = await ok(who, "POST", `/activities/${id}/start`);
  return ok(who, "POST", `/activities/${id}/finish`, { attempt_id: s.attempt_id, answers: Object.fromEntries(s.view.items.map((i: any, k: number) => [i.id, [picks[k] ?? "b"]])) }).then((r) => ({ ...r, attempt_id: s.attempt_id }));
};
const right = (n: number) => Array(n).fill("a");
const best = async (id: string, who = "ana") => (await ok(who, "GET", "/activities")).find((x: any) => x.id === id).best;
const reveal = (id: string, attempt_id: string, who = "ana") => api(who, "POST", `/activities/${id}/answers`, { attempt_id });

test("a failed game keeps its answers: wrong ones come with a hint, and asking for them is refused", async () => {
  await game("a1", "now", 1);
  const r = await play("a1", right(1));
  assert.equal(r.score, 1);
  assert.deepEqual([r.answers.open, r.answers.can, r.answers.why, r.answers.pass_pct, r.answers.tries_left], [false, false, "pass", 60, 2]);
  for (const x of r.results.filter((x: any) => !x.correct)) { assert.ok(x.hint); assert.equal(x.expected, undefined); assert.equal(x.feedback, undefined); }
  assert.ok(!JSON.stringify(r.results.filter((x: any) => !x.correct)).includes("because"));
  assert.equal((await reveal("a1", r.attempt_id)).status, 400);
  const m = (await ok("ana", "GET", "/mistakes")).filter((x: any) => x.source_id === "a1");
  assert.ok(m.length && m.every((x: any) => x.tomorrow && x.correct_answer === null && x.explanation === null), "the notebook doesn't give them away");
  assert.ok((await ok("ana", "GET", "/mistakes?filter=due")).every((x: any) => x.source_id !== "a1"));
});

test("a wrong answer checked mid-game comes with a hint, not the answer", async () => {
  const s = await ok("ana", "POST", "/activities/a1/start"), id = s.view.items[0].id;
  const r = await ok("ana", "POST", "/activities/a1/check", { attempt_id: s.attempt_id, item_id: id, answer: ["b"] });
  assert.equal(r.correct, false); assert.ok(r.hint); assert.equal(r.expected, undefined); assert.equal(r.feedback, undefined);
});

test("after three failed tries the answers can be opened, and today's replay is practice", async () => {
  await play("a1", right(1)); const third = await play("a1", right(1));
  assert.equal(third.answers.can, true);
  const shown = await reveal("a1", third.attempt_id);
  assert.equal(shown.status, 200); assert.equal(shown.body.answers.open, true);
  assert.ok(shown.body.results.some((x: any) => !x.correct && x.expected !== undefined));
  assert.ok((await ok("ana", "GET", "/mistakes?filter=due")).some((x: any) => x.source_id === "a1" && x.correct_answer));
  const again = await play("a1", right(5));
  assert.equal(again.score, 5); assert.equal(again.practice, true); assert.equal(again.answers.open, true, "nothing to hide twice in one day");
  assert.equal(Number(await best("a1")), 1, "copying the answers doesn't raise the stars");
  // The next day the stars can go up again.
  await run("UPDATE activity_attempts SET answers_seen_at='2026-01-02T00:00:00.000Z' WHERE activity_id='a1' AND answers_seen_at IS NOT NULL");
  const next = await play("a1", right(5));
  assert.equal(next.practice, false); assert.equal(Number(await best("a1")), 5);
});

test("a pass lets the student open the answers or play on for more stars", async () => {
  await game("a2", "now", 2);
  const first = await play("a2", right(3));
  assert.deepEqual([first.answers.open, first.answers.can], [false, true]);
  assert.equal(Number((await play("a2", right(4)), await best("a2"))), 4, "still counts while the answers are closed");
  const full = await play("a2", right(5));
  assert.equal(full.answers.open, true, "full marks: nothing left to hide");
  assert.equal(Number(await best("a2")), 5);
});

test("homework that can still be done keeps the answers closed, even after a pass", async () => {
  await game("a3", "now", 3);
  await insert("assignments", { id: "hw", course_id: "c1", title: "HW", kind: "activity", activity_id: "a3", status: "published", max_marks: 5, max_attempts: 2, due_at: later(48), created_by: "t1", created_at: at });
  await insert("assignment_classes", { assignment_id: "hw", class_id: "k1" });
  const r = await play("a3", right(4));
  assert.deepEqual([r.answers.can, r.answers.why], [false, "homework"]);
  assert.equal((await reveal("a3", r.attempt_id)).status, 400);
  assert.equal((await reveal("a3", r.attempt_id, "ben")).status, 404, "someone else's attempt");
});

test("the tutor sees which option each student chose, per question and per attempt", async () => {
  const a = await ok("t1", "GET", "/activities/a2/analytics"), pick = a.items.flatMap((i: any) => i.picks);
  assert.ok(pick.some((p: any) => p.text === "yes" && p.right) && pick.some((p: any) => p.text === "no" && !p.right));
  const one = await ok("t1", "GET", `/activities/a2/attempts/${a.recent.at(-1).id}`);
  assert.deepEqual(one.rows.map((r: any) => [r.given, r.correct]).slice(2, 4), [["yes", true], ["no", false]]);
  assert.equal(one.rows[3].expected, "yes");
  assert.equal((await api("ana", "GET", `/activities/a2/attempts/${a.recent[0].id}`)).status, 403);
});

test("an open question isn't scored, and the tutor reads the answer", async () => {
  await game("o1", null, 4, [{ kind: "mcq", ...Qs(1, "z")[0] }, { id: "why", kind: "open", prompt: "What did you learn?", answer: "Anything honest" }], "practice");
  const s = await ok("ana", "POST", "/activities/o1/start");
  assert.ok(!JSON.stringify(s.view).includes("Anything honest"));
  const mcq = s.view.items.find((i: any) => i.kind === "mcq").id;
  const r = await ok("ana", "POST", "/activities/o1/finish", { attempt_id: s.attempt_id, answers: { [mcq]: ["a"], why: "I learned to rest." } });
  assert.deepEqual([r.score, r.max], [1, 1]);
  assert.equal((await ok("t1", "GET", "/activities/o1/analytics")).open[0].answers[0].text, "I learned to rest.");
});

test("a topic can be chosen while making and later, but only one of this course", async () => {
  await insert("courses", { id: "c2", name: "Art", code: "AR", subject: "Art", colour: "info", created_at: at });
  await insert("topics", { id: "other-course", course_id: "c2", title: "Paint", position: 0 });
  const make = (topic_id: string) => api("t1", "POST", "/activities", { course_id: "c1", topic_id, type: "mcq", title: "New one", items: [] });
  const made = await make("soon");
  assert.equal(made.status, 200, JSON.stringify(made.body));
  assert.equal((await one<any>("SELECT topic_id FROM activities WHERE id=?", [made.body.id]))!.topic_id, "soon");
  assert.equal((await make("other-course")).status, 400);
  assert.equal((await api("t1", "PATCH", "/activities/a1", { topic_id: "free" })).status, 200, "a played game can change stage");
  assert.equal((await api("t1", "PATCH", "/activities/a1", { topic_id: "other-course" })).status, 400);
});

test("activities whose right answer is always the longest are pointed out", async () => {
  const q = (n: number, long: boolean) => ({ id: `l${n}`, prompt: "?", options: [{ id: "a", text: long ? "the long and careful answer" : "ok" }, { id: "b", text: "short" }, { id: "c", text: "tiny" }], correct: ["a"] });
  await game("easy", "now", 5, [q(1, true), q(2, true), q(3, true), q(4, false)]); await game("fair", "now", 6, [q(1, true), q(2, true), q(3, false), q(4, false)]);
  const list = await ok("t1", "GET", "/activities");
  assert.deepEqual(["easy", "fair"].map((id) => list.find((x: any) => x.id === id).guessable), [true, false]);
});

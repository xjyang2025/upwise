// Homework that mixes several types, and time limits on any type, through the real API.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";

process.env.DATABASE_SCHEMA = `upwise_test_work_${process.pid}`;
const { migrate, insert, one, all, run, exec, closeDb } = await import("../src/lib/db.js");
const { hashPassword } = await import("../src/lib/auth.js");
const { createApp } = await import("../src/app.js");
const { sweepWork } = await import("../src/services/work.js");
const { processSubmission } = await import("../src/services/marking/service.js");
await migrate();
const server = createApp().listen(0, "127.0.0.1");
after(async () => { server.closeAllConnections(); server.close(); await exec(`DROP SCHEMA ${process.env.DATABASE_SCHEMA} CASCADE`); await closeDb(); });
await new Promise((r) => (server.listening ? r(0) : server.once("listening", r)));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

const at = "2026-01-01T00:00:00.000Z", pw = await hashPassword("Longenough1!");
const later = (h: number) => new Date(Date.now() + h * 36e5).toISOString();
for (const [id, role] of [["t1", "teacher"], ["t2", "teacher"], ["ana", "student"], ["ben", "student"]]) await insert("users", { id, email: `${id}@example.test`, password_hash: pw, name: `${id} Lee`, role, created_at: at });
await insert("courses", { id: "c1", name: "English", code: "EN", subject: "English", colour: "info", created_at: at });
await insert("classes", { id: "k1", course_id: "c1", name: "k1", teacher_id: "t1", join_code: "k1", duration_min: 60, created_at: at });
for (const s of ["ana", "ben"]) await insert("enrolments", { id: `e_${s}`, class_id: "k1", student_id: s, start_date: "2026-01-01", status: "active" });
await insert("answer_keys", { id: "key", title: "Key", course_id: "c1", owner_id: "t1", status: "confirmed", created_at: at, updated_at: at });
for (const [i, a] of ["4", "9"].entries()) await insert("key_items", { id: `q${i + 1}`, answer_key_id: "key", position: i, label: String(i + 1), prompt: `What is ${i + 2} squared?`, qtype: "numeric", answer: a, marks: 1, review_status: "ready", confidence: 1 });
const quiz = { items: [{ id: "i1", kind: "short", prompt: "Capital of France?", answer: "Paris", alternatives: [] }, { id: "i2", kind: "short", prompt: "Capital of Japan?", answer: "Tokyo", alternatives: [] }] };
for (const id of ["act", "act2"]) { await insert("activities", { id, course_id: "c1", title: "Capitals", type: "practice", content_json: JSON.stringify(quiz), status: "published", created_by: "t1", created_at: at, updated_at: at }); await insert("activity_classes", { activity_id: id, class_id: "k1", published_at: at }); }

const jar: Record<string, string> = {};
const api = async (who: string, method: string, path: string, body?: unknown) => {
  const form = body instanceof FormData;
  const r = await fetch(base + path, { method, headers: { "x-upwise": "1", cookie: jar[who] ?? "", ...(form ? {} : { "content-type": "application/json" }) }, body: form ? body : body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() as any };
};
for (const u of ["t1", "t2", "ana", "ben"]) { const r = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json", "x-upwise": "1" }, body: JSON.stringify({ email: `${u}@example.test`, password: "Longenough1!" }) }); jar[u] = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "); }
const ok = async (...a: Parameters<typeof api>) => { const r = await api(...a); assert.equal(r.status, 200, `${a[1]} ${a[2]}: ${JSON.stringify(r.body)}`); return r.body; };
const set = async (b: any) => { const { id } = await ok("t1", "POST", "/assignments", { course_id: "c1", class_ids: ["k1"], title: "Work", due_at: later(48), ...b }); await ok("t1", "POST", `/assignments/${id}/publish`, { notify: "none" }); return id as string; };
const note = () => { const f = new FormData(); f.append("file", new Blob(["my working"], { type: "text/plain" }), "working.txt"); return f; };
const runOut = (id: string, who = "ana", agoSec = 60) => run("UPDATE work_sessions SET deadline_at=? WHERE assignment_id=? AND student_id=? AND status='active'", [new Date(Date.now() - agoSec * 1000).toISOString(), id, who]);
const sub = (id: string, who = "ana") => one<any>("SELECT * FROM submissions WHERE assignment_id=? AND student_id=? ORDER BY attempt DESC LIMIT 1", [id, who]);
const count = async (id: string, who = "ana") => (await all("SELECT 1 FROM submissions WHERE assignment_id=? AND student_id=?", [id, who])).length;

test("one homework mixes questions, an essay, a file and an activity, and is marked as one", async () => {
  const mix = { kind: "mixed", answer_key_id: "key", activity_id: "act", essay: { prompt: "Describe your street.", max_words: 20 } };
  assert.equal((await api("t1", "POST", "/assignments", { course_id: "c1", class_ids: ["k1"], title: "x", due_at: later(9), ...mix, parts: [{ type: "essay", marks: 10 }] })).status, 400);
  const draft = await ok("t1", "POST", "/assignments", { course_id: "c1", class_ids: ["k1"], title: "x", due_at: later(9), ...mix, parts: [{ type: "questions" }, { type: "essay" }] });
  assert.equal((await api("t1", "POST", `/assignments/${draft.id}/publish`, {})).status, 400, "the essay needs marks");
  const id = await set({ ...mix, parts: [{ type: "questions" }, { type: "essay", marks: 10 }, { type: "file", marks: 5 }, { type: "activity" }] });
  const a = await ok("ana", "GET", `/assignments/${id}`);
  assert.deepEqual([a.max_marks, a.questions.length, a.essay.prompt, a.needs_start, a.parts.map((p: any) => p.type).join()], [19, 2, "Describe your street.", false, "questions,essay,file,activity"]);
  const hand = (html = "<p>My street is quiet.</p>") => api("ana", "POST", `/assignments/${id}/submit`, { answers: { 1: "4", 2: "8" }, html });
  assert.match((await hand()).body.error, /Attach your file/);
  await ok("ana", "POST", `/assignments/${id}/draft-file`, note());
  assert.match((await hand()).body.error, /Finish the activity/);
  const play = await ok("ana", "POST", "/activities/act/start");
  assert.equal(play.homework, true);
  await ok("ana", "POST", "/activities/act/finish", { attempt_id: play.attempt_id, answers: { i1: "Paris", i2: "Osaka" } });
  assert.match((await hand("")).body.error, /Write something/);
  assert.match((await hand(`<p>${"word ".repeat(21)}</p>`)).body.error, /maximum is 20/);
  assert.match((await api("ana", "POST", `/assignments/${id}/submit`, { answers: { 1: "4" }, html: "<p>Hi</p>" })).body.error, /Still blank: 2/);
  assert.equal(await count(id), 1, "one draft, nothing handed in yet");
  assert.equal((await hand()).status, 200);
  const s = await sub(id); await processSubmission(s.id, null);
  let m = await ok("t1", "GET", `/submissions/${s.id}`);
  assert.equal(m.status, "needs_review"); assert.equal(m.max_score, 19); assert.ok(m.file && m.text_html);
  assert.deepEqual(m.parts.map((p: any) => [p.type, p.score, p.max]), [["questions", 1, 2], ["essay", null, 10], ["file", null, 5], ["activity", 1, 2]]);
  assert.equal((await api("t1", "POST", `/submissions/${s.id}/release`)).status, 400, "nothing goes out until every part has a mark");
  assert.equal((await api("t1", "PATCH", `/submissions/${s.id}/grade`, { part_scores: { essay: 11 } })).status, 400);
  assert.equal((await api("t2", "PATCH", `/submissions/${s.id}/grade`, { part_scores: { essay: 9 } })).status, 403);
  await ok("t1", "PATCH", `/submissions/${s.id}/grade`, { part_scores: { essay: 7 } });
  assert.equal((await sub(id)).status, "needs_review");
  await ok("t1", "PATCH", `/submissions/${s.id}/grade`, { part_scores: { file: 4 } });
  assert.equal((await sub(id)).status, "ready");
  await ok("t1", "POST", `/submissions/${s.id}/release`);
  const seen = (await ok("ana", "GET", `/assignments/${id}`)).submissions[0];
  assert.deepEqual([seen.score, seen.max_score, seen.parts.length, seen.results.length], [13, 19, 4, 2]);
  assert.equal((await api("t1", "PATCH", `/submissions/${s.id}/grade`, { part_scores: { file: 5 } })).status, 400, "a released mark needs a reason");
  await ok("t1", "PATCH", `/submissions/${s.id}/grade`, { part_scores: { file: 5 }, reason: "Recount" });
  await ok("t1", "POST", `/submissions/${s.id}/release`);
  assert.equal((await sub(id)).score, 14);
  assert.equal((await api("t1", "PATCH", `/assignments/${id}`, { parts: [{ type: "essay", marks: 10 }, { type: "file", marks: 5 }] })).status, 400, "the parts are fixed once work is in");
});

test("timed questions stay closed until Start, keep one clock, and go in by themselves", async () => {
  const id = await set({ kind: "questions", answer_key_id: "key", time_limit_min: 30, due_at: later(0.2) });
  let a = await ok("ana", "GET", `/assignments/${id}`);
  assert.deepEqual([a.needs_start, a.questions.length, a.question_count, a.work], [true, 0, 2, null]);
  assert.equal((await api("ana", "PUT", `/assignments/${id}/draft`, { answers: { 1: "4" } })).status, 400);
  assert.equal((await api("ana", "POST", `/assignments/${id}/submit`, { answers: { 1: "4", 2: "9" } })).status, 400);
  const w = await ok("ana", "POST", `/assignments/${id}/start`);
  assert.ok(w.remaining_ms > 29 * 60_000 && w.remaining_ms <= 30 * 60_000);
  assert.equal((await ok("ana", "POST", `/assignments/${id}/start`)).deadline_at, w.deadline_at, "coming back never restarts the clock");
  a = await ok("ana", "GET", `/assignments/${id}`);
  assert.deepEqual([a.needs_start, a.questions.length, a.work.id], [false, 2, w.id]);
  assert.equal((await ok("ana", "GET", "/assignments")).find((x: any) => x.id === id).state, "in_progress");
  await ok("ana", "PUT", `/assignments/${id}/draft`, { answers: { 1: "4" } });
  // The tutor gives more time.
  assert.equal((await api("t2", "POST", `/work/${w.id}/extend`, { minutes: 5, reason: "Slow internet" })).status, 403);
  const more = await ok("t1", "POST", `/work/${w.id}/extend`, { minutes: 5, reason: "Slow internet" });
  assert.equal(new Date(more.deadline_at).getTime() - new Date(w.deadline_at).getTime(), 300_000);
  // Closing the page: the round hands in what was saved, and only that.
  await runOut(id); await sweepWork(); await sweepWork();
  const s = await sub(id); await processSubmission(s.id, null);
  assert.deepEqual([await count(id), s.auto_submitted, s.submit_reason, s.is_late, s.answers_json], [1, 1, "Time ran out", 0, '{"1":"4"}']);
  assert.equal((await api("ana", "PUT", `/assignments/${id}/draft`, { answers: { 1: "4", 2: "9" } })).status, 400, "a late save is refused");
  assert.equal(await count(id), 1);
  assert.equal((await api("ana", "POST", `/assignments/${id}/start`)).status, 400);
  assert.equal((await api("ana", "POST", `/submissions/${s.id}/take-back`)).status, 400);
  assert.equal((await api("t1", "POST", `/work/${w.id}/extend`, { minutes: 5, reason: "Too late" })).status, 400);
  // Returned for another go: a new attempt with its own clock.
  await ok("t1", "POST", `/submissions/${s.id}/return`, { message: "Try question 2" });
  assert.equal((await ok("ana", "GET", `/assignments/${id}`)).needs_start, true);
  assert.notEqual((await ok("ana", "POST", `/assignments/${id}/start`)).id, w.id);
  assert.equal(await count(id), 2);
});

test("the last save as the clock reaches zero still counts, and the work goes in at once", async () => {
  const id = await set({ kind: "questions", answer_key_id: "key", time_limit_min: 5 });
  await ok("ana", "POST", `/assignments/${id}/start`);
  await runOut(id, "ana", 2);
  await ok("ana", "PUT", `/assignments/${id}/draft`, { answers: { 1: "4", 2: "9" } });
  assert.equal((await ok("ana", "GET", `/assignments/${id}/work?done=1`)).work, null);
  assert.equal((await sub(id)).answers_json, '{"1":"4","2":"9"}');
  // Time that ran out before the due date isn't late, even if the server slept past it.
  const b = await set({ kind: "questions", answer_key_id: "key", time_limit_min: 5 });
  await ok("ben", "POST", `/assignments/${b}/start`);
  await runOut(b, "ben", 7200); await run("UPDATE assignments SET due_at=? WHERE id=?", [later(-1), b]);
  await sweepWork();
  assert.equal((await sub(b, "ben")).is_late, 0);
});

test("time running out hands in blanks, which an early hand-in refuses", async () => {
  const id = await set({ kind: "questions", answer_key_id: "key", time_limit_min: 5 });
  await ok("ana", "POST", `/assignments/${id}/start`);
  assert.match((await api("ana", "POST", `/assignments/${id}/submit`, { answers: {} })).body.error, /Still blank/);
  await runOut(id); await sweepWork();
  const s = await sub(id); await processSubmission(s.id, null);
  const m = await ok("t1", "GET", `/submissions/${s.id}`);
  assert.deepEqual([m.status, m.auto_submitted ? 1 : 0], ["ready", 1]);
  assert.deepEqual(m.results.map((r: any) => [r.suggested, r.final_marks]), [["blank", 0], ["blank", 0]]);
  await ok("t1", "POST", `/submissions/${s.id}/release`);
  assert.equal((await sub(id)).score, 0);
});

test("a running clock lets a student finish after the due date", async () => {
  const id = await set({ kind: "questions", answer_key_id: "key", time_limit_min: 30, allow_late: false });
  await ok("ana", "POST", `/assignments/${id}/start`);
  await run("UPDATE assignments SET due_at=? WHERE id=?", [later(-0.1), id]);
  assert.equal((await ok("ana", "POST", `/assignments/${id}/submit`, { answers: { 1: "4", 2: "9" } })).late, true);
  assert.equal((await api("ben", "POST", `/assignments/${id}/start`)).status, 400, "but nobody can start after it");
});

test("a timed file is handed in even if the student never presses Hand in", async () => {
  const id = await set({ kind: "file", max_marks: 10, time_limit_min: 20 });
  await ok("ana", "POST", `/assignments/${id}/start`);
  await ok("ana", "POST", `/assignments/${id}/draft-file`, note());
  await ok("ben", "POST", `/assignments/${id}/start`);
  await runOut(id); await runOut(id, "ben"); await sweepWork();
  assert.ok((await sub(id)).file_id); assert.equal((await sub(id)).auto_submitted, 1);
  const empty = await sub(id, "ben");
  assert.deepEqual([empty.file_id, empty.auto_submitted], [null, 1]);
  assert.equal(await one("SELECT 1 FROM reward_ledger WHERE student_id='ben' AND source_key=?", [`hw:${id}`]), undefined, "nothing done, nothing earned");
});

test("a timed activity counts only once started, and its saved answers are scored when time runs out", async () => {
  const id = await set({ kind: "activity", activity_id: "act2", time_limit_min: 10 });
  const practice = await ok("ana", "POST", "/activities/act2/start");
  await ok("ana", "POST", "/activities/act2/finish", { attempt_id: practice.attempt_id, answers: { i1: "Paris", i2: "Tokyo" } });
  assert.equal(await count(id), 0, "practising without starting the clock isn't the homework");
  await ok("ben", "POST", "/activities/act2/start"); // left open while practising
  for (const who of ["ana", "ben"]) await ok(who, "POST", `/assignments/${id}/start`);
  const run1 = await ok("ana", "POST", "/activities/act2/start");
  await ok("ana", "PUT", "/activities/act2/progress", { attempt_id: run1.attempt_id, answers: { i1: "Paris" } });
  await runOut(id); await runOut(id, "ben"); await sweepWork();
  const s = await sub(id), b = await sub(id, "ben"); await processSubmission(b.id, null);
  assert.deepEqual([s.status, s.score, s.max_score, s.auto_submitted, await count(id)], ["ready", 1, 2, 1, 1]);
  assert.deepEqual([(await sub(id, "ben")).status, (await sub(id, "ben")).score, (await sub(id, "ben")).max_score], ["ready", 0, 2]);
  await ok("t1", "POST", `/submissions/${s.id}/release`);
});

test("timed mixed homework keeps every saved part, and unfinished parts score nothing by themselves", async () => {
  const id = await set({ kind: "mixed", answer_key_id: "key", activity_id: "act", essay: { prompt: "Secret prompt" }, parts: [{ type: "questions" }, { type: "essay", marks: 10 }, { type: "activity" }], time_limit_min: 40 });
  const closed = await ok("ana", "GET", `/assignments/${id}`);
  assert.ok(!JSON.stringify(closed).includes("Secret prompt"), "the writing task isn't shown before the clock starts");
  await ok("ana", "POST", `/assignments/${id}/start`);
  await ok("ana", "PUT", `/assignments/${id}/draft`, { answers: { 1: "4" } });
  await ok("ana", "PUT", `/assignments/${id}/draft`, { html: "<p>Half a story<script>x</script></p>" });
  await runOut(id); await sweepWork();
  const s = await sub(id); await processSubmission(s.id, null);
  assert.deepEqual([s.text_html, s.word_count, s.answers_json], ["<p>Half a story</p>", 3, '{"1":"4"}']);
  assert.deepEqual((await ok("t1", "GET", `/submissions/${s.id}`)).parts.map((p: any) => p.score === null), [false, true, false]);
});

test("pressing Hand in twice, or saving as it goes in, never makes a second attempt", async () => {
  const id = await set({ kind: "questions", answer_key_id: "key" });
  const body = { answers: { 1: "4", 2: "9" } };
  const r = await Promise.all([api("ana", "POST", `/assignments/${id}/submit`, body), api("ana", "POST", `/assignments/${id}/submit`, body), api("ana", "PUT", `/assignments/${id}/draft`, body)]);
  assert.equal(r.slice(0, 2).filter((x) => x.status === 200).length, 1);
  assert.equal(await count(id), 1); assert.ok((await sub(id)).submitted_at);
});

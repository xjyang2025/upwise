// The quest map through the real API: locks, stars, boss levels, the tutor's controls, and what must never lock.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";

process.env.DATABASE_SCHEMA = `upwise_test_quest_${process.pid}`;
const { migrate, insert, one, all, run, exec, closeDb } = await import("../src/lib/db.js");
const { hashPassword } = await import("../src/lib/auth.js");
const { createApp } = await import("../src/app.js");
const { starsFor, bossItems } = await import("../src/services/quest.js");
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
await game("g1", "now", 1); await game("g2", "now", 2); await game("g3", "now", 3); await game("s1", "soon", 4); await game("f1", "free", 5); await game("x1", null, 6);

const jar: Record<string, string> = {};
const api = async (who: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "x-upwise": "1", cookie: jar[who] ?? "", "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() as any };
};
for (const [u] of PEOPLE) { const r = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json", "x-upwise": "1" }, body: JSON.stringify({ email: `${u}@example.test`, password: "Longenough1!" }) }); jar[u] = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "); }
const ok = async (...a: Parameters<typeof api>) => { const r = await api(...a); assert.equal(r.status, 200, `${a[1]} ${a[2]}: ${JSON.stringify(r.body)}`); return r.body; };
const stages = async (who = "ana") => (await ok(who, "GET", "/quest-maps")).maps[0].stages as any[];
const stage = async (key: string, who = "ana") => (await stages(who)).find((s) => s.key === key);
const line = async (key: string, who = "ana") => (await stage(key, who)).stops.map((p: any) => `${p.boss ? "boss" : p.id}${p.open ? "" : "-"}${"*".repeat(p.stars)}`).join(" ");
const play = async (id: string, right: number, who = "ana") => {
  const s = await ok(who, "POST", `/activities/${id}/start`);
  return ok(who, "POST", `/activities/${id}/finish`, { attempt_id: s.attempt_id, answers: Object.fromEntries(s.view.items.map((i: any, k: number) => [i.id, [k < right ? "a" : "b"]])) });
};
const put = (body: any, who = "t1") => api(who, "PUT", "/classes/k1/quest-map", body);
const boss = (who = "ana") => api(who, "POST", "/quest-boss/start", { class_id: "k1", stage: "now" });
const hit = async (b: any, right: boolean, who = "ana") => { const r = await ok(who, "POST", `/quest-boss/${b.attempt_id}/answer`, { number: b.number, answer: [right ? "a" : "b"] }); return { ...r, attempt_id: b.attempt_id }; };

test("stars: the pass mark opens the next stop, and three stars need every answer right", () => {
  assert.deepEqual([59, 60, 79, 80, 99, 100].map((p) => starsFor(p, 60)), [0, 1, 1, 2, 2, 3]);
  assert.deepEqual([39, 40, 79, 80, 99, 100].map((p) => starsFor(p, 40)), [0, 1, 1, 2, 2, 3], "the second star is always 80%");
});

test("a stage opens with its first lesson; a topic with no lessons, and games without a topic, are open", async () => {
  assert.deepEqual((await stages()).map((s) => [s.key, s.open]), [["now", true], ["soon", false], ["free", true], ["other", true]]);
  assert.equal(await line("now"), "g1 g2- g3- boss-");
  assert.equal(await line("soon"), "s1-", "one game is too few for a boss");
  assert.equal(await line("other"), "x1");
});

test("the server refuses a locked game, says so before the start, and leaves it off the home page", async () => {
  const r = await api("ana", "POST", "/activities/g2/start");
  assert.equal(r.status, 400); assert.match(r.body.error, /locked/);
  assert.deepEqual([(await ok("ana", "GET", "/activities/g2")).map_locked, (await ok("ana", "GET", "/activities/g1")).map_locked], [true, false]);
  assert.deepEqual((await ok("ana", "GET", "/me/dashboard")).new_activities.map((x: any) => x.id).sort(), ["f1", "g1", "x1"]);
});

test("a star opens the next stop; a low score doesn't, and a worse replay takes nothing away", async () => {
  const low = await play("g1", 2);
  assert.deepEqual([low.quest.stars, low.quest.next, low.quest.pass_pct], [0, null, 60]);
  const good = await play("g1", 3);
  assert.deepEqual([good.quest.stars, good.quest.first, good.quest.next], [1, true, { boss: false, title: "Game g2" }]);
  await play("g1", 0);
  assert.equal(await line("now"), "g1* g2 g3- boss-");
  await play("g2", 4);
  assert.equal(await line("now"), "g1* g2** g3 boss-");
});

test("played games, homework and games with a deadline never lock", async () => {
  const s = await ok("ana", "POST", "/activities/g3/start");
  await ok("ana", "POST", "/activities/g3/finish", { attempt_id: s.attempt_id, answers: {} });
  await put({ pass_pct: 40 }); assert.equal((await put({ pass_pct: 80 })).status, 400, "80% is the second star");
  await run("UPDATE quest_maps SET pass_pct=80 WHERE class_id='k1'"); // as saved before that rule
  assert.equal(await line("now"), "g1* g2** g3 boss-", "an old 80% map now counts from 60%, so nobody loses a star");
  await put({ pass_pct: 60 });
  assert.equal(await line("now", "ben"), "g1 g2- g3- boss-");
  await run("UPDATE activity_classes SET due_at=? WHERE activity_id='g3'", [later(24)]);
  assert.equal(await line("now", "ben"), "g1 g2- g3 boss-");
  await run("UPDATE activity_classes SET due_at=NULL WHERE activity_id='g3'");
  const { id } = await ok("t1", "POST", "/assignments", { course_id: "c1", class_ids: ["k1"], title: "Play it", kind: "activity", activity_id: "s1", due_at: later(48) });
  await ok("t1", "POST", `/assignments/${id}/publish`, { notify: "none" });
  assert.equal(await line("soon", "ben"), "s1", "homework opens a game even in a stage that hasn't started");
  await ok("ben", "POST", "/activities/s1/start");
});

test("the boss waits for a star on every stop, deals one question at a time and never shows an answer", async () => {
  assert.equal((await boss()).status, 400);
  await play("g3", 5);
  const b = (await boss()).body;
  assert.deepEqual([b.number, b.hearts, b.to_win, b.status, b.title], [1, 3, 6, "active", "Topic now"]);
  assert.ok(!JSON.stringify(b).includes("correct\":[") && !JSON.stringify(b).includes("because"));
  const two = await hit(b, true);
  assert.deepEqual([two.number, two.correct, two.hearts], [2, 1, 3]);
  assert.equal((await api("ana", "POST", `/quest-boss/${b.attempt_id}/answer`, { number: 1, answer: ["a"] })).status, 400, "the same question can't count twice");
  assert.equal((await boss()).body.number, 2, "a refresh carries on where it was");
  assert.equal((await api("ben", "POST", `/quest-boss/${b.attempt_id}/answer`, { number: 2, answer: ["a"] })).status, 404);
});

test("three wrong answers lose, cost nothing, and go to the mistake notebook", async () => {
  const coins = async () => Number((await one<any>("SELECT coins FROM student_stats WHERE student_id='ana'"))!.coins);
  const before = await coins(); await run("DELETE FROM mistakes");
  let b = (await boss()).body;
  for (let i = 0; i < 3; i++) b = await hit(b, false);
  assert.deepEqual([b.status, b.hearts, b.reward, b.question], ["lost", 0, null, null]);
  assert.equal(await coins(), before);
  const m = await all<any>("SELECT source_type, my_answer, correct_answer FROM mistakes WHERE student_id='ana'");
  assert.ok(m.length >= 1); assert.deepEqual([m[0].source_type, m[0].my_answer, m[0].correct_answer], ["activity", "no", "yes"]);
  assert.equal(await line("now"), "g1* g2** g3*** boss");
});

test("six right answers win: stars are the hearts left, and the reward is paid once", async () => {
  const win = async (miss: number) => { let b = (await boss()).body; for (let i = 0; i < miss; i++) b = await hit(b, false); while (b.status === "active") b = await hit(b, true); return b; };
  const first = await win(2);
  assert.deepEqual([first.status, first.hearts, first.reward], ["won", 1, { xp: 40, coins: 20 }]);
  assert.equal(await line("now"), "g1* g2** g3*** boss*");
  const again = await win(0);
  assert.deepEqual([again.hearts, again.reward], [3, null]);
  assert.equal(await line("now"), "g1* g2** g3*** boss***");
  assert.equal((await all("SELECT 1 FROM reward_ledger WHERE student_id='ana' AND source_key='boss:now'")).length, 1);
});

test("the tutor reorders, hides, frees the order and turns the boss off, and other tutors can't", async () => {
  assert.equal((await put({ boss: false }, "t2")).status, 404); assert.equal((await put({ boss: false }, "ana")).status, 403);
  assert.equal((await api("t2", "GET", "/classes/k1/quest-map")).status, 404);
  assert.equal((await put({ order: ["g3", "g1", "nope"], hidden: ["g2"] })).status, 200);
  assert.equal(await line("now", "ben"), "g3 g1- boss-");
  assert.deepEqual((await stage("now", "ben")).hidden.map((p: any) => [p.id, p.open]), [["g2", true]]);
  await put({ any_order: true, boss: false });
  assert.equal(await line("now", "ben"), "g3 g1");
  await put({ any_order: false, boss: true, hidden: [], order: ["g1", "g2", "g3"] });
  const d = await ok("t1", "GET", "/classes/k1/quest-map");
  assert.deepEqual(d.students.map((p: any) => [p.id, p.stages.now.now?.title ?? null, p.stages.now.done]), [["ana", null, true], ["ben", "Game g1", false]]);
});

test("the tutor opens the next stop for one student only", async () => {
  const open = (stage: string) => api("t1", "POST", "/classes/k1/quest-map/unlock", { student_id: "ben", stage });
  assert.deepEqual((await open("now")).body, { boss: false, title: "Game g2" });
  assert.equal(await line("now", "ben"), "g1 g2 g3- boss-");
  await open("now"); await open("now");
  assert.equal(await line("now", "ben"), "g1 g2 g3 boss");
  assert.equal((await boss("ben")).status, 200);
  assert.equal((await open("now")).status, 400);
  assert.equal((await api("t1", "POST", "/classes/k1/quest-map/unlock", { student_id: "cy", stage: "now" })).status, 404);
});

test("someone outside the class can't start its boss, and a class without games has an empty map", async () => {
  assert.equal((await boss("cy")).status, 404);
  assert.ok((await stages("cy")).every((s) => !s.stops.length));
});

test("cards and pairs become choose-the-match questions whose ids give nothing away", () => {
  const cards = ["d", "b", "c", "a"].map((x, i) => ({ id: `c${i}`, front: `front ${x}`, back: x }));
  const qs = bossItems({ id: "f", type: "flashcards", topic_id: null }, { items: cards });
  assert.equal(qs.length, 4);
  for (const q of qs) assert.equal(q.item.options.find((o: any) => o.id === q.item.correct[0]).text, cards.find((c) => c.id === q.ref.id)!.back);
  assert.ok(new Set(qs.map((q) => q.item.correct[0])).size > 1);
  assert.equal(bossItems({ id: "f", type: "flashcards", topic_id: null }, { items: cards.slice(0, 2) }).length, 0, "too few to choose from");
  assert.equal(bossItems({ id: "w", type: "wordsearch", topic_id: null }, { items: [{ id: "1", word: "cat" }] }).length, 0);
});

test("publishing several: all or none, one alert each, and only for what is new to the student", async () => {
  const alerts = async (who: string) => (await all<any>("SELECT title, body FROM notifications WHERE user_id=? AND type='activity' ORDER BY created_at, title", [who]));
  await run("DELETE FROM notifications");
  for (const id of ["p1", "p2", "p3", "p4", "p5"]) await insert("activities", { id, course_id: "c1", topic_id: "free", title: `New ${id}`, type: "mcq", content_json: JSON.stringify({ items: id === "p5" ? [] : Qs(2, id) }), status: "draft", created_by: "t1", created_at: at, updated_at: at });
  const send = (ids: string[], extra: any = {}, who = "t1") => api(who, "POST", "/activities/publish", { ids, classes: [{ class_id: "k1" }], ...extra });
  const bad = await send(["p1", "p5"]);
  assert.equal(bad.status, 400); assert.match(bad.body.error, /no questions yet: New p5/);
  assert.equal((await one<any>("SELECT status FROM activities WHERE id='p1'"))!.status, "draft", "nothing is published when one can't be");
  assert.equal((await send(["p1"], {}, "ana")).status, 403);
  assert.notEqual((await send(["p1"], {}, "t2")).status, 200, "another tutor's class");
  assert.equal((await send(["p1", "nope"])).status, 404);
  assert.deepEqual((await send(["p2", "p1", "p3", "p4"])).body, { published: 4, added: 4, told: 2 });
  assert.deepEqual(await alerts("ana"), [{ title: "4 new activities", body: "New p2, New p1, New p3 and 1 more" }]);
  assert.deepEqual((await stage("free")).stops.filter((p: any) => /^p/.test(p.id)).map((p: any) => p.id), ["p2", "p1", "p3", "p4"], "in the order they were sent");
  assert.deepEqual((await send(["p1", "p2"])).body, { published: 2, added: 0, told: 0 }, "nothing new, so no alert");
  await run("DELETE FROM activity_classes WHERE activity_id IN ('p1','p2','p3','p4')"); await run("UPDATE activities SET status='archived' WHERE id LIKE 'p_'");
});

test("named maps: topics move to a map with its own rules, stars stay, and deleting it brings them back", async () => {
  const t = "/classes/k1/quest-map", get = async () => ok("t1", "GET", t);
  const names = async () => (await ok("ana", "GET", "/quest-maps")).maps.map((m: any) => [m.name, m.settings.pass_pct, m.stages.map((s: any) => s.key)]);
  const before = (await stage("now")).stops.map((p: any) => [p.id, p.stars]), pass = (await get()).maps[0].pass_pct;
  assert.equal((await api("t2", "POST", `${t}/maps`, { name: "X", topics: ["now"] })).status, 404, "another tutor's class");
  assert.equal((await api("t1", "POST", `${t}/maps`, { name: " ", topics: ["now"] })).status, 400);
  assert.equal((await api("t1", "POST", `${t}/maps`, { name: "Empty", topics: [] })).status, 400);
  const { id } = await ok("t1", "POST", `${t}/maps`, { name: "Mouk", topics: ["now", "other"] });
  assert.deepEqual(await names(), [[null, pass, ["soon", "free"]], ["Mouk", pass, ["now", "other"]]]);
  await ok("t1", "PUT", t, { map: id, pass_pct: 40, boss: false });
  await ok("t1", "PUT", `${t}/maps/main`, { name: "Grammar" });
  assert.deepEqual((await names()).map((m: any) => m.slice(0, 2)), [["Grammar", pass], ["Mouk", 40]], "each map keeps its own score");
  assert.deepEqual((await get()).maps.map((m: any) => m.boss), [true, false]);
  assert.ok(!(await ok("ana", "GET", "/quest-maps")).maps[1].stages[0].stops.some((p: any) => p.boss), "its boss is off");
  await ok("t1", "PUT", t, { map: "main", boss: true, pass_pct: 60 });
  assert.equal((await get()).maps[1].pass_pct, 40, "changing the first map leaves the other alone");
  await ok("t1", "PUT", `${t}/maps/${id}`, { name: "Mouk videos", topics: ["now"] });
  assert.deepEqual((await names()).map((m: any) => m[2]), [["soon", "free", "other"], ["now"]]);
  assert.equal((await api("t1", "PUT", t, { map: "gone", pass_pct: 60 })).status, 404);
  assert.equal((await api("t1", "DELETE", `${t}/maps/main`)).status, 404, "the first map can't be deleted");
  await ok("t1", "DELETE", `${t}/maps/${id}`); await ok("t1", "PUT", t, { pass_pct: pass });
  assert.equal((await names()).length, 1);
  assert.deepEqual((await stage("now")).stops.map((p: any) => [p.id, p.stars]), before);
});

test("this week's stop follows the timetable: a begun lesson first, then one to come, then the last one taught", async () => {
  const { weekStop, mapBase, studentMaps } = await import("../src/services/quest.js");
  const now = new Date("2026-03-11T04:00:00Z"); // a Wednesday in Singapore
  await insert("classes", { id: "kw", course_id: "c1", name: "kw", teacher_id: "t1", join_code: "kw", duration_min: 60, created_at: at });
  for (const x of ["a", "b"]) { await insert("topics", { id: `w${x}`, course_id: "c1", title: `W${x}`, position: 9 });
    for (const n of [1, 2]) { await insert("activities", { id: `w${x}${n}`, course_id: "c1", topic_id: `w${x}`, title: `W${x}${n}`, type: "mcq", content_json: JSON.stringify({ items: Qs(2, x) }), status: "published", created_by: "t1", created_at: at, updated_at: at }); await insert("activity_classes", { activity_id: `w${x}${n}`, class_id: "kw", published_at: `2026-01-0${n}T00:00:00.000Z` }); } }
  const L = (id: string, topic: string | null, day: string) => insert("lessons", { id, class_id: "kw", topic_id: topic, title: id, starts_at: `${day}T08:00:00.000Z`, ends_at: `${day}T09:00:00.000Z` });
  const week = async () => { const b = (await mapBase("kw"))!, w = await weekStop(b, (await studentMaps(b, ["nobody"])).get("nobody")!, now); return w && [w.when, w.lesson.id, w.stop.id, w.opens_at !== null, w.linked]; };
  assert.equal(await week(), null, "nothing booked, nothing claimed");
  await L("old", "wa", "2026-02-10");
  assert.deepEqual(await week(), ["last", "old", "wa1", false, true]);
  await L("sat", "wa", "2026-03-14");
  assert.deepEqual(await week(), ["week", "sat", "wa1", false, true]);
  await L("mon", null, "2026-03-09");
  assert.deepEqual(await week(), ["week", "sat", "wa1", false, true], "a lesson without a topic gives way to one that has it");
  await L("tue", "wb", "2026-03-10");
  assert.deepEqual(await week(), ["week", "tue", "wb1", false, true], "the newest lesson that has begun");
  await run("UPDATE lessons SET status='cancelled' WHERE id IN ('tue','sat')");
  assert.deepEqual(await week(), ["week", "mon", "wa1", false, false], "no topic: the next stop on the map");
  await insert("materials", { id: "mw", course_id: "c1", lesson_id: "mon", title: "Sheet", kind: "worksheet", uploaded_by: "t1", created_at: at });
  await run("UPDATE activities SET material_id='mw' WHERE id='wb1'");
  assert.equal((await week())![2], "wb1", "a game made from the lesson's own material");
});

test("the tutor previews the map as a new student or as one of their own, and changes nothing", async () => {
  const fresh = await ok("t1", "GET", "/classes/k1/quest-map/preview"), hers = await ok("t1", "GET", "/classes/k1/quest-map/preview?student_id=ana"), real = await ok("ana", "GET", "/quest-maps");
  assert.ok(fresh.maps[0].stages.every((s: any) => s.stops.every((p: any) => !p.stars && !p.played)));
  assert.deepEqual(hers.maps, real.maps); assert.deepEqual(hers.weeks, real.weeks);
  assert.equal((await api("t1", "GET", "/classes/k1/quest-map/preview?student_id=cy")).status, 404, "not in this class");
  assert.equal((await api("t2", "GET", "/classes/k1/quest-map/preview")).status, 404);
  assert.equal((await api("ana", "GET", "/classes/k1/quest-map/preview")).status, 403);
});

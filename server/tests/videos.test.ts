// Videos by link, through the real API: which links play, video activities and their pause times, and videos on lessons.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import { videoOf } from "../src/lib/video.js";

process.env.DATABASE_SCHEMA = `upwise_test_vid_${process.pid}`;
const { migrate, insert, one, exec, closeDb } = await import("../src/lib/db.js");
const { hashPassword } = await import("../src/lib/auth.js");
const { createApp } = await import("../src/app.js");
await migrate();
const server = createApp().listen(0, "127.0.0.1");
after(async () => { server.closeAllConnections(); server.close(); await exec(`DROP SCHEMA ${process.env.DATABASE_SCHEMA} CASCADE`); await closeDb(); });
await new Promise((r) => (server.listening ? r(0) : server.once("listening", r)));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
const day = (n: number, h = 0) => new Date(Date.now() + n * 864e5 + h * 36e5).toISOString();
const pw = await hashPassword("Longenough1!");
for (const [id, role] of [["t1", "teacher"], ["t2", "teacher"], ["s1", "student"]]) await insert("users", { id, email: `${id}@example.test`, password_hash: pw, name: `${id} Lee`, role, created_at: day(-100) });
await insert("courses", { id: "c1", name: "French", code: "FR", subject: "French", colour: "info", created_at: day(-100) });
await insert("classes", { id: "k1", course_id: "c1", name: "French A", teacher_id: "t1", join_code: "FR-1", duration_min: 60, created_at: day(-100) });
await insert("enrolments", { id: "e1", class_id: "k1", student_id: "s1", start_date: day(-60).slice(0, 10), status: "active" });
await insert("lessons", { id: "l1", class_id: "k1", title: "Routine", starts_at: day(3), ends_at: day(3, 1), status: "scheduled" });
const jar: Record<string, string> = {};
const api = async (who: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", "x-upwise": "1", cookie: jar[who] ?? "" }, body: body ? JSON.stringify(body) : undefined });
  if (path === "/auth/login") jar[who] = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  return { status: r.status, body: await r.json() as any, headers: r.headers };
};
for (const u of ["t1", "t2", "s1"]) assert.equal((await api(u, "POST", "/auth/login", { email: `${u}@example.test`, password: "Longenough1!" })).status, 200);

const YT = "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12", BILI = "https://www.bilibili.com/video/BV1xx411c7mD?p=2";
const mcq = (id: string, at?: number | null) => ({ id, kind: "mcq", prompt: `Question ${id}`, options: [{ id: "a", text: "yes" }, { id: "b", text: "no" }], correct: ["a"], multi: false, ...(at === undefined ? {} : { at }) });

test("a pasted link is checked with its own site, and only a clear refusal counts as one", async () => {
  const { videoPlays } = await import("../src/services/activities/videoCheck.js");
  const asked: string[] = [];
  const says = (status: number, body: unknown = {}, headers: Record<string, string> = {}) => async (u: string) => { asked.push(u); return new Response(status === 302 ? null : JSON.stringify(body), { status, headers }); };
  for (const [status, want] of [[200, "yes"], [401, "no"], [403, "no"], [404, "no"], [429, "unknown"], [503, "unknown"]] as const) assert.equal(await videoPlays(YT, says(status)), want, `YouTube ${status}`);
  assert.equal(await videoPlays("https://vimeo.com/76979871", says(200, { title: "Clip" })), "yes");
  assert.equal(await videoPlays("https://vimeo.com/76979871", says(200, {})), "unknown");
  assert.equal(await videoPlays("https://vimeo.com/76979871/abcdef12", says(404)), "no");
  for (const [code, want] of [[0, "yes"], [-404, "no"], [62002, "no"], [-412, "unknown"]] as const) assert.equal(await videoPlays(BILI, says(200, { code })), want, `Bilibili ${code}`);
  const drive = "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view";
  assert.equal(await videoPlays(drive, says(200)), "yes");
  assert.equal(await videoPlays(drive, says(302, null, { location: "https://accounts.google.com/v3/signin" })), "no");
  assert.equal(await videoPlays(drive, says(302, null, { location: "https://www.google.com/sorry" })), "unknown");
  assert.equal(await videoPlays(YT, async () => { throw new Error("offline"); }), "unknown");
  assert.deepEqual([...new Set(asked.map((u) => new URL(u).host))].sort(), ["api.bilibili.com", "drive.google.com", "vimeo.com", "www.youtube.com"]);
  // Nothing is asked about any other address, so the check can't be pointed at one.
  const n = asked.length; assert.equal(await videoPlays("https://files.example.com/a.mp4", says(200)), "unknown"); assert.equal(await videoPlays("http://10.0.0.1/x", says(200)), "no"); assert.equal(asked.length, n);
  assert.equal((await api("s1", "GET", `/video-check?url=${encodeURIComponent(YT)}`)).status, 403);
});

test("both copies of the link reader are the same", () => {
  const body = (f: string) => fs.readFileSync(new URL(f, import.meta.url), "utf8").split("\n").slice(2).join("\n");
  assert.equal(body("../src/lib/video.ts"), body("../../client/src/lib/video.ts"));
});

test("reads links from each site, and builds the player address from the id alone", () => {
  const yt = "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ";
  for (const u of [YT, "https://youtu.be/dQw4w9WgXcQ?si=x", "https://m.youtube.com/shorts/dQw4w9WgXcQ", "https://www.youtube.com/live/dQw4w9WgXcQ?feature=share"]) assert.equal(videoOf(u)?.embed, yt);
  assert.equal(videoOf("https://vimeo.com/76979871")?.embed, "https://player.vimeo.com/video/76979871");
  assert.equal(videoOf("https://vimeo.com/76979871/abc123def4")?.embed, "https://player.vimeo.com/video/76979871?h=abc123def4");
  assert.match(videoOf(BILI)!.embed, /bvid=BV1xx411c7mD&p=2/); assert.equal(videoOf(BILI)!.pause, false);
  assert.equal(videoOf("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view?usp=sharing")?.embed, "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/preview");
  assert.equal(videoOf("https://example.com/a/clip.MP4?x=1")?.site, "Video file");
  for (const u of ["", "clip.mp4", "javascript:alert(1)//a.mp4", "http://example.com/clip.mp4", "https://example.com/page", "https://www.youtube.com/@channel", "https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ", "https://evilyoutube.com/watch?v=dQw4w9WgXcQ", "https://b23.tv/abc", "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUv"]) assert.equal(videoOf(u), null, u);
});

test("a video activity: written, published, and played with its pause times", async () => {
  assert.equal((await api("t1", "POST", "/activities", { course_id: "c1", type: "practice", video_url: "https://example.com/page" })).status, 400);
  assert.equal((await api("t1", "POST", "/activities", { course_id: "c1", type: "crossword", video_url: YT })).status, 400);
  const { id } = (await api("t1", "POST", "/activities", { course_id: "c1", type: "practice", video_url: YT })).body;
  const blank = (await api("t1", "GET", `/activities/${id}`)).body;
  assert.equal(blank.label, "Video"); assert.equal(blank.title, "Video"); assert.deepEqual(blank.content.video, { url: YT, title: "" });
  const video = { url: YT, title: "Ma routine" };
  assert.equal((await api("t1", "PATCH", `/activities/${id}`, { content: { items: [], video } })).status, 200, "the video can be saved before its questions");
  assert.equal((await api("t1", "POST", `/activities/${id}/publish`, { classes: [{ class_id: "k1" }] })).status, 400);
  assert.equal((await api("t1", "PATCH", `/activities/${id}`, { content: { items: [mcq("z"), mcq("y", 26.7), mcq("x", 5), mcq("w", -3)], video, sections: [{ title: "Level 1" }], passPct: 80 } })).status, 200);
  const c = (await api("t1", "GET", `/activities/${id}`)).body.content;
  assert.deepEqual(c.items.map((i: any) => [i.id, i.at]), [["x", 5], ["y", 26], ["z", undefined], ["w", undefined]]);
  assert.equal(c.sections, undefined); assert.equal(c.items[0].section, undefined);
  assert.equal((await api("t1", "POST", `/activities/${id}/publish`, { classes: [{ class_id: "k1" }] })).status, 200);

  const list = (await api("s1", "GET", "/activities")).body; assert.equal(list[0].label, "Video"); assert.equal(list[0].video, true);
  const s = (await api("s1", "POST", `/activities/${id}/start`)).body;
  assert.deepEqual(s.view.video, video); assert.deepEqual(s.view.items.map((i: any) => i.at), [5, 26, null, null]);
  assert.ok(!JSON.stringify(s.view).includes("correct"), "answers stay on the server");
  const r = (await api("s1", "POST", `/activities/${id}/check`, { attempt_id: s.attempt_id, item_id: "x", answer: ["a"] })).body; assert.equal(r.correct, true);
  assert.deepEqual((await api("s1", "POST", `/activities/${id}/start`)).body.saved, { x: ["a"] }, "an answer survives reopening the page");
  const end = (await api("s1", "POST", `/activities/${id}/finish`, { attempt_id: s.attempt_id, answers: { x: ["a"], y: ["b"] } })).body;
  assert.equal(end.score, 1); assert.equal(end.max, 4);
});

test("pause times are dropped where the site can't be paused, or there is no video", async () => {
  const { id } = (await api("t1", "POST", "/activities", { course_id: "c1", type: "practice" })).body;
  await api("t1", "PATCH", `/activities/${id}`, { content: { items: [mcq("q", 9)], video: { url: BILI } } });
  assert.equal((await api("t1", "GET", `/activities/${id}`)).body.content.items[0].at, undefined);
  await api("t1", "PATCH", `/activities/${id}`, { content: { items: [mcq("q", 9)] } });
  const x = (await api("t1", "GET", `/activities/${id}`)).body; assert.equal(x.label, "Mini practice test"); assert.equal(x.content.items[0].at, undefined);
});

test("videos on a lesson: the tutor adds them, students see them, nobody else can", async () => {
  assert.deepEqual((await api("t1", "GET", "/lessons/l1")).body.videos, []);
  assert.equal((await api("t1", "PATCH", "/lessons/l1", { videos: [{ title: "Ma routine", url: YT }] })).status, 200);
  assert.deepEqual((await api("s1", "GET", "/lessons/l1")).body.videos, [{ title: "Ma routine", url: YT }]);
  const row = (await api("s1", "GET", "/lessons")).body[0]; assert.equal(row.videos.length, 1); assert.equal("videos_json" in row, false);
  assert.equal((await api("t1", "PATCH", "/lessons/l1", { videos: [{ url: "https://example.com/page" }] })).status, 400);
  assert.ok((await api("t2", "PATCH", "/lessons/l1", { videos: [] })).status >= 403); assert.ok((await api("s1", "PATCH", "/lessons/l1", { videos: [] })).status >= 403);
  await api("t1", "PATCH", "/lessons/l1", { title: "Renamed" }); assert.equal((await api("t1", "GET", "/lessons/l1")).body.videos.length, 1);
  await api("t1", "PATCH", "/lessons/l1", { videos: [] }); assert.equal((await one<any>("SELECT videos_json FROM lessons WHERE id='l1'")).videos_json, null);
});

test("the site lets the video players in, and nothing else", async () => {
  const csp = (await api("s1", "GET", "/lessons")).headers.get("content-security-policy")!;
  const of = (d: string) => csp.split(";").find((x) => x.trim().startsWith(d + " ")) ?? "";
  for (const h of [YT, "https://vimeo.com/76979871", BILI, "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view"]) assert.ok(of("frame-src").includes(new URL(videoOf(h)!.embed).origin), h);
  assert.ok(!of("frame-src").includes("https: ") && !of("script-src").includes("youtube"));
});

test("how far a student has watched is kept, never goes back, and starts again with a new video", async () => {
  // Its own class, so no other game comes before it on the quest map.
  await insert("courses", { id: "c9", name: "French B", code: "FB", subject: "French", colour: "info", created_at: day(-100) });
  await insert("classes", { id: "k9", course_id: "c9", name: "French B", teacher_id: "t1", join_code: "FR-9", duration_min: 60, created_at: day(-100) });
  await insert("enrolments", { id: "e9", class_id: "k9", student_id: "s1", start_date: day(-60).slice(0, 10), status: "active" });
  const { id } = (await api("t1", "POST", "/activities", { course_id: "c9", type: "practice", title: "Watch", video_url: YT })).body;
  const put = (url: string) => api("t1", "PATCH", `/activities/${id}`, { content: { video: { url, title: "" }, items: [mcq("q1", 30)] } });
  assert.equal((await put(YT)).status, 200);
  assert.equal((await api("t1", "POST", `/activities/${id}/publish`, { classes: [{ class_id: "k9" }] })).status, 200);
  const watched = async () => (await api("s1", "POST", `/activities/${id}/start`)).body.watched;
  const send = (seconds: number, done = false, url = YT) => api("s1", "PUT", `/activities/${id}/watched`, { url, seconds, done });
  assert.deepEqual(await watched(), { seconds: 0, done: false });
  assert.equal((await send(42.7)).status, 200); await send(10);
  assert.deepEqual(await watched(), { seconds: 42, done: false });
  await send(60, true); await send(5);
  assert.deepEqual(await watched(), { seconds: 60, done: true });
  assert.equal((await send(5, false, "https://vimeo.com/76979871")).status, 400);
  assert.equal((await api("t2", "PUT", `/activities/${id}/watched`, { url: YT, seconds: 1 })).status, 403);
  assert.equal((await put("https://vimeo.com/76979871")).status, 200);
  assert.deepEqual(await watched(), { seconds: 0, done: false });
  assert.equal((await put(BILI)).status, 200);
  assert.equal(await watched(), null); // Upwise can't see how far these are watched
});

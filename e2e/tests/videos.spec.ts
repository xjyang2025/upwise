import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { api, login, USERS } from "./helpers";

// No real video site is reached: a short file stands in for a video link, and a small page that speaks YouTube's
// player messages stands in for YouTube.
const CLIP = "https://videos.example.com/clip.mp4", YT = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const bytes = fs.readFileSync(path.join(process.cwd(), "fixtures/clip.mp4"));
const FAKE_YT = `<body style="background:#223"><script>
let t=0,on=false,go=null;const say=(event,info)=>parent.postMessage(JSON.stringify({event,info}),"*");
const play=()=>{if(on)return;on=true;say("onStateChange",1);go=setInterval(()=>{t+=.25;say("infoDelivery",{currentTime:t});if(t>=8){stop(0)}},100)};
const stop=(s)=>{on=false;clearInterval(go);say("onStateChange",s)};
addEventListener("message",e=>{const m=JSON.parse(e.data);if(m.event==="listening"){say("onReady",null);say("initialDelivery",{duration:8,currentTime:0,playerState:5})}
if(m.func==="playVideo")play();if(m.func==="pauseVideo"&&on)stop(2);if(m.func==="seekTo"){t=m.args[0];say("infoDelivery",{currentTime:t})}})</script></body>`;
async function videos(page: Page) {
  await page.context().route("https://videos.example.com/**", (r) => {
    if (r.request().url().includes("missing")) return r.fulfill({ status: 404, body: "" });
    const m = /bytes=(\d+)-(\d*)/.exec(r.request().headers().range ?? "bytes=0-")!, a = Number(m[1]), z = m[2] ? Number(m[2]) : bytes.length - 1;
    return r.fulfill({ status: 206, contentType: "video/mp4", headers: { "accept-ranges": "bytes", "content-range": `bytes ${a}-${z}/${bytes.length}` }, body: bytes.subarray(a, z + 1) });
  });
  await page.context().route("https://www.youtube-nocookie.com/**", (r) => r.fulfill({ contentType: "text/html", body: FAKE_YT }));
}
const mcq = (id: string, prompt: string, at: number | null) => ({ id, kind: "mcq", prompt, options: [{ id: "a", text: "Right" }, { id: "b", text: "Wrong" }], correct: ["a"], multi: false, at });
const WORDS = "**生词**\n- se réveiller: 醒来\n- le petit déjeuner: 早饭";
async function publish(page: Page, title: string, url: string, items: any[], instructions?: string) {
  const k = (await api(page, "GET", "/classes")).body.find((c: any) => c.name === "Mei Chen · French speaking");
  const { id } = (await api(page, "POST", "/activities", { course_id: k.course_id, type: "practice", title, video_url: url })).body;
  expect((await api(page, "PATCH", `/activities/${id}`, { content: { video: { url, title }, items }, ...(instructions ? { instructions } : {}) })).status).toBe(200);
  expect((await api(page, "POST", `/activities/${id}/publish`, { classes: [{ class_id: k.id }] })).status).toBe(200);
  return id;
}

test("a tutor makes a video activity and places a question in it", async ({ page }) => {
  await videos(page); await login(page, USERS.tan);
  await page.goto("/teach/activities?new=1");
  const box = page.getByRole("dialog");
  await box.getByLabel("Course").selectOption({ index: 1 });
  await box.getByRole("button", { name: "Video", exact: true }).click();
  await box.getByLabel("Link to the video").fill("https://example.com/page");
  await expect(box.getByText("That video can't play inside Upwise.", { exact: false })).toBeVisible();
  await expect(box.getByRole("button", { name: "Start writing" })).toBeDisabled();
  // The site refuses this one, so the tutor is told while pasting. They can still go on.
  await page.route("**/api/video-check*", (r) => r.fulfill({ json: { plays: "no" } }));
  await box.getByLabel("Link to the video").fill(YT);
  await expect(box.getByText("This video probably won't play in Upwise.")).toBeVisible();
  await expect(box.getByRole("button", { name: "Start writing" })).toBeEnabled();
  await box.getByLabel("Link to the video").fill("https://videos.example.com/missing.mp4");
  await expect(box.getByText("The file didn't open.", { exact: false })).toBeVisible();
  await box.getByLabel("Link to the video").fill(CLIP);
  await expect(box.getByText("Video file: plays inside Upwise.")).toBeVisible();
  await box.getByLabel("Title (optional)").fill("Morning clip");
  await box.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByRole("heading", { name: "Morning clip" })).toBeVisible();
  const bar = page.getByLabel("Position in the video");
  await expect(bar).toBeEnabled();
  await bar.fill("3");
  await expect(page.getByText("0:03 / 0:08")).toBeVisible();
  await page.getByRole("button", { name: "+ True or false" }).click();
  await expect(page.getByLabel("Pause for question 1 at")).toHaveValue("0:03");
  await page.getByLabel("Statement").fill("She wakes up at 6:30.");
  await page.getByLabel("Pause for question 1 at").fill("0:99");
  await page.getByLabel("Pause for question 1 at").press("Enter");
  await expect(page.getByText("Write a time in the video, like 1:05.")).toBeVisible();
  await page.getByLabel("Pause for question 1 at").fill("0:05");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("All changes saved")).toBeVisible();
  const id = page.url().split("/").pop()!;
  const c = (await api(page, "GET", `/activities/${id}`)).body.content;
  expect(c.items[0].at).toBe(5); expect(c.video.url).toBe(CLIP);
  await page.goto(`/teach/activities/${id}/preview`);
  await expect(page.getByText("Questions appear here when the video pauses.")).toBeVisible();
});

for (const [site, url] of [["a video file", CLIP], ["YouTube", YT]] as const) test(`a student answers as ${site} plays`, async ({ page, browser }) => {
  await login(page, USERS.tan);
  const id = await publish(page, `Clip: ${site}`, url, [mcq("q1", "First one", 2), mcq("q2", "Second one", 5), { id: "q3", kind: "short", prompt: "Say hello in French", answer: "bonjour", alternatives: [], at: null }], WORDS);
  const s = await (await browser.newContext()).newPage(); const errors: string[] = []; s.on("pageerror", (e) => errors.push(e.message));
  await videos(s); await login(s, USERS.mei); await s.goto(`/play/${id}`);
  const play = s.getByRole("button", { name: "Play video" });
  await s.getByRole("button", { name: "Start" }).click();
  await play.click();
  await expect(s.getByText("First one")).toBeVisible();
  await expect(play).toBeVisible(); // paused
  await expect(s.getByText("se réveiller: 醒来")).toBeVisible(); // the word list is open beside the video
  // Hearing it again goes back, plays, and stops where it was.
  const bar = s.getByLabel("Position in the video");
  await s.getByRole("button", { name: /Hear it again/ }).click();
  await expect(s.getByRole("button", { name: "Pause video" })).toBeVisible();
  expect(Number(await bar.inputValue())).toBeLessThan(1.5);
  await expect(play).toBeVisible(); await expect(s.getByText(/^0:02 \//)).toBeVisible();
  await play.click(); await expect(play).toBeVisible(); // it stays there until the question is answered
  await s.getByRole("button", { name: "Wrong" }).click(); await s.getByRole("button", { name: "Check", exact: true }).click();
  await expect(s.getByText("Not quite.")).toBeVisible();

  // Reopening the page keeps the answer and carries on from there. The first time through there is no skipping ahead.
  await s.reload();
  await s.getByRole("button", { name: "Carry on" }).click();
  await expect(s.getByText("1/3")).toBeVisible();
  await s.getByLabel("Position in the video").fill("7.5");
  await expect(s.getByText(/^0:02 \//)).toBeVisible();
  await expect(s.getByText("you can't skip ahead", { exact: false })).toBeVisible();
  await expect(s.getByText("Second one")).toHaveCount(0);
  await play.click();
  await expect(s.getByText("Second one")).toBeVisible();
  await expect(s.getByText(/^0:05 \//)).toBeVisible();
  await s.getByRole("button", { name: "Right" }).click(); await s.getByRole("button", { name: "Check", exact: true }).click();
  await expect(s.getByText("Correct!")).toBeVisible();
  await s.getByRole("button", { name: "Carry on" }).click();
  await expect(s.getByText("Say hello in French")).toBeVisible({ timeout: 15_000 });
  await s.locator(".px-card input").fill("bonjour"); await s.getByRole("button", { name: "Check", exact: true }).click();
  await s.getByRole("button", { name: "Next" }).click();
  await s.getByRole("button", { name: "See my score" }).click();
  await expect(s.getByText("67%").first()).toBeVisible();
  // Watched to the end once, so now they may go anywhere.
  await s.goto(`/play/${id}`); await s.getByRole("button", { name: "Start" }).click();
  await expect(play).toBeEnabled();
  await expect(s.getByText("you can't skip ahead", { exact: false })).toHaveCount(0);
  await bar.fill("7.5"); await expect(s.getByText("First one")).toBeVisible(); // still stops at a question not answered yet
  expect(errors).toEqual([]); await s.context().close();
});

test("the first time, a student can't jump to the end, even with the player's own controls", async ({ page, browser }) => {
  await login(page, USERS.tan);
  const id = await publish(page, "Clip: no skipping", CLIP, [mcq("q1", "After it", null)]);
  const s = await (await browser.newContext()).newPage(); await videos(s); await login(s, USERS.mei); await s.goto(`/play/${id}`);
  const play = s.getByRole("button", { name: "Play video" }), at = () => s.locator("video").evaluate((v: HTMLVideoElement) => v.currentTime);
  await expect(play).toBeEnabled();
  for (const to of [7, 8]) { // near the end, and the very end
    await s.locator("video").evaluate((v: HTMLVideoElement, t) => { v.currentTime = t; }, to);
    await expect.poll(at).toBeLessThan(1);
  }
  await expect(s.getByText("After it")).toHaveCount(0);
  await play.click(); await expect.poll(at).toBeGreaterThan(3);
  await s.getByLabel("Position in the video").fill("0"); await expect.poll(at).toBeLessThan(2); // going back is fine
  await s.getByLabel("Position in the video").fill("3"); await expect.poll(at).toBeGreaterThan(2.5); // and so is returning to a part already watched
  await expect(s.getByText("After it")).toBeVisible({ timeout: 15_000 });
  await s.reload(); await expect(play).toBeEnabled();
  await s.locator("video").evaluate((v: HTMLVideoElement) => { v.currentTime = 7; });
  await expect(s.getByText("After it")).toBeHidden(); expect(await at()).toBeGreaterThan(6.5);
  // The tutor's preview isn't held back.
  await videos(page); await page.goto(`/teach/activities/${id}/preview`);
  await expect(page.getByText("You can, in this preview.", { exact: false })).toBeVisible();
  await page.getByLabel("Position in the video").fill("7"); await expect(page.getByText(/^0:07 \//)).toBeVisible();
  // Finish it, or the next activity in this class stays locked on the quest map.
  await s.reload(); await expect(play).toBeEnabled(); await s.getByLabel("Position in the video").fill("7"); await play.click();
  await s.getByRole("button", { name: "Right" }).click(); await s.getByRole("button", { name: "Check", exact: true }).click();
  await s.getByRole("button", { name: "Next" }).click(); await s.getByRole("button", { name: "See my score" }).click(); await expect(s.getByText("100%").first()).toBeVisible();
  await s.context().close();
});

test("when the site can't be paused, questions wait until the student has watched", async ({ page, browser }) => {
  await login(page, USERS.tan);
  const id = await publish(page, "Clip: Bilibili", "https://www.bilibili.com/video/BV1xx411c7mD", [mcq("q1", "Only one", 2)]);
  const s = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage();
  await s.context().route("https://player.bilibili.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<p>player</p>" }));
  await login(s, USERS.mei); await s.goto(`/play/${id}`);
  await expect(s.locator("iframe")).toHaveAttribute("src", /player\.bilibili\.com\/player\.html\?bvid=BV1xx411c7mD/);
  await s.getByRole("button", { name: "I've watched it. Show the questions" }).click();
  await expect(s.getByText("Only one")).toBeVisible();
  expect(await s.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await s.context().close();
});

test("videos on a lesson: the tutor adds one, and the student watches it in the calendar and on the course", async ({ page, browser }) => {
  await videos(page); await login(page, USERS.tan);
  const l = (await api(page, "GET", `/lessons?from=${new Date().toISOString()}`)).body.find((x: any) => x.class_name === "Mei Chen · French speaking");
  await page.goto(`/teach/lessons/${l.id}`);
  await page.getByRole("button", { name: "Add video" }).click();
  const box = page.getByRole("dialog");
  await box.getByLabel("Name of video 1 (optional)").fill("Ma routine"); await box.getByLabel("Link to video 1").fill(CLIP);
  await box.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("0:00 / 0:08")).toBeVisible();
  const s = await (await browser.newContext()).newPage(); await videos(s); await login(s, USERS.mei);
  await s.goto(`/courses/${l.course_id}`);
  await s.getByRole("button", { name: "Ma routine" }).click();
  await expect(s.getByText("0:00 / 0:08")).toBeVisible();
  await s.goto("/calendar");
  const mine = s.getByRole("dialog").getByRole("button", { name: "Ma routine" });
  // The week view lists every lesson of a day, so the one with the video is found by its date.
  await s.getByRole("tab", { name: "Week" }).or(s.getByRole("button", { name: "Week", exact: true })).first().click();
  const at = new Date(l.starts_at), day = s.getByRole("region", { name: at.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }) });
  for (let i = 0; i < 6; i++) {
    await expect(s.locator("section.cal-col")).toHaveCount(7); // the week has loaded
    if (await day.count()) break;
    await s.getByRole("button", { name: "Next", exact: true }).click();
    await expect(s.locator("section.cal-col").first()).toBeVisible();
  }
  await day.getByRole("button", { name: /Mei Chen · French speaking/ }).first().click();
  await mine.click();
  await expect(s.getByRole("dialog").getByRole("button", { name: "Play video" })).toBeEnabled();
  await expect(s.getByRole("dialog").getByRole("button", { name: "Add video" })).toHaveCount(0);
  await s.context().close();
});

test("a video link in Materials plays on its page", async ({ page }) => {
  await videos(page); await login(page, USERS.tan);
  const k = (await api(page, "GET", "/classes")).body[0];
  const { id } = (await api(page, "POST", "/materials", { course_id: k.course_id, title: "Clip to watch", link_url: CLIP })).body;
  await page.goto(`/materials/${id}`);
  await expect(page.getByText("0:00 / 0:08")).toBeVisible();
});

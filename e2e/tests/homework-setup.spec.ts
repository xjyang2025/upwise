// Teacher feedback on setting homework: pasted maths, reusing a key as an activity, bulk tools, renaming and quiet publishing.
import { test, expect } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

test.describe("setting homework", () => {
  test.beforeEach(async ({ page }) => { await login(page, USERS.koh); });

  test("a pasted key becomes an activity; levels, bulk delete and renaming work", async ({ page }) => {
    // Spaces after brackets and full stops inside questions, and an algebra answer.
    const text = "1. If x = 4. Find 2x\n=> 8\n2) Expand 2(x + 5) twice\n=> 4x + 20\n3. Simplify n + n + n + n => 4n\n4. Which is a mammal? A) shark B) whale C) trout => B\n5. Capital of France? => Paris\n6. The sun is a star. => True";
    const r = await page.request.post("/api/answer-keys", { headers: { "x-upwise": "1" }, multipart: { title: "E2E setup key", text } });
    expect(r.ok()).toBeTruthy();
    const { id: keyId } = await r.json();
    let key: any;
    await expect.poll(async () => { key = (await api(page, "GET", `/answer-keys/${keyId}`)).body; return key.status; }, { timeout: 30_000 }).toBe("review");
    expect(key.items.map((i: any) => i.label)).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(key.items.find((i: any) => i.answer === "4n").qtype).toBe("math");

    // Answer key → activity, from the key page.
    await page.goto(`/teach/answer-keys/${keyId}`);
    await page.getByRole("button", { name: "Make an activity" }).click();
    const dlg = page.getByRole("dialog", { name: "Make an activity from this key" });
    const course = dlg.getByLabel("Course");
    if (await course.count()) await course.selectOption({ index: 1 });
    await dlg.getByRole("button", { name: "Create draft activity" }).click();
    await expect(page).toHaveURL(/\/teach\/activities\/x_/);
    const actId = page.url().split("/").pop()!;
    await expect(page.getByRole("link", { name: /Answer key: E2E setup key/ })).toBeVisible();
    await expect(page.getByText("Questions (6)")).toBeVisible();
    await noErrors(page);

    // Levels: new ones have no difficulty; split evenly; tick questions and move them.
    await page.getByRole("button", { name: "Group into levels" }).click();
    await page.getByRole("button", { name: "+ Level" }).click();
    await expect(page.getByLabel("Level 2 difficulty")).toHaveValue("");
    await expect(page.getByLabel("Difficulty", { exact: true })).toHaveCount(0); // the quiz-wide setting gives way to the levels'
    await page.getByRole("button", { name: "Split questions evenly, in order" }).click();
    await expect(page.getByText("3 questions")).toHaveCount(2);
    await page.getByLabel("Select item 1", { exact: true }).check();
    await page.getByLabel("Select item 2", { exact: true }).check();
    await page.getByLabel("Move selected questions to a level").selectOption({ label: "Level 2" });
    await expect(page.getByText("1 question", { exact: true })).toBeVisible();
    await expect(page.getByText("5 questions")).toBeVisible();

    // Bulk delete: two questions in one go, then save.
    await page.getByRole("button", { name: "Delete 2 selected" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("Questions (4)")).toBeVisible();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("All changes saved")).toBeVisible();
    const saved = (await api(page, "GET", `/activities/${actId}`)).body;
    expect(saved.content.items).toHaveLength(4);
    expect(saved.content.sections).toHaveLength(2);

    // Renaming the key renames the linked activity too.
    await page.goto(`/teach/answer-keys/${keyId}`);
    await page.getByRole("button", { name: "Rename" }).click();
    const ren = page.getByRole("dialog", { name: "Rename answer key" });
    await ren.getByLabel("Title").fill("Quiz 2");
    await ren.getByRole("button", { name: "Rename" }).click();
    await expect.poll(async () => (await api(page, "GET", `/activities/${actId}`)).body.title).toBe("Quiz 2");
    expect((await api(page, "GET", `/answer-keys/${keyId}`)).body.title).toBe("Quiz 2");

    // And back the other way: the activity makes a new answer key.
    const back = await api(page, "POST", `/activities/${actId}/to-answer-key`);
    expect(back.status).toBe(200);
    expect(back.body.items).toBe(4);
  });

  test("publishing: blocked until the key is confirmed, then quietly or when it opens", async ({ page }) => {
    const cls = ((await api(page, "GET", "/classes")).body as any[])[0];
    const r = await page.request.post("/api/answer-keys", { headers: { "x-upwise": "1" }, multipart: { title: "E2E publish key", text: "1. 12\n2. Paris", course_id: cls.course_id } });
    const { id: keyId } = await r.json();
    await expect.poll(async () => (await api(page, "GET", `/answer-keys/${keyId}`)).body.status, { timeout: 30_000 }).toBe("review");
    const due = new Date(Date.now() + 5 * 864e5).toISOString();
    const make = async (extra: any = {}) => (await api(page, "POST", "/assignments", { course_id: cls.course_id, class_ids: [cls.id], title: "E2E quiet", kind: "questions", answer_key_id: keyId, due_at: due, ...extra })).body.id;
    const quiet = await make();
    // Photo uploads are on unless turned off.
    expect((await api(page, "GET", `/assignments/${quiet}`)).body.submission_modes).toEqual(["online", "upload"]);

    await page.goto(`/teach/assignments/${quiet}`);
    await expect(page.getByText("Publish stays off until the key is confirmed.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Publish", exact: true })).toBeDisabled();
    expect((await api(page, "POST", `/answer-keys/${keyId}/confirm`)).status).toBe(200);

    await page.reload();
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    const dlg = page.getByRole("dialog");
    await dlg.getByLabel("Notify students now").uncheck();
    await dlg.getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText("Published without a notification.")).toBeVisible();

    // An "Opens" time still to come: the notice waits for it.
    const opens = new Date(Date.now() + 2 * 864e5).toISOString();
    const later = await make({ title: "E2E opens later", available_from: opens });
    const p = await api(page, "POST", `/assignments/${later}/publish`, { notify: "now" });
    expect(p.body.notified).toBe(false);
    expect(new Date(p.body.notify_at).toISOString()).toBe(opens);
  });
});

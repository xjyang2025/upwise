// Teacher feedback, round 3: long homework split into exercises, and marking essays beside the score and comments.
// Runs after student.spec (it hands in Mei's essay).
import { test, expect } from "@playwright/test";
import { api, login, USERS } from "./helpers";

test.describe("long homework and essay marking", () => {
  test("homework with many questions is split into exercises, and blanks can be found across them", async ({ page }) => {
    await login(page, USERS.koh);
    const cls = ((await api(page, "GET", "/classes")).body as any[])[0];
    const text = Array.from({ length: 20 }, (_, i) => `${i + 1}. ${i + 2}`).join("\n");
    const r = await page.request.post("/api/answer-keys", { headers: { "x-upwise": "1" }, multipart: { title: "E2E long key", text, course_id: cls.course_id } });
    const { id: keyId } = await r.json();
    await expect.poll(async () => (await api(page, "GET", `/answer-keys/${keyId}`)).body.status, { timeout: 30_000 }).toBe("review");
    expect((await api(page, "POST", `/answer-keys/${keyId}/confirm`)).status).toBe(200);
    const id = (await api(page, "POST", "/assignments", { course_id: cls.course_id, class_ids: [cls.id], title: "E2E long homework", kind: "questions", answer_key_id: keyId, due_at: new Date(Date.now() + 3 * 864e5).toISOString() })).body.id;
    expect((await api(page, "POST", `/assignments/${id}/publish`, { notify: "none" })).status).toBe(200);
    const students = (await api(page, "GET", `/assignments/${id}`)).body.students as any[];
    test.skip(!students.some((s) => s.name === "Mei Chen"), "Mei isn't in this class");

    await page.context().clearCookies();
    await login(page, USERS.mei);
    await page.goto(`/homework/${id}`);
    await expect(page.getByText("Exercise 1 of 3")).toBeVisible();
    await expect(page.locator("ol input.input")).toHaveCount(8);
    await page.getByRole("button", { name: "Next exercise" }).click();
    await expect(page.getByText("Exercise 2 of 3")).toBeVisible();
    await page.getByRole("button", { name: "Exercise 1", exact: true }).click();
    for (const input of await page.locator("ol input.input").all()) await input.fill("1");
    await expect(page.getByRole("button", { name: "Exercise 1, done" })).toBeVisible();
    // Hand in lists the blanks on other pages; choosing one goes to its exercise.
    await page.getByRole("button", { name: "Hand in" }).first().click();
    await expect(page.getByText("Exercise 2 of 3")).toBeVisible();
    await page.getByRole("button", { name: "Go to question 20" }).click();
    await expect(page.getByText("Exercise 3 of 3")).toBeVisible();
    await expect(page.locator('[data-q="20"] input')).toBeFocused();
  });

  test("an essay is marked beside the score, with comments in essay order and highlighted", async ({ page }) => {
    await login(page, USERS.mei);
    const essay = ((await api(page, "GET", "/assignments")).body as any[]).find((a) => a.kind === "essay" && /market at dawn/i.test(a.title));
    const ws = (await api(page, "POST", `/assignments/${essay.id}/writing`)).body;
    const html = "<p>The market wakes slowly under a grey sky. Stall holders lift their shutters and call to each other.</p><p>Soon the smell of bread fills the square.</p>";
    const done = await api(page, "POST", `/writing/${ws.id}/submit`, { html, version: ws.version });
    expect(done.status, JSON.stringify(done.body)).toBe(200);

    await page.context().clearCookies();
    await login(page, USERS.tan);
    const students = (await api(page, "GET", `/assignments/${essay.id}`)).body.students as any[];
    const sub = students.find((s) => s.name === "Mei Chen").submission;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/teach/submissions/${sub.id}`);
    await expect(page.locator(".prose-essay")).toContainText("grey sky");
    const select = async (words: string) => {
      await page.evaluate((w) => {
        const root = document.querySelector(".prose-essay")!;
        const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          const i = (n as Text).data.indexOf(w);
          if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + w.length); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); root.dispatchEvent(new MouseEvent("mouseup", { bubbles: true })); return; }
        }
      }, words);
    };
    // Comment the later passage first: the list still follows the essay.
    await select("smell of bread");
    await page.getByRole("textbox", { name: "Your comment" }).fill("Lovely detail.");
    await page.getByRole("button", { name: "Add comment" }).click();
    await expect(page.locator("mark.essay-mark", { hasText: "smell of bread" })).toBeVisible();
    await select("grey sky");
    await page.getByRole("textbox", { name: "Your comment" }).fill("Which grey?");
    await page.getByRole("button", { name: "Add comment" }).click();
    await expect(page.locator("mark.essay-mark")).toHaveCount(2);
    const order = await page.locator("[id^=comment-]").allInnerTexts();
    expect(order[0]).toContain("grey sky"); expect(order[1]).toContain("smell of bread");
    // The score is beside the essay, in view without scrolling.
    const mark = page.getByRole("spinbutton").first();
    await expect(mark).toBeInViewport();
  });
});

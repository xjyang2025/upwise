// Teacher feedback, round 2: level hints, the attachment check, the day-before reminder setting and the dashboard week.
import { test, expect } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

test.describe("teacher feedback round 2", () => {
  test.beforeEach(async ({ page }) => { await login(page, USERS.koh); });

  test("checking a level marks the wrong answers with a hint, never the answer", async ({ page }) => {
    const cls = ((await api(page, "GET", "/classes")).body as any[])[0];
    const id = (await api(page, "POST", "/activities", { course_id: cls.course_id, type: "short", title: "E2E levels" })).body.id;
    const items = [
      { id: "i1", prompt: "Capital of France?", answer: "Paris", section: "s1", explanation: "Its capital is on the Seine." },
      { id: "i2", prompt: "Process plants use to make food?", answer: "photosynthesis", section: "s1" },
      { id: "i3", prompt: "Capital of Italy?", answer: "Rome", section: "s2" },
    ];
    const saved = await api(page, "PATCH", `/activities/${id}`, { content: { items, sections: [{ id: "s1", title: "Level 1" }, { id: "s2", title: "Level 2" }], passPct: 100 } });
    expect(saved.status).toBe(200);
    await page.goto(`/teach/activities/${id}/preview`);
    const level = page.getByRole("region", { name: "Level 1" });
    const boxes = level.locator("input.input");
    await boxes.nth(0).fill("Lyon");
    await boxes.nth(1).fill("photosynthesys");
    await level.getByRole("button", { name: "Check this level" }).click();
    await expect(level.getByText(/Fix the answers marked below/)).toBeVisible();
    await expect(level.getByText("Not quite.", { exact: true })).toBeVisible();
    await expect(level.getByText(/Hint:/)).toBeVisible();
    await expect(level.getByText("Paris")).toHaveCount(0);
    // The slip was accepted, and the right spelling is shown.
    await expect(level.getByText("Correct, but check the spelling:")).toBeVisible();
    await expect(level.getByText("photosynthesis", { exact: true })).toBeVisible();
    await expect(level.getByText(/Explanation:/)).toHaveCount(0);
    // A second wrong try also shows the teacher's explanation.
    await boxes.nth(0).fill("Marseille");
    await level.getByRole("button", { name: "Check this level" }).click();
    await expect(level.getByText("Its capital is on the Seine.")).toBeVisible();
    // The wrong answer can be changed and checked again.
    await expect(boxes.nth(0)).toBeEnabled();
    await boxes.nth(0).fill("Paris");
    await level.getByRole("button", { name: "Check this level" }).click();
    await expect(page.getByText(/Next level open!/)).toBeVisible();
  });

  test("the editor warns about a missing attachment and offers the day-before reminder", async ({ page }) => {
    await page.goto("/teach/assignments/new");
    await page.getByRole("textbox", { name: /^Instructions/ }).fill("Complete the attached worksheet.");
    await expect(page.getByText(/mention an attachment, but no file is attached/)).toBeVisible();
    await page.getByRole("textbox", { name: /^Instructions/ }).fill("Attach a photo of your working.");
    await expect(page.getByText(/mention an attachment/)).toHaveCount(0);
    await expect(page.getByRole("checkbox", { name: /Remind students the day before/ })).toBeChecked();
    await expect(page.getByText(/Late work is accepted\./)).toBeVisible();
    await page.getByRole("checkbox", { name: "Accept late work" }).uncheck();
    await expect(page.getByText(/Late work is not accepted\./)).toBeVisible();
    await noErrors(page);
  });

  test("the admin dashboard counts this calendar week", async ({ page }) => {
    await page.context().clearCookies();
    await login(page, USERS.grace);
    await page.goto("/admin");
    await expect(page.getByText("Lessons this week")).toBeVisible();
    await expect(page.getByText("Monday to Sunday").first()).toBeVisible();
  });
});

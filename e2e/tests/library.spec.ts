import { test, expect } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

// Folders, remembered filters, acting on several at once, and versions of an answer key.
test.describe("activity and answer key lists", () => {
  test.beforeEach(async ({ page }) => { await login(page, USERS.tan); });

  test("folders start closed, numbers sort as numbers, filters are remembered, and several move, archive and come back", async ({ page }) => {
    const course = ((await api(page, "GET", "/courses")).body as any[])[0], ids: string[] = [];
    const topic = (await api(page, "POST", `/courses/${course.id}/topics`, { title: "E2E Mouk" })).body.id;
    for (const n of [10, 2, 1]) ids.push((await api(page, "POST", "/activities", { course_id: course.id, topic_id: topic, type: "mcq", title: `Mouk ${n}` })).body.id);
    await page.goto("/teach/activities");
    const folder = page.getByRole("button", { name: /E2E Mouk \(3\)/ });
    await expect(folder).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("link", { name: "Mouk 10", exact: true })).toHaveCount(0);
    await folder.click();
    await expect(page.getByRole("link", { name: /^Mouk \d+$/ })).toHaveText(["Mouk 1", "Mouk 2", "Mouk 10"]);

    await page.getByRole("combobox", { name: "Any status" }).selectOption("draft");
    await expect(page.getByText(/^Showing \d+ of \d+$/)).toBeVisible();
    await expect.poll(async () => (await api(page, "GET", "/auth/me")).body.user.prefs.list_activities?.status).toBe("draft");
    await page.reload();
    await expect(page.getByRole("combobox", { name: "Any status" })).toHaveValue("draft");
    await page.getByRole("button", { name: "Clear filters" }).click();

    await page.getByRole("checkbox", { name: "Select Mouk 1", exact: true }).check();
    await page.getByRole("checkbox", { name: "Select Mouk 2", exact: true }).check();
    await page.getByRole("button", { name: "Move", exact: true }).click();
    const box = page.getByRole("dialog");
    await box.locator("select").nth(1).selectOption("new");
    await box.getByLabel("Name of the new topic").fill("E2E Second term");
    await box.getByRole("button", { name: "Move" }).click();
    await expect(page.getByRole("button", { name: /E2E Second term \(2\)/ })).toBeVisible();

    await page.getByRole("checkbox", { name: /Select all in .*E2E Second term/ }).check();
    await page.getByRole("button", { name: "Archive", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Archive" }).click();
    await expect(page.getByRole("button", { name: /E2E Second term/ })).toHaveCount(0);
    await page.getByRole("combobox", { name: "Any status" }).selectOption("archived");
    await page.getByRole("checkbox", { name: /Select all in .*E2E Second term/ }).check();
    await page.getByRole("button", { name: "Restore" }).click();
    await expect.poll(async () => ((await api(page, "GET", "/activities")).body as any[]).filter((x) => ids.includes(x.id)).length).toBe(3);
    await noErrors(page);
  });

  test("answer keys: unused filter, copies as versions, and choosing the current one", async ({ page }) => {
    const course = ((await api(page, "GET", "/courses")).body as any[])[0];
    const mk = async (title: string) => { const { id } = (await api(page, "POST", "/answer-keys/manual", { title, course_id: course.id })).body; await api(page, "POST", `/answer-keys/${id}/items`, { label: "1", qtype: "short", marks: 1, answer: "oui", alternatives: [] }); expect((await api(page, "POST", `/answer-keys/${id}/confirm`)).status).toBe(200); return id; };
    const first = await mk("E2E Lesson 2 key"), copy = (await api(page, "POST", `/answer-keys/${first}/duplicate`)).body.id;
    await page.goto("/teach/answer-keys");
    await page.getByRole("combobox", { name: "Used or unused" }).selectOption("unused");
    await page.getByRole("searchbox", { name: "Search keys or homework" }).fill("lesson 2 key");
    await expect(page.getByText("Version 1, current")).toBeVisible();
    await expect(page.getByText("Version 2", { exact: true })).toBeVisible();
    await expect(page.getByText("Needs confirming").last()).toBeVisible();

    expect((await api(page, "POST", `/answer-keys/${copy}/confirm`)).status).toBe(200);
    await page.goto(`/teach/answer-keys/${first}`);
    await expect(page.getByText("Version 2, current")).toBeVisible();
    await page.getByRole("button", { name: "Make current" }).click();
    await expect(page.getByText("Version 1, current")).toBeVisible();
    await page.getByRole("button", { name: "Take this key out" }).click();
    await expect(page.getByText("Versions (2)")).toHaveCount(0);
    await noErrors(page);
  });
});

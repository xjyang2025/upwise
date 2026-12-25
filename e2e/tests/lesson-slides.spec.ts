import { expect, test } from "@playwright/test";
import { api, login, USERS } from "./helpers";

const lessonCalled = async (page: any, title: string) => (await api(page, "GET", "/lessons")).body.find((l: any) => l.title === title);

test("a tutor moves an old link out of the objectives and adds another", async ({ page }) => {
  await login(page, USERS.tan);
  const l = await lessonCalled(page, "Market day role play");
  await page.goto(`/teach/lessons/${l.id}`);
  await expect(page.getByText("There's a link in the objectives you can move here.")).toBeVisible();
  await page.getByRole("button", { name: "Add slides" }).click();
  const box = page.getByRole("dialog");
  await box.getByRole("button", { name: "Move to slides" }).click();
  await expect(box.getByLabel("Link to slides 1")).toHaveValue("https://slides.example.com/market-day");
  await box.getByRole("button", { name: "Add slides" }).click();
  await box.getByLabel("Link to slides 2").fill("notalink");
  await expect(box.getByText("Links must start with http:// or https://")).toBeVisible();
  await expect(box.getByRole("button", { name: "Save" })).toBeDisabled();
  await box.getByLabel("Link to slides 2").fill("https://www.canva.com/design/abc/view");
  await box.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("link", { name: "Canva" })).toHaveAttribute("href", "https://www.canva.com/design/abc/view");
  const now = (await api(page, "GET", `/lessons/${l.id}`)).body;
  expect(now.objectives).toBe("Buy three things and ask the price.");
  expect(now.slides).toHaveLength(2);

  // The full edit form keeps them, and doesn't move the lesson.
  await page.getByRole("button", { name: "Edit / move" }).click();
  await expect(box.getByLabel("Link to slides 2")).toHaveValue("https://www.canva.com/design/abc/view");
  await box.getByRole("button", { name: "Save", exact: true }).click();
  await expect(box).toHaveCount(0);
  expect((await api(page, "GET", `/lessons/${l.id}`)).body.slides).toHaveLength(2);
});

test("a tutor plans a new lesson with slides from the start", async ({ page }) => {
  await login(page, USERS.tan);
  const k = (await api(page, "GET", "/classes")).body.find((c: any) => c.name === "Oliver Grant · Chinese");
  await page.goto(`/teach/classes/${k.id}`);
  await page.getByRole("tab", { name: "Lessons" }).or(page.getByRole("button", { name: "Lessons", exact: true })).first().click();
  await page.getByRole("button", { name: "Plan one in detail" }).click();
  const box = page.getByRole("dialog");
  await box.getByLabel("Title").fill("Bus and train");
  await box.getByLabel("Starts").fill(`${new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10)}T06:10`);
  await box.getByRole("button", { name: "Add slides" }).click();
  await box.getByLabel("Name of slides 1 (optional)").fill("Transport words");
  await box.getByLabel("Link to slides 1").fill("https://docs.google.com/presentation/d/xyz");
  await box.getByRole("button", { name: "Save", exact: true }).click();
  await expect(box).toHaveCount(0);
  expect((await lessonCalled(page, "Bus and train")).slides).toEqual([{ title: "Transport words", url: "https://docs.google.com/presentation/d/xyz" }]);
});

test("a student finds the slides on the lesson, and can't change them", async ({ page, browser }) => {
  await login(page, USERS.tan);
  const l = (await api(page, "GET", `/lessons?from=${new Date().toISOString()}`)).body.find((x: any) => x.class_name === "Mei Chen · French speaking");
  expect((await api(page, "PATCH", `/lessons/${l.id}`, { slides: [{ title: "Speaking cards", url: "https://slides.example.com/cards" }] })).status).toBe(200);
  const student = await (await browser.newContext()).newPage();
  await login(student, USERS.mei);
  await student.goto(`/courses/${l.course_id}`);
  await expect(student.getByRole("link", { name: "Speaking cards" })).toHaveAttribute("href", "https://slides.example.com/cards");
  await student.goto("/calendar");
  await student.getByRole("button", { name: /Mei Chen · French speaking/ }).first().click();
  await expect(student.getByRole("dialog")).toBeVisible();
  await expect(student.getByRole("dialog").getByRole("button", { name: /slides/i })).toHaveCount(0);
  await student.context().close();
});

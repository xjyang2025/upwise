import { test, expect } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

// Next month's first Monday, as YYYY-MM-DD (local), so the test never depends on today's date.
function nextMonthMonday() {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + 1);
  while (d.getDay() !== 1) d.setDate(d.getDate() + 1);
  return d;
}
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

test.describe("class scheduling", () => {
  test.beforeEach(async ({ page }) => { await login(page, USERS.grace); });

  test("custom repeat, location, link and alert; month view; editing the repeat", async ({ page }) => {
    const start = nextMonthMonday();
    await page.goto("/admin/courses");
    await page.getByRole("button", { name: "+ Class" }).first().click();
    const d = page.getByRole("dialog");
    await d.getByLabel("Name", { exact: true }).fill("Sched Test");
    await d.getByLabel(/^Teacher/).selectOption({ label: "Grace Ho (admin)" });
    await d.getByLabel(/^Starts/).fill(ymd(start));
    await d.getByLabel(/^Time/).fill("17:00");
    await d.getByLabel(/^Repeat(Never|Every)/).selectOption("custom");
    await d.getByLabel(/^Unit/).selectOption("weekly");
    await expect(d.getByRole("button", { name: "Mon" })).toHaveAttribute("aria-pressed", "true");
    await d.getByRole("button", { name: "Wed" }).click();
    await d.getByLabel(/^End\ repeat/).selectOption("after");
    await d.getByLabel(/^Number\ of\ classes/).fill("4");
    await d.getByLabel(/^Location/).fill("Studio 5");
    await d.getByLabel(/^Link\ \(optional\)/).fill("not a link");
    await expect(d.getByText("Links must start with http:// or https://")).toBeVisible();
    await expect(d.getByRole("button", { name: "Save" })).toBeDisabled();
    await d.getByLabel(/^Link\ \(optional\)/).fill("https://meet.example.test/abc");
    await expect(d.getByLabel(/^Alert/)).toHaveValue("30");
    await expect(d.getByText(/^4\s*classes/)).toBeVisible();
    await d.getByRole("button", { name: "Save" }).click();
    if (await page.getByText("Saved, with clashes").isVisible().catch(() => false)) await page.getByRole("button", { name: "OK" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const k = ((await api(page, "GET", "/classes")).body as any[]).find((x) => x.name === "Sched Test");
    expect(k.schedule).toBe("Every week on Mon, Wed at 17:00 · 4 times");
    expect(k.alert_min).toBe(30);
    const lessons = (await api(page, "GET", `/lessons?class_id=${k.id}`)).body as any[];
    expect(lessons.map((l) => new Date(l.starts_at).getDate())).toEqual([0, 2, 7, 9].map((n) => new Date(start.getTime() + n * 864e5).getDate()));
    expect(lessons.every((l) => l.room === "Studio 5" && l.link_url === "https://meet.example.test/abc")).toBeTruthy();

    // Month view shows the class with its time range and marks empty days.
    await page.goto("/admin/timetable");
    await page.getByRole("tab", { name: "Month" }).click();
    await page.getByRole("button", { name: "Next month" }).click();
    await expect(page.getByRole("link", { name: /Sched Test/ })).toHaveCount(4);
    await expect(page.getByText("No class").first()).toBeVisible();
    await noErrors(page);

    // Changing the repeat to "never" keeps the first lesson and removes the untouched later ones.
    const r = await api(page, "PATCH", `/classes/${k.id}`, { repeat: { freq: "none", interval: 1, days: [], ends: "on" }, generate_lessons: true });
    expect(r.status).toBe(200);
    expect(((await api(page, "GET", `/lessons?class_id=${k.id}`)).body as any[]).length).toBe(1);
    expect((await api(page, "PATCH", `/classes/${k.id}`, { link_url: "javascript:alert(1)" })).status).toBe(400);
  });

  test("teacher gets an alert before a lesson starts", async ({ page }) => {
    test.setTimeout(90_000);
    const k = ((await api(page, "GET", "/classes")).body as any[]).find((x) => x.name === "Sched Test");
    const r = await api(page, "POST", `/classes/${k.id}/lessons`, { title: "Alert check", starts_at: new Date(Date.now() + 20 * 60_000).toISOString(), force: true });
    expect(r.status).toBe(200);
    await expect.poll(async () => JSON.stringify((await api(page, "GET", "/notifications")).body), { timeout: 40_000, intervals: [2000] }).toContain("Sched Test starts in");
    await page.goto(`/teach/lessons/${r.body.id}`);
    await expect(page.getByRole("link", { name: "Join link" })).toHaveAttribute("href", "https://meet.example.test/abc");
  });
});

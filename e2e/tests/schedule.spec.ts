import { test, expect } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

// Next month's first Monday, as YYYY-MM-DD (local), so the test never depends on today's date.
function nextMonthMonday() {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + 1);
  while (d.getDay() !== 1) d.setDate(d.getDate() + 1);
  return d;
}
const addD = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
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

    // Month view shows the class with its time range, and leaves empty days plain.
    await page.goto("/admin/timetable");
    await page.getByRole("button", { name: "Next month" }).click();
    await expect(page.getByRole("gridcell").getByRole("button", { name: /Sched Test/ })).toHaveCount(4);
    await expect(page.getByText("No class", { exact: true })).toHaveCount(0);
    await noErrors(page);

    // Changing the repeat to "never" keeps the first lesson and removes the untouched later ones.
    const r = await api(page, "PATCH", `/classes/${k.id}`, { repeat: { freq: "none", interval: 1, days: [], ends: "on" }, generate_lessons: true });
    expect(r.status).toBe(200);
    expect(((await api(page, "GET", `/lessons?class_id=${k.id}`)).body as any[]).length).toBe(1);
    expect((await api(page, "PATCH", `/classes/${k.id}`, { link_url: "javascript:alert(1)" })).status).toBe(400);
  });

  test("one week can be cancelled or moved without the series bringing it back", async ({ page }) => {
    const start = nextMonthMonday();
    const make = await api(page, "POST", "/classes", { course_id: ((await api(page, "GET", "/courses")).body as any[])[0].id, name: "Wed Club", start_time: "15:00", duration_min: 60,
      term_start: ymd(addD(start, 2)), term_end: ymd(addD(start, 30)), repeat: { freq: "weekly", interval: 1, days: [2], ends: "on" }, generate_lessons: true });
    expect(make.status).toBe(200);
    const id = make.body.id;
    const list = async () => ((await api(page, "GET", `/lessons?class_id=${id}`)).body as any[]);
    const before = await list();
    expect(before.length).toBe(5);
    // Teacher away on the 2nd Wednesday; the 3rd Wednesday is swapped to Tuesday.
    await page.goto("/admin/timetable");
    await page.getByRole("tab", { name: "Week" }).click();
    for (let i = 0; i < 6 && !(await page.getByRole("button", { name: /Wed Club/ }).count()); i++) await page.getByRole("button", { name: "Next week" }).click();
    expect((await api(page, "PATCH", `/lessons/${before[1].id}`, { status: "cancelled", cancel_reason: "Teacher away" })).status).toBe(200);
    const tue = new Date(new Date(before[2].starts_at).getTime() - 864e5).toISOString();
    expect((await api(page, "PATCH", `/lessons/${before[2].id}`, { starts_at: tue, force: true })).status).toBe(200);
    // Re-applying the class schedule must not re-create either date.
    expect((await api(page, "PATCH", `/classes/${id}`, { name: "Wed Club", generate_lessons: true })).status).toBe(200);
    const after = await list();
    expect(after.length).toBe(5);
    expect(after.find((l) => l.id === before[1].id).status).toBe("cancelled");
    expect(after.find((l) => l.id === before[2].id).starts_at).toBe(tue);
    // The sheet shows the move and offers a restore for the cancelled week.
    await page.goto(`/teach/lessons/${before[2].id}`);
    await expect(page.getByText(/Moved from/)).toBeVisible();
    await page.goto(`/teach/lessons/${before[1].id}`);
    await page.getByRole("button", { name: "Restore lesson" }).click();
    await expect.poll(async () => (await list()).find((l) => l.id === before[1].id).status).toBe("scheduled");
  });

  test("lesson sheet: cancel one date from the timetable", async ({ page }) => {
    const k = ((await api(page, "GET", "/classes")).body as any[]).find((x) => x.name === "Wed Club");
    const l = ((await api(page, "GET", `/lessons?class_id=${k.id}`)).body as any[])[3];
    await page.goto("/admin/timetable");
    const target = new Date(l.starts_at), now = new Date();
    await expect(page.getByRole("grid")).toBeVisible();
    for (let i = 0; i < (target.getFullYear() - now.getFullYear()) * 12 + target.getMonth() - now.getMonth(); i++) {
      await page.getByRole("button", { name: "Next month" }).click();
      await expect(page.getByRole("grid")).toBeVisible();
    }
    await page.getByRole("gridcell").getByRole("button", { name: /^\d\d:\d\d Wed Club$/ }).last().click();
    const d = page.getByRole("dialog");
    await expect(d.getByText("Change this lesson only")).toBeVisible();
    await d.getByRole("button", { name: "Cancel this lesson" }).click();
    await d.getByLabel(/Reason/).fill("Public holiday");
    await d.getByRole("button", { name: "Cancel this lesson" }).click();
    await expect(d.getByText(/Cancelled: Public holiday/)).toBeVisible();
  });

  test("editing keeps a custom repeat; archived classes can be found and restored", async ({ page }) => {
    const course = ((await api(page, "GET", "/courses")).body as any[])[0];
    const r = await api(page, "POST", "/classes", { course_id: course.id, name: "Fortnightly Club", start_time: "10:00", term_start: ymd(nextMonthMonday()), term_end: ymd(addD(nextMonthMonday(), 60)),
      repeat: { freq: "weekly", interval: 2, days: [0, 2], ends: "on" } });
    expect(r.status).toBe(200);
    await page.goto("/admin/courses");
    const row = page.getByRole("row").filter({ hasText: "Fortnightly Club" });
    await expect(row).toContainText("Every 2 weeks on Mon, Wed at 10:00");
    await row.getByRole("button", { name: "Edit" }).click();
    const d = page.getByRole("dialog");
    await expect(d.getByLabel(/^Repeat(Never|Every)/)).toHaveValue("custom");
    await expect(d.getByRole("button", { name: "Mon" })).toHaveAttribute("aria-pressed", "true");
    await expect(d.getByRole("button", { name: "Wed" })).toHaveAttribute("aria-pressed", "true");
    // Archive it, then find it under "Archived" and restore it.
    await d.getByRole("button", { name: "Archive" }).click();
    await page.getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByRole("row").filter({ hasText: "Fortnightly Club" })).toHaveCount(0);
    await page.getByRole("button", { name: /Archived \(/ }).click();
    await page.getByRole("row").filter({ hasText: "Fortnightly Club" }).getByRole("button", { name: "Restore" }).click();
    await expect(page.getByRole("row").filter({ hasText: "Fortnightly Club" }).getByRole("button", { name: "Enrol" })).toBeVisible();
    const after = ((await api(page, "GET", "/classes")).body as any[]).find((k) => k.name === "Fortnightly Club");
    expect(after.repeat).toMatchObject({ freq: "weekly", interval: 2, days: [0, 2] });
  });

  test("calendar fits a desktop screen without page scrolling", async ({ page }) => {
    for (const path of ["/admin/timetable", "/calendar"]) {
      await page.goto(path);
      await expect(page.getByRole("grid")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(1);
    }
    await page.getByRole("gridcell").getByRole("button").first().click();
    const box = await page.getByRole("dialog").boundingBox();
    expect(box && box.y >= 0 && box.y + box.height <= 900).toBeTruthy(); // the lesson window is fully on screen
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

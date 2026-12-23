import { expect, test } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

// A private tutor's week: a new one-to-one student, lessons at odd times, a request to move one, feedback, and a report home.
test.describe.serial("private tutoring", () => {
  let lessonId = "", studentId = "";

  test("a tutor adds a one-to-one student and books lessons at different times", async ({ page }) => {
    await login(page, USERS.tan);
    await page.goto("/teach/students?new=1");
    const d = page.getByRole("dialog");
    await d.getByLabel("Name", { exact: true }).fill("Nora Lim");
    await d.getByLabel(/Email/).first().fill("nora.lim@upwise.demo");
    const add = d.getByRole("button", { name: /Add student/ });
    if (await add.isDisabled()) { const pick = d.locator("select").first(); await pick.selectOption({ index: 1 }); }
    await add.click();
    await expect(page.getByRole("dialog", { name: "Student added" })).toBeVisible();
    const s = ((await api(page, "GET", "/teach/students")).body as any); const list = s.items ?? s;
    studentId = list.find((x: any) => x.name === "Nora Lim").id;
    const k = ((await api(page, "GET", `/teach/students/${studentId}`)).body.classes as any[])[0];
    const at = (d: number, h: number) => { const x = new Date(Date.now() + d * 864e5); x.setHours(h, 0, 0, 0); return x.toISOString(); };
    const slots = [{ starts_at: at(30, 7), duration_min: 45 }, { starts_at: at(33, 6), duration_min: 60 }];
    expect((await api(page, "POST", `/classes/${k.id}/lessons/book`, { slots })).status).toBe(200);
    expect((await api(page, "POST", `/classes/${k.id}/lessons/book`, { slots: [slots[0]] })).status).toBe(409); // clash is caught
    await page.goto(`/teach/students/${studentId}`);
    await expect(page.getByText("Next lesson")).toBeVisible();
    await noErrors(page);
  });

  test("a student asks to move a lesson and the tutor accepts a suggested time", async ({ page, browser }) => {
    await login(page, USERS.mei);
    const from = new Date().toISOString(), to = new Date(Date.now() + 40 * 864e5).toISOString();
    const cal = (await api(page, "GET", `/calendar?from=${from}&to=${to}`)).body;
    const l = cal.lessons.find((x: any) => x.status === "scheduled" && /French speaking/.test(x.class_name));
    lessonId = l.id;
    await page.goto("/calendar");
    const when = new Date(Date.now() + 21 * 864e5); when.setHours(20, 15, 0, 0);
    const asked = await api(page, "POST", `/lessons/${lessonId}/reschedule`, { reason: "School concert", options: [when.toISOString()] });
    expect(asked.status).toBe(200);
    expect((await api(page, "POST", `/lessons/${lessonId}/reschedule`, { options: [when.toISOString()] })).status).toBe(409); // one open request at a time

    const ctx = await browser.newContext(); const tutor = await ctx.newPage();
    await login(tutor, USERS.tan);
    await tutor.goto(`/teach/lessons/${lessonId}`);
    const box = tutor.getByRole("region", { name: /move this lesson/i });
    await expect(box.getByText("School concert")).toBeVisible();
    await box.getByRole("button").first().click();
    await expect.poll(async () => (await api(tutor, "GET", `/lessons/${lessonId}`)).body.starts_at).toBe(when.toISOString());
    await ctx.close();
  });

  test("feedback is saved for the student, private notes stay with the tutor", async ({ page, browser }) => {
    await login(page, USERS.tan);
    const put = await api(page, "PUT", `/lessons/${lessonId}/writeup`, { recap: "Photo cards", notes: "SECRET-TUTOR-NOTE", students: [{ student_id: (await api(page, "GET", `/lessons/${lessonId}`)).body.roster[0].id, effort: 4, went_well: "Confident answers", next_step: "Learn five time phrases", private_note: "SECRET-PRIVATE" }] });
    expect(put.status).toBe(200);
    const ctx = await browser.newContext(); const p2 = await ctx.newPage(); await login(p2, USERS.mei);
    const seen = JSON.stringify((await api(p2, "GET", `/lessons/${lessonId}`)).body);
    expect(seen).toContain("Confident answers"); expect(seen).not.toContain("SECRET");
    await ctx.close();
  });

  test("a report is made for chosen dates, edited, downloaded and shared, then the link is switched off", async ({ page, browser }) => {
    await login(page, USERS.tan);
    await page.goto("/teach/reports");
    await page.getByRole("button", { name: /Oliver Grant/ }).or(page.getByRole("link", { name: /Oliver Grant/ })).first().click();
    await page.getByLabel("Summary").fill("Oliver had a strong term. E2E-EDIT");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF" }).click()]);
    expect(dl.suggestedFilename()).toMatch(/\.pdf$/);
    const id = page.url().split("/").pop()!;
    const shared = (await api(page, "POST", `/reports/${id}/share`, { days: 30 })).body;
    const token = JSON.stringify(shared).match(/\/r\/([\w-]{20,})/)?.[1] ?? shared.token ?? shared.share?.token;
    expect(token).toBeTruthy();
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const parent = await ctx.newPage();
    await parent.goto(`/r/${token}`);
    await expect(parent.getByText("E2E-EDIT")).toBeVisible();
    expect(await parent.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await api(page, "DELETE", `/reports/${id}/share`);
    await parent.reload();
    await expect(parent.getByText("This report isn't available")).toBeVisible();
    await ctx.close();
  });

  test("another tutor can't open the report or the student", async ({ page }) => {
    await login(page, USERS.tan);
    const rid = ((await api(page, "GET", "/reports")).body as any[])[0].id;
    await page.context().clearCookies();
    await login(page, USERS.koh);
    expect((await api(page, "GET", `/reports/${rid}`)).status).toBeGreaterThanOrEqual(403);
    expect((await api(page, "GET", `/teach/students/${studentId}`)).status).toBeGreaterThanOrEqual(403);
  });

  test("feeding the pet extends its streak, and a break pauses its needs", async ({ page }) => {
    await login(page, USERS.mei);
    await page.goto("/pet");
    await expect(page.getByRole("button", { name: /^Feed / })).toBeVisible();
    const before = (await api(page, "GET", "/pet")).body.pet;
    await page.getByRole("button", { name: /^Feed / }).first().click();
    await expect.poll(async () => (await api(page, "GET", "/pet")).body.pet.hunger).toBeGreaterThan(before.hunger);
    const p = (await api(page, "POST", "/pet/pause", { days: 2 })); expect(p.status).toBe(200);
    await page.reload();
    await page.getByRole("button", { name: "End the break" }).click();
    await expect(page.getByRole("button", { name: "End the break" })).toHaveCount(0);
  });
});

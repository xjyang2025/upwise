import { test, expect } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

test.describe("admin", () => {
  test.beforeEach(async ({ page }) => { await login(page, USERS.grace); });

  test("overview, timetable, reports, fees and audit load", async ({ page }) => {
    for (const p of ["/admin", "/admin/timetable", "/admin/reports", "/admin/fees", "/admin/audit", "/admin/courses"]) { await page.goto(p); await page.waitForLoadState("networkidle"); await noErrors(page); }
  });

  test("monthly fees: bill from the register, mark paid in one click, discount shows as credit", async ({ page }) => {
    const month = new Date().toISOString().slice(0, 7);
    const before = (await api(page, "GET", `/admin/fees/monthly/${month}`)).body;
    const owing = before.students.find((s: any) => s.outstanding_cents > 0);
    expect(owing).toBeTruthy();
    await page.goto("/admin/fees");
    const row = page.locator("tr", { hasText: owing.student_name });
    await row.getByRole("button", { name: "Mark paid" }).click();
    await expect(row.getByText("Paid", { exact: true })).toBeVisible();
    const pay = (await api(page, "POST", `/admin/fees/monthly/${month}/adjustments`, { student_id: owing.student_id, amount_cents: -500, note: "Sibling discount" })).status;
    expect(pay).toBe(200);
    const after = (await api(page, "GET", `/admin/fees/monthly/${month}`)).body.students.find((s: any) => s.student_id === owing.student_id);
    expect(after.outstanding_cents).toBe(0);
    expect(after.credit_cents).toBe(500);
    await noErrors(page);
  });

  test("creates a student with a temporary password who can then sign in", async ({ page, browser }) => {
    await page.goto("/admin/users");
    await page.getByRole("button", { name: "Add person" }).click();
    const d = page.getByRole("dialog");
    await d.getByLabel("Name", { exact: true }).fill("Test Student");
    await d.getByLabel("Email", { exact: true }).fill("test.student@upwise.demo");
    await d.getByRole("button", { name: "Create" }).click();
    const code = await page.locator("dialog code, [role=dialog] code").first().innerText();
    expect(code.length).toBeGreaterThanOrEqual(8);
    const ctx = await browser.newContext(); const p2 = await ctx.newPage();
    await p2.goto("/login"); await p2.getByLabel("Email").fill("test.student@upwise.demo"); await p2.locator("input[type=password]").fill(code);
    await p2.getByRole("button", { name: "Sign in" }).click();
    await p2.waitForURL(/\/settings/); // temporary password must be replaced first
    const blocked = await p2.request.post("/api/pet/adopt", { headers: { "x-upwise": "1" }, data: { species: "cat", breed: "cat_tabby", name: "Tom" } });
    expect(blocked.status()).toBe(403);
    await p2.getByLabel("Current").fill(code);
    await p2.getByLabel("New", { exact: true }).fill("NewPassw0rd!");
    await p2.getByLabel("Confirm").fill("NewPassw0rd!");
    await p2.getByRole("button", { name: "Update password" }).click();
    await p2.waitForURL(/\/welcome/); // first sign-in: the welcome steps, then a cat, dog or rabbit
    for (let i = 0; i < 3; i++) await p2.getByRole("button", { name: /Continue|Skip|I'll do this later/ }).first().click();
    await p2.getByRole("button", { name: "Choose my pet" }).click();
    await p2.waitForURL(/\/adopt/);
    await ctx.close();
    const audit = (await api(page, "GET", "/admin/audit?action=user")).body as any[];
    expect(audit.some((a) => a.action === "user.create")).toBeTruthy();
  });

  test("settings changes are saved and validated", async ({ page }) => {
    const bad = await api(page, "PUT", "/admin/settings", { marking: { defaultConfidenceThreshold: 0.1 } });
    expect(bad.status).toBe(400); // cannot make auto-marking reckless
    await page.goto("/admin/settings");
    await page.getByLabel("Name", { exact: true }).fill("Brightside E2E");
    await page.getByRole("button", { name: "Save" }).click();
    await expect.poll(async () => (await api(page, "GET", "/auth/public")).body.centre.name).toBe("Brightside E2E");
  });

  test("bulk import validates every row before creating anything", async ({ page }) => {
    const r = await api(page, "POST", "/admin/users/import", { rows: [{ name: "A", email: "a.e2e@upwise.demo" }, { name: "B", email: "not-an-email" }] });
    expect(r.body.ok).toBe(false);
    const users = (await api(page, "GET", "/admin/users?q=a.e2e")).body as any[];
    expect(users.length).toBe(0);
  });
});

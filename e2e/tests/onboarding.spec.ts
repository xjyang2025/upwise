import { test, expect } from "@playwright/test";
import { CENTRE_CODE } from "./helpers";

test.describe("first run", () => {
  test("sign-in page has no demo accounts, and the language switch works", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByText("Demo accounts")).toHaveCount(0);
    await page.getByRole("radio", { name: "简体中文" }).click();
    await expect(page.getByRole("button", { name: "登录" })).toBeVisible();
    await page.getByRole("radio", { name: "English" }).click();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  });

  test("a new teacher is welcomed, saves subjects and language, and lands on their desk", async ({ page }) => {
    await page.goto("/register");
    await page.getByRole("button", { name: "I'm a teacher" }).click();
    const inputs = page.locator("form input");
    await inputs.nth(0).fill("Alex Rivera");
    await inputs.nth(1).fill(`alex.${Date.now()}@example.test`);
    await inputs.nth(2).fill("Teach2026ok");
    await inputs.nth(3).fill(CENTRE_CODE);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL(/\/welcome/);
    await page.locator("main").getByRole("radio", { name: /简体中文/ }).click();
    await page.getByRole("button", { name: "继续" }).click();
    await page.getByRole("button", { name: "数学" }).click();
    await page.getByRole("button", { name: "继续" }).click();
    await page.getByRole("button", { name: "继续" }).click();
    await page.getByRole("button", { name: "进入我的工作台" }).click();
    await page.waitForURL(/\/teach$/);
    const me = await page.evaluate(() => fetch("/api/auth/me").then((r) => r.json()));
    expect(me.user.onboarded).toBe(true);
    expect(me.user.prefs.lang).toBe("zh");
    expect(me.user.teacher_profile.subjects).toBe("Maths");
    await page.goto("/welcome");
    await page.waitForURL(/\/teach$/); // only shown once
  });

  test("the site is installable: manifest, icons and service worker are served", async ({ request }) => {
    const m = await (await request.get("/manifest.webmanifest")).json();
    expect(m.display).toBe("standalone");
    for (const i of m.icons) expect((await request.get(i.src)).ok()).toBeTruthy();
    const sw = await request.get("/sw.js");
    expect(sw.ok()).toBeTruthy();
    expect(await sw.text()).toContain("/api/");
  });
});

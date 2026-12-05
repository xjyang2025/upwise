import { test, expect } from "@playwright/test";
import { api, PW, USERS } from "./helpers";
import { mailTo } from "../mail-sink";

const linkIn = (raw: string) => raw.match(/http:\/\/localhost:4300\/reset-password\?token=[A-Za-z0-9_-]+/)?.[0];

test.describe("forgotten password", () => {
  test("a student resets their password from the emailed link", async ({ page }) => {
    const who = USERS.sofia;
    await page.goto("/login");
    await page.getByLabel("Email").fill(who);
    await page.getByRole("link", { name: "Forgot password?" }).click();
    await expect(page.getByLabel("Email")).toHaveValue(who); // carried over from the sign-in form
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByText("Check your email")).toBeVisible();

    await expect.poll(() => mailTo(who).length, { timeout: 10_000 }).toBeGreaterThan(0);
    const link = linkIn(mailTo(who).at(-1)!)!;
    expect(link).toBeTruthy();

    await page.goto(link);
    await page.getByLabel("New password", { exact: true }).fill("weak");
    await page.getByLabel("Confirm new password").fill("weak");
    await page.getByRole("button", { name: "Save new password" }).click();
    await expect(page.getByRole("alert")).toContainText(/at least 8/);

    await page.getByLabel("New password", { exact: true }).fill("Fresh2026pass");
    await page.getByLabel("Confirm new password").fill("Fresh2026pass");
    await page.getByRole("button", { name: "Save new password" }).click();
    await page.waitForURL((u) => !/reset-password|login/.test(u.pathname)); // signed in

    // The link only works once, and the old password no longer works.
    await page.context().clearCookies();
    await page.goto(link);
    await expect(page.getByText("expired or was already used")).toBeVisible();
    expect((await api(page, "POST", "/auth/login", { email: who, password: PW })).status).toBe(401);
    expect((await api(page, "POST", "/auth/login", { email: who, password: "Fresh2026pass" })).status).toBe(200);

    // The outgoing-email log never keeps the link.
    await api(page, "POST", "/auth/logout");
    await api(page, "POST", "/auth/login", { email: USERS.grace, password: PW });
    const st = await api(page, "GET", "/admin/system");
    expect(JSON.stringify(st.body ?? {})).not.toContain("reset-password?token=");
  });

  test("the answer is the same for unknown emails, and no email is sent", async ({ page }) => {
    const r = await api(page, "POST", "/auth/forgot", { email: "nobody.here@example.test" });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true });
    expect(mailTo("nobody.here@example.test")).toHaveLength(0);
  });

  test("a made-up token is refused", async ({ page }) => {
    expect((await api(page, "POST", "/auth/reset", { token: "x".repeat(43), password: "Fresh2026pass" })).status).toBe(400);
    await page.goto("/reset-password?token=" + "y".repeat(43));
    await expect(page.getByText("expired or was already used")).toBeVisible();
  });
});

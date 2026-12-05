import { expect, type Page } from "@playwright/test";
export const PW = process.env.E2E_PASSWORD!; // generated per run in playwright.config.ts
export const CENTRE_CODE = process.env.E2E_CENTRE_CODE!;
export const USERS = { mei: "mei.chen@upwise.demo", sofia: "sofia.lim@upwise.demo", koh: "daniel.koh@upwise.demo", tan: "rachel.tan@upwise.demo", grace: "grace.ho@upwise.demo" };

export async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.locator("input[type=password]").fill(PW);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}
/** JSON API call that shares the browser's session cookie. */
export async function api(page: Page, method: string, url: string, data?: unknown) {
  const r = await page.request.fetch(`/api${url}`, { method, data, headers: { "x-upwise": "1" } });
  const body = await r.json().catch(() => null);
  return { status: r.status(), body };
}
export async function noErrors(page: Page) {
  await expect(page.locator("[role=alert]")).toHaveCount(0);
}

import { test, expect } from "@playwright/test";
import { login, noErrors, PW, USERS } from "./helpers";

// One browser shares one sign-in. When someone else signs in from another window,
// windows still showing the old person must switch to the new person's own pages
// instead of showing the old pages with "Not found" errors.
test.describe("signing in as someone else in another window", () => {
  for (const [who, email, home] of [["teacher", USERS.tan, /^\/teach/], ["student", USERS.mei, /^\/(welcome|adopt|settings|)$/]] as const) {
    test(`an admin window switches to the ${who}'s pages`, async ({ page, context }) => {
      await login(page, USERS.grace);
      await page.goto("/admin");
      await expect(page.getByRole("heading").first()).toBeVisible();
      const other = await context.newPage();
      await login(other, email);
      await other.close();
      // The admin window reloads into the newly signed-in person's area.
      await expect.poll(() => new URL(page.url()).pathname, { timeout: 10_000 }).toMatch(home);
      await page.waitForLoadState("networkidle");
      expect(new URL(page.url()).pathname).toMatch(home);
      await noErrors(page);
      const me = await (await page.request.get("/api/auth/me")).json();
      expect(me.email ?? me.user?.email).toBe(email);
    });
  }
});

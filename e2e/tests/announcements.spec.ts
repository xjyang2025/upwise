import { expect, test } from "@playwright/test";
import { login, noErrors, USERS } from "./helpers";

test("the administrator posts separately to teachers and to students", async ({ page, browser }) => {
  await login(page, USERS.grace);
  for (const [audience, title] of [["Teachers only", "Staff news"], ["Students only", "Student news"]]) {
    await page.goto("/announcements?new=1");
    const box = page.getByRole("dialog");
    await box.getByLabel("Audience").selectOption({ label: audience });
    await expect(box.getByText("Also email parents/guardians")).toHaveCount(audience === "Teachers only" ? 0 : 1);
    await box.getByLabel("Title").fill(title);
    await box.getByLabel("Message").fill(`${title} in full`);
    await box.getByRole("button", { name: "Post", exact: true }).click();
    await expect(page.getByRole("article").filter({ hasText: title }).getByText(audience)).toBeVisible();
  }
  await noErrors(page);
  for (const [who, sees, not] of [[USERS.tan, "Staff news", "Student news"], [USERS.mei, "Student news", "Staff news"]]) {
    const p = await (await browser.newContext()).newPage();
    await login(p, who);
    await p.goto("/announcements");
    await expect(p.getByRole("heading", { name: sees })).toBeVisible();
    await expect(p.getByText(not)).toHaveCount(0);
    await p.context().close();
  }
});

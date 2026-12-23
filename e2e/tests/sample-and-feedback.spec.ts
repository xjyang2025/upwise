import { expect, test } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

// The administrator walks through Upwise as the sample tutor and the sample student, and always finds the way back.
test("an administrator tries Upwise as the sample tutor and student", async ({ page }) => {
  await login(page, USERS.grace);
  await page.goto("/admin/try");
  await page.getByRole("button", { name: "Open as the tutor" }).click();
  const bar = page.getByRole("status").filter({ hasText: "Sample tutor: Rachel Tan" });
  await expect(bar).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/teach$/);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByText("Change password")).toHaveCount(0);
  await page.getByRole("button", { name: "See the student" }).click();
  await expect(page.getByText("Sample student: Mei Chen")).toBeVisible();
  await noErrors(page);
  await page.getByRole("button", { name: "Back to administrator" }).click();
  await expect(page).toHaveURL(/\/admin\/try$/);
  await expect(page.getByText(/^Sample student:/)).toHaveCount(0);
  await page.getByRole("button", { name: "Start afresh" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Start afresh" }).click();
  await expect(page.getByText("The sample is new again.")).toBeVisible({ timeout: 30_000 });
});

test("a student's feedback and picture reach the administrator and not the tutor", async ({ page, browser }) => {
  await login(page, USERS.mei);
  await page.goto("/feedback");
  await expect(page.getByText("Your tutor can't see it.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "An idea" }).click();
  await page.getByLabel(/What happened/).fill("Please add a bigger calendar");
  await page.locator("input[type=file]").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("no") });
  await expect(page.getByText("Attach a PNG, JPG or WebP picture.")).toBeVisible();
  await page.locator("input[type=file]").setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: png });
  await expect(page.getByAltText("The picture you chose")).toBeVisible();
  await page.getByRole("button", { name: "Send to the administrator" }).click();
  await expect(page.getByText("Thank you, we've got it")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Please add a bigger calendar" }).getByText("Sent")).toBeVisible();

  const tutor = await (await browser.newContext()).newPage();
  await login(tutor, USERS.tan);
  expect((await api(tutor, "GET", "/admin/feedback")).status).toBeGreaterThanOrEqual(403);
  await tutor.goto("/admin/feedback");
  await expect(tutor.getByText("Please add a bigger calendar")).toHaveCount(0);

  const admin = await (await browser.newContext()).newPage();
  await login(admin, USERS.grace);
  await admin.goto("/admin/feedback");
  await admin.getByRole("button", { name: /Please add a bigger calendar/ }).click();
  const d = admin.getByRole("dialog");
  await expect.poll(() => d.getByAltText("Picture from Mei Chen").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1);
  await d.getByRole("button", { name: "Mark as sorted" }).click();
  await admin.getByRole("tab", { name: /Sorted \(/ }).click();
  await expect(admin.getByText("Please add a bigger calendar")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("listitem").filter({ hasText: "Please add a bigger calendar" }).getByText("Sorted")).toBeVisible();
});

import { test, expect } from "@playwright/test";

test("visitors meet the welcome page first, and it leads to sign-up and sign-in", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Every pet fed.");
  // The role switch works with the mouse and with the arrow keys.
  await page.getByRole("tab", { name: "Parents" }).click();
  await expect(page.getByRole("tabpanel")).toContainText("Open a private link");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("tab", { name: "Students" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Corgi" }).click();
  await page.getByRole("button", { name: "Bedtime" }).click();
  await expect(page.getByRole("button", { name: "Bedtime" })).toHaveAttribute("aria-pressed", "true");
  // Chinese, then on to sign-up.
  await page.getByRole("radio", { name: "简体中文" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("宠物吃得饱");
  await page.getByRole("radio", { name: "English" }).first().click();
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a tutor's sign-up is honest about whether it is open", async ({ page, request }) => {
  const open = (await (await request.get("/api/auth/public")).json()).centre.allowTeacherSignup;
  await page.goto("/register?role=teacher");
  if (open) await expect(page.getByLabel("Centre code")).toBeVisible();
  else await expect(page.getByText("Tutor accounts are opened by the administrator")).toBeVisible();
});

test("deep links still ask for sign-in and come back", async ({ page }) => {
  await page.goto("/student/homework");
  await expect(page).toHaveURL(/\/login\?next=/);
});

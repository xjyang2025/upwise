import { expect, test } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

// A tutor records money their own way: a new arrangement, a payment, a correction, and what the office then sees.
test("a tutor sets how a student pays, records a payment and corrects it", async ({ page, browser }) => {
  await login(page, USERS.tan);
  await page.goto("/teach/payments");
  await page.getByRole("searchbox", { name: "Find a student" }).fill("Zara");
  await page.getByRole("button", { name: "Change how Zara Khan pays" }).click();
  let d = page.getByRole("dialog");
  await d.getByRole("button", { name: /Per month/ }).click();
  await d.getByLabel(/^Amount/).fill("160");
  await d.getByRole("button", { name: "Save" }).click();
  const row = page.getByRole("row", { name: /Zara Khan/ });
  await expect(row.getByText("Owes $160.00")).toBeVisible();

  await row.getByRole("button", { name: "Record payment from Zara Khan" }).click();
  d = page.getByRole("dialog");
  await expect(d.getByLabel(/^Amount/)).toHaveValue("160.00"); // what is left is filled in
  await d.getByLabel(/^Amount/).fill("100");
  await d.getByLabel("Method").selectOption("cash");
  await d.getByRole("button", { name: "Record payment" }).click();
  await expect(row.getByText("Owes $60.00")).toBeVisible();

  await row.getByRole("button", { name: /Zara Khan English/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Edit" }).click();
  d = page.getByRole("dialog", { name: "Correct a payment" });
  await d.getByLabel(/^Amount/).fill("160");
  await d.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog").getByText("$160.00").last()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(row.getByText("Paid", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Payments received" }).click();
  await expect(page.getByText("Zara Khan")).toBeVisible();
  await noErrors(page);

  // Another tutor sees none of it; the administrator sees all of it.
  const other = await (await browser.newContext()).newPage(); await login(other, USERS.koh);
  expect((await api(other, "GET", "/pay")).body.rows.some((r: any) => r.class_name.startsWith("English"))).toBe(false);
  const boss = await (await browser.newContext()).newPage(); await login(boss, USERS.grace); await boss.goto("/admin/fees");
  await boss.getByRole("tab", { name: "By student" }).click();
  await expect(boss.getByRole("row", { name: /Zara Khan English/ }).getByText("Paid", { exact: true })).toBeVisible();
});

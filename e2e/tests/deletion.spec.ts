import { expect, test } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

// An administrator removes what shouldn't be there. Each test makes its own things first, so the demo data stays whole.
test("an account is deleted only after its name is typed, and can no longer sign in", async ({ page }) => {
  await login(page, USERS.grace);
  const made = await api(page, "POST", "/admin/users", { name: "Temp Learner", email: "temp.learner@example.test", role: "student" });
  expect(made.status).toBe(200);
  await page.goto("/admin/users");
  await page.getByRole("row", { name: /Temp Learner/ }).getByRole("button", { name: "Edit" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  const d = page.getByRole("dialog", { name: "Delete this account for good?" }), go = d.getByRole("button", { name: "Delete for good" });
  await expect(d.getByRole("button", { name: "Disable instead" })).toBeVisible();
  await expect(go).toBeDisabled();
  await d.getByRole("textbox").fill("Temp"); await expect(go).toBeDisabled();
  await page.keyboard.press("Escape"); await expect(d).toHaveCount(0); // Escape works while typing, and steps back to the person
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await d.getByRole("textbox").fill("Temp Learner"); await go.click();
  await expect(page.getByText("Temp Learner deleted.")).toBeVisible();
  await expect(page.getByRole("row", { name: /Temp Learner/ })).toHaveCount(0);
  await noErrors(page);
  expect((await api(page, "POST", "/auth/login", { email: "temp.learner@example.test", password: made.body.temp_password })).status).toBe(401);
});

test("administrators can't delete themselves", async ({ page }) => {
  await login(page, USERS.grace);
  await page.goto("/admin/users"); await page.getByRole("tab", { name: "Admins" }).click();
  await page.getByRole("row", { name: /Grace Ho/ }).getByRole("button", { name: "Edit" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Save" })).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true })).toHaveCount(0);
});

test("a course can be archived instead, then deleted from the archive", async ({ page }) => {
  await login(page, USERS.grace);
  expect((await api(page, "POST", "/courses", { code: "TMP-1", name: "Temp Course", subject: "Art", colour: "info" })).status).toBe(200);
  await page.goto("/admin/courses");
  const card = page.locator("section", { hasText: "Temp Course" }).last();
  await card.getByRole("button", { name: "Edit" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  let d = page.getByRole("dialog", { name: "Delete this course for good?" });
  await expect(d.getByText("Nothing. There is no work, mark or payment here.")).toBeVisible();
  await d.getByRole("button", { name: "Archive instead" }).click();
  await page.getByRole("button", { name: /^Archived/ }).click();
  await page.getByRole("button", { name: "Delete Temp Course" }).click();
  d = page.getByRole("dialog", { name: "Delete this course for good?" });
  await d.getByRole("textbox").fill("temp course"); await d.getByRole("button", { name: "Delete for good" }).click();
  await expect(page.getByText("Temp Course deleted.")).toBeVisible();
  await expect(page.getByText("TMP-1")).toHaveCount(0);
  await noErrors(page);
});

test("payments recorded by mistake are picked, totalled and deleted, and the balance returns", async ({ page }) => {
  await login(page, USERS.grace);
  const board = async () => (await api(page, "GET", "/pay")).body, sofia = (b: any) => b.rows.find((r: any) => r.student_name === "Sofia Lim");
  const start = await board(), row = sofia(start);
  for (const amount_cents of [111, 222]) expect((await api(page, "POST", "/pay/payments", { class_id: row.class_id, student_id: row.student_id, amount_cents, method: "cash", paid_on: new Date().toLocaleDateString("en-CA"), month: start.this_month })).status).toBe(200);
  expect((await board()).received_cents).toBe(start.received_cents + 333);
  await page.goto("/admin/fees"); await page.getByRole("tab", { name: "By student" }).click(); await page.getByRole("tab", { name: "Payments received" }).click();
  await page.getByRole("checkbox", { name: /Sofia Lim, \$1\.11/ }).check(); await page.getByRole("checkbox", { name: /Sofia Lim, \$2\.22/ }).check();
  await expect(page.getByText("2 selected")).toBeVisible();
  await page.getByRole("button", { name: "Delete selected" }).click();
  const d = page.getByRole("dialog", { name: "Delete 2 payment records?" });
  await expect(d.getByText("Sofia Lim × 2")).toBeVisible(); await expect(d.getByText("$3.33").last()).toBeVisible();
  await d.getByRole("button", { name: "Delete for good" }).click();
  await expect(page.getByText("2 payments deleted.")).toBeVisible();
  const end = await board(); expect([end.received_cents, sofia(end).outstanding_cents]).toEqual([start.received_cents, row.outstanding_cents]);
  await noErrors(page);
});

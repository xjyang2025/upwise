import { test, expect } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

// The hand-written question editor: safe defaults, save checks, long-quiz tools and the student preview.
test.describe("activity question editor", () => {
  test.beforeEach(async ({ page }) => { await login(page, USERS.koh); });

  test("new multiple-choice questions start unticked with four options and can't be saved half-done", async ({ page }) => {
    const courses = (await api(page, "GET", "/courses")).body as any[];
    test.skip(!courses?.length, "no course");
    const x = (await api(page, "POST", "/activities", { course_id: courses[0].id, type: "practice", title: "E2E editor" })).body;
    await page.goto(`/teach/activities/${x.id}`);
    await page.getByRole("button", { name: "+ Multiple choice" }).click();
    const q = page.getByTestId("question-1");
    await expect(q.getByRole("radio")).toHaveCount(4);
    for (const r of await q.getByRole("radio").all()) await expect(r).not.toBeChecked();

    // Nothing ticked and empty options: refused, with the reasons shown on the question.
    await q.getByRole("textbox").first().fill("Which is a fruit?");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(q.getByText("Tick the correct answer.")).toBeVisible();
    await expect(q.getByText(/Options A, B, C, D are empty/)).toBeVisible();
    expect((await api(page, "GET", `/activities/${x.id}`)).body.content.items).toHaveLength(0);

    for (const [i, t] of ["Banana", "Brick", "Chair", "Spoon"].entries()) await q.getByPlaceholder(`Option ${"ABCD"[i]}`).fill(t);
    await q.getByRole("radio", { name: "Option A is correct" }).check();
    // Single-answer by default: picking B replaces A.
    await q.getByRole("radio", { name: "Option B is correct" }).check();
    await expect(q.getByRole("radio", { name: "Option A is correct" })).not.toBeChecked();
    await q.getByRole("radio", { name: "Option A is correct" }).check();

    // The server refuses two ticks without "multiple answers", even if the page is bypassed.
    const bad = await api(page, "PATCH", `/activities/${x.id}`, { content: { items: [{ id: "z", kind: "mcq", prompt: "P", options: [{ id: "a", text: "1" }, { id: "b", text: "2" }], correct: ["a", "b"], multi: false }] } });
    expect(bad.status).toBe(400);
    expect(bad.body.error ?? bad.body.message ?? JSON.stringify(bad.body)).toMatch(/Allow multiple answers/);

    await page.getByRole("button", { name: "+ Fill in the blank" }).click();
    const f = page.getByTestId("question-2");
    await expect(f.getByText(/ignores capitals and extra spaces/)).toBeVisible();
    await f.getByRole("textbox").nth(0).fill("I like ___.");
    await f.getByRole("textbox").nth(1).fill("bananas");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("All changes saved")).toBeVisible();
    const saved = (await api(page, "GET", `/activities/${x.id}`)).body.content.items;
    expect(saved[0]).toMatchObject({ correct: ["a"], multi: false });

    // Reorder with the arrows, then preview as a student.
    await page.getByRole("button", { name: "Move question 2 up" }).click();
    await expect(page.getByText("Unsaved changes")).toBeVisible();
    await page.getByRole("button", { name: /Preview as student/ }).click();
    await expect(page).toHaveURL(new RegExp(`/teach/activities/${x.id}/preview`));
    await expect(page.getByText("Student preview.")).toBeVisible();
    await page.getByLabel("Blank 1").fill("  BANANAS ");
    await page.getByRole("button", { name: "Banana" }).click();
    await page.getByRole("button", { name: "Finish" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Finish" }).click();
    await expect(page.getByText("100%")).toBeVisible();
    await noErrors(page);
    const after = (await api(page, "GET", `/activities/${x.id}`)).body;
    expect(after.content.items[0].kind).toBe("fill"); // the reorder was saved before previewing
    expect(after.locked).toBe(false); // a preview is not an attempt
  });

  test("unsaved edits are kept on the device and can be restored", async ({ page }) => {
    const courses = (await api(page, "GET", "/courses")).body as any[];
    test.skip(!courses?.length, "no course");
    const x = (await api(page, "POST", "/activities", { course_id: courses[0].id, type: "truefalse", title: "E2E draft" })).body;
    await page.goto(`/teach/activities/${x.id}`);
    await page.getByRole("button", { name: "+ Add item" }).click();
    await page.getByTestId("question-1").getByRole("textbox").first().fill("The sun is a star.");
    await page.waitForTimeout(900);
    page.once("dialog", (d) => d.accept());
    await page.reload();
    await page.getByRole("button", { name: "Restore" }).click();
    await page.getByTestId("question-1").getByRole("button", { name: /^1/ }).click();
    await expect(page.getByTestId("question-1").getByRole("textbox").first()).toHaveValue("The sun is a star.");
  });
});

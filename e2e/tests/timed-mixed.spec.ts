// Homework that mixes types, time limits that hand in by themselves, and answer boxes that only take typing.
import { createRequire } from "node:module";
import { test, expect, type Browser, type Page } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

const pg = createRequire(new URL("../../server/package.json", import.meta.url))("pg");
/** Move a running clock, so tests don't wait whole minutes. */
const setClock = async (assignmentId: string, secondsLeft: number) => {
  const db = new pg.Client({ connectionString: process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL }); await db.connect();
  try { expect((await db.query("UPDATE upwise_e2e.work_sessions SET deadline_at=$1 WHERE assignment_id=$2 AND status='active'", [new Date(Date.now() + secondsLeft * 1000).toISOString(), assignmentId])).rowCount).toBe(1); } finally { await db.end(); }
};
const as = async (browser: Browser, who: string, o = {}) => { const c = await browser.newContext(o); const p = await c.newPage(); await login(p, who); return p; };
const OFF = "Copy and paste are off here. Please type your answer yourself.";
/** Paste the way a browser does: the real shortcut, with something on the clipboard. */
const paste = async (page: Page, text: string) => { await page.evaluate((x) => navigator.clipboard.writeText(x), text); await page.keyboard.press("ControlOrMeta+V"); };

let cls: any, keyId: string, actId: string, mixedId: string;
const due = new Date(Date.now() + 5 * 864e5).toISOString();

test.describe.serial("timed, mixed and typed-only homework", () => {
  test("a tutor sets one timed homework with questions, an essay, a file and an activity", async ({ page }) => {
    await login(page, USERS.koh);
    const student = await as(page.context().browser()!, USERS.mei);
    const hers = (await api(student, "GET", "/assignments")).body.map((a: any) => a.course_id); await student.context().close();
    cls = ((await api(page, "GET", "/classes")).body as any[]).find((k) => hers.includes(k.course_id));
    const k = await page.request.post("/api/answer-keys", { headers: { "x-upwise": "1" }, multipart: { title: "E2E timed key", text: "1. Capital of France? => Paris\n2. Capital of Japan? => Tokyo", course_id: cls.course_id } });
    keyId = (await k.json()).id;
    await expect.poll(async () => (await api(page, "GET", `/answer-keys/${keyId}`)).body.status, { timeout: 30_000 }).toBe("review");
    expect((await api(page, "POST", `/answer-keys/${keyId}/confirm`)).status).toBe(200);
    actId = (await api(page, "POST", `/answer-keys/${keyId}/to-activity`, { course_id: cls.course_id })).body.id ?? "";

    await page.goto(`/teach/assignments/new?course=${cls.course_id}&class=${cls.id}&key=${keyId}&activity=${actId}`);
    await page.getByRole("button", { name: "Mixed", exact: true }).click();
    const save = page.getByRole("button", { name: "Save draft" });
    await page.getByLabel("Title", { exact: true }).fill("E2E mixed");
    const types = page.getByRole("group", { name: "Types in this homework" });
    await types.getByRole("button", { name: "Questions" }).click();
    await expect(save).toBeDisabled(); // one type isn't a mix
    for (const n of ["Essay / writing", "File upload", "Activity"]) await types.getByRole("button", { name: n }).click();
    await page.getByLabel("Prompt (shown at the top of the editor)").fill("Describe your street.");
    await page.getByLabel("Min words").fill("5"); await page.getByLabel("Max words").fill("50");
    await page.getByLabel("What should they upload?").fill("A photo of your notes");
    await page.getByLabel("File is out of").fill("5");
    await page.getByRole("group", { name: "Quick choices" }).getByRole("button", { name: "30 min" }).click();
    await expect(page.getByLabel("Time limit (min)")).toHaveValue("30");
    await save.click();
    await expect(page).toHaveURL(/\/teach\/assignments\/a_/);
    mixedId = page.url().split("/").pop()!;
    await expect(page.getByText("Questions + Writing + File upload + Activity")).toBeVisible();
    const a = (await api(page, "GET", `/assignments/${mixedId}`)).body;
    expect([a.kind, a.time_limit_min, a.parts.map((p: any) => p.type)]).toEqual(["mixed", 30, ["questions", "essay", "file", "activity"]]);
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText("Published — students have been notified.")).toBeVisible();
    await noErrors(page);
  });

  test("a student starts the clock, types every part and hands in once; the tutor marks each part", async ({ browser }) => {
    const page = await as(browser, USERS.mei, { permissions: ["clipboard-read", "clipboard-write"] });
    await page.goto(`/homework/${mixedId}`);
    await expect(page.getByText("You have 30 minutes once you press Start.")).toBeVisible();
    await expect(page.getByText("Capital of France?")).toHaveCount(0); // nothing to see before the clock starts
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await page.getByRole("button", { name: "Start now" }).click();
    await expect(page.getByRole("timer")).toHaveText(/^(30:00|29:\d\d)$/);

    // Answer boxes: paste, drop, copy and cut do nothing; typing does.
    const q1 = page.locator('[data-q="1"] input'), essay = page.locator(".ProseMirror");
    await q1.click(); await paste(page, "Paris");
    await expect(page.getByText(OFF).first()).toBeVisible(); await expect(q1).toHaveValue("");
    await q1.pressSequentially("Paris");
    await q1.press("ControlOrMeta+A"); await q1.press("ControlOrMeta+X"); await expect(q1).toHaveValue("Paris");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Paris"); // still the pasted text's, not cut away
    await q1.press("ControlOrMeta+C");
    await page.locator('[data-q="2"] input').pressSequentially("Tokyo");
    await essay.click(); await paste(page, "An essay from somewhere else"); await expect(essay).toHaveText("");
    for (const sel of ['[data-q="1"] input', ".ProseMirror"]) expect(await page.locator(sel).evaluate((el) => { const d = new DataTransfer(); d.setData("text/plain", "dropped"); return el.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: d })); })).toBe(false);
    await essay.pressSequentially("My street is quiet and green.");

    // Chinese input: composing characters is typing, not pasting.
    const ime = await page.context().newCDPSession(page);
    await ime.send("Input.imeSetComposition", { text: "ni", selectionStart: 2, selectionEnd: 2 });
    await ime.send("Input.insertText", { text: "你好" });
    await expect(essay).toHaveText("My street is quiet and green.你好");
    // A phone keyboard's clipboard key "types" the whole text at once.
    await ime.send("Input.insertText", { text: "copied ".repeat(12) });
    await expect(essay).toHaveText("My street is quiet and green.你好");

    await page.getByRole("button", { name: "Hand in", exact: true }).click();
    await expect(page.getByText("Finish every part before handing in: Add your file · Finish the activity")).toBeVisible();
    await page.locator("#part-file input[type=file]").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("my notes") });
    await expect(page.locator("#part-file").getByRole("button", { name: "Remove" })).toBeVisible();
    await expect(q1).toHaveValue("Paris");
    await page.locator("#part-activity").getByRole("link", { name: /^Start/ }).click();
    await expect(page.getByRole("timer")).toBeVisible(); // the same clock
    const box = page.locator("[data-tour=play-stage] input").first();
    await box.click(); await paste(page, "Paris"); await expect(box).toHaveValue("");
    await box.pressSequentially("Paris");
    await page.getByRole("button", { name: "Finish", exact: true }).click(); await page.getByRole("dialog").getByRole("button", { name: "Finish" }).click();
    await page.getByRole("link", { name: "Back to the homework" }).click();
    await expect(page.locator("#part-activity")).toContainText("You scored 1 out of 2");
    await expect(q1).toHaveValue("Paris"); await expect(essay).toHaveText("My street is quiet and green.你好");
    await page.getByRole("button", { name: "Hand in", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Hand in" }).click();
    await expect(page.getByText(/^Handed in/).first()).toBeVisible();
    await expect(page.getByRole("timer")).toHaveCount(0);
    await noErrors(page);

    const t = await as(browser, USERS.koh);
    let row: any;
    await expect.poll(async () => { row = (await api(t, "GET", `/assignments/${mixedId}`)).body.students.find((s: any) => s.submission?.submitted_at); return row?.submission.status; }, { timeout: 30_000 }).toBe("needs_review");
    await t.goto(`/teach/submissions/${row.submission.id}`);
    await expect(t.getByText("You can send the marks once every part has a mark.")).toBeVisible();
    await t.getByLabel("Score (out of 10)").fill("8"); await t.locator("section", { has: t.getByLabel("Score (out of 10)") }).getByRole("button", { name: "Save mark" }).last().click();
    await expect(t.getByText("8/10")).toBeVisible();
    await t.getByLabel("Score (out of 5)").fill("4"); await t.locator("section", { has: t.getByLabel("Score (out of 5)") }).getByRole("button", { name: "Save mark" }).last().click();
    await t.getByRole("button", { name: "Send marks to student" }).click();
    await expect.poll(async () => (await api(t, "GET", `/submissions/${row.submission.id}`)).body.status).toBe("released");
    await page.reload();
    await expect(page.getByText("15 / 19")).toBeVisible();
    await expect(page.getByRole("row", { name: /File upload.*4 \/ 5/ })).toBeVisible();
    await t.context().close(); await page.context().close();
  });

  test("when the time ends the work is handed in by itself, with the last words typed", async ({ browser }) => {
    const t = await as(browser, USERS.koh), page = await as(browser, USERS.mei);
    const make = async (b: any) => { const id = (await api(t, "POST", "/assignments", { course_id: cls.course_id, class_ids: [cls.id], due_at: due, time_limit_min: 10, ...b })).body.id; expect((await api(t, "POST", `/assignments/${id}/publish`, { notify: "none" })).status).toBe(200); return id as string; };
    const id = await make({ title: "E2E timed", kind: "questions", answer_key_id: keyId });
    await page.goto(`/homework/${id}`);
    await page.getByRole("button", { name: "Start", exact: true }).click(); await page.getByRole("button", { name: "Start now" }).click();
    await expect(page.getByRole("timer")).toBeVisible();

    // The tutor sees who is working and can give more time.
    await t.goto(`/teach/assignments/${id}`);
    await expect(t.getByText("Working now")).toBeVisible();
    await t.getByRole("button", { name: "+ Time" }).click();
    await t.getByRole("dialog").getByLabel("Extra minutes").fill("5"); await t.getByRole("dialog").getByLabel("Reason (kept in the audit log)").fill("Slow start");
    await t.getByRole("button", { name: "Add time" }).click();
    await page.reload();
    await expect(page.getByText("Your teacher added 5 extra minutes")).toBeVisible();
    await expect(page.getByRole("timer")).toHaveText(/^1[45]:\d\d$/);

    // Blanks stop an early hand-in, but not the one at the end of the time.
    await page.getByRole("button", { name: "Hand in", exact: true }).click();
    await expect(page.getByText("When the time ends, your work is handed in even with blanks.")).toBeVisible();

    await setClock(id, 7); await page.reload();
    await page.locator('[data-q="1"] input').pressSequentially("Paris", { delay: 30 });
    await expect(page.getByText(/^Time ran out\./)).toBeVisible({ timeout: 20_000 });
    const s = (await api(page, "GET", `/assignments/${id}`)).body.submissions;
    expect(s).toHaveLength(1);
    expect([s[0].auto_submitted, s[0].answers]).toEqual([true, { 1: "Paris" }]);
    let row: any;
    await expect.poll(async () => { row = (await api(t, "GET", `/assignments/${id}`)).body.students.find((r: any) => r.submission?.auto_submitted); return row?.submission.status; }, { timeout: 30_000 }).toBe("ready");
    await t.goto(`/teach/submissions/${row.submission.id}`);
    await expect(t.getByText("Time ran out, so this was handed in as it was.")).toBeVisible();
    await expect(t.getByText("Left undone: 1 question is blank.")).toBeVisible();

    // The page can be closed: the server hands the work in without it.
    const away = await make({ title: "E2E away", kind: "questions", answer_key_id: keyId });
    expect((await api(page, "POST", `/assignments/${away}/start`)).status).toBe(200);
    expect((await api(page, "PUT", `/assignments/${away}/draft`, { answers: { 2: "Tokyo" } })).status).toBe(200);
    await page.context().close();
    await setClock(away, -11);
    await expect.poll(async () => (await api(t, "GET", `/assignments/${away}`)).body.students.some((r: any) => r.submission?.auto_submitted), { timeout: 30_000 }).toBe(true);
    await t.context().close();
  });

  test("the essay page only takes typing", async ({ browser }) => {
    const t = await as(browser, USERS.koh);
    const id = (await api(t, "POST", "/assignments", { course_id: cls.course_id, class_ids: [cls.id], due_at: due, title: "E2E typed essay", kind: "essay", category: "essay", max_marks: 10, essay: { prompt: "Write.", time_limit_min: null } })).body.id;
    expect((await api(t, "POST", `/assignments/${id}/publish`, { notify: "none" })).status).toBe(200);
    await t.context().close();
    const page = await as(browser, USERS.mei, { permissions: ["clipboard-read", "clipboard-write"] });
    await page.goto(`/write/${id}`);
    const essay = page.locator(".ProseMirror");
    await essay.click(); await paste(page, "Copied work"); await expect(page.getByText(OFF).first()).toBeVisible(); await expect(essay).toHaveText("");
    await essay.pressSequentially("Typed work"); await expect(essay).toHaveText("Typed work");
    await page.context().close();
  });
});

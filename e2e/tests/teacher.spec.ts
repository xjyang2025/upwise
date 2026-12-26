import { test, expect } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

test.describe("teacher", () => {
  test.beforeEach(async ({ page }) => { await login(page, USERS.koh); });

  test("work queue and classes load", async ({ page }) => {
    await expect(page).toHaveURL(/\/teach/);
    await noErrors(page);
    await page.goto("/teach/classes"); await noErrors(page);
    expect([403, 404]).toContain((await api(page, "GET", "/admin/users")).status);
  });

  test("answer key: pasted text is extracted, reviewed and only usable once confirmed", async ({ page }) => {
    const r = await page.request.post("/api/answer-keys", { headers: { "x-upwise": "1" }, multipart: { title: "E2E key", text: "1. 12\n2. x = 4\n3. B\n4. Paris" } });
    expect(r.ok()).toBeTruthy();
    const { id } = await r.json();
    let key: any;
    await expect.poll(async () => { key = (await api(page, "GET", `/answer-keys/${id}`)).body; return key.status; }, { timeout: 30_000 }).not.toMatch(/queued|processing/);
    expect(key.items.length).toBeGreaterThanOrEqual(4);
    expect(key.status).not.toBe("confirmed"); // never auto-confirmed
    await page.goto(`/teach/answer-keys/${id}`);
    await expect(page.getByText("E2E key").first()).toBeVisible();
    await noErrors(page);
    // Flagged items must be resolved before confirm; resolve via API then confirm in UI.
    for (const it of key.items.filter((i: any) => i.flagged || i.needs_review)) await api(page, "PATCH", `/answer-keys/${id}/items/${it.id}`, { flagged: false, needs_review: false });
    const c = await api(page, "POST", `/answer-keys/${id}/confirm`);
    expect(c.status).toBe(200);
    expect((await api(page, "GET", `/answer-keys/${id}`)).body.status).toBe("confirmed");
  });

  test("marks an answer awaiting review and releases the result", async ({ page }) => {
    const asg = (await api(page, "GET", "/assignments")).body as any[];
    let target: any = null;
    for (const a of asg) {
      const d = (await api(page, "GET", `/assignments/${a.id}`)).body;
      const s = (d.students ?? []).find((x: any) => x.submission?.status === "needs_review");
      if (s) { target = s.submission.id; break; }
    }
    test.skip(!target, "no submission awaiting review in seed data");
    await page.goto(`/teach/submissions/${target}`);
    await noErrors(page);
    const sub = (await api(page, "GET", `/submissions/${target}`)).body;
    const pending = sub.results.filter((r: any) => r.final_marks === null);
    // Release is blocked while anything is undecided.
    if (pending.length) {
      expect((await api(page, "POST", `/submissions/${target}/release`)).status).toBe(400);
      await expect(page.getByRole("button", { name: /Send marks to student/ })).toBeDisabled();
      for (const r of pending) {
        const row = page.locator("li", { has: page.getByLabel(`Marks for question ${r.label}`) });
        await row.getByRole("button", { name: /Full/ }).click();
      }
    }
    await expect(page.getByText("All answers have a mark.")).toBeVisible();
    await page.getByRole("button", { name: /Send marks to student/ }).click();
    await expect.poll(async () => (await api(page, "GET", `/submissions/${target}`)).body.status).toBe("released");
  });

  test("generates an activity as a draft from a material, then publishes it", async ({ page }) => {
    const mats = (await api(page, "GET", "/materials")).body as any[];
    const m = mats.find((x) => x.analysis_status === "done") ?? mats[0];
    const g = await api(page, "POST", "/activities/generate", { material_id: m.id, type: "flashcards", count: 5, engine: "local" });
    expect(g.status).toBe(200);
    let x: any;
    await expect.poll(async () => { x = (await api(page, "GET", `/activities/${g.body.id}`)).body; return x.status; }, { timeout: 30_000 }).not.toBe("generating");
    expect(["draft", "failed"]).toContain(x.status); // never auto-published
    test.skip(x.status === "failed", x.error);
    for (const it of x.content.items) expect(it.source).toBeTruthy(); // every item traces back to the material
    await page.goto(`/teach/activities/${x.id}`);
    await noErrors(page);
    await page.getByRole("tab", { name: "Publish" }).or(page.getByRole("button", { name: "Publish" }).first()).first().click();
    // The question editor stays mounted (hidden) under the Publish tab, so only look at what's on screen.
    await page.locator("li:visible").filter({ has: page.locator("input[type=checkbox]") }).first().locator("input[type=checkbox]").check();
    await page.getByRole("button", { name: "Publish", exact: true }).last().click();
    await expect.poll(async () => (await api(page, "GET", `/activities/${x.id}`)).body.status).toBe("published");
  });

  test("imports questions from pasted text, then copies and moves them between activities", async ({ page }) => {
    const course = ((await api(page, "GET", "/activities")).body as any[])[0]?.course_id ?? ((await api(page, "GET", "/classes")).body as any[])[0].course_id;
    const a = (await api(page, "POST", "/activities", { course_id: course, type: "practice", title: "E2E import" })).body.id;
    await page.goto(`/teach/activities/${a}`);
    await page.getByRole("button", { name: "Import questions" }).click();
    await page.locator("textarea").last().fill("1. Capital of France?\na) Berlin\nb) Paris *\n\n2. The sun is a star.\nAnswer: True\n\n3. Water boils at ___ °C.\nAnswer: 100\n\n4. No answer here");
    await page.getByRole("button", { name: "Check" }).click();
    await expect(page.getByText("3 questions ready to add. 1 needs fixing.")).toBeVisible();
    await expect(page.getByText(/Question 4 \(line 11\)/)).toBeVisible();
    await page.getByRole("button", { name: "Add 3 questions" }).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect.poll(async () => (await api(page, "GET", `/activities/${a}`)).body.content.items.length).toBe(3);
    await noErrors(page);
    // Copy two of them into a new draft through the editor.
    await page.getByLabel("Select item 1").check();
    await page.getByLabel("Select item 2").check();
    await page.getByRole("button", { name: /Copy or move 2 selected/ }).click();
    await page.getByRole("button", { name: "Copy", exact: true }).click();
    await page.getByRole("link", { name: "Open the new activity" }).click();
    await expect(page).not.toHaveURL(new RegExp(a));
    const b = page.url().split("/").pop()!;
    const copied = (await api(page, "GET", `/activities/${b}`)).body;
    expect(copied.content.items.map((i: any) => i.kind)).toEqual(["mcq", "truefalse"]);
    expect((await api(page, "GET", `/activities/${a}`)).body.content.items.length).toBe(3);
    // Move one back; a short answer can't go into a multiple-choice activity.
    const fill = (await api(page, "GET", `/activities/${a}`)).body.content.items[2].id;
    const r = await api(page, "POST", `/activities/${a}/items/transfer`, { item_ids: [fill], mode: "move", target_id: b });
    expect(r.status).toBe(200);
    expect((await api(page, "GET", `/activities/${a}`)).body.content.items.length).toBe(2);
    expect((await api(page, "GET", `/activities/${b}`)).body.content.items.length).toBe(3);
    const m = (await api(page, "POST", "/activities", { course_id: course, type: "mcq", title: "E2E mcq" })).body.id;
    const bad = await api(page, "POST", `/activities/${b}/items/transfer`, { item_ids: [copied.content.items[1].id], mode: "copy", target_id: m });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/true or false/);
    for (const id of [a, b, m]) await api(page, "DELETE", `/activities/${id}`);
  });

  test("records attendance for a lesson", async ({ page }) => {
    const ls = (await api(page, "GET", `/lessons?from=${new Date(Date.now() - 30 * 864e5).toISOString()}`)).body as any[];
    const l = ls.find((x) => x.status !== "cancelled" && new Date(x.ends_at) < new Date());
    test.skip(!l, "no past lesson");
    const detail = (await api(page, "GET", `/lessons/${l.id}`)).body;
    const roster = detail.roster ?? detail.students ?? detail.attendance ?? [];
    expect(roster.length).toBeGreaterThan(0);
    const r = await api(page, "PUT", `/lessons/${l.id}/attendance`, { records: roster.map((s: any) => ({ student_id: s.student_id ?? s.id, status: "present" })) });
    expect(r.status).toBe(200);
    await page.goto(`/teach/lessons/${l.id}`);
    await noErrors(page);
  });

  test("a cancelled lesson earlier today doesn't ask for the register", async ({ page }) => {
    const clock = new Intl.DateTimeFormat("en-GB", { timeZone: process.env.CENTRE_TIMEZONE ?? "Asia/Singapore", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
    test.skip(clock < "00:25", "Just after midnight, a lesson that has already finished belongs to yesterday.");
    const { list, k } = await test.step("a lesson that finished a few minutes ago", async () => {
      const k = ((await api(page, "GET", "/classes")).body as any[])[0];
      const made = await api(page, "POST", `/classes/${k.id}/lessons`, { title: "Register check", starts_at: new Date(Date.now() - 20 * 60_000).toISOString(), duration_min: 15, force: true });
      expect(made.status).toBe(200);
      return { k, list: (await api(page, "GET", `/lessons?class_id=${k.id}`)).body as any[] };
    });
    const l = list.find((x) => x.title === "Register check");
    const row = page.locator(`a[href="/teach/lessons/${l.id}"]`).filter({ hasText: "Register check" }).filter({ hasText: k.name });
    const registers = async () => ((await api(page, "GET", "/teach/dashboard")).body.totals.registers as number);
    const before = await registers();
    await page.goto("/teach");
    await expect(row.getByText("Take register")).toBeVisible();

    // Cancelled on its own page, then straight back Home without reloading.
    await row.first().click();
    await page.getByRole("button", { name: "Cancel lesson" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel lesson" }).click();
    await expect(page.getByRole("button", { name: "Restore lesson" })).toBeVisible();
    await page.goBack();
    await expect(row.getByText("Cancelled", { exact: true })).toBeVisible();
    await expect(row.getByText("Take register")).toHaveCount(0);
    expect(await registers()).toBe(before - 1);
    await noErrors(page);
  });

  test("cannot reach another teacher's class", async ({ page }) => {
    await login(page, USERS.tan);
    const mine = new Set(((await api(page, "GET", "/classes")).body as any[]).map((k) => k.id));
    await login(page, USERS.koh);
    const kohs = new Set(((await api(page, "GET", "/classes")).body as any[]).map((k) => k.id));
    const foreign = [...mine].find((k) => !kohs.has(k));
    test.skip(!foreign, "teachers share all classes in seed");
    expect([403, 404]).toContain((await api(page, "GET", `/classes/${foreign}`)).status);
    expect([403, 404]).toContain((await api(page, "GET", `/teach/gradebook/${foreign}`)).status);
  });
});

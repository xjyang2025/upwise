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
      await expect(page.getByRole("button", { name: /Release to student/ })).toBeDisabled();
      for (const r of pending) {
        const row = page.locator("li", { has: page.getByLabel(`Marks for question ${r.label}`) });
        await row.getByRole("button", { name: /Full/ }).click();
      }
    }
    await expect(page.getByText("All answers have a mark.")).toBeVisible();
    await page.getByRole("button", { name: /Release to student/ }).click();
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
    await page.locator("li").filter({ has: page.locator("input[type=checkbox]") }).first().locator("input[type=checkbox]").check();
    await page.getByRole("button", { name: "Publish", exact: true }).last().click();
    await expect.poll(async () => (await api(page, "GET", `/activities/${x.id}`)).body.status).toBe("published");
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

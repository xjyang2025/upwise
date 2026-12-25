import { test, expect } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

test.describe("student", () => {
  test.beforeEach(async ({ page }) => { await login(page, USERS.mei); });

  test("dashboard shows homework and classes, missions live on the journey; staff areas are blocked", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Homework", exact: true })).toBeVisible();
    await expect(page.getByText("Upcoming classes")).toBeVisible();
    await noErrors(page);
    await page.goto("/journey");
    await expect(page.getByRole("heading", { name: "Today's missions" })).toBeVisible();
    await noErrors(page);
    await page.goto("/teach");
    await expect(page).toHaveURL(/\/$/);
    // Role-gated APIs answer 403/404 without revealing data.
    expect([403, 404]).toContain((await api(page, "GET", "/teach/dashboard")).status);
    expect([403, 404]).toContain((await api(page, "GET", "/admin/users")).status);
    // another student's data is not reachable
    const other = await api(page, "GET", "/teach/students/u_anything");
    expect([403, 404]).toContain(other.status);
  });

  test("hands in typed homework; rewards are given once", async ({ page }) => {
    const list = (await api(page, "GET", "/assignments")).body as any[];
    const hw = list.find((a) => a.title === "Discriminant practice");
    expect(hw).toBeTruthy();
    const before = (await api(page, "GET", "/me/rewards")).body;
    await page.goto(`/homework/${hw.id}`);
    const inputs = page.locator("ol input.input, ol textarea.input");
    await inputs.first().waitFor();
    const n = await inputs.count();
    expect(n).toBeGreaterThan(0);
    // With blanks, "Hand in" lists them and goes to the first one; the server refuses too.
    await page.getByRole("button", { name: "Hand in" }).first().click();
    await expect(page.getByRole("alert").filter({ hasText: "Answer every question before handing in" })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(inputs.first()).toBeFocused();
    const partial = await api(page, "POST", `/assignments/${hw.id}/submit`, { answers: { "1": "17" } });
    expect(partial.status).toBe(400);
    expect(partial.body.details?.unanswered?.length).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) await inputs.nth(i).fill("17");
    await expect(page.getByRole("alert").filter({ hasText: "Answer every question" })).toBeVisible(); // the multiple-choice question is still blank
    const choices = page.getByRole("radiogroup");
    for (let i = 0; i < await choices.count(); i++) await choices.nth(i).getByRole("radio").first().check();
    await expect(page.getByRole("alert").filter({ hasText: "Answer every question" })).toHaveCount(0);
    await expect(page.getByText(/Draft saved/)).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: "Hand in" }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Hand in" }).click();
    await expect(page.getByText(/Handed in/).first()).toBeVisible();
    const after = (await api(page, "GET", "/me/rewards")).body;
    expect(JSON.stringify(after)).not.toEqual(JSON.stringify(before));
    // A second hand-in is refused, so no second reward.
    const again = await api(page, "POST", `/assignments/${hw.id}/submit`, { answers: { "1": "17" } });
    expect(again.status).toBeGreaterThanOrEqual(400);
  });

  test("essay draft autosaves on the server and survives a reload", async ({ page }) => {
    const list = (await api(page, "GET", "/assignments")).body as any[];
    const essay = list.find((a) => a.kind === "essay" && /market at dawn/i.test(a.title));
    expect(essay).toBeTruthy();
    await page.goto(`/write/${essay.id}`);
    const start = page.getByRole("button", { name: /start/i });
    if (await start.count()) await start.first().click();
    const editor = page.locator(".ProseMirror");
    await editor.click();
    await page.keyboard.type("The market wakes slowly under a grey sky.");
    await expect(page.getByText(/Saved/).first()).toBeVisible({ timeout: 15_000 });
    await page.reload();
    await expect(page.locator(".ProseMirror")).toContainText("The market wakes slowly", { timeout: 15_000 });
    // a stale version cannot overwrite a newer draft
    const sessions = await api(page, "POST", `/assignments/${essay.id}/writing`);
    const stale = await api(page, "PUT", `/writing/${sessions.body.id}`, { html: "<p>old</p>", version: 0 });
    expect(stale.status).toBe(409);
  });

  test("shop: idempotent purchase, no duplicates, no negative coins", async ({ page }) => {
    const shop = (await api(page, "GET", "/shop")).body;
    const item = shop.items.find((i: any) => !i.consumable && !i.owned && !i.locked && i.price !== null && i.price <= shop.coins && i.category !== "breed");
    expect(item).toBeTruthy();
    const rid = "e2e-" + Date.now();
    const a = await api(page, "POST", "/shop/buy", { item_code: item.code, request_id: rid });
    expect(a.status).toBe(200);
    const b = await api(page, "POST", "/shop/buy", { item_code: item.code, request_id: rid });
    expect(b.body.duplicate).toBe(true);
    expect(b.body.coins).toBe(a.body.coins);
    expect(a.body.coins).toBe(shop.coins - item.price);
    const c = await api(page, "POST", "/shop/buy", { item_code: item.code, request_id: rid + "x" });
    expect(c.status).toBe(400);
    const pricey = shop.items.filter((i: any) => !i.locked && i.price !== null && !i.owned).sort((x: any, y: any) => y.price - x.price)[0];
    if (pricey && pricey.price > a.body.coins) {
      const d = await api(page, "POST", "/shop/buy", { item_code: pricey.code, request_id: rid + "y" });
      expect(d.status).toBe(400);
      expect((await api(page, "GET", "/shop")).body.coins).toBeGreaterThanOrEqual(0);
    }
    await page.goto("/pet/shop");
    await noErrors(page);
  });

  test("shop: a cat owner sees no dog things, tries an item in the room and buys it", async ({ page }) => {
    await page.goto("/pet/shop");
    const sections = page.getByRole("navigation", { name: "Shop sections" });
    await sections.getByRole("button", { name: /Pet corner/ }).click();
    await expect(page.getByRole("button", { name: "Try Rose scratching post" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Try Bone-roof kennel" })).toHaveCount(0);
    await page.getByRole("button", { name: "Try Double bowls" }).click();
    const box = page.getByRole("dialog", { name: "Double bowls" });
    await expect(box.getByRole("img", { name: "Double bowls in the room" })).toBeVisible();
    await box.getByRole("button", { name: /Buy for/ }).click();
    await expect(box).toHaveCount(0);
    await expect(page.locator(".card", { hasText: "Double bowls" }).getByText("Yours")).toBeVisible();
    await noErrors(page);
  });

  test("activity: finishing too fast earns no reward", async ({ page }) => {
    const acts = (await api(page, "GET", "/activities")).body as any[];
    expect(acts.length).toBeGreaterThan(0);
    const x = acts[0];
    await page.goto(`/play/${x.id}`);
    await noErrors(page);
    const st = await api(page, "POST", `/activities/${x.id}/start`);
    expect(st.status).toBe(200);
    const fin = await api(page, "POST", `/activities/${x.id}/finish`, { attempt_id: st.body.attempt_id ?? st.body.id, answers: {} });
    expect(fin.status).toBe(200);
    expect(fin.body.rewards.join(" ")).toMatch(/Take your time/);
    expect(fin.body.rewards.join(" ")).not.toMatch(/XP/);
  });

  test("pet page renders and care works", async ({ page }) => {
    await page.goto("/pet");
    await noErrors(page);
    const r = await api(page, "POST", "/pet/care", { action: "play" });
    expect([200, 400]).toContain(r.status); // 400 only when the pet is already happy enough today
  });

  test("on a small laptop the pet, its meal and the care buttons fit one screen, and home leaves no holes", async ({ page }) => {
    await page.setViewportSize({ width: 1264, height: 664 });
    await page.goto("/pet");
    for (const name of ["Pat", "Play", "Bedtime"]) await expect(page.getByRole("group", { name: "Care" }).getByRole("button", { name })).toBeInViewport({ ratio: 1 });
    await page.goto("/");
    await expect(page.locator(".flow > *").first()).toBeVisible();
    // Every column of cards ends within a card's height of the longest one, and no card sits on another.
    await expect.poll(() => page.evaluate(() => {
      const box = document.querySelector(".flow")!.getBoundingClientRect(), cards = [...document.querySelectorAll(".flow > *")].map((c) => c.getBoundingClientRect()).filter((r) => r.height > 0);
      const clash = cards.some((a, i) => cards.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
      const ends = [0.15, 0.5, 0.85].map((x) => Math.max(...cards.filter((r) => r.left <= box.left + box.width * x && r.right >= box.left + box.width * x).map((r) => r.bottom)));
      return !clash && Math.max(...ends) - Math.min(...ends) < 330;
    })).toBe(true);
    await noErrors(page);
  });
});

import { test, expect } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

// Guided tours are off in automated browsers unless a test turns them on (so they never cover other tests' pages).
const toursOn = (page: import("@playwright/test").Page) => page.addInitScript(() => localStorage.setItem("upwise:tours", "on"));

test.describe("guided tours", () => {
  test("first visit starts the page tour; Next/Back/Finish work and it doesn't repeat", async ({ page }) => {
    await login(page, USERS.tan);
    await api(page, "PATCH", "/auth/prefs", { tours: {}, hints: {} });
    await toursOn(page);
    await page.goto("/teach");
    const tour = page.getByRole("dialog", { name: "Welcome to your desk" });
    await expect(tour).toBeVisible();
    await tour.getByRole("button", { name: "Next" }).click();
    await expect(page.getByRole("dialog", { name: "Your month" })).toBeVisible();
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByRole("dialog", { name: "Welcome to your desk" })).toBeVisible();
    // Step to the end.
    for (let i = 0; i < 20; i++) {
      const finish = page.getByRole("button", { name: "Finish" });
      if (await finish.isVisible()) { await finish.click(); break; }
      await page.getByRole("button", { name: "Next", exact: true }).click();
    }
    await expect(page.locator(".tour-pop")).toHaveCount(0);
    // Saved on the account: the tour doesn't come back.
    const me = await (await page.request.get("/api/auth/me")).json();
    expect(me.user.prefs.tours["t-home"]).toBe(true);
    await page.reload();
    await page.waitForTimeout(1500);
    await expect(page.locator(".tour-pop")).toHaveCount(0);
    await noErrors(page);
  });

  test("Skip saves it too, and the Guide button replays it", async ({ page }) => {
    await login(page, USERS.tan);
    await api(page, "PATCH", "/auth/prefs", { tours: {} });
    await toursOn(page);
    await page.goto("/teach/classes");
    await expect(page.locator(".tour-pop")).toBeVisible();
    await page.getByRole("button", { name: "Skip" }).click();
    await expect(page.locator(".tour-pop")).toHaveCount(0);
    await page.getByRole("button", { name: "Guide" }).click();
    await page.getByRole("button", { name: "Show me around this page" }).click();
    await expect(page.getByRole("dialog", { name: "Your classes" })).toBeVisible();
    await page.keyboard.press("Escape");
    // The help centre lists every guide for the role and can open one on another page.
    await page.getByRole("button", { name: "Guide" }).click();
    await page.getByRole("button", { name: "All guides" }).click();
    const help = page.getByRole("dialog", { name: "Guide & help" });
    await expect(help.getByText("Answer keys", { exact: true })).toBeVisible();
    await help.getByRole("button", { name: /Gradebook/ }).click();
    await expect(page).toHaveURL(/\/teach\/gradebook/);
    await expect(page.locator(".tour-pop")).toBeVisible();
  });

  test("dismissed hints stay dismissed", async ({ page }) => {
    await login(page, USERS.tan);
    await api(page, "PATCH", "/auth/prefs", { hints: {}, tours: { "t-home": true } });
    await page.goto("/teach");
    const hint = page.getByRole("note").filter({ hasText: "AI features are off" });
    if (await hint.count() === 0) return; // an AI provider is configured on this machine
    await hint.getByRole("button", { name: "Dismiss tip" }).click();
    await expect(hint).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Your work queue" })).toBeVisible();
    await expect(page.getByRole("note").filter({ hasText: "AI features are off" })).toHaveCount(0);
  });
});

test.describe("pet room", () => {
  test("furniture can be placed, and a cleared spot stays empty", async ({ page }) => {
    await login(page, USERS.mei);
    const pet = await (await page.request.get("/api/pet")).json();
    expect(pet.room.bed).toBeTruthy(); // a new home comes furnished
    const r = await api(page, "PUT", "/room", { layout: { ...pet.room, side: null, corner: "flat_toy_basket" } });
    expect(r.status).toBe(200);
    const after = await (await page.request.get("/api/pet")).json();
    expect(after.room.side).toBeNull();
    // Items you don't own, or that don't fit the spot, are refused.
    expect((await api(page, "PUT", "/room", { layout: { storage: "flat_wardrobe" } })).status).toBe(400);
    expect((await api(page, "PUT", "/room", { layout: { side: "flat_bookcase" } })).status).toBe(400);
    await page.goto("/pet");
    await page.getByRole("tab", { name: "Room" }).click();
    await page.getByRole("button", { name: "By the window", exact: true }).click();
    await page.getByRole("button", { name: "Sage armchair", exact: true }).first().click();
    await expect(page.locator(".home-piece", { has: page.locator("img") }).and(page.getByRole("button", { name: "Sage armchair", exact: true }))).toBeVisible();
    await noErrors(page);
  });
});

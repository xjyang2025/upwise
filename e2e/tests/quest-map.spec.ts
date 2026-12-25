import { expect, test, type Page } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

// One story in the seeded Additional Mathematics class: a student wins a stop, the tutor steps in, and the boss falls.
test("quest map: locked stops, stars, a boss level and the tutor's controls", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const other = await browser.newContext(), tutor: Page = await other.newPage();
  await login(page, USERS.mei); await login(tutor, USERS.koh);
  const load = async () => { const m = (await api(page, "GET", "/quest-maps")).body.maps.find((x: any) => /Additional/.test(x.course_name)); return { id: m.class_id, stage: m.stages.find((s: any) => s.stops.some((p: any) => p.boss)) }; };
  const { id, stage } = await load(), first = stage.stops[0], second = stage.stops[1];
  expect(second.open).toBe(false);

  await page.goto(`/activities?class=${id}`);
  await page.locator(`[data-stop="${second.id}"]`).click();
  await expect(page.locator(".quest-card").getByRole("button", { name: "Locked" })).toBeDisabled();
  await page.goto(`/play/${second.id}`);
  await expect(page.getByText("This game is still locked")).toBeVisible();

  // Win the first stop on the page itself, with the answers from the tutor's copy.
  const items = (await api(tutor, "GET", `/activities/${first.id}`)).body.content.items as any[];
  await page.goto(`/activities?class=${id}`);
  await page.locator(".quest-card").getByRole("link", { name: "Play" }).click();
  await expect(page.getByRole("button", { name: "Finish" })).toBeVisible();
  for (const i of items) await page.getByText(i.prompt, { exact: true }).locator("xpath=../..").getByRole("button", { name: i.options.find((o: any) => o.id === i.correct[0]).text, exact: true }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("img", { name: "3 of 3 stars" })).toBeVisible();
  await expect(page.getByText(`${second.title} is now open.`)).toBeVisible();
  await page.getByRole("link", { name: "Back to the map" }).click();
  await expect(page.locator(`[data-stop="${second.id}"]`)).toHaveClass(/is-now/);

  // The tutor sees it, opens the rest for this student, and changes the order and back.
  await tutor.goto(`/teach/quest-map?class=${id}&stage=${stage.key}`);
  const row = tutor.locator("li", { hasText: "Mei Chen" });
  await expect(row).toContainText(`On ${second.title}`);
  while (await row.getByRole("button").count()) { await expect(row.getByRole("button")).toBeEnabled(); await row.getByRole("button").click(); await tutor.waitForTimeout(400); }
  const games = tutor.locator("[data-game]");
  await tutor.getByRole("button", { name: `Move ${first.title} down` }).click();
  await expect(games.first()).toContainText(second.title);
  await expect(tutor.getByRole("button", { name: `Move ${first.title} up` })).toBeEnabled();
  await tutor.getByRole("button", { name: `Move ${first.title} up` }).click();
  await expect(games.first()).toContainText(first.title);
  await tutor.getByRole("button", { name: `Take ${second.title} off the map` }).click();
  await expect(tutor.getByText("Not on the map. Still on the shelf.")).toBeVisible();
  await tutor.getByRole("button", { name: `Put ${second.title} on the map` }).click();
  await expect(tutor.getByText("Not on the map. Still on the shelf.")).toHaveCount(0);
  await noErrors(tutor);

  // The boss: answer with the tutor's copies of every game in the stage until it falls.
  const key = new Map<string, string>();
  for (const p of stage.stops.filter((x: any) => !x.boss)) for (const i of (await api(tutor, "GET", `/activities/${p.id}`)).body.content.items) {
    if (i.options) key.set(i.prompt, i.options.find((o: any) => o.id === i.correct[0]).text); else if (i.front) key.set(i.front, i.back);
  }
  await page.goto(`/activities?class=${id}`);
  await page.locator(".quest-stop.is-boss").click();
  await page.getByRole("link", { name: "Face the boss" }).click();
  await expect(page.getByRole("img", { name: "3 hearts left" })).toBeVisible();
  const q = page.locator('[data-tour="boss-question"]');
  for (let n = 1; n <= 6; n++) {
    const prompt = (await q.locator("span.pt-0\\.5").innerText()).trim();
    await q.getByRole("button", { name: key.get(prompt), exact: true }).click();
    await q.getByRole("button", { name: "Check", exact: true }).click();
    await expect(q.getByText("Correct!")).toBeVisible();
    await page.getByRole("button", { name: n < 6 ? "Next question" : "See result" }).click();
  }
  await expect(page.getByRole("heading", { name: "You beat the boss!" })).toBeVisible();
  await expect(page.getByText("+20 coins, +40 XP")).toBeVisible();
  await page.getByRole("link", { name: "Back to the map" }).click();
  await expect(page.locator(".quest-stop.is-boss")).toHaveClass(/is-done/);
  await noErrors(page);
  await other.close();
});

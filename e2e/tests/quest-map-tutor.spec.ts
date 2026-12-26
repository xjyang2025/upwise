import { expect, test } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

// A tutor adds several games with one alert, drags them, gives them their own map, and looks at it as a student.
test("quest map: add several games, drag, a named map with its own score, and the student preview", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await login(page, USERS.koh);
  const k = (await api(page, "GET", "/classes")).body.find((x: any) => /Additional/.test(x.course_name)), names = ["Series 1", "Series 2", "Series 3"];
  const topic = (await api(page, "POST", `/courses/${k.course_id}/topics`, { title: "Video series" })).body.id;
  const blank = (await api(page, "POST", `/courses/${k.course_id}/topics`, { title: "Nothing here yet" })).body.id;
  for (const title of names) {
    const { id } = (await api(page, "POST", "/activities", { course_id: k.course_id, topic_id: topic, type: "mcq", title })).body;
    expect((await api(page, "PATCH", `/activities/${id}`, { content: { items: [0, 1].map((n) => ({ id: `q${n}`, prompt: `${title} question ${n}?`, options: [{ id: "a", text: "yes" }, { id: "b", text: "no" }], correct: ["a"] })) } })).status).toBe(200);
  }
  await page.goto(`/teach/quest-map?class=${k.id}&stage=${topic}`);
  await page.getByRole("button", { name: "Add games" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /^Video series/ }).check();
  await dialog.getByRole("button", { name: "Publish 3 activities" }).click();
  await expect(page.getByText("3 activities published.")).toBeVisible();
  const games = page.locator("[data-game]");
  await expect(games).toHaveCount(3);
  await expect(games.first()).toContainText("Series 1");

  const grip = async (n: number) => (await games.nth(n).locator(".quest-grip").boundingBox())!;
  await games.last().scrollIntoViewIfNeeded();
  const a = await grip(0), c = await grip(2);
  await page.mouse.move(a.x + 10, a.y + 20); await page.mouse.down(); await page.mouse.move(c.x + 10, c.y + 30, { steps: 10 }); await page.mouse.up();
  await expect(games.last()).toContainText("Series 1");
  await expect.poll(async () => (await api(page, "GET", `/classes/${k.id}/quest-map`)).body.stages.find((s: any) => s.key === topic).games.map((g: any) => g.title)).toEqual(["Series 2", "Series 3", "Series 1"]);

  await page.getByRole("button", { name: "New map" }).click();
  await dialog.getByLabel("Map name").fill("Cartoons");
  await dialog.getByRole("checkbox", { name: /Video series/ }).check();
  await dialog.getByRole("button", { name: "Create map" }).click();
  await expect(page.getByRole("tab", { name: "Cartoons" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "40%" }).click();
  await expect.poll(async () => (await api(page, "GET", `/classes/${k.id}/quest-map`)).body.maps.map((m: any) => m.pass_pct)).toEqual([60, 40]);

  await page.getByRole("link", { name: "Preview as student" }).click();
  await expect(page.getByRole("heading", { name: "Quest map preview" })).toBeVisible();
  await page.getByRole("tab", { name: "Cartoons" }).click();
  await expect(page.locator(".quest-card")).toContainText("Score 40% for 1 star, 80% for 2");
  // Topics without games are not stages, and the rest count from 1.
  await expect(page.locator(".quest-stages button small > span:first-child")).toHaveText(["Stage 1"]);
  await page.getByRole("tab", { name: "Main map" }).click();
  const main = page.locator(".quest-stages button");
  await expect(main.first()).toContainText("Stage 1");
  await expect(main.filter({ hasText: "Nothing here yet" })).toHaveCount(0);
  await page.getByRole("tab", { name: "Cartoons" }).click();
  await page.getByLabel("View as").selectOption({ label: "Mei Chen" });
  await expect(page.getByText("This is what Mei Chen sees now.")).toBeVisible();
  await page.getByRole("tab", { name: "Cartoons" }).click();
  await page.getByRole("link", { name: "Try this game" }).click();
  await expect(page.getByText("Series 2 question 0?")).toBeVisible();
  await page.getByRole("link", { name: "Back to the map" }).click();
  await expect(page.getByRole("tab", { name: "Cartoons" })).toHaveAttribute("aria-selected", "true");
  await noErrors(page);

  const other = await browser.newContext(), student = await other.newPage();
  await login(student, USERS.mei);
  const alerts = (await api(student, "GET", "/notifications")).body, list: any[] = Array.isArray(alerts) ? alerts : alerts.items;
  expect(list.filter((n) => n.title === "3 new activities")).toHaveLength(1);
  await student.goto("/activities");
  await expect(student.locator("[data-week]").first()).toBeVisible();
  await student.getByRole("tab", { name: /Cartoons/ }).click();
  await expect(student.locator(".quest-stop")).toHaveCount(4);
  await noErrors(student);
  await other.close();

  // Back as it was for the other tests.
  await page.goto(`/teach/quest-map?class=${k.id}&stage=${topic}`);
  await page.getByRole("button", { name: "Edit this map" }).click();
  await dialog.getByRole("button", { name: "Delete map" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete map" }).click();
  await expect(page.getByText("Map deleted.")).toBeVisible();
  for (const x of (await api(page, "GET", `/activities?course_id=${k.course_id}`)).body.filter((y: any) => names.includes(y.title))) await api(page, "DELETE", `/activities/${x.id}`);
  await api(page, "DELETE", `/topics/${topic}`); await api(page, "DELETE", `/topics/${blank}`);
});

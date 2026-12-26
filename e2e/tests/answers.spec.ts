// Results that don't give the answers away, open questions, topics while making an activity, and what each student answered.
import { expect, test, type Page } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }); } };
const Q = (n: number) => ({ id: `q${n}`, kind: "mcq", prompt: `Why does Mouk stop here? (${n})`, options: [{ id: "a", text: `Because the bridge ahead is broken ${n}` }, { id: "b", text: `He is hungry ${n}` }, { id: "c", text: `It rains ${n}` }], correct: ["a"], explanation: "Listen at the start." });
const ITEMS = [Q(1), Q(2), Q(3), { id: "open", kind: "open", prompt: "Reflect: what would you have done?", answer: "Any reason from the story." }];

test("a failed game gives hints, three tries open the answers, and the tutor sees every answer", async ({ page, browser }) => {
  const student = await (await browser.newContext()).newPage();
  await login(page, USERS.koh); await login(student, USERS.mei);

  // The tutor names a new topic while making the activity.
  await page.goto("/teach/activities?new=1");
  const box = page.getByRole("dialog");
  await box.getByLabel("Course").selectOption({ label: await box.getByLabel("Course").locator("option", { hasText: "Additional" }).innerText() });
  await box.getByLabel("Topic", { exact: false }).first().selectOption("new");
  await box.getByLabel("Name of the new topic").fill("Mouk extras");
  await box.getByLabel("Title").fill("Mouk: the bridge");
  await box.getByRole("button", { name: "Mini practice test" }).click();
  await shot(page, "tutor-new-activity");
  await box.getByRole("button", { name: /^(Create|Start writing)/ }).click();
  await page.waitForURL(/\/teach\/activities\/.+/);
  const id = page.url().split("/").pop()!.split("?")[0];
  const x = (await api(page, "GET", `/activities/${id}`)).body;
  const course = (await api(page, "GET", "/courses")).body.find((c: any) => c.id === x.course_id);
  expect(course.topics.find((t: any) => t.id === x.topic_id).title).toBe("Mouk extras");

  // An open question can be added, and guessable questions are pointed out.
  await page.getByRole("button", { name: "+ Open question" }).click();
  await expect(page.getByTestId("question-1").getByText("A good answer (optional)")).toBeVisible();
  expect((await api(page, "PATCH", `/activities/${id}`, { content: { items: ITEMS } })).status).toBe(200);
  await page.goto("/teach"); await page.goto(`/teach/activities/${id}`);
  await expect(page.getByText("The right answer is the longest option in 3 of 4 questions", { exact: false })).toBeVisible();
  await shot(page, "tutor-guess-warning");
  await page.goto("/teach/activities");
  await page.getByRole("button", { name: "Show them" }).click();
  await expect(page.getByText("Mouk: the bridge")).toBeVisible();
  await shot(page, "tutor-library");
  const mei = (await api(student, "GET", "/quest-maps")).body.maps.find((m: any) => /Additional/.test(m.course_name)).class_id;
  const pub = await api(page, "POST", `/activities/${id}/publish`, { classes: [{ class_id: mei }] }); expect(pub.status, JSON.stringify(pub.body)).toBe(200);

  const play = async (right: number) => {
    await student.goto(`/play/${id}`);
    for (const n of [1, 2, 3]) await student.getByRole("button", { name: n <= right ? `Because the bridge ahead is broken ${n}` : `He is hungry ${n}`, exact: true }).click();
    await student.getByPlaceholder("Write in your own words.").fill("I would look for another way.");
    await student.getByRole("button", { name: "Finish" }).click();
    await student.getByRole("dialog").getByRole("button", { name: "Finish" }).click();
    await expect(student.getByRole("heading", { name: /%/ }).or(student.getByText(/^\d+%$/)).first()).toBeVisible();
  };
  await play(1);
  await expect(student.getByText("The answers open when you score 60%, or after 2 more tries.")).toBeVisible();
  await expect(student.getByText("Read the question again, then each option", { exact: false })).toHaveCount(2);
  await expect(student.getByText("Because the bridge ahead is broken 2")).toHaveCount(0);
  await expect(student.getByText("Your teacher will read this one.")).toBeVisible();
  await shot(student, "student-failed");
  await student.setViewportSize({ width: 390, height: 844 }); await shot(student, "student-failed-phone"); await student.setViewportSize({ width: 1360, height: 900 });
  await play(1); await play(1);
  await student.getByRole("button", { name: "See the answers" }).click();
  await expect(student.getByText("Because the bridge ahead is broken 2")).toBeVisible();
  await shot(student, "student-opened");
  await play(3);
  await expect(student.getByText("this one was practice", { exact: false })).toBeVisible();
  await shot(student, "student-practice");
  await noErrors(student);

  // The tutor sees which option was chosen, one whole attempt, and the open answers.
  await page.goto(`/teach/activities/${id}`);
  await page.getByRole("tab", { name: "Results" }).or(page.getByRole("button", { name: "Results", exact: true })).first().click();
  await expect(page.getByText("He is hungry 2").first()).toBeVisible();
  await expect(page.getByText("I would look for another way.").first()).toBeVisible();
  await page.getByRole("button", { name: /^Answers from/ }).last().click();
  await expect(page.getByText("Right answer:").first()).toBeVisible();
  await shot(page, "tutor-results");
  await page.setViewportSize({ width: 390, height: 844 }); await shot(page, "tutor-results-phone");
  await noErrors(page);
  if (process.env.SHOTS) {
    for (const p of [page, student]) { await api(p, "PATCH", "/auth/prefs", { lang: "zh" }); await p.reload(); }
    await page.setViewportSize({ width: 1360, height: 900 });
    await page.getByRole("tab", { name: "结果" }).or(page.getByRole("button", { name: "结果", exact: true })).first().click();
    await page.getByRole("button", { name: "查看回答" }).last().click();
    await shot(page, "zh-tutor");
    await student.goto(`/play/${id}`); await student.getByRole("button", { name: "He is hungry 1", exact: true }).click();
    await student.getByRole("button", { name: "完成", exact: true }).click(); await student.getByRole("dialog").getByRole("button").last().click();
    await shot(student, "zh-student");
  }
});

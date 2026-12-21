// Student feedback: "when I open a PDF there is no button to close it". Installed on a phone, Upwise has no browser
// bar, so files must open inside the app with a way back.
import { test, expect, devices, type Page } from "@playwright/test";
import { api, login, noErrors, USERS } from "./helpers";

/** A small real PDF, built here so no binary lives in the repository. */
function makePdf(pages: number) {
  const objs: string[] = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Count ${pages} /Kids [${Array.from({ length: pages }, (_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  for (let i = 0; i < pages; i++) {
    const s = `BT /F1 40 Tf 60 700 Td (Worksheet page ${i + 1}) Tj ET`;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`);
  }
  let out = "%PDF-1.4\n"; const at: number[] = [];
  objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}
/** True once the page's canvas has dark (text) pixels, i.e. the PDF was really drawn. */
const drawn = (page: Page, name: string) => page.getByRole("img", { name }).evaluate((el) => {
  const c = el as HTMLCanvasElement; if (!c.width) return false;
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  for (let i = 0; i < d.length; i += 4) if (d[i] < 80 && d[i + 3] > 200) return true;
  return false;
});

test("a student can open a homework PDF on a phone and close it again", async ({ browser }) => {
  const { defaultBrowserType: _, ...phone } = devices["iPhone 13"];
  const teacher = await (await browser.newContext()).newPage();
  await login(teacher, USERS.koh);
  const student = await (await browser.newContext(phone)).newPage();
  await login(student, USERS.mei);
  const mine = (await api(student, "GET", "/assignments")).body as any[];
  const set = (await api(teacher, "GET", "/assignments")).body as any[];
  const target = mine.find((a) => a.kind === "questions" && a.state !== "done" && set.some((s) => s.id === a.id)) ?? mine.find((a) => set.some((s) => s.id === a.id));
  expect(target).toBeTruthy();
  const full = (await api(teacher, "GET", `/assignments/${target.id}`)).body;
  const up = await teacher.request.post("/api/materials", { headers: { "x-upwise": "1" }, multipart: { title: "E2E worksheet", course_id: full.course_id ?? full.course.id, file: { name: "worksheet.pdf", mimeType: "application/pdf", buffer: makePdf(12) } } });
  expect(up.ok(), await up.text()).toBeTruthy();
  const { id: mat } = await up.json();
  const course = full.course_id ?? full.course.id;
  const made = await api(teacher, "POST", "/assignments", { title: "E2E PDF homework", course_id: course, class_ids: full.class_ids ?? full.classes.map((c: any) => c.id), kind: "file", due_at: new Date(Date.now() + 2 * 864e5).toISOString(), material_ids: [mat] });
  expect(made.status, JSON.stringify(made.body)).toBe(200);
  const pub = await api(teacher, "POST", `/assignments/${made.body.id}/publish`, {});
  expect(pub.status, JSON.stringify(pub.body)).toBe(200);

  const url = `/homework/${made.body.id}`;
  await student.goto(url);
  const open = student.getByRole("button", { name: /E2E worksheet/ });
  const viewer = student.getByRole("dialog", { name: "worksheet.pdf" });

  await open.click();
  await expect(viewer).toBeVisible();
  await expect.poll(() => drawn(student, "Page 1 of 12")).toBe(true);
  expect(student.context().pages()).toHaveLength(1); // no new tab to get stuck in
  await expect(viewer.getByRole("button", { name: "Close" })).toBeInViewport();
  if (process.env.SHOT) await student.screenshot({ path: process.env.SHOT });

  // Still reachable at the end of a long PDF, and after zooming in.
  await student.getByRole("img", { name: "Page 12 of 12" }).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(student, "Page 12 of 12")).toBe(true);
  await viewer.getByRole("button", { name: "Zoom in" }).click();
  await expect(viewer.getByRole("button", { name: "Close" })).toBeInViewport();
  await viewer.getByRole("button", { name: "Close" }).click();
  await expect(viewer).toHaveCount(0);
  await expect(student).toHaveURL(new RegExp(`${url}$`));
  await expect(open).toBeVisible();

  // The phone's Back button and Escape close it too, without leaving the homework.
  await open.click(); await expect(viewer).toBeVisible();
  await student.goBack();
  await expect(viewer).toHaveCount(0); await expect(student).toHaveURL(new RegExp(`${url}$`));
  await open.click(); await expect(viewer).toBeVisible();
  await student.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0); await expect(open).toBeVisible();

  // The same viewer opens from the Materials page.
  await student.goto(`/materials/${mat}`);
  await student.getByRole("button", { name: "Open the PDF" }).click();
  await expect(viewer).toBeVisible();
  await viewer.getByRole("button", { name: "Close" }).click();
  await expect(viewer).toHaveCount(0);
  await noErrors(student);

  // Opening it from the homework still shows up under "Who has opened it".
  const seen = (await api(teacher, "GET", `/materials/${mat}`)).body;
  expect(seen.views.length).toBeGreaterThan(0);
});

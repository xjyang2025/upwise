// Teacher: dashboard, central work queue, gradebook, student profiles, AI teaching assistant (scoped to the teacher's own data).
import { Router } from "express";
import { z } from "zod";
import { h, parse } from "../lib/http.js";
import { all, one } from "../lib/db.js";
import { requireRole } from "../lib/auth.js";
import { badRequest, forbidden, notFound, nowIso, parseJson, flatMapAsync, mapAsync } from "../lib/util.js";
import { canViewStudent, recipientsOf, staffClassIds, teachesClass } from "../lib/access.js";
import { studentTopics, attendanceSummary, classTopics, classStudentTopics, classAttendance } from "../services/progress.js";
import { weighted, statsFor } from "./student.js";
import { aiJson, aiStatus, AiError } from "../services/ai/index.js";
import { audit } from "../lib/audit.js";

export const teacher = Router();
teacher.use(requireRole("teacher", "admin"));
const inList = (ids: string[]) => ids.map(() => "?").join(",") || "''";

/** Everything that needs the teacher's attention, ranked. */
async function workQueue(u: any) {
  const cls = await staffClassIds(u);
  const out: any[] = [];
  if (!cls.length) return out;
  const asg = await all<any>(`SELECT DISTINCT a.* FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id WHERE ac.class_id IN (${inList(cls)}) AND a.status!='draft'`, cls);
  // Latest attempt of every student, for all these assignments at once.
  const latestAll = asg.length ? await all<any>(`SELECT s.assignment_id, s.status FROM submissions s WHERE s.assignment_id IN (${inList(asg.map((a) => a.id))})
    AND s.attempt=(SELECT MAX(attempt) FROM submissions x WHERE x.assignment_id=s.assignment_id AND x.student_id=s.student_id)`, asg.map((a) => a.id)) : [];
  for (const a of asg) {
    const latest = latestAll.filter((s) => s.assignment_id === a.id);
    const review = latest.filter((s) => s.status === "needs_review").length, ready = latest.filter((s) => s.status === "ready").length;
    if (review) out.push({ kind: "review", priority: 1, title: `${review} to review: ${a.title}`, detail: "Uncertain or open-ended answers need your decision.", link: `/teach/assignments/${a.id}/marking`, count: review });
    if (ready) out.push({ kind: "release", priority: 2, title: `${ready} marked, not sent: ${a.title}`, detail: "Fully marked. Send the marks to students when you're happy.", link: `/teach/assignments/${a.id}/marking`, count: ready });
    if (a.status === "published" && new Date(a.due_at) < new Date() && Date.now() - new Date(a.due_at).getTime() < 7 * 864e5) {
      const submitted = latest.filter((s) => s.status !== "draft").length, rec = (await recipientsOf(a.id)).length;
      if (rec > submitted) out.push({ kind: "missing", priority: 3, title: `${rec - submitted} missing: ${a.title}`, detail: "Past the due date. Send a reminder?", link: `/teach/assignments/${a.id}`, count: rec - submitted, assignment_id: a.id });
    }
  }
  // Forgotten drafts: they show a due date like published work, so flag any due within a week (or already past).
  const soon = new Date(Date.now() + 7 * 864e5).toISOString();
  for (const a of await all<any>(`SELECT DISTINCT a.id, a.title, a.due_at FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id WHERE ac.class_id IN (${inList(cls)}) AND a.status='draft' AND a.due_at < ?`, [...cls, soon])) {
    const days = Math.ceil((new Date(a.due_at).getTime() - Date.now()) / 864e5);
    out.push({ kind: "draft", priority: days <= 1 ? 1 : 3, title: `Not published: ${a.title}`, detail: days < 0 ? "Its due date has passed and students never saw it." : `Due ${days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`} — students can't see it until you publish.`, link: `/teach/assignments/${a.id}` });
  }
  for (const k of await all<any>("SELECT * FROM answer_keys WHERE status='review' AND owner_id=?", [u.id]))
    out.push({ kind: "answer_key", priority: 2, title: `Confirm answer key: ${k.title}`, detail: "Check the extracted answers before marking uses them.", link: `/teach/answer-keys/${k.id}` });
  for (const x of await all<any>(`SELECT id, title FROM activities WHERE status='draft' AND created_by=? AND generated_by IS NOT NULL AND published_at IS NULL`, [u.id]))
    out.push({ kind: "activity", priority: 4, title: `Review generated activity: ${x.title}`, detail: "Generated content is never published automatically.", link: `/teach/activities/${x.id}` });
  for (const l of await all<any>(`SELECT l.id, l.title, l.starts_at, k.name FROM lessons l JOIN classes k ON k.id=l.class_id WHERE l.class_id IN (${inList(cls)}) AND k.archived=0 AND l.status!='cancelled' AND l.ends_at < ? AND l.starts_at > ? AND l.attendance_recorded_at IS NULL`, [...cls, nowIso(), new Date(Date.now() - 14 * 864e5).toISOString()]))
    out.push({ kind: "attendance", priority: 2, title: `Take attendance: ${l.name}`, detail: `${l.title} · ${new Date(l.starts_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}`, link: `/teach/lessons/${l.id}` });
  for (const ws of await all<any>(`SELECT w.id, w.deadline_at, u2.name, a.title, a.id aid FROM writing_sessions w JOIN assignments a ON a.id=w.assignment_id JOIN assignment_classes ac ON ac.assignment_id=a.id JOIN users u2 ON u2.id=w.student_id
    WHERE ac.class_id IN (${inList(cls)}) AND w.status IN ('active','paused') GROUP BY w.id, u2.name, a.title, a.id`, cls))
    out.push({ kind: "live_writing", priority: 0, title: `${ws.name} is writing: ${ws.title}`, detail: ws.deadline_at ? `Ends ${new Date(ws.deadline_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : "Untimed", link: `/teach/assignments/${ws.aid}` });
  return out.sort((a, b) => a.priority - b.priority);
}

teacher.get("/teach/dashboard", h(async (req) => {
  const u = req.user!;
  const cls = await staffClassIds(u);
  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  const today = await all<any>(`SELECT l.id, l.title, l.starts_at, l.ends_at, l.room, l.status, l.attendance_recorded_at, k.id class_id, k.name class_name, c.colour, (SELECT COUNT(*) FROM enrolments e WHERE e.class_id=k.id AND e.status='active') students
    FROM lessons l JOIN classes k ON k.id=l.class_id JOIN courses c ON c.id=k.course_id WHERE l.class_id IN (${inList(cls)}) AND l.starts_at >= ? AND l.starts_at < ? ORDER BY l.starts_at`, [...cls, dayStart.toISOString(), new Date(dayStart.getTime() + 864e5).toISOString()]);
  const classes = await all<any>(`SELECT k.id, k.name, c.name course_name, c.colour, (SELECT COUNT(*) FROM enrolments e WHERE e.class_id=k.id AND e.status='active') students FROM classes k JOIN courses c ON c.id=k.course_id WHERE k.id IN (${inList(cls)}) ORDER BY k.name`, cls);
  // Catch-up radar: students who need attention, with reasons.
  const radar: any[] = [];
  const roster = classes.length ? await all<any>(`SELECT e.class_id, u.id, u.name FROM enrolments e JOIN users u ON u.id=e.student_id WHERE e.class_id IN (${inList(classes.map((k) => k.id))}) AND e.status='active'`, classes.map((k) => k.id)) : [];
  const perClass = await Promise.all(classes.map(async (k) => {
    const students = roster.filter((r) => r.class_id === k.id);
    const ids = students.map((s) => s.id);
    const [topics, att] = await Promise.all([classStudentTopics(k.id, ids), classAttendance(k.id, ids)]);
    return { k, students, topics, att };
  }));
  for (const { k, students, topics, att } of perClass) for (const s of students) {
    const reasons = (topics.get(s.id) ?? []).flatMap((t) => (t.student?.state === "catchup" || t.student?.state === "practise" ? t.student.reasons.map((r) => `${t.title}: ${r}`) : []));
    const a = att.get(s.id)!;
    if (a.rate !== null && a.total >= 3 && a.rate < 80) reasons.unshift(`Attendance ${a.rate}%`);
    if (reasons.length) radar.push({ student_id: s.id, name: s.name, class_id: k.id, class_name: k.name, reasons: reasons.slice(0, 3) });
  }
  const recentSubs = await all<any>(`SELECT s.id, s.submitted_at, s.status, s.is_late, s.auto_submitted, u.name, a.title, a.id aid FROM submissions s JOIN users u ON u.id=s.student_id JOIN assignments a ON a.id=s.assignment_id
    JOIN assignment_classes ac ON ac.assignment_id=a.id WHERE ac.class_id IN (${inList(cls)}) AND s.submitted_at IS NOT NULL GROUP BY s.id, u.name, a.title, a.id ORDER BY s.submitted_at DESC LIMIT 8`, cls);
  return { today, classes, queue: await workQueue(u), radar: radar.slice(0, 12), recent_submissions: recentSubs, ai: aiStatus() };
}));
teacher.get("/teach/queue", h(async (req) => await workQueue(req.user!)));

// ───────────────────────── gradebook
teacher.get("/teach/gradebook/:classId", h(async (req) => {
  const k = await one<any>("SELECT k.*, c.grading_json, c.name course_name FROM classes k JOIN courses c ON c.id=k.course_id WHERE k.id=?", [req.params.classId]);
  if (!k || !await teachesClass(req.user!, k.id)) throw notFound();
  const weights = JSON.parse(k.grading_json);
  const cols = await all<any>(`SELECT a.id, a.title, a.category, a.max_marks, a.due_at FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id WHERE ac.class_id=? AND a.status!='draft' ORDER BY a.due_at`, [k.id]);
  const students = await all<any>("SELECT u.id, u.name FROM enrolments e JOIN users u ON u.id=e.student_id WHERE e.class_id=? AND e.status='active' ORDER BY u.name", [k.id]);
  // Latest attempt per (assignment, student), fetched once for the whole grid.
  const subsAll = cols.length && students.length ? await all<any>(`SELECT DISTINCT ON (assignment_id, student_id) assignment_id, student_id, id, status, score, max_score, is_late, submitted_at FROM submissions
    WHERE assignment_id IN (${inList(cols.map((a) => a.id))}) AND student_id IN (${inList(students.map((s) => s.id))}) ORDER BY assignment_id, student_id, attempt DESC`, [...cols.map((a) => a.id), ...students.map((s) => s.id)]) : [];
  const subOf = new Map(subsAll.map((r) => [`${r.assignment_id}|${r.student_id}`, r]));
  const attendance = await classAttendance(k.id, students.map((s) => s.id));
  const rows = students.map((s) => {
      const cells: Record<string, any> = {}; const cats: Record<string, number[]> = {};
      for (const a of cols) {
        const sub = subOf.get(`${a.id}|${s.id}`);
        const pending = !sub ? (new Date(a.due_at) < new Date() ? "missing" : "not_due") : sub.status === "released" ? "released" : sub.submitted_at ? "submitted" : "draft";
        cells[a.id] = { status: pending, score: sub?.status === "released" ? sub.score : sub?.score ?? null, max: sub?.max_score ?? a.max_marks, late: !!sub?.is_late, submission_id: sub?.id ?? null };
        if (sub?.status === "released" && sub.max_score) (cats[a.category] ??= []).push((sub.score / sub.max_score) * 100);
      }
      return { ...s, cells, overall: weighted(weights, cats), attendance: attendance.get(s.id)!.rate };
    });
  return { class: { id: k.id, name: k.name, course_name: k.course_name, course_id: k.course_id }, weights, columns: cols, rows };
}));
teacher.get("/teach/gradebook/:classId/export.csv", h(async (req, res) => {
  const k = await one<any>("SELECT k.*, c.grading_json FROM classes k JOIN courses c ON c.id=k.course_id WHERE k.id=?", [req.params.classId]);
  if (!k || !await teachesClass(req.user!, k.id)) throw notFound();
  const cols = await all<any>(`SELECT a.id, a.title, a.category FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id WHERE ac.class_id=? AND a.status!='draft' ORDER BY a.due_at`, [k.id]);
  const weights = JSON.parse(k.grading_json);
  const esc = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s; };
  const lines = [["Student", ...cols.map((c) => c.title), "Overall %", "Attendance %"].map(esc).join(",")];
  for (const s of await all<any>("SELECT u.id, u.name FROM enrolments e JOIN users u ON u.id=e.student_id WHERE e.class_id=? AND e.status='active' ORDER BY u.name", [k.id])) {
    const cats: Record<string, number[]> = {};
    const vals = await mapAsync(cols, async (a) => {
          const sub = await one<any>("SELECT score, max_score, status FROM submissions WHERE assignment_id=? AND student_id=? AND status='released' ORDER BY attempt DESC LIMIT 1", [a.id, s.id]);
          if (sub?.max_score) (cats[a.category] ??= []).push((sub.score / sub.max_score) * 100);
          return sub ? `${sub.score}/${sub.max_score}` : "";
        });
    lines.push([s.name, ...vals, weighted(weights, cats) ?? "", (await attendanceSummary(s.id, k.id)).rate ?? ""].map(esc).join(","));
  }
  await audit(req, "export.gradebook", "class", k.id);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="gradebook-${k.name.replace(/[^\w\- ]+/g, "")}.csv"`);
  res.send("﻿" + lines.join("\n"));
}));

// ───────────────────────── student profile (staff view)
teacher.get("/teach/students/:id", h(async (req) => {
  if (!await canViewStudent(req.user!, req.params.id)) throw notFound("Student not found.");
  const s = await one<any>("SELECT u.id, u.name, u.email, u.status, u.created_at, p.* FROM users u LEFT JOIN student_profiles p ON p.user_id=u.id WHERE u.id=? AND u.role='student'", [req.params.id]);
  if (!s) throw notFound("Student not found.");
  const myClasses = new Set(await staffClassIds(req.user!));
  const classes = (await all<any>("SELECT k.id, k.name, c.name course_name FROM enrolments e JOIN classes k ON k.id=e.class_id JOIN courses c ON c.id=k.course_id WHERE e.student_id=? AND e.status='active'", [s.id])).filter((k) => myClasses.has(k.id));
  const subs = await all<any>(`SELECT s.id, s.status, s.score, s.max_score, s.submitted_at, s.is_late, a.title, a.id aid FROM submissions s JOIN assignments a ON a.id=s.assignment_id JOIN assignment_classes ac ON ac.assignment_id=a.id
    WHERE s.student_id=? AND ac.class_id IN (${inList([...myClasses])}) GROUP BY s.id, a.title, a.id ORDER BY s.submitted_at DESC LIMIT 30`, [s.id, ...myClasses]);
  const { password_hash, ...safe } = s;
  return { ...safe, classes: await mapAsync(classes, async (k) => ({ ...k, topics: await studentTopics(k.id, s.id), attendance: await attendanceSummary(s.id, k.id) })), submissions: subs, stats: await statsFor(s.id),
    mistakes: await one<any>("SELECT COUNT(*) total, SUM(mastered) mastered FROM mistakes WHERE student_id=?", [s.id]),
    activity: await all<any>(`SELECT x.title, t.score, t.max_score, t.finished_at FROM activity_attempts t JOIN activities x ON x.id=t.activity_id WHERE t.student_id=? AND t.finished_at IS NOT NULL ORDER BY t.finished_at DESC LIMIT 10`, [s.id]) };
}));

// ───────────────────────── analytics
teacher.get("/teach/analytics/:classId", h(async (req) => {
  const k = await one<any>("SELECT * FROM classes WHERE id=?", [req.params.classId]);
  if (!k || !await teachesClass(req.user!, k.id)) throw notFound();
  const topics = await mapAsync((await classTopics(k.id)), async (t) => {
      const ss = await mapAsync((await all<any>("SELECT student_id FROM enrolments WHERE class_id=? AND status='active'", [k.id])), async (s) => (await studentTopics(k.id, s.student_id)).find((x) => x.id === t.id)?.student);
      const m = ss.map((x) => x?.mastery).filter((x): x is number => x !== null && x !== undefined);
      return { ...t, mastery: m.length ? Math.round(m.reduce((a, b) => a + b, 0) / m.length) : null, catchup: ss.filter((x) => x?.state === "catchup").length };
    });
  const trend = await all<any>(`SELECT substr(s.released_at,1,10) AS day, AVG(s.score*100.0/NULLIF(s.max_score,0)) avg FROM submissions s JOIN assignment_classes ac ON ac.assignment_id=s.assignment_id WHERE ac.class_id=? AND s.status='released' GROUP BY day ORDER BY day`, [k.id]);
  const att = await all<any>(`SELECT a.status, COUNT(*) n FROM attendance a JOIN lessons l ON l.id=a.lesson_id WHERE l.class_id=? GROUP BY a.status`, [k.id]);
  const onTime = await one<any>(`SELECT SUM(CASE WHEN s.is_late=0 THEN 1 ELSE 0 END) on_time, COUNT(*) total FROM submissions s JOIN assignment_classes ac ON ac.assignment_id=s.assignment_id WHERE ac.class_id=? AND s.submitted_at IS NOT NULL`, [k.id]);
  return { topics, trend: trend.map((r) => ({ day: r.day, avg: Math.round(r.avg) })), attendance: att, on_time: onTime };
}));

// ───────────────────────── AI teaching assistant
// Only data from the teacher's own classes is sent. Answers are drafts for the teacher, never shown to students automatically.
const AssistantOut = z.object({ answer: z.string(), suggestions: z.array(z.string()), caveats: z.array(z.string()) });
teacher.post("/teach/assistant", h(async (req) => {
  const b = parse(z.object({ question: z.string().trim().min(3).max(2000), class_id: z.string().optional(), task: z.enum(["ask", "lesson_plan", "feedback", "differentiate", "parent_update", "summary"]).default("ask"), student_id: z.string().optional() }), req.body);
  const st = aiStatus();
  if (!st.configured) throw badRequest("The AI assistant needs an AI provider. Ask your administrator to add an API key (see the setup guide). Everything else in Upwise works without it.");
  const cls = b.class_id ? [b.class_id] : await staffClassIds(req.user!);
  if (b.class_id && !await teachesClass(req.user!, b.class_id)) throw forbidden();
  if (b.student_id && !await canViewStudent(req.user!, b.student_id)) throw forbidden();
  const context: string[] = [];
  for (const id of cls.slice(0, 4)) {
    const k = await one<any>("SELECT k.name, c.name course FROM classes k JOIN courses c ON c.id=k.course_id WHERE k.id=?", [id]);
    if (!k) continue;
    const topics = (await classTopics(id)).map((t) => `${t.title} (${t.state})`).join("; ");
    const asg = (await all<any>(`SELECT a.title, AVG(s.score*100.0/NULLIF(s.max_score,0)) avg, COUNT(s.id) n FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id LEFT JOIN submissions s ON s.assignment_id=a.id AND s.status='released'
      WHERE ac.class_id=? AND a.status!='draft' GROUP BY a.id ORDER BY a.due_at DESC LIMIT 6`, [id])).map((a) => `${a.title}: ${a.avg === null ? "not marked" : Math.round(a.avg) + "% avg"} (${a.n} marked)`).join("; ");
    context.push(`Class ${k.name} (${k.course}). Topics: ${topics}. Recent work: ${asg}.`);
  }
  if (b.student_id) {
    const s = (await one<any>("SELECT name FROM users WHERE id=?", [b.student_id]))!;
    const per = (await flatMapAsync(cls, async (k) => await studentTopics(k, b.student_id!))).map((t) => `${t.title}: ${t.student?.state}${t.student?.mastery !== null ? ` ${t.student?.mastery}%` : ""}${t.student?.reasons.length ? ` — ${t.student.reasons.join("; ")}` : ""}`);
    context.push(`Student ${s.name.split(" ")[0]}: ${per.join(" | ")}. Attendance ${(await attendanceSummary(b.student_id)).rate ?? "n/a"}%.`);
  }
  const TASKS: Record<string, string> = {
    ask: "Answer the teacher's question using only the class data provided. If the data doesn't answer it, say so.",
    lesson_plan: "Draft a practical lesson plan (objectives, warm-up, main activity, check for understanding, homework).",
    feedback: "Draft warm, specific feedback the teacher can edit before sending.",
    differentiate: "Suggest differentiated tasks for students who need support, are on track, and need stretch.",
    parent_update: "Draft a short, kind, factual update for a parent/guardian. No grades beyond what is in the data.",
    summary: "Summarise how the class is doing and what to focus on next.",
  };
  try {
    const r = await aiJson({ purpose: "assistant", userId: req.user!.id, schema: AssistantOut, effort: "medium", maxTokens: 6000,
      system: `You are a teaching assistant inside Upwise, a tuition-centre LMS. ${TASKS[b.task]} Never invent scores, names or facts that are not in the data. The teacher reviews everything you write.`,
      parts: [{ type: "text", text: `<class_data>\n${context.join("\n") || "No class data available."}\n</class_data>\n\nTeacher request: ${b.question}` }] });
    await audit(req, "assistant.ask", "class", b.class_id, { task: b.task });
    return { ...r.data, provider: r.provider, model: r.model };
  } catch (e) {
    if (e instanceof AiError) throw badRequest(e.message);
    throw e;
  }
}));
export { parseJson };

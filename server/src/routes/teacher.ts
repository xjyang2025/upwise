// Teacher: dashboard, central work queue, gradebook, student profiles, AI teaching assistant (scoped to the teacher's own data).
import { Router } from "express";
import { z } from "zod";
import { h, parse } from "../lib/http.js";
import { all, one } from "../lib/db.js";
import { requireRole } from "../lib/auth.js";
import { badRequest, forbidden, notFound, nowIso, parseJson, flatMapAsync, mapAsync, zonedTime, dayKey, addDays } from "../lib/util.js";
import { canViewStudent, recipientsOf, staffClassIds, teachesClass } from "../lib/access.js";
import { summarise, studentTopics, attendanceSummary, classTopics, classStudentTopics, classAttendance, overdueHomework } from "../services/progress.js";
import { weighted, statsFor } from "./student.js";
import { aiJson, aiStatus, AiError } from "../services/ai/index.js";
import { petView } from "../services/pets.js";
import { audit } from "../lib/audit.js";
import { config } from "../lib/config.js";
import { lessonWhen } from "./academics.js";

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
  for (const k of await all<any>("SELECT * FROM answer_keys WHERE status='review' AND archived_at IS NULL AND owner_id=?", [u.id]))
    out.push({ kind: "answer_key", priority: 2, title: `Confirm answer key: ${k.title}`, detail: "Check the extracted answers before marking uses them.", link: `/teach/answer-keys/${k.id}` });
  for (const x of await all<any>(`SELECT id, title FROM activities WHERE status='draft' AND created_by=? AND generated_by IS NOT NULL AND published_at IS NULL`, [u.id]))
    out.push({ kind: "activity", priority: 4, title: `Review generated activity: ${x.title}`, detail: "Generated content is never published automatically.", link: `/teach/activities/${x.id}` });
  for (const l of await all<any>(`SELECT l.id, l.title, l.starts_at, k.name FROM lessons l JOIN classes k ON k.id=l.class_id WHERE l.class_id IN (${inList(cls)}) AND k.archived=0 AND l.status!='cancelled' AND l.ends_at < ? AND l.starts_at > ? AND l.attendance_recorded_at IS NULL`, [...cls, nowIso(), new Date(Date.now() - 14 * 864e5).toISOString()]))
    out.push({ kind: "attendance", priority: 2, title: `Take attendance: ${l.name}`, detail: `${l.title} · ${new Date(l.starts_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: config.timezone })}`, link: `/teach/lessons/${l.id}` });
  for (const ws of await all<any>(`SELECT w.id, w.deadline_at, u2.name, a.title, a.id aid FROM writing_sessions w JOIN assignments a ON a.id=w.assignment_id JOIN assignment_classes ac ON ac.assignment_id=a.id JOIN users u2 ON u2.id=w.student_id
    WHERE ac.class_id IN (${inList(cls)}) AND w.status IN ('active','paused') GROUP BY w.id, u2.name, a.title, a.id`, cls))
    out.push({ kind: "live_writing", priority: 0, title: `${ws.name} is writing: ${ws.title}`, detail: ws.deadline_at ? `Ends ${new Date(ws.deadline_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: config.timezone })}` : "Untimed", link: `/teach/assignments/${ws.aid}` });
  for (const w of await all<any>(`SELECT DISTINCT w.id, w.deadline_at, u2.name, a.title, a.id aid FROM work_sessions w JOIN assignments a ON a.id=w.assignment_id JOIN assignment_classes ac ON ac.assignment_id=a.id JOIN users u2 ON u2.id=w.student_id
    WHERE ac.class_id IN (${inList(cls)}) AND w.status='active'`, cls))
    out.push({ kind: "live_writing", priority: 0, title: `${w.name} is working on: ${w.title}`, detail: `Ends ${new Date(w.deadline_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: config.timezone })}`, link: `/teach/assignments/${w.aid}` });
  for (const r of await all<any>(`SELECT r.lesson_id, u.name, l.title, l.starts_at, k.name class_name FROM reschedule_requests r JOIN lessons l ON l.id=r.lesson_id JOIN classes k ON k.id=l.class_id JOIN users u ON u.id=r.student_id
    WHERE r.status='open' AND l.class_id IN (${inList(cls)}) AND l.starts_at > ? ORDER BY l.starts_at`, [...cls, nowIso()]))
    out.push({ kind: "reschedule", priority: 0, title: `${r.name} asked to move a lesson`, detail: `${r.class_name} · ${lessonWhen(r.starts_at)}`, link: `/teach/lessons/${r.lesson_id}`, count: 1 });
  return out.sort((a, b) => a.priority - b.priority);
}

teacher.get("/teach/dashboard", h(async (req) => {
  const u = req.user!;
  const cls = await staffClassIds(u);
  const dayStart = zonedTime(dayKey(new Date(), config.timezone), "00:00", config.timezone);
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
  const [queue, summaries, next] = await Promise.all([workQueue(u), classSummaries(classes.map((k) => k.id)),
    all<any>(`SELECT l.id, l.title, l.starts_at, l.room, k.name class_name, c.colour FROM lessons l JOIN classes k ON k.id=l.class_id JOIN courses c ON c.id=k.course_id WHERE l.class_id IN (${inList(cls)}) AND l.starts_at >= ? AND l.status!='cancelled' ORDER BY l.starts_at LIMIT 3`, [...cls, new Date(dayStart.getTime() + 864e5).toISOString()])]);
  // How marks and attendance have moved lately, across all of the tutor's own classes.
  const [marks, att] = cls.length ? await Promise.all([
    all<any>(`SELECT s.id, s.released_at, s.score*100.0/s.max_score v FROM submissions s JOIN assignment_classes ac ON ac.assignment_id=s.assignment_id JOIN enrolments e ON e.class_id=ac.class_id AND e.student_id=s.student_id
      WHERE ac.class_id IN (${inList(cls)}) AND s.status='released' AND s.max_score > 0 AND s.released_at >= ? GROUP BY s.id, s.released_at, s.score, s.max_score`, [...cls, new Date(Date.now() - 70 * 864e5).toISOString()]),
    all<any>(`SELECT a.status, COUNT(*) n FROM attendance a JOIN lessons l ON l.id=a.lesson_id WHERE l.class_id IN (${inList(cls)}) AND l.starts_at >= ? GROUP BY a.status`, [...cls, new Date(Date.now() - 30 * 864e5).toISOString()])]) : [[], []];
  const weeks = new Map<string, number[]>();
  for (const m of marks) { const day = dayKey(new Date(m.released_at), config.timezone), monday = addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7)); weeks.set(monday, [...(weeks.get(monday) ?? []), Number(m.v)]); }
  const trend = [...weeks].sort(([a], [b]) => (a < b ? -1 : 1)).map(([week, v]) => ({ week, count: v.length, average: Math.round(v.reduce((a, b) => a + b, 0) / v.length) }));
  // Pinned to the top as soon as it needs a hand: most reasons first.
  radar.sort((a, b) => b.reasons.length - a.reasons.length);
  return { trend, attendance: summarise(att), today, next_lessons: next, classes: classes.map((k) => ({ ...k, ...summaries.get(k.id) })), queue, radar: radar.slice(0, 12), recent_submissions: recentSubs, ai: aiStatus(),
    totals: { students: new Set(roster.map((r) => r.id)).size, to_mark: queue.filter((x) => x.kind === "review").reduce((n, x) => n + x.count, 0), to_release: queue.filter((x) => x.kind === "release").reduce((n, x) => n + x.count, 0), registers: queue.filter((x) => x.kind === "attendance").length } };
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
  const classes = (await all<any>("SELECT k.id, k.name, k.format, k.duration_min, k.room, k.link_url, c.name course_name, c.colour FROM enrolments e JOIN classes k ON k.id=e.class_id JOIN courses c ON c.id=k.course_id WHERE e.student_id=? AND e.status='active'", [s.id])).filter((k) => myClasses.has(k.id));
  const subs = await all<any>(`SELECT s.id, s.status, s.score, s.max_score, s.submitted_at, s.is_late, a.title, a.id aid FROM submissions s JOIN assignments a ON a.id=s.assignment_id JOIN assignment_classes ac ON ac.assignment_id=a.id
    WHERE s.student_id=? AND ac.class_id IN (${inList([...myClasses])}) GROUP BY s.id, a.title, a.id ORDER BY s.submitted_at DESC LIMIT 30`, [s.id, ...myClasses]);
  const { password_hash, ...safe } = s;
  return { ...safe, classes: await mapAsync(classes, async (k) => ({ ...k, topics: await studentTopics(k.id, s.id), attendance: await attendanceSummary(s.id, k.id) })), submissions: subs, stats: await statsFor(s.id),
    mistakes: await one<any>("SELECT COUNT(*) total, SUM(mastered) mastered FROM mistakes WHERE student_id=?", [s.id]),
    lessons: await all<any>(`SELECT l.id, l.title, l.starts_at, l.ends_at, l.recap, k.name class_name, c.colour, a.status, a.note, f.effort, f.went_well, f.next_step, f.private_note FROM lessons l JOIN classes k ON k.id=l.class_id JOIN courses c ON c.id=k.course_id JOIN enrolments e ON e.class_id=k.id AND e.student_id=? AND e.status='active'
      LEFT JOIN attendance a ON a.lesson_id=l.id AND a.student_id=e.student_id LEFT JOIN lesson_feedback f ON f.lesson_id=l.id AND f.student_id=e.student_id
      WHERE l.class_id IN (${inList([...myClasses])}) AND l.status!='cancelled' AND l.starts_at > ? AND l.starts_at < ? ORDER BY l.starts_at DESC`, [s.id, ...myClasses, new Date(Date.now() - 90 * 864e5).toISOString(), new Date(Date.now() + 45 * 864e5).toISOString()]),
    pet: await petView(s.id).then((p) => (p ? { name: p.name, stage: p.stage, paused: p.paused, paused_until: p.paused_until } : null)),
    activity: await all<any>(`SELECT x.title, t.score, t.max_score, t.finished_at FROM activity_attempts t JOIN activities x ON x.id=t.activity_id WHERE t.student_id=? AND t.finished_at IS NOT NULL ORDER BY t.finished_at DESC LIMIT 10`, [s.id]) };
}));

// ───────────────────────── analytics
/** Headline numbers for several classes at once: average mark, attendance, and how much due work was handed in. */
async function classSummaries(ids: string[]) {
  const out = new Map(ids.map((id) => [id, { average: null as number | null, attendance: null as number | null, handed_in: null as number | null }]));
  if (!ids.length) return out;
  const inC = inList(ids);
  const member = "JOIN enrolments e ON e.class_id=ac.class_id AND e.status='active'";
  const [avg, att, hand] = await Promise.all([
    all<any>(`SELECT ac.class_id id, AVG(s.score*100.0/NULLIF(s.max_score,0)) v FROM assignment_classes ac ${member} JOIN submissions s ON s.assignment_id=ac.assignment_id AND s.student_id=e.student_id AND s.status='released' WHERE ac.class_id IN (${inC}) GROUP BY ac.class_id`, ids),
    all<any>(`SELECT l.class_id id, SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END)*100.0/COUNT(*) v FROM attendance a JOIN lessons l ON l.id=a.lesson_id WHERE l.class_id IN (${inC}) GROUP BY l.class_id`, ids),
    all<any>(`SELECT ac.class_id id, COUNT(DISTINCT CASE WHEN s.submitted_at IS NOT NULL THEN a.id || e.student_id END)*100.0/NULLIF(COUNT(DISTINCT a.id || e.student_id),0) v
      FROM assignment_classes ac JOIN assignments a ON a.id=ac.assignment_id AND a.status!='draft' AND (a.kind!='offline' OR EXISTS (SELECT 1 FROM submissions z WHERE z.assignment_id=a.id)) AND a.due_at < ? ${member} AND e.start_date <= substr(a.due_at,1,10)
      LEFT JOIN submissions s ON s.assignment_id=a.id AND s.student_id=e.student_id
      WHERE ac.class_id IN (${inC}) AND (NOT EXISTS (SELECT 1 FROM assignment_students t WHERE t.assignment_id=a.id) OR EXISTS (SELECT 1 FROM assignment_students t WHERE t.assignment_id=a.id AND t.student_id=e.student_id)) GROUP BY ac.class_id`, [nowIso(), ...ids]),
  ]);
  const put = (rows: any[], k: "average" | "attendance" | "handed_in") => { for (const r of rows) if (r.v !== null) out.get(r.id)![k] = Math.round(r.v); };
  put(avg, "average"); put(att, "attendance"); put(hand, "handed_in");
  return out;
}

/** One class in depth: topics, results over time, the spread of students, attendance and hand-ins. */
teacher.get("/teach/analytics/:classId", h(async (req) => {
  const k = await one<any>("SELECT k.*, c.name course_name FROM classes k JOIN courses c ON c.id=k.course_id WHERE k.id=?", [req.params.classId]);
  if (!k || !await teachesClass(req.user!, k.id)) throw notFound();
  const roster = await all<any>("SELECT u.id, u.name, e.start_date FROM enrolments e JOIN users u ON u.id=e.student_id WHERE e.class_id=? AND e.status='active' ORDER BY u.name", [k.id]);
  const ids = roster.map((s) => s.id), inS = inList(ids);
  const [base, perStudent, attendance, attRows, work, subs, overdue, played, summary] = await Promise.all([
    classTopics(k.id), classStudentTopics(k.id, ids), classAttendance(k.id, ids),
    all<any>(`SELECT l.id, l.title, l.starts_at, a.status FROM attendance a JOIN lessons l ON l.id=a.lesson_id WHERE l.class_id=? ORDER BY l.starts_at`, [k.id]),
    all<any>(`SELECT DISTINCT a.id, a.title, a.category, a.due_at FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id WHERE ac.class_id=? AND a.status!='draft' ORDER BY a.due_at`, [k.id]),
    ids.length ? all<any>(`SELECT DISTINCT ON (s.assignment_id, s.student_id) s.assignment_id, s.student_id, s.status, s.score, s.max_score, s.is_late, s.submitted_at FROM submissions s JOIN assignment_classes ac ON ac.assignment_id=s.assignment_id
      WHERE ac.class_id=? AND s.student_id IN (${inS}) AND s.submitted_at IS NOT NULL ORDER BY s.assignment_id, s.student_id, s.attempt DESC`, [k.id, ...ids]) : Promise.resolve([]),
    overdueHomework(k.id, ids),
    ids.length ? all<any>(`SELECT t.student_id, COUNT(*) n FROM activity_attempts t JOIN activities x ON x.id=t.activity_id WHERE t.student_id IN (${inS}) AND x.course_id=? AND t.finished_at >= ? GROUP BY t.student_id`, [...ids, k.course_id, new Date(Date.now() - 14 * 864e5).toISOString()]) : Promise.resolve([]),
    classSummaries([k.id]),
  ]);
  const pct = (s: any) => (s.status === "released" && s.max_score ? (s.score / s.max_score) * 100 : null);
  const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  const topics = base.map((t) => {
    const ss = ids.map((id) => perStudent.get(id)?.find((x) => x.id === t.id)?.student);
    return { ...t, mastery: mean(ss.map((x) => x?.mastery).filter((x): x is number => x !== null && x !== undefined)), catchup: ss.filter((x) => x?.state === "catchup").length, practise: ss.filter((x) => x?.state === "practise").length };
  });
  const assignmentsOut = work.map((a) => {
    const mine = subs.filter((s) => s.assignment_id === a.id);
    return { ...a, average: mean(mine.map(pct).filter((x): x is number => x !== null)), handed_in: mine.length, expected: ids.length, late: mine.filter((s) => s.is_late).length };
  });
  const order = new Map(work.map((a, i) => [a.id, i]));
  const students = roster.map((s) => {
    const scores = subs.filter((x) => x.student_id === s.id).sort((a, b) => order.get(a.assignment_id)! - order.get(b.assignment_id)!).map(pct).filter((x): x is number => x !== null);
    const recent = scores.slice(-2), before = scores.slice(0, -2);
    return { id: s.id, name: s.name, average: mean(scores), scores: scores.map(Math.round), change: before.length ? mean(recent)! - mean(before)! : null, attendance: attendance.get(s.id)!.rate, missing: overdue.get(s.id)!.length,
      practice: played.find((p) => p.student_id === s.id)?.n ?? 0, catchup: (perStudent.get(s.id) ?? []).filter((t) => t.student?.state === "catchup").length };
  });
  const lessons = [...new Map(attRows.map((r) => [r.id, r])).values()].map((l) => { const r = attRows.filter((x) => x.id === l.id); return { id: l.id, title: l.title, starts_at: l.starts_at, rate: Math.round((r.filter((x) => x.status === "present" || x.status === "late").length / r.length) * 100) }; });
  const attTotals = ["present", "late", "excused", "absent"].map((status) => ({ status, n: attRows.filter((r) => r.status === status).length }));
  return { class: { id: k.id, name: k.name, course_name: k.course_name, course_id: k.course_id }, summary: summary.get(k.id), topics, assignments: assignmentsOut, students, lessons, attendance: attTotals,
    on_time: { on_time: subs.filter((s) => !s.is_late).length, total: subs.length } };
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

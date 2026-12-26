// Homework / quizzes / essays: authoring, publishing, submitting, timed writing, marking dashboard, release.
import { Router } from "express";
import { z } from "zod";
import { h, parse, upload, zDate } from "../lib/http.js";
import { all, insert, one, run, tx, update, lock } from "../lib/db.js";
import { requireRole } from "../lib/auth.js";
import { badRequest, conflict, forbidden, HttpError, notFound, nowIso, parseJson, uid, sanitizeHtml, htmlToText, words, mapAsync, filterAsync } from "../lib/util.js";
import { assignmentFor, isRecipient, recipientsOf, staffClassIds, studentClassIds, teachesClass, teachesCourse, canViewStudent } from "../lib/access.js";
import { audit } from "../lib/audit.js";
import { storeFile, fileRow } from "../services/storage.js";
import { keyItems, queueSubmission, reviewAnswer, refreshSubmissionStatus, releaseSubmission, rawScore, rubricCoverage } from "../services/marking/service.js";
import { emailConfigured, notifyAndEmail, sendEmail } from "../services/notify.js";
import { dueText, notHandedIn, reminderText } from "../services/reminders.js";
import { spellingSlip } from "../services/marking/engine.js";
import { answerSheet } from "../services/activities/play.js";
import { essayCfg, startSession, getSession, saveDraft, setPaused, submitSession, extendSession, sessionState } from "../services/writing.js";
import { hasPart, mixedMax, partMarks, partMax, partsOf, partScores } from "../services/parts.js";
import { canSubmit, openDraft, extendWork, handIn, isTimedAttempt, liveWork, mustBeOpen, startWork, timeLimit, timeUp, workState } from "../services/work.js";

export const assignments = Router();
const staff = requireRole("teacher", "admin");
const student = requireRole("student");

const EssayBody = z.object({
  prompt: z.string().max(10_000).optional(), materials: z.string().max(10_000).optional(), min_words: z.number().int().min(0).max(20_000).nullable().optional(),
  max_words: z.number().int().min(1).max(20_000).nullable().optional(), time_limit_min: z.number().min(1).max(600).nullable().optional(), auto_submit: z.boolean().optional(),
  grace_min: z.number().min(0).max(60).optional(), allow_pause: z.boolean().optional(), allow_resume: z.boolean().optional(),
  formats: z.array(z.enum(["online", "upload"])).min(1).optional(), resubmission: z.enum(["none", "until_due", "on_return"]).optional(),
});
const PartBody = z.object({ type: z.enum(["questions", "essay", "file", "activity"]), marks: z.number().min(0).max(1000).nullable().optional(), instructions: z.string().max(2000).nullable().optional() });
const AsgBody = z.object({
  course_id: z.string(), topic_id: z.string().nullable().optional(), lesson_id: z.string().nullable().optional(), title: z.string().trim().min(1).max(160),
  instructions: z.string().max(10_000).nullable().optional(), kind: z.enum(["questions", "file", "essay", "activity", "offline", "mixed"]), category: z.enum(["homework", "quiz", "exam", "essay"]).default("homework"),
  answer_key_id: z.string().nullable().optional(), activity_id: z.string().nullable().optional(), rubric_id: z.string().nullable().optional(), max_marks: z.number().min(0).max(1000).optional(),
  available_from: zDate.nullable().optional(), due_at: zDate, allow_late: z.boolean().optional(), late_cutoff_at: zDate.nullable().optional(), late_penalty_pct: z.number().min(0).max(100).optional(), auto_remind: z.boolean().optional(),
  max_attempts: z.number().int().min(1).max(10).optional(), show_answers: z.boolean().optional(), submission_modes: z.array(z.enum(["online", "upload"])).min(1).optional(),
  essay: EssayBody.optional(), class_ids: z.array(z.string()).min(1), student_ids: z.array(z.string()).optional(),
  material_ids: z.array(z.string()).max(20).optional(),
  time_limit_min: z.number().min(1).max(600).nullable().optional(), parts: z.array(PartBody).max(4).nullable().optional(),
});

async function validateRefs(req: any, b: Partial<z.infer<typeof AsgBody>>, courseId: string) {
  const u = req.user;
  if (b.kind === "mixed" || b.parts?.length) {
    const types = (b.parts ?? []).map((p) => p.type);
    if (types.length < 2) throw badRequest("Choose at least two types of work to mix.");
    if (new Set(types).size !== types.length) throw badRequest("Each type of work can be in a homework once.");
  }
  if (!await teachesCourse(u, courseId)) throw forbidden("You can only set work for courses you teach.");
  for (const k of b.class_ids ?? []) {
    const c = await one<any>("SELECT course_id FROM classes WHERE id=?", [k]);
    if (!c || c.course_id !== courseId || !await teachesClass(u, k)) throw badRequest("Choose classes from this course that you teach.");
  }
  if (b.lesson_id) {
    const l = await one<any>("SELECT l.class_id, k.course_id FROM lessons l JOIN classes k ON k.id=l.class_id WHERE l.id=?", [b.lesson_id]);
    if (!l || l.course_id !== courseId || !await teachesClass(u, l.class_id)) throw badRequest("That lesson isn't in this course.");
  }
  if (b.answer_key_id) {
    const k = await one<any>("SELECT * FROM answer_keys WHERE id=?", [b.answer_key_id]);
    if (!k || !(u.role === "admin" || k.owner_id === u.id || (k.course_id && await teachesCourse(u, k.course_id)))) throw badRequest("Answer key not found.");
  }
  if (b.essay?.min_words && b.essay?.max_words && b.essay.min_words > b.essay.max_words) throw badRequest("Minimum words can't be more than maximum words.");
  if (b.late_cutoff_at && b.due_at && new Date(b.late_cutoff_at) < new Date(b.due_at)) throw badRequest("The late cut-off must be after the due date.");
  if (b.available_from && b.due_at && new Date(b.available_from) > new Date(b.due_at)) throw badRequest("The start time must be before the due date.");
}
const rowFrom = (b: Partial<z.infer<typeof AsgBody>>) => {
  const { class_ids, student_ids, essay, submission_modes, material_ids, parts, ...rest } = b;
  return { ...rest, ...(parts !== undefined ? { parts_json: parts?.length ? JSON.stringify(parts) : null } : {}), ...(essay ? { essay_json: JSON.stringify(essay) } : {}), ...(submission_modes ? { submission_modes_json: JSON.stringify(submission_modes) } : {}) };
};
/** Attach lesson materials of the assignment's course (unknown or other-course ids are ignored). */
async function setMaterials(id: string, courseId: string, ids?: string[]) {
  if (!ids) return;
  await run("DELETE FROM assignment_materials WHERE assignment_id=?", [id]);
  const ok = ids.length ? new Set((await all<any>(`SELECT id FROM materials WHERE course_id=? AND id IN (${ids.map(() => "?").join(",")})`, [courseId, ...ids])).map((m) => m.id)) : new Set();
  let pos = 0;
  for (const m of [...new Set(ids)]) if (ok.has(m)) await insert("assignment_materials", { assignment_id: id, material_id: m, position: pos++ });
}
const attachedMaterials = async (id: string) => await all<any>(`SELECT m.id, m.title, m.kind, m.file_id, f.original_name, f.ext FROM assignment_materials am JOIN materials m ON m.id=am.material_id
  LEFT JOIN files f ON f.id=m.file_id WHERE am.assignment_id=? ORDER BY am.position`, [id]);
async function setTargets(id: string, classIds?: string[], studentIds?: string[]) {
  if (classIds) { await run("DELETE FROM assignment_classes WHERE assignment_id=?", [id]); for (const k of classIds) await insert("assignment_classes", { assignment_id: id, class_id: k }); }
  if (studentIds) {
    await run("DELETE FROM assignment_students WHERE assignment_id=?", [id]);
    const cls = (await all<any>("SELECT class_id FROM assignment_classes WHERE assignment_id=?", [id])).map((r) => r.class_id);
    for (const s of studentIds) {
      if (!await one(`SELECT 1 FROM enrolments WHERE student_id=? AND class_id IN (${cls.map(() => "?").join(",") || "''"})`, [s, ...cls])) throw badRequest("Selected students must be in the chosen classes.");
      await insert("assignment_students", { assignment_id: id, student_id: s });
    }
  }
}
async function maxMarksFor(a: any) {
  if (a.kind === "mixed") return mixedMax(a);
  if (a.answer_key_id) return (await one<{ m: number }>("SELECT COALESCE(SUM(marks),0) m FROM key_items WHERE answer_key_id=?", [a.answer_key_id]))!.m;
  if (a.rubric_id) return parseJson<any[]>((await one<any>("SELECT criteria_json FROM rubrics WHERE id=?", [a.rubric_id]))?.criteria_json, []).reduce((t, c) => t + c.max, 0);
  return a.max_marks;
}

// ───────────────────────── list
assignments.get("/assignments", h(async (req) => {
  const u = req.user!;
  const q = parse(z.object({ course_id: z.string().optional(), class_id: z.string().optional(), status: z.string().optional() }), req.query);
  if (u.role === "student") {
    const cls = await studentClassIds(u.id);
    if (!cls.length) return [];
    return await mapAsync(await filterAsync((await all<any>(`SELECT DISTINCT a.id, a.title, a.kind, a.category, a.due_at, a.available_from, a.allow_late, a.late_cutoff_at, a.max_attempts, a.time_limit_min, a.parts_json, a.course_id, a.topic_id, c.name course_name, c.colour, t.title topic_title
      FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id JOIN courses c ON c.id=a.course_id LEFT JOIN topics t ON t.id=a.topic_id
      WHERE ac.class_id IN (${cls.map(() => "?").join(",")}) AND a.status IN ('published','closed') ${q.course_id ? "AND a.course_id=?" : ""} ORDER BY a.due_at`, [...cls, ...(q.course_id ? [q.course_id] : [])])), async (a) => await isRecipient(a.id, u.id)), async ({ parts_json, ...a }) => {
            const live = timeLimit(a) ? await liveWork(a.id, u.id) : null;
            const subs = await all<any>("SELECT id, attempt, status, submitted_at, is_late, score, max_score, released_at FROM submissions WHERE assignment_id=? AND student_id=? ORDER BY attempt DESC", [a.id, u.id]);
            const latest = subs[0];
            const ws = a.kind === "essay" ? await one<any>("SELECT id, status, deadline_at FROM writing_sessions WHERE assignment_id=? AND student_id=? AND status!='submitted'", [a.id, u.id]) : live ? { id: live.id, status: live.status, deadline_at: live.deadline_at } : null;
            const state = latest?.status === "released" ? "graded" : latest?.status === "returned" ? "returned" : latest?.submitted_at ? "submitted" : ws ? "in_progress" : new Date(a.due_at) < new Date() ? "overdue" : latest ? "draft" : "todo";
            return { ...a, parts: partsOf({ ...a, parts_json }).map((p) => p.type), state, attempts_used: subs.filter((s) => s.submitted_at).length, latest: latest ? { ...latest, score: latest.status === "released" ? latest.score : null } : null, writing: ws };
          });
  }
  const cls = q.class_id ? await filterAsync([q.class_id], async (k) => await teachesClass(u, k)) : await staffClassIds(u);
  if (!cls.length) return [];
  return await mapAsync((await all<any>(`SELECT DISTINCT a.*, c.name course_name, c.colour, t.title topic_title FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id JOIN courses c ON c.id=a.course_id
    LEFT JOIN topics t ON t.id=a.topic_id WHERE ac.class_id IN (${cls.map(() => "?").join(",")}) ${q.course_id ? "AND a.course_id=?" : ""} ${q.status ? "AND a.status=?" : ""} ORDER BY a.due_at DESC`,
      [...cls, ...(q.course_id ? [q.course_id] : []), ...(q.status ? [q.status] : [])])), async (a) => await summary(a));
}));

async function summary(a: any) {
  const rec = await recipientsOf(a.id);
  const latest = await all<any>(`SELECT s.status, s.student_id FROM submissions s WHERE s.assignment_id=? AND s.attempt=(SELECT MAX(attempt) FROM submissions x WHERE x.assignment_id=s.assignment_id AND x.student_id=s.student_id)`, [a.id]);
  const by = (st: string[]) => latest.filter((s) => st.includes(s.status)).length;
  return {
    ...a, parts: partsOf(a), essay: parseJson(a.essay_json, null), submission_modes: parseJson(a.submission_modes_json, ["online"]), classes: await all<any>("SELECT k.id, k.name FROM assignment_classes ac JOIN classes k ON k.id=ac.class_id WHERE ac.assignment_id=?", [a.id]),
    counts: { recipients: rec.length, submitted: latest.filter((s) => s.status !== "draft").length, processing: by(["processing", "submitted"]), needs_review: by(["needs_review"]), ready: by(["ready"]), released: by(["released"]), returned: by(["returned"]) },
  };
}

// ───────────────────────── authoring
assignments.post("/assignments", staff, h(async (req) => {
  const b = parse(AsgBody, req.body);
  await validateRefs(req, b, b.course_id);
  if (b.kind === "essay") b.category = b.category === "homework" ? "essay" : b.category;
  const id = uid("a_");
  await tx(async () => {
    // Homework with questions accepts photos of written work unless the teacher turns it off.
    if (b.kind === "questions" && !b.submission_modes) b.submission_modes = ["online", "upload"];
    await insert("assignments", { id, ...rowFrom(b), allow_late: b.allow_late ?? true, show_answers: b.show_answers ?? true, max_attempts: b.max_attempts ?? 1, late_penalty_pct: b.late_penalty_pct ?? 0, max_marks: b.max_marks ?? 0, status: "draft", created_by: req.user!.id, created_at: nowIso() });
    await setTargets(id, b.class_ids, b.student_ids);
    await setMaterials(id, b.course_id, b.material_ids);
  });
  await audit(req, "assignment.create", "assignment", id, { title: b.title });
  return { id };
}));

assignments.patch("/assignments/:id", staff, h(async (req) => {
  const a = await assignmentFor(req.user!, req.params.id);
  const b = parse(AsgBody.partial().extend({ reason: z.string().max(300).optional() }), req.body);
  const { reason, ...body } = b;
  await validateRefs(req, { ...body, due_at: body.due_at ?? a.due_at }, a.course_id);
  if (a.status !== "draft") {
    const locked = (["kind", "answer_key_id", "activity_id", "course_id", "rubric_id"] as const).filter((k) => body[k] !== undefined && body[k] !== a[k]);
    const types = (list: any) => (list ?? []).map((p: any) => p.type).join();
    if (a.kind === "mixed" && body.parts !== undefined && types(body.parts) !== types(partsOf(a))) (locked as string[]).push("parts");
    if (locked.length && await one("SELECT 1 FROM submissions WHERE assignment_id=? AND submitted_at IS NOT NULL", [a.id])) throw badRequest(`Students have already submitted, so ${locked.join(", ")} can't change. Duplicate this assignment instead.`);
  }
  // A notice still waiting for the old "Opens" time follows the new one (or goes out now if the time was removed).
  const notifyAt = a.notify_at && body.available_from !== undefined ? { notify_at: body.available_from ?? nowIso() } : {};
  await tx(async () => { await update("assignments", a.id, { ...rowFrom(body), ...notifyAt }); await setTargets(a.id, body.class_ids, body.student_ids); await setMaterials(a.id, a.course_id, body.material_ids); });
  if (a.kind === "mixed" && a.status !== "draft") await run("UPDATE assignments SET max_marks=? WHERE id=?", [await mixedMax((await one<any>("SELECT * FROM assignments WHERE id=?", [a.id]))!), a.id]);
  if (body.due_at && body.due_at !== a.due_at) {
    await audit(req, "assignment.deadline_change", "assignment", a.id, { old: a.due_at, new: body.due_at, reason });
    if (a.status === "published") for (const s of await recipientsOf(a.id)) await notifyAndEmail(s.id, "deadline", `New due date: ${a.title}`, `Now due ${dueText(body.due_at)}.`, `/homework/${a.id}`);
  } else await audit(req, "assignment.update", "assignment", a.id, body);
  return { ok: true };
}));

assignments.post("/assignments/:id/publish", staff, h(async (req) => {
  const a = await assignmentFor(req.user!, req.params.id);
  if (a.status === "published") return { ok: true };
  if ((hasPart(a, "questions") || (a.kind === "file" && a.answer_key_id))) {
    if (!a.answer_key_id) throw badRequest("Attach a confirmed answer key first.");
    const k = await one<any>("SELECT status FROM answer_keys WHERE id=?", [a.answer_key_id]);
    if (k?.status !== "confirmed") throw badRequest("The answer key must be reviewed and confirmed before students can submit.");
  }
  if (hasPart(a, "activity")) {
    const act = await one<any>("SELECT status, content_json FROM activities WHERE id=?", [a.activity_id]);
    if (!act || !["draft", "published"].includes(act.status)) throw badRequest("Choose a reviewed activity for this assignment.");
    if (!parseJson<any>(act.content_json, { items: [] }).items?.length) throw badRequest("The activity has no questions yet. Add some before publishing.");
  }
  if (a.kind === "essay" && !a.rubric_id && !a.max_marks) throw badRequest("Add a rubric or a maximum mark for this essay.");
  if (a.kind === "mixed") for (const p of partsOf(a)) if (["essay", "file"].includes(p.type) && !await partMax(a, p)) throw badRequest(p.type === "essay" ? "Add a rubric or a maximum mark for the essay part." : "Say how many marks the file part is out of.");
  if (!(await recipientsOf(a.id)).length) throw badRequest("No students would receive this — check the classes.");
  // notify: "now" tells students straight away; "none" publishes quietly. With an "Opens" time still to come,
  // "now" waits until it opens (students can't start before then anyway).
  const b = parse(z.object({ notify: z.enum(["now", "none"]).optional() }), req.body ?? {});
  const notifyMode = b.notify ?? "now";
  const opensLater = !!a.available_from && new Date(a.available_from) > new Date();
  const max = await maxMarksFor(a);
  await run("UPDATE assignments SET status='published', published_at=?, max_marks=?, notify_at=? WHERE id=?", [nowIso(), max, notifyMode === "now" && opensLater ? a.available_from : null, a.id]);
  if (hasPart(a, "activity")) await run("UPDATE activities SET status='published', published_at=COALESCE(published_at, ?) WHERE id=?", [nowIso(), a.activity_id]);
  if (notifyMode === "now" && !opensLater) for (const s of await recipientsOf(a.id)) await notifyAndEmail(s.id, "homework", `New ${a.category}: ${a.title}`, `Due ${dueText(a.due_at)}`, `/homework/${a.id}`, `asg:${a.id}`);
  await audit(req, "assignment.publish", "assignment", a.id, { notify: notifyMode, ...(notifyMode === "now" && opensLater ? { notify_at: a.available_from } : {}) });
  return { ok: true, notified: notifyMode === "now" && !opensLater, notify_at: notifyMode === "now" && opensLater ? a.available_from : null };
}));
assignments.post("/assignments/:id/close", staff, h(async (req) => {
  const a = await assignmentFor(req.user!, req.params.id);
  await run("UPDATE assignments SET status='closed', notify_at=NULL WHERE id=?", [a.id]);
  await audit(req, "assignment.close", "assignment", a.id);
  return { ok: true };
}));
assignments.post("/assignments/:id/duplicate", staff, h(async (req) => {
  const a = await assignmentFor(req.user!, req.params.id);
  const id = uid("a_");
  await tx(async () => {
    const { id: _i, status, published_at, created_at, created_by, notify_at: _n, due_reminded_for: _r, ...rest } = a;
    await insert("assignments", { ...rest, id, title: `${a.title} (copy)`, status: "draft", created_by: req.user!.id, created_at: nowIso() });
    for (const r of await all<any>("SELECT class_id FROM assignment_classes WHERE assignment_id=?", [a.id])) await insert("assignment_classes", { assignment_id: id, class_id: r.class_id });
    await run("INSERT INTO assignment_materials (assignment_id, material_id, position) SELECT ?, material_id, position FROM assignment_materials WHERE assignment_id=?", [id, a.id]);
  });
  return { id };
}));
assignments.delete("/assignments/:id", staff, h(async (req) => {
  const a = await assignmentFor(req.user!, req.params.id);
  if (await one("SELECT 1 FROM submissions WHERE assignment_id=? AND submitted_at IS NOT NULL", [a.id])) throw badRequest("Students have submitted work. Close the assignment instead of deleting it.");
  await run("DELETE FROM assignments WHERE id=?", [a.id]);
  await audit(req, "assignment.delete", "assignment", a.id, { title: a.title });
  return { ok: true };
}));

// ───────────────────────── detail
const studentQuestions = async (keyId: string) => (await keyItems(keyId)).map((i) => ({ id: i.id, label: i.label, prompt: i.prompt, qtype: i.qtype, options: i.options, marks: i.marks, unit: i.unit, instructions: i.instructions, group_key: i.group_key ?? null, group: i.group ?? null, image_file_id: i.image_file_id ?? null }));

assignments.get("/assignments/:id", h(async (req) => {
  const u = req.user!;
  const a = await assignmentFor(u, req.params.id);
  const course = await one<any>("SELECT id, name, colour FROM courses WHERE id=?", [a.course_id]);
  const rubric = a.rubric_id ? await one<any>("SELECT id, title, criteria_json FROM rubrics WHERE id=?", [a.rubric_id]) : null;
  const base = {
    ...a, course, essay: hasPart(a, "essay") ? essayCfg(a) : null, parts: partsOf(a), submission_modes: parseJson(a.submission_modes_json, ["online"]),
    rubric: rubric ? { id: rubric.id, title: rubric.title, criteria: JSON.parse(rubric.criteria_json) } : null,
    activity: a.activity_id ? await one<any>("SELECT id, title, type FROM activities WHERE id=?", [a.activity_id]) : null,
    materials: await attachedMaterials(a.id), server_now: nowIso(),
  };
  if (u.role === "student") {
    if (a.available_from && new Date(a.available_from) > new Date()) return { ...base, questions: [], not_open: true, submissions: [] };
    const limit = timeLimit(a), live = limit ? await liveWork(a.id, u.id) : null;
    const subs = await mapAsync((await all<any>("SELECT * FROM submissions WHERE assignment_id=? AND student_id=? ORDER BY attempt DESC", [a.id, u.id])), async (s) => await studentSubmission(s, a));
    const ws = a.kind === "essay" ? await one<any>("SELECT * FROM writing_sessions WHERE assignment_id=? AND student_id=? AND status!='submitted' ORDER BY attempt DESC LIMIT 1", [a.id, u.id]) : null;
    const open = await canSubmit(a, u.id), questions = a.answer_key_id && hasPart(a, "questions") ? await studentQuestions(a.answer_key_id) : [];
    // Timed: the questions, the writing task and attached files stay closed until the student starts the clock.
    const sealed = !!limit && !live;
    const unseen = sealed && !subs.some((s: any) => s.submitted_at);
    return {
      ...base, essay_json: undefined, parts_json: undefined, questions: sealed ? [] : questions, question_count: questions.length, submissions: subs, writing: ws ? sessionState(await getSession(ws.id)) : null,
      ...(sealed && base.essay ? { essay: { ...base.essay, prompt: undefined } } : {}), ...(unseen ? { materials: [], hidden_materials: base.materials.length } : {}),
      can_submit: open.ok, submit_block: open.reason, needs_start: sealed && open.ok, work: workState(live),
    };
  }
  return { ...await summary(a), ...base, questions: a.answer_key_id ? await keyItems(a.answer_key_id) : [], key: a.answer_key_id ? await one<any>("SELECT id, title, status FROM answer_keys WHERE id=?", [a.answer_key_id]) : null, students: await studentTable(a) };
}));

// What a student will see, for the teacher to check before publishing. Same fields as the student view, no answers.
assignments.get("/assignments/:id/preview", staff, h(async (req) => {
  const a = await assignmentFor(req.user!, req.params.id);
  const course = await one<any>("SELECT id, name, colour FROM courses WHERE id=?", [a.course_id]);
  const rubric = a.rubric_id ? await one<any>("SELECT id, title, criteria_json FROM rubrics WHERE id=?", [a.rubric_id]) : null;
  const { essay_json, answer_key_id, ...rest } = a;
  return {
    ...rest, course, essay: hasPart(a, "essay") ? essayCfg(a) : null, parts: partsOf(a), submission_modes: parseJson(a.submission_modes_json, ["online"]),
    rubric: rubric ? { id: rubric.id, title: rubric.title, criteria: JSON.parse(rubric.criteria_json) } : null,
    activity: a.activity_id ? await one<any>("SELECT id, title, type FROM activities WHERE id=?", [a.activity_id]) : null,
    materials: await attachedMaterials(a.id),
    questions: a.answer_key_id && hasPart(a, "questions") ? await studentQuestions(a.answer_key_id) : [], submissions: [], writing: null, can_submit: true, preview: true, server_now: nowIso(),
  };
}));

async function studentTable(a: any) {
  return await mapAsync((await recipientsOf(a.id)), async (r) => {
      const s = await one<any>("SELECT id, attempt, status, submitted_at, is_late, auto_submitted, score, max_score, word_count, released_at FROM submissions WHERE assignment_id=? AND student_id=? ORDER BY attempt DESC LIMIT 1", [a.id, r.id]);
      const ws = a.kind === "essay" ? await one<any>("SELECT id, status, started_at, deadline_at, word_count, last_saved_at, extension_sec FROM writing_sessions WHERE assignment_id=? AND student_id=? AND status!='submitted'", [a.id, r.id]) : null;
      const live = timeLimit(a) ? await liveWork(a.id, r.id) : null;
      const pending = s ? (await one<{ n: number }>("SELECT COUNT(*) n FROM answer_results WHERE submission_id=? AND final_marks IS NULL", [s.id]))!.n : 0;
      return { student_id: r.id, name: r.name, class_id: r.class_id, submission: s ? { ...s, pending } : null, writing: ws, work: workState(live) ?? null };
    });
}

async function studentSubmission(s: any, a: any) {
  const released = s.status === "released";
  const out: any = {
    id: s.id, attempt: s.attempt, status: s.status, submitted_at: s.submitted_at, is_late: !!s.is_late, auto_submitted: !!s.auto_submitted, submit_reason: s.submit_reason,
    word_count: s.word_count, text_html: s.text_html, answers: parseJson(s.answers_json, {}), file: s.file_id ? { id: s.file_id, name: (await fileRow(s.file_id))?.original_name } : null,
    activity: partScores(s).activity_auto ? { score: partScores(s).activity_auto!.score, max: partScores(s).activity_auto!.max } : null,
    take_back: s.submitted_at ? await takeBackBlock(s, a) : null,
    released_at: s.released_at, score: released ? s.score : null, max_score: released ? s.max_score : null, penalty_pct: released ? s.penalty_pct : null, feedback: released || s.status === "returned" ? s.feedback : null,
  };
  if (released) {
    out.results = (await all<any>(`SELECT ar.item_id, ar.student_answer, ar.final_marks, ar.final_result, ar.feedback, k.label, k.prompt, k.marks, k.answer, k.alternatives_json, k.explanation, k.unit, k.image_file_id, k.qtype, k.case_sensitive FROM answer_results ar JOIN key_items k ON k.id=ar.item_id
      WHERE ar.submission_id=? ORDER BY k.position`, [s.id])).map(({ qtype, case_sensitive, ...r }) => {
      // A word answer given marks despite a small spelling slip: show the right spelling (it's the student's own answer, so this is safe even with answers hidden).
      const spelling = qtype === "short" && ["correct", "partial"].includes(r.final_result) ? spellingSlip(r.student_answer, [r.answer, ...parseJson<string[]>(r.alternatives_json, [])], !!Number(case_sensitive), r.prompt) : null;
      return { ...r, answer: a.show_answers ? r.answer : null, alternatives_json: undefined, explanation: a.show_answers ? r.explanation : null, ...(spelling ? { spelling } : {}) };
    });
    out.rubric_scores = parseJson(s.rubric_scores_json, null);
    if (a.kind === "mixed") out.parts = (await partMarks(a, s)).map(({ type, score, max }) => ({ type, score, max }));
  }
  if (released || s.status === "returned") out.comments = await all<any>("SELECT c.id, c.quote, c.body, c.created_at, u.name author FROM submission_comments c JOIN users u ON u.id=c.author_id WHERE c.submission_id=? ORDER BY c.created_at", [s.id]);
  return out;
}

// ───────────────────────── student: answers & files
/** Why a handed-in attempt can't be taken back to edit, or "" when it can. */
async function takeBackBlock(s: any, a: any): Promise<string> {
  if (!["processing", "submitted", "needs_review", "ready"].includes(s.status)) return s.status === "released" ? "Your marks are out." : "This can't be changed now.";
  if (s.auto_submitted) return "This was handed in automatically when the time ran out.";
  if (a.kind === "essay" && await one("SELECT 1 FROM writing_sessions WHERE submission_id=?", [s.id])) return "Timed writing can't be reopened.";
  if (await isTimedAttempt(s.id)) return "Timed homework can't be reopened.";
  if (!["questions", "file", "essay", "mixed"].includes(a.kind)) return "This can't be changed now.";
  if (a.status !== "published") return "This assignment is closed.";
  const now = new Date();
  if (new Date(a.due_at) < now && (!a.allow_late || (a.late_cutoff_at && new Date(a.late_cutoff_at) < now))) return "The deadline has passed.";
  if (s.feedback || s.marked_by || (s.score !== null && s.score !== undefined)) return "Your teacher has started marking it.";
  if (await one("SELECT 1 FROM answer_results WHERE submission_id=? AND reviewed_by IS NOT NULL", [s.id])) return "Your teacher has started marking it.";
  if (await one("SELECT 1 FROM submission_comments WHERE submission_id=?", [s.id])) return "Your teacher has started marking it.";
  return "";
}

/** Take a hand-in back to edit. Allowed until the teacher starts marking, and only while hand-ins are still open. */
assignments.post("/submissions/:id/take-back", student, h(async (req) => {
  const s0 = await one<any>("SELECT * FROM submissions WHERE id=? AND student_id=?", [req.params.id, req.user!.id]);
  if (!s0) throw notFound("Submission not found.");
  const a = await assignmentFor(req.user!, s0.assignment_id);
  await tx(async () => {
    await lock(`sub:${s0.id}`);
    const s = (await one<any>("SELECT * FROM submissions WHERE id=?", [s0.id]))!;
    const newer = await one("SELECT 1 FROM submissions WHERE assignment_id=? AND student_id=? AND attempt>?", [a.id, s.student_id, s.attempt]);
    const why = newer ? "Only your latest attempt can be taken back." : await takeBackBlock(s, a);
    if (why) throw badRequest(why);
    await run("DELETE FROM answer_results WHERE submission_id=?", [s.id]);
    await run(`UPDATE submissions SET status='draft', submitted_at=NULL, is_late=0, submit_reason=NULL, score=NULL, extracted_text=NULL, extraction_note=NULL,
      ai_suggestion_json=NULL, updated_at=? WHERE id=?`, [nowIso(), s.id]);
  });
  await audit(req, "submission.take_back", "submission", s0.id, { assignment: a.id });
  return { ok: true };
}));

const cleanEssay = (raw: string) => { const html = sanitizeHtml(raw).slice(0, 400_000), text = htmlToText(html); return { html, text, words: words(text) }; };
assignments.put("/assignments/:id/draft", student, h(async (req) => {
  const u = req.user!, a = await assignmentFor(u, req.params.id);
  const b = parse(z.object({ answers: z.record(z.string(), z.union([z.string().max(5000), z.array(z.string().max(500))])).optional(), html: z.string().max(600_000).optional() }), req.body);
  await mustBeOpen(a, u.id);
  const e = b.html !== undefined ? cleanEssay(b.html) : null;
  return await tx(async () => {
    const d = await openDraft(a, u.id), now = nowIso();
    await run("UPDATE submissions SET answers_json=COALESCE(?, answers_json), text_html=COALESCE(?, text_html), text_plain=COALESCE(?, text_plain), word_count=COALESCE(?, word_count), updated_at=? WHERE id=?",
      [b.answers ? JSON.stringify(b.answers) : null, e?.html ?? null, e?.text ?? null, e?.words ?? null, now, d.id]);
    return { id: d.id, saved_at: now };
  });
}));

const fileTypes = (essayOnly: boolean): Parameters<typeof storeFile>[4] => (essayOnly ? ["pdf", "docx", "doc", "txt"] : ["pdf", "docx", "doc", "png", "jpg", "webp", "txt"]);
const takesFile = (a: any) => hasPart(a, "file") || (a.kind === "questions" && parseJson<string[]>(a.submission_modes_json, ["online"]).includes("upload"));
/** Keep a file with the draft, so it's handed in even if the time runs out before the student presses Hand in. */
assignments.post("/assignments/:id/draft-file", student, upload.single("file"), h(async (req) => {
  const u = req.user!, a = await assignmentFor(u, req.params.id);
  if (!takesFile(a)) throw badRequest("File uploads aren't accepted for this assignment.");
  if (!req.file) throw badRequest("Attach your file to submit.");
  await mustBeOpen(a, u.id);
  const f = await storeFile(req.file.buffer, req.file.originalname, u.id, "submission", fileTypes(false));
  await tx(async () => { const d = await openDraft(a, u.id); await run("UPDATE submissions SET file_id=?, updated_at=? WHERE id=?", [f.id, nowIso(), d.id]); });
  return { id: f.id, name: req.file.originalname };
}));
assignments.delete("/assignments/:id/draft-file", student, h(async (req) => {
  const u = req.user!, a = await assignmentFor(u, req.params.id);
  await mustBeOpen(a, u.id);
  await run("UPDATE submissions SET file_id=NULL, updated_at=? WHERE assignment_id=? AND student_id=? AND status='draft'", [nowIso(), a.id, u.id]);
  return { ok: true };
}));

// ───────────────────────── timed homework
assignments.post("/assignments/:id/start", student, h(async (req) => {
  const u = req.user!, a = await assignmentFor(u, req.params.id);
  await liveWork(a.id, u.id); // hands in an attempt that has run out
  return await startWork(a, u.id);
}));
/** The clock as the server sees it: picks up extra time, and hands the work in when the time is over. */
assignments.get("/assignments/:id/work", student, h(async (req) => {
  const u = req.user!, a = await assignmentFor(u, req.params.id);
  const w = await liveWork(a.id, u.id);
  if (w && Date.now() >= new Date(w.deadline_at).getTime() && req.query.done === "1") { await timeUp(w.id); return { work: null }; } // the student's screen has sent its last save
  return { work: workState(w) ?? null };
}));
assignments.post("/work/:id/extend", staff, h(async (req) => {
  const w = await one<any>("SELECT assignment_id FROM work_sessions WHERE id=?", [req.params.id]);
  if (!w) throw notFound();
  await assignmentFor(req.user!, w.assignment_id);
  const b = parse(z.object({ minutes: z.number().int().min(1).max(240), reason: z.string().trim().min(3).max(300) }), req.body);
  return await extendWork(req.params.id, b.minutes, b.reason, req);
}));

/** Every question needs an answer before handing in. Returns the answers to known questions only. */
async function fullAnswers(a: any, given: Record<string, unknown>) {
  const items = await keyItems(a.answer_key_id);
  const filled = (v: unknown) => (Array.isArray(v) ? v.some((x) => String(x ?? "").trim()) : String(v ?? "").trim() !== "");
  const unanswered = items.filter((i) => !filled(given[i.label])).map((i) => i.label);
  if (unanswered.length) throw badRequest(`Answer every question before handing in. Still blank: ${unanswered.length > 8 ? `${unanswered.slice(0, 8).join(", ")} and ${unanswered.length - 8} more` : unanswered.join(", ")}.`, { unanswered });
  return Object.fromEntries(Object.entries(given).filter(([k]) => items.some((i) => i.label === k)));
}

assignments.post("/assignments/:id/submit", student, upload.single("file"), h(async (req) => {
  const u = req.user!;
  const a = await assignmentFor(u, req.params.id);
  if (a.kind === "activity") throw badRequest("Complete the activity to hand this in.");
  if (a.kind === "offline") throw badRequest("This work is handed in on paper in class.");
  await mustBeOpen(a, u.id);
  const modes: string[] = a.kind === "essay" ? essayCfg(a).formats ?? ["online"] : parseJson(a.submission_modes_json, ["online"]);
  const draft = await one<any>("SELECT * FROM submissions WHERE assignment_id=? AND student_id=? AND status='draft' ORDER BY attempt DESC LIMIT 1", [a.id, u.id]);
  const given = () => parse(z.object({ answers: z.record(z.string(), z.any()) }), typeof req.body.answers === "string" ? { answers: JSON.parse(req.body.answers) } : req.body).answers;
  let answers: Record<string, unknown> = {};
  let fileId: string | null = null, html: ReturnType<typeof cleanEssay> | null = null;
  if (a.kind === "mixed") {
    // Every part has to be done. The file and the activity were saved with the draft as the student did them.
    if (hasPart(a, "questions")) answers = await fullAnswers(a, given());
    if (hasPart(a, "essay")) {
      html = cleanEssay(parse(z.object({ html: z.string().max(600_000) }), req.body).html);
      const max = essayCfg(a).max_words;
      if (!html.words) throw badRequest("Write something before submitting.");
      if (max && html.words > max) throw badRequest(`Your essay is ${html.words} words; the maximum is ${max}. Please trim it before submitting.`);
    }
    if (hasPart(a, "file") && !draft?.file_id) throw badRequest("Attach your file to submit.");
    if (hasPart(a, "activity") && !partScores(draft).activity_auto) throw badRequest("Finish the activity before handing in.");
    fileId = draft?.file_id ?? null;
  } else if (req.file) {
    if (!modes.includes("upload") && a.kind !== "file") throw badRequest("File uploads aren't accepted for this assignment.");
    fileId = (await storeFile(req.file.buffer, req.file.originalname, u.id, "submission", fileTypes(a.kind === "essay"))).id;
  } else if (req.body?.keep_file) {
    if (!draft?.file_id) throw badRequest("Attach your file to submit.");
    fileId = draft.file_id;
  } else if (a.kind === "file") throw badRequest("Attach your file to submit.");
  else if (a.kind === "essay") {
    if (!modes.includes("online") && !req.file) throw badRequest("Upload your essay file.");
    throw badRequest("Use the writing page to submit online essays.");
  } else answers = await fullAnswers(a, given()); // a photo or PDF upload can't be checked for blanks, so it skips this
  const r = await handIn(a, u.id, { answers, fileId, html });
  if (!r) throw conflict("This work has already been submitted.");
  await audit(req, "submission.create", "submission", r.id, { assignment: a.id, late: r.late, file: !!fileId });
  return r;
}));

// ───────────────────────── timed writing
assignments.post("/assignments/:id/writing", student, h(async (req) => {
  const a = await assignmentFor(req.user!, req.params.id);
  if (a.kind !== "essay") throw badRequest("This isn't a writing assignment.");
  const existing = await one<any>("SELECT id FROM writing_sessions WHERE assignment_id=? AND student_id=? AND status!='submitted'", [a.id, req.user!.id]);
  if (!existing) { const c = await canSubmit(a, req.user!.id); if (!c.ok) throw badRequest(c.reason!); }
  if (!(essayCfg(a).formats ?? ["online"]).includes("online")) throw badRequest("This essay must be uploaded as a file.");
  return sessionState(await startSession(a, req.user!.id));
}));
const wsFor = async (req: any) => {
  const ws = await getSession(req.params.id);
  if (!ws) throw notFound("Writing session not found.");
  if (req.user.role === "student" ? ws.student_id !== req.user.id : !await canViewStudent(req.user, ws.student_id)) throw notFound("Writing session not found.");
  return ws;
};
assignments.get("/writing/:id", h(async (req) => sessionState(await wsFor(req))));
assignments.put("/writing/:id", student, h(async (req) => {
  const b = parse(z.object({ html: z.string().max(600_000), version: z.number().int().min(0) }), req.body);
  return await saveDraft(req.params.id, req.user!.id, b.html, b.version);
}));
assignments.post("/writing/:id/pause", student, h(async (req) => await setPaused(req.params.id, req.user!.id, true)));
assignments.post("/writing/:id/resume", student, h(async (req) => await setPaused(req.params.id, req.user!.id, false)));
assignments.post("/writing/:id/submit", student, h(async (req) => {
  const b = parse(z.object({ html: z.string().max(600_000).optional(), version: z.number().int().optional() }), req.body);
  const ws = await wsFor(req);
  const a = await one<any>("SELECT * FROM assignments WHERE id=?", [ws.assignment_id]);
  const cfg = essayCfg(a);
  const html = b.html !== undefined ? b.html : ws.html;
  const wc = words(htmlToText(sanitizeHtml(html)));
  if (!wc) throw badRequest("Write something before submitting.");
  if (cfg.max_words && wc > cfg.max_words) throw badRequest(`Your essay is ${wc} words; the maximum is ${cfg.max_words}. Please trim it before submitting.`);
  const sub = await submitSession(ws.id, { html: b.html, baseVersion: b.version, studentId: req.user!.id });
  return { submission_id: sub.id, state: sessionState(await getSession(ws.id)), under_min: cfg.min_words ? wc < cfg.min_words : false };
}));
assignments.post("/writing/:id/extend", staff, h(async (req) => {
  const ws = await wsFor(req);
  const a = await assignmentFor(req.user!, ws.assignment_id);
  if (!a) throw forbidden();
  const b = parse(z.object({ minutes: z.number().int().min(1).max(240), reason: z.string().trim().min(3).max(300) }), req.body);
  return await extendSession(ws.id, b.minutes, b.reason, req);
}));
assignments.get("/writing/:id/snapshots", staff, h(async (req) => {
  const ws = await wsFor(req);
  return await all("SELECT version, word_count, saved_at, html FROM writing_snapshots WHERE session_id=? ORDER BY version", [ws.id]);
}));

// ───────────────────────── marking (staff)
async function subFor(req: any) {
  const s = await one<any>("SELECT * FROM submissions WHERE id=?", [req.params.id]);
  if (!s) throw notFound("Submission not found.");
  const a = await assignmentFor(req.user, s.assignment_id);
  if (req.user.role === "student" && s.student_id !== req.user.id) throw notFound("Submission not found.");
  return { s, a };
}

assignments.get("/submissions/:id", h(async (req) => {
  const { s, a } = await subFor(req);
  if (req.user!.role === "student") return await studentSubmission(s, a);
  const studentRow = await one<any>("SELECT u.id, u.name, sp.guardian_email IS NOT NULL AND sp.guardian_email <> '' has_guardian_email FROM users u LEFT JOIN student_profiles sp ON sp.user_id=u.id WHERE u.id=?", [s.student_id]);
  const results = (await all<any>(`SELECT ar.*, k.label, k.prompt, k.qtype, k.marks max, k.answer expected, k.alternatives_json, k.unit, k.explanation, k.rubric, k.manual_only, k.options_json, u.name reviewer
    FROM answer_results ar JOIN key_items k ON k.id=ar.item_id LEFT JOIN users u ON u.id=ar.reviewed_by WHERE ar.submission_id=? ORDER BY k.position`, [s.id]))
    .map((r) => ({ ...r, alternatives: parseJson(r.alternatives_json, []), ai: parseJson(r.ai_json, null), coverage: !r.ai_json && ["subjective", "uncertain", "manual"].includes(r.suggested) ? rubricCoverage(r.rubric ?? r.expected, r.student_answer) : null }));
  const ws = a.kind === "essay" ? await one<any>("SELECT id, started_at, submitted_at, time_limit_sec, extension_sec, paused_total_sec, auto_submitted FROM writing_sessions WHERE submission_id=?", [s.id]) : null;
  const rubric = a.rubric_id ? JSON.parse((await one<any>("SELECT criteria_json FROM rubrics WHERE id=?", [a.rubric_id]))!.criteria_json) : null;
  const totals = a.answer_key_id && a.kind !== "essay" ? await rawScore(s.id) : null;
  const work = await one<any>("SELECT * FROM work_sessions WHERE submission_id=?", [s.id]);
  // What the student answered in the activity this homework uses.
  let activity: any = null;
  if (a.activity_id && hasPart(a, "activity")) {
    const x = await one<any>("SELECT id, type, content_json FROM activities WHERE id=?", [a.activity_id]), tried = partScores(s).activity_auto?.attempt_id;
    const at = tried ? await one<any>("SELECT answers_json, results_json FROM activity_attempts WHERE id=?", [tried]) : null;
    const given = a.kind === "activity" ? parseJson<any>(s.answers_json, null) : parseJson<any>(at?.answers_json, null);
    if (x && given) activity = { id: x.id, rows: answerSheet(x.type, parseJson<any>(x.content_json, { items: [] }), given, at ? parseJson<any>(at.results_json, {}).results : undefined) };
  }
  const siblings = await all<any>(`SELECT s.id, u.name, s.status FROM submissions s JOIN users u ON u.id=s.student_id WHERE s.assignment_id=? AND s.submitted_at IS NOT NULL
    AND s.attempt=(SELECT MAX(attempt) FROM submissions x WHERE x.assignment_id=s.assignment_id AND x.student_id=s.student_id) ORDER BY u.name`, [a.id]);
  return {
    ...s, answers: parseJson(s.answers_json, {}), rubric_scores: parseJson(s.rubric_scores_json, null), ai_suggestion: parseJson(s.ai_suggestion_json, null),
    student: studentRow, assignment: { id: a.id, title: a.title, kind: a.kind, due_at: a.due_at, late_penalty_pct: a.late_penalty_pct, show_answers: a.show_answers, essay: hasPart(a, "essay") ? essayCfg(a) : null, course_id: a.course_id },
    file: s.file_id ? { id: s.file_id, name: (await fileRow(s.file_id))?.original_name, ext: (await fileRow(s.file_id))?.ext } : null, results, rubric, writing: ws, activity, parts: a.kind === "mixed" ? await partMarks(a, s) : null,
    time_taken_sec: work?.submitted_at ? Math.round((new Date(work.submitted_at).getTime() - new Date(work.started_at).getTime()) / 1000) : ws?.submitted_at ? Math.round((new Date(ws.submitted_at).getTime() - new Date(ws.started_at).getTime()) / 1000) - (ws.paused_total_sec ?? 0) : null,
    totals, history: await all<any>("SELECT h.*, u.name by_name FROM mark_history h JOIN users u ON u.id=h.changed_by WHERE h.submission_id=? ORDER BY h.created_at DESC", [s.id]),
    comments: await all<any>("SELECT c.*, u.name author FROM submission_comments c JOIN users u ON u.id=c.author_id WHERE c.submission_id=? ORDER BY c.created_at", [s.id]),
    attempts: await all<any>("SELECT id, attempt, status, submitted_at, score FROM submissions WHERE assignment_id=? AND student_id=? ORDER BY attempt", [a.id, s.student_id]),
    navigation: siblings, ai_configured: !!s.ai_suggestion_json || results.some((r) => r.ai), email_configured: emailConfigured(),
  };
}));

assignments.patch("/answer-results/:id", staff, h(async (req) => {
  const r = await one<any>("SELECT * FROM answer_results WHERE id=?", [req.params.id]);
  if (!r) throw notFound();
  const s = (await one<any>("SELECT * FROM submissions WHERE id=?", [r.submission_id]))!;
  await assignmentFor(req.user!, s.assignment_id);
  const b = parse(z.object({ marks: z.number().min(0), feedback: z.string().max(2000).nullable().optional(), reason: z.string().max(300).optional() }), req.body);
  if (s.status === "released" && !b.reason) throw badRequest("This grade has been released. Give a reason for changing it.");
  await reviewAnswer(r.id, req.user!.id, b.marks, b.feedback ?? r.feedback ?? null, b.reason);
  if (s.status === "released") { await run("UPDATE submissions SET status='ready' WHERE id=?", [s.id]); await audit(req, "grade.change_after_release", "submission", s.id, { item: r.item_id, marks: b.marks, reason: b.reason }); }
  return { ok: true, totals: await rawScore(s.id), status: (await one<any>("SELECT status FROM submissions WHERE id=?", [s.id]))!.status };
}));

/** Accept the engine's suggested marks for confidently-marked answers only. Uncertain answers are never bulk-accepted. */
assignments.post("/submissions/:id/accept-suggested", staff, h(async (req) => {
  const { s } = await subFor(req);
  let n = 0;
  await tx(async () => {
    for (const r of await all<any>("SELECT * FROM answer_results WHERE submission_id=? AND final_marks IS NULL AND suggested IN ('correct','incorrect','partial','blank') AND suggested_marks IS NOT NULL", [s.id])) {
      await reviewAnswer(r.id, req.user!.id, r.suggested_marks, r.feedback, "Accepted suggestion"); n++;
    }
  });
  return { accepted: n, totals: await rawScore(s.id) };
}));

assignments.patch("/submissions/:id/grade", staff, h(async (req) => {
  const { s, a } = await subFor(req);
  const b = parse(z.object({ score: z.number().min(0).optional(), rubric_scores: z.record(z.string(), z.number().min(0)).optional(), part_scores: z.object({ essay: z.number().min(0), file: z.number().min(0), activity: z.number().min(0) }).partial().optional(), feedback: z.string().max(10_000).nullable().optional(), reason: z.string().max(300).optional() }), req.body);
  let score = b.score;
  if (b.rubric_scores) {
    const crit: any[] = a.rubric_id ? JSON.parse((await one<any>("SELECT criteria_json FROM rubrics WHERE id=?", [a.rubric_id]))!.criteria_json) : [];
    for (const c of crit) if ((b.rubric_scores[c.id] ?? 0) > c.max) throw badRequest(`${c.label} can't be more than ${c.max}.`);
    score = crit.reduce((t, c) => t + (b.rubric_scores![c.id] ?? 0), 0);
  }
  if (a.kind === "mixed") {
    const old = partScores(s), given = { ...b.part_scores, ...(score !== undefined && b.rubric_scores ? { essay: score } : {}) };
    if (!Object.keys(given).length) throw badRequest("Give each part its own mark.");
    for (const p of partsOf(a)) if (p.type !== "questions" && given[p.type] !== undefined && given[p.type]! > await partMax(a, p, old)) throw badRequest(`The score can't be more than ${await partMax(a, p, old)}.`);
    for (const k of Object.keys(given)) if (!hasPart(a, k as any)) throw badRequest("That part isn't in this homework.");
    const changed = (["essay", "file", "activity"] as const).filter((k) => given[k] !== undefined && given[k] !== old[k]);
    if (s.status === "released" && changed.length && !b.reason) throw badRequest("This grade has been released. Give a reason for changing it.");
    await tx(async () => {
      for (const k of changed) await insert("mark_history", { id: uid("mh_"), submission_id: s.id, item_id: null, old_value: old[k] === undefined ? null : String(old[k]), new_value: String(given[k]), changed_by: req.user!.id, reason: [`${k[0].toUpperCase()}${k.slice(1)} part`, b.reason].filter(Boolean).join(": "), created_at: nowIso() });
      await run("UPDATE submissions SET part_scores_json=?, rubric_scores_json=COALESCE(?, rubric_scores_json), feedback=COALESCE(?, feedback), marked_by=?, status=CASE WHEN status='released' THEN 'ready' ELSE status END, updated_at=? WHERE id=?",
        [JSON.stringify({ ...old, ...given }), b.rubric_scores ? JSON.stringify(b.rubric_scores) : null, b.feedback ?? null, req.user!.id, nowIso(), s.id]);
      await refreshSubmissionStatus(s.id);
    });
    if (s.status === "released") await audit(req, "grade.change_after_release", "submission", s.id, { parts: given, reason: b.reason });
    return { ok: true };
  }
  const max = await maxMarksFor(a) || s.max_score;
  if (score !== undefined && max && score > max) throw badRequest(`The score can't be more than ${max}.`);
  if (s.status === "released" && score !== undefined && score !== s.score && !b.reason) throw badRequest("This grade has been released. Give a reason for changing it.");
  await tx(async () => {
    if (score !== undefined && score !== s.score) await insert("mark_history", { id: uid("mh_"), submission_id: s.id, item_id: null, old_value: s.score === null ? null : String(s.score), new_value: String(score), changed_by: req.user!.id, reason: b.reason ?? null, created_at: nowIso() });
    await run("UPDATE submissions SET score=COALESCE(?, score), max_score=?, rubric_scores_json=COALESCE(?, rubric_scores_json), feedback=COALESCE(?, feedback), marked_by=?, status=CASE WHEN status IN ('needs_review','submitted','processing','released') THEN 'ready' ELSE status END, updated_at=? WHERE id=?",
      [score ?? null, max, b.rubric_scores ? JSON.stringify(b.rubric_scores) : null, b.feedback ?? null, req.user!.id, nowIso(), s.id]);
  });
  if (s.status === "released") await audit(req, "grade.change_after_release", "submission", s.id, { score, reason: b.reason });
  return { ok: true };
}));
assignments.patch("/submissions/:id/feedback", staff, h(async (req) => {
  const { s } = await subFor(req);
  const b = parse(z.object({ feedback: z.string().max(10_000) }), req.body);
  await run("UPDATE submissions SET feedback=?, updated_at=? WHERE id=?", [b.feedback, nowIso(), s.id]);
  return { ok: true };
}));

assignments.post("/submissions/:id/release", staff, h(async (req) => {
  const { s } = await subFor(req);
  if (s.status === "released") return { ok: true };
  if (!["ready", "needs_review"].includes(s.status)) throw badRequest("This submission isn't ready to release.");
  try { const r = await releaseSubmission(s.id, req.user!.id); await audit(req, "grade.release", "submission", s.id, r); return r; }
  catch (e: any) { throw badRequest(e.message); }
}));
assignments.post("/submissions/:id/return", staff, h(async (req) => {
  const { s, a } = await subFor(req);
  const b = parse(z.object({ message: z.string().trim().min(3).max(2000) }), req.body);
  await run("UPDATE submissions SET status='returned', feedback=?, updated_at=? WHERE id=?", [b.message, nowIso(), s.id]);
  await notifyAndEmail(s.student_id, "homework", `Please revise: ${a.title}`, b.message, `/homework/${a.id}`);
  await audit(req, "submission.return", "submission", s.id);
  return { ok: true };
}));
assignments.post("/submissions/:id/reprocess", staff, h(async (req) => {
  const { s } = await subFor(req);
  if (s.status === "released") throw badRequest("Released submissions can't be re-marked automatically.");
  await queueSubmission(s.id);
  return { ok: true };
}));
assignments.post("/submissions/:id/comments", staff, h(async (req) => {
  const { s } = await subFor(req);
  const b = parse(z.object({ quote: z.string().max(1000).nullable().optional(), body: z.string().trim().min(1).max(2000) }), req.body);
  const id = uid("cm_");
  await insert("submission_comments", { id, submission_id: s.id, author_id: req.user!.id, quote: b.quote ?? null, body: b.body, created_at: nowIso() });
  return { id };
}));
assignments.delete("/submissions/:id/comments/:cid", staff, h(async (req) => {
  const { s } = await subFor(req);
  await run("DELETE FROM submission_comments WHERE id=? AND submission_id=?", [req.params.cid, s.id]);
  return { ok: true };
}));

// Bulk operations across an assignment.
assignments.post("/assignments/:id/bulk", staff, h(async (req) => {
  const a = await assignmentFor(req.user!, req.params.id);
  const b = parse(z.object({ action: z.enum(["release_ready", "accept_confident", "remind_missing"]), submission_ids: z.array(z.string()).optional() }), req.body);
  const latest = (await all<any>(`SELECT s.* FROM submissions s WHERE s.assignment_id=? AND s.attempt=(SELECT MAX(attempt) FROM submissions x WHERE x.assignment_id=s.assignment_id AND x.student_id=s.student_id)`, [a.id]))
    .filter((s) => !b.submission_ids || b.submission_ids.includes(s.id));
  if (b.action === "release_ready") {
    const done: string[] = [], skipped: string[] = [];
    for (const s of latest.filter((x) => x.status === "ready")) { try { await releaseSubmission(s.id, req.user!.id); done.push(s.id); } catch { skipped.push(s.id); } }
    await audit(req, "grade.bulk_release", "assignment", a.id, { released: done.length });
    return { released: done.length, skipped: skipped.length, waiting: latest.filter((x) => x.status === "needs_review").length };
  }
  if (b.action === "accept_confident") {
    let n = 0;
    await tx(async () => {
      for (const s of latest.filter((x) => x.status === "needs_review"))
        for (const r of await all<any>("SELECT * FROM answer_results WHERE submission_id=? AND final_marks IS NULL AND suggested IN ('correct','incorrect','partial','blank') AND suggested_marks IS NOT NULL", [s.id])) { await reviewAnswer(r.id, req.user!.id, r.suggested_marks, r.feedback, "Bulk accepted suggestion"); n++; }
    });
    return { accepted: n };
  }
  const missing = await notHandedIn(a.id);
  const text = reminderText(a);
  for (const m of missing) await notifyAndEmail(m.id, "reminder", `Reminder: ${a.title}`, text, `/homework/${a.id}`, `remind:${a.id}:${nowIso().slice(0, 13)}`);
  return { reminded: missing.length };
}));

// Paper / in-class work: teacher records scores directly.
assignments.post("/assignments/:id/offline-scores", staff, h(async (req) => {
  const a = await assignmentFor(req.user!, req.params.id);
  if (a.kind !== "offline") throw badRequest("Only offline assignments take direct scores.");
  const b = parse(z.object({ scores: z.array(z.object({ student_id: z.string(), score: z.number().min(0).nullable(), feedback: z.string().max(2000).nullable().optional() })) }), req.body);
  const rec = new Set((await recipientsOf(a.id)).map((r) => r.id));
  await tx(async () => {
    for (const r of b.scores) {
      if (!rec.has(r.student_id)) throw badRequest("A student in this list didn't receive this assignment.");
      if (r.score !== null && r.score > a.max_marks) throw badRequest(`Scores can't be more than ${a.max_marks}.`);
      const ex = await one<any>("SELECT * FROM submissions WHERE assignment_id=? AND student_id=?", [a.id, r.student_id]);
      if (r.score === null) continue;
      if (ex) {
        if (ex.score !== r.score) await insert("mark_history", { id: uid("mh_"), submission_id: ex.id, item_id: null, old_value: ex.score === null ? null : String(ex.score), new_value: String(r.score), changed_by: req.user!.id, reason: "Offline score", created_at: nowIso() });
        await run("UPDATE submissions SET score=?, feedback=COALESCE(?, feedback), status=CASE WHEN status='released' THEN status ELSE 'ready' END, updated_at=? WHERE id=?", [r.score, r.feedback ?? null, nowIso(), ex.id]);
      } else await insert("submissions", { id: uid("sub_"), assignment_id: a.id, student_id: r.student_id, status: "ready", submitted_at: nowIso(), score: r.score, max_score: a.max_marks, feedback: r.feedback ?? null, marked_by: req.user!.id, submit_reason: "Recorded by teacher", created_at: nowIso(), updated_at: nowIso() });
    }
  });
  return { ok: true };
}));

// Question-level analytics: where did the class struggle?
assignments.get("/assignments/:id/analytics", staff, h(async (req) => {
  const a = await assignmentFor(req.user!, req.params.id);
  const items = a.answer_key_id ? await mapAsync((await all<any>(`SELECT k.id, k.label, k.prompt, k.marks, COUNT(ar.id) answered, AVG(ar.final_marks * 1.0 / NULLIF(k.marks,0)) avg,
    SUM(CASE WHEN ar.final_result='correct' THEN 1 ELSE 0 END) correct, SUM(CASE WHEN ar.final_marks IS NULL THEN 1 ELSE 0 END) pending
    FROM key_items k LEFT JOIN answer_results ar ON ar.item_id=k.id WHERE k.answer_key_id=? GROUP BY k.id ORDER BY k.position`, [a.answer_key_id])), async (r) => {
        const wrong = await all<any>(`SELECT MIN(ar.student_answer) a, COUNT(*) n FROM answer_results ar WHERE ar.item_id=? AND ar.final_result IN ('incorrect','partial') AND ar.student_answer IS NOT NULL GROUP BY lower(trim(ar.student_answer)) ORDER BY n DESC LIMIT 3`, [r.id]);
        return { ...r, avg: r.avg === null ? null : Math.round(r.avg * 100), common_wrong: wrong };
      }) : [];
  const scores = (await all<any>("SELECT score * 100.0 / NULLIF(max_score,0) p FROM submissions WHERE assignment_id=? AND status='released'", [a.id])).map((r) => r.p).filter((p) => p !== null);
  const bands = [0, 50, 65, 80, 90].map((lo, i, arr) => ({ band: `${lo}–${arr[i + 1] ?? 100}%`, n: scores.filter((p) => p >= lo && p < (arr[i + 1] ?? 101)).length }));
  return { items, average: scores.length ? Math.round(scores.reduce((x, y) => x + y, 0) / scores.length) : null, released: scores.length, bands };
}));

assignments.get("/assignments/:id/export.csv", staff, h(async (req, res) => {
  const a = await assignmentFor(req.user!, req.params.id);
  const items = a.answer_key_id ? await keyItems(a.answer_key_id) : [];
  const rows = await studentTable(a), extra = a.kind === "mixed" ? partsOf(a).filter((p) => p.type !== "questions") : [];
  const esc = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s; };
  const head = ["Student", "Status", "Submitted", "Late", "Score", "Max", ...items.map((i) => `Q${i.label}`), ...extra.map((p) => p.type[0].toUpperCase() + p.type.slice(1))];
  const lines = [head.map(esc).join(",")];
  for (const r of rows) {
    const per = r.submission ? Object.fromEntries((await all<any>("SELECT item_id, final_marks FROM answer_results WHERE submission_id=?", [r.submission.id])).map((x) => [x.item_id, x.final_marks])) : {};
    const ps: any = extra.length && r.submission ? partScores(await one("SELECT part_scores_json FROM submissions WHERE id=?", [r.submission.id])) : {};
    lines.push([r.name, r.submission?.status ?? "not submitted", r.submission?.submitted_at ?? "", r.submission?.is_late ? "yes" : "", r.submission?.score ?? "", r.submission?.max_score ?? a.max_marks, ...items.map((i) => per[i.id] ?? ""), ...extra.map((p) => ps[p.type] ?? "")].map(esc).join(","));
  }
  await audit(req, "export.assignment_csv", "assignment", a.id);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${a.title.replace(/[^\w\- ]+/g, "")}.csv"`);
  res.send("﻿" + lines.join("\n"));
}));

// Email a guardian about a student's work (logged; sent only when SMTP is configured).
assignments.post("/submissions/:id/email-guardian", staff, h(async (req) => {
  const { s, a } = await subFor(req);
  const g = await one<any>("SELECT guardian_email, guardian_name FROM student_profiles WHERE user_id=?", [s.student_id]);
  if (!g?.guardian_email) throw badRequest("No guardian email is on file for this student.");
  const b = parse(z.object({ message: z.string().trim().min(5).max(4000) }), req.body);
  const r = await sendEmail(g.guardian_email, `About ${a.title}`, b.message, `submission:${s.id}`, req.user!.id);
  await audit(req, "guardian.email", "submission", s.id, { status: r.status });
  return r;
}));
export { HttpError, conflict };

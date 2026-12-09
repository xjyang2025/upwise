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
import { keyItems, queueSubmission, reviewAnswer, releaseSubmission, refreshSubmissionStatus, rawScore, rubricCoverage } from "../services/marking/service.js";
import { notify, notifyHandIn, sendEmail } from "../services/notify.js";
import { grant, touchStreak, bump, checkAchievements } from "../services/rewards.js";
import { getSettings } from "../lib/settings.js";
import { essayCfg, startSession, getSession, saveDraft, setPaused, submitSession, extendSession, sessionState } from "../services/writing.js";

export const assignments = Router();
const staff = requireRole("teacher", "admin");
const student = requireRole("student");

const EssayBody = z.object({
  prompt: z.string().max(10_000).optional(), materials: z.string().max(10_000).optional(), min_words: z.number().int().min(0).max(20_000).nullable().optional(),
  max_words: z.number().int().min(1).max(20_000).nullable().optional(), time_limit_min: z.number().min(1).max(600).nullable().optional(), auto_submit: z.boolean().optional(),
  grace_min: z.number().min(0).max(60).optional(), allow_pause: z.boolean().optional(), allow_resume: z.boolean().optional(),
  formats: z.array(z.enum(["online", "upload"])).min(1).optional(), resubmission: z.enum(["none", "until_due", "on_return"]).optional(),
});
const AsgBody = z.object({
  course_id: z.string(), topic_id: z.string().nullable().optional(), lesson_id: z.string().nullable().optional(), title: z.string().trim().min(1).max(160),
  instructions: z.string().max(10_000).nullable().optional(), kind: z.enum(["questions", "file", "essay", "activity", "offline"]), category: z.enum(["homework", "quiz", "exam", "essay"]).default("homework"),
  answer_key_id: z.string().nullable().optional(), activity_id: z.string().nullable().optional(), rubric_id: z.string().nullable().optional(), max_marks: z.number().min(0).max(1000).optional(),
  available_from: zDate.nullable().optional(), due_at: zDate, allow_late: z.boolean().optional(), late_cutoff_at: zDate.nullable().optional(), late_penalty_pct: z.number().min(0).max(100).optional(),
  max_attempts: z.number().int().min(1).max(10).optional(), show_answers: z.boolean().optional(), submission_modes: z.array(z.enum(["online", "upload"])).min(1).optional(),
  essay: EssayBody.optional(), class_ids: z.array(z.string()).min(1), student_ids: z.array(z.string()).optional(),
  material_ids: z.array(z.string()).max(20).optional(),
});

async function validateRefs(req: any, b: Partial<z.infer<typeof AsgBody>>, courseId: string) {
  const u = req.user;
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
  const { class_ids, student_ids, essay, submission_modes, material_ids, ...rest } = b;
  return { ...rest, ...(essay ? { essay_json: JSON.stringify(essay) } : {}), ...(submission_modes ? { submission_modes_json: JSON.stringify(submission_modes) } : {}) };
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
    return await mapAsync(await filterAsync((await all<any>(`SELECT DISTINCT a.id, a.title, a.kind, a.category, a.due_at, a.available_from, a.allow_late, a.late_cutoff_at, a.max_attempts, a.course_id, a.topic_id, c.name course_name, c.colour, t.title topic_title
      FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id JOIN courses c ON c.id=a.course_id LEFT JOIN topics t ON t.id=a.topic_id
      WHERE ac.class_id IN (${cls.map(() => "?").join(",")}) AND a.status IN ('published','closed') ${q.course_id ? "AND a.course_id=?" : ""} ORDER BY a.due_at`, [...cls, ...(q.course_id ? [q.course_id] : [])])), async (a) => await isRecipient(a.id, u.id)), async (a) => {
            const subs = await all<any>("SELECT id, attempt, status, submitted_at, is_late, score, max_score, released_at FROM submissions WHERE assignment_id=? AND student_id=? ORDER BY attempt DESC", [a.id, u.id]);
            const latest = subs[0];
            const ws = a.kind === "essay" ? await one<any>("SELECT id, status, deadline_at FROM writing_sessions WHERE assignment_id=? AND student_id=? AND status!='submitted'", [a.id, u.id]) : null;
            const state = latest?.status === "released" ? "graded" : latest?.status === "returned" ? "returned" : latest?.submitted_at ? "submitted" : ws ? "in_progress" : new Date(a.due_at) < new Date() ? "overdue" : latest ? "draft" : "todo";
            return { ...a, state, attempts_used: subs.filter((s) => s.submitted_at).length, latest: latest ? { ...latest, score: latest.status === "released" ? latest.score : null } : null, writing: ws };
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
    ...a, essay: parseJson(a.essay_json, null), submission_modes: parseJson(a.submission_modes_json, ["online"]), classes: await all<any>("SELECT k.id, k.name FROM assignment_classes ac JOIN classes k ON k.id=ac.class_id WHERE ac.assignment_id=?", [a.id]),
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
    if (locked.length && await one("SELECT 1 FROM submissions WHERE assignment_id=? AND submitted_at IS NOT NULL", [a.id])) throw badRequest(`Students have already submitted, so ${locked.join(", ")} can't change. Duplicate this assignment instead.`);
  }
  await tx(async () => { await update("assignments", a.id, rowFrom(body)); await setTargets(a.id, body.class_ids, body.student_ids); await setMaterials(a.id, a.course_id, body.material_ids); });
  if (body.due_at && body.due_at !== a.due_at) {
    await audit(req, "assignment.deadline_change", "assignment", a.id, { old: a.due_at, new: body.due_at, reason });
    if (a.status === "published") for (const s of await recipientsOf(a.id)) await notify(s.id, "deadline", `New due date: ${a.title}`, `Now due ${new Date(body.due_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}.`, `/homework/${a.id}`);
  } else await audit(req, "assignment.update", "assignment", a.id, body);
  return { ok: true };
}));

assignments.post("/assignments/:id/publish", staff, h(async (req) => {
  const a = await assignmentFor(req.user!, req.params.id);
  if (a.status === "published") return { ok: true };
  if ((a.kind === "questions" || (a.kind === "file" && a.answer_key_id))) {
    if (!a.answer_key_id) throw badRequest("Attach a confirmed answer key first.");
    const k = await one<any>("SELECT status FROM answer_keys WHERE id=?", [a.answer_key_id]);
    if (k?.status !== "confirmed") throw badRequest("The answer key must be reviewed and confirmed before students can submit.");
  }
  if (a.kind === "activity") {
    const act = await one<any>("SELECT status, content_json FROM activities WHERE id=?", [a.activity_id]);
    if (!act || !["draft", "published"].includes(act.status)) throw badRequest("Choose a reviewed activity for this assignment.");
    if (!parseJson<any>(act.content_json, { items: [] }).items?.length) throw badRequest("The activity has no questions yet. Add some before publishing.");
  }
  if (a.kind === "essay" && !a.rubric_id && !a.max_marks) throw badRequest("Add a rubric or a maximum mark for this essay.");
  if (!(await recipientsOf(a.id)).length) throw badRequest("No students would receive this — check the classes.");
  const max = await maxMarksFor(a);
  await run("UPDATE assignments SET status='published', published_at=?, max_marks=? WHERE id=?", [nowIso(), max, a.id]);
  if (a.kind === "activity") await run("UPDATE activities SET status='published', published_at=COALESCE(published_at, ?) WHERE id=?", [nowIso(), a.activity_id]);
  for (const s of await recipientsOf(a.id)) await notify(s.id, "homework", `New ${a.category}: ${a.title}`, `Due ${new Date(a.due_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`, `/homework/${a.id}`, `asg:${a.id}`);
  await audit(req, "assignment.publish", "assignment", a.id);
  return { ok: true };
}));
assignments.post("/assignments/:id/close", staff, h(async (req) => {
  const a = await assignmentFor(req.user!, req.params.id);
  await run("UPDATE assignments SET status='closed' WHERE id=?", [a.id]);
  await audit(req, "assignment.close", "assignment", a.id);
  return { ok: true };
}));
assignments.post("/assignments/:id/duplicate", staff, h(async (req) => {
  const a = await assignmentFor(req.user!, req.params.id);
  const id = uid("a_");
  await tx(async () => {
    const { id: _i, status, published_at, created_at, created_by, ...rest } = a;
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
    ...a, course, essay: a.kind === "essay" ? essayCfg(a) : null, submission_modes: parseJson(a.submission_modes_json, ["online"]),
    rubric: rubric ? { id: rubric.id, title: rubric.title, criteria: JSON.parse(rubric.criteria_json) } : null,
    activity: a.activity_id ? await one<any>("SELECT id, title, type FROM activities WHERE id=?", [a.activity_id]) : null,
    materials: await attachedMaterials(a.id), server_now: nowIso(),
  };
  if (u.role === "student") {
    if (a.available_from && new Date(a.available_from) > new Date()) return { ...base, questions: [], not_open: true, submissions: [] };
    const subs = await mapAsync((await all<any>("SELECT * FROM submissions WHERE assignment_id=? AND student_id=? ORDER BY attempt DESC", [a.id, u.id])), async (s) => await studentSubmission(s, a));
    const ws = a.kind === "essay" ? await one<any>("SELECT * FROM writing_sessions WHERE assignment_id=? AND student_id=? AND status!='submitted' ORDER BY attempt DESC LIMIT 1", [a.id, u.id]) : null;
    return { ...base, essay_json: undefined, questions: a.answer_key_id && a.kind === "questions" ? await studentQuestions(a.answer_key_id) : [], submissions: subs, writing: ws ? sessionState(await getSession(ws.id)) : null, can_submit: (await canSubmit(a, u.id)).ok, submit_block: (await canSubmit(a, u.id)).reason };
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
    ...rest, course, essay: a.kind === "essay" ? essayCfg(a) : null, submission_modes: parseJson(a.submission_modes_json, ["online"]),
    rubric: rubric ? { id: rubric.id, title: rubric.title, criteria: JSON.parse(rubric.criteria_json) } : null,
    activity: a.activity_id ? await one<any>("SELECT id, title, type FROM activities WHERE id=?", [a.activity_id]) : null,
    materials: await attachedMaterials(a.id),
    questions: a.answer_key_id && a.kind === "questions" ? await studentQuestions(a.answer_key_id) : [], submissions: [], writing: null, can_submit: true, preview: true, server_now: nowIso(),
  };
}));

async function studentTable(a: any) {
  return await mapAsync((await recipientsOf(a.id)), async (r) => {
      const s = await one<any>("SELECT id, attempt, status, submitted_at, is_late, auto_submitted, score, max_score, word_count, released_at FROM submissions WHERE assignment_id=? AND student_id=? ORDER BY attempt DESC LIMIT 1", [a.id, r.id]);
      const ws = a.kind === "essay" ? await one<any>("SELECT id, status, started_at, deadline_at, word_count, last_saved_at, extension_sec FROM writing_sessions WHERE assignment_id=? AND student_id=? AND status!='submitted'", [a.id, r.id]) : null;
      const pending = s ? (await one<{ n: number }>("SELECT COUNT(*) n FROM answer_results WHERE submission_id=? AND final_marks IS NULL", [s.id]))!.n : 0;
      return { student_id: r.id, name: r.name, class_id: r.class_id, submission: s ? { ...s, pending } : null, writing: ws };
    });
}

async function canSubmit(a: any, studentId: string): Promise<{ ok: boolean; reason?: string }> {
  const now = new Date();
  if (a.status !== "published") return { ok: false, reason: "This assignment is closed." };
  if (a.available_from && new Date(a.available_from) > now) return { ok: false, reason: "This assignment isn't open yet." };
  if (new Date(a.due_at) < now) {
    if (!a.allow_late) return { ok: false, reason: "The deadline has passed and late work isn't accepted." };
    if (a.late_cutoff_at && new Date(a.late_cutoff_at) < now) return { ok: false, reason: "The late submission window has closed." };
  }
  const subs = await all<any>("SELECT status, submitted_at FROM submissions WHERE assignment_id=? AND student_id=? ORDER BY attempt DESC", [a.id, studentId]);
  const used = subs.filter((s) => s.submitted_at).length;
  const latest = subs[0];
  if (latest?.status === "returned") return { ok: true };
  if (used >= a.max_attempts) return { ok: false, reason: used ? "You've already handed this in." : "No attempts left." };
  if (latest && latest.submitted_at && !["released", "returned"].includes(latest.status) && a.max_attempts > 1) return { ok: false, reason: "Wait for your last attempt to be marked." };
  return { ok: true };
}

async function studentSubmission(s: any, a: any) {
  const released = s.status === "released";
  const files = await subFiles(s.id);
  const out: any = {
    id: s.id, attempt: s.attempt, status: s.status, submitted_at: s.submitted_at, is_late: !!s.is_late, auto_submitted: !!s.auto_submitted, submit_reason: s.submit_reason,
    word_count: s.word_count, text_html: s.text_html, answers: parseJson(s.answers_json, {}), file: files[0] ?? null, files,
    take_back: s.submitted_at ? await takeBackBlock(s, a) : null,
    released_at: s.released_at, score: released ? s.score : null, max_score: released ? s.max_score : null, penalty_pct: released ? s.penalty_pct : null, feedback: released || s.status === "returned" ? s.feedback : null,
  };
  if (released) {
    out.results = (await all<any>(`SELECT ar.item_id, ar.student_answer, ar.final_marks, ar.final_result, ar.feedback, k.label, k.prompt, k.marks, k.answer, k.alternatives_json, k.explanation, k.unit, k.image_file_id FROM answer_results ar JOIN key_items k ON k.id=ar.item_id
      WHERE ar.submission_id=? ORDER BY k.position`, [s.id])).map((r) => ({ ...r, answer: a.show_answers ? r.answer : null, alternatives_json: undefined, explanation: a.show_answers ? r.explanation : null }));
    out.rubric_scores = parseJson(s.rubric_scores_json, null);
  }
  if (released || s.status === "returned") out.comments = await all<any>("SELECT c.id, c.quote, c.body, c.created_at, u.name author FROM submission_comments c JOIN users u ON u.id=c.author_id WHERE c.submission_id=? ORDER BY c.created_at", [s.id]);
  return out;
}

// ───────────────────────── student: answers & files
const MAX_FILES = 10;
const UPLOAD_EXT = (a: any) => (a.kind === "essay" ? ["pdf", "docx", "doc", "txt"] : ["pdf", "docx", "doc", "png", "jpg", "webp", "txt"]) as any;
export async function subFiles(subId: string) {
  return await all<any>("SELECT f.id, f.original_name name, f.ext, f.size FROM submission_files sf JOIN files f ON f.id=sf.file_id WHERE sf.submission_id=? ORDER BY sf.position, sf.created_at", [subId]);
}
async function syncFirstFile(subId: string) {
  const first = await one<any>("SELECT file_id FROM submission_files WHERE submission_id=? ORDER BY position, created_at LIMIT 1", [subId]);
  await run("UPDATE submissions SET file_id=? WHERE id=?", [first?.file_id ?? null, subId]);
}
async function addFile(subId: string, fileId: string) {
  const n = (await one<{ n: number }>("SELECT COUNT(*) n FROM submission_files WHERE submission_id=?", [subId]))!.n;
  if (Number(n) >= MAX_FILES) throw badRequest(`You can attach up to ${MAX_FILES} files.`);
  const pos = (await one<{ p: number }>("SELECT COALESCE(MAX(position),-1)+1 p FROM submission_files WHERE submission_id=?", [subId]))!.p;
  await run("INSERT INTO submission_files (submission_id, file_id, position, created_at) VALUES (?,?,?,?) ON CONFLICT DO NOTHING", [subId, fileId, pos, nowIso()]);
  await syncFirstFile(subId);
}
const uploadModes = (a: any): string[] => a.kind === "essay" ? essayCfg(a).formats ?? ["online"] : parseJson(a.submission_modes_json, ["online"]);
const takesFiles = (a: any) => a.kind === "file" || ((a.kind === "questions" || a.kind === "essay") && uploadModes(a).includes("upload"));

/** The student's current draft, made if needed. A new attempt starts from the last one's answers. */
async function draftFor(a: any, studentId: string) {
  const latest = await one<any>("SELECT * FROM submissions WHERE assignment_id=? AND student_id=? ORDER BY attempt DESC LIMIT 1", [a.id, studentId]);
  if (latest?.status === "draft") return latest;
  const chk = await canSubmit(a, studentId);
  if (!chk.ok) throw badRequest(chk.reason!);
  const id = uid("sub_");
  await insert("submissions", { id, assignment_id: a.id, student_id: studentId, attempt: (latest?.attempt ?? 0) + 1, status: "draft", answers_json: latest?.answers_json ?? "{}", created_at: nowIso(), updated_at: nowIso() });
  return (await one<any>("SELECT * FROM submissions WHERE id=?", [id]))!;
}

/** Why a handed-in attempt can't be taken back to edit, or "" when it can. */
async function takeBackBlock(s: any, a: any): Promise<string> {
  if (!["processing", "submitted", "needs_review", "ready"].includes(s.status)) return s.status === "released" ? "Your marks are out." : "This can't be changed now.";
  if (s.auto_submitted) return "This was handed in automatically when the time ran out.";
  if (a.kind === "essay" && await one("SELECT 1 FROM writing_sessions WHERE submission_id=?", [s.id])) return "Timed writing can't be reopened.";
  if (!["questions", "file", "essay"].includes(a.kind)) return "This can't be changed now.";
  if (a.status !== "published") return "This assignment is closed.";
  const now = new Date();
  if (new Date(a.due_at) < now && (!a.allow_late || (a.late_cutoff_at && new Date(a.late_cutoff_at) < now))) return "The deadline has passed.";
  if (s.feedback || s.marked_by || s.score !== null && s.score !== undefined) return "Your teacher has started marking it.";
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

assignments.post("/assignments/:id/draft/files", student, upload.single("file"), h(async (req) => {
  const a = await assignmentFor(req.user!, req.params.id);
  if (!takesFiles(a)) throw badRequest("File uploads aren't accepted for this assignment.");
  if (!req.file) throw badRequest("Choose a file to upload.");
  const d = await draftFor(a, req.user!.id);
  const f = await storeFile(req.file.buffer, req.file.originalname, req.user!.id, "submission", UPLOAD_EXT(a));
  await addFile(d.id, f.id);
  return { files: await subFiles(d.id) };
}));
// Start a new attempt with the files handed in last time.
assignments.post("/assignments/:id/draft/reuse-files", student, h(async (req) => {
  const a = await assignmentFor(req.user!, req.params.id);
  const last = await one<any>("SELECT id FROM submissions WHERE assignment_id=? AND student_id=? AND submitted_at IS NOT NULL ORDER BY attempt DESC LIMIT 1", [a.id, req.user!.id]);
  if (!last) throw notFound("No earlier files.");
  const d = await draftFor(a, req.user!.id);
  for (const f of await subFiles(last.id)) await addFile(d.id, f.id);
  return { files: await subFiles(d.id) };
}));
assignments.delete("/assignments/:id/draft/files/:fileId", student, h(async (req) => {
  const a = await assignmentFor(req.user!, req.params.id);
  const d = await one<any>("SELECT * FROM submissions WHERE assignment_id=? AND student_id=? AND status='draft' ORDER BY attempt DESC LIMIT 1", [a.id, req.user!.id]);
  if (!d) throw notFound("Nothing to remove.");
  await run("DELETE FROM submission_files WHERE submission_id=? AND file_id=?", [d.id, req.params.fileId]);
  await syncFirstFile(d.id);
  return { files: await subFiles(d.id) };
}));
assignments.put("/assignments/:id/draft", student, h(async (req) => {
  const a = await assignmentFor(req.user!, req.params.id);
  const b = parse(z.object({ answers: z.record(z.string(), z.union([z.string().max(5000), z.array(z.string().max(500))])) }), req.body);
  const d = await draftFor(a, req.user!.id);
  await run("UPDATE submissions SET answers_json=?, updated_at=? WHERE id=?", [JSON.stringify(b.answers), nowIso(), d.id]);
  return { id: d.id, saved_at: nowIso() };
}));

assignments.post("/assignments/:id/submit", student, upload.single("file"), h(async (req) => {
  const u = req.user!;
  const a = await assignmentFor(u, req.params.id);
  const chk = await canSubmit(a, u.id);
  if (!chk.ok) throw badRequest(chk.reason!);
  if (a.kind === "activity") throw badRequest("Complete the activity to hand this in.");
  if (a.kind === "offline") throw badRequest("This work is handed in on paper in class.");
  let answers: Record<string, unknown> = {};
  const html: string | null = null;
  const withFiles = req.body?.with_files === "1" || req.body?.with_files === true || !!req.file;
  if (req.file) {
    if (!takesFiles(a)) throw badRequest("File uploads aren't accepted for this assignment.");
    const f = await storeFile(req.file.buffer, req.file.originalname, u.id, "submission", UPLOAD_EXT(a));
    await addFile((await draftFor(a, u.id)).id, f.id);
  }
  const draftNow = await one<any>("SELECT * FROM submissions WHERE assignment_id=? AND student_id=? AND status='draft' ORDER BY attempt DESC LIMIT 1", [a.id, u.id]);
  const staged = draftNow ? await subFiles(draftNow.id) : [];
  if (withFiles || a.kind === "file" || a.kind === "essay") {
    if (!staged.length) throw badRequest(a.kind === "essay" ? (uploadModes(a).includes("upload") ? "Upload your essay file." : "Use the writing page to submit online essays.") : "Attach your file to submit.");
    if (!takesFiles(a)) throw badRequest("File uploads aren't accepted for this assignment.");
  } else {
    answers = parse(z.object({ answers: z.record(z.string(), z.any()) }), typeof req.body.answers === "string" ? { answers: JSON.parse(req.body.answers) } : req.body).answers;
    const items = await keyItems(a.answer_key_id);
    if (!Object.values(answers).some((v) => String(v ?? "").trim())) throw badRequest("Answer at least one question before handing in.");
    for (const k of Object.keys(answers)) if (!items.some((i) => i.label === k)) delete answers[k];
  }
  const now = nowIso(), late = new Date(now) > new Date(a.due_at);
  const useFiles = staged.length > 0 && (withFiles || a.kind === "file" || a.kind === "essay");
  const sub = await tx(async () => {
    await lock(`submit:${a.id}:${u.id}`);
    const latest = await one<any>("SELECT * FROM submissions WHERE assignment_id=? AND student_id=? ORDER BY attempt DESC LIMIT 1", [a.id, u.id]);
    if (latest?.status === "draft") {
      if (!useFiles) await run("DELETE FROM submission_files WHERE submission_id=?", [latest.id]);
      await run("UPDATE submissions SET status='submitted', answers_json=?, text_html=?, submitted_at=?, is_late=?, submit_reason='Submitted by student', max_score=?, updated_at=? WHERE id=? AND status='draft'",
        [JSON.stringify(useFiles ? {} : answers), html, now, late ? 1 : 0, a.max_marks, now, latest.id]);
      await syncFirstFile(latest.id);
      return latest.id;
    }
    const id = uid("sub_");
    await insert("submissions", { id, assignment_id: a.id, student_id: u.id, attempt: (latest?.attempt ?? 0) + 1, status: "submitted", answers_json: JSON.stringify(answers), submitted_at: now, is_late: late, submit_reason: "Submitted by student", max_score: a.max_marks, created_at: now, updated_at: now });
    return id;
  });
  const fileCount = useFiles ? staged.length : 0;
  await queueSubmission(sub);
  await notifyHandIn(a, u.name, late);
  const R = (await getSettings()).rewards;
  await touchStreak(u.id); await bump(u.id, "homework");
  const isEssay = a.kind === "essay";
  await grant(u.id, `hw:${a.id}`, isEssay ? R.essaySubmit.xp : R.homeworkSubmit.xp, isEssay ? R.essaySubmit.coins : R.homeworkSubmit.coins, `Submitted: ${a.title}`, 5);
  if (!late) await grant(u.id, `hw-ontime:${a.id}`, R.homeworkOnTime.xp, R.homeworkOnTime.coins, "On time!");
  await checkAchievements(u.id);
  await audit(req, "submission.create", "submission", sub, { assignment: a.id, late, files: fileCount });
  return { id: sub, late };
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
  const studentRow = await one<any>("SELECT id, name FROM users WHERE id=?", [s.student_id]);
  const results = (await all<any>(`SELECT ar.*, k.label, k.prompt, k.qtype, k.marks max, k.answer expected, k.alternatives_json, k.unit, k.explanation, k.rubric, k.manual_only, k.options_json, u.name reviewer
    FROM answer_results ar JOIN key_items k ON k.id=ar.item_id LEFT JOIN users u ON u.id=ar.reviewed_by WHERE ar.submission_id=? ORDER BY k.position`, [s.id]))
    .map((r) => ({ ...r, alternatives: parseJson(r.alternatives_json, []), ai: parseJson(r.ai_json, null), coverage: !r.ai_json && ["subjective", "uncertain", "manual"].includes(r.suggested) ? rubricCoverage(r.rubric ?? r.expected, r.student_answer) : null }));
  const ws = a.kind === "essay" ? await one<any>("SELECT id, started_at, submitted_at, time_limit_sec, extension_sec, paused_total_sec, auto_submitted FROM writing_sessions WHERE submission_id=?", [s.id]) : null;
  const rubric = a.rubric_id ? JSON.parse((await one<any>("SELECT criteria_json FROM rubrics WHERE id=?", [a.rubric_id]))!.criteria_json) : null;
  const totals = a.answer_key_id && a.kind !== "essay" ? await rawScore(s.id) : null;
  const siblings = await all<any>(`SELECT s.id, u.name, s.status FROM submissions s JOIN users u ON u.id=s.student_id WHERE s.assignment_id=? AND s.submitted_at IS NOT NULL
    AND s.attempt=(SELECT MAX(attempt) FROM submissions x WHERE x.assignment_id=s.assignment_id AND x.student_id=s.student_id) ORDER BY u.name`, [a.id]);
  return {
    ...s, answers: parseJson(s.answers_json, {}), rubric_scores: parseJson(s.rubric_scores_json, null), ai_suggestion: parseJson(s.ai_suggestion_json, null),
    student: studentRow, assignment: { id: a.id, title: a.title, kind: a.kind, due_at: a.due_at, late_penalty_pct: a.late_penalty_pct, show_answers: a.show_answers, essay: a.kind === "essay" ? essayCfg(a) : null, course_id: a.course_id },
    file: (await subFiles(s.id))[0] ?? null, files: await subFiles(s.id), results, rubric, writing: ws,
    time_taken_sec: ws?.submitted_at ? Math.round((new Date(ws.submitted_at).getTime() - new Date(ws.started_at).getTime()) / 1000) - (ws.paused_total_sec ?? 0) : null,
    totals, history: await all<any>("SELECT h.*, u.name by_name FROM mark_history h JOIN users u ON u.id=h.changed_by WHERE h.submission_id=? ORDER BY h.created_at DESC", [s.id]),
    comments: await all<any>("SELECT c.*, u.name author FROM submission_comments c JOIN users u ON u.id=c.author_id WHERE c.submission_id=? ORDER BY c.created_at", [s.id]),
    attempts: await all<any>("SELECT id, attempt, status, submitted_at, score FROM submissions WHERE assignment_id=? AND student_id=? ORDER BY attempt", [a.id, s.student_id]),
    navigation: siblings, ai_configured: !!s.ai_suggestion_json || results.some((r) => r.ai),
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
  const b = parse(z.object({ score: z.number().min(0).optional(), rubric_scores: z.record(z.string(), z.number().min(0)).optional(), feedback: z.string().max(10_000).nullable().optional(), reason: z.string().max(300).optional() }), req.body);
  let score = b.score;
  if (b.rubric_scores) {
    const crit: any[] = a.rubric_id ? JSON.parse((await one<any>("SELECT criteria_json FROM rubrics WHERE id=?", [a.rubric_id]))!.criteria_json) : [];
    for (const c of crit) if ((b.rubric_scores[c.id] ?? 0) > c.max) throw badRequest(`${c.label} can't be more than ${c.max}.`);
    score = crit.reduce((t, c) => t + (b.rubric_scores![c.id] ?? 0), 0);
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
  await notify(s.student_id, "homework", `Please revise: ${a.title}`, b.message, `/homework/${a.id}`);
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
  const submitted = new Set(latest.filter((s) => s.submitted_at).map((s) => s.student_id));
  const missing = (await recipientsOf(a.id)).filter((r) => !submitted.has(r.id));
  for (const m of missing) await notify(m.id, "reminder", `Reminder: ${a.title}`, `Due ${new Date(a.due_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`, `/homework/${a.id}`, `remind:${a.id}:${nowIso().slice(0, 13)}`);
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
  const rows = await studentTable(a);
  const esc = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s; };
  const head = ["Student", "Status", "Submitted", "Late", "Score", "Max", ...items.map((i) => `Q${i.label}`)];
  const lines = [head.map(esc).join(",")];
  for (const r of rows) {
    const per = r.submission ? Object.fromEntries((await all<any>("SELECT item_id, final_marks FROM answer_results WHERE submission_id=?", [r.submission.id])).map((x) => [x.item_id, x.final_marks])) : {};
    lines.push([r.name, r.submission?.status ?? "not submitted", r.submission?.submitted_at ?? "", r.submission?.is_late ? "yes" : "", r.submission?.score ?? "", r.submission?.max_score ?? a.max_marks, ...items.map((i) => per[i.id] ?? "")].map(esc).join(","));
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

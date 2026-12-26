// Material → interactive activities: generate (background), teacher review/edit, publish, play, server-side scoring, analytics.
import { Router } from "express";
import { z } from "zod";
import { h, parse, zDate } from "../lib/http.js";
import { all, insert, one, run, tx, update, lock } from "../lib/db.js";
import { requireRole } from "../lib/auth.js";
import { badRequest, conflict, forbidden, notFound, nowIso, parseJson, uid, filterAsync, mapAsync } from "../lib/util.js";
import { canViewCourse, isRecipient, studentClassIds, teachesClass, teachesCourse } from "../lib/access.js";
import { audit } from "../lib/audit.js";
import { ACTIVITY_TYPES, TYPE_LABEL, generateActivity, GenerationError, rebuildDerived, type ActivityType } from "../services/activities/generate.js";
import { answerSheet, answerText, decodeAnswers, hintFor, isGuessable, itemQuestion, scoreAttempt, studentView } from "../services/activities/play.js";
import { answerState, closed, seenToday, tomorrow, type AnswerState } from "../services/activities/answers.js";
import { contentProblems } from "../services/activities/validate.js";
import { normaliseVideo, videoOn, VIDEO_LINK_PROBLEM } from "../services/activities/video.js";
import { videoOf } from "../lib/video.js";
import { videoPlays } from "../services/activities/videoCheck.js";
import { lockedItemIds, normaliseSections, passPctOf, scoreSection, sectionMeta, sectionsOf, unlockedIds } from "../services/activities/sections.js";
import { enqueue, registerJob, PermanentJobError } from "../services/jobs.js";
import { materialText } from "./content.js";
import { notify } from "../services/notify.js";
import { grant, touchStreak, bump, checkAchievements, today } from "../services/rewards.js";
import { getSettings } from "../lib/settings.js";
import { petEvent } from "../services/pets.js";
import { AiError, aiStatus } from "../services/ai/index.js";
import { importQuestions, adaptItem, kindLabel } from "../services/activities/importer.js";
import { activityToKeyItems } from "../services/activities/convert.js";
import { familyOf } from "../services/answerKeys.js";
import { stopFor } from "../services/quest.js";
import { canSubmit, recordActivity, settleActivity, workStartedFor } from "../services/work.js";

/** SQL: whether activity x has a video (see services/activities/video.ts). */
const HAS_VIDEO = "(x.type='practice' AND jsonb_typeof(x.content_json::jsonb->'video')='object')";
const labelOf = (type: string, video: unknown) => (video ? "Video" : TYPE_LABEL[type as ActivityType]);
export const activities = Router();
const staff = requireRole("teacher", "admin");

const GenBody = z.object({
  material_id: z.string().optional(), text: z.string().max(200_000).optional(), course_id: z.string().optional(), topic_id: z.string().nullable().optional(),
  type: z.enum(ACTIVITY_TYPES), count: z.number().int().min(1).max(30).default(10), difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  engine: z.enum(["auto", "local", "ai"]).default("auto"), purpose: z.enum(["practice", "revision", "challenge", "homework"]).default("practice"),
  title: z.string().trim().max(160).optional(), focus: z.string().max(300).optional(),
});

const topicIn = async (courseId: string, topicId?: string | null) => { if (topicId && !await one("SELECT 1 FROM topics WHERE id=? AND course_id=?", [topicId, courseId])) throw badRequest("That topic belongs to another course."); };

activities.get("/activities/types", h(() => ({ types: ACTIVITY_TYPES.map((t) => ({ type: t, label: TYPE_LABEL[t] })), ai: aiStatus() })));

activities.post("/activities/generate", staff, h(async (req) => {
  const b = parse(GenBody, req.body);
  let courseId = b.course_id, topicId = b.topic_id ?? null, title = b.title;
  if (b.material_id) {
    const m = await one<any>("SELECT * FROM materials WHERE id=?", [b.material_id]);
    if (!m || !await teachesCourse(req.user!, m.course_id)) throw notFound("Material not found.");
    courseId = m.course_id; topicId = topicId ?? m.topic_id; title ??= `${m.title} — ${TYPE_LABEL[b.type]}`;
  } else if (!b.text?.trim()) throw badRequest("Choose a material or paste some text.");
  if (!courseId || !await teachesCourse(req.user!, courseId)) throw forbidden("Choose a course you teach.");
  await topicIn(courseId, b.topic_id);
  const id = uid("x_");
  await insert("activities", {
    id, course_id: courseId, topic_id: topicId, material_id: b.material_id ?? null, title: title || TYPE_LABEL[b.type], type: b.type, purpose: b.purpose, difficulty: b.difficulty,
    status: "generating", settings_json: JSON.stringify({ request: { count: b.count, engine: b.engine, focus: b.focus } }), created_by: req.user!.id, created_at: nowIso(), updated_at: nowIso(),
  });
  await enqueue("activity.generate", { activityId: id, text: b.material_id ? null : b.text, userId: req.user!.id }, { dedupeKey: `gen:${id}`, maxAttempts: 2 });
  await audit(req, "activity.generate", "activity", id, { type: b.type, material: b.material_id, engine: b.engine });
  return { id };
}));

// While a tutor pastes a video link: does its site let it play here?
activities.get("/video-check", staff, h(async (req) => ({ plays: await videoPlays(parse(z.object({ url: z.string().trim().min(1).max(2000) }), req.query).url) })));

// Teacher writes the questions themselves: an empty draft they fill in the editor.
activities.post("/activities", staff, h(async (req) => {
  const b = parse(z.object({ course_id: z.string(), topic_id: z.string().nullable().optional(), type: z.enum(ACTIVITY_TYPES), title: z.string().trim().max(160).optional(), video_url: z.string().trim().max(2000).optional(),
    difficulty: z.enum(["easy", "medium", "hard"]).default("medium"), purpose: z.enum(["practice", "revision", "challenge", "homework"]).default("homework") }), req.body);
  if (!await teachesCourse(req.user!, b.course_id)) throw forbidden("Choose a course you teach.");
  await topicIn(b.course_id, b.topic_id);
  if (b.video_url !== undefined && (b.type !== "practice" || !videoOf(b.video_url))) throw badRequest(VIDEO_LINK_PROBLEM);
  const id = uid("x_");
  await insert("activities", {
    id, course_id: b.course_id, topic_id: b.topic_id ?? null, material_id: null, title: b.title || labelOf(b.type, b.video_url), type: b.type, purpose: b.purpose, difficulty: b.difficulty,
    status: "draft", content_json: JSON.stringify({ items: [], ...(b.video_url ? { video: { url: b.video_url, title: "" } } : {}) }), settings_json: JSON.stringify(b.type === "practice" ? { feedback: "end" } : {}), generated_by: "manual", created_by: req.user!.id, created_at: nowIso(), updated_at: nowIso(),
  });
  await audit(req, "activity.create", "activity", id, { type: b.type, manual: true });
  return { id };
}));

registerJob("activity.generate", async ({ activityId, text, userId, seed }) => {
  const x = await one<any>("SELECT * FROM activities WHERE id=?", [activityId]);
  if (!x) return;
  const reqOpts = parseJson<any>(x.settings_json, {}).request ?? {};
  try {
    const src = text ?? (x.material_id ? await materialText(x.material_id) : "");
    const r = await generateActivity(src, { type: x.type, count: reqOpts.count ?? 10, difficulty: x.difficulty, engine: reqOpts.engine ?? "auto", seed: seed ?? Math.floor(Math.random() * 1e6), userId, focus: reqOpts.focus });
    await run("UPDATE activities SET status='draft', content_json=?, settings_json=?, generated_by=?, error=?, updated_at=? WHERE id=?",
      [JSON.stringify(r.content), JSON.stringify({ ...r.settings, request: reqOpts, notes: r.notes }), r.engine, null, nowIso(), activityId]);
    // No notification: it's the teacher's own request and it appears in their work queue.
  } catch (e: any) {
    if (e instanceof AiError && e.retryable) throw e;
    const msg = e instanceof GenerationError || e instanceof AiError ? e.message : `Generation failed: ${e.message ?? e}`;
    await run("UPDATE activities SET status='failed', error=?, updated_at=? WHERE id=?", [msg, nowIso(), activityId]);
    await notify(userId, "activity", `Couldn't create: ${x.title}`, msg, `/teach/activities/${activityId}`);
    throw new PermanentJobError(msg);
  }
});
registerJob("activity.generate:failed", async ({ activityId }) => {
  const last = await one<any>("SELECT last_error FROM jobs WHERE dedupe_key=?", [`gen:${activityId}`]);
  await run("UPDATE activities SET status='failed', error=COALESCE(error, ?) WHERE id=? AND status='generating'", [last?.last_error ?? "Generation failed.", activityId]);
});

async function actFor(req: any, manage = false) {
  const x = await one<any>("SELECT * FROM activities WHERE id=?", [req.params.id]);
  if (!x) throw notFound("Activity not found.");
  const u = req.user;
  if (u.role === "student") {
    if (x.status !== "published" || !await one(`SELECT 1 FROM activity_classes ac WHERE ac.activity_id=? AND ac.class_id IN (${(await studentClassIds(u.id)).map(() => "?").join(",") || "''"})`, [x.id, ...await studentClassIds(u.id)])
      && !await one(`SELECT 1 FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id WHERE a.activity_id=? AND a.status='published' AND ac.class_id IN (${(await studentClassIds(u.id)).map(() => "?").join(",") || "''"})`, [x.id, ...await studentClassIds(u.id)]))
      throw notFound("Activity not found.");
    return x;
  }
  if (!await teachesCourse(u, x.course_id)) throw notFound("Activity not found.");
  if (manage && x.status === "generating") throw badRequest("This activity is still being generated.");
  return x;
}

activities.get("/activities", h(async (req) => {
  const u = req.user!;
  const q = parse(z.object({ course_id: z.string().optional(), status: z.string().optional(), material_id: z.string().optional(), all: z.string().optional() }), req.query);
  if (u.role === "student") {
    const cls = await studentClassIds(u.id);
    if (!cls.length) return [];
    return await mapAsync((await all<any>(`SELECT DISTINCT x.id, x.title, x.type, x.purpose, x.difficulty, x.course_id, x.topic_id, ${HAS_VIDEO} video, c.name course_name, c.colour, t.title topic_title, ac.due_at, x.published_at
      FROM activities x JOIN activity_classes ac ON ac.activity_id=x.id JOIN courses c ON c.id=x.course_id LEFT JOIN topics t ON t.id=x.topic_id
      WHERE x.status='published' AND ac.class_id IN (${cls.map(() => "?").join(",")}) ${q.course_id ? "AND x.course_id=?" : ""} ORDER BY x.published_at DESC`, [...cls, ...(q.course_id ? [q.course_id] : [])])), async (x) => {
            const best = await one<any>("SELECT MAX(CASE WHEN counts=1 THEN score END) best, MAX(max_score) max_score, COUNT(*) n FROM activity_attempts WHERE activity_id=? AND student_id=? AND finished_at IS NOT NULL", [x.id, u.id]);
            return { ...x, label: labelOf(x.type, x.video), attempts: best?.n ?? 0, best: best?.best ?? null, max: best?.max_score ?? null };
          });
  }
  const courses = u.role === "admin" ? null : (await all<any>("SELECT DISTINCT course_id FROM classes WHERE teacher_id=? AND archived=0", [u.id])).map((r) => r.course_id);
  if (courses && !courses.length) return [];
  return (await all<any>(`SELECT x.id, x.title, x.type, x.purpose, x.difficulty, x.status, x.course_id, x.topic_id, x.material_id, x.generated_by, x.error, x.created_at, x.updated_at, x.published_at, ${HAS_VIDEO} video,
    c.name course_name, c.colour, t.title topic_title, m.title material_title, (SELECT COUNT(DISTINCT student_id) FROM activity_attempts WHERE activity_id=x.id AND finished_at IS NOT NULL) players,
    CASE WHEN jsonb_typeof(x.content_json::jsonb->'items')='array' THEN jsonb_array_length(x.content_json::jsonb->'items') ELSE 0 END questions,
    CASE WHEN x.type IN ('mcq','practice') THEN x.content_json END mc, t.position topic_position, (SELECT string_agg(class_id, ',' ORDER BY class_id) FROM activity_classes WHERE activity_id=x.id) class_list,
    GREATEST(x.published_at, (SELECT MAX(started_at) FROM activity_attempts WHERE activity_id=x.id), (SELECT MAX(created_at) FROM assignments WHERE activity_id=x.id)) last_used
    FROM activities x JOIN courses c ON c.id=x.course_id LEFT JOIN topics t ON t.id=x.topic_id LEFT JOIN materials m ON m.id=x.material_id
    WHERE ${q.all ? "TRUE" : "x.status!='archived'"} ${courses ? `AND x.course_id IN (${courses.map(() => "?").join(",")})` : ""} ${q.course_id ? "AND x.course_id=?" : ""} ${q.status ? "AND x.status=?" : ""} ${q.material_id ? "AND x.material_id=?" : ""}
    ORDER BY x.updated_at DESC`, [...(courses ?? []), ...(q.course_id ? [q.course_id] : []), ...(q.status ? [q.status] : []), ...(q.material_id ? [q.material_id] : [])]))
    .map(({ class_list, mc, ...x }) => ({ ...x, guessable: !!mc && isGuessable(x.type, parseJson<any>(mc, {}).items ?? []), class_ids: class_list ? class_list.split(",") : [], label: labelOf(x.type, x.video) }));
}));

activities.get("/activities/:id", h(async (req) => {
  const x = await actFor(req);
  const u = req.user!;
  if (u.role === "student") {
    const attempts = await all<any>("SELECT id, started_at, finished_at, score, max_score, time_spent_sec FROM activity_attempts WHERE activity_id=? AND student_id=? ORDER BY started_at DESC LIMIT 10", [x.id, u.id]);
    const s = parseJson<any>(x.settings_json, {}), content = parseJson<any>(x.content_json, { items: [] });
    return { id: x.id, title: x.title, type: x.type, label: labelOf(x.type, videoOn(x.type, content)), video: !!videoOn(x.type, content), purpose: x.purpose, difficulty: x.difficulty, settings: { timeLimitMin: s.timeLimitMin ?? null },
      instructions: s.instructions ?? null, count: content.items?.length ?? 0, sections: sectionMeta(x.type, content, []).map(({ locked: _l, passed: _p, ...m }) => m), passPct: passPctOf(x.type, content), attempts, map_locked: (await stopFor(x.id, u.id))?.stop.open === false };
  }
  const settings = parseJson<any>(x.settings_json, {});
  const content = parseJson<any>(x.content_json, { items: [] });
  return { ...x, label: labelOf(x.type, videoOn(x.type, content)), content, settings, notes: settings.notes ?? [],
    locked: !!await one("SELECT 1 FROM activity_attempts WHERE activity_id=? AND finished_at IS NOT NULL", [x.id]),
    classes: await all<any>("SELECT ac.class_id, ac.due_at, k.name FROM activity_classes ac JOIN classes k ON k.id=ac.class_id WHERE ac.activity_id=?", [x.id]),
    available_classes: await filterAsync((await all<any>("SELECT id, name FROM classes WHERE course_id=? AND archived=0", [x.course_id])), async (k) => await teachesClass(u, k.id)),
    material: x.material_id ? await one<any>("SELECT id, title FROM materials WHERE id=?", [x.material_id]) : null,
    answer_key: settings.answer_key_id ? await one<any>("SELECT id, title, status FROM answer_keys WHERE id=?", [settings.answer_key_id]) ?? null : null };
}));

// Make an answer key from the activity's questions, for online homework marked against a key.
activities.post("/activities/:id/to-answer-key", staff, h(async (req) => {
  const x = await actFor(req, true);
  const content = parseJson<any>(x.content_json, { items: [] });
  const r = activityToKeyItems(x.type, content.items ?? []);
  if (!r) throw badRequest("Only question activities (multiple choice, true or false, fill in the blank, short answer) can become an answer key.");
  if (!r.items.length) throw badRequest("Add questions to the activity first.");
  const id = uid("ak_");
  // Made again from the same activity: a new version of the key it already has.
  const linked = parseJson<any>(x.settings_json, {}).answer_key_id, before = linked ? await one<any>("SELECT id, family_id FROM answer_keys WHERE id=? AND course_id=?", [linked, x.course_id]) : null;
  await tx(async () => {
    await insert("answer_keys", { id, title: x.title, course_id: x.course_id, topic_id: x.topic_id, family_id: before ? familyOf(before) : null, owner_id: req.user!.id, status: "review", extraction_method: "activity", created_at: nowIso(), updated_at: nowIso() });
    for (const [i, it] of r.items.entries()) {
      const { options, alternatives, ...rest } = it;
      await insert("key_items", { id: uid("ki_"), answer_key_id: id, position: i, ...rest, options_json: options ? JSON.stringify(options) : null, alternatives_json: JSON.stringify(alternatives ?? []) });
    }
    // Link the two (shown on both pages); an activity made from a key keeps its original link.
    const settings = parseJson<any>(x.settings_json, {});
    if (!settings.answer_key_id) await run("UPDATE activities SET settings_json=? WHERE id=?", [JSON.stringify({ ...settings, answer_key_id: id }), x.id]);
  });
  await audit(req, "answer_key.from_activity", "answer_key", id, { activity_id: x.id, items: r.items.length, skipped: r.skipped.length });
  return { id, items: r.items.length, skipped: r.skipped };
}));

// Teacher edits the content. Items keep their `source` so support stays visible.
activities.patch("/activities/:id", staff, h(async (req) => {
  const x = await actFor(req, true);
  const b = parse(z.object({ title: z.string().trim().min(1).max(160).optional(), purpose: z.enum(["practice", "revision", "challenge", "homework"]).optional(), difficulty: z.enum(["easy", "medium", "hard"]).optional(),
    content: z.object({ items: z.array(z.any()).max(60) }).passthrough().optional(), timeLimitMin: z.number().min(1).max(180).nullable().optional(),
    instructions: z.string().max(20_000).nullable().optional(), topic_id: z.string().nullable().optional() }), req.body);
  await topicIn(x.course_id, b.topic_id);
  if (b.content && await one("SELECT 1 FROM activity_attempts WHERE activity_id=? AND finished_at IS NOT NULL", [x.id])) throw badRequest("Students have already played this activity. Duplicate it to change the questions.");
  let content = b.content, dropped: string[] = [];
  if (content) {
    validateContent(x.type, content);
    try { content = normaliseSections(x.type, normaliseVideo(x.type, content), () => uid("s")); } catch (e: any) { throw badRequest(e.message); }
    const r = rebuildDerived(x.type, content, b.difficulty ?? x.difficulty); content = r.content; dropped = r.dropped;
  }
  const settings = parseJson<any>(x.settings_json, {});
  if (b.timeLimitMin !== undefined) settings.timeLimitMin = b.timeLimitMin;
  if (b.instructions !== undefined) settings.instructions = b.instructions?.trim() || null;
  await update("activities", x.id, { ...(b.title ? { title: b.title } : {}), ...(b.purpose ? { purpose: b.purpose } : {}), ...(b.difficulty ? { difficulty: b.difficulty } : {}), ...(b.topic_id !== undefined ? { topic_id: b.topic_id } : {}),
    ...(content ? { content_json: JSON.stringify(content) } : {}), settings_json: JSON.stringify(settings), updated_at: nowIso() });
  return { ok: true, dropped };
}));

function validateContent(type: string, c: any) {
  const problems = contentProblems(type, c);
  if (problems.length) throw badRequest(problems.length > 3 ? `${problems.slice(0, 3).join(" ")} (${problems.length - 3} more problems.)` : problems.join(" "), { problems });
}

activities.post("/activities/:id/regenerate", staff, h(async (req) => {
  const x = await actFor(req, true);
  if (await one("SELECT 1 FROM activity_attempts WHERE activity_id=?", [x.id])) throw badRequest("Students have already played this activity. Create a new one instead.");
  const b = parse(z.object({ count: z.number().int().min(1).max(30).optional(), engine: z.enum(["auto", "local", "ai"]).optional(), difficulty: z.enum(["easy", "medium", "hard"]).optional(), focus: z.string().max(300).optional() }), req.body ?? {});
  const s = parseJson<any>(x.settings_json, {});
  const reqOpts = { ...(s.request ?? {}), ...(b.count ? { count: b.count } : {}), ...(b.engine ? { engine: b.engine } : {}), ...(b.focus !== undefined ? { focus: b.focus } : {}) };
  if (!x.material_id) throw badRequest("This activity was made from pasted text. Paste the text again to regenerate.");
  await run("UPDATE activities SET status='generating', error=NULL, difficulty=COALESCE(?, difficulty), settings_json=?, updated_at=? WHERE id=?", [b.difficulty ?? null, JSON.stringify({ ...s, request: reqOpts }), nowIso(), x.id]);
  await enqueue("activity.generate", { activityId: x.id, text: null, userId: req.user!.id, seed: Math.floor(Math.random() * 1e6) }, { dedupeKey: `gen:${x.id}`, force: true, maxAttempts: 2 });
  return { ok: true };
}));

/** Many at once: all of them or none, and one alert per student for the whole batch. */
activities.post("/activities/publish", staff, h(async (req) => {
  const b = parse(z.object({ ids: z.array(z.string()).min(1).max(200), classes: z.array(z.object({ class_id: z.string(), due_at: zDate.nullable().optional() })).min(1).max(50), notify: z.boolean().optional() }), req.body);
  const ids = Array.from(new Set(b.ids)), marks = (xs: unknown[]) => xs.map(() => "?").join(",");
  const names = (xs: any[]) => xs.slice(0, 3).map((x) => x.title).join(", ") + (xs.length > 3 ? ` and ${xs.length - 3} more` : "");
  const found = new Map((await all<any>(`SELECT * FROM activities WHERE id IN (${marks(ids)})`, ids)).map((x) => [x.id, x]));
  const list = ids.map((id) => found.get(id));
  if (list.some((x) => !x)) throw notFound("Activity not found.");
  const course = list[0].course_id;
  if (list.some((x) => x.course_id !== course)) throw badRequest("Publish activities from one course at a time.");
  if (!await teachesCourse(req.user!, course)) throw notFound("Activity not found.");
  const wrong = list.filter((x) => !["draft", "published"].includes(x.status)), empty = list.filter((x) => !parseJson<any>(x.content_json, { items: [] }).items?.length);
  if (wrong.length) throw badRequest(`These can't be published yet: ${names(wrong)}`);
  if (empty.length) throw badRequest(`These have no questions yet: ${names(empty)}`);
  const classes = Array.from(new Map(b.classes.map((c) => [c.class_id, c])).values());
  for (const c of classes) { const k = await one<any>("SELECT course_id FROM classes WHERE id=?", [c.class_id]); if (!k || k.course_id !== course || !await teachesClass(req.user!, c.class_id)) throw badRequest("Choose classes from this course that you teach."); }
  // Only what a class didn't have yet is news. A deadline already set stays unless a new one was sent.
  const fresh = new Map<string, any[]>(), start = Date.now();
  await tx(async () => {
    for (const c of classes) {
      const had = new Set((await all<any>(`SELECT activity_id FROM activity_classes WHERE class_id=? AND activity_id IN (${marks(ids)})`, [c.class_id, ...ids])).map((r) => r.activity_id));
      fresh.set(c.class_id, list.filter((x) => !had.has(x.id)));
      // A millisecond apart, so the map keeps them in the order they were sent.
      for (const [i, x] of list.entries()) await run(`INSERT INTO activity_classes (activity_id, class_id, due_at, published_at) VALUES (?,?,?,?) ON CONFLICT(activity_id, class_id) DO ${c.due_at === undefined ? "NOTHING" : "UPDATE SET due_at=excluded.due_at"}`, [x.id, c.class_id, c.due_at ?? null, new Date(start + i).toISOString()]);
    }
    await run(`UPDATE activities SET status='published', published_at=COALESCE(published_at, ?), updated_at=? WHERE id IN (${marks(ids)})`, [nowIso(), nowIso(), ...ids]);
  });
  let told = 0;
  if (b.notify !== false) {
    const news = new Map<string, Map<string, any>>();
    for (const c of classes) if (fresh.get(c.class_id)!.length) for (const s of await all<any>("SELECT student_id FROM enrolments WHERE class_id=? AND status='active'", [c.class_id])) {
      const mine = news.get(s.student_id) ?? new Map(); fresh.get(c.class_id)!.forEach((x) => mine.set(x.id, x)); news.set(s.student_id, mine);
    }
    const batch = uid("b_");
    for (const [sid, m] of news) { const xs = [...m.values()], x = xs[0];
      if (xs.length === 1 ? await notify(sid, "activity", `New activity: ${x.title}`, labelOf(x.type, videoOn(x.type, parseJson(x.content_json, {}))), `/play/${x.id}`, `act:${x.id}`)
        : await notify(sid, "activity", `${xs.length} new activities`, names(xs), "/activities", `acts:${batch}`)) told++; }
  }
  await audit(req, "activity.publish_many", "course", course, { count: ids.length, classes: classes.map((c) => c.class_id), notify: b.notify !== false });
  return { published: ids.length, added: [...fresh.values()].reduce((n, xs) => n + xs.length, 0), told };
}));
activities.post("/activities/:id/publish", staff, h(async (req) => {
  const x = await actFor(req, true);
  if (!["draft", "published"].includes(x.status)) throw badRequest("Only reviewed activities can be published.");
  if (!parseJson<any>(x.content_json, { items: [] }).items?.length) throw badRequest("Add at least one question first.");
  const b = parse(z.object({ classes: z.array(z.object({ class_id: z.string(), due_at: zDate.nullable().optional() })).min(1), notify: z.boolean().optional() }), req.body);
  for (const c of b.classes) { const k = await one<any>("SELECT course_id FROM classes WHERE id=?", [c.class_id]); if (!k || k.course_id !== x.course_id || !await teachesClass(req.user!, c.class_id)) throw badRequest("Choose classes from this course that you teach."); }
  await tx(async () => {
    for (const c of b.classes) await run("INSERT INTO activity_classes (activity_id, class_id, due_at, published_at) VALUES (?,?,?,?) ON CONFLICT(activity_id, class_id) DO UPDATE SET due_at=excluded.due_at", [x.id, c.class_id, c.due_at ?? null, nowIso()]);
    await run("UPDATE activities SET status='published', published_at=COALESCE(published_at, ?), updated_at=? WHERE id=?", [nowIso(), nowIso(), x.id]);
  });
  // Students are told unless the teacher publishes quietly (e.g. getting things ready in advance).
  if (b.notify !== false) for (const c of b.classes) for (const s of await all<any>("SELECT student_id FROM enrolments WHERE class_id=? AND status='active'", [c.class_id]))
    await notify(s.student_id, "activity", `New activity: ${x.title}`, labelOf(x.type, videoOn(x.type, parseJson(x.content_json, {}))), `/play/${x.id}`, `act:${x.id}`);
  await audit(req, "activity.publish", "activity", x.id, { classes: b.classes.map((c) => c.class_id), notify: b.notify !== false });
  return { ok: true };
}));
activities.post("/activities/:id/unpublish", staff, h(async (req) => {
  const x = await actFor(req, true);
  const b = parse(z.object({ class_id: z.string().optional() }), req.body ?? {});
  if (b.class_id) await run("DELETE FROM activity_classes WHERE activity_id=? AND class_id=?", [x.id, b.class_id]);
  else await run("DELETE FROM activity_classes WHERE activity_id=?", [x.id]);
  if (!await one("SELECT 1 FROM activity_classes WHERE activity_id=?", [x.id])) await run("UPDATE activities SET status='draft' WHERE id=?", [x.id]);
  return { ok: true };
}));
activities.post("/activities/:id/duplicate", staff, h(async (req) => {
  const x = await actFor(req, true);
  const id = uid("x_");
  await insert("activities", { ...x, id, title: `${x.title} (copy)`, status: "draft", published_at: null, created_by: req.user!.id, created_at: nowIso(), updated_at: nowIso() });
  return { id };
}));
// Bulk import without AI: parse pasted text or a CSV into items for the editor. Nothing is saved;
// the teacher reviews the questions in the editor and saves as usual.
activities.post("/activities/:id/import/preview", staff, h(async (req) => {
  const x = await actFor(req, true);
  const b = parse(z.object({ text: z.string().max(400_000), format: z.enum(["auto", "text", "csv"]).default("auto") }), req.body);
  return importQuestions(x.type, b.text, b.format);
}));

// Copy or move saved questions into another activity (or a new draft). Questions keep their answers and explanations.
const MAX_ITEMS = 60;
activities.post("/activities/:id/items/transfer", staff, h(async (req) => {
  const x = await actFor(req, true);
  const b = parse(z.object({ item_ids: z.array(z.string()).min(1).max(MAX_ITEMS), mode: z.enum(["copy", "move"]), target_id: z.string().optional(), title: z.string().trim().max(160).optional() }), req.body);
  const played = async (id: string) => !!await one("SELECT 1 FROM activity_attempts WHERE activity_id=? AND finished_at IS NOT NULL", [id]);
  const src = parseJson<any>(x.content_json, { items: [] });
  const chosen = src.items.filter((i: any) => b.item_ids.includes(i.id));
  if (chosen.length !== new Set(b.item_ids).size) throw badRequest("Some of the selected questions have changed. Reload the page and try again.");
  if (b.mode === "move") {
    if (await played(x.id)) throw badRequest("Students have already played this activity, so its questions can only be copied.");
    if (chosen.length === src.items.length) throw badRequest("Moving every question would leave this activity empty. Copy them instead, then delete this activity if you no longer need it.");
  }
  let target: any;
  if (b.target_id) {
    if (b.target_id === x.id) throw badRequest("Choose a different activity.");
    target = await one<any>("SELECT * FROM activities WHERE id=?", [b.target_id]);
    if (!target || target.status === "archived" || !await teachesCourse(req.user!, target.course_id)) throw notFound("Activity not found.");
    if (target.status === "generating") throw badRequest("That activity is still being generated.");
    if (await played(target.id)) throw badRequest(`Students have already played “${target.title}”, so questions can't be added to it. Duplicate it first.`);
  }
  const toType = target?.type ?? x.type;
  const adapted = chosen.map((i: any) => adaptItem(x.type, toType, i));
  const misfit = adapted.filter((a: any) => !a.item);
  if (misfit.length) {
    const kinds = [...new Set(misfit.map((a: any) => kindLabel(a.kind)))].join(" and ");
    throw badRequest(`${misfit.length} of the selected questions ${misfit.length === 1 ? "is" : "are"} ${kinds}, which a ${TYPE_LABEL[toType as ActivityType]} activity can't hold. Choose a Mini practice test, or an activity of the same type.`);
  }
  const targetContent = target ? parseJson<any>(target.content_json, { items: [] }) : { items: [] };
  const existing = targetContent.items ?? [];
  // Levels belong to one activity: copied questions join the target's last level, or none.
  const lastLevel = sectionsOf(toType, targetContent).at(-1)?.id;
  for (const a of adapted) if (a.item) { const { section: _s, ...rest } = a.item; a.item = lastLevel ? { ...rest, section: lastLevel } : rest; }
  if (existing.length + adapted.length > MAX_ITEMS) throw badRequest(`An activity holds up to ${MAX_ITEMS} questions. “${target.title}” has ${existing.length}, so only ${MAX_ITEMS - existing.length} more fit.`);
  const merged = rebuildDerived(toType, { ...(target ? parseJson<any>(target.content_json, {}) : {}), items: [...existing, ...adapted.map((a: any) => a.item)] }, target?.difficulty ?? x.difficulty);
  const targetId = target?.id ?? uid("x_");
  await tx(async () => {
    if (target) await run("UPDATE activities SET content_json=?, updated_at=? WHERE id=?", [JSON.stringify(merged.content), nowIso(), target.id]);
    else await insert("activities", {
      id: targetId, course_id: x.course_id, topic_id: x.topic_id, material_id: null, title: b.title || `${x.title} (selected questions)`, type: x.type, purpose: x.purpose, difficulty: x.difficulty,
      status: "draft", content_json: JSON.stringify(merged.content), settings_json: JSON.stringify(x.type === "practice" ? { feedback: "end" } : {}), generated_by: "manual", created_by: req.user!.id, created_at: nowIso(), updated_at: nowIso(),
    });
    if (b.mode === "move") {
      const remaining = src.items.filter((i: any) => !b.item_ids.includes(i.id));
      // A level left without questions is dropped, so the activity can still be saved and played.
      const kept = Array.isArray(src.sections) ? src.sections.filter((sec: any) => remaining.some((i: any) => i.section === sec.id)) : src.sections;
      const left = rebuildDerived(x.type, { ...src, items: remaining, ...(Array.isArray(src.sections) ? { sections: kept.length ? kept : null, ...(kept.length < 2 ? { passPct: null } : {}) } : {}) }, x.difficulty);
      await run("UPDATE activities SET content_json=?, updated_at=? WHERE id=?", [JSON.stringify(left.content), nowIso(), x.id]);
    }
  });
  await audit(req, `activity.items.${b.mode}`, "activity", x.id, { target: targetId, count: adapted.length });
  return { target_id: targetId, created: !target, count: adapted.length, dropped: merged.dropped };
}));
activities.delete("/activities/:id", staff, h(async (req) => {
  const x = await actFor(req);
  if (await one("SELECT 1 FROM activity_attempts WHERE activity_id=?", [x.id]) || await one("SELECT 1 FROM assignments WHERE activity_id=?", [x.id])) { await run("UPDATE activities SET status='archived' WHERE id=?", [x.id]); return { archived: true }; }
  await run("DELETE FROM activities WHERE id=?", [x.id]);
  return { ok: true };
}));
// Convert to homework: creates a draft assignment linked to this activity.
activities.post("/activities/:id/to-assignment", staff, h(async (req) => {
  const x = await actFor(req, true);
  const b = parse(z.object({ class_ids: z.array(z.string()).min(1), due_at: zDate, category: z.enum(["homework", "quiz"]).default("homework"),
    instructions: z.string().max(20_000).nullable().optional(), max_attempts: z.number().int().min(1).max(10).default(1) }), req.body);
  for (const k of b.class_ids) if (!await teachesClass(req.user!, k)) throw forbidden();
  const id = uid("a_");
  const content = parseJson<any>(x.content_json, { items: [] }), scored = scoreAttempt(x.type, content, {});
  const max = scored.max + scored.open || content.items.length;
  if (!max) throw badRequest("Add at least one question first.");
  await tx(async () => {
    await insert("assignments", { id, course_id: x.course_id, topic_id: x.topic_id, title: x.title, instructions: b.instructions?.trim() || null, kind: "activity", category: b.category, activity_id: x.id, max_marks: max, max_attempts: b.max_attempts, due_at: b.due_at, status: "draft", created_by: req.user!.id, created_at: nowIso(), show_answers: true });
    for (const k of b.class_ids) await insert("assignment_classes", { assignment_id: id, class_id: k });
  });
  return { id };
}));


/** Score one item for instant feedback. A wrong answer gets a hint: the right one is shown after the activity (see services/activities/answers.ts). */
function checkItem(type: string, content: any, item: any, answer: unknown, seed: string) {
  const kind = type === "practice" ? item.kind : type;
  const single = decodeAnswers(kind, { items: [item] }, kind === "matching" ? { pairs: { [item.id]: answer } } : { [item.id]: answer }, seed);
  const decoded = kind === "matching" ? (single as any).pairs?.[item.id] : (single as any)[item.id];
  return closed(kind, item, decoded, scoreAttempt(kind, { ...content, items: [item] }, single as any, content.items).results[0]);
}

// ───────────────────────── teacher preview: plays exactly like a student, but nothing is saved
const previewSeed = (actId: string, userId: string, token: string) => `pv_${actId}_${userId}_${token}`;
const previewStart = (x: any, attemptId: string, seed: string) => {
  const st = parseJson<any>(x.settings_json, {});
  return { attempt_id: attemptId, started_at: nowIso(), view: playView(x.type, parseJson<any>(x.content_json, { items: [] }), seed, []), type: x.type, title: x.title, settings: { timeLimitMin: st.timeLimitMin ?? null }, instructions: st.instructions ?? null, preview: true };
};
activities.post("/activities/:id/preview/start", staff, h(async (req) => {
  const x = await actFor(req, true);
  const token = uid("pv");
  return previewStart(x, token, previewSeed(x.id, req.user!.id, token));
}));
activities.post("/activities/:id/preview/check", staff, h(async (req) => {
  const x = await actFor(req, true);
  const b = parse(z.object({ attempt_id: z.string().max(80), item_id: z.string(), answer: z.any() }), req.body);
  const content = parseJson<any>(x.content_json, { items: [] });
  const item = content.items.find((i: any) => i.id === b.item_id);
  if (!item) throw notFound();
  if (passPctOf(x.type, content) !== null) throw badRequest("Check your answers for the whole level instead.");
  return checkItem(x.type, content, item, b.answer, previewSeed(x.id, req.user!.id, b.attempt_id));
}));
// Levels in a preview: nothing is stored, so the page says which levels it has passed so far.
activities.post("/activities/:id/preview/section", staff, h(async (req) => {
  const x = await actFor(req, true);
  const b = parse(z.object({ attempt_id: z.string().max(80), section_id: z.string(), answers: z.record(z.string(), z.any()), passed: z.array(z.string()).max(60).default([]), tries: z.record(z.string(), z.number().int().min(0).max(99)).default({}) }), req.body);
  const content = parseJson<any>(x.content_json, { items: [] });
  const pass = passPctOf(x.type, content);
  if (pass === null) throw badRequest("This activity has no pass mark between levels.");
  if (!unlockedIds(x.type, content, b.passed).has(b.section_id)) throw badRequest("That level is still locked.");
  const mine = new Set(content.items.filter((i: any) => i.section === b.section_id).map((i: any) => i.id));
  const answers = Object.fromEntries(Object.entries(b.answers).filter(([k]) => mine.has(k)));
  const r = scoreSection(x.type, content, b.section_id, answers);
  const ok = r.pct >= pass;
  const nowPassed = ok && !b.passed.includes(b.section_id) ? [...b.passed, b.section_id] : b.passed;
  const fb = levelFeedback(x.type, content, b.section_id, answers, b.tries);
  return { ...r, pass_pct: pass, passed: ok, items: fb.items, tries: fb.tries, view: playView(x.type, content, previewSeed(x.id, req.user!.id, b.attempt_id), nowPassed) };
}));
activities.post("/activities/:id/preview/finish", staff, h(async (req) => {
  const x = await actFor(req, true);
  const b = parse(z.object({ attempt_id: z.string().max(80), answers: z.record(z.string(), z.any()), started_at: z.string().optional(), passed: z.array(z.string()).max(60).default([]), show: z.boolean().default(false) }), req.body);
  const content = parseJson<any>(x.content_json, { items: [] });
  const locked = lockedItemIds(x.type, content, b.passed);
  const answers = decodeAnswers(x.type, content, stripMeta(Object.fromEntries(Object.entries(b.answers).filter(([k]) => !locked.has(k)))), previewSeed(x.id, req.user!.id, b.attempt_id));
  const scored = scoreAttempt(x.type, content, answers);
  const results = scored.results.filter((r) => !locked.has(r.id)).map((r) => ({ ...r, ...(x.type === "flashcards" ? {} : { question: itemQuestion(x.type, content.items.find((i: any) => i.id === r.id)).question }) }));
  const spent = b.started_at ? Math.max(0, Math.round((Date.now() - new Date(b.started_at).getTime()) / 1000)) : 0;
  return { ...shown(x, content, answers, { results, score: scored.score, max: scored.max }, { open: b.show || allRight(results), can: true, why: null, pass_pct: 60, tries_left: 0 }), time_spent_sec: spent, rewards: [], preview: true, ...(locked.size ? { locked_count: locked.size } : {}) };
}));

// ───────────────────────── play
const LOCKED = "This game is still locked on your quest map. Earn a star on the stop before it first.";
activities.post("/activities/:id/start", requireRole("student"), h(async (req) => {
  const x = await actFor(req);
  await settleActivity(x.id, req.user!.id);
  // Timed homework starts a fresh attempt, not one left open while practising.
  const since = await workStartedFor(x.id, req.user!.id) ?? "";
  const open = await one<any>("SELECT id, started_at FROM activity_attempts WHERE activity_id=? AND student_id=? AND finished_at IS NULL AND started_at >= ? ORDER BY started_at DESC LIMIT 1", [x.id, req.user!.id, since]);
  const attemptId = open?.id ?? uid("at_");
  if (!open) {
    const at = await stopFor(x.id, req.user!.id);
    if (at && !at.stop.open) throw badRequest(LOCKED);
    await insert("activity_attempts", { id: attemptId, activity_id: x.id, student_id: req.user!.id, started_at: nowIso() });
  }
  const content = parseJson<any>(x.content_json, { items: [] });
  const saved = open ? parseJson<any>((await one<any>("SELECT answers_json FROM activity_attempts WHERE id=?", [attemptId]))?.answers_json, {}) : {};
  const passed: string[] = saved.__passed ?? [];
  const s = parseJson<any>(x.settings_json, {});
  return { attempt_id: attemptId, started_at: open?.started_at ?? nowIso(), view: playView(x.type, content, attemptId, passed), type: x.type, title: x.title,
    settings: { timeLimitMin: s.timeLimitMin ?? null }, instructions: s.instructions ?? null, saved: open ? stripMeta(saved) : null,
    homework: !!(await homeworkWith(x.id, req.user!.id)).length, watched: await watchedOf(x, req.user!.id) };
}));

/** How far this student has watched the activity's video. Null when there is no video Upwise can control. */
async function watchedOf(x: any, sid: string): Promise<{ seconds: number; done: boolean } | null> {
  const video = videoOn(x.type, parseJson<any>(x.content_json, {}));
  if (!video || !videoOf(video.url)?.pause) return null;
  const w = await one<any>("SELECT seconds, done FROM video_watched WHERE activity_id=? AND student_id=? AND url=?", [x.id, sid, video.url]);
  return { seconds: Number(w?.seconds ?? 0), done: !!Number(w?.done ?? 0) };
}
// Sent while a video plays for the first time. It never goes back, unless the tutor changed the video.
activities.put("/activities/:id/watched", requireRole("student"), h(async (req) => {
  const x = await actFor(req), video = videoOn(x.type, parseJson<any>(x.content_json, {}));
  const b = parse(z.object({ url: z.string().max(2000), seconds: z.number().min(0).max(24 * 3600), done: z.boolean().default(false) }), req.body);
  if (!video || video.url !== b.url) throw badRequest("The video has changed. Open the activity again.");
  await run(`INSERT INTO video_watched (activity_id, student_id, url, seconds, done, updated_at) VALUES (?,?,?,?,?,?)
    ON CONFLICT (activity_id, student_id) DO UPDATE SET url=EXCLUDED.url, updated_at=EXCLUDED.updated_at,
      seconds=CASE WHEN video_watched.url=EXCLUDED.url THEN GREATEST(video_watched.seconds, EXCLUDED.seconds) ELSE EXCLUDED.seconds END,
      done=CASE WHEN video_watched.url=EXCLUDED.url THEN GREATEST(video_watched.done, EXCLUDED.done) ELSE EXCLUDED.done END`, [x.id, req.user!.id, video.url, Math.floor(b.seconds), b.done ? 1 : 0, nowIso()]);
  return { ok: true };
}));

/** Published homework for this student that uses the activity. */
const homeworkWith = async (activityId: string, sid: string) => await filterAsync(await all<any>("SELECT * FROM assignments WHERE activity_id=? AND status='published'", [activityId]), async (a) => await isRecipient(a.id, sid));
// Keep answers as the student works, so timed homework can hand them in when the time runs out.
activities.put("/activities/:id/progress", requireRole("student"), h(async (req) => {
  const x = await actFor(req), u = req.user!;
  const b = parse(z.object({ attempt_id: z.string(), answers: z.record(z.string(), z.any()) }), req.body);
  await tx(async () => {
    await lock(`attempt:${b.attempt_id}`);
    const at = await one<any>("SELECT * FROM activity_attempts WHERE id=? AND student_id=? AND activity_id=?", [b.attempt_id, u.id, x.id]);
    if (!at || at.finished_at) throw badRequest("This attempt has finished. Start again to keep practising.");
    await run("UPDATE activity_attempts SET answers_json=? WHERE id=?", [JSON.stringify({ ...parseJson<any>(at.answers_json, {}), ...stripMeta(b.answers) }), at.id]);
  });
  return { ok: true };
}));

/** The student's view of the questions they can reach, with the level each sits in. */
function playView(type: string, content: any, seedKey: string, passed: string[]) {
  const secs = sectionsOf(type, content);
  if (!secs.length) {
    const view = studentView(type, content, seedKey), video = videoOn(type, content);
    if (!video) return view;
    const at = new Map(content.items.map((i: any) => [i.id, i.at ?? null]));
    return { ...view, video, items: view.items.map((v: any) => ({ ...v, at: at.get(v.id) })) };
  }
  const locked = lockedItemIds(type, content, passed);
  const items = content.items.filter((i: any) => !locked.has(i.id));
  const view = studentView(type, { ...content, items }, seedKey);
  const where = new Map(items.map((i: any) => [i.id, i.section]));
  return { ...view, items: view.items.map((v: any) => ({ ...v, section: where.get(v.id) })), sections: sectionMeta(type, content, passed), passPct: passPctOf(type, content), total: content.items.length };
}
const stripMeta = (a: any) => Object.fromEntries(Object.entries(a ?? {}).filter(([k]) => !k.startsWith("__")));

/** Which answers in a level are right or wrong. Wrong ones get a hint, never the answer, so students fix them and check again. */
function levelFeedback(type: string, content: any, sectionId: string, answers: Record<string, any>, tries: Record<string, number> = {}) {
  const items = content.items.filter((i: any) => i.section === sectionId);
  const results = scoreAttempt(type, { ...content, items }, answers, content.items).results;
  // Count wrong tries per question: from the second wrong try, the teacher's explanation is shown as well.
  const nextTries = { ...tries };
  for (const r of results) if (!r.correct && !r.review) nextTries[r.id] = (nextTries[r.id] ?? 0) + 1;
  const out = results.map((res) => {
    const it = items.find((i: any) => i.id === res.id);
    if (res.correct) return { id: res.id, correct: true, ...(res.spelling ? { spelling: res.spelling } : {}) };
    const second = (nextTries[res.id] ?? 0) >= 2 && typeof it?.explanation === "string" && it.explanation.trim();
    return { id: res.id, correct: false, partly: res.score > 0, review: !!res.review, tries: nextTries[res.id] ?? 0, ...(res.review ? { hint: "Your teacher will check this one." } : hintFor(type, it, answers[res.id], res)), ...(second ? { explanation: it.explanation.trim() } : {}) };
  });
  return { items: out, tries: nextTries };
}
// A level's score, to open the next one, and which answers were wrong, each with a hint (not the answer).
activities.post("/activities/:id/section", requireRole("student"), h(async (req) => {
  const x = await actFor(req);
  const b = parse(z.object({ attempt_id: z.string(), section_id: z.string(), answers: z.record(z.string(), z.any()) }), req.body);
  const content = parseJson<any>(x.content_json, { items: [] });
  const pass = passPctOf(x.type, content);
  if (pass === null) throw badRequest("This activity has no pass mark between levels.");
  return await tx(async () => {
    await lock(`attempt:${b.attempt_id}`);
    const at = await one<any>("SELECT * FROM activity_attempts WHERE id=? AND student_id=? AND activity_id=?", [b.attempt_id, req.user!.id, x.id]);
    if (!at || at.finished_at) throw badRequest("This attempt has finished. Start again to keep practising.");
    const saved = parseJson<any>(at.answers_json, {});
    const passed: string[] = saved.__passed ?? [];
    if (!unlockedIds(x.type, content, passed).has(b.section_id)) throw badRequest("That level is still locked.");
    const mine = new Set(content.items.filter((i: any) => i.section === b.section_id).map((i: any) => i.id));
    const answers = Object.fromEntries(Object.entries(b.answers).filter(([k]) => mine.has(k)));
    const r = scoreSection(x.type, content, b.section_id, answers);
    const ok = r.pct >= pass;
    const { items, tries } = levelFeedback(x.type, content, b.section_id, answers, saved.__tries ?? {});
    const nowPassed = ok && !passed.includes(b.section_id) ? [...passed, b.section_id] : passed;
    await run("UPDATE activity_attempts SET answers_json=? WHERE id=?", [JSON.stringify({ ...saved, ...answers, __passed: nowPassed, __tries: tries }), at.id]);
    return { ...r, pass_pct: pass, passed: ok, items, view: playView(x.type, content, at.id, nowPassed) };
  });
}));

// Instant feedback on one item (does not finish the attempt).
activities.post("/activities/:id/check", requireRole("student"), h(async (req) => {
  const x = await actFor(req);
  const b = parse(z.object({ attempt_id: z.string(), item_id: z.string(), answer: z.any() }), req.body);
  const at = await one<any>("SELECT * FROM activity_attempts WHERE id=? AND student_id=? AND activity_id=?", [b.attempt_id, req.user!.id, x.id]);
  if (!at || at.finished_at) throw badRequest("This attempt has finished. Start again to keep practising.");
  const content = parseJson<any>(x.content_json, { items: [] });
  const item = content.items.find((i: any) => i.id === b.item_id);
  if (!item) throw notFound();
  // With a pass mark between levels, answers are only checked level by level (instant feedback would give them away).
  if (passPctOf(x.type, content) !== null) throw badRequest("Check your answers for the whole level instead.");
  const r = checkItem(x.type, content, item, b.answer, at.id);
  const answers = parseJson<any>(at.answers_json, {}); answers[b.item_id] = b.answer;
  await run("UPDATE activity_attempts SET answers_json=? WHERE id=?", [JSON.stringify(answers), at.id]);
  return r;
}));

activities.post("/activities/:id/finish", requireRole("student"), h(async (req) => {
  const x = await actFor(req), sid = req.user!.id;
  const b = parse(z.object({ attempt_id: z.string(), answers: z.record(z.string(), z.any()), difficult: z.array(z.string()).optional() }), req.body);
  await settleActivity(x.id, sid);
  const at = await one<any>("SELECT * FROM activity_attempts WHERE id=? AND student_id=? AND activity_id=?", [b.attempt_id, sid, x.id]);
  if (!at) throw notFound("Attempt not found.");
  if (at.finished_at) return { ...await studentResult(x, at, sid), already: true };
  const before = await stopFor(x.id, sid);
  const done = await finishAttempt(sid, x, at, b.answers, b.difficult);
  const after = before && await stopFor(x.id, sid);
  if (!after) return done;
  // What this game did on the quest map: its best stars, and the stop it has just opened.
  const next = !before.stop.stars && after.stop.stars ? after.stage.stops.find((p) => p.id === after.stage.next && !before.stage.stops.find((q) => q.id === p.id)?.open) : null;
  return { ...done, quest: { id: x.id, pass_pct: after.pass_pct, two_pct: after.two_pct, stars: after.stop.stars, first: !before.stop.stars && after.stop.stars > 0, next: next ? { boss: next.boss, title: next.title } : null } };
}));

/** Nothing left to learn from the answers: every scored question is right. */
const allRight = (results: any[]) => results.every((r) => r.correct || r.open);
/** Results as the student may see them now: with the answers, or with hints where an answer is wrong. */
function shown(x: any, content: any, answers: Record<string, any>, payload: any, state: AnswerState) {
  if (x.type === "flashcards") return payload;
  return { ...payload, answers: state, results: state.open ? payload.results : payload.results.map((r: any) => closed(x.type, content.items.find((i: any) => i.id === r.id), x.type === "matching" ? answers.pairs?.[r.id] : answers[r.id], r)) };
}
/** A finished attempt, read back for the student who played it. */
async function studentResult(x: any, at: any, sid: string) {
  return shown(x, parseJson<any>(x.content_json, { items: [] }), parseJson<any>(at.answers_json, {}), { ...JSON.parse(at.results_json), practice: !Number(at.counts) }, await answerState(at, sid));
}
// The student opens the correct answers of a finished game. From then on, today's replays are practice.
activities.post("/activities/:id/answers", requireRole("student"), h(async (req) => {
  const x = await actFor(req), sid = req.user!.id;
  const b = parse(z.object({ attempt_id: z.string() }), req.body);
  const at = await one<any>("SELECT * FROM activity_attempts WHERE id=? AND student_id=? AND activity_id=? AND finished_at IS NOT NULL", [b.attempt_id, sid, x.id]);
  if (!at) throw notFound("Attempt not found.");
  const state = await answerState(at, sid);
  if (!state.can) throw badRequest(state.why === "homework" ? "This is homework you can still do again. The answers open after your last try." : "Pass this activity first, or try it 3 times, to see the answers.");
  if (!at.answers_seen_at) {
    at.answers_seen_at = nowIso();
    await run("UPDATE activity_attempts SET answers_seen_at=? WHERE id=?", [at.answers_seen_at, at.id]);
    await run("UPDATE mistakes SET due_at=? WHERE student_id=? AND source_type='activity' AND source_id=? AND mastered=0 AND due_at > ?", [nowIso(), sid, x.id, nowIso()]);
  }
  return studentResult(x, at, sid);
}));

/** Put a question in the student's mistake notebook, or bring it back if they had mastered it. */
export const saveMistake = (sid: string, source: "flashcard" | "activity", x: any, item: any, qa: { question: string; answer: string }, answer: unknown, due = nowIso()) =>
  run(`INSERT INTO mistakes (id, student_id, source_type, source_id, item_ref, course_id, topic_id, question, my_answer, correct_answer, explanation, due_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(student_id, source_type, source_id, item_ref) DO UPDATE SET mastered=0, due_at=excluded.due_at, my_answer=excluded.my_answer`,
    [uid("mk_"), sid, source, x.id, item.id, x.course_id, x.topic_id, qa.question, fmtAnswer(answer), qa.answer, item.explanation ?? null, due, nowIso()]);

/** Score an attempt, reward it and count it for any homework that uses the activity. Also called when a timed homework runs out. */
export async function finishAttempt(sid: string, x: any, at: any, given: Record<string, any>, difficult?: string[]) {
  const u = { id: sid }, b = { answers: given, difficult };
  const content = parseJson<any>(x.content_json, { items: [] });
  // Questions in levels the student hasn't opened count as unanswered, and their answers stay hidden.
  const locked = lockedItemIds(x.type, content, parseJson<any>(at.answers_json, {}).__passed ?? []);
  b.answers = decodeAnswers(x.type, content, stripMeta(Object.fromEntries(Object.entries(b.answers).filter(([k]) => !locked.has(k)))), at.id);
  const scored = scoreAttempt(x.type, content, b.answers);
  // Played after opening the answers today: practice, so it can't raise the stars.
  const practice = await seenToday(x.id, sid), perfect = allRight(scored.results);
  const spent = Math.round((Date.now() - new Date(at.started_at).getTime()) / 1000);
  const R = (await getSettings()).rewards;
  const sectionOf = new Map(content.items.map((i: any) => [i.id, i.section]));
  const results = scored.results.filter((r) => !locked.has(r.id)).map((r) => ({ ...r, ...(sectionOf.get(r.id) ? { section: sectionOf.get(r.id) } : {}), ...(x.type === "flashcards" ? {} : { question: itemQuestion(x.type, content.items.find((i: any) => i.id === r.id)).question }) }));
  const secs = sectionsOf(x.type, content);
  const payload = { results, score: scored.score, max: scored.max, time_spent_sec: spent, ...(secs.length ? { sections: secs, locked_count: locked.size } : {}) };
  await tx(async () => {
    await lock(`attempt:${at.id}`);
    if ((await one<any>("SELECT finished_at FROM activity_attempts WHERE id=?", [at.id]))?.finished_at) throw conflict("This attempt was already finished.");
    await run("UPDATE activity_attempts SET finished_at=?, score=?, max_score=?, time_spent_sec=?, answers_json=?, results_json=?, counts=?, answers_seen_at=? WHERE id=? AND finished_at IS NULL", [nowIso(), scored.score, scored.max, spent, JSON.stringify(b.answers), JSON.stringify(payload), practice ? 0 : 1, (perfect || practice) && x.type !== "flashcards" ? nowIso() : null, at.id]);
    // Mistakes → notebook (flashcards: the ones marked "again" / difficult).
    const wrong = x.type === "flashcards" ? content.items.filter((i: any) => b.answers[i.id] === "again" || b.difficult?.includes(i.id)) : scored.results.filter((r) => !r.correct && !r.review && r.max > 0 && !locked.has(r.id)).map((r) => content.items.find((i: any) => i.id === r.id));
    for (const item of wrong.filter(Boolean)) {
      const qa = itemQuestion(x.type, item);
      await saveMistake(u.id, x.type === "flashcards" ? "flashcard" : "activity", x, item, qa, x.type === "flashcards" ? null : answerText(x.type, item, b.answers, content.items), x.type === "flashcards" || practice ? nowIso() : tomorrow());
    }
  });
  // Rewards: only for genuine effort (minimum time, daily cap), once per activity; perfect bonus once.
  const rewards: string[] = [];
  const minTime = Math.min(R.minActivitySeconds, 3 * Math.max(1, content.items.length));
  const doneToday = (await one<any>("SELECT n FROM daily_counters WHERE student_id=? AND day=? AND key='activity'", [u.id, today()]))?.n ?? 0;
  await touchStreak(u.id); await bump(u.id, "activity");
  if (x.type === "flashcards") await bump(u.id, "review", content.items.length);
  if (spent >= minTime && doneToday < R.dailyActivityCap) {
    if (await grant(u.id, `act:${x.id}`, R.activityComplete.xp, R.activityComplete.coins, `Completed: ${x.title}`, 4)) rewards.push(`+${R.activityComplete.xp} XP · +${R.activityComplete.coins} coins`);
    if (!practice && scored.max > 0 && scored.score >= scored.max && await grant(u.id, `act-perfect:${x.id}`, R.activityPerfect.xp, R.activityPerfect.coins, `Perfect: ${x.title}`, 4)) { rewards.push("Perfect score bonus!"); await petEvent(u.id, "celebrate"); }
  } else if (spent < minTime) rewards.push("Take your time — rewards are given for careful practice.");
  await checkAchievements(u.id);
  // Homework linked to this activity → submission (auto-scored; teacher releases).
  // Each finished play is one attempt, up to the assignment's attempt limit ("students may retry"). The gradebook uses the latest.
  for (const a of await homeworkWith(x.id, u.id))
    await recordActivity(a, u.id, { score: scored.score, max: scored.max + scored.open, review: scored.results.some((r) => r.review), answers: b.answers, attempt_id: at.id }, async () => {
      if (a.kind === "mixed") return (await canSubmit(a, u.id)).ok;
      return Number((await one<{ n: number }>("SELECT COUNT(*) n FROM submissions WHERE assignment_id=? AND student_id=? AND submitted_at IS NOT NULL", [a.id, u.id]))!.n) < Number(a.max_attempts ?? 1);
    });
  return { ...await studentResult(x, (await one<any>("SELECT * FROM activity_attempts WHERE id=?", [at.id]))!, sid), rewards };
}
const fmtAnswer = (v: any) => v === undefined || v === null ? null : typeof v === "string" ? v : Array.isArray(v) ? v.join(", ") : typeof v === "boolean" ? (v ? "True" : "False") : JSON.stringify(v);

// Teacher: per-activity analytics (completion, average, hardest items).
activities.get("/activities/:id/analytics", staff, h(async (req) => {
  const x = await actFor(req);
  const content = parseJson<any>(x.content_json, { items: [] });
  const attempts = await all<any>("SELECT t.*, u.name FROM activity_attempts t JOIN users u ON u.id=t.student_id WHERE t.activity_id=? AND t.finished_at IS NOT NULL ORDER BY t.finished_at DESC", [x.id]);
  const per: Record<string, { right: number; total: number }> = {}, picks: Record<string, Map<string, { n: number; right: boolean }>> = {}, open: Record<string, { name: string; text: string; at: string }[]> = {};
  for (const t of attempts) {
    const results = parseJson<any>(t.results_json, { results: [] }).results ?? [], answers = parseJson<any>(t.answers_json, null);
    for (const r of results) {
      const item = answers && content.items.find((i: any) => i.id === r.id), text = item ? answerText(x.type, item, answers, content.items) : null;
      if (r.open) { if (text) (open[r.id] ??= []).push({ name: t.name, text, at: t.finished_at }); continue; }
      per[r.id] ??= { right: 0, total: 0 }; per[r.id].total++; if (r.correct) per[r.id].right++;
      if (text === null) continue;
      const m = (picks[r.id] ??= new Map()), seen = m.get(text) ?? { n: 0, right: !!r.correct }; seen.n++; m.set(text, seen);
    }
  }
  const kindOf = (i: any) => (x.type === "practice" ? i.kind : x.type);
  const cls = (await all<any>("SELECT class_id FROM activity_classes WHERE activity_id=?", [x.id])).map((r) => r.class_id);
  const assigned = cls.length ? (await one<{ n: number }>(`SELECT COUNT(DISTINCT student_id) n FROM enrolments WHERE status='active' AND class_id IN (${cls.map(() => "?").join(",")})`, cls))!.n : 0;
  const players = new Set(attempts.map((a) => a.student_id));
  return {
    assigned, completed: players.size, attempts: attempts.length,
    average: attempts.length && attempts[0].max_score ? Math.round(attempts.reduce((t, a) => t + (a.score / Math.max(1, a.max_score)) * 100, 0) / attempts.length) : null,
    avg_time_sec: attempts.length ? Math.round(attempts.reduce((t, a) => t + (a.time_spent_sec ?? 0), 0) / attempts.length) : null,
    items: content.items.filter((i: any) => kindOf(i) !== "open").map((i: any) => ({ id: i.id, picks: [...(picks[i.id] ?? [])].map(([text, p]) => ({ text, ...p })).sort((a, b) => b.n - a.n).slice(0, 6), question: itemQuestion(x.type, i).question, section: sectionsOf(x.type, content).find((s) => s.id === i.section)?.title ?? null, right: per[i.id]?.right ?? 0, total: per[i.id]?.total ?? 0 })).sort((a: any, b: any) => (a.total ? a.right / a.total : 1) - (b.total ? b.right / b.total : 1)),
    open: content.items.filter((i: any) => kindOf(i) === "open").map((i: any) => ({ id: i.id, question: i.prompt, answers: open[i.id] ?? [] })),
    recent: attempts.slice(0, 50).map((a) => ({ id: a.id, name: a.name, score: a.score, max: a.max_score, finished_at: a.finished_at, time_spent_sec: a.time_spent_sec })),
  };
}));
// Teacher: one attempt, question by question, with what the student answered.
activities.get("/activities/:id/attempts/:attempt", staff, h(async (req) => {
  const x = await actFor(req);
  const at = await one<any>("SELECT t.*, u.name FROM activity_attempts t JOIN users u ON u.id=t.student_id WHERE t.id=? AND t.activity_id=? AND t.finished_at IS NOT NULL", [req.params.attempt, x.id]);
  if (!at) throw notFound("Attempt not found.");
  const answers = parseJson<any>(at.answers_json, null);
  return { id: at.id, name: at.name, rows: answers ? answerSheet(x.type, parseJson<any>(x.content_json, { items: [] }), answers, parseJson<any>(at.results_json, { results: [] }).results) : [] };
}));
export { canViewCourse };

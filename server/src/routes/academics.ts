// Courses, topics, classes, enrolments, lessons, attendance, calendar & timetable.
import { videoOf } from "../lib/video.js";
import { VIDEO_LINK_PROBLEM } from "../services/activities/video.js";
import { Router } from "express";
import { z } from "zod";
import crypto from "node:crypto";
import { h, parse, zDate } from "../lib/http.js";
import { all, insert, one, run, tx, update } from "../lib/db.js";
import { requireRole } from "../lib/auth.js";
import { badRequest, conflict, dowOf, forbidden, notFound, nowIso, uid, zonedTime, mapAsync, forEachAsync, filterAsync, parseJson } from "../lib/util.js";
import { canViewCourse, isStaff, staffClassIds, studentClassIds, teachesClass, teachesCourse } from "../lib/access.js";
import { audit } from "../lib/audit.js";
import { config } from "../lib/config.js";
import { setClassFee, thisMonth } from "../services/fees.js";
import { classTopics, studentTopics, classStudentTopics, classAttendance, overdueHomework } from "../services/progress.js";
import { notify } from "../services/notify.js";
import { grant } from "../services/rewards.js";
import { getSettings } from "../lib/settings.js";
import { RepeatRule, describe as describeRepeat, expand } from "../lib/recurrence.js";

export const academics = Router();
const staff = requireRole("teacher", "admin");
const admin = requireRole("admin");
export const joinCode = (prefix: string) => `${prefix.replace(/[^A-Z0-9]/gi, "").slice(0, 3).toUpperCase() || "UP"}-${crypto.randomInt(1000, 9999)}`;

// ───────────────────────── courses
academics.get("/courses", h(async (req) => {
  const u = req.user!;
  const classIds = u.role === "student" ? await studentClassIds(u.id) : await staffClassIds(u);
  const courses = u.role === "admin"
    ? await all<any>("SELECT * FROM courses WHERE archived = 0 ORDER BY name")
    : await all<any>(`SELECT DISTINCT c.* FROM courses c JOIN classes k ON k.course_id = c.id WHERE k.id IN (${classIds.map(() => "?").join(",") || "''"}) ORDER BY c.name`, classIds);
  return await mapAsync(courses, async (c) => {
      const classes = await all<any>(`SELECT k.*, u.name teacher_name, (SELECT COUNT(*) FROM enrolments e WHERE e.class_id=k.id AND e.status='active') students FROM classes k LEFT JOIN users u ON u.id = k.teacher_id
      WHERE k.course_id = ? AND k.archived = 0 ${u.role === "admin" ? "" : `AND k.id IN (${classIds.map(() => "?").join(",") || "''"})`}`, u.role === "admin" ? [c.id] : [c.id, ...classIds]);
      const topics = await all<any>("SELECT id, title, position FROM topics WHERE course_id=? ORDER BY position", [c.id]);
      const withProgress = await mapAsync(classes, async (k) => ({ ...k, schedule: scheduleText(k), repeat: ruleOf(k), join_code: u.role === "student" ? undefined : k.join_code, topics: u.role === "student" ? await studentTopics(k.id, u.id) : await classTopics(k.id) }));
      const next = await one<any>(`SELECT id, title, starts_at FROM lessons WHERE class_id IN (${withProgress.map(() => "?").join(",") || "''"}) AND status='scheduled' AND starts_at > ? ORDER BY starts_at LIMIT 1`, [...withProgress.map((k) => k.id), nowIso()]);
      return { ...c, grading: JSON.parse(c.grading_json), topics, classes: withProgress, next_lesson: next ?? null };
    });
}));

const CourseBody = z.object({
  code: z.string().trim().min(2).max(20), name: z.string().trim().min(2).max(80), subject: z.string().trim().min(2).max(60), level: z.string().max(60).optional().nullable(),
  description: z.string().max(2000).optional().nullable(), colour: z.enum(["primary", "lilac", "success", "warn", "info", "danger"]).optional(), icon: z.string().max(20).optional(),
  grading: z.object({ homework: z.number().min(0), quiz: z.number().min(0), exam: z.number().min(0), essay: z.number().min(0) }).optional(),
});
academics.post("/courses", admin, h(async (req) => {
  const b = parse(CourseBody, req.body);
  if (await one("SELECT 1 FROM courses WHERE code = ?", [b.code])) throw conflict("A course with that code already exists.");
  const id = uid("c_");
  await insert("courses", { id, code: b.code, name: b.name, subject: b.subject, level: b.level, description: b.description, colour: b.colour ?? "primary", icon: b.icon ?? "book", grading_json: JSON.stringify(b.grading ?? { homework: 40, quiz: 20, exam: 30, essay: 10 }), created_at: nowIso() });
  await audit(req, "course.create", "course", id, b);
  return { id };
}));
academics.patch("/courses/:id", staff, h(async (req) => {
  const c = await one<any>("SELECT * FROM courses WHERE id=?", [req.params.id]);
  if (!c) throw notFound();
  if (!await teachesCourse(req.user!, c.id)) throw forbidden();
  const b = parse(CourseBody.partial().extend({ archived: z.boolean().optional() }), req.body);
  if (req.user!.role !== "admin" && (b.code || b.archived !== undefined)) throw forbidden("Only administrators can change course codes or archive courses.");
  const { grading, ...rest } = b;
  await update("courses", c.id, { ...rest, ...(grading ? { grading_json: JSON.stringify(grading) } : {}) });
  await audit(req, "course.update", "course", c.id, b);
  return { ok: true };
}));
academics.get("/courses/:id", h(async (req) => {
  const u = req.user!;
  const c = await one<any>("SELECT * FROM courses WHERE id=?", [req.params.id]);
  if (!c || !await canViewCourse(u, c.id)) throw notFound("Course not found.");
  const topics = await all<any>("SELECT * FROM topics WHERE course_id=? ORDER BY position", [c.id]);
  const classes = (await filterAsync((await all<any>(`SELECT k.*, u.name teacher_name FROM classes k LEFT JOIN users u ON u.id=k.teacher_id WHERE k.course_id=? AND k.archived=0`, [c.id])), async (k) => u.role === "admin" || (u.role === "teacher" ? k.teacher_id === u.id : (await studentClassIds(u.id)).includes(k.id))))
    .map((k) => ({ ...k, schedule: scheduleText(k), repeat: ruleOf(k), join_code: u.role === "student" ? undefined : k.join_code }));
  const myClass = u.role === "student" ? classes[0] : null;
  return {
    ...c, grading: JSON.parse(c.grading_json), topics, classes,
    progress: myClass ? await studentTopics(myClass.id, u.id) : classes[0] ? await classTopics(classes[0].id) : [],
    can_manage: await teachesCourse(u, c.id),
  };
}));

// ───────────────────────── topics
const TopicBody = z.object({ title: z.string().trim().min(1).max(120), description: z.string().max(2000).optional().nullable(), objectives: z.string().max(2000).optional().nullable() });
/** Another topic in the course with the same title, ignoring case and spacing. */
const sameTitle = async (courseId: string, title: string, except?: string) =>
  !!await one("SELECT 1 FROM topics WHERE course_id=? AND lower(regexp_replace(trim(title), '\\s+', ' ', 'g')) = lower(regexp_replace(trim(?), '\\s+', ' ', 'g')) AND id != ?", [courseId, title, except ?? ""]);
academics.post("/courses/:id/topics", staff, h(async (req) => {
  if (!await teachesCourse(req.user!, req.params.id)) throw forbidden();
  const b = parse(TopicBody, req.body);
  if (await sameTitle(req.params.id, b.title)) throw badRequest(`This course already has a topic called "${b.title}".`);
  const pos = (await one<{ p: number }>("SELECT COALESCE(MAX(position), -1) + 1 p FROM topics WHERE course_id=?", [req.params.id]))!.p;
  const id = uid("t_");
  await insert("topics", { id, course_id: req.params.id, ...b, position: pos });
  return { id };
}));
academics.patch("/topics/:id", staff, h(async (req) => {
  const t = await one<any>("SELECT * FROM topics WHERE id=?", [req.params.id]);
  if (!t) throw notFound();
  if (!await teachesCourse(req.user!, t.course_id)) throw forbidden();
  const b = parse(TopicBody.partial(), req.body);
  if (b.title && await sameTitle(t.course_id, b.title, t.id)) throw badRequest(`This course already has a topic called "${b.title}".`);
  await update("topics", t.id, b);
  return { ok: true };
}));
academics.post("/courses/:id/topics/order", staff, h(async (req) => {
  if (!await teachesCourse(req.user!, req.params.id)) throw forbidden();
  const b = parse(z.object({ ids: z.array(z.string()) }), req.body);
  await tx(async () => await forEachAsync(b.ids, async (id, i) => await run("UPDATE topics SET position=? WHERE id=? AND course_id=?", [i, id, req.params.id])));
  return { ok: true };
}));
academics.delete("/topics/:id", staff, h(async (req) => {
  const t = await one<any>("SELECT * FROM topics WHERE id=?", [req.params.id]);
  if (!t) throw notFound();
  if (!await teachesCourse(req.user!, t.course_id)) throw forbidden();
  await run("DELETE FROM topics WHERE id=?", [t.id]);
  await audit(req, "topic.delete", "topic", t.id, { title: t.title });
  return { ok: true };
}));

// ───────────────────────── classes
academics.get("/classes", h(async (req) => {
  const u = req.user!;
  const ids = u.role === "student" ? await studentClassIds(u.id) : await staffClassIds(u);
  if (!ids.length) return [];
  return (await all<any>(`SELECT k.*, c.name course_name, c.colour, c.icon, u.name teacher_name, (SELECT COUNT(*) FROM enrolments e WHERE e.class_id=k.id AND e.status='active') students,
    (SELECT COUNT(*) FROM activity_classes ac JOIN activities x ON x.id=ac.activity_id WHERE ac.class_id=k.id AND x.status='published') games,
    (SELECT MIN(l.starts_at) FROM lessons l WHERE l.class_id=k.id AND l.status='scheduled' AND l.starts_at > ?) next_lesson_at
    FROM classes k JOIN courses c ON c.id=k.course_id LEFT JOIN users u ON u.id=k.teacher_id WHERE k.id IN (${ids.map(() => "?").join(",")}) ORDER BY c.name, k.name`, [nowIso(), ...ids]))
    .map((k) => ({ ...k, schedule: scheduleText(k), repeat: ruleOf(k), join_code: u.role === "student" ? undefined : k.join_code }));
}));

academics.get("/classes/:id", staff, h(async (req) => {
  const k = await one<any>(`SELECT k.*, c.name course_name, c.colour, u.name teacher_name FROM classes k JOIN courses c ON c.id=k.course_id LEFT JOIN users u ON u.id=k.teacher_id WHERE k.id=?`, [req.params.id]);
  if (!k) throw notFound();
  if (!await teachesClass(req.user!, k.id)) throw forbidden();
  const people = await all<any>(`SELECT u.id, u.name, u.email, e.start_date, e.status, sp.year_level, sp.guardian_name, sp.guardian_email FROM enrolments e JOIN users u ON u.id=e.student_id
    LEFT JOIN student_profiles sp ON sp.user_id=u.id WHERE e.class_id=? ORDER BY e.status, u.name`, [k.id]);
  const ids = people.map((s) => s.id);
  const [allTopics, allAtt, overdue, avgs] = await Promise.all([classStudentTopics(k.id, ids), classAttendance(k.id, ids), overdueHomework(k.id, ids),
    ids.length ? all<any>(`SELECT s.student_id, AVG(s.score*100.0/NULLIF(s.max_score,0)) p FROM submissions s JOIN assignment_classes ac ON ac.assignment_id=s.assignment_id AND ac.class_id=?
      WHERE s.student_id IN (${ids.map(() => "?").join(",")}) AND s.status='released' GROUP BY s.student_id`, [k.id, ...ids]) : Promise.resolve([] as any[])]);
  const roster = people.map((s) => {
      const topics = allTopics.get(s.id) ?? [];
      const att = allAtt.get(s.id)!;
      const avg = avgs.find((r) => r.student_id === s.id)?.p;
      // Every overdue homework not handed in, including homework that isn't linked to a topic.
      const missing = overdue.get(s.id)?.length ?? 0;
      const flags = [...(att.rate !== null && att.rate < 85 ? [`Attendance ${att.rate}%`] : []), ...(missing ? [`${missing} homework missing`] : []), ...(avg !== null && avg !== undefined && avg < 55 ? [`Average ${Math.round(avg)}%`] : []), ...topics.filter((t) => t.student?.state === "catchup").map((t) => `Catch up: ${t.title}`)];
      return { ...s, attendance: att, average: avg === null || avg === undefined ? null : Math.round(avg), flags, topics, missing_homework: overdue.get(s.id) ?? [] };
    });
  return { ...k, schedule: scheduleText(k), repeat: ruleOf(k), roster, topics: await classTopics(k.id) };
}));

/** "Location" (stored in the room column): a room, an address or "Online". */
const zLocation = z.string().trim().max(120).nullable().optional().transform((v) => v || null);
/** Meeting or info link: http(s) only, so a link can never run script. */
const zLink = z.string().trim().max(500).nullable().optional().transform((v) => v || null)
  .refine((v) => !v || /^https?:\/\/[^\s]+$/i.test(v), "Links must start with http:// or https://");
/** Slides for a lesson: named links, http(s) only. */
const zSlides = z.array(z.object({ title: z.string().trim().max(120).default(""), url: z.string().trim().max(2000).regex(/^https?:\/\/\S+$/i, "Links must start with http:// or https://") })).max(10).optional();
const zVideos = z.array(z.object({ title: z.string().trim().max(120).default(""), url: z.string().trim().max(2000).refine((u) => !!videoOf(u), VIDEO_LINK_PROBLEM) })).max(10).optional();
const withLinks = ({ slides_json, videos_json, ...l }: any) => ({ ...l, slides: parseJson<{ title: string; url: string }[]>(slides_json, []), videos: parseJson<{ title: string; url: string }[]>(videos_json, []) });
const ClassBody = z.object({
  course_id: z.string(), name: z.string().trim().min(1).max(80), teacher_id: z.string().nullable().optional(), room: zLocation, link_url: zLink,
  repeat: RepeatRule.nullable().optional(), alert_min: z.number().int().min(0).max(10080).nullable().optional(),
  day_of_week: z.number().int().min(0).max(6).nullable().optional(), start_time: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(), duration_min: z.number().int().min(15).max(480).optional(),
  term_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), term_end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), fee_cents: z.number().int().min(0).optional(),
  fee_mode: z.enum(["lesson", "month", "term", "custom"]).optional(), // how fee_cents is charged: per lesson attended, per month, per term, or the tutor's own arrangement
  generate_lessons: z.boolean().optional(),
});
academics.post("/classes", admin, h(async (req) => {
  const b = parse(ClassBody, req.body);
  const c = await one<any>("SELECT * FROM courses WHERE id=?", [b.course_id]);
  if (!c) throw badRequest("Course not found.");
  if (b.teacher_id && !await one("SELECT 1 FROM users WHERE id=? AND role IN ('teacher','admin') AND status='active'", [b.teacher_id])) throw badRequest("Choose a teacher or administrator account."); // administrators can teach too
  const id = uid("k_");
  let code = joinCode(c.code); while (await one("SELECT 1 FROM classes WHERE join_code=?", [code])) code = joinCode(c.code);
  const { generate_lessons, repeat, ...rest } = b;
  await insert("classes", { id, ...rest, ...repeatCols(repeat, b.term_start), duration_min: b.duration_min ?? 90, fee_cents: b.fee_cents ?? 0, join_code: code, created_at: nowIso() });
  const warnings = generate_lessons ? await generateLessons(id) : [];
  await audit(req, "class.create", "class", id, b);
  return { id, join_code: code, warnings };
}));
academics.patch("/classes/:id", staff, h(async (req) => {
  const k = await one<any>("SELECT * FROM classes WHERE id=?", [req.params.id]);
  if (!k) throw notFound();
  if (!await teachesClass(req.user!, k.id)) throw forbidden();
  const b = parse(ClassBody.partial().extend({ archived: z.boolean().optional() }), req.body);
  if (req.user!.role !== "admin" && (b.teacher_id !== undefined || b.course_id || ((b.fee_cents !== undefined || b.fee_mode !== undefined || b.archived !== undefined) && !(await getSettings()).centre.tutorsManage))) throw forbidden("Only administrators can change teacher, course, fees or archive classes.");
  const { generate_lessons, repeat, fee_cents, fee_mode, ...rest } = b;
  const before = { room: k.room, link_url: k.link_url };
  await update("classes", k.id, { ...rest, ...(repeat !== undefined ? repeatCols(repeat, b.term_start ?? k.term_start) : {}) });
  // A new fee counts from this month; months already billed keep the old one.
  const fee = { fee_mode: fee_mode ?? k.fee_mode, fee_cents: fee_cents ?? Number(k.fee_cents), note: k.fee_note };
  if (fee.fee_mode !== k.fee_mode || fee.fee_cents !== Number(k.fee_cents)) await setClassFee(k.id, thisMonth(), fee, req.user!.id);
  // Upcoming lessons that still use the class's old location/link follow the new one; lessons edited one by one keep theirs.
  const now = nowIso();
  if (b.room !== undefined && b.room !== before.room) await run("UPDATE lessons SET room=? WHERE class_id=? AND status='scheduled' AND starts_at>? AND COALESCE(room,'')=COALESCE(?,'')", [b.room, k.id, now, before.room]);
  if (b.link_url !== undefined && b.link_url !== before.link_url) await run("UPDATE lessons SET link_url=? WHERE class_id=? AND status='scheduled' AND starts_at>? AND COALESCE(link_url,'')=COALESCE(?,'')", [b.link_url, k.id, now, before.link_url]);
  if (b.teacher_id && b.teacher_id !== k.teacher_id && b.teacher_id !== req.user!.id) await notify(b.teacher_id, "class", `You've been assigned to ${k.name}`, null, `/teach/classes/${k.id}`);
  await audit(req, "class.update", "class", k.id, b);
  return { ok: true, warnings: generate_lessons ? await generateLessons(k.id, true) : [] };
}));
/** Archived courses and classes, so administrators can find and restore them. */
academics.get("/archived", admin, h(async () => ({
  courses: await all<any>(`SELECT c.id, c.name, c.code, c.colour, c.icon, (SELECT COUNT(*) FROM classes k WHERE k.course_id=c.id) classes FROM courses c WHERE c.archived=1 ORDER BY c.name`),
  classes: await all<any>(`SELECT k.id, k.name, k.course_id, c.name course_name, c.colour, c.archived course_archived, u.name teacher_name,
      (SELECT COUNT(*) FROM enrolments e WHERE e.class_id=k.id AND e.status='active') students,
      (SELECT MAX(starts_at) FROM lessons l WHERE l.class_id=k.id) last_lesson
    FROM classes k JOIN courses c ON c.id=k.course_id LEFT JOIN users u ON u.id=k.teacher_id WHERE k.archived=1 ORDER BY c.name, k.name`),
})));

academics.post("/classes/:id/join-code", staff, h(async (req) => {
  const k = await one<any>("SELECT k.*, c.code FROM classes k JOIN courses c ON c.id=k.course_id WHERE k.id=?", [req.params.id]);
  if (!k || !await teachesClass(req.user!, k.id)) throw forbidden();
  let code = joinCode(k.code); while (await one("SELECT 1 FROM classes WHERE join_code=?", [code])) code = joinCode(k.code);
  await run("UPDATE classes SET join_code=? WHERE id=?", [code, k.id]);
  return { join_code: code };
}));

function repeatCols(repeat: RepeatRule | null | undefined, start: string | null | undefined) {
  if (!repeat) return { repeat_json: null };
  const weekday = repeat.freq === "weekly" ? (repeat.days.length ? Math.min(...repeat.days) : start ? dowOf(start) : null) : null;
  return { repeat_json: JSON.stringify(repeat), day_of_week: weekday };
}
/** The class's repeat rule. Classes made before repeats existed were weekly on day_of_week. */
function ruleOf(k: any): RepeatRule | null {
  if (k.repeat_json) { try { return RepeatRule.parse(JSON.parse(k.repeat_json)); } catch { return null; } }
  return k.day_of_week === null || k.day_of_week === undefined ? null : RepeatRule.parse({ freq: "weekly", days: [k.day_of_week], ends: "on" });
}
const prettyDay = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
function scheduleText(k: any): string | null {
  const r = ruleOf(k);
  if (!r || !k.term_start) return null;
  const ends = r.freq === "none" ? "" : r.ends === "after" ? ` · ${r.count} times` : r.ends === "on" && k.term_end ? ` · until ${prettyDay(k.term_end)}` : "";
  return `${describeRepeat(r, k.term_start)}${k.start_time ? ` at ${k.start_time}` : ""}${ends}`;
}

/** Dates a repeat rule produces, for the class editor's preview. */
academics.post("/schedule/preview", staff, h((req) => {
  const b = parse(z.object({ repeat: RepeatRule, start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional() }), req.body);
  const days = expand(b.repeat, b.start, b.end);
  return { count: days.length, first: days.slice(0, 6), last: days.at(-1) ?? null, text: describeRepeat(b.repeat, b.start) };
}));

/**
 * Creates the lessons the class's repeat rule asks for, skipping ones that already exist; returns clash warnings.
 * With `replace`, upcoming lessons that no longer fit the schedule are removed — but only untouched ones
 * (no register, notes, slides, videos, materials or homework); anything with work attached is kept and reported.
 */
async function generateLessons(classId: string, replace = false): Promise<string[]> {
  const k = (await one<any>("SELECT * FROM classes WHERE id=?", [classId]))!;
  const rule = ruleOf(k);
  if (!rule || !k.start_time || !k.term_start) return ["Lessons weren't created: set the start date, time and repeat first."];
  if (rule.freq !== "none" && rule.ends === "on" && !k.term_end) return ["Lessons weren't created: choose when the repeat ends."];
  const topics = await all<any>("SELECT id, title FROM topics WHERE course_id=? ORDER BY position", [k.course_id]);
  const warnings: string[] = [];
  const days = expand(rule, k.term_start, k.term_end);
  const wanted = new Set<string>();
  let i = (await one<{ n: number }>("SELECT COUNT(*) n FROM lessons WHERE class_id=?", [classId]))!.n;
  await tx(async () => {
    for (const day of days) {
      const start = zonedTime(day, k.start_time, config.timezone), end = new Date(start.getTime() + k.duration_min * 60_000);
      wanted.add(start.toISOString());
      // Skip occurrences that already have a lesson — including ones moved to another day or cancelled.
      if (await one("SELECT 1 FROM lessons WHERE class_id=? AND (series_at=? OR (series_at IS NULL AND starts_at=?))", [classId, start.toISOString(), start.toISOString()])) continue;
      const cs = await findConflicts(k.teacher_id, k.room, start.toISOString(), end.toISOString(), null, classId);
      if (cs.length) warnings.push(`${day}: ${cs[0]}`);
      const t = topics.length ? topics[Math.min(topics.length - 1, Math.floor(i / 2))] : null;
      await insert("lessons", { id: uid("l_"), class_id: classId, topic_id: t?.id ?? null, title: t ? t.title : `Lesson ${i + 1}`, starts_at: start.toISOString(), ends_at: end.toISOString(), series_at: start.toISOString(), room: k.room, link_url: k.link_url ?? null, status: "scheduled" });
      i++;
    }
    if (replace) {
      for (const l of await all<any>("SELECT * FROM lessons WHERE class_id=? AND status IN ('scheduled','cancelled') AND starts_at>? AND series_at IS NOT NULL", [classId, nowIso()])) {
        if (wanted.has(l.series_at)) continue;
        const used = l.attendance_recorded_at || l.notes || l.slides_json || l.videos_json || await one("SELECT 1 FROM materials WHERE lesson_id=?", [l.id]) || await one("SELECT 1 FROM assignments WHERE lesson_id=?", [l.id]);
        if (used) warnings.push(`${l.starts_at.slice(0, 10)}: “${l.title}” no longer fits the schedule but has work attached, so it was kept.`);
        else await run("DELETE FROM lessons WHERE id=?", [l.id]);
      }
    }
  });
  return warnings;
}

/** "Wed 27 Jan, 16:00" in the centre's time zone, for notifications. */
export const lessonWhen = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: config.timezone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export async function findConflicts(teacherId: string | null, room: string | null, start: string, end: string, excludeLesson: string | null, classId?: string): Promise<string[]> {
  const rows = await all<any>(`SELECT l.id, l.title, l.starts_at, l.room, k.name class_name, k.teacher_id, u.name teacher_name FROM lessons l JOIN classes k ON k.id=l.class_id LEFT JOIN users u ON u.id = k.teacher_id
    WHERE l.status != 'cancelled' AND l.starts_at < ? AND l.ends_at > ? AND (?::text IS NULL OR l.id != ?) AND (?::text IS NULL OR l.class_id != ?)`, [end, start, excludeLesson, excludeLesson, classId ?? null, classId ?? null]);
  const out: string[] = [];
  for (const r of rows) {
    if (teacherId && r.teacher_id === teacherId) out.push(`${r.teacher_name} is already teaching ${r.class_name} at that time.`);
    else if (room && r.room && r.room.toLowerCase() === room.toLowerCase()) out.push(`${r.room} is booked by ${r.class_name}.`);
  }
  return out;
}

// ───────────────────────── enrolment
academics.post("/classes/:id/enrol", staff, h(async (req) => {
  const k = await one<any>("SELECT * FROM classes WHERE id=?", [req.params.id]);
  if (!k || !await teachesClass(req.user!, k.id)) throw forbidden();
  const b = parse(z.object({ student_ids: z.array(z.string()).min(1), start_date: z.string().optional() }), req.body);
  let added = 0;
  await tx(async () => {
    for (const sid of b.student_ids) {
      if (!await one("SELECT 1 FROM users WHERE id=? AND role='student'", [sid])) throw badRequest("Only student accounts can be enrolled.");
      const ex = await one<any>("SELECT * FROM enrolments WHERE class_id=? AND student_id=?", [k.id, sid]);
      if (ex) { if (ex.status !== "active") { await run("UPDATE enrolments SET status='active', end_date=NULL WHERE id=?", [ex.id]); added++; } continue; }
      await insert("enrolments", { id: uid("en_"), class_id: k.id, student_id: sid, start_date: b.start_date ?? nowIso().slice(0, 10) });
      await notify(sid, "class", `You've joined ${k.name}`, null, "/learn");
      added++;
    }
  });
  await audit(req, "enrol.add", "class", k.id, { students: b.student_ids });
  return { added };
}));
academics.delete("/classes/:id/enrol/:sid", staff, h(async (req) => {
  if (!await teachesClass(req.user!, req.params.id)) throw forbidden();
  await run("UPDATE enrolments SET status='left', end_date=? WHERE class_id=? AND student_id=?", [nowIso().slice(0, 10), req.params.id, req.params.sid]);
  await audit(req, "enrol.remove", "class", req.params.id, { student: req.params.sid });
  return { ok: true };
}));
academics.post("/join", requireRole("student"), h(async (req) => {
  const b = parse(z.object({ code: z.string().trim().min(3) }), req.body);
  const k = await one<any>("SELECT * FROM classes WHERE join_code=? AND archived=0", [b.code.toUpperCase()]);
  if (!k) throw badRequest("That class code wasn't recognised. Check it with your teacher.");
  const ex = await one<any>("SELECT * FROM enrolments WHERE class_id=? AND student_id=?", [k.id, req.user!.id]);
  if (ex?.status === "active") return { id: k.id, name: k.name, already: true };
  if (ex) await run("UPDATE enrolments SET status='active', end_date=NULL WHERE id=?", [ex.id]);
  else await insert("enrolments", { id: uid("en_"), class_id: k.id, student_id: req.user!.id, start_date: nowIso().slice(0, 10) });
  if (k.teacher_id) await notify(k.teacher_id, "class", `${req.user!.name} joined ${k.name}`, null, `/teach/classes/${k.id}`);
  await audit(req, "enrol.join_code", "class", k.id);
  return { id: k.id, name: k.name };
}));

// ───────────────────────── lessons
const scopeClassIds = async (req: any) => (req.user.role === "student" ? await studentClassIds(req.user.id) : await staffClassIds(req.user));

academics.get("/lessons", h(async (req) => {
  const q = parse(z.object({ from: zDate.optional(), to: zDate.optional(), class_id: z.string().optional() }), req.query);
  let ids = await scopeClassIds(req);
  if (q.class_id) ids = ids.filter((i) => i === q.class_id);
  if (!ids.length) return [];
  return (await all<any>(`SELECT l.*, k.name class_name, k.course_id, c.name course_name, c.colour, t.title topic_title FROM lessons l JOIN classes k ON k.id=l.class_id JOIN courses c ON c.id=k.course_id
    LEFT JOIN topics t ON t.id=l.topic_id WHERE l.class_id IN (${ids.map(() => "?").join(",")}) AND l.starts_at >= ? AND l.starts_at < ? ORDER BY l.starts_at`,
    [...ids, q.from ?? "0000", q.to ?? "9999"])).map(withLinks);
}));

academics.get("/lessons/:id", h(async (req) => {
  const row = await one<any>(`SELECT l.*, k.name class_name, k.course_id, k.teacher_id, c.name course_name, c.colour, t.title topic_title, t.objectives topic_objectives FROM lessons l JOIN classes k ON k.id=l.class_id
    JOIN courses c ON c.id=k.course_id LEFT JOIN topics t ON t.id=l.topic_id WHERE l.id=?`, [req.params.id]);
  if (!row || !(await scopeClassIds(req)).includes(row.class_id)) throw notFound("Lesson not found.");
  const l = withLinks(row);
  const u = req.user!;
  const materials = await all<any>("SELECT id, title, kind, created_at FROM materials WHERE lesson_id=? AND (visible=1 OR ?)", [l.id, isStaff(u) ? 1 : 0]);
  const assignments = await all<any>(`SELECT a.id, a.title, a.kind, a.due_at, a.status FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id AND ac.class_id=? WHERE a.lesson_id=? ${isStaff(u) ? "" : "AND a.status='published'"}`, [l.class_id, l.id]);
  if (u.role === "student") { const { notes, ...open } = l; return { ...open, materials, assignments,
    my_feedback: await one("SELECT effort, went_well, next_step FROM lesson_feedback WHERE lesson_id=? AND student_id=?", [l.id, u.id]) ?? null,
    request: await one<any>("SELECT id, status, reason, reply, options_json FROM reschedule_requests WHERE lesson_id=? AND student_id=? AND status!='withdrawn' ORDER BY created_at DESC LIMIT 1", [l.id, u.id]).then((r) => (r ? { ...r, options: JSON.parse(r.options_json) } : null)),
    my_attendance: await one("SELECT status, note FROM attendance WHERE lesson_id=? AND student_id=?", [l.id, u.id]) ?? null }; }
  const roster = await all<any>(`SELECT u.id, u.name, a.status, a.note, f.effort, f.went_well, f.next_step, f.private_note FROM enrolments e JOIN users u ON u.id=e.student_id LEFT JOIN attendance a ON a.lesson_id=? AND a.student_id=u.id LEFT JOIN lesson_feedback f ON f.lesson_id=? AND f.student_id=u.id
    WHERE e.class_id=? AND (e.status='active' OR a.status IS NOT NULL) AND e.start_date <= substr(?,1,10) ORDER BY u.name`, [l.id, l.id, l.class_id, l.starts_at]);
  const requests = (await all<any>("SELECT r.id, r.student_id, u.name, r.reason, r.options_json, r.created_at FROM reschedule_requests r JOIN users u ON u.id=r.student_id WHERE r.lesson_id=? AND r.status='open' ORDER BY r.created_at", [l.id])).map((r) => ({ ...r, options: JSON.parse(r.options_json) }));
  return { ...l, materials, assignments, roster, requests, can_manage: await teachesClass(u, l.class_id) };
}));

const LessonBody = z.object({
  title: z.string().trim().min(1).max(120), topic_id: z.string().nullable().optional(), starts_at: zDate, duration_min: z.number().int().min(10).max(600).optional(),
  room: zLocation, link_url: zLink, objectives: z.string().max(2000).nullable().optional(), notes: z.string().max(5000).nullable().optional(), slides: zSlides, videos: zVideos, force: z.boolean().optional(),
});
academics.post("/classes/:id/lessons", staff, h(async (req) => {
  const k = await one<any>("SELECT * FROM classes WHERE id=?", [req.params.id]);
  if (!k || !await teachesClass(req.user!, k.id)) throw forbidden();
  const b = parse(LessonBody, req.body);
  const start = new Date(b.starts_at), end = new Date(start.getTime() + (b.duration_min ?? k.duration_min) * 60_000);
  const cs = await findConflicts(k.teacher_id, b.room ?? k.room, start.toISOString(), end.toISOString(), null);
  if (cs.length && !b.force) throw conflict("This lesson clashes with another booking.", { conflicts: cs });
  const id = uid("l_");
  await insert("lessons", { id, class_id: k.id, topic_id: b.topic_id ?? null, title: b.title, starts_at: start.toISOString(), ends_at: end.toISOString(), room: b.room ?? k.room, link_url: b.link_url ?? k.link_url ?? null, objectives: b.objectives, notes: b.notes, slides_json: b.slides?.length ? JSON.stringify(b.slides) : null, videos_json: b.videos?.length ? JSON.stringify(b.videos) : null, status: "scheduled" });
  await audit(req, "lesson.create", "lesson", id, { conflicts: cs });
  return { id, conflicts: cs };
}));
/** Everyone affected hears about a new time: enrolled students, and the class's tutor when someone else moved it. */
export async function tellLessonMoved(l: { lesson_id?: string; id: string; class_id: string; title: string; starts_at: string; teacher_id: string | null }, to: string, by: string) {
  const title = `Lesson moved: ${l.title}`, body = `${lessonWhen(l.starts_at)} → ${lessonWhen(to)}`;
  for (const r of await all<any>("SELECT student_id id FROM enrolments WHERE class_id=? AND status='active'", [l.class_id])) await notify(r.id, "lesson", title, body, "/calendar");
  if (l.teacher_id && l.teacher_id !== by) await notify(l.teacher_id, "lesson", title, body, `/teach/lessons/${l.lesson_id ?? l.id}`);
}
academics.patch("/lessons/:id", staff, h(async (req) => {
  const l = await one<any>("SELECT l.*, k.teacher_id FROM lessons l JOIN classes k ON k.id=l.class_id WHERE l.id=?", [req.params.id]);
  if (!l || !await teachesClass(req.user!, l.class_id)) throw forbidden();
  const b = parse(LessonBody.partial().extend({ status: z.enum(["scheduled", "completed", "cancelled"]).optional(), cancel_reason: z.string().max(200).nullable().optional() }), req.body);
  const patch: any = { ...b }; delete patch.force; delete patch.duration_min; delete patch.slides; delete patch.videos;
  if (b.slides) patch.slides_json = b.slides.length ? JSON.stringify(b.slides) : null;
  if (b.videos) patch.videos_json = b.videos.length ? JSON.stringify(b.videos) : null;
  if (b.starts_at || b.duration_min) {
    const start = new Date(b.starts_at ?? l.starts_at), dur = b.duration_min ?? (new Date(l.ends_at).getTime() - new Date(l.starts_at).getTime()) / 60_000;
    const end = new Date(start.getTime() + dur * 60_000);
    const cs = await findConflicts(l.teacher_id, b.room ?? l.room, start.toISOString(), end.toISOString(), l.id);
    if (cs.length && !b.force) throw conflict("The new time clashes with another booking.", { conflicts: cs });
    patch.starts_at = start.toISOString(); patch.ends_at = end.toISOString();
    if (patch.starts_at !== l.starts_at) {
      patch.reminded_at = null; // a moved lesson gets a fresh alert
      if (!l.series_at) patch.series_at = l.starts_at; // remember where it used to be
    }
  }
  if (b.status === "scheduled" && l.status === "cancelled") { patch.cancel_reason = null; patch.reminded_at = null; }
  await update("lessons", l.id, patch);
  // Tell everyone affected: enrolled students, and the class teacher when someone else made the change.
  const cancelled = b.status === "cancelled" && l.status !== "cancelled", restored = b.status === "scheduled" && l.status === "cancelled";
  const moved = !!patch.starts_at && patch.starts_at !== l.starts_at;
  if (cancelled || restored || moved) {
    const at = lessonWhen(patch.starts_at ?? l.starts_at);
    const title = cancelled ? `Lesson cancelled: ${l.title} (${lessonWhen(l.starts_at)})` : restored ? `Lesson is back on: ${l.title}` : `Lesson moved: ${l.title}`;
    const body = cancelled ? b.cancel_reason || null : moved ? `${lessonWhen(l.starts_at)} → ${at}` : at;
    const who = (await all<any>("SELECT student_id id FROM enrolments WHERE class_id=? AND status='active'", [l.class_id])).map((r) => r.id);
    for (const id of who) await notify(id, "lesson", title, body, "/calendar");
    if (l.teacher_id && l.teacher_id !== req.user!.id) await notify(l.teacher_id, "lesson", title, body, `/teach/lessons/${l.id}`);
  }
  await audit(req, "lesson.update", "lesson", l.id, b);
  return { ok: true };
}));

academics.put("/lessons/:id/attendance", staff, h(async (req) => {
  const l = await one<any>("SELECT * FROM lessons WHERE id=?", [req.params.id]);
  if (!l || !await teachesClass(req.user!, l.class_id)) throw forbidden();
  const b = parse(z.object({ records: z.array(z.object({ student_id: z.string(), status: z.enum(["present", "absent", "late", "excused"]), note: z.string().max(200).nullable().optional() })).min(1) }), req.body);
  const enrolled = new Set((await all<any>("SELECT student_id FROM enrolments WHERE class_id=?", [l.class_id])).map((r) => r.student_id));
  await tx(async () => {
    for (const r of b.records) {
      if (!enrolled.has(r.student_id)) throw badRequest("A student in this list isn't enrolled in the class.");
      await run(`INSERT INTO attendance (lesson_id, student_id, status, note, recorded_by, recorded_at) VALUES (?,?,?,?,?,?)
        ON CONFLICT(lesson_id, student_id) DO UPDATE SET status=excluded.status, note=excluded.note, recorded_by=excluded.recorded_by, recorded_at=excluded.recorded_at`,
        [l.id, r.student_id, r.status, r.note ?? null, req.user!.id, nowIso()]);
    }
    await run("UPDATE lessons SET attendance_recorded_at=?, status=CASE WHEN status='scheduled' AND ends_at <= ? THEN 'completed' ELSE status END WHERE id=?", [nowIso(), nowIso(), l.id]);
  });
  // Turning up counts: a small reward and food for the pet, once per lesson. Absence never costs anything.
  const R = (await getSettings()).rewards.lessonAttended;
  for (const r of b.records) if (r.status === "present" || r.status === "late") await grant(r.student_id, `lesson:${l.id}`, R.xp, R.coins, `Lesson: ${l.title}`, 3);
  await audit(req, "attendance.record", "lesson", l.id, { count: b.records.length });
  return { ok: true };
}));

academics.get("/classes/:id/register", staff, h(async (req) => {
  if (!await teachesClass(req.user!, req.params.id)) throw forbidden();
  const q = parse(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) }), req.query);
  const lessons = await all<any>("SELECT id, title, starts_at, status, attendance_recorded_at FROM lessons WHERE class_id=? AND substr(starts_at,1,7)=? ORDER BY starts_at", [req.params.id, q.month]);
  const students = await all<any>("SELECT u.id, u.name FROM enrolments e JOIN users u ON u.id=e.student_id WHERE e.class_id=? ORDER BY u.name", [req.params.id]);
  const marks = await all<any>(`SELECT a.lesson_id, a.student_id, a.status FROM attendance a JOIN lessons l ON l.id=a.lesson_id WHERE l.class_id=? AND substr(l.starts_at,1,7)=?`, [req.params.id, q.month]);
  return { lessons, students, marks };
}));

// ───────────────────────── calendar & events
academics.get("/calendar", h(async (req) => {
  const q = parse(z.object({ from: zDate, to: zDate, class_id: z.string().optional() }), req.query);
  const u = req.user!;
  let ids = await scopeClassIds(req);
  if (q.class_id) ids = ids.filter((i) => i === q.class_id);
  const inIds = ids.map(() => "?").join(",") || "''";
  const lessons = ids.length ? await all<any>(`SELECT l.id, l.title, l.starts_at, l.ends_at, l.status, l.room, l.link_url, l.series_at, l.cancel_reason, l.class_id, l.attendance_recorded_at, k.name class_name, c.name course_name, c.colour FROM lessons l
    JOIN classes k ON k.id=l.class_id JOIN courses c ON c.id=k.course_id WHERE l.class_id IN (${inIds}) AND l.starts_at < ? AND l.ends_at > ? ORDER BY l.starts_at`, [...ids, q.to, q.from]) : [];
  const events = await all<any>(`SELECT e.*, k.name class_name FROM events e LEFT JOIN classes k ON k.id=e.class_id WHERE (e.class_id IS NULL OR e.class_id IN (${inIds})) AND e.starts_at < ? AND COALESCE(e.ends_at, e.starts_at) >= ?`, [...ids, q.to, q.from]);
  const deadlines = ids.length ? await all<any>(`SELECT DISTINCT a.id, a.title, a.due_at, a.kind, a.category, c.colour FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id JOIN courses c ON c.id=a.course_id
    WHERE ac.class_id IN (${inIds}) AND a.status='published' AND a.due_at >= ? AND a.due_at < ?`, [...ids, q.from, q.to]) : [];
  const study = u.role === "student" ? await all<any>("SELECT id, title, scheduled_at, duration_min, status, kind FROM planner_tasks WHERE student_id=? AND scheduled_at >= ? AND scheduled_at < ?", [u.id, q.from, q.to]) : [];
  return { lessons, events, deadlines: u.role === "student" ? await mapAsync(deadlines, async (d) => ({ ...d, submitted: !!await one("SELECT 1 FROM submissions WHERE assignment_id=? AND student_id=? AND submitted_at IS NOT NULL", [d.id, u.id]) })) : deadlines, study };
}));
academics.post("/events", staff, h(async (req) => {
  const b = parse(z.object({ title: z.string().trim().min(1).max(120), type: z.enum(["exam", "event", "holiday", "announcement"]), class_id: z.string().nullable().optional(), starts_at: zDate, ends_at: zDate.nullable().optional(), description: z.string().max(2000).nullable().optional() }), req.body);
  if (b.class_id ? !await teachesClass(req.user!, b.class_id) : req.user!.role !== "admin") throw forbidden("Only administrators can add centre-wide events.");
  const id = uid("ev_");
  await insert("events", { id, ...b, created_by: req.user!.id, created_at: nowIso() });
  if (b.class_id && b.type === "exam") for (const s of await all<any>("SELECT student_id FROM enrolments WHERE class_id=? AND status='active'", [b.class_id])) await notify(s.student_id, "exam", `Exam scheduled: ${b.title}`, null, "/calendar");
  return { id };
}));
academics.delete("/events/:id", staff, h(async (req) => {
  const e = await one<any>("SELECT * FROM events WHERE id=?", [req.params.id]);
  if (!e) throw notFound();
  if (e.class_id ? !await teachesClass(req.user!, e.class_id) : req.user!.role !== "admin") throw forbidden();
  await run("DELETE FROM events WHERE id=?", [e.id]);
  return { ok: true };
}));

// Timetable view for admins: all lessons in a week with conflicts highlighted.
academics.get("/timetable", admin, h(async (req) => {
  const q = parse(z.object({ from: zDate, to: zDate }), req.query);
  const lessons = await all<any>(`SELECT l.id, l.title, l.starts_at, l.ends_at, l.status, l.room, l.link_url, l.series_at, l.cancel_reason, k.id class_id, k.name class_name, k.teacher_id, u.name teacher_name, c.colour, c.name course_name FROM lessons l JOIN classes k ON k.id=l.class_id
    JOIN courses c ON c.id=k.course_id LEFT JOIN users u ON u.id=k.teacher_id WHERE l.starts_at >= ? AND l.starts_at < ? AND k.archived=0 ORDER BY l.starts_at`, [q.from, q.to]);
  const conflicts: { a: string; b: string; reason: string }[] = [];
  for (let i = 0; i < lessons.length; i++) for (let j = i + 1; j < lessons.length; j++) {
    const A = lessons[i], B = lessons[j];
    if (B.starts_at >= A.ends_at || A.status === "cancelled" || B.status === "cancelled") continue;
    if (A.teacher_id && A.teacher_id === B.teacher_id) conflicts.push({ a: A.id, b: B.id, reason: `${A.teacher_name} is double-booked` });
    else if (A.room && B.room && A.room.toLowerCase() === B.room.toLowerCase()) conflicts.push({ a: A.id, b: B.id, reason: `${A.room} is double-booked` });
  }
  return { lessons, conflicts };
}));

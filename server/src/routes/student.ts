// Student experience: dashboard, planner, mistake notebook (spaced repetition), journey, grades, rewards, pet, shop, room.
import { Router } from "express";
import { lockedGames } from "../services/quest.js";
import { z } from "zod";
import { h, parse, zDate } from "../lib/http.js";
import { config } from "../lib/config.js";
import { all, insert, one, run, tx, lock } from "../lib/db.js";
import { requireRole } from "../lib/auth.js";
import { badRequest, conflict, notFound, nowIso, parseJson, uid, addDays, dayKey, mapAsync, flatMapAsync } from "../lib/util.js";
import { studentClassIds, isRecipient } from "../lib/access.js";
import { getSettings } from "../lib/settings.js";
import { ACHIEVEMENTS, claimMission, ensureStats, grant, ledger, levelForXp, missions, spend, touchStreak, bump, xpForLevel, today, checkAchievements } from "../services/rewards.js";
import { applyNeeds, addBond, drinkWater, freeBowl, pausePet, petFed, petView, petEvent, resumePet, RULES } from "../services/pets.js";
import { BREEDS, PERSONALITIES, SPECIES, DEFAULT_ROOM, FIXED_SLOTS, FREE_DEFAULTS, ROOM_SLOTS, catalog, item, needsNewLook, roomSlot, speciesOf, suits, wearSlot } from "../services/catalog.js";
import { studentTopics, attendanceSummary } from "../services/progress.js";
import { audit } from "../lib/audit.js";

export const student = Router();
student.use(requireRole("student"));

// ───────────────────────── stats & dashboard
export async function statsFor(id: string) {
  const s = await ensureStats(id);
  const level = levelForXp(s.xp);
  return { ...s, level, level_xp: xpForLevel(level), next_level_xp: xpForLevel(level + 1) };
}

async function dueWork(id: string) {
  const cls = await studentClassIds(id);
  if (!cls.length) return [];
  const asg = await all<any>(`SELECT DISTINCT a.id, a.title, a.kind, a.category, a.due_at, a.allow_late, c.name course_name, c.colour FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id JOIN courses c ON c.id=a.course_id
    WHERE ac.class_id IN (${cls.map(() => "?").join(",")}) AND a.status='published' AND (a.available_from IS NULL OR a.available_from <= ?) ORDER BY a.due_at`, [...cls, nowIso()]);
  if (!asg.length) return [];
  const ids = asg.map((a) => a.id), inIds = ids.map(() => "?").join(",");
  const [targets, subs] = await Promise.all([
    all<any>(`SELECT assignment_id, student_id FROM assignment_students WHERE assignment_id IN (${inIds})`, ids),
    all<any>(`SELECT assignment_id, status, submitted_at FROM submissions WHERE student_id=? AND assignment_id IN (${inIds})`, [id, ...ids]),
  ]);
  // Same rule as isRecipient(): targeted assignments go only to the chosen students; otherwise every active member of the
  // class gets it (these assignments were found through the student's active classes).
  return asg.filter((a) => { const t = targets.filter((r) => r.assignment_id === a.id); return !t.length || t.some((r) => r.student_id === id); })
    .map((a) => {
      const mine = subs.filter((r) => r.assignment_id === a.id);
      return { ...a, submitted: mine.some((r) => r.submitted_at && r.status !== "returned"), returned: mine.some((r) => r.status === "returned") };
    })
    .filter((a) => !a.submitted);
}

student.get("/me/dashboard", h(async (req) => {
  const id = req.user!.id;
  const cls = await studentClassIds(id);
  const inCls = cls.map(() => "?").join(",") || "''";
  const nextLessons = await all<any>(`SELECT l.id, l.title, l.starts_at, l.ends_at, l.room, l.link_url, l.status, k.name class_name, c.name course_name, c.colour FROM lessons l JOIN classes k ON k.id=l.class_id JOIN courses c ON c.id=k.course_id
    WHERE l.class_id IN (${inCls}) AND l.ends_at > ? AND l.status!='cancelled' ORDER BY l.starts_at LIMIT 3`, [...cls, nowIso()]);
  const grades = await all<any>(`SELECT s.id, s.score, s.max_score, s.released_at, a.id assignment_id, a.title, c.name course_name, c.colour FROM submissions s JOIN assignments a ON a.id=s.assignment_id JOIN courses c ON c.id=a.course_id
    WHERE s.student_id=? AND s.status='released' ORDER BY s.released_at DESC LIMIT 4`, [id]);
  const unplayed = await all<any>(`SELECT DISTINCT x.id, x.title, x.type, x.published_at, c.name course_name, c.colour FROM activities x JOIN activity_classes ac ON ac.activity_id=x.id JOIN courses c ON c.id=x.course_id
    WHERE ac.class_id IN (${inCls}) AND x.status='published' AND NOT EXISTS (SELECT 1 FROM activity_attempts t WHERE t.activity_id=x.id AND t.student_id=? AND t.finished_at IS NOT NULL) ORDER BY x.published_at DESC`, [...cls, id]);
  const locked = unplayed.length ? await lockedGames(id) : new Set<string>();
  const newActivities = unplayed.filter((x) => !locked.has(x.id)).slice(0, 4);
  const catchup = await flatMapAsync(cls, async (k) => (await studentTopics(k, id)).filter((t) => t.student?.state === "catchup" || t.student?.state === "practise").map((t) => ({ ...t, class_id: k })));
  const announcements = await all<any>(`SELECT a.id, a.title, a.body, a.pinned, a.created_at, u.name author, k.name class_name FROM announcements a JOIN users u ON u.id=a.author_id LEFT JOIN classes k ON k.id=a.class_id
    WHERE a.class_id IS NULL OR a.class_id IN (${inCls}) ORDER BY a.pinned DESC, a.created_at DESC LIMIT 3`, cls);
  const mistakesDue = (await one<{ n: number }>("SELECT COUNT(*) n FROM mistakes WHERE student_id=? AND mastered=0 AND due_at <= ?", [id, nowIso()]))!.n;
  const planner = await all<any>("SELECT * FROM planner_tasks WHERE student_id=? AND status='todo' AND (scheduled_at IS NULL OR substr(scheduled_at,1,10) <= ?) ORDER BY scheduled_at LIMIT 5", [id, addDays(today(), 1)]);
  const average = (await one<{ v: number | null }>("SELECT AVG(score*100.0/NULLIF(max_score,0)) v FROM submissions WHERE student_id=? AND status='released'", [id]))!.v;
  return { average: average === null ? null : Math.round(average), attendance: await attendanceSummary(id), stats: await statsFor(id), pet: await petView(id), missions: await missions(id), due: (await dueWork(id)).slice(0, 6), next_lessons: nextLessons, grades, new_activities: newActivities, catchup, announcements, mistakes_due: mistakesDue, planner, classes: cls.length };
}));

student.get("/me/grades", h(async (req) => {
  const id = req.user!.id;
  const subs = await all<any>(`SELECT s.id, s.score, s.max_score, s.released_at, s.penalty_pct, a.id assignment_id, a.title, a.category, a.course_id, c.name course_name, c.colour, c.grading_json FROM submissions s
    JOIN assignments a ON a.id=s.assignment_id JOIN courses c ON c.id=a.course_id WHERE s.student_id=? AND s.status='released' ORDER BY s.released_at DESC`, [id]);
  const courses: Record<string, any> = {};
  for (const s of subs) {
    const c = (courses[s.course_id] ??= { course_id: s.course_id, name: s.course_name, colour: s.colour, weights: JSON.parse(s.grading_json), cats: {} as Record<string, number[]> });
    if (s.max_score) (c.cats[s.category] ??= []).push((s.score / s.max_score) * 100);
  }
  const summary = Object.values(courses).map((c: any) => ({ ...c, cats: undefined, overall: weighted(c.weights, c.cats), by_category: Object.fromEntries(Object.entries(c.cats).map(([k, v]: any) => [k, Math.round(v.reduce((a: number, b: number) => a + b, 0) / v.length)])) }));
  return { submissions: subs.map(({ grading_json, ...s }) => s), courses: summary, attendance: await attendanceSummary(id) };
}));
export function weighted(weights: Record<string, number>, cats: Record<string, number[]>) {
  let tw = 0, t = 0;
  for (const [k, arr] of Object.entries(cats)) { if (!arr.length) continue; const w = weights[k] ?? 0; tw += w; t += w * (arr.reduce((a, b) => a + b, 0) / arr.length); }
  return tw ? Math.round(t / tw) : null;
}

student.get("/me/attendance", h(async (req) => {
  const id = req.user!.id;
  return { summary: await attendanceSummary(id), records: await all<any>(`SELECT l.id, l.title, l.starts_at, a.status, a.note, k.name class_name FROM attendance a JOIN lessons l ON l.id=a.lesson_id JOIN classes k ON k.id=l.class_id WHERE a.student_id=? ORDER BY l.starts_at DESC LIMIT 100`, [id]) };
}));

// Learning journey: per-course topic path + milestones.
student.get("/me/journey", h(async (req) => {
  const id = req.user!.id;
  const classes = await all<any>(`SELECT k.id, k.name, c.id course_id, c.name course_name, c.colour, c.icon FROM enrolments e JOIN classes k ON k.id=e.class_id JOIN courses c ON c.id=k.course_id WHERE e.student_id=? AND e.status='active'`, [id]);
  const earned = await all<any>("SELECT code, earned_at FROM student_achievements WHERE student_id=?", [id]);
  return {
    stats: await statsFor(id),
    courses: await mapAsync(classes, async (k) => ({ ...k, topics: await studentTopics(k.id, id) })),
    achievements: await mapAsync(ACHIEVEMENTS, async (a) => ({ ...a, earned_at: earned.find((e) => e.code === a.code)?.earned_at ?? null, unlocks: (await catalog()).find((i) => i.earned === a.code)?.name ?? null })),
    timeline: await all<any>("SELECT reason, xp, coins, created_at FROM reward_ledger WHERE student_id=? ORDER BY created_at DESC LIMIT 30", [id]),
  };
}));

// ───────────────────────── planner
const TaskBody = z.object({ title: z.string().trim().min(1).max(160), notes: z.string().max(2000).nullable().optional(), kind: z.enum(["study", "revision", "goal", "homework"]).default("study"),
  course_id: z.string().nullable().optional(), assignment_id: z.string().nullable().optional(), due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), scheduled_at: zDate.nullable().optional(), duration_min: z.number().int().min(5).max(480).nullable().optional() });
student.get("/planner", h(async (req) => await all<any>(`SELECT p.*, c.name course_name, c.colour FROM planner_tasks p LEFT JOIN courses c ON c.id=p.course_id WHERE p.student_id=? AND (p.status='todo' OR p.completed_at >= ?) ORDER BY p.status DESC, COALESCE(p.scheduled_at, p.due_date || 'T23:59'), p.created_at`, [req.user!.id, addDays(today(), -7)])));
student.post("/planner", h(async (req) => {
  const b = parse(TaskBody, req.body);
  if (b.assignment_id && !await isRecipient(b.assignment_id, req.user!.id)) throw badRequest("Assignment not found.");
  const id = uid("pt_");
  await insert("planner_tasks", { id, student_id: req.user!.id, ...b, status: "todo", created_at: nowIso() });
  return { id };
}));
student.patch("/planner/:id", h(async (req) => {
  const t = await one<any>("SELECT * FROM planner_tasks WHERE id=? AND student_id=?", [req.params.id, req.user!.id]);
  if (!t) throw notFound();
  const b = parse(TaskBody.partial().extend({ status: z.enum(["todo", "done"]).optional() }), req.body);
  const sets: any = { ...b };
  if (b.status === "done" && t.status !== "done") sets.completed_at = nowIso();
  if (b.status === "todo") sets.completed_at = null;
  await run(`UPDATE planner_tasks SET ${Object.keys(sets).map((k) => `${k}=@${k}`).join(",")} WHERE id=@id`, { ...sets, id: t.id });
  let reward = false;
  if (b.status === "done" && t.status !== "done") {
    const R = (await getSettings()).rewards;
    // Capped: at most 3 planner rewards a day, and only for tasks older than 10 minutes (no create-and-tick farming).
    const n = (await one<any>("SELECT n FROM daily_counters WHERE student_id=? AND day=? AND key='planner'", [req.user!.id, today()]))?.n ?? 0;
    if (n < 3 && Date.now() - new Date(t.created_at).getTime() > 10 * 60_000) reward = await grant(req.user!.id, `plan:${t.id}`, R.plannerTask.xp, R.plannerTask.coins, `Planner: ${t.title}`, 2);
    await bump(req.user!.id, "planner");
  }
  return { ok: true, reward };
}));
student.delete("/planner/:id", h(async (req) => { await run("DELETE FROM planner_tasks WHERE id=? AND student_id=?", [req.params.id, req.user!.id]); return { ok: true }; }));

// Suggestions based on real data: due work, catch-up topics, due mistakes, upcoming exams. Nothing is added until the student accepts.
student.get("/planner/suggestions", h(async (req) => {
  const id = req.user!.id;
  const out: any[] = [];
  const existing = new Set((await all<any>("SELECT assignment_id FROM planner_tasks WHERE student_id=? AND assignment_id IS NOT NULL", [id])).map((r) => r.assignment_id));
  for (const a of (await dueWork(id)).slice(0, 5)) if (!existing.has(a.id)) {
    const dueDay = a.due_at.slice(0, 10);
    out.push({ key: `hw:${a.id}`, title: `Work on: ${a.title}`, kind: "homework", assignment_id: a.id, due_date: dueDay, duration_min: a.kind === "essay" ? 60 : 30, why: `Due ${new Date(a.due_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: config.timezone })}` });
  }
  for (const k of await studentClassIds(id)) for (const t of (await studentTopics(k, id)).filter((t) => t.student?.state === "catchup" || t.student?.state === "practise").slice(0, 2))
    out.push({ key: `topic:${t.id}`, title: `Review: ${t.title}`, kind: "revision", course_id: (await one<any>("SELECT course_id FROM classes WHERE id=?", [k]))!.course_id, duration_min: 25, why: t.student!.reasons[0] ?? "Needs more practice" });
  const due = (await one<{ n: number }>("SELECT COUNT(*) n FROM mistakes WHERE student_id=? AND mastered=0 AND due_at <= ?", [id, nowIso()]))!.n;
  if (due) out.push({ key: "mistakes", title: due === 1 ? "Review 1 mistake card" : `Review ${Math.min(due, 10)} mistake cards`, kind: "revision", duration_min: 10, why: `${due} card${due > 1 ? "s are" : " is"} due for review` });
  const cls = await studentClassIds(id);
  for (const e of cls.length ? await all<any>(`SELECT * FROM events WHERE type='exam' AND class_id IN (${cls.map(() => "?").join(",")}) AND starts_at > ? AND starts_at < ? ORDER BY starts_at`, [...cls, nowIso(), new Date(Date.now() + 21 * 864e5).toISOString()]) : [])
    out.push({ key: `exam:${e.id}`, title: `Revise for ${e.title}`, kind: "revision", due_date: e.starts_at.slice(0, 10), duration_min: 45, why: `Exam on ${new Date(e.starts_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: config.timezone })}` });
  return out;
}));

// ───────────────────────── mistake notebook (SM-2 style)
student.get("/mistakes", h(async (req) => {
  const q = parse(z.object({ filter: z.enum(["due", "all", "mastered"]).default("all"), course_id: z.string().optional() }), req.query);
  const where = q.filter === "due" ? "AND m.mastered=0 AND m.due_at <= ?" : q.filter === "mastered" ? "AND m.mastered=1" : "AND m.mastered=0";
  const list = await all<any>(`SELECT m.*, c.name course_name, c.colour, t.title topic_title FROM mistakes m LEFT JOIN courses c ON c.id=m.course_id LEFT JOIN topics t ON t.id=m.topic_id
    WHERE m.student_id=? ${where} ${q.course_id ? "AND m.course_id=?" : ""} ORDER BY m.due_at LIMIT 300`, [req.user!.id, ...(q.filter === "due" ? [nowIso()] : []), ...(q.course_id ? [q.course_id] : [])]);
  // A game played today keeps its answers closed until the student opens them, so the notebook doesn't show them either. They're here tomorrow.
  const day = (at: string | null) => !!at && dayKey(new Date(at), config.timezone) === today();
  const shut = new Set((await all<any>("SELECT activity_id, MAX(finished_at) played, MAX(answers_seen_at) seen FROM activity_attempts WHERE student_id=? AND finished_at IS NOT NULL GROUP BY activity_id", [req.user!.id])).filter((r) => day(r.played) && !day(r.seen)).map((r) => r.activity_id));
  return list.map((m) => (m.source_type === "activity" && shut.has(m.source_id) ? { ...m, correct_answer: null, explanation: null, tomorrow: true } : m));
}));
student.post("/mistakes", h(async (req) => {
  const b = parse(z.object({ question: z.string().trim().min(2).max(2000), correct_answer: z.string().max(2000).nullable().optional(), my_answer: z.string().max(2000).nullable().optional(), note: z.string().max(2000).nullable().optional(), course_id: z.string().nullable().optional() }), req.body);
  const id = uid("mk_");
  await insert("mistakes", { id, student_id: req.user!.id, source_type: "manual", source_id: id, item_ref: "1", ...b, due_at: nowIso(), created_at: nowIso() });
  return { id };
}));
student.patch("/mistakes/:id", h(async (req) => {
  const b = parse(z.object({ note: z.string().max(2000).nullable() }), req.body);
  await run("UPDATE mistakes SET note=? WHERE id=? AND student_id=?", [b.note, req.params.id, req.user!.id]);
  return { ok: true };
}));
student.delete("/mistakes/:id", h(async (req) => { await run("DELETE FROM mistakes WHERE id=? AND student_id=?", [req.params.id, req.user!.id]); return { ok: true }; }));
student.post("/mistakes/:id/review", h(async (req) => {
  const m = await one<any>("SELECT * FROM mistakes WHERE id=? AND student_id=?", [req.params.id, req.user!.id]);
  if (!m) throw notFound();
  const b = parse(z.object({ grade: z.enum(["again", "hard", "good", "easy"]) }), req.body);
  const q = { again: 1, hard: 3, good: 4, easy: 5 }[b.grade];
  let { reps, interval_days: iv, ease } = m;
  if (q < 3) { reps = 0; iv = 0; } else { reps += 1; iv = reps === 1 ? 1 : reps === 2 ? 3 : Math.round(iv * ease); }
  ease = Math.max(1.3, ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  const mastered = reps >= 4 && iv >= 14 ? 1 : 0;
  const due = q < 3 ? new Date(Date.now() + 10 * 60_000) : new Date(Date.now() + iv * 864e5);
  await run("UPDATE mistakes SET reps=?, interval_days=?, ease=?, due_at=?, mastered=? WHERE id=?", [reps, iv, ease, due.toISOString(), mastered, m.id]);
  const R = (await getSettings()).rewards;
  await bump(req.user!.id, "review"); await touchStreak(req.user!.id);
  let reward = false;
  if (mastered && !m.mastered) { reward = await grant(req.user!.id, `mastered:${m.id}`, R.mistakeMastered.xp, R.mistakeMastered.coins, "Mastered a mistake card", 3); await checkAchievements(req.user!.id); }
  return { mastered: !!mastered, next_due: due.toISOString(), interval_days: iv, reward };
}));

// ───────────────────────── rewards
student.get("/me/rewards", h(async (req) => {
  const id = req.user!.id;
  const earned = await all<any>("SELECT code, earned_at FROM student_achievements WHERE student_id=?", [id]);
  return { stats: await statsFor(id), missions: await missions(id), ledger: await ledger(id, 40), achievements: ACHIEVEMENTS.map((a) => ({ ...a, earned_at: earned.find((e) => e.code === a.code)?.earned_at ?? null })) };
}));
student.post("/missions/:code/claim", h(async (req) => {
  const r = await claimMission(req.user!.id, req.params.code);
  if (!r.ok) throw badRequest(r.error!);
  return { ok: true, stats: await statsFor(req.user!.id) };
}));

// ───────────────────────── pet
student.get("/pet", h(async (req) => {
  const id = req.user!.id;
  await grantFreeDefaults(id);
  return { pet: await petView(id), room: await roomFor(id), stats: await statsFor(id), inventory: await inventoryFor(id), species: SPECIES, breeds: BREEDS, personalities: PERSONALITIES, settings: (await getSettings()).pets };
}));
student.post("/pet/adopt", h(async (req) => {
  const id = req.user!.id;
  if (await one("SELECT 1 FROM pets WHERE student_id=?", [id])) throw conflict("You already have a pet.");
  const b = parse(z.object({ name: z.string().trim().min(1).max(20), species: z.enum(SPECIES), breed: z.string(), personality: z.enum(PERSONALITIES) }), req.body);
  if (!BREEDS[b.species].includes(b.breed)) throw badRequest("Choose a breed for that animal.");
  await tx(async () => {
    await lock(`student:${id}`);
    if (await one("SELECT 1 FROM pets WHERE student_id=?", [id])) throw conflict("You already have a pet.");
    await insert("pets", { student_id: id, name: b.name, species: b.species, breed: b.breed, personality: b.personality, needs_at: nowIso(), adopted_at: nowIso(), hunger: 80, happiness: 80, energy: 90 });
    for (const code of [...FREE_DEFAULTS, b.breed]) await run("INSERT INTO inventory (student_id, item_code, qty, acquired_at) VALUES (?,?,1,?) ON CONFLICT DO NOTHING", [id, code, nowIso()]);
    await run("INSERT INTO inventory (student_id, item_code, qty, acquired_at) VALUES (?,?,3,?) ON CONFLICT DO NOTHING", [id, b.species === "dog" ? "food_cookie" : "food_fish", nowIso()]);
    await run("INSERT INTO rooms (student_id, layout_json, updated_at) VALUES (?,?,?) ON CONFLICT DO NOTHING", [id, JSON.stringify(DEFAULT_ROOM), nowIso()]);
    await run("UPDATE student_profiles SET onboarded=1 WHERE user_id=?", [id]);
  });
  await petEvent(id, "happy");
  await audit(req, "pet.adopt", "pet", id, b);
  return { pet: await petView(id) };
}));
student.patch("/pet", h(async (req) => {
  const id = req.user!.id;
  const p = await one<any>("SELECT * FROM pets WHERE student_id=?", [id]);
  if (!p) throw notFound("Adopt a pet first.");
  const b = parse(z.object({ name: z.string().trim().min(1).max(20).optional(), breed: z.string().optional(), personality: z.enum(PERSONALITIES).optional() }), req.body);
  if (b.breed && needsNewLook(b.breed)) throw badRequest("Choose a breed for that animal.");
  // The animal is chosen once, at adoption. Only a pet whose animal no longer exists (the old rabbits) may become either.
  if (b.breed && speciesOf(b.breed) !== p.species && (SPECIES as readonly string[]).includes(p.species)) throw badRequest("Your pet's species can't be changed.");
  if (b.breed && needsNewLook(p.breed)) { // the old look is gone, so the new one is free
    await run("INSERT INTO inventory (student_id, item_code, qty, acquired_at) VALUES (?,?,1,?) ON CONFLICT DO NOTHING", [id, b.breed, nowIso()]);
  } else if (b.breed && b.breed !== p.breed) {
    const s = (await getSettings()).pets;
    if (!s.allowBreedSwitch) throw badRequest("Changing your pet's look is turned off at your centre.");
    if (!await one("SELECT 1 FROM inventory WHERE student_id=? AND item_code=?", [id, b.breed])) throw badRequest("Unlock that look in the shop first.");
  }
  await run("UPDATE pets SET name=COALESCE(?, name), breed=COALESCE(?, breed), species=COALESCE(?, species), personality=COALESCE(?, personality) WHERE student_id=?", [b.name ?? null, b.breed ?? null, b.breed ? speciesOf(b.breed) : null, b.personality ?? null, id]);
  return { pet: await petView(id) };
}));

const CARE: Record<string, { delta: any; bond: number; event: string; cooldownMin: number }> = {
  pet: { delta: { happiness: 6 }, bond: 2, event: "petted", cooldownMin: 0 },
  play: { delta: { happiness: 12, energy: -10 }, bond: 4, event: "playing", cooldownMin: 0 },
  water: { delta: { hunger: 4, energy: 6 }, bond: 1, event: "drinking", cooldownMin: 0 },
  sleep: { delta: {}, bond: 0, event: "sleeping", cooldownMin: 0 },
  wake: { delta: {}, bond: 0, event: "waking", cooldownMin: 0 },
  dance: { delta: { happiness: 8, energy: -6 }, bond: 2, event: "dancing", cooldownMin: 0 },
};
student.post("/pet/care", h(async (req) => {
  const id = req.user!.id;
  const p = await petView(id);
  if (!p) throw notFound("Adopt a pet first.");
  const b = parse(z.object({ action: z.enum(["pet", "play", "water", "sleep", "wake", "dance", "feed", "toy", "bowl"]), item_code: z.string().optional() }), req.body);
  let event = b.action as string, bondGain = 0, fed: Awaited<ReturnType<typeof petFed>> | null = null;
  if (p.paused) throw badRequest(`${p.name} is on a break. End the break to visit.`);
  if (p.stage === "critical" && ["play", "dance", "toy"].includes(b.action)) throw badRequest(`${p.name} needs rest right now. A meal and some gentle pats will help most.`);
  if (p.asleep && !["wake", "pet"].includes(b.action)) throw badRequest(`${p.name} is asleep. Wake them up first.`);
  if (b.action === "bowl") { await freeBowl(id); fed = await petFed(id); event = "eating"; bondGain = 1; }
  else if (b.action === "feed" || b.action === "toy") {
    const it = item(b.item_code ?? "");
    if (!it || it.category !== (b.action === "feed" ? "food" : "toy")) throw badRequest(b.action === "feed" ? "Choose some food." : "Choose a toy.");
    const inv = await one<any>("SELECT qty FROM inventory WHERE student_id=? AND item_code=?", [id, it.code]);
    if (!inv || inv.qty < 1) throw badRequest(`You don't have any ${it.name}. Visit the shop.`);
    if (b.action === "feed") {
      if (p.hunger >= 95) throw badRequest(`${p.name} is full!`);
      await tx(async () => { await run("UPDATE inventory SET qty=qty-1 WHERE student_id=? AND item_code=? AND qty>=1", [id, it.code]); await applyNeeds(id, { hunger: it.effect.hunger ?? 20, happiness: it.effect.happiness ?? 0, energy: it.effect.energy ?? 0 }); });
      fed = await petFed(id);
      event = "eating"; bondGain = 3;
    } else {
      if (p.energy < 15) throw badRequest(`${p.name} is too tired to play. Let them rest.`);
      await applyNeeds(id, { happiness: it.effect.happiness ?? 12, energy: -Math.min(15, it.effect.energy ?? 10) });
      event = "playing"; bondGain = 4;
    }
  } else {
    const c = CARE[b.action];
    if (b.action === "water") await drinkWater(id);
    if (b.action === "play" && p.energy < 15) throw badRequest(`${p.name} is too tired to play. Let them rest.`);
    await applyNeeds(id, c.delta, b.action === "sleep" ? { asleep: 1 } : b.action === "wake" ? { asleep: 0 } : {});
    event = c.event; bondGain = c.bond;
  }
  const bond = bondGain ? await addBond(id, bondGain) : 0;
  if (!fed?.home) await petEvent(id, event);
  await bump(id, "care");
  if (fed?.streak === 7) await checkAchievements(id);
  return { pet: await petView(id), bond_gained: bond, event: fed?.home ? "celebrate" : event, streak: fed?.streak ?? 0, reward: fed?.reward ?? null, home: fed?.home ?? false };
}));
student.post("/pet/pause", h(async (req) => {
  const b = parse(z.object({ days: z.number().int().min(1).max(RULES.pausePerMonth) }), req.body);
  await pausePet(req.user!.id, b.days, "student");
  return { pet: await petView(req.user!.id) };
}));
student.post("/pet/resume", h(async (req) => { await resumePet(req.user!.id); return { pet: await petView(req.user!.id) }; }));

// ───────────────────────── shop, inventory, wardrobe, room
async function inventoryFor(id: string) { return await all<any>("SELECT item_code, qty, acquired_at FROM inventory WHERE student_id=? AND qty > 0", [id]); }
/** The saved layout over the defaults. A spot the student cleared is saved as null and stays empty. */
async function roomFor(id: string) {
  const saved = parseJson<Record<string, string | null>>((await one<any>("SELECT layout_json FROM rooms WHERE student_id=?", [id]))?.layout_json, {});
  if (!saved.walls) return { ...DEFAULT_ROOM }; // a layout from an earlier room: start again in this one
  return Object.fromEntries(Object.entries({ ...DEFAULT_ROOM, ...saved }).filter(([slot, code]) => !code || roomSlot(item(code) ?? ({} as any)) === slot));
}
/** Free room items added after a student adopted their pet (new furniture sets) are given to them the next time they look. */
async function grantFreeDefaults(id: string) {
  if (!await one("SELECT 1 FROM pets WHERE student_id=?", [id])) return;
  const have = new Set((await all<any>("SELECT item_code FROM inventory WHERE student_id=?", [id])).map((r) => r.item_code));
  for (const code of FREE_DEFAULTS) if (!have.has(code)) await run("INSERT INTO inventory (student_id, item_code, qty, acquired_at) VALUES (?,?,1,?) ON CONFLICT DO NOTHING", [id, code, nowIso()]);
}

student.get("/shop", h(async (req) => {
  const id = req.user!.id;
  await grantFreeDefaults(id);
  const st = await statsFor(id);
  const owned = new Map((await inventoryFor(id)).map((i) => [i.item_code, i.qty]));
  const pet = await one<any>("SELECT species FROM pets WHERE student_id=?", [id]);
  // What the student can buy, plus everything they own: old or other-animal things stay usable, they just aren't sold.
  const items = (await catalog()).map((i) => ({
    ...i, owned: owned.get(i.code) ?? 0, locked: i.level > st.level, room_slot: roomSlot(i), wear_slot: wearSlot(i),
    consumable: i.category === "food" || i.code === "streak_shield", for_sale: i.available && (!pet || suits(i, pet.species)),
  }));
  return { coins: st.coins, level: st.level, items: items.filter((i) => i.for_sale || i.owned > 0) };
}));
student.post("/shop/buy", h(async (req) => {
  const id = req.user!.id;
  const b = parse(z.object({ item_code: z.string(), request_id: z.string().min(8).max(64) }), req.body);
  const it = (await catalog()).find((i) => i.code === b.item_code);
  if (!it || !it.available || it.price === null) throw badRequest("That item isn't for sale.");
  const st = await statsFor(id);
  if (it.level > st.level) throw badRequest(`Reach level ${it.level} to unlock this.`);
  const consumable = it.category === "food" || it.code === "streak_shield";
  const prior = await one<any>("SELECT * FROM purchases WHERE student_id=? AND request_id=?", [id, b.request_id]);
  if (prior) return { ok: true, duplicate: true, coins: (await statsFor(id)).coins };
  if (!consumable && await one("SELECT 1 FROM inventory WHERE student_id=? AND item_code=? AND qty>0", [id, it.code])) throw badRequest("You already own this.");
  if (it.for) {
    const p = await one<any>("SELECT species FROM pets WHERE student_id=?", [id]);
    if (!p) throw badRequest("Adopt a pet first.");
    if (!suits(it, p.species)) throw badRequest(it.category === "breed" ? "This look is for a different animal." : "This item is for a different animal.");
  }
  const price = it.price;
  await tx(async () => {
    await lock(`student:${id}`);
    if (await one("SELECT 1 FROM purchases WHERE student_id=? AND request_id=?", [id, b.request_id])) return;
    if (st.coins < price || !await spend(id, price)) throw badRequest(`You need ${price - st.coins} more coins.`);
    await insert("purchases", { id: uid("pu_"), student_id: id, item_code: it.code, price, request_id: b.request_id, created_at: nowIso() });
    if (it.code === "streak_shield") await run("UPDATE student_stats SET shields=shields+1 WHERE student_id=?", [id]);
    else await run(`INSERT INTO inventory (student_id, item_code, qty, acquired_at) VALUES (?,?,1,?) ON CONFLICT(student_id, item_code) DO UPDATE SET qty=${consumable ? "inventory.qty+1" : "1"}`, [id, it.code, nowIso()]);
  });
  await audit(req, "shop.buy", "item", it.code, { price });
  return { ok: true, coins: (await statsFor(id)).coins };
}));
student.post("/pet/equip", h(async (req) => {
  const id = req.user!.id;
  const b = parse(z.object({ slot: z.enum(["outfit", "hat", "accessory"]), item_code: z.string().nullable() }), req.body);
  if (b.item_code) {
    const it = item(b.item_code);
    if (!it || wearSlot(it) !== b.slot) throw badRequest("That item doesn't go there.");
    if (!await one("SELECT 1 FROM inventory WHERE student_id=? AND item_code=? AND qty>0", [id, it.code])) throw badRequest("You don't own that yet.");
  }
  await run(`UPDATE pets SET ${b.slot}=? WHERE student_id=?`, [b.item_code, id]);
  return { pet: await petView(id) };
}));
student.put("/room", h(async (req) => {
  const id = req.user!.id;
  const b = parse(z.object({ layout: z.record(z.string(), z.string().nullable()) }), req.body);
  const next: Record<string, string | null> = {};
  for (const [slot, code] of Object.entries(b.layout)) {
    if (!(ROOM_SLOTS as readonly string[]).includes(slot)) throw badRequest(`Unknown room spot: ${slot}`);
    if (!code) { if (!FIXED_SLOTS.includes(slot)) next[slot] = null; continue; }
    const it = item(code);
    if (!it || roomSlot(it) !== slot) throw badRequest(`${it?.name ?? code} doesn't fit there.`);
    if (!await one("SELECT 1 FROM inventory WHERE student_id=? AND item_code=? AND qty>0", [id, code])) throw badRequest(`You don't own ${it.name} yet.`);
    next[slot] = code;
  }
  for (const slot of FIXED_SLOTS) next[slot] ??= DEFAULT_ROOM[slot];
  await run("INSERT INTO rooms (student_id, layout_json, updated_at) VALUES (?,?,?) ON CONFLICT(student_id) DO UPDATE SET layout_json=excluded.layout_json, updated_at=excluded.updated_at", [id, JSON.stringify(next), nowIso()]);
  return { room: await roomFor(id) };
}));

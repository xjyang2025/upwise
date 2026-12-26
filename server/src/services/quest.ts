// The quest map: a class's published activities as a path. Topic = stage, activity = stop, and a boss level closes a stage.
// Everything is worked out from what is already recorded (best scores, lessons taught), so the map can never disagree
// with the marks, and a class that never touches its settings still has one.
import { all, one } from "../lib/db.js";
import { addDays, dayKey, dowOf, parseJson, zonedTime } from "../lib/util.js";
import { config } from "../lib/config.js";
import { studentClassIds } from "../lib/access.js";
import { classTopics } from "./progress.js";
import { videoOn } from "./activities/video.js";
import { TYPE_LABEL, type ActivityType } from "./activities/generate.js";

export const BOSS = { toWin: 6, hearts: 3, minGames: 2, minQuestions: 6 };
export const OTHER = "other"; // the stage for activities without a topic
export const MAIN = "main"; // every class's first map: whatever isn't on a named one
/** One map of a class, with its own rules. The first one has no name until the tutor gives it one. */
export interface Path { id: string; name: string | null; pass_pct: number; boss: boolean; any_order: boolean }
export interface MapSettings { paths: Path[]; at: Map<string, string>; order: string[]; hidden: string[] }
export interface BossItem { kind: string; item: any; exact?: boolean; ref: { activity: string; type: string; id: string; topic: string | null } }
interface Game { id: string; title: string; type: string; label: string; stage: string; hidden: boolean }
interface StageBase { key: string; path: string; title: string | null; open: boolean; games: Game[]; questions: number; boss: boolean }
export interface MapBase { class_id: string; class_name: string; course_id: string; course_name: string; colour: string; settings: MapSettings; stages: StageBase[]; free: Set<string>; homework: { activity: string; students: string[] | null }[] }

const inList = (xs: unknown[]) => xs.map(() => "?").join(",") || "''";
/** 80%, because a 5-question game can score nothing between 80% and 100%. */
export const TWO_STARS = 80;
/** 1 star opens the next stop. Three stars need every question right. */
export const starsFor = (pct: number, pass: number) => (pct >= 100 ? 3 : pct >= TWO_STARS ? 2 : pct >= pass ? 1 : 0);

const rules = (r: any) => ({ pass_pct: Math.min(60, Number(r?.pass_pct ?? 60)), // some maps were saved at 80, which is now the second star
  boss: r ? !!Number(r.boss) : true, any_order: !!Number(r?.any_order ?? 0) });
export async function mapSettings(classId: string): Promise<MapSettings> {
  const [r, more, at] = await Promise.all([one<any>("SELECT * FROM quest_maps WHERE class_id=?", [classId]),
    all<any>("SELECT * FROM quest_paths WHERE class_id=? ORDER BY created_at, id", [classId]), all<any>("SELECT stage, path_id FROM quest_path_stages WHERE class_id=?", [classId])]);
  return { paths: [{ id: MAIN, name: r?.name ?? null, ...rules(r) }, ...more.map((p) => ({ id: p.id, name: p.name, ...rules(p) }))], at: new Map(at.map((x) => [x.stage, x.path_id])),
    order: parseJson<string[]>(r?.order_json, []), hidden: parseJson<string[]>(r?.hidden_json, []) };
}
const pathOf = (settings: MapSettings, stage: string) => settings.paths.find((p) => p.id === settings.at.get(stage)) ?? settings.paths[0];

/** Questions a boss level can ask one at a time. Cards and pairs become "choose the match", with the others as wrong options. */
export function bossItems(x: { id: string; type: string; topic_id: string | null }, content: any): BossItem[] {
  const items: any[] = content?.items ?? [];
  const ref = (i: any) => ({ activity: x.id, type: x.type, id: i.id, topic: x.topic_id });
  const exact = !!content?.exactSpelling;
  const direct = (kind: string) => ["mcq", "truefalse", "fill", "short"].includes(kind);
  const choose = (q: string, a: string): BossItem[] => {
    const answers = Array.from(new Set(items.map((i) => String(i[a] ?? "").trim()).filter(Boolean)));
    if (answers.length < 3) return [];
    return items.filter((i) => i[q] && i[a]).map((i) => {
      const right = String(i[a]).trim(), at = answers.indexOf(right);
      const others = Array.from({ length: Math.min(3, answers.length - 1) }, (_, k) => answers[(at + 1 + k) % answers.length]);
      // In alphabetical order, so an option's id says nothing about which one is right.
      const options = [right, ...others].sort().map((text, k) => ({ id: `o${k}`, text }));
      return { kind: "mcq", ref: ref(i), item: { id: i.id, prompt: i[q], options, correct: [options.find((o) => o.text === right)!.id], explanation: i.explanation } };
    });
  };
  if (x.type === "practice") return items.filter((i) => direct(i.kind)).map((i) => ({ kind: i.kind, item: i, exact, ref: ref(i) }));
  if (direct(x.type)) return items.map((i) => ({ kind: x.type, item: i, exact, ref: ref(i) }));
  if (x.type === "flashcards") return choose("front", "back");
  if (x.type === "matching") return choose("left", "right");
  if (x.type === "crossword") return items.map((i) => ({ kind: "short", item: { id: i.id, prompt: i.clue, answer: i.answer, alternatives: [] }, ref: ref(i) }));
  return [];
}
/** The questions a stage's boss draws from. */
export async function stageQuestions(classId: string, stage: string): Promise<BossItem[]> {
  const { hidden } = await mapSettings(classId);
  const rows = await all<any>(`SELECT x.id, x.type, x.topic_id, x.content_json FROM activities x JOIN activity_classes ac ON ac.activity_id=x.id WHERE ac.class_id=? AND x.status='published' AND ${stage === OTHER ? "x.topic_id IS NULL" : "x.topic_id=?"}`, stage === OTHER ? [classId] : [classId, stage]);
  return rows.filter((x) => !hidden.includes(x.id)).flatMap((x) => bossItems(x, parseJson(x.content_json, { items: [] })));
}

/** What everyone in a class shares: stages, games in order, and which stages are open. */
export async function mapBase(classId: string): Promise<MapBase | null> {
  const cls = await one<any>("SELECT k.id, k.name, k.course_id, c.name course_name, c.colour FROM classes k JOIN courses c ON c.id=k.course_id WHERE k.id=?", [classId]);
  if (!cls) return null;
  const [settings, topics, acts, hw] = await Promise.all([
    mapSettings(classId), classTopics(classId),
    all<any>("SELECT x.id, x.title, x.type, x.topic_id, x.content_json, ac.due_at FROM activities x JOIN activity_classes ac ON ac.activity_id=x.id WHERE ac.class_id=? AND x.status='published' ORDER BY ac.published_at, x.created_at, x.id", [classId]),
    all<any>(`SELECT a.activity_id, a.id FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id WHERE ac.class_id=? AND a.status='published' AND a.activity_id IS NOT NULL`, [classId]),
  ]);
  const targets = hw.length ? await all<any>(`SELECT assignment_id, student_id FROM assignment_students WHERE assignment_id IN (${inList(hw)})`, hw.map((a) => a.id)) : [];
  const rank = new Map(settings.order.map((id, k) => [id, k]));
  const at = (x: any) => rank.get(x.id) ?? Infinity;
  const known = new Set(topics.map((t) => t.id));
  const stageOf = (x: any) => (x.topic_id && known.has(x.topic_id) ? x.topic_id : OTHER);
  const sorted = acts.map((x, k) => ({ x, k })).sort((a, b) => (at(a.x) === at(b.x) ? a.k - b.k : at(a.x) - at(b.x))).map((r) => r.x);
  const stage = (key: string, title: string | null, open: boolean): StageBase => {
    const mine = sorted.filter((x) => stageOf(x) === key), shown = mine.filter((x) => !settings.hidden.includes(x.id));
    const questions = shown.reduce((n, x) => n + bossItems(x, parseJson(x.content_json, { items: [] })).length, 0);
    const path = pathOf(settings, key);
    return { key, path: path.id, title, open, questions, boss: path.boss && shown.length >= BOSS.minGames && questions >= BOSS.minQuestions,
      games: mine.map((x) => { const video = videoOn(x.type, parseJson(x.content_json, null)); return { id: x.id, title: x.title, type: video ? "video" : x.type, label: video ? "Video" : TYPE_LABEL[x.type as ActivityType], stage: key, hidden: settings.hidden.includes(x.id) }; }) };
  };
  // A stage opens with its first lesson. A topic with no lessons linked to it has nothing to wait for.
  const stages = topics.map((t) => stage(t.id, t.title, t.state !== "upcoming" || !t.lessons));
  const other = stage(OTHER, null, true);
  return { class_id: cls.id, class_name: cls.name, course_id: cls.course_id, course_name: cls.course_name, colour: cls.colour, settings, stages: other.games.length ? [...stages, other] : stages,
    free: new Set(acts.filter((x) => x.due_at).map((x) => x.id)),
    homework: hw.map((a) => { const only = targets.filter((r) => r.assignment_id === a.id).map((r) => r.student_id); return { activity: a.activity_id, students: only.length ? only : null }; }) };
}

export interface Stop { id: string; boss: boolean; title: string | null; type: string | null; label: string | null; stars: number; open: boolean; played: number; best: number | null }
export interface Stage { key: string; path: string; title: string | null; open: boolean; stops: Stop[]; hidden: Stop[]; next: string | null }

/** Each student's way through a class's map. Map: student id → stages. */
export async function studentMaps(base: MapBase, studentIds: string[]): Promise<Map<string, Stage[]>> {
  const S = studentIds, ids = base.stages.flatMap((s) => s.games.map((g) => g.id));
  const [tries, unlocks, bosses] = S.length ? await Promise.all([
    ids.length ? all<any>(`SELECT student_id, activity_id, COUNT(*) n, MAX(max_score) top, MAX(CASE WHEN counts=1 THEN score * 100.0 / NULLIF(max_score,0) END) best FROM activity_attempts
      WHERE student_id IN (${inList(S)}) AND activity_id IN (${inList(ids)}) AND finished_at IS NOT NULL GROUP BY student_id, activity_id`, [...S, ...ids]) : Promise.resolve([]),
    all<any>(`SELECT student_id, stop FROM quest_unlocks WHERE class_id=? AND student_id IN (${inList(S)})`, [base.class_id, ...S]),
    all<any>(`SELECT student_id, stage, COUNT(*) n, MIN(CASE WHEN status='won' THEN wrong END) misses FROM boss_attempts WHERE class_id=? AND status<>'active' AND student_id IN (${inList(S)}) GROUP BY student_id, stage`, [base.class_id, ...S]),
  ]) : [[], [], []];
  return new Map(S.map((sid) => {
    const done = new Map(tries.filter((r) => r.student_id === sid).map((r) => [r.activity_id, r]));
    const opened = new Set(unlocks.filter((r) => r.student_id === sid).map((r) => r.stop));
    const boss = new Map(bosses.filter((r) => r.student_id === sid).map((r) => [r.stage, r]));
    const mine = new Set(base.homework.filter((a) => !a.students || a.students.includes(sid)).map((a) => a.activity));
    return [sid, base.stages.map((s): Stage => {
      const { pass_pct: pass, any_order: free } = pathOf(base.settings, s.key);
      const row = (g: Game): Stop => { const r = done.get(g.id), best = r?.best == null ? null : Math.round(Number(r.best) + 1e-6);
        // Flashcards aren't scored: going through them all earns the stars. 99.6% must not round up to three stars.
        const stars = !r ? 0 : !Number(r.top) ? 3 : starsFor(Number(r.best) >= 99.999 ? 100 : Math.min(99, best!), pass);
        return { id: g.id, boss: false, title: g.title, type: g.type, label: g.label, stars, open: false, played: Number(r?.n ?? 0), best }; };
      const stops: Stop[] = []; let clear = true;
      for (const g of s.games.filter((x) => !x.hidden)) {
        const p = row(g);
        // Never lock what a student has played, has as homework, has a deadline for, or was let into.
        p.open = p.played > 0 || opened.has(g.id) || mine.has(g.id) || base.free.has(g.id) || (s.open && (clear || free));
        if (!p.stars) clear = false;
        stops.push(p);
      }
      if (s.boss) { const r = boss.get(s.key), won = r?.misses != null;
        stops.push({ id: `boss:${s.key}`, boss: true, title: null, type: null, label: null, stars: won ? BOSS.hearts - Number(r.misses) : 0, open: won || opened.has(`boss:${s.key}`) || (s.open && clear), played: Number(r?.n ?? 0), best: null }); }
      return { key: s.key, path: s.path, title: s.title, open: s.open || stops.some((p) => p.open), stops, hidden: s.games.filter((x) => x.hidden).map((g) => ({ ...row(g), open: true })), next: stops.find((p) => p.open && !p.stars)?.id ?? null };
    })];
  }));
}

export interface Week { class_id: string; class_name: string; course_name: string; map_id: string; stage: string; stage_title: string | null; stop: Stop; lesson: { id: string; title: string; starts_at: string }; when: "week" | "last" | "next"; linked: boolean; opens_at: string | null }
/** Monday to Sunday, in the centre's time zone. */
export function thisWeek(now = new Date()): [string, string] {
  const today = dayKey(now, config.timezone), monday = addDays(today, -dowOf(today));
  return [zonedTime(monday, "00:00", config.timezone).toISOString(), zonedTime(addDays(monday, 7), "00:00", config.timezone).toISOString()];
}
/**
 * The one stop to play now, from the timetable: the newest lesson of this week that has begun, then the ones still to come.
 * Lessons here don't happen every week, so without one it follows the last lesson taught, or else the next one booked.
 */
export async function weekStop(base: MapBase, stages: Stage[], now = new Date()): Promise<Week | null> {
  const lessons = await all<any>("SELECT id, title, topic_id, starts_at FROM lessons WHERE class_id=? AND status<>'cancelled' ORDER BY starts_at", [base.class_id]);
  const [from, to] = thisWeek(now), at = now.toISOString();
  const begun = lessons.filter((l) => l.starts_at <= at).reverse(), ahead = lessons.filter((l) => l.starts_at > at);
  const week = [...begun, ...ahead].filter((l) => l.starts_at >= from && l.starts_at < to);
  const [when, picks]: [Week["when"], any[]] = week.length ? ["week", week] : begun.length ? ["last", begun.slice(0, 1)] : ["next", ahead.slice(0, 1)];
  if (!picks.length) return null;
  const made = await all<any>(`SELECT x.id, m.lesson_id FROM activities x JOIN materials m ON m.id=x.material_id JOIN activity_classes ac ON ac.activity_id=x.id AND ac.class_id=? WHERE m.lesson_id IN (${inList(picks)})`, [base.class_id, ...picks.map((l) => l.id)]);
  const found = (stage: Stage, stop: Stop, l: any, opens_at: string | null = null, linked = true): Week => ({ class_id: base.class_id, class_name: base.class_name, course_name: base.course_name, map_id: stage.path, stage: stage.key, stage_title: stage.title, stop, lesson: { id: l.id, title: l.title, starts_at: l.starts_at }, when, linked, opens_at });
  let later: Week | null = null;
  for (const l of picks) {
    // A game made from this lesson's own material comes first, then the student's place in the lesson's topic.
    for (const s of stages) { const p = s.stops.find((x) => x.open && !x.stars && made.some((m) => m.id === x.id && m.lesson_id === l.id)); if (p) return found(s, p, l); }
    const s = l.topic_id && stages.find((x) => x.key === l.topic_id), next = s && s.stops.find((x: Stop) => x.id === s.next);
    if (next) return found(s, next, l);
    if (s && !s.open && s.stops.length && l.starts_at > at) later ??= found(s, s.stops[0], l, l.starts_at);
  }
  if (later) return later;
  // The lesson has no topic, or its topic has no stop left: carry on along the same map.
  const home = stages.find((s) => picks.some((l) => l.topic_id === s.key))?.path;
  const s = stages.find((x) => x.next && x.path === home) ?? stages.find((x) => x.next);
  return s ? found(s, s.stops.find((p) => p.id === s.next)!, picks[0], null, false) : null;
}

export interface StudentMap { class_id: string; class_name: string; course_id: string; course_name: string; colour: string; map_id: string; name: string | null; settings: { pass_pct: number; two_pct: number; any_order: boolean }; stages: Stage[] }
/** A class's maps as one student sees them. Someone who isn't there yet sees them as a new student would. */
export async function classMaps(base: MapBase, studentId: string): Promise<{ maps: StudentMap[]; week: Week | null }> {
  const stages = (await studentMaps(base, [studentId])).get(studentId)!;
  const maps = base.settings.paths.map((p): StudentMap => ({ class_id: base.class_id, class_name: base.class_name, course_id: base.course_id, course_name: base.course_name, colour: base.colour, map_id: p.id, name: p.name,
    settings: { pass_pct: p.pass_pct, two_pct: TWO_STARS, any_order: p.any_order }, stages: stages.filter((s) => s.path === p.id) }));
  return { maps: maps.filter((m, k) => !k || m.stages.length), week: await weekStop(base, stages) };
}
export async function mapsFor(studentId: string) {
  const maps: StudentMap[] = [], weeks: Week[] = [];
  for (const id of await studentClassIds(studentId)) {
    const b = await mapBase(id), c = b && await classMaps(b, studentId);
    if (c) { maps.push(...c.maps); if (c.week) weeks.push(c.week); }
  }
  return { maps, weeks };
}

/** Activities still locked for a student in every class that has them. */
export async function lockedGames(studentId: string): Promise<Set<string>> {
  const open = new Set<string>(), shut = new Set<string>();
  for (const m of (await mapsFor(studentId)).maps) for (const s of m.stages) for (const p of [...s.stops, ...s.hidden]) if (!p.boss) (p.open ? open : shut).add(p.id);
  open.forEach((id) => shut.delete(id));
  return shut;
}

/** Where one activity stands for a student. Open in any of their classes means open. Null: not on any of their maps. */
export async function stopFor(activityId: string, studentId: string) {
  let found: { stop: Stop; stage: Stage; pass_pct: number; two_pct: number } | null = null;
  for (const { class_id } of await all<any>("SELECT ac.class_id FROM activity_classes ac JOIN enrolments e ON e.class_id=ac.class_id AND e.student_id=? AND e.status='active' WHERE ac.activity_id=?", [studentId, activityId])) {
    const b = await mapBase(class_id);
    for (const stage of b ? (await studentMaps(b, [studentId])).get(studentId)! : []) {
      const stop = [...stage.stops, ...stage.hidden].find((p) => p.id === activityId);
      if (stop && (!found || (stop.open && !found.stop.open))) { const pass = pathOf(b!.settings, stage.key).pass_pct; found = { stop, stage, pass_pct: pass, two_pct: TWO_STARS }; };
    }
  }
  return found;
}

// Understandable progress: per-topic status for a class and for a student, with the reasons behind it.
// Everything is computed per class in a fixed number of queries, however many students and topics it has,
// so dashboards stay fast on a remote database.
import { all, one } from "../lib/db.js";

export interface TopicProgress {
  id: string; title: string; position: number; lessons: number; taught: number;
  state: "upcoming" | "current" | "covered";
  student?: { state: "done" | "catchup" | "current" | "upcoming" | "practise"; mastery: number | null; reasons: string[]; missed: { id: string; title: string; starts_at: string }[]; missing: { id: string; title: string }[] };
}

const inList = (xs: unknown[]) => xs.map(() => "?").join(",") || "''";

/** Topics of the class's course plus their lessons (not cancelled) in this class. */
async function classBase(classId: string) {
  const cls = await one<any>("SELECT course_id FROM classes WHERE id=?", [classId]);
  if (!cls) return null;
  const [topics, lessons] = await Promise.all([
    all<any>("SELECT * FROM topics WHERE course_id=? ORDER BY position", [cls.course_id]),
    all<any>("SELECT id, topic_id, starts_at, ends_at FROM lessons WHERE class_id=? AND topic_id IS NOT NULL AND status != 'cancelled'", [classId]),
  ]);
  const now = new Date().toISOString();
  const lastStart = new Map<string, string>();
  const list: TopicProgress[] = topics.map((t) => {
    const ls = lessons.filter((l) => l.topic_id === t.id);
    const taught = ls.filter((l) => l.ends_at <= now).length;
    const state = !ls.length ? "upcoming" : taught === ls.length ? "covered" : taught > 0 || ls.some((l) => l.starts_at <= now) ? "current" : "upcoming";
    for (const l of ls) if (!lastStart.has(t.id) || l.starts_at > lastStart.get(t.id)!) lastStart.set(t.id, l.starts_at);
    return { id: t.id, title: t.title, position: t.position, lessons: ls.length, taught, state };
  });
  return { courseId: cls.course_id as string, topics: list, lastStart };
}

export async function classTopics(classId: string): Promise<TopicProgress[]> {
  return (await classBase(classId))?.topics ?? [];
}

/** Per-topic progress for several students of one class. Map: student id → topics. */
export async function classStudentTopics(classId: string, studentIds: string[]): Promise<Map<string, TopicProgress[]>> {
  const out = new Map<string, TopicProgress[]>();
  const base = await classBase(classId);
  if (!base || !studentIds.length) { for (const s of studentIds) out.set(s, []); return out; }
  const { topics, lastStart } = base;
  const topicIds = topics.map((t) => t.id);
  const now = new Date().toISOString();
  const S = studentIds, T = topicIds;

  const [enrols, missed, asg, hw, act] = await Promise.all([
    all<any>(`SELECT student_id, start_date FROM enrolments WHERE class_id=? AND student_id IN (${inList(S)})`, [classId, ...S]),
    all<any>(`SELECT a.student_id, l.id, l.title, l.starts_at, l.topic_id FROM lessons l JOIN attendance a ON a.lesson_id = l.id
      WHERE l.class_id=? AND a.student_id IN (${inList(S)}) AND l.topic_id IS NOT NULL AND a.status IN ('absent','excused') ORDER BY l.starts_at`, [classId, ...S]),
    T.length ? all<any>(`SELECT DISTINCT a.id, a.title, a.due_at, a.topic_id FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id AND ac.class_id=?
      WHERE a.topic_id IN (${inList(T)}) AND a.status='published'`, [classId, ...T]) : Promise.resolve([]),
    T.length ? all<any>(`SELECT s.student_id, a.topic_id, AVG(s.score * 100.0 / NULLIF(s.max_score,0)) p FROM submissions s JOIN assignments a ON a.id = s.assignment_id
      WHERE s.student_id IN (${inList(S)}) AND a.topic_id IN (${inList(T)}) AND s.status='released' GROUP BY s.student_id, a.topic_id`, [...S, ...T]) : Promise.resolve([]),
    T.length ? all<any>(`SELECT b.student_id, b.topic_id, AVG(b.best) p FROM (SELECT t.student_id, x.topic_id, MAX(t.score * 100.0 / NULLIF(t.max_score,0)) best FROM activity_attempts t JOIN activities x ON x.id=t.activity_id
      WHERE t.student_id IN (${inList(S)}) AND x.topic_id IN (${inList(T)}) AND t.finished_at IS NOT NULL AND t.counts=1 AND t.max_score > 0 GROUP BY t.student_id, x.topic_id, t.activity_id) b GROUP BY b.student_id, b.topic_id`, [...S, ...T]) : Promise.resolve([]),
  ]);
  // Catching up: the student opened a material from the missed lesson or the topic afterwards.
  const pastDue = asg.filter((a) => a.due_at < now);
  const [views, handedIn] = await Promise.all([
    missed.length ? all<any>(`SELECT v.student_id, m.lesson_id, m.topic_id, MAX(v.last_at) last_at FROM material_views v JOIN materials m ON m.id = v.material_id
      WHERE v.student_id IN (${inList(S)}) AND (m.lesson_id IN (${inList(missed.map((l) => l.id))}) OR m.topic_id IN (${inList(T)})) GROUP BY v.student_id, m.lesson_id, m.topic_id`, [...S, ...missed.map((l) => l.id), ...T]) : Promise.resolve([]),
    pastDue.length ? all<any>(`SELECT DISTINCT assignment_id, student_id FROM submissions WHERE assignment_id IN (${inList(pastDue.map((a) => a.id))}) AND student_id IN (${inList(S)}) AND submitted_at IS NOT NULL`, [...pastDue.map((a) => a.id), ...S]) : Promise.resolve([]),
  ]);

  const startOf = new Map(enrols.map((e) => [e.student_id, e]));
  const key = (...p: unknown[]) => p.join("\u0000");
  const hwP = new Map(hw.map((r) => [key(r.student_id, r.topic_id), r.p]));
  const actP = new Map(act.map((r) => [key(r.student_id, r.topic_id), r.p]));
  const done = new Set(handedIn.map((r) => key(r.assignment_id, r.student_id)));

  for (const sid of S) {
    const enr = startOf.get(sid);
    out.set(sid, topics.map((t) => {
      const mine = missed.filter((l) => l.student_id === sid && l.topic_id === t.id);
      const stillMissed = mine.filter((l) => !views.some((v) => v.student_id === sid && (v.lesson_id === l.id || v.topic_id === t.id) && v.last_at >= l.starts_at))
        .map((l) => ({ id: l.id, title: l.title, starts_at: l.starts_at }));
      const missing = pastDue.filter((a) => a.topic_id === t.id && !done.has(key(a.id, sid)));
      const scores = [hwP.get(key(sid, t.id)), actP.get(key(sid, t.id))].filter((x) => x !== null && x !== undefined) as number[];
      const mastery = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
      const reasons: string[] = [];
      if (stillMissed.length) reasons.push(`Missed ${stillMissed.length} lesson${stillMissed.length > 1 ? "s" : ""} — review the lesson materials`);
      if (missing.length) reasons.push(`${missing.length} homework not handed in`);
      if (mastery !== null && mastery < 60) reasons.push(`Scores average ${mastery}% — more practice will help`);
      let state: NonNullable<TopicProgress["student"]>["state"];
      if (enr && t.state === "covered" && t.lessons && (lastStart.get(t.id) as any) < enr.start_date) state = "done";
      else if (stillMissed.length || missing.length) state = "catchup";
      else if (mastery !== null && mastery < 60) state = "practise";
      else state = t.state === "covered" ? "done" : t.state === "current" ? "current" : "upcoming";
      return { ...t, student: { state, mastery, reasons, missed: stillMissed, missing: missing.map((m) => ({ id: m.id, title: m.title })) } };
    }));
  }
  return out;
}

export async function studentTopics(classId: string, studentId: string): Promise<TopicProgress[]> {
  return (await classStudentTopics(classId, [studentId])).get(studentId) ?? [];
}

type Attendance = { present: number; absent: number; late: number; excused: number; total: number; rate: number | null };
export function summarise(rows: { status: string; n: number }[]): Attendance {
  const c: Record<string, number> = { present: 0, absent: 0, late: 0, excused: 0 };
  for (const r of rows) c[r.status] = r.n;
  const total = c.present + c.absent + c.late + c.excused;
  return { present: c.present, absent: c.absent, late: c.late, excused: c.excused, total, rate: total ? Math.round(((c.present + c.late) / total) * 100) : null };
}

export async function attendanceSummary(studentId: string, classId?: string) {
  return summarise(await all<any>(`SELECT a.status, COUNT(*) n FROM attendance a JOIN lessons l ON l.id = a.lesson_id WHERE a.student_id=? ${classId ? "AND l.class_id=?" : ""} GROUP BY a.status`, classId ? [studentId, classId] : [studentId]));
}

/** Attendance in one class for several students. Map: student id → summary. */
export async function classAttendance(classId: string, studentIds: string[]): Promise<Map<string, Attendance>> {
  const rows = studentIds.length ? await all<any>(`SELECT a.student_id, a.status, COUNT(*) n FROM attendance a JOIN lessons l ON l.id = a.lesson_id
    WHERE l.class_id=? AND a.student_id IN (${inList(studentIds)}) GROUP BY a.student_id, a.status`, [classId, ...studentIds]) : [];
  return new Map(studentIds.map((s) => [s, summarise(rows.filter((r) => r.student_id === s))]));
}

/**
 * Overdue homework each student hasn't handed in, for one class: every published or closed assignment set to the
 * class (or to the student alone), with or without a topic. Paper work is left out: it's handed in in class.
 */
export async function overdueHomework(classId: string, studentIds: string[]): Promise<Map<string, { id: string; title: string }[]>> {
  const out = new Map<string, { id: string; title: string }[]>(studentIds.map((s) => [s, []]));
  if (!studentIds.length) return out;
  const now = new Date().toISOString();
  const asg = await all<any>(`SELECT DISTINCT a.id, a.title, a.due_at FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id AND ac.class_id=?
    WHERE a.status IN ('published','closed') AND a.kind <> 'offline' AND a.due_at < ? ORDER BY a.due_at`, [classId, now]);
  if (!asg.length) return out;
  const A = asg.map((a) => a.id);
  const [targets, handed, enrols] = await Promise.all([
    all<any>(`SELECT assignment_id, student_id FROM assignment_students WHERE assignment_id IN (${inList(A)})`, A),
    all<any>(`SELECT DISTINCT assignment_id, student_id FROM submissions WHERE assignment_id IN (${inList(A)}) AND student_id IN (${inList(studentIds)}) AND submitted_at IS NOT NULL`, [...A, ...studentIds]),
    all<any>(`SELECT student_id, start_date FROM enrolments WHERE class_id=? AND student_id IN (${inList(studentIds)})`, [classId, ...studentIds]),
  ]);
  const done = new Set(handed.map((r) => `${r.assignment_id}|${r.student_id}`));
  const start = new Map(enrols.map((e) => [e.student_id, String(e.start_date ?? "")]));
  for (const a of asg) {
    const only = targets.filter((t) => t.assignment_id === a.id).map((t) => t.student_id);
    for (const sid of studentIds) {
      if (only.length && !only.includes(sid)) continue;
      if ((start.get(sid) ?? "") > a.due_at.slice(0, 10)) continue; // joined after it was due
      if (!done.has(`${a.id}|${sid}`)) out.get(sid)!.push({ id: a.id, title: a.title });
    }
  }
  return out;
}

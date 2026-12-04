// Understandable progress: per-topic status for a class and for a student, with the reasons behind it.
import { all, one } from "../lib/db.js";

export interface TopicProgress {
  id: string; title: string; position: number; lessons: number; taught: number;
  state: "upcoming" | "current" | "covered";
  student?: { state: "done" | "catchup" | "current" | "upcoming" | "practise"; mastery: number | null; reasons: string[]; missed: { id: string; title: string; starts_at: string }[]; missing: { id: string; title: string }[] };
}

export function classTopics(classId: string): TopicProgress[] {
  const cls = one<any>("SELECT course_id FROM classes WHERE id=?", [classId]);
  if (!cls) return [];
  const topics = all<any>("SELECT * FROM topics WHERE course_id=? ORDER BY position", [cls.course_id]);
  const now = new Date().toISOString();
  return topics.map((t) => {
    const ls = all<any>("SELECT starts_at, ends_at, status FROM lessons WHERE class_id=? AND topic_id=? AND status != 'cancelled'", [classId, t.id]);
    const taught = ls.filter((l) => l.ends_at <= now).length;
    const state = !ls.length ? "upcoming" : taught === ls.length ? "covered" : taught > 0 || ls.some((l) => l.starts_at <= now) ? "current" : "upcoming";
    return { id: t.id, title: t.title, position: t.position, lessons: ls.length, taught, state };
  });
}

export function studentTopics(classId: string, studentId: string): TopicProgress[] {
  const enr = one<any>("SELECT start_date FROM enrolments WHERE class_id=? AND student_id=?", [classId, studentId]);
  const now = new Date().toISOString();
  return classTopics(classId).map((t) => {
    const missed = all<any>(`SELECT l.id, l.title, l.starts_at FROM lessons l JOIN attendance a ON a.lesson_id = l.id AND a.student_id = ?
      WHERE l.class_id=? AND l.topic_id=? AND a.status IN ('absent','excused') ORDER BY l.starts_at`, [studentId, classId, t.id]);
    // Catching up: the student opened a material from the missed lesson or the topic afterwards.
    const caughtUp = missed.filter((l) => !!one(`SELECT 1 FROM material_views v JOIN materials m ON m.id = v.material_id WHERE v.student_id=? AND (m.lesson_id=? OR m.topic_id=?) AND v.last_at >= ?`, [studentId, l.id, t.id, l.starts_at]));
    const stillMissed = missed.filter((l) => !caughtUp.includes(l));
    const asg = all<any>(`SELECT DISTINCT a.id, a.title, a.due_at FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id AND ac.class_id=?
      WHERE a.topic_id=? AND a.status='published'`, [classId, t.id]);
    const missing = asg.filter((a) => a.due_at < now && !one("SELECT 1 FROM submissions WHERE assignment_id=? AND student_id=? AND submitted_at IS NOT NULL", [a.id, studentId]));
    const hw = one<any>(`SELECT AVG(s.score * 100.0 / NULLIF(s.max_score,0)) p FROM submissions s JOIN assignments a ON a.id = s.assignment_id
      WHERE s.student_id=? AND a.topic_id=? AND s.status='released'`, [studentId, t.id])?.p ?? null;
    const act = one<any>(`SELECT AVG(best) p FROM (SELECT MAX(t.score * 100.0 / NULLIF(t.max_score,0)) best FROM activity_attempts t JOIN activities x ON x.id=t.activity_id
      WHERE t.student_id=? AND x.topic_id=? AND t.finished_at IS NOT NULL AND t.max_score > 0 GROUP BY t.activity_id)`, [studentId, t.id])?.p ?? null;
    const scores = [hw, act].filter((x) => x !== null) as number[];
    const mastery = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
    const reasons: string[] = [];
    if (stillMissed.length) reasons.push(`Missed ${stillMissed.length} lesson${stillMissed.length > 1 ? "s" : ""} — review the lesson materials`);
    if (missing.length) reasons.push(`${missing.length} homework not handed in`);
    if (mastery !== null && mastery < 60) reasons.push(`Scores average ${mastery}% — more practice will help`);
    let state: NonNullable<TopicProgress["student"]>["state"];
    if (enr && t.state === "covered" && t.lessons && all<any>("SELECT starts_at FROM lessons WHERE class_id=? AND topic_id=? AND status!='cancelled' ORDER BY starts_at DESC LIMIT 1", [classId, t.id])[0]?.starts_at < enr.start_date) state = "done";
    else if (stillMissed.length || missing.length) state = "catchup";
    else if (mastery !== null && mastery < 60) state = "practise";
    else state = t.state === "covered" ? "done" : t.state === "current" ? "current" : "upcoming";
    return { ...t, student: { state, mastery, reasons, missed: stillMissed, missing: missing.map((m) => ({ id: m.id, title: m.title })) } };
  });
}

export function attendanceSummary(studentId: string, classId?: string) {
  const rows = all<any>(`SELECT a.status, COUNT(*) n FROM attendance a JOIN lessons l ON l.id = a.lesson_id WHERE a.student_id=? ${classId ? "AND l.class_id=?" : ""} GROUP BY a.status`, classId ? [studentId, classId] : [studentId]);
  const c: Record<string, number> = { present: 0, absent: 0, late: 0, excused: 0 };
  for (const r of rows) c[r.status] = r.n;
  const total = c.present + c.absent + c.late + c.excused;
  return { ...c, total, rate: total ? Math.round(((c.present + c.late) / total) * 100) : null };
}

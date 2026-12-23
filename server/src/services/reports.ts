// Progress reports: gathers one student's attendance, homework, results, topics and lesson feedback between two dates,
// and drafts the wording. The tutor edits the words; the figures are kept as they were when the report was made.
import { all, one } from "../lib/db.js";
import { config } from "../lib/config.js";
import { addDays, zonedTime } from "../lib/util.js";

export type ReportLang = "en" | "zh";
const inList = (x: unknown[]) => x.map(() => "?").join(",") || "''";
const mean = (xs: number[]): number | null => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

export interface ReportData {
  student: { id: string; name: string; year_level: string | null }; tutor: string; centre: string;
  classes: { id: string; name: string; course: string; format: string }[];
  attendance: { total: number; present: number; late: number; excused: number; absent: number; rate: number | null };
  lessons: { id: string; date: string; title: string; class_name: string; status: string | null; recap: string | null; went_well: string | null; next_step: string | null; effort: number | null }[];
  homework: { set: number; handed_in: number; on_time: number; late: number; missing: { title: string; due: string }[] };
  results: { title: string; category: string; date: string; score: number; max: number; pct: number; feedback: string | null }[];
  average: number | null; previous_average: number | null; trend: number | null; effort: number | null;
  topics: { id: string; title: string; course: string; pct: number; pieces: number }[];
  practice: { sessions: number; minutes: number; average: number | null };
}
export interface ReportContent { summary: string; strengths: string[]; improve: string[]; next_steps: string[]; message: string; show: Record<"attendance" | "homework" | "results" | "topics" | "practice" | "lessons", boolean> }

/** `from` and `to` are days (YYYY-MM-DD) in the tutor's time zone, both included. */
export async function compile(studentId: string, classIds: string[], from: string, to: string, tutor: string, centre: string): Promise<ReportData> {
  const start = zonedTime(from, "00:00", config.timezone).toISOString(), end = zonedTime(addDays(to, 1), "00:00", config.timezone).toISOString();
  const span = Math.round((Date.parse(end) - Date.parse(start)) / 864e5), before = new Date(Date.parse(start) - span * 864e5).toISOString();
  const now = new Date().toISOString(), K = classIds, inK = inList(K);
  const student = (await one<any>("SELECT u.id, u.name, p.year_level FROM users u LEFT JOIN student_profiles p ON p.user_id=u.id WHERE u.id=?", [studentId]))!;
  // Set for this student: the whole class, or a list of students that includes them.
  const mine = `(NOT EXISTS (SELECT 1 FROM assignment_students t WHERE t.assignment_id=a.id) OR EXISTS (SELECT 1 FROM assignment_students t WHERE t.assignment_id=a.id AND t.student_id=?))`;
  const [classes, lessons, work, released, prev, plays] = await Promise.all([
    all<any>(`SELECT k.id, k.name, k.format, c.name course FROM classes k JOIN courses c ON c.id=k.course_id WHERE k.id IN (${inK}) ORDER BY c.name`, K),
    all<any>(`SELECT l.id, l.starts_at date, l.title, l.recap, k.name class_name, a.status, f.went_well, f.next_step, f.effort FROM lessons l JOIN classes k ON k.id=l.class_id JOIN enrolments e ON e.class_id=k.id AND e.student_id=?
      LEFT JOIN attendance a ON a.lesson_id=l.id AND a.student_id=e.student_id LEFT JOIN lesson_feedback f ON f.lesson_id=l.id AND f.student_id=e.student_id
      WHERE l.class_id IN (${inK}) AND l.status!='cancelled' AND l.starts_at >= ? AND l.starts_at < ? AND l.ends_at <= ? AND e.start_date <= substr(l.starts_at,1,10) ORDER BY l.starts_at`, [studentId, ...K, start, end, now]),
    all<any>(`SELECT DISTINCT a.id, a.title, a.due_at, (SELECT MIN(s.is_late) FROM submissions s WHERE s.assignment_id=a.id AND s.student_id=? AND s.submitted_at IS NOT NULL) late FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id JOIN enrolments e ON e.class_id=ac.class_id AND e.student_id=?
      WHERE ac.class_id IN (${inK}) AND a.status!='draft' AND a.due_at >= ? AND a.due_at < ? AND a.due_at <= ? AND e.start_date <= substr(a.due_at,1,10) AND ${mine}
        AND (a.kind!='offline' OR EXISTS (SELECT 1 FROM submissions z WHERE z.assignment_id=a.id)) ORDER BY a.due_at`, [studentId, studentId, ...K, start, end, now, studentId]),
    all<any>(`SELECT DISTINCT ON (a.id) a.id, a.title, a.category, a.topic_id, t.title topic, c.name course, s.score, s.max_score max, COALESCE(s.submitted_at, s.released_at) date, s.feedback FROM submissions s JOIN assignments a ON a.id=s.assignment_id
      JOIN assignment_classes ac ON ac.assignment_id=a.id JOIN courses c ON c.id=a.course_id LEFT JOIN topics t ON t.id=a.topic_id
      WHERE s.student_id=? AND ac.class_id IN (${inK}) AND s.status='released' AND s.max_score > 0 AND s.score IS NOT NULL AND COALESCE(s.submitted_at, s.released_at) >= ? AND COALESCE(s.submitted_at, s.released_at) < ? ORDER BY a.id, s.attempt DESC`, [studentId, ...K, start, end]),
    one<any>(`SELECT AVG(s.score*100.0/s.max_score) v FROM submissions s WHERE s.student_id=? AND s.status='released' AND s.max_score > 0 AND EXISTS (SELECT 1 FROM assignment_classes ac WHERE ac.assignment_id=s.assignment_id AND ac.class_id IN (${inK}))
      AND COALESCE(s.submitted_at, s.released_at) >= ? AND COALESCE(s.submitted_at, s.released_at) < ?`, [studentId, ...K, before, start]),
    all<any>(`SELECT x.topic_id, tp.title topic, c.name course, t.score, t.max_score max, t.time_spent_sec sec FROM activity_attempts t JOIN activities x ON x.id=t.activity_id JOIN courses c ON c.id=x.course_id LEFT JOIN topics tp ON tp.id=x.topic_id
      WHERE t.student_id=? AND t.finished_at >= ? AND t.finished_at < ? AND EXISTS (SELECT 1 FROM classes k WHERE k.course_id=x.course_id AND k.id IN (${inK}))`, [studentId, start, end, ...K]),
  ]);
  const n = (s: string) => lessons.filter((l) => l.status === s).length;
  const total = lessons.filter((l) => l.status).length;
  const results = released.map((r) => ({ title: r.title, category: r.category, date: r.date, score: Number(r.score), max: Number(r.max), pct: Math.round((r.score / r.max) * 100), feedback: r.feedback ?? null, topic_id: r.topic_id, topic: r.topic, course: r.course })).sort((a, b) => a.date.localeCompare(b.date));
  const pcts = results.map((r) => r.pct), half = Math.floor(pcts.length / 2);
  const topics = new Map<string, { id: string; title: string; course: string; xs: number[] }>();
  for (const x of <any[]>[...results, ...(plays as any[]).filter((p) => p.max > 0).map((p) => ({ ...p, pct: (p.score / p.max) * 100 }))]) {
    if (!x.topic_id) continue;
    const t = topics.get(x.topic_id) ?? { id: x.topic_id, title: x.topic, course: x.course, xs: [] as number[] }; t.xs.push(x.pct); topics.set(x.topic_id, t);
  }
  const efforts = lessons.map((l) => l.effort).filter((x) => x !== null).map(Number);
  const inHand = work.filter((w) => w.late !== null);
  return {
    student: { id: student.id, name: student.name, year_level: student.year_level ?? null }, tutor, centre, classes,
    attendance: { total, present: n("present"), late: n("late"), excused: n("excused"), absent: n("absent"), rate: total ? Math.round(((n("present") + n("late")) / total) * 100) : null },
    lessons: lessons.map((l) => ({ ...l, effort: l.effort === null ? null : Number(l.effort) })),
    homework: { set: work.length, handed_in: inHand.length, on_time: inHand.filter((w) => !Number(w.late)).length, late: inHand.filter((w) => Number(w.late)).length, missing: work.filter((w) => w.late === null).map((w) => ({ title: w.title, due: w.due_at })) },
    results: results.map(({ topic_id, topic, course, ...r }) => r),
    average: mean(pcts), previous_average: prev?.v === null || prev?.v === undefined ? null : Math.round(prev.v),
    // Later half against earlier half, only once there is enough to compare.
    trend: pcts.length >= 4 ? mean(pcts.slice(half))! - mean(pcts.slice(0, half))! : null,
    effort: efforts.length ? Math.round((efforts.reduce((a, b) => a + b, 0) / efforts.length) * 10) / 10 : null,
    topics: [...topics.values()].map((t) => ({ id: t.id, title: t.title, course: t.course, pct: mean(t.xs)!, pieces: t.xs.length })).sort((a, b) => b.pct - a.pct),
    practice: { sessions: plays.length, minutes: Math.round(plays.reduce((a, p) => a + (Number(p.sec) || 0), 0) / 60), average: mean(plays.filter((p) => p.max > 0).map((p) => (p.score / p.max) * 100)) },
  };
}

/** A first draft in plain words. Only says what the figures support. */
export function draft(d: ReportData, lang: ReportLang): ReportContent {
  const zh = lang === "zh", first = d.student.name.split(" ")[0], S = (en: string, cn: string) => (zh ? cn : en);
  const strengths: string[] = [], improve: string[] = [], next: string[] = [];
  const good = d.topics.filter((t) => t.pct >= 78).slice(0, 3), weak = [...d.topics].reverse().filter((t) => t.pct < 68).slice(0, 3);
  const h = d.homework, a = d.attendance;
  for (const t of good) strengths.push(S(`${t.title}: averaging ${t.pct}%.`, `${t.title}：平均 ${t.pct}%。`));
  if (a.total >= 3 && a.rate! >= 95) strengths.push(S(`Excellent attendance: ${a.present + a.late} of ${a.total} lessons.`, `出勤非常好：${a.total} 节课出席 ${a.present + a.late} 节。`));
  if (h.set >= 3 && h.on_time === h.set) strengths.push(S("Every piece of homework was handed in on time.", "所有作业都按时提交。"));
  if (d.trend !== null && d.trend >= 4) strengths.push(S(`Results rose by ${d.trend} points during this period.`, `这段时间成绩提高了 ${d.trend} 分。`));
  if (d.practice.sessions >= 4) strengths.push(S(`Practised independently ${d.practice.sessions} times.`, `自主练习 ${d.practice.sessions} 次。`));
  for (const t of weak) { improve.push(S(`${t.title}: averaging ${t.pct}%.`, `${t.title}：平均 ${t.pct}%。`)); next.push(S(`Revisit ${t.title} with short, regular practice.`, `用简短、有规律的练习复习「${t.title}」。`)); }
  if (h.missing.length) { improve.push(S(`${h.missing.length} ${h.missing.length === 1 ? "piece" : "pieces"} of homework not handed in.`, `有 ${h.missing.length} 份作业没有提交。`)); next.push(S("Agree a fixed time each week for homework.", "每周固定一个时间完成作业。")); }
  if (h.late >= 2) improve.push(S(`${h.late} pieces of homework arrived late.`, `有 ${h.late} 份作业迟交。`));
  if (a.total >= 3 && a.rate! < 85) { improve.push(S(`Attendance was ${a.rate}%. Missed lessons leave gaps in new topics.`, `出勤率为 ${a.rate}%，缺课会影响新内容的掌握。`)); next.push(S("Catch up on missed lessons using the shared materials.", "用分享的资料补上缺课内容。")); }
  if (d.trend !== null && d.trend <= -4) improve.push(S(`Results slipped by ${-d.trend} points in the second half of this period.`, `这段时间后半期成绩下降了 ${-d.trend} 分。`));
  for (const l of [...d.lessons].reverse().filter((x) => x.next_step).slice(0, 2)) next.push(l.next_step!);
  const bits = [
    a.total ? S(`${first} attended ${a.present + a.late} of ${a.total} lessons`, `${first} 出席了 ${a.total} 节课中的 ${a.present + a.late} 节`) : "",
    h.set ? S(`handed in ${h.handed_in} of ${h.set} pieces of homework`, `提交了 ${h.set} 份作业中的 ${h.handed_in} 份`) : "",
    d.average !== null ? S(`averaged ${d.average}% across ${d.results.length} marked ${d.results.length === 1 ? "piece" : "pieces"} of work`, `${d.results.length} 份已批改作业的平均分为 ${d.average}%`) : "",
  ].filter(Boolean);
  const list = zh ? bits.join("，") : bits.length > 1 ? `${bits.slice(0, -1).join(", ")} and ${bits[bits.length - 1]}` : bits[0] ?? "";
  const change = d.average !== null && d.previous_average !== null ? d.average - d.previous_average : null;
  const summary = !list ? S(`There were no lessons or marked work for ${first} in this period.`, `这段时间 ${first} 没有课程或已批改的作业。`)
    : `${list}${zh ? "。" : "."}${change !== null && Math.abs(change) >= 3 ? S(` That is ${Math.abs(change)} points ${change > 0 ? "higher" : "lower"} than the period before.`, `比上一阶段${change > 0 ? "提高" : "下降"}了 ${Math.abs(change)} 分。`) : ""}`;
  return { summary: summary.charAt(0).toUpperCase() + summary.slice(1), strengths, improve, next_steps: [...new Set(next)].slice(0, 4), message: "",
    show: { attendance: a.total > 0, homework: h.set > 0, results: d.results.length > 0, topics: d.topics.length > 0, practice: d.practice.sessions > 0, lessons: d.lessons.some((l) => l.recap || l.went_well) } };
}

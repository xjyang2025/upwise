// When a student may see the correct answers of an activity. Until then a wrong answer comes with a hint, so playing
// again means working it out. Once the answers are open, replays that day are practice: they don't raise the stars.
import { all, one } from "../../lib/db.js";
import { config } from "../../lib/config.js";
import { addDays, dayKey, someAsync, zonedTime } from "../../lib/util.js";
import { isRecipient } from "../../lib/access.js";
import { partScores } from "../parts.js";
import { stopFor } from "../quest.js";
import { today } from "../rewards.js";
import { canSubmit } from "../work.js";
import { hintFor, type ItemResult } from "./play.js";

/** Failing this many times opens the answers too, so nobody stays stuck. */
export const TRIES = 3;
const PASS = 60; // for an activity that isn't on a quest map
export type Why = "homework" | "pass" | null;
export interface AnswerState { /** The answers are in these results. */ open: boolean; /** The student may open them now. */ can: boolean; why: Why; pass_pct: number; tries_left: number }

/** Whether the student has seen this activity's answers today (in the centre's time zone). */
export async function seenToday(activityId: string, sid: string) {
  const r = await one<any>("SELECT MAX(answers_seen_at) t FROM activity_attempts WHERE activity_id=? AND student_id=?", [activityId, sid]);
  return !!r?.t && dayKey(new Date(r.t), config.timezone) === today();
}
export const tomorrow = () => zonedTime(addDays(today(), 1), "00:00", config.timezone).toISOString();

/** Homework using this activity that the student can still hand in (again): its answers would give the marks away. */
const homeworkOpen = async (activityId: string, sid: string) => someAsync(await all<any>("SELECT * FROM assignments WHERE activity_id=? AND status='published'", [activityId]), async (a) => {
  if (!await isRecipient(a.id, sid) || !(await canSubmit(a, sid)).ok) return false;
  // In a mixed homework the first finished try counts, so its answers are safe to show after that.
  const d = a.kind === "mixed" ? await one<any>("SELECT part_scores_json FROM submissions WHERE assignment_id=? AND student_id=? AND status='draft'", [a.id, sid]) : null;
  return !(d && partScores(d).activity_auto);
});

export async function answerState(at: any, sid: string): Promise<AnswerState> {
  const pass_pct = (await stopFor(at.activity_id, sid))?.pass_pct ?? PASS;
  const tries = Number((await one<any>("SELECT COUNT(*) n FROM activity_attempts WHERE activity_id=? AND student_id=? AND finished_at IS NOT NULL", [at.activity_id, sid]))!.n);
  const base = { pass_pct, tries_left: Math.max(0, TRIES - tries) };
  if (at.answers_seen_at) return { ...base, open: true, can: true, why: null };
  if (await homeworkOpen(at.activity_id, sid)) return { ...base, open: false, can: false, why: "homework" };
  const handedIn = !!await one("SELECT 1 FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE a.activity_id=? AND s.student_id=? AND s.submitted_at IS NOT NULL", [at.activity_id, sid]);
  const best = Number((await one<any>("SELECT MAX(score * 100.0 / NULLIF(max_score,0)) p FROM activity_attempts WHERE activity_id=? AND student_id=? AND finished_at IS NOT NULL", [at.activity_id, sid]))?.p ?? 0);
  const can = handedIn || best >= pass_pct || tries >= TRIES;
  return { ...base, open: false, can, why: can ? null : "pass" };
}

/** A wrong answer without its correct answer, explanation or spelling: a hint instead. Right answers keep their explanation. */
export function closed(type: string, item: any, answer: unknown, r: ItemResult & Record<string, any>) {
  if (r.correct || r.open) { const { expected: _e, ...rest } = r; return r.open ? rest : r; }
  if (r.review) { const { expected: _e, ...rest } = r; return rest; }
  const { expected: _e, feedback: _f, spelling: _s, ...rest } = r;
  return { ...rest, ...hintFor(type, item, answer, r) };
}

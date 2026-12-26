// What a homework is made of. Every type but "mixed" is one part; "mixed" lists its parts in the order students see them.
import { one } from "../lib/db.js";
import { parseJson } from "../lib/util.js";
import { scoreAttempt } from "./activities/play.js";

export type PartType = "questions" | "essay" | "file" | "activity";
export interface Part { type: PartType; marks?: number | null; instructions?: string | null }
/** Marks given to the parts of a mixed homework. `activity_auto` is the score the activity gave itself. */
export interface PartScores { essay?: number; file?: number; activity?: number; activity_auto?: { score: number; max: number; review?: boolean; attempt_id?: string } }

export const partsOf = (a: any): Part[] => (a.kind === "mixed" ? parseJson<Part[]>(a.parts_json, []) : a.kind === "offline" ? [] : [{ type: a.kind }]);
export const hasPart = (a: any, t: PartType) => partsOf(a).some((p) => p.type === t);
export const partScores = (s: any): PartScores => parseJson<PartScores>(s?.part_scores_json, {});

const rubricMax = async (id: string) => parseJson<any[]>((await one<any>("SELECT criteria_json FROM rubrics WHERE id=?", [id]))?.criteria_json, []).reduce((t, c) => t + Number(c.max), 0);
/** Marks each part is out of. */
export async function partMax(a: any, p: Part, scores: PartScores = {}): Promise<number> {
  if (p.type === "questions") return a.answer_key_id ? Number((await one<any>("SELECT COALESCE(SUM(marks),0) m FROM key_items WHERE answer_key_id=?", [a.answer_key_id]))!.m) : 0;
  if (p.type === "activity") {
    if (scores.activity_auto) return scores.activity_auto.max;
    const x = await one<any>("SELECT type, content_json FROM activities WHERE id=?", [a.activity_id]);
    if (!x) return 0;
    // An open question is worth one mark, given by the teacher.
    const r = scoreAttempt(x.type, parseJson<any>(x.content_json, { items: [] }), {});
    return r.max + r.open;
  }
  if (p.type === "essay" && a.rubric_id) return rubricMax(a.rubric_id);
  return Number(p.marks) || 0;
}
export async function mixedMax(a: any, scores: PartScores = {}) {
  let t = 0; for (const p of partsOf(a)) t += await partMax(a, p, scores);
  return t;
}
/** Each part with its mark and what it is out of. A part without a mark yet has score null. */
export async function partMarks(a: any, s: any) {
  const ps = partScores(s), out: { type: PartType; score: number | null; max: number; auto?: PartScores["activity_auto"] }[] = [];
  for (const p of partsOf(a)) {
    let score: number | null = p.type === "questions" ? null : ps[p.type] ?? null;
    if (p.type === "questions") {
      const r = (await one<any>("SELECT COUNT(*) n, SUM(CASE WHEN final_marks IS NULL THEN 1 ELSE 0 END) pending, SUM(final_marks) s FROM answer_results WHERE submission_id=?", [s.id]))!;
      if (r.n > 0 && !Number(r.pending)) score = Number(r.s);
    }
    out.push({ type: p.type, score, max: await partMax(a, p, ps), ...(p.type === "activity" && ps.activity_auto ? { auto: ps.activity_auto } : {}) });
  }
  return out;
}

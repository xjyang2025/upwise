// Answer keys → confirmed keys → submissions → auto-mark → teacher review → release.
import { z } from "zod";
import { all, insert, one, run, tx, lock } from "../../lib/db.js";
import { nowIso, parseJson, uid, htmlToText, forEachAsync } from "../../lib/util.js";
import { extractFile } from "../extract/cached.js";
import { parseAnswerKey, type ParsedItem } from "./keyParser.js";
import { markAnswer, isAutoFinal, type KeyItem } from "./engine.js";
import { readStudentAnswers } from "./studentAnswers.js";
import { aiAvailable, aiJson, aiStatus, AiError, type AiPart } from "../ai/index.js";
import { enqueue, registerJob, PermanentJobError } from "../jobs.js";
import { fileRow, readFileBytes } from "../storage.js";
import { getSettings } from "../../lib/settings.js";
import { notify } from "../notify.js";
import { rewardRelease, checkAchievements } from "../rewards.js";
import { petEvent } from "../pets.js";

// ───────────────────────────────────────────── answer keys
const AiKey = z.object({
  items: z.array(z.object({
    label: z.string().describe("Question number as printed, e.g. '1', '3a'"),
    prompt: z.string().nullable(),
    qtype: z.enum(["mcq", "truefalse", "short", "numeric", "math", "subjective"]),
    answer: z.string(),
    alternatives: z.array(z.string()),
    marks: z.number(),
    unit: z.string().nullable(),
    tolerance: z.number().nullable(),
    explanation: z.string().nullable(),
    instructions: z.string().nullable(),
    confidence: z.number().describe("0-1: how sure you are this answer was read correctly"),
    uncertain_reason: z.string().nullable(),
    source_page: z.number().nullable(),
  })),
  notes: z.array(z.string()),
});

export async function startAnswerKeyProcessing(keyId: string, userId: string, force = false) {
  await run("UPDATE answer_keys SET status='processing', error=NULL, updated_at=? WHERE id=?", [nowIso(), keyId]);
  return await enqueue("answer_key.extract", { keyId, userId }, { dedupeKey: `ak:${keyId}`, createdBy: userId, force });
}

registerJob("answer_key.extract", async ({ keyId, userId }) => {
  const key = await one<any>("SELECT * FROM answer_keys WHERE id = ?", [keyId]);
  if (!key?.source_file_id) throw new PermanentJobError("Answer key has no file.");
  const f = (await fileRow(key.source_file_id))!;
  let items: ParsedItem[] = [], notes: string[] = [], method = "";
  let ex;
  try { ex = await extractFile(f.id); }
  catch (e: any) { if (!aiAvailable()) throw new PermanentJobError(e.message); }
  if (ex) {
    const local = parseAnswerKey(ex.pages);
    items = local.items; notes = [...ex.warnings, ...local.notes]; method = `local:${ex.method}`;
  }
  // AI document understanding, when configured: better on handwriting, tables and worked solutions.
  const st = aiStatus();
  if (st.configured) {
    try {
      const parts: AiPart[] = [];
      if (f.ext === "pdf" && (st as any).pdf) parts.push({ type: "pdf", data: await readFileBytes(f) });
      else if (["png", "jpg", "webp"].includes(f.ext)) parts.push({ type: "image", data: await readFileBytes(f), mime: f.ext === "jpg" ? "image/jpeg" : f.ext === "png" ? "image/png" : "image/webp" });
      else if (ex?.text) parts.push({ type: "text", text: `<document>\n${ex.text.slice(0, 150_000)}\n</document>` });
      parts.push({ type: "text", text: "Extract every question's answer from this answer key / marking scheme. Keep each answer exactly tied to its question number. Include accepted alternatives, marks, units and tolerances when stated. Use qtype 'subjective' for answers that need judgement. Set confidence below 0.8 and explain in uncertain_reason when anything is unclear (handwriting, cut-off text, ambiguous numbering). Never guess an answer that isn't in the document." });
      const r = await aiJson({ purpose: "answer_key", userId, schema: AiKey, parts, effort: "medium", system: "You extract answer keys for teachers. Accuracy matters more than completeness; teachers review everything you return." });
      // Gap-fill passages and word boxes written in the built-in format are kept as read: the AI's flat list would lose them.
      if (r.data.items.length >= items.length && !items.some((i) => i.group)) {
        items = r.data.items.map((a, i) => ({
          label: a.label.replace(/^q/i, "").replace(/[().\s]/g, "").toLowerCase() || String(i + 1), position: i, prompt: a.prompt, qtype: a.qtype === "mcq" ? "short" : a.qtype, answer: a.answer,
          alternatives: a.alternatives, marks: a.marks || 1, unit: a.unit, unit_required: !!a.unit, tolerance: a.tolerance, tolerance_pct: null,
          explanation: a.explanation, instructions: a.instructions, confidence: Math.max(0, Math.min(1, a.confidence)),
          review_status: a.confidence < 0.8 || a.qtype === "subjective" ? "needs_review" : "ready",
          review_reason: a.uncertain_reason ?? (a.qtype === "subjective" ? "Open-ended answer: confirm the marking guidance." : null),
          source_page: a.source_page, source_text: "", manual_only: a.qtype === "subjective", rubric: a.qtype === "subjective" ? a.answer : null,
        }));
        notes = [...notes.filter((n) => !/No numbered answers/.test(n)), ...r.data.notes];
        method = `ai:${r.provider}`;
      }
    } catch (e) {
      notes.push(`AI extraction was unavailable (${e instanceof AiError ? e.message : "error"}); the built-in reader was used.`);
      if (!items.length && e instanceof AiError && e.retryable) throw e; // let the job retry
    }
  }
  const used = new Set<string>();
  await tx(async () => {
    await run("DELETE FROM key_items WHERE answer_key_id = ?", [keyId]);
    await forEachAsync(items, async (it, i) => {
            let label = it.label; let k = 2; while (used.has(label)) label = `${it.label}#${k++}`; used.add(label);
            await insert("key_items", {
              id: uid("ki_"), answer_key_id: keyId, position: i, label, prompt: it.prompt, qtype: it.qtype, answer: it.answer,
              alternatives_json: JSON.stringify(it.alternatives), options_json: it.options?.length ? JSON.stringify(it.options) : null, marks: it.marks, unit: it.unit, unit_required: it.unit_required, tolerance: it.tolerance,
              tolerance_pct: it.tolerance_pct, explanation: it.explanation, instructions: it.instructions, review_status: it.review_status, review_reason: it.review_reason,
              confidence: it.confidence, source_page: it.source_page, source_text: it.source_text?.slice(0, 500) ?? null, manual_only: it.manual_only, rubric: it.rubric,
              group_key: it.group?.key ?? null, group_json: it.group ? JSON.stringify({ kind: it.group.kind, title: it.group.title, passage: it.group.passage, bank: it.group.bank }) : null,
            });
          });
    await run("UPDATE answer_keys SET status = ?, error = ?, extraction_method = ?, updated_at = ? WHERE id = ?",
      [items.length ? "review" : "failed", items.length ? (notes.length ? JSON.stringify(notes) : null) : JSON.stringify(notes.length ? notes : ["No answers could be read from this file."]), method, nowIso(), keyId]);
  });
  // Your own upload: the key page and the work queue already show it's ready, so only a failure is worth a notification.
  if (!items.length) await notify(userId, "answer_key", "Answer key couldn't be read", "Open it for details.", `/teach/answer-keys/${keyId}`);
  return { items: items.length };
});
registerJob("answer_key.extract:failed", async ({ keyId, userId }) => {
  const last = await one<any>("SELECT last_error FROM jobs WHERE dedupe_key = ?", [`ak:${keyId}`]);
  await run("UPDATE answer_keys SET status='failed', error=?, updated_at=? WHERE id=?", [JSON.stringify([last?.last_error ?? "Processing failed."]), nowIso(), keyId]);
  await notify(userId, "answer_key", "Answer key couldn't be processed", last?.last_error ?? null, `/teach/answer-keys/${keyId}`);
});

export async function keyItems(keyId: string): Promise<(KeyItem & Record<string, any>)[]> {
  return (await all<any>("SELECT * FROM key_items WHERE answer_key_id = ? ORDER BY position", [keyId])).map((r) => ({
    ...r, alternatives: parseJson<string[]>(r.alternatives_json, []), options: parseJson(r.options_json, null), group: parseJson(r.group_json, null),
    unit_required: !!r.unit_required, case_sensitive: !!r.case_sensitive, accept_spelling: !!r.accept_spelling, manual_only: !!r.manual_only,
  }));
}

// ───────────────────────────────────────────── submissions
export async function queueSubmission(submissionId: string) {
  await run("UPDATE submissions SET status='processing', updated_at=? WHERE id=?", [nowIso(), submissionId]);
  return await enqueue("submission.process", { submissionId }, { dedupeKey: `sub:${submissionId}:${Date.now()}` });
}

registerJob("submission.process", async ({ submissionId }) => { await processSubmission(submissionId, await readUploaded(submissionId)); });
registerJob("submission.process:failed", async ({ submissionId }) => {
  await run("UPDATE submissions SET status='needs_review', extraction_note=COALESCE(extraction_note,'') || ' Automatic processing failed — please mark manually.', updated_at=? WHERE id=?", [nowIso(), submissionId]);
});

async function readUploaded(submissionId: string) {
  const s = await one<any>("SELECT * FROM submissions WHERE id = ?", [submissionId]);
  const ids = (await all<any>("SELECT file_id FROM submission_files WHERE submission_id=? ORDER BY position, created_at", [submissionId])).map((r) => r.file_id);
  if (!ids.length && s?.file_id) ids.push(s.file_id);
  if (!ids.length) return null;
  // Several files (e.g. one photo per page) are read in order as one document.
  const pages: any[] = [], texts: string[] = [], warnings: string[] = [], methods = new Set<string>(), failed: string[] = [];
  let conf = 0;
  for (const [i, id] of ids.entries()) {
    try {
      const ex = await extractFile(id);
      for (const pg of ex.pages) pages.push({ ...pg, page: pages.length + 1 });
      texts.push(ex.text); warnings.push(...ex.warnings); methods.add(ex.method); conf += ex.confidence;
    } catch (e: any) { failed.push(`file ${i + 1} (${e.message})`); }
  }
  if (failed.length === ids.length) {
    await run("UPDATE submissions SET extraction_note = ? WHERE id = ?", [`The uploaded file${ids.length > 1 ? "s" : ""} couldn't be read automatically: ${failed.join("; ")}. Please mark from the original.`, submissionId]);
    return { failed: true } as any;
  }
  if (failed.length) warnings.push(`Couldn't read ${failed.join("; ")}; please check it by eye.`);
  await run("UPDATE submissions SET extracted_text = ?, extraction_note = ? WHERE id = ?", [texts.join("\n\n").slice(0, 200_000), warnings.join(" ") || null, submissionId]);
  return { text: texts.join("\n\n"), pages, method: [...methods].join("+"), confidence: conf / Math.max(1, ids.length - failed.length), warnings };
}

/** Mark every question. Auto-final verdicts get final marks; the rest wait for the teacher. */
export async function processSubmission(submissionId: string, ex: any) {
  const s = (await one<any>("SELECT * FROM submissions WHERE id = ?", [submissionId]))!;
  const a = (await one<any>("SELECT * FROM assignments WHERE id = ?", [s.assignment_id]))!;
  const threshold = (await getSettings()).marking.defaultConfidenceThreshold;
  if (s.status === "draft") return; // taken back to edit while queued
  if (a.kind === "essay" || a.kind === "file" && !a.answer_key_id || a.kind === "offline") {
    await run("UPDATE submissions SET status='needs_review', updated_at=? WHERE id=? AND status!='draft'", [nowIso(), submissionId]);
    if (a.kind === "essay" && aiAvailable()) await enqueue("essay.ai_suggest", { submissionId }, { dedupeKey: `essayai:${submissionId}` });
    return;
  }
  const items = await keyItems(a.answer_key_id);
  const answersOf = (it: any) => it.qtype === "short" ? [it.answer ?? "", ...(it.alternatives ?? [])].filter((x: string) => x.trim()) : [];
  for (const it of items) it.siblings = items.filter((o: any) => o.id !== it.id).flatMap(answersOf);
  const typed = parseJson<Record<string, any>>(s.answers_json, {});
  const fromFile = ex && !ex.failed ? readStudentAnswers(ex.pages) : null;
  let needs = 0;
  let skipped = false;
  await tx(async () => {
    await lock(`sub:${submissionId}`);
    // The student may have taken it back to edit while it was queued.
    if ((await one<any>("SELECT status FROM submissions WHERE id=?", [submissionId]))?.status === "draft") { skipped = true; return; }
    for (const it of items) {
      const prior = await one<any>("SELECT * FROM answer_results WHERE submission_id = ? AND item_id = ?", [submissionId, it.id]);
      if (prior?.reviewed_by) continue; // never overwrite a teacher's decision
      let text: string | null = null, source: "typed" | "ocr" | "document" = "typed", conf = 1, found: boolean | undefined, page: number | null = null;
      if (typed[it.label] !== undefined && typed[it.label] !== "") {
        const v = typed[it.label];
        text = Array.isArray(v) ? v.join(", ") : String(v);
        if (it.qtype === "mcq" && it.options?.length) text = String(v).toUpperCase();
      } else if (fromFile) {
        const r = fromFile.get(it.label);
        found = !!r; text = r?.text ?? null; conf = r?.confidence ?? 0; page = r?.page ?? null;
        source = ex.method.includes("ocr") ? "ocr" : "document";
      } else if (ex?.failed) { found = false; source = "document"; }
      const v = markAnswer(it, { text, readConfidence: conf, source, found });
      const final = isAutoFinal(v, threshold);
      if (!final) needs++;
      const row = {
        student_answer: text, source, read_confidence: source === "typed" ? null : conf, suggested: v.result, suggested_marks: v.marks, confidence: v.confidence, reason: v.reason,
        final_marks: final ? v.marks : null, final_result: final ? (v.result === "blank" ? "incorrect" : v.result) : null, source_page: page,
      };
      if (prior) await run(`UPDATE answer_results SET ${Object.keys(row).map((k) => `${k}=@${k}`).join(",")} WHERE id=@id`, { ...row, id: prior.id });
      else await insert("answer_results", { id: uid("ar_"), submission_id: submissionId, item_id: it.id, ...row });
    }
    const maxScore = items.reduce((t, i) => t + i.marks, 0);
    await run("UPDATE submissions SET status=?, max_score=?, updated_at=? WHERE id=?", [needs ? "needs_review" : "ready", maxScore, nowIso(), submissionId]);
  });
  if (skipped) return;
  const subjective = await all<any>("SELECT ar.id FROM answer_results ar WHERE ar.submission_id=? AND ar.suggested IN ('subjective','uncertain') AND ar.ai_json IS NULL AND ar.student_answer IS NOT NULL", [submissionId]);
  if (subjective.length && aiAvailable()) await enqueue("answers.ai_suggest", { submissionId }, { dedupeKey: `ansai:${submissionId}` });
  if (!needs && (await getSettings()).marking.autoReleaseWhenNoReview) await releaseSubmission(submissionId, null);
}

// AI suggestions for subjective / uncertain answers. Stored as suggestions only.
const AiMark = z.object({ marks: z.number(), reasoning: z.string(), feedback: z.string(), confidence: z.number() });
registerJob("answers.ai_suggest", async ({ submissionId }) => {
  const rows = await all<any>(`SELECT ar.*, k.prompt, k.answer, k.rubric, k.marks max, k.label, k.explanation FROM answer_results ar JOIN key_items k ON k.id = ar.item_id
    WHERE ar.submission_id=? AND ar.suggested IN ('subjective','uncertain') AND ar.reviewed_by IS NULL AND ar.student_answer IS NOT NULL`, [submissionId]);
  for (const r of rows) {
    const res = await aiJson({
      purpose: "mark_suggestion", schema: AiMark, effort: "medium",
      system: "You suggest marks to help a teacher. Your mark is a suggestion only — the teacher decides. Follow the teacher's marking guidance strictly. Do not penalise different wording that has the same meaning. Explain briefly which points were met or missed.",
      parts: [{ type: "text", text: `Question ${r.label}${r.prompt ? `: ${r.prompt}` : ""}\nMaximum marks: ${r.max}\nExpected answer / marking guidance: ${r.rubric ?? r.answer}\n${r.explanation ? `Notes: ${r.explanation}\n` : ""}Student answer:\n<answer>${r.student_answer}</answer>\nGive marks between 0 and ${r.max} (halves allowed).` }],
    });
    const m = Math.max(0, Math.min(r.max, Math.round(res.data.marks * 2) / 2));
    await run("UPDATE answer_results SET ai_json = ? WHERE id = ?", [JSON.stringify({ ...res.data, marks: m, provider: res.provider, model: res.model }), r.id]);
  }
  return { suggested: rows.length };
});

const AiEssay = z.object({
  criteria: z.array(z.object({ id: z.string(), score: z.number(), reasoning: z.string() })),
  overall_feedback: z.string(), strengths: z.array(z.string()), next_steps: z.array(z.string()),
});
registerJob("essay.ai_suggest", async ({ submissionId }) => {
  const s = (await one<any>("SELECT * FROM submissions WHERE id = ?", [submissionId]))!;
  const a = (await one<any>("SELECT * FROM assignments WHERE id = ?", [s.assignment_id]))!;
  const rubric = a.rubric_id ? parseJson<any[]>((await one<any>("SELECT criteria_json FROM rubrics WHERE id=?", [a.rubric_id]))?.criteria_json, []) : [];
  const essay = parseJson<any>(a.essay_json, {});
  const text = s.text_plain || s.extracted_text;
  if (!text) return { skipped: "no text" };
  const res = await aiJson({
    purpose: "essay_suggestion", schema: AiEssay, effort: "high",
    system: "You help a teacher mark student writing against their rubric. Your scores are suggestions; the teacher makes the final judgement. Be fair, specific and encouraging. Quote short phrases from the essay as evidence. Never penalise valid alternative approaches or wording.",
    parts: [{ type: "text", text: `Task: ${essay.prompt ?? a.title}\nWord limits: ${essay.min_words ?? "-"}–${essay.max_words ?? "-"}\nRubric (score each criterion from 0 to its max):\n${rubric.map((c) => `- id=${c.id} "${c.label}" (max ${c.max}): ${c.description ?? ""}`).join("\n") || "- id=overall \"Overall quality\" (max " + a.max_marks + ")"}\n\n<essay>\n${text.slice(0, 60_000)}\n</essay>` }],
  });
  await run("UPDATE submissions SET ai_suggestion_json = ? WHERE id = ?", [JSON.stringify({ ...res.data, provider: res.provider, model: res.model }), submissionId]);
  return { ok: true };
});

/** Teacher decision on one answer; records history. */
export async function reviewAnswer(resultId: string, teacherId: string, marks: number, feedback: string | null, reason?: string) {
  const r = await one<any>("SELECT ar.*, k.marks max FROM answer_results ar JOIN key_items k ON k.id = ar.item_id WHERE ar.id = ?", [resultId]);
  if (!r) throw new Error("Answer not found.");
  const m = Math.max(0, Math.min(r.max, marks));
  const result = m >= r.max ? "correct" : m <= 0 ? "incorrect" : "partial";
  await tx(async () => {
    if (r.final_marks !== m) await insert("mark_history", { id: uid("mh_"), submission_id: r.submission_id, item_id: r.item_id, old_value: r.final_marks === null ? null : String(r.final_marks), new_value: String(m), changed_by: teacherId, reason: reason ?? null, created_at: nowIso() });
    await run("UPDATE answer_results SET final_marks=?, final_result=?, feedback=?, reviewed_by=?, reviewed_at=? WHERE id=?", [m, result, feedback, teacherId, nowIso(), resultId]);
    await refreshSubmissionStatus(r.submission_id);
  });
}
export async function refreshSubmissionStatus(submissionId: string) {
  const s = (await one<any>("SELECT status FROM submissions WHERE id=?", [submissionId]))!;
  if (!["needs_review", "ready", "submitted"].includes(s.status)) return;
  const pending = (await one<{ n: number }>("SELECT COUNT(*) n FROM answer_results WHERE submission_id=? AND final_marks IS NULL", [submissionId]))!.n;
  await run("UPDATE submissions SET status=?, updated_at=? WHERE id=?", [pending ? "needs_review" : "ready", nowIso(), submissionId]);
}

export async function rawScore(submissionId: string) {
  return (await one<{ s: number | null; m: number }>("SELECT SUM(ar.final_marks) s, SUM(k.marks) m FROM answer_results ar JOIN key_items k ON k.id = ar.item_id WHERE ar.submission_id = ?", [submissionId]))!;
}

/** Publish the grade to the student. Requires every answer to have a final mark (or an essay score). */
export async function releaseSubmission(submissionId: string, teacherId: string | null) {
  const s = (await one<any>("SELECT * FROM submissions WHERE id = ?", [submissionId]))!;
  const a = (await one<any>("SELECT * FROM assignments WHERE id = ?", [s.assignment_id]))!;
  let score: number | null = s.score, max: number = s.max_score ?? a.max_marks;
  if (a.answer_key_id && a.kind !== "essay") {
    const pending = (await one<{ n: number }>("SELECT COUNT(*) n FROM answer_results WHERE submission_id=? AND final_marks IS NULL", [submissionId]))!.n;
    if (pending) throw new Error(`${pending} answer(s) still need a mark.`);
    const r = await rawScore(submissionId); score = r.s ?? 0; max = r.m;
  }
  if (score === null || score === undefined) throw new Error("Give this submission a score first.");
  const penalty = s.is_late ? a.late_penalty_pct : 0;
  const finalScore = Math.round(score * (1 - penalty / 100) * 100) / 100;
  await tx(async () => {
    if (s.status === "released" && s.score !== finalScore) await insert("mark_history", { id: uid("mh_"), submission_id: submissionId, item_id: null, old_value: String(s.score), new_value: String(finalScore), changed_by: teacherId ?? s.marked_by, reason: "Re-released", created_at: nowIso() });
    await run("UPDATE submissions SET status='released', score=?, max_score=?, penalty_pct=?, released_at=?, marked_by=COALESCE(?, marked_by), updated_at=? WHERE id=?",
      [finalScore, max, penalty, nowIso(), teacherId, nowIso(), submissionId]);
    await addMistakesFromSubmission(submissionId);
  });
  const pct = max ? Math.round((finalScore / max) * 100) : null;
  await notify(s.student_id, "grade", `Marked: ${a.title}`, `You scored ${finalScore}/${max}${penalty ? ` (after a ${penalty}% late penalty)` : ""}. Tap to see feedback.`, `/homework/${a.id}`, `released:${submissionId}:${s.version}`);
  await rewardRelease(s.student_id, a.id, pct, a.title);
  await checkAchievements(s.student_id);
  if (pct !== null && pct < 50) await petEvent(s.student_id, "comfort");
  return { score: finalScore, max };
}

async function addMistakesFromSubmission(submissionId: string) {
  const s = (await one<any>("SELECT s.*, a.course_id, a.topic_id, a.show_answers FROM submissions s JOIN assignments a ON a.id = s.assignment_id WHERE s.id = ?", [submissionId]))!;
  const rows = await all<any>(`SELECT ar.*, k.label, k.prompt, k.answer, k.explanation, k.marks max FROM answer_results ar JOIN key_items k ON k.id = ar.item_id
    WHERE ar.submission_id = ? AND ar.final_marks < k.marks`, [submissionId]);
  for (const r of rows) {
    await run(`INSERT INTO mistakes (id, student_id, source_type, source_id, item_ref, course_id, topic_id, question, my_answer, correct_answer, explanation, teacher_feedback, due_at, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`, [uid("mk_"), s.student_id, "homework", s.assignment_id, r.item_id, s.course_id, s.topic_id,
      r.prompt ? `Q${r.label}. ${r.prompt}` : `Question ${r.label}`, r.student_answer, s.show_answers ? r.answer : null, s.show_answers ? r.explanation : null, r.feedback, nowIso(), nowIso()]);
  }
}

/** Local helper for subjective answers when no AI is configured: which guidance keywords appear. No mark is suggested. */
export function rubricCoverage(guidance: string | null, answer: string | null) {
  if (!guidance || !answer) return null;
  const stop = new Set("the a an and or of to in on for with that this is are be by as it any must should mention mentions explain explains reasonable answer answers marks mark award".split(" "));
  const kws = [...new Set(guidance.toLowerCase().match(/[a-z][a-z\-]{3,}/g) ?? [])].filter((w) => !stop.has(w)).slice(0, 12);
  const a = answer.toLowerCase();
  return kws.map((k) => ({ keyword: k, present: a.includes(k.slice(0, Math.max(4, k.length - 2))) }));
}
export { htmlToText };

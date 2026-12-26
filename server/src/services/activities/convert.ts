// Turning an answer key into an activity, and an activity into an answer key, so questions typed once can be used
// both ways (online homework marked against a key, and a practice activity). Nothing is saved here.
import { answerType } from "../marking/keyParser.js";
import { isMulti } from "./validate.js";
import { kindsFor } from "./importer.js";
import { uid } from "../../lib/util.js";

export interface Skipped { label: string; reason: string }
const MAX_ITEMS = 60; // what one activity holds (see the activity editor's save)
const IDS = "abcdef";

/** Answer-key questions → items of a "Mini practice test" (multiple choice, true or false, fill in the blank, short answer). */
export function keyToActivityItems(keyItems: any[]): { items: any[]; skipped: Skipped[]; notes: string[] } {
  const items: any[] = []; const skipped: Skipped[] = []; const notes: string[] = [];
  let pictures = 0, maths = 0;
  for (const k of keyItems) {
    const label = String(k.label);
    const skip = (reason: string) => skipped.push({ label, reason });
    if (items.length >= MAX_ITEMS) { skip(`an activity holds up to ${MAX_ITEMS} questions`); continue; }
    if (k.manual_only || k.qtype === "subjective") { skip("it's marked by hand, so an activity can't check it"); continue; }
    const answer = String(k.answer ?? "").trim();
    const alts: string[] = (k.alternatives ?? []).map((a: any) => String(a).trim()).filter(Boolean);
    const explanation = k.explanation?.trim() ? { explanation: k.explanation.trim() } : {};
    const g = k.group ?? null;
    let prompt = String(k.prompt ?? "").trim();
    if (g?.kind !== "gapfill" && g?.title && prompt) prompt = `${g.title}: ${prompt}`;
    if (!prompt) { skip("it has no question text, only an answer"); continue; }
    if (!answer) { skip("it has no answer"); continue; }
    if (k.image_file_id) pictures++;

    // A blank in a gap-fill passage: this blank becomes the gap, the passage's other blanks are shown as "…".
    if (g?.kind === "gapfill" && prompt.includes("[ ? ]")) {
      items.push({ id: uid("q"), kind: "fill", text: prompt.replace(/_{3,}/g, "…").replace("[ ? ]", "___"), answers: [answer, ...alts], ...explanation });
      continue;
    }
    // A word box or matching list small enough to show as options.
    const bank: { id: string; text: string }[] = g && (g.kind === "bank" || g.kind === "match") ? g.bank ?? [] : [];
    if (bank.length >= 2 && bank.length <= IDS.length) {
      const right = bank.findIndex((b) => (g.kind === "match" ? b.id.toLowerCase() === answer.toLowerCase() : b.text.toLowerCase() === answer.toLowerCase()));
      if (right >= 0) {
        items.push({ id: uid("q"), kind: "mcq", prompt, options: bank.map((b, j) => ({ id: IDS[j], text: b.text })), correct: [IDS[right]], multi: false, ...explanation });
        continue;
      }
    }
    if (k.qtype === "mcq" && k.options?.length) {
      const opts: { id: string; text: string }[] = k.options.filter((o: any) => String(o.text ?? "").trim());
      if (opts.length < 2) { skip("it needs at least two options"); continue; }
      if (opts.length > IDS.length) { skip(`activities show up to ${IDS.length} options`); continue; }
      const letters = [answer, ...alts].map((a) => a.toUpperCase().replace(/[^A-H]/g, "")).join("").split("");
      const correct = opts.map((o, j) => (letters.includes(String(o.id).toUpperCase()) ? IDS[j] : null)).filter(Boolean) as string[];
      if (!correct.length) { skip(`its answer “${answer}” isn't one of the option letters`); continue; }
      items.push({ id: uid("q"), kind: "mcq", prompt, options: opts.map((o, j) => ({ id: IDS[j], text: String(o.text).trim() })), correct, multi: correct.length > 1, ...explanation });
      continue;
    }
    if (k.qtype === "truefalse") {
      const t = /^(t|true|yes|y|correct|right)$/i.test(answer);
      items.push({ id: uid("q"), kind: "truefalse", statement: prompt, answer: t, ...explanation });
      continue;
    }
    // Numbers keep their unit in the answer; a unit that isn't required can be left off.
    const withUnit = k.qtype === "numeric" && k.unit ? `${answer} ${k.unit}` : answer;
    const extra = k.qtype === "numeric" && k.unit && !k.unit_required ? [answer] : [];
    if (k.qtype === "math") maths++;
    if (/_{3,}/.test(prompt)) { items.push({ id: uid("q"), kind: "fill", text: prompt.replace(/_{3,}/, "\u0000").replace(/_{3,}/g, "…").replace("\u0000", "___"), answers: [withUnit, ...extra, ...alts], ...explanation }); continue; }
    items.push({ id: uid("q"), kind: "short", prompt, answer: withUnit, alternatives: [...extra, ...alts], ...explanation });
  }
  if (maths) notes.push(`${maths} maths answer${maths === 1 ? " is" : "s are"} checked as written in an activity (homework marking also accepts equivalent forms). Add other forms under “Also accept” if you want them counted.`);
  if (pictures) notes.push(`${pictures} question${pictures === 1 ? " has a picture" : "s have pictures"}, which activities don't show yet. Check those questions still make sense without them.`);
  return { items, skipped, notes };
}

/** Activity items → answer-key questions (rows for key_items, without ids). Only question activities can become a key. */
export function activityToKeyItems(type: string, items: any[]): { items: any[]; skipped: Skipped[] } | null {
  const kinds = kindsFor(type);
  if (!kinds || !kinds.every((k) => ["mcq", "truefalse", "fill", "short", "open"].includes(k))) return null;
  const out: any[] = []; const skipped: Skipped[] = [];
  items.forEach((it, n) => {
    const kind = type === "practice" ? it.kind : type;
    const label = String(out.length + 1);
    const base = { label, marks: 1, explanation: it.explanation?.trim() || null, review_status: "ready", review_reason: null, confidence: 1, manual_only: false, case_sensitive: false, accept_spelling: false, unit: null, unit_required: false, tolerance: null, options: null as any };
    if (kind === "mcq") {
      const opts: any[] = it.options ?? [];
      const letters = opts.map((_o, j) => String.fromCharCode(65 + j));
      const correct = opts.map((o, j) => ((it.correct ?? []).includes(o.id) ? letters[j] : null)).filter(Boolean) as string[];
      if (!correct.length) { skipped.push({ label: `question ${n + 1}`, reason: "no correct answer is ticked" }); return; }
      const multi = isMulti(it) && correct.length > 1;
      out.push({ ...base, prompt: it.prompt, qtype: "mcq", options: opts.map((o, j) => ({ id: letters[j], text: o.text })), answer: correct[0], alternatives: correct.slice(1),
        ...(multi ? { review_status: "needs_review", review_reason: `In the activity this question needs every one of ${correct.join(", ")}. Homework marking accepts any one of them, so check it, or split it into separate questions.` } : {}) });
    } else if (kind === "truefalse") {
      out.push({ ...base, prompt: it.statement, qtype: "truefalse", answer: it.answer ? "True" : "False", alternatives: [] });
    } else if (kind === "fill" || kind === "short") {
      const all: string[] = (kind === "fill" ? it.answers ?? [] : [it.answer, ...(it.alternatives ?? [])]).map((a: any) => String(a ?? "").trim()).filter(Boolean);
      if (!all.length) { skipped.push({ label: `question ${n + 1}`, reason: "it has no answer" }); return; }
      const seen = answerType(all[0]);
      // Activities forgive a small spelling slip in longer words; homework marking does the same when this is on.
      const qtype = seen === "numeric" || seen === "math" ? seen : "short";
      out.push({ ...base, prompt: kind === "fill" ? it.text : it.prompt, qtype, answer: all[0], alternatives: all.slice(1), accept_spelling: qtype === "short" });
    } else if (kind === "open") {
      out.push({ ...base, prompt: it.prompt, qtype: "subjective", answer: it.answer?.trim() || null, alternatives: [] });
    } else skipped.push({ label: `question ${n + 1}`, reason: "this kind of question can't go in an answer key" });
  });
  return { items: out, skipped };
}

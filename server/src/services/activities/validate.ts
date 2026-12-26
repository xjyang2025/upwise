// Checks a teacher's edited questions before they are saved, so a half-finished question
// (no correct answer, a blank option, two ticks on a single-answer question) can never reach students.
import { uid } from "../../lib/util.js";

const filled = (s: unknown) => typeof s === "string" && s.trim().length > 0;
const cleanList = (v: unknown) => (Array.isArray(v) ? v.map((s) => String(s ?? "").trim()).filter(Boolean) : v);

/** Whether a multiple-choice item takes more than one answer. Older and generated items have no flag: two or more ticks meant "multiple". */
export const isMulti = (i: any) => (typeof i.multi === "boolean" ? i.multi : Array.isArray(i.correct) && i.correct.length > 1);

const letter = (j: number) => String.fromCharCode(65 + j);
/**
 * Options with the same text, as groups of letters ([["A", "C"]]). Capitals count, so stress and spelling questions
 * can offer "RE-cord" and "re-CORD"; only spacing is ignored.
 */
export function sameOptions(opts: any[]): string[][] {
  const at = new Map<string, string[]>();
  opts.forEach((o, j) => { const t = String(o?.text ?? "").trim().replace(/\s+/g, " "); if (t) at.set(t, [...(at.get(t) ?? []), letter(j)]); });
  return [...at.values()].filter((g) => g.length > 1);
}

/** Problems with one item, as short sentences. Empty when the item is ready. */
export function itemProblems(kind: string, i: any): string[] {
  const p: string[] = [];
  switch (kind) {
    case "mcq": {
      const opts: any[] = Array.isArray(i.options) ? i.options : [];
      const correct: string[] = Array.isArray(i.correct) ? i.correct : [];
      if (!filled(i.prompt)) p.push("the question is empty");
      if (opts.length < 2) p.push("it needs at least two options");
      const blank = opts.filter((o) => !filled(o?.text)).map((o) => o?.id ?? "?");
      if (blank.length) p.push(`option${blank.length > 1 ? "s" : ""} ${blank.join(", ")} ${blank.length > 1 ? "are" : "is"} empty`);
      for (const same of sameOptions(opts)) p.push(`options ${same.join(" and ")} are the same`);
      const valid = correct.filter((c) => opts.some((o) => o?.id === c));
      if (!valid.length) p.push("no correct answer is ticked");
      else if (valid.length > 1 && i.multi === false) p.push(`${valid.length} answers are ticked but "Allow multiple answers" is off`);
      break;
    }
    case "truefalse": if (!filled(i.statement)) p.push("the statement is empty"); if (typeof i.answer !== "boolean") p.push("choose True or False"); break;
    case "fill":
      if (!filled(i.text)) p.push("the sentence is empty");
      else if (!String(i.text).includes("___")) p.push("the sentence needs ___ where the gap goes");
      if (!Array.isArray(i.answers) || !i.answers.length) p.push("add the accepted answer");
      break;
    case "short": if (!filled(i.prompt)) p.push("the question is empty"); if (!filled(i.answer)) p.push("the answer is empty"); break;
    case "open": if (!filled(i.prompt)) p.push("the question is empty"); break;
    case "flashcards": if (!filled(i.front) || !filled(i.back)) p.push("it needs a front and a back"); break;
    case "matching": if (!filled(i.left) || !filled(i.right)) p.push("it needs both sides"); break;
    case "ordering": if (!filled(i.prompt)) p.push("the title is empty"); if (!Array.isArray(i.steps) || i.steps.length < 2) p.push("it needs at least two steps"); break;
    case "categorise": if (!Array.isArray(i.categories) || i.categories.length < 2 || !i.categories.every((c: any) => filled(c?.name) && c?.members?.length)) p.push("it needs at least two named groups, each with items"); break;
    case "crossword": if (!/[a-z]{2,}/i.test(i.answer ?? "") || !filled(i.clue)) p.push("it needs an answer and a clue"); break;
    case "wordsearch": if (!/^[a-z]{3,}$/i.test(String(i.word ?? "").replace(/[^a-z]/gi, ""))) p.push("words need 3 or more letters"); break;
  }
  return p;
}

/** Tidies and checks edited content in place. Returns every problem, numbered the way the teacher sees the questions. */
export function contentProblems(type: string, c: { items: any[] }): string[] {
  const out: string[] = [];
  // A video can be saved before its questions are written (publishing still needs one).
  if (!c.items.length) return type === "practice" && (c as any).video ? [] : ["Keep at least one question."];
  for (const [n, i] of c.items.entries()) {
    const kind = type === "practice" ? i.kind : type;
    if (!i.id) i.id = uid("q");
    // Blank lines left in "one per line" boxes are not answers.
    for (const k of ["answers", "alternatives", "steps"]) if (k in i) i[k] = cleanList(i[k]);
    if (kind === "mcq" && Array.isArray(i.options)) i.options = i.options.map((o: any) => ({ ...o, text: String(o?.text ?? "").trim() }));
    for (const msg of itemProblems(kind, i)) out.push(`Question ${n + 1}: ${msg}.`);
  }
  return out;
}

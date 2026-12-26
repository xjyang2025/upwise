// Mirrors server/src/services/activities/validate.ts so the editor can point at a problem before saving.
// The server runs the same checks again and refuses to save if any fail.
import { tr } from "./i18n";

const filled = (s: unknown) => typeof s === "string" && s.trim().length > 0;

/** Older and generated questions have no flag: two or more ticks meant "multiple answers". */
export const isMulti = (i: any) => (typeof i.multi === "boolean" ? i.multi : Array.isArray(i.correct) && i.correct.length > 1);

export const optionLetter = (j: number) => String.fromCharCode(65 + j);

/** Options with the same text, as groups of letters. Capitals count ("RE-cord" and "re-CORD" are different); spacing doesn't. */
export function sameOptions(opts: any[]): string[][] {
  const at = new Map<string, string[]>();
  opts.forEach((o, j) => { const t = String(o?.text ?? "").trim().replace(/\s+/g, " "); if (t) at.set(t, [...(at.get(t) ?? []), optionLetter(j)]); });
  return [...at.values()].filter((g) => g.length > 1);
}

export function itemProblems(kind: string, i: any): string[] {
  const p: string[] = [];
  switch (kind) {
    case "mcq": {
      const opts: any[] = Array.isArray(i.options) ? i.options : [];
      const correct: string[] = (Array.isArray(i.correct) ? i.correct : []).filter((c: string) => opts.some((o) => o.id === c));
      if (!filled(i.prompt)) p.push(tr("The question is empty."));
      if (opts.length < 2) p.push(tr("Add at least two options."));
      const blank = opts.map((o, j) => (filled(o.text) ? null : optionLetter(j))).filter(Boolean);
      if (blank.length) p.push(tr(blank.length > 1 ? "Options {list} are empty. Fill them in or remove them." : "Option {list} is empty. Fill it in or remove it.", { list: blank.join(", ") }));
      for (const same of sameOptions(opts)) p.push(tr("Options {list} are the same. Change one of them or remove it.", { list: same.join(tr(" and ")) }));
      if (!correct.length) p.push(tr("Tick the correct answer."));
      else if (correct.length > 1 && !isMulti(i)) p.push(tr("{n} answers are ticked. Turn on \"Allow multiple answers\" or untick the extra ones.", { n: correct.length }));
      break;
    }
    case "truefalse": if (!filled(i.statement)) p.push(tr("The statement is empty.")); if (typeof i.answer !== "boolean") p.push(tr("Choose True or False.")); break;
    case "fill":
      if (!filled(i.text)) p.push(tr("The sentence is empty."));
      else if (!String(i.text).includes("___")) p.push(tr("Put ___ where the gap goes."));
      if (!(i.answers ?? []).some(filled)) p.push(tr("Add the accepted answer."));
      break;
    case "short": if (!filled(i.prompt)) p.push(tr("The question is empty.")); if (!filled(i.answer)) p.push(tr("The answer is empty.")); break;
    case "open": if (!filled(i.prompt)) p.push(tr("The question is empty.")); break;
    case "flashcards": if (!filled(i.front) || !filled(i.back)) p.push(tr("Fill in the front and the back.")); break;
    case "matching": if (!filled(i.left) || !filled(i.right)) p.push(tr("Fill in both sides.")); break;
    case "ordering": if (!filled(i.prompt)) p.push(tr("The title is empty.")); if ((i.steps ?? []).filter(filled).length < 2) p.push(tr("Add at least two steps.")); break;
    case "categorise": if ((i.categories ?? []).length < 2 || !(i.categories ?? []).every((c: any) => filled(c.name) && c.members?.length)) p.push(tr("Name at least two groups and give each one items.")); break;
    case "crossword": if (!/[a-z]{2,}/i.test(i.answer ?? "") || !filled(i.clue)) p.push(tr("Add an answer and a clue.")); break;
    case "wordsearch": if (!/^[a-z]{3,}$/i.test(String(i.word ?? "").replace(/[^a-z]/gi, ""))) p.push(tr("Words need 3 or more letters.")); break;
  }
  return p;
}

/** Positions of the multiple-choice questions whose right option is the longest one (mirrors longestIsRight on the server). */
export const longestIsRight = (kindOf: (it: any) => string, items: any[]): number[] => items.map((i, n) => {
  if (kindOf(i) !== "mcq" || isMulti(i) || (i.options?.length ?? 0) < 3) return -1;
  const len = (o: any) => String(o.text ?? "").trim().length, right = i.options.find((o: any) => o.id === i.correct?.[0]);
  return right && i.options.every((o: any) => o === right || len(o) < len(right)) ? n : -1;
}).filter((n) => n >= 0);

/** One line for a collapsed question. */
export function itemSummary(kind: string, i: any): string {
  const s = i.prompt ?? i.statement ?? i.text ?? i.front ?? i.left ?? i.clue ?? i.word ?? "";
  return String(s).trim() || tr("(empty)");
}

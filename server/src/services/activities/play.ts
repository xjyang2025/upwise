// Student-facing activity views (answers stripped) and authoritative server-side scoring.
import { markAnswer, spellingSlip } from "../marking/engine.js";
import { endingsMatter } from "../marking/wordForms.js";
import { cwAnswer } from "./crossword.js";
import { verifyFind } from "./wordsearch.js";
import { normText } from "../marking/normalize.js";
import { isMulti } from "./validate.js";

function rng(seed: number) { return () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; }
const shuffle = <T,>(a: T[], r: () => number) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const hashSeed = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
/** Opaque per-attempt token so the client can't read the answer from ids (e.g. a right-hand card sharing its left card's id). */
const tok = (seed: string, id: string) => "o" + hashSeed(seed + "|" + id).toString(36) + hashSeed(id + "|" + seed).toString(36);

/** Translate opaque tokens in a student's answers back to real ids before scoring. */
export function decodeAnswers(type: string, content: any, answers: Record<string, any>, seedKey: string): Record<string, any> {
  const items: any[] = content.items ?? [];
  if (type === "matching") {
    const back = new Map(items.map((i) => [tok(seedKey, i.id), i.id]));
    const pairs: Record<string, string> = {};
    for (const [l, r] of Object.entries(answers.pairs ?? {})) pairs[l] = back.get(String(r)) ?? "";
    return { ...answers, pairs };
  }
  if (type === "ordering") {
    const out: Record<string, any> = { ...answers };
    for (const i of items) {
      const back = new Map(i.steps.map((_: string, k: number) => [tok(seedKey, `${i.id}_${k}`), `${i.id}_${k}`]));
      if (Array.isArray(answers[i.id])) out[i.id] = answers[i.id].map((t: string) => back.get(t) ?? "");
    }
    return out;
  }
  return answers;
}

export function studentView(type: string, content: any, seedKey: string): any {
  const r = rng(hashSeed(seedKey));
  const items: any[] = content.items ?? [];
  switch (type) {
    case "mcq": return { items: items.map((i) => ({ id: i.id, prompt: i.prompt, options: shuffle(i.options, r), multi: isMulti(i), ...(isMulti(i) ? { choose: i.correct.length } : {}) })) };
    case "truefalse": return { items: items.map((i) => ({ id: i.id, statement: i.statement })) };
    case "fill": return { items: items.map((i) => ({ id: i.id, text: i.text, blanks: (i.text.match(/___/g) ?? []).length || 1 })), wordBank: content.wordBank ? shuffle(content.wordBank, r) : null };
    case "short": case "open": return { items: items.map((i) => ({ id: i.id, prompt: i.prompt })) };
    case "flashcards": return { items: items.map((i) => ({ id: i.id, front: i.front, back: i.back })) };
    case "matching": return { left: shuffle(items.map((i) => ({ id: i.id, text: i.left })), r), right: shuffle(items.map((i) => ({ id: tok(seedKey, i.id), text: i.right })), r) };
    case "ordering": return { items: items.map((i) => ({ id: i.id, prompt: i.prompt, steps: shuffle(i.steps.map((s: string, k: number) => ({ id: tok(seedKey, `${i.id}_${k}`), text: s })), r) })) };
    case "categorise": return { items: items.map((i) => ({ id: i.id, prompt: i.prompt, categories: i.categories.map((c: any) => c.name), cards: shuffle(i.categories.flatMap((c: any) => c.members), r) })) };
    case "crossword": return { rows: content.rows, cols: content.cols, items: items.map((e) => ({ id: e.id, number: e.number, dir: e.dir, row: e.row, col: e.col, length: cwAnswer(e.answer).length, clue: e.clue })) };
    case "wordsearch": return { size: content.size, grid: content.grid, items: items.map((w) => ({ id: w.id, word: w.word, clue: w.clue })) };
    case "practice": return { items: items.map((i) => ({ kind: i.kind, ...studentView(i.kind, { items: [i], wordBank: null }, seedKey + i.id).items[0] })) };
  }
  return { items: [] };
}

export interface ItemResult { id: string; correct: boolean; score: number; max: number; review?: boolean; feedback?: string; expected?: unknown; /** Correct spelling of a word accepted with a small slip. */ spelling?: string; /** An open question: the teacher reads it, and it isn't part of the score. */ open?: boolean }

/** Score one item. `answer` shapes: mcq string[]; truefalse boolean; fill string[]; short string; matching {leftId:rightId}; ordering stepId[]; categorise {card:category}; crossword string; wordsearch [r,c][]; flashcard "known"|"again". */
export interface ScoreOpts { /** Spelling must match exactly: a slip is wrong, not accepted. */ exactSpelling?: boolean; /** Word endings are being tested (language work). Worked out from the question when not given. */ endings?: boolean }
/** Language work: a wrong ending is a wrong answer, not a spelling slip. */
export const testsEndings = (items: any[]) => endingsMatter(JSON.stringify(items ?? []));
export function scoreItem(type: string, item: any, answer: any, opts: ScoreOpts = {}): ItemResult {
  const base = { id: item.id };
  const lenient = !opts.exactSpelling;
  const context = (opts.endings ?? testsEndings([item])) ? "é" : ""; // an accent is enough to mark it as language work
  switch (type) {
    case "mcq": {
      const got = new Set<string>(Array.isArray(answer) ? answer : answer ? [answer] : []);
      const ok = got.size === item.correct.length && item.correct.every((c: string) => got.has(c));
      // "Choose all that apply": part marks for each right choice, minus one for each wrong one (never below zero).
      const right = item.correct.filter((c: string) => got.has(c)).length, wrong = got.size - right;
      const score = ok ? 1 : isMulti(item) ? Math.max(0, right - wrong) / item.correct.length : 0;
      return { ...base, correct: ok, score: Math.round(score * 100) / 100, max: 1, feedback: item.explanation, expected: item.correct.map((c: string) => item.options.find((o: any) => o.id === c)?.text) };
    }
    case "truefalse": { const ok = answer === item.answer; return { ...base, correct: ok, score: ok ? 1 : 0, max: 1, feedback: item.explanation, expected: item.answer }; }
    case "fill": {
      const given: string[] = Array.isArray(answer) ? answer : [answer];
      const blanks = Math.max(1, (item.text.match(/___/g) ?? []).length);
      let s = 0;
      const slips: string[] = [];
      for (let k = 0; k < blanks; k++) {
        const exp = blanks === 1 ? item.answers : [item.answers[k]];
        const v = markAnswer({ id: "", label: "", qtype: "short", answer: exp[0], alternatives: exp.slice(1), marks: 1, unit: null, unit_required: false, tolerance: null, tolerance_pct: null, case_sensitive: false, accept_spelling: lenient, manual_only: false, context }, { text: given[k] ?? "", source: "typed" });
        const sp = spellingSlip(given[k], exp, false, context);
        if (v.result === "correct") s++;
        if (sp && (v.result === "correct" || !lenient)) slips.push(sp);
      }
      return { ...base, correct: s === blanks, score: s / blanks, max: 1, feedback: item.explanation, expected: item.answers, ...(slips.length ? { spelling: slips.join(", ") } : {}) };
    }
    case "short": {
      const v = markAnswer({ id: "", label: "", qtype: "short", answer: item.answer, alternatives: item.alternatives ?? [], marks: 1, unit: null, unit_required: false, tolerance: null, tolerance_pct: null, case_sensitive: false, accept_spelling: lenient, manual_only: false, context }, { text: String(answer ?? ""), source: "typed" });
      const slip = spellingSlip(String(answer ?? ""), [item.answer, ...(item.alternatives ?? [])], false, context);
      // With exact spelling, a slip is simply wrong (not one for the teacher to check).
      const review = v.result === "uncertain" && !(slip && !lenient);
      const sp = v.result === "correct" || (slip && !lenient) ? slip : null;
      return { ...base, correct: v.result === "correct", score: v.result === "correct" ? 1 : 0, max: 1, review, feedback: review ? "Your teacher will check this one." : item.explanation, expected: item.answer, ...(sp ? { spelling: sp } : {}) };
    }
    case "open": { const text = String(answer ?? "").trim(); return { ...base, correct: !!text, score: 0, max: 0, open: true, review: !!text, expected: item.answer?.trim() || undefined }; }
    case "flashcards": return { ...base, correct: answer === "known", score: 0, max: 0 };
    case "crossword": { const ok = cwAnswer(String(answer ?? "")) === cwAnswer(item.answer); return { ...base, correct: ok, score: ok ? 1 : 0, max: 1, expected: item.answer }; }
  }
  return { ...base, correct: false, score: 0, max: 1 };
}

/** Score a whole attempt. Returns per-item results; the server is the only source of truth. `open`: how many open questions it has, for the teacher to mark in homework. */
export function scoreAttempt(type: string, content: any, answers: Record<string, any>, all: any[] = content.items): { results: ItemResult[]; score: number; max: number; open: number } {
  const items: any[] = content.items ?? [];
  const opts = { exactSpelling: !!content.exactSpelling, endings: testsEndings(all) };
  let results: ItemResult[] = [];
  if (type === "matching") {
    const map = answers.pairs ?? {};
    results = items.map((i) => { const ok = map[i.id] === i.id; return { id: i.id, correct: ok, score: ok ? 1 : 0, max: 1, expected: i.right }; });
  } else if (type === "ordering") {
    results = items.map((i) => {
      const order: string[] = answers[i.id] ?? [];
      const exp = i.steps.map((_: string, k: number) => `${i.id}_${k}`);
      const right = exp.filter((e: string, k: number) => order[k] === e).length;
      return { id: i.id, correct: right === exp.length, score: right / exp.length, max: 1, expected: i.steps };
    });
  } else if (type === "categorise") {
    results = items.map((i) => {
      const placed: Record<string, string> = answers[i.id] ?? {};
      const all = i.categories.flatMap((c: any) => c.members.map((m: string) => [m, c.name]));
      const right = all.filter(([m, c]: string[]) => normText(placed[m] ?? "") === normText(c)).length;
      return { id: i.id, correct: right === all.length, score: right / all.length, max: 1, expected: i.categories };
    });
  } else if (type === "wordsearch") {
    const found: Record<string, [number, number][]> = answers.found ?? {};
    results = items.map((w) => { const ok = !!found[w.word] && verifyFind({ grid: content.grid, words: items.map((x) => x.word) }, w.word, found[w.word]); return { id: w.id, correct: ok, score: ok ? 1 : 0, max: 1 }; });
  } else if (type === "practice") {
    results = items.map((i) => {
      if (["matching", "ordering", "categorise"].includes(i.kind)) return { id: i.id, correct: false, score: 0, max: 1 };
      return scoreItem(i.kind, i, answers[i.id], opts);
    });
  } else {
    results = items.map((i) => scoreItem(type, i, answers[i.id], opts));
  }
  const score = results.reduce((a, r) => a + r.score, 0), max = results.reduce((a, r) => a + r.max, 0);
  return { results, score: Math.round(score * 100) / 100, max, open: results.filter((r) => r.open).length };
}

/** Item text for analytics / mistake notebook. */
export function itemQuestion(type: string, item: any): { question: string; answer: string } {
  switch (type === "practice" ? item.kind : type) {
    case "mcq": return { question: item.prompt, answer: item.correct.map((c: string) => item.options.find((o: any) => o.id === c)?.text).join(", ") };
    case "truefalse": return { question: item.statement, answer: item.answer ? "True" : "False" };
    case "fill": return { question: item.text, answer: item.answers.join(", ") };
    case "short": case "open": return { question: item.prompt, answer: item.answer ?? "" };
    case "flashcards": return { question: item.front, answer: item.back };
    case "matching": return { question: `Match: ${item.left}`, answer: item.right };
    case "crossword": return { question: item.clue, answer: item.answer };
    case "ordering": return { question: item.prompt, answer: item.steps.join(" → ") };
    case "categorise": return { question: item.prompt, answer: item.categories.map((c: any) => `${c.name}: ${c.members.join(", ")}`).join("; ") };
    case "wordsearch": return { question: `Find: ${item.word}`, answer: item.word };
  }
  return { question: "", answer: "" };
}

/** What the student answered, in words (the text of the option they chose, not its id). Null when they left it blank. */
export function answerText(type: string, item: any, answers: Record<string, any>, items: any[] = []): string | null {
  const a = answers?.[item.id];
  switch (type === "practice" ? item.kind : type) {
    case "matching": return items.find((i) => i.id === answers?.pairs?.[item.id])?.right ?? null;
    case "wordsearch": return answers?.found?.[item.word] ? item.word : null;
    case "mcq": { const ids: string[] = Array.isArray(a) ? a : a ? [a] : []; return ids.map((id) => item.options.find((o: any) => o.id === id)?.text).filter(Boolean).join(", ") || null; }
    case "truefalse": return typeof a === "boolean" ? (a ? "True" : "False") : null;
    case "ordering": return Array.isArray(a) ? a.map((s: string) => item.steps[Number(s.slice(item.id.length + 1))]).filter(Boolean).join(" → ") || null : null;
    case "categorise": return item.categories.map((c: any) => ({ name: c.name, got: Object.entries(a ?? {}).filter(([, g]) => g === c.name).map(([m]) => m) })).filter((c: any) => c.got.length).map((c: any) => `${c.name}: ${c.got.join(", ")}`).join("; ") || null;
    case "flashcards": return a === "known" ? "Knew it" : a === "again" ? "Still learning" : null;
  }
  return (Array.isArray(a) ? a.map((x) => String(x ?? "").trim()).some(Boolean) ? a.map((x) => String(x ?? "").trim() || "…").join(", ") : "" : String(a ?? "").trim()) || null;
}
export interface SheetRow { id: string; question: string; given: string | null; expected: string; correct: boolean; partly: boolean; open: boolean; review: boolean }
/** One attempt for the teacher: each question, what the student answered and what was expected. */
export function answerSheet(type: string, content: any, answers: Record<string, any>, results: ItemResult[] = scoreAttempt(type, content, answers).results): SheetRow[] {
  const items: any[] = content.items ?? [], got = new Map(results.map((r) => [r.id, r]));
  return items.map((i) => { const r = got.get(i.id), qa = itemQuestion(type, i), given = answerText(type, i, answers, items);
    return { id: i.id, question: qa.question, given, expected: qa.answer, correct: !!r?.correct, partly: !r?.correct && (r?.score ?? 0) > 0, open: !!r?.open, review: !!r?.review && !r?.open }; });
}

/**
 * Multiple-choice questions whose right option is longer than every other one. When these alone reach the pass mark,
 * a student can earn a star without reading anything.
 */
export const longestIsRight = (type: string, items: any[]): any[] => items.filter((i) => {
  if ((type === "practice" ? i.kind : type) !== "mcq" || isMulti(i) || (i.options?.length ?? 0) < 3) return false;
  const len = (o: any) => String(o.text ?? "").trim().length, right = i.options.find((o: any) => o.id === i.correct?.[0]);
  return !!right && i.options.every((o: any) => o === right || len(o) < len(right));
});
export const isGuessable = (type: string, items: any[], pass = 60) => {
  const n = longestIsRight(type, items).length, scored = items.filter((i) => i.kind !== "open").length;
  return n >= 3 && n * 100 >= scored * pass;
};

const blankAns = (a: any) => a === undefined || a === null || a === "" || (Array.isArray(a) && a.every((x) => !String(x ?? "").trim()));
/**
 * A nudge for a wrong answer in a level check that doesn't give the answer away (the level is still being worked on).
 * A hint the teacher wrote on the question comes first.
 */
export function hintFor(type: string, item: any, answer: any, r: ItemResult): { hint: string; hint_vars?: Record<string, number> } {
  const kind = type === "practice" ? item.kind : type;
  if (blankAns(answer)) return { hint: "Not answered yet." };
  if (typeof item.hint === "string" && item.hint.trim()) return { hint: item.hint.trim() };
  switch (kind) {
    case "mcq": return isMulti(item) ? { hint: r.score > 0 ? "Some of your choices are right. Choose {n} in all, and only right ones." : "More than one option is right: choose {n}.", hint_vars: { n: item.correct.length } } : { hint: "Read the question again, then each option, and rule out the ones that can't be right." };
    case "truefalse": return { hint: "Look closely at each part of the statement. One wrong detail makes it false." };
    case "fill": return { hint: r.score > 0 ? "Some gaps are right. Check the others." : "Read the whole sentence again: the gap has to fit both the meaning and the grammar." };
    case "short": return { hint: r.spelling ? "Nearly: check the spelling." : "Not quite. Check the key word, the spelling and any units." };
    case "ordering": return { hint: "Some steps are out of place. Think about what has to happen first." };
    case "categorise": return { hint: "Some cards are in the wrong group." };
    case "matching": return { hint: "This pair doesn't match." };
  }
  return { hint: "Not quite. Try again." };
}

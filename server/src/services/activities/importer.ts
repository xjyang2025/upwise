// Bulk question import that needs no AI: a plain text format a teacher can type or paste,
// or a spreadsheet (CSV/TSV, or cells copied straight out of Excel/Sheets).
// Output is a list of editor items plus per-question errors; nothing is saved here.
import { uid } from "../../lib/util.js";

export const QUIZ_KINDS = ["mcq", "truefalse", "fill", "short"] as const;
const PAIR_TYPES = ["flashcards", "matching", "crossword", "wordsearch"] as const;
const KIND_LABEL: Record<string, string> = { mcq: "multiple choice", truefalse: "true or false", fill: "fill in the blank", short: "short answer", open: "open" };
export const MAX_IMPORT = 200;

/** Which question kinds an activity of this type can hold, or null if import isn't offered for it. */
export function kindsFor(type: string): string[] | null {
  if (type === "practice") return [...QUIZ_KINDS, "open"];
  if ((QUIZ_KINDS as readonly string[]).includes(type) || (PAIR_TYPES as readonly string[]).includes(type)) return [type];
  return null;
}

export interface ImportError { at: string; message: string }
export interface ImportResult { items: any[]; errors: ImportError[]; format: "text" | "table"; total: number }

/** A question as read from text or a table row, before its kind is decided. */
interface Raw { at: string; question: string; options: { text: string; star: boolean }[]; answer: string; accept: string; explanation: string; kind: string }

const clean = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();
const splitAlts = (s: string) => s.split(/\s*[|;]\s*/).map(clean).filter(Boolean);

export function importQuestions(type: string, input: string, format: "auto" | "text" | "csv" = "auto"): ImportResult {
  const allowed = kindsFor(type);
  if (!allowed) return { items: [], errors: [{ at: "", message: "Questions can't be imported into this kind of activity." }], format: "text", total: 0 };
  const text = String(input ?? "").replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const table = format === "csv" || (format === "auto" && looksLikeTable(text, type));
  const pairs = (PAIR_TYPES as readonly string[]).includes(type);
  let raws: Raw[] | { a: string; b: string; at: string }[];
  try { raws = table ? (pairs ? tablePairs(text, type) : tableQuestions(text)) : (pairs ? textPairs(text) : textQuestions(text)); }
  catch (e: any) { if (e instanceof TableError) return { items: [], errors: [{ at: "Row 1", message: e.message }], format: "table", total: 0 }; throw e; }
  const items: any[] = []; const errors: ImportError[] = [];
  if (raws.length > MAX_IMPORT) errors.push({ at: "", message: `Only the first ${MAX_IMPORT} questions were read. Import the rest separately.` });
  for (const r of raws.slice(0, MAX_IMPORT)) {
    try { items.push({ id: uid("q"), ...(pairs ? toPair(type, r as any) : toQuestion(type, allowed, r as Raw)) }); }
    catch (e: any) { errors.push({ at: (r as any).at, message: e.message }); }
  }
  if (!raws.length) errors.push({ at: "", message: table ? "No rows found under the header." : "No questions found. Check the format guide." });
  return { items, errors, format: table ? "table" : "text", total: raws.length };
}

// ───────────────────────────── text format
// Blocks are separated by a blank line (or start with "1." / "Q2)"). In a block:
//   first line(s): the question
//   a) b) c) …   options; mark the right one with * (before or after), or give "Answer: B"
//   Answer: …    letter(s) for options, True/False, the gap word(s), or the short answer
//   Also accept: alternatives, separated by | or ;
//   Explanation: shown to the student after answering
//   Type: optional, to force a kind (mcq, truefalse, fill, short)
const NUM = /^(?:q(?:uestion)?\s*)?\d{1,3}\s*[.):]\s*/i;
const OPT = /^(\*\s*)?\(?([a-f])[).:]\s+(.*)$/i;
const FIELD = /^(answer|answers|ans|correct|correct answer|also accept|accept|alternatives?|explanation|explain|feedback|type|kind)\s*[:=]\s*(.*)$/i;
const fieldName = (k: string) => {
  k = k.toLowerCase();
  if (/^(answer|answers|ans|correct|correct answer)$/.test(k)) return "answer";
  if (/^(also accept|accept|alternatives?)$/.test(k)) return "accept";
  if (/^(type|kind)$/.test(k)) return "kind";
  return "explanation";
};

function textBlocks(text: string): { lines: string[]; line: number }[] {
  const out: { lines: string[]; line: number }[] = [];
  let cur: { lines: string[]; line: number } | null = null;
  text.split("\n").forEach((l, n) => {
    const t = l.trim();
    if (!t) { cur = null; return; }
    // A new numbered question starts a block even without a blank line, once the current one has an answer or options.
    if (cur && NUM.test(t) && !OPT.test(t) && cur.lines.some((x) => OPT.test(x) || FIELD.test(x))) cur = null;
    if (!cur) { cur = { lines: [], line: n + 1 }; out.push(cur); }
    cur.lines.push(t);
  });
  return out;
}

function textQuestions(text: string): Raw[] {
  return textBlocks(text).map(({ lines, line }, n) => {
    const r: Raw = { at: `Question ${n + 1} (line ${line})`, question: "", options: [], answer: "", accept: "", explanation: "", kind: "" };
    let last: "question" | "option" | "answer" | "accept" | "explanation" | "kind" = "question";
    lines.forEach((l, i) => {
      const f = i > 0 ? l.match(FIELD) : null;
      const o = i > 0 && !f ? l.match(OPT) : null;
      if (f) { last = fieldName(f[1]) as any; (r as any)[last] = [(r as any)[last], f[2]].filter(Boolean).join(" "); }
      else if (o) { let t = o[3]; const star = !!o[1] || /\s*\*$/.test(t); t = t.replace(/\s*\*$/, ""); r.options.push({ text: t, star }); last = "option"; }
      else if (last === "question") r.question = r.question ? `${r.question}\n${l}` : l.replace(NUM, "");
      else if (last === "option") r.options[r.options.length - 1].text += " " + l;
      else (r as any)[last] += " " + l;
    });
    return r;
  });
}

function textPairs(text: string): { a: string; b: string; at: string }[] {
  const out: { a: string; b: string; at: string }[] = [];
  text.split("\n").forEach((l, n) => {
    const t = l.trim().replace(NUM, "");
    if (!t) return;
    const m = t.match(/^(.*?)\s*(?:\t|\s\|\s|\||\s::\s|\s[—–-]\s|:\s)\s*(.*)$/);
    out.push({ a: clean(m ? m[1] : t), b: clean(m ? m[2] : ""), at: `Line ${n + 1}` });
  });
  return out;
}

// ───────────────────────────── tables (CSV / TSV / pasted cells)
export function parseDelimited(text: string, delim?: string): string[][] {
  const first = text.split("\n").find((l) => l.trim()) ?? "";
  const d = delim ?? (["\t", ",", ";"].map((c) => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0]);
  const rows: string[][] = []; let row: string[] = []; let cell = ""; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"' && cell.trim() === "") { q = true; cell = ""; }
    else if (c === d) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");
const Q_COLS = ["question", "questiontext", "prompt", "statement", "sentence", "q", "text", "stem"];
const A_COLS = ["answer", "answers", "correct", "correctanswer", "correctanswers", "key", "solution"];
const E_COLS = ["explanation", "explain", "feedback", "why", "reason", "notes"];
const ALT_COLS = ["alsoaccept", "accept", "alternatives", "alternative", "otheranswers"];
const K_COLS = ["type", "kind", "questiontype"];
const optCol = (h: string) => { const m = norm(h).match(/^(?:option|choice|opt|answer)?([a-f]|[1-6])$/); return m ? (/\d/.test(m[1]) ? Number(m[1]) - 1 : m[1].charCodeAt(0) - 97) : -1; };
const PAIR_A: Record<string, string[]> = { crossword: ["answer", "word"], wordsearch: ["word", "answer"], default: ["front", "term", "left", "word", "question", "prompt", "side1"] };
const PAIR_B: Record<string, string[]> = { crossword: ["clue", "hint", "question"], wordsearch: ["clue", "hint", "definition"], default: ["back", "definition", "meaning", "right", "match", "answer", "side2"] };

function looksLikeTable(text: string, type: string) {
  const first = text.split("\n").find((l) => l.trim()) ?? "";
  if (!/[\t,;]/.test(first)) return false;
  const cells = parseDelimited(first)[0]?.map(norm) ?? [];
  if ((PAIR_TYPES as readonly string[]).includes(type)) {
    const a = PAIR_A[type] ?? PAIR_A.default, b = PAIR_B[type] ?? PAIR_B.default;
    return cells.some((c) => a.includes(c)) && cells.some((c) => b.includes(c));
  }
  return cells.some((c) => Q_COLS.includes(c));
}

function tableQuestions(text: string): Raw[] {
  const rows = parseDelimited(text);
  if (!rows.length) return [];
  const head = rows[0].map(norm);
  const col = (names: string[]) => head.findIndex((h) => names.includes(h));
  const qi = col(Q_COLS);
  if (qi < 0) throw tableError("The first row must be a header with a “question” column, for example: question, a, b, c, d, answer, explanation.");
  const ai = col(A_COLS), ei = col(E_COLS), li = col(ALT_COLS), ki = col(K_COLS);
  const opts = rows[0].map((h, i) => [optCol(h), i] as const).filter(([o, i]) => o >= 0 && i !== ai).sort((a, b) => a[0] - b[0]);
  return rows.slice(1).map((r, n) => ({
    at: `Row ${n + 2}`, question: (r[qi] ?? "").trim(), answer: clean(r[ai]), accept: clean(r[li]), explanation: (r[ei] ?? "").trim(), kind: clean(r[ki]),
    options: opts.map(([, i]) => clean(r[i])).filter(Boolean).map((t) => ({ text: t.replace(/^\*\s*|\s*\*$/g, ""), star: /^\*|\*$/.test(t) })),
  }));
}

function tablePairs(text: string, type: string) {
  const rows = parseDelimited(text);
  const head = (rows[0] ?? []).map(norm);
  const a = head.findIndex((h) => (PAIR_A[type] ?? PAIR_A.default).includes(h)), b = head.findIndex((h) => (PAIR_B[type] ?? PAIR_B.default).includes(h));
  return rows.slice(1).map((r, n) => ({ a: clean(r[a < 0 ? 0 : a]), b: clean(r[b < 0 ? 1 : b]), at: `Row ${n + 2}` }));
}
class TableError extends Error {}
const tableError = (m: string) => new TableError(m);

// ───────────────────────────── turning a raw question into an item
function kindOf(s: string): string | null {
  const k = norm(s);
  if (!k) return null;
  if (["mcq", "multiplechoice", "mc", "choice", "single", "multiple"].includes(k)) return "mcq";
  if (["tf", "truefalse", "trueorfalse", "bool", "boolean"].includes(k)) return "truefalse";
  if (["fill", "fillin", "fillintheblank", "fillintheblanks", "gap", "cloze", "blank"].includes(k)) return "fill";
  if (["short", "shortanswer", "text", "open", "written"].includes(k)) return "short";
  return "?";
}
const TF_AUTO = /^(true|false)$/i;
const TF = /^(true|false|t|f|yes|no|y|n|correct|incorrect|right|wrong)$/i;
const isTrue = (s: string) => /^(true|t|yes|y|correct|right)$/i.test(s);

function toQuestion(type: string, allowed: string[], r: Raw) {
  const question = r.question.trim();
  if (!question) throw new Error("has no question text.");
  const forced = kindOf(r.kind);
  if (forced === "?") throw new Error(`has an unknown type “${r.kind}”. Use mcq, truefalse, fill, short or open.`);
  const gap = /_{3,}/.test(question);
  let kind = forced ?? (r.options.length ? "mcq" : gap && allowed.includes("fill") ? "fill" : TF_AUTO.test(r.answer) && allowed.includes("truefalse") ? "truefalse" : gap ? "fill" : "short");
  // A single-type activity: read the question as that type where it fits (e.g. "Answer: true" in a short-answer set).
  if (!forced && allowed.length === 1 && kind !== allowed[0] && !(kind === "mcq" && r.options.length)) kind = allowed[0];
  if (!allowed.includes(kind)) throw new Error(`looks like a ${KIND_LABEL[kind]} question, which this activity can't hold.`);
  const explanation = r.explanation.trim() || undefined;
  const base = type === "practice" ? { kind } : {};
  if (kind === "mcq") {
    if (r.options.length < 2) throw new Error("needs at least two options (a), b), …).");
    if (r.options.length > 6) throw new Error("has more than six options.");
    if (r.options.some((o) => !clean(o.text))) throw new Error("has an empty option.");
    const ids = "abcdef".split("").slice(0, r.options.length);
    const options = r.options.map((o, i) => ({ id: ids[i], text: clean(o.text) }));
    let correct = ids.filter((_, i) => r.options[i].star);
    if (r.answer) {
      const fromAnswer = answerLetters(r.answer, options);
      if (!fromAnswer) throw new Error(`has answer “${r.answer}”, which doesn't match any option. Use the option letter, e.g. “Answer: B”.`);
      if (correct.length && fromAnswer.join() !== correct.join()) throw new Error("has a * on one option but a different “Answer:” line.");
      correct = fromAnswer;
    }
    if (!correct.length) throw new Error("has no correct answer. Put * next to the right option, or add “Answer: B”.");
    return { ...base, prompt: question, options, correct, ...(correct.length > 1 ? { multiple: true } : {}), ...(explanation ? { explanation } : {}) };
  }
  // Nothing to mark against: an answer here is a model answer.
  if (kind === "open") return { ...base, prompt: question, answer: r.answer.trim() };
  if (!r.answer) throw new Error("has no answer. Add a line like “Answer: …”.");
  if (kind === "truefalse") {
    if (!TF.test(r.answer)) throw new Error(`needs “Answer: True” or “Answer: False”, not “${r.answer}”.`);
    return { ...base, statement: question, answer: isTrue(r.answer), ...(explanation ? { explanation } : {}) };
  }
  if (kind === "fill") {
    if (!gap) throw new Error("needs ___ (three underscores) where the gap goes.");
    const text = question.replace(/_{3,}/g, "___");
    const answers = [...splitAlts(r.answer), ...splitAlts(r.accept)];
    return { ...base, text, answers, ...(explanation ? { explanation } : {}) };
  }
  const [answer, ...rest] = splitAlts(r.answer);
  return { ...base, prompt: question, answer, alternatives: [...rest, ...splitAlts(r.accept)], ...(explanation ? { explanation } : {}) };
}

/** "B", "b)", "A, C", "A and C", "AC" or the full text of an option → option ids. */
function answerLetters(ans: string, options: { id: string; text: string }[]): string[] | null {
  const a = ans.trim();
  const lead = a.match(/^\(?([a-f])[).:]\s+\S/i);
  if (lead && options.some((o) => o.id === lead[1].toLowerCase())) return [lead[1].toLowerCase()];
  const byText = options.filter((o) => norm(o.text) && norm(o.text) === norm(a));
  if (byText.length) return byText.map((o) => o.id);
  const parts = a.split(/\s*(?:,|;|\/|&|\band\b|\s)\s*/i).map((p) => p.replace(/^\(|[).:]$/g, "").toLowerCase()).filter(Boolean);
  const letters = parts.length === 1 && /^[a-f]{2,6}$/.test(parts[0]) ? parts[0].split("") : parts;
  if (!letters.length || !letters.every((l) => /^[a-f]$/.test(l) && options.some((o) => o.id === l))) return null;
  return [...new Set(letters)].sort();
}

function toPair(type: string, r: { a: string; b: string }) {
  switch (type) {
    case "flashcards": if (!r.a || !r.b) throw new Error("needs a front and a back, e.g. “term | meaning”."); return { front: r.a, back: r.b };
    case "matching": if (!r.a || !r.b) throw new Error("needs both sides, e.g. “term | meaning”."); return { left: r.a, right: r.b };
    case "crossword": if (!/[a-z]{2,}/i.test(r.a) || !r.b) throw new Error("needs an answer and a clue, e.g. “OSMOSIS | Water moving through a membrane”."); return { answer: r.a, clue: r.b };
    default: if (!/^[a-z]{3,}$/i.test(r.a.replace(/[^a-z]/gi, ""))) throw new Error("needs a word of 3 or more letters."); return { word: r.a, clue: r.b || null };
  }
}

// ───────────────────────────── copying items between activities
/** Re-shape one saved item for another activity, or explain why it can't go there. */
export function adaptItem(fromType: string, toType: string, item: any): { item?: any; kind: string } {
  const kind = fromType === "practice" ? item.kind : fromType;
  const target = kindsFor(toType) ?? (["ordering", "categorise"].includes(toType) ? [toType] : []);
  if (!target.includes(kind)) return { kind };
  const { kind: _k, row, col, number, dir, dr, dc, ...rest } = item;
  return { kind, item: { ...rest, id: uid("q"), ...(toType === "practice" ? { kind } : {}) } };
}
export const kindLabel = (k: string) => KIND_LABEL[k] ?? k;

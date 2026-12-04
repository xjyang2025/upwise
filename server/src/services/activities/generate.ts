// Generates activity drafts from analysed material. Output is ALWAYS a draft for teacher review.
// Local engine: deterministic, uses only sentences/definitions found in the material.
// AI engine: richer questions; every item must quote its source, and quotes that can't be found
// in the material are flagged so the teacher sees unsupported content.
import { z } from "zod";
import { analyse, esc, type Analysis } from "./concepts.js";
import { layoutCrossword } from "./crossword.js";
import { makeWordSearch } from "./wordsearch.js";
import { aiAvailable, aiJson } from "../ai/index.js";
import { uid } from "../../lib/util.js";

export const ACTIVITY_TYPES = ["mcq", "fill", "crossword", "matching", "truefalse", "categorise", "flashcards", "short", "wordsearch", "ordering", "practice"] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];
export const TYPE_LABEL: Record<ActivityType, string> = {
  mcq: "Multiple choice", fill: "Fill in the blanks", crossword: "Crossword", matching: "Matching", truefalse: "True or false",
  categorise: "Drag & drop: sort into groups", flashcards: "Flashcards", short: "Short answer", wordsearch: "Word search", ordering: "Put in order", practice: "Mini practice test",
};

export class GenerationError extends Error {}
export interface GenOptions { type: ActivityType; count: number; difficulty: "easy" | "medium" | "hard"; engine: "auto" | "local" | "ai"; seed?: number; userId?: string; focus?: string }
export interface GenResult { content: any; settings: any; engine: string; notes: string[] }

// ── seeded helpers
function rng(seed: number) { return () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; }
const shuffle = <T,>(a: T[], r: () => number) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const id = () => uid("q");

export async function generateActivity(text: string, opt: GenOptions): Promise<GenResult> {
  const a = analyse(text);
  const useAi = opt.engine === "ai" || (opt.engine === "auto" && aiAvailable() && !["crossword", "wordsearch"].includes(opt.type));
  if (opt.engine === "ai" && !aiAvailable()) throw new GenerationError("AI generation isn't configured on this server. Use the built-in generator, or ask an administrator to add an AI provider key.");
  if (useAi) {
    const r = await generateWithAi(text, a, opt);
    return r;
  }
  return generateLocal(a, opt);
}

// ───────────────────────────────────────────── local engine
export function generateLocal(a: Analysis, opt: GenOptions): GenResult {
  const r = rng(opt.seed ?? 7);
  const n = Math.max(1, Math.min(30, opt.count));
  const notes = [...a.warnings];
  const defs = shuffle(a.definitions, r);
  const need = (have: number, min: number, what: string) => { if (have < min) throw new GenerationError(`Not enough material for this activity: it needs at least ${min} ${what}, but only ${have} ${have === 1 ? "was" : "were"} found. Try another activity type, add a glossary ("Term: meaning") to the material, or use AI generation if configured.`); };
  const cap = (k: number) => { if (k < n) notes.push(`Only ${k} question${k === 1 ? "" : "s"} could be made from this material (you asked for ${n}).`); return Math.min(k, n); };

  switch (opt.type) {
    case "flashcards": {
      need(defs.length, 2, "definitions");
      return out({ items: defs.slice(0, cap(defs.length)).map((d) => ({ id: id(), front: d.term, back: d.definition, source: d.source })) }, { shuffle: true }, notes);
    }
    case "matching": {
      need(defs.length, 3, "definitions");
      const k = Math.min(cap(defs.length), 10);
      return out({ items: defs.slice(0, k).map((d) => ({ id: id(), left: d.term, right: d.definition, source: d.source })) }, {}, notes);
    }
    case "mcq": {
      const items: any[] = [];
      // Definition questions alternate direction for variety.
      if (defs.length >= 4) defs.forEach((d, i) => {
        const others = shuffle(defs.filter((x) => x !== d), r).slice(0, 3);
        const termQ = i % 2 === 0;
        const options = shuffle([{ text: termQ ? d.definition : d.term, ok: true }, ...others.map((o) => ({ text: termQ ? o.definition : o.term, ok: false }))], r)
          .map((o, j) => ({ id: "abcd"[j], text: o.text, ok: o.ok }));
        items.push({ id: id(), prompt: termQ ? `What does "${d.term}" mean?` : `Which term matches this description: "${d.definition}"?`, options: options.map(({ id: oid, text: t }) => ({ id: oid, text: t })),
          correct: options.filter((o) => o.ok).map((o) => o.id), explanation: `${d.term}: ${d.definition}.`, source: d.source });
      });
      // Keyword-cloze questions from facts, distractors are other keywords of similar length.
      for (const f of shuffle(a.facts, r)) {
        if (items.length >= n * 2) break;
        const kw = f.keywords.find((k) => k.length >= 4);
        if (!kw) continue;
        const pool = a.keywords.filter((k) => k.toLowerCase() !== kw.toLowerCase() && !new RegExp(`\\b${esc(k)}\\b`, "i").test(f.sentence));
        if (pool.length < 3) continue;
        const ds = shuffle(pool, r).sort((x, y) => Math.abs(x.length - kw.length) - Math.abs(y.length - kw.length)).slice(0, 3);
        const options = shuffle([kw, ...ds], r).map((t, j) => ({ id: "abcd"[j], text: t }));
        items.push({ id: id(), prompt: f.sentence.replace(new RegExp(`\\b${esc(kw)}\\b`, "i"), "_____"), options, correct: [options.find((o) => o.text === kw)!.id], explanation: f.sentence, source: f.source });
      }
      need(items.length, 2, "usable definitions or key facts");
      return out({ items: shuffle(items, r).slice(0, cap(items.length)) }, { feedback: "immediate", shuffleOptions: true }, notes);
    }
    case "fill": {
      const items: any[] = [];
      const used = new Set<string>();
      for (const f of shuffle(a.facts, r)) {
        const kw = f.keywords.sort((x, y) => y.length - x.length)[0];
        if (!kw || used.has(f.sentence)) continue;
        used.add(f.sentence);
        items.push({ id: id(), text: f.sentence.replace(new RegExp(`\\b${esc(kw)}\\b`, "i"), "___"), answers: [matchCase(f.sentence, kw)], explanation: f.sentence, source: f.source });
      }
      for (const d of defs) if (items.length < n) items.push({ id: id(), text: `___: ${d.definition}.`, answers: [d.term], explanation: `${d.term}: ${d.definition}`, source: d.source });
      need(items.length, 2, "sentences with key terms");
      const chosen = items.slice(0, cap(items.length));
      return out({ items: chosen, wordBank: shuffle(chosen.flatMap((i) => i.answers), r) }, { wordBank: opt.difficulty !== "hard" }, notes);
    }
    case "truefalse": {
      need(defs.length, 2, "definitions");
      const items = defs.slice(0, cap(defs.length)).map((d, i) => {
        const truthy = i % 2 === 0 || defs.length < 2;
        if (truthy) return { id: id(), statement: `${d.term} means: ${lc(d.definition)}.`, answer: true, explanation: `Correct — ${d.term}: ${d.definition}.`, source: d.source };
        const other = defs[(i + 1) % defs.length];
        return { id: id(), statement: `${d.term} means: ${lc(other.definition)}.`, answer: false, explanation: `False — that describes ${other.term}. ${d.term} means: ${lc(d.definition)}.`, source: d.source };
      });
      return out({ items }, { feedback: "immediate" }, notes);
    }
    case "short": {
      need(defs.length, 2, "definitions");
      return out({ items: defs.slice(0, cap(defs.length)).map((d) => ({ id: id(), prompt: `Which term is described here? "${d.definition}"`, answer: d.term, alternatives: [], explanation: `${d.term}: ${d.definition}`, source: d.source })) }, {}, notes);
    }
    case "ordering": {
      need(a.sequences.length, 1, "numbered sequences of steps");
      return out({ items: a.sequences.slice(0, cap(a.sequences.length)).map((s) => ({ id: id(), prompt: s.title, steps: s.steps, source: s.source })) }, {}, notes);
    }
    case "categorise": {
      need(a.categories.length, 2, "headed lists (a heading followed by bullet points)");
      const cats = a.categories.slice(0, 4).map((c) => ({ name: c.name, members: c.members.slice(0, 6) }));
      return out({ items: [{ id: id(), prompt: "Drag each item into the right group.", categories: cats, source: a.categories.slice(0, 4).map((c) => c.source).join("\n") }] }, {}, notes);
    }
    case "crossword": {
      const words = defs.filter((d) => /^[A-Za-z][A-Za-z \-']{2,14}$/.test(d.term)).map((d) => ({ id: id(), answer: d.term, clue: d.definition, source: d.source }));
      need(words.length, 3, "single terms with definitions");
      const cw = layoutCrossword(words, Math.min(n, 14));
      if (cw.entries.length < 3) throw new GenerationError("These terms don't share enough letters to build a crossword. Try matching or flashcards instead.");
      if (cw.dropped.length) notes.push(`${cw.dropped.length} term(s) couldn't fit in the grid: ${cw.dropped.map((d) => d.answer).join(", ")}.`);
      return out({ rows: cw.rows, cols: cw.cols, items: cw.entries }, { hints: true }, notes);
    }
    case "wordsearch": {
      const words = (defs.length >= 4 ? defs.map((d) => d.term) : a.keywords).filter((w) => /^[A-Za-z]{3,14}$/.test(w.replace(/[ \-']/g, "")));
      need(words.length, 4, "vocabulary words");
      const w = makeWordSearch(words.slice(0, cap(words.length)), opt.difficulty, opt.seed ?? 42);
      if (w.dropped.length) notes.push(`${w.dropped.length} word(s) didn't fit: ${w.dropped.join(", ")}.`);
      const clues = Object.fromEntries(defs.map((d) => [d.term.toUpperCase().replace(/[^A-Z]/g, ""), d.definition]));
      return out({ size: w.size, grid: w.grid, items: w.placements.map((p) => ({ id: id(), word: p.word, clue: clues[p.word] ?? null, row: p.row, col: p.col, dr: p.dr, dc: p.dc })) }, { showClues: opt.difficulty === "hard" }, notes);
    }
    case "practice": {
      const parts: any[] = [];
      const tryGen = (type: ActivityType, k: number) => { try { const g = generateLocal(a, { ...opt, type, count: k }); parts.push(...g.content.items.map((it: any) => ({ ...it, kind: type }))); } catch { /* skip types the material can't support */ } };
      const per = Math.max(1, Math.ceil(n / 3));
      tryGen("mcq", per); tryGen("truefalse", per); tryGen("fill", per);
      if (parts.length < n) tryGen("short", n - parts.length);
      need(parts.length, 3, "questions across question types");
      return out({ items: shuffle(parts, r).slice(0, cap(parts.length)) }, { timeLimitMin: Math.max(5, Math.round(n * 1.5)), feedback: "end" }, notes);
    }
  }
}
const lc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const matchCase = (sentence: string, kw: string) => sentence.match(new RegExp(`\\b${esc(kw)}\\b`, "i"))?.[0] ?? kw;
function out(content: any, settings: any, notes: string[]): GenResult { return { content, settings, engine: "local", notes }; }

// ───────────────────────────────────────────── AI engine
const src = z.string().describe("Exact sentence or phrase copied from the material that supports this item");
const schemas: Partial<Record<ActivityType, z.ZodType>> = {
  mcq: z.object({ items: z.array(z.object({ prompt: z.string(), options: z.array(z.string()), correct_indexes: z.array(z.number().int()), explanation: z.string(), source: src })) }),
  fill: z.object({ items: z.array(z.object({ text: z.string().describe("Sentence with ___ marking each blank"), answers: z.array(z.string()), explanation: z.string(), source: src })) }),
  matching: z.object({ items: z.array(z.object({ left: z.string(), right: z.string(), source: src })) }),
  truefalse: z.object({ items: z.array(z.object({ statement: z.string(), answer: z.boolean(), explanation: z.string(), source: src })) }),
  flashcards: z.object({ items: z.array(z.object({ front: z.string(), back: z.string(), source: src })) }),
  short: z.object({ items: z.array(z.object({ prompt: z.string(), answer: z.string(), alternatives: z.array(z.string()), explanation: z.string(), source: src })) }),
  ordering: z.object({ items: z.array(z.object({ prompt: z.string(), steps: z.array(z.string()), source: src })) }),
  categorise: z.object({ items: z.array(z.object({ prompt: z.string(), categories: z.array(z.object({ name: z.string(), members: z.array(z.string()) })), source: src })) }),
};

async function generateWithAi(text: string, a: Analysis, opt: GenOptions): Promise<GenResult> {
  if (opt.type === "practice") {
    const parts: any[] = []; const notes: string[] = [];
    for (const t of ["mcq", "truefalse", "fill", "short"] as ActivityType[]) {
      const g = await generateWithAi(text, a, { ...opt, type: t, count: Math.ceil(opt.count / 4) });
      parts.push(...g.content.items.map((it: any) => ({ ...it, kind: t }))); notes.push(...g.notes);
    }
    return { content: { items: parts.slice(0, opt.count) }, settings: { timeLimitMin: Math.max(5, Math.round(opt.count * 1.5)), feedback: "end" }, engine: parts.length ? "ai" : "local", notes: [...new Set(notes)] };
  }
  const schema = schemas[opt.type];
  if (!schema) return generateLocal(a, opt);
  const material = text.length > 120_000 ? text.slice(0, 120_000) : text;
  const notes: string[] = text.length > 120_000 ? ["The material is long; only the first part was used for generation."] : [];
  const res = await aiJson({
    purpose: `activity:${opt.type}`, userId: opt.userId, effort: "medium",
    system: "You write classroom learning activities for a tutoring centre. Use ONLY facts stated in the provided material — never add outside facts. Every item must include `source`: an exact quote from the material that supports it. If the material does not contain enough suitable content, return fewer items rather than inventing any. Write clear, age-appropriate language. Distractors must be plausible but clearly wrong according to the material.",
    parts: [{ type: "text", text: `<material>\n${material}\n</material>\n\nCreate up to ${opt.count} items for a "${TYPE_LABEL[opt.type]}" activity at ${opt.difficulty} difficulty.${opt.focus ? ` Focus on: ${opt.focus}.` : ""}${opt.type === "mcq" ? " Use 4 options; correct_indexes are 0-based." : ""}${opt.type === "ordering" ? " Steps must be listed in the correct order." : ""}` }],
    schema,
  });
  const haystack = squash(text);
  let unsupported = 0;
  const items = (res.data as any).items.map((it: any) => {
    const supported = it.source && quoteFound(haystack, it.source);
    if (!supported) unsupported++;
    const base = { id: id(), ...it, ...(supported ? {} : { flag: "The quoted source wasn't found in the material — check this item." }) };
    if (opt.type === "mcq") {
      const options = it.options.slice(0, 6).map((t: string, j: number) => ({ id: "abcdef"[j], text: t }));
      return { ...base, options, correct: it.correct_indexes.filter((i: number) => i < options.length).map((i: number) => options[i].id), correct_indexes: undefined };
    }
    return base;
  });
  if (!items.length) throw new GenerationError("The AI couldn't find enough suitable content in this material for that activity.");
  if (unsupported) notes.push(`${unsupported} item(s) quote text that doesn't appear in the material. They are flagged for your review.`);
  const settings = opt.type === "fill" ? { wordBank: opt.difficulty !== "hard" } : opt.type === "mcq" || opt.type === "truefalse" ? { feedback: "immediate" } : {};
  const content: any = { items };
  if (opt.type === "fill") content.wordBank = items.flatMap((i: any) => i.answers);
  return { content, settings, engine: `ai:${res.provider}`, notes };
}
const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function quoteFound(hay: string, quote: string) {
  const q = squash(quote);
  if (!q) return false;
  if (hay.includes(q)) return true;
  // tolerate small edits: 80% of 5-word shingles must appear
  const w = q.split(" ");
  if (w.length < 5) return false;
  let hit = 0, tot = 0;
  for (let i = 0; i + 5 <= w.length; i++) { tot++; if (hay.includes(w.slice(i, i + 5).join(" "))) hit++; }
  return hit / tot >= 0.8;
}

/** Re-layout derived structures after a teacher edits a crossword or word search. */
export function rebuildDerived(type: ActivityType, content: any, difficulty: "easy" | "medium" | "hard") {
  if (type === "crossword") {
    const cw = layoutCrossword(content.items.map((e: any) => ({ id: e.id ?? id(), answer: e.answer, clue: e.clue, source: e.source })), 20);
    return { content: { rows: cw.rows, cols: cw.cols, items: cw.entries }, dropped: cw.dropped.map((d) => d.answer) };
  }
  if (type === "wordsearch") {
    const clues = Object.fromEntries(content.items.map((i: any) => [String(i.word).toUpperCase().replace(/[^A-Z]/g, ""), i.clue ?? null]));
    const w = makeWordSearch(content.items.map((i: any) => i.word), difficulty);
    return { content: { size: w.size, grid: w.grid, items: w.placements.map((p) => ({ id: id(), word: p.word, clue: clues[p.word] ?? null, row: p.row, col: p.col, dr: p.dr, dc: p.dc })) }, dropped: w.dropped };
  }
  return { content, dropped: [] as string[] };
}

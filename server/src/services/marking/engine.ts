// Marks one answer against one confirmed key item. Pure function, no I/O.
// Golden rule: when unsure, return "uncertain" — never guess "incorrect".
import { levenshtein, looksMath, normText, normUnit, parseQuantity, TF } from "./normalize.js";
import { formDifference, mathEquivalent } from "./math.js";
import { closeness, endingsMatter, spellingAllowance } from "./wordForms.js";

export interface KeyItem {
  id: string; label: string; qtype: "mcq" | "truefalse" | "short" | "numeric" | "math" | "subjective";
  answer: string | null; alternatives: string[]; marks: number; unit: string | null; unit_required: boolean | number;
  tolerance: number | null; tolerance_pct: number | null; case_sensitive: boolean | number; accept_spelling: boolean | number;
  manual_only: boolean | number; options?: { id: string; text: string }[] | null;
  /** Answers to the other questions in the same key: a spelling slip must not turn one into another. */
  siblings?: string[];
  prompt?: string | null;
  /** The other questions' text. With the prompt, it shows whether word endings are being tested ("Il faut que tu ___"). */
  context?: string;
}
export type Suggested = "correct" | "incorrect" | "partial" | "uncertain" | "subjective" | "blank" | "manual";
export interface Verdict { result: Suggested; marks: number | null; confidence: number; reason: string }
export interface AnswerInput { text: string | null | undefined; readConfidence?: number; source?: "typed" | "ocr" | "document"; found?: boolean }

export const AUTO_THRESHOLD = 0.8;

export function markAnswer(item: KeyItem, ans: AnswerInput): Verdict {
  const raw = String(ans.text ?? "").trim();
  const readConf = ans.readConfidence ?? 1;
  if (item.manual_only) return { result: "manual", marks: null, confidence: 1, reason: "You chose to mark this question by hand." };
  if (item.qtype === "subjective") return { result: "subjective", marks: null, confidence: 1, reason: "Open-ended answer — needs your judgement." };
  if (ans.found === false) return { result: "uncertain", marks: null, confidence: 0.3, reason: `No answer labelled ${item.label} was found in the uploaded work. Check the original — the student may have numbered it differently.` };
  if (!raw) return { result: "blank", marks: 0, confidence: readConf >= 0.75 ? 0.95 : 0.5, reason: "No answer given." };

  const v = compare(item, raw);
  // Unclear handwriting/scan: never finalise automatically, but show what the engine thinks.
  if (ans.source !== "typed" && readConf < 0.75) {
    return { result: "uncertain", marks: null, confidence: Math.min(v.confidence, readConf), reason: `The writing was hard to read (${Math.round(readConf * 100)}% confidence). Read as "${raw}" — ${v.reason.charAt(0).toLowerCase() + v.reason.slice(1)}` };
  }
  return { ...v, confidence: Math.round(Math.min(v.confidence, ans.source === "typed" ? 1 : readConf + 0.1) * 100) / 100 };
}

const ok = (item: KeyItem, reason: string, confidence = 0.97): Verdict => ({ result: "correct", marks: item.marks, confidence, reason });
const no = (reason: string, confidence = 0.93): Verdict => ({ result: "incorrect", marks: 0, confidence, reason });
const unsure = (reason: string, confidence = 0.4): Verdict => ({ result: "uncertain", marks: null, confidence, reason });

function compare(item: KeyItem, raw: string): Verdict {
  const accepted = [item.answer ?? "", ...(item.alternatives ?? [])].filter((x) => x.trim());
  if (!accepted.length) return unsure("This question has no expected answer in the key.");
  switch (item.qtype) {
    case "mcq": return mcq(item, raw, accepted);
    case "truefalse": {
      const g = TF(raw), e = TF(accepted[0]);
      if (g === null) return unsure(`"${raw}" isn't clearly true or false.`);
      return g === e ? ok(item, `Answered ${g ? "True" : "False"}.`) : no(`Answered ${g ? "True" : "False"}; expected ${e ? "True" : "False"}.`);
    }
    case "numeric": return numeric(item, raw, accepted);
    case "math": return mathItem(item, raw, accepted);
    default: return shortText(item, raw, accepted);
  }
}

function mcq(item: KeyItem, raw: string, accepted: string[]): Verdict {
  const exp = new Set(accepted.map((a) => a.trim().toUpperCase().replace(/[^A-H]/g, "")).filter(Boolean));
  // Online answers store the option id; uploaded answers may say "B", "(b)", "Option B", "B) photosynthesis" or the option text.
  let letters = [...new Set((raw.match(/(?:^|[\s(])([A-Ha-h])(?=$|[\s).:,])/g) ?? []).map((x) => x.replace(/[^a-h]/gi, "").toUpperCase()))];
  if (!letters.length && item.options?.length) {
    const hit = item.options.filter((o) => normText(o.text) === normText(raw));
    letters = hit.map((o) => o.id.toUpperCase());
  }
  if (letters.length === 0) return unsure(`Couldn't find an option letter in "${raw}".`);
  if (letters.length > 1) {
    if (exp.size > 1 && letters.length === exp.size && letters.every((l) => exp.has(l))) return ok(item, `Chose ${letters.join(", ")}.`);
    return unsure(`More than one option given (${letters.join(", ")}).`, 0.5);
  }
  return exp.has(letters[0]) ? ok(item, `Chose ${letters[0]}.`, 0.98) : no(`Chose ${letters[0]}; the answer is ${[...exp].join(" or ")}.`, 0.96);
}

function withinTol(item: KeyItem, expected: number, got: number) {
  const tol = Math.max(item.tolerance ?? 0, item.tolerance_pct ? Math.abs(expected) * item.tolerance_pct / 100 : 0, 1e-9 * Math.max(1, Math.abs(expected)));
  return Math.abs(got - expected) <= tol;
}

function numeric(item: KeyItem, raw: string, accepted: string[]): Verdict {
  const g = parseQuantity(raw.replace(/^[a-z]\s*=\s*/i, ""));
  if (!g) {
    // Might be an expression like "3/4" with working, or words — try maths before giving up.
    const m = mathEquivalent(accepted[0], raw);
    if (m.confident && m.equal) return ok(item, "Equivalent value.", 0.9);
    return unsure(`Couldn't read a number from "${raw}".`);
  }
  const expUnit = normUnit(item.unit);
  for (const a of accepted) {
    const e = parseQuantity(a);
    if (!e) continue;
    if (!withinTol(item, e.value, g.value)) continue;
    const tolNote = item.tolerance || item.tolerance_pct ? " (within tolerance)" : "";
    if (!expUnit || !item.unit_required) return ok(item, `Value ${g.value} matches${tolNote}.`);
    if (g.unit === expUnit) return ok(item, `${g.value} ${item.unit} matches${tolNote}.`);
    if (!g.unit) {
      if (item.marks >= 2) return { result: "partial", marks: item.marks - 1, confidence: 0.85, reason: `Correct value but the unit (${item.unit}) is missing — 1 mark deducted.` };
      return no(`Correct value but the unit (${item.unit}) is missing.`, 0.82);
    }
    return unsure(`Correct number but a different unit ("${g.unit}" instead of "${expUnit}"). Check whether it was converted.`, 0.5);
  }
  // Value differs. If the units differ too, it may be a valid conversion (e.g. 0.12 m vs 12 cm).
  if (g.unit && expUnit && g.unit !== expUnit) return unsure(`Different unit ("${g.unit}" vs "${expUnit}") — the value may be a correct conversion.`, 0.45);
  const e0 = parseQuantity(accepted[0]);
  return no(`Gave ${g.value}${g.unit ? " " + g.unit : ""}; expected ${e0?.value ?? accepted[0]}${item.unit ? " " + item.unit : ""}.`, 0.94);
}

function mathItem(item: KeyItem, raw: string, accepted: string[]): Verdict {
  let lastNote = "";
  for (const a of accepted) {
    const r = mathEquivalent(a, raw.replace(new RegExp(`\\s*${item.unit ?? "\\b\\B"}$`), ""));
    if (r.equal) {
      // Same value but a different form (e.g. not factorised): the teacher decides whether the form mattered.
      const form = formDifference(a, raw);
      if (form && !accepted.some((x) => normText(x).replace(/\s+/g, "") === normText(raw).replace(/\s+/g, ""))) return unsure(`${form} Check whether the question asked for a particular form.`, 0.55);
      return ok(item, `${r.note}`, r.confident ? 0.95 : 0.7);
    }
    if (!r.confident) lastNote = r.note;
  }
  if (lastNote) return unsure(`${lastNote} Student wrote "${raw}".`);
  if (raw.length > 40 || /\n/.test(raw)) return unsure("Long working shown — check the final answer.", 0.45);
  return no(`"${raw}" is not equivalent to ${accepted[0]}.`, 0.88);
}

const ARTICLES = /^(the|a|an)\s+/;
function shortText(item: KeyItem, raw: string, accepted: string[]): Verdict {
  const cs = !!item.case_sensitive;
  const g = normText(raw, cs).replace(ARTICLES, "");
  let best = { d: Infinity, a: "" };
  for (const a0 of accepted) {
    const a = normText(a0, cs).replace(ARTICLES, "");
    if (g === a) return ok(item, a0 === accepted[0] ? "Matches the expected answer." : `Matches an accepted alternative ("${a0}").`);
    const d = levenshtein(g, a);
    if (d < best.d) best = { d, a: a0 };
  }
  // Same answer with different spacing / symbol forms (e.g. "-1<x<4" vs "−1 < x < 4", "≤" vs "<=").
  const compact = (t: string) => normText(t, cs).replace(/[−–]/g, "-").replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/×/g, "*").replace(/\s+/g, "");
  const gc = compact(raw);
  for (const a0 of accepted) if (gc && gc === compact(a0)) return ok(item, `Matches "${a0}" (ignoring spacing).`, 0.92);
  // Inequalities/equations can be written many valid ways ("x > -1 and x < 4"): never mark these wrong automatically.
  const REL = /[<>≤≥=]/;
  if (accepted.some((a) => REL.test(a)) && REL.test(raw)) return unsure(`Written differently from "${accepted[0]}" — check whether it's equivalent.`, 0.5);
  // Same numbers, different words (e.g. "x between -1 and 4" for "-1 < x < 4"): a teacher should decide.
  const nums = (t: string) => (t.replace(/[−–]/g, "-").match(/-?\d+(?:\.\d+)?/g) ?? []).map((n) => n.replace(/^-0$/, "0"));
  const rn = nums(raw);
  if (accepted.some((a) => { const an = nums(a); return an.length > 0 && an.every((n) => rn.includes(n) || rn.includes(n.replace(/^-/, ""))); }) && /[a-z]{3,}/i.test(raw))
    return unsure(`Uses the right numbers but is written in words — check it against "${accepted[0]}".`, 0.5);
  // Algebra typed as a short answer: "13x − 27" and "-27 + 13x" are the same answer.
  if (accepted.some((a) => looksMath(a)) && looksMath(raw)) {
    for (const a of accepted) {
      const m = mathEquivalent(a, raw);
      if (m.equal && m.confident) { const form = formDifference(a, raw); return form ? unsure(`${form} Check whether the question asked for a particular form.`, 0.55) : ok(item, `Equivalent to "${a}".`, 0.92); }
    }
  }
  const target = normText(best.a, cs), allowed = spellingAllowance(target);
  // Endings count in language questions: "manger" isn't a misspelt "manges".
  const strict = endingsMatter(item.prompt, item.context, ...accepted);
  const near = accepted.map((a) => ({ a, c: closeness(g, normText(a, cs).replace(ARTICLES, ""), strict) }));
  const slip = near.find((x) => x.c === "slip"), form = near.find((x) => x.c === "form");
  if (!slip && form) return strict ? no(`"${raw}" is a different form of the word from "${form.a}".`, 0.9) : unsure(`"${raw}" is a different form of the word from "${form.a}".`, 0.5);
  if (slip) {
    best = { d: 1, a: slip.a };
    if (!item.accept_spelling) return unsure(`Close to "${best.a}" but spelled differently, and spelling must be exact.`, 0.5);
    // Another answer in this key is just as close (e.g. "formal" / "normal"): a slip could be a different answer.
    const slipped = normText(slip.a, cs);
    const clash = (item.siblings ?? []).find((sb) => { const n = normText(sb, cs).replace(ARTICLES, ""); return n !== slipped && (levenshtein(n, slipped) <= allowed || levenshtein(n, g) <= allowed); });
    if (clash) return unsure(`Close to "${best.a}", but also close to "${clash}" (another answer in this key), so spelling tolerance isn't used.`, 0.5);
    return ok(item, `Accepted with a minor spelling difference ("${raw}" vs "${best.a}").`, 0.84);
  }
  if (!cs && normText(raw, true) !== normText(raw, false) && accepted.some((a) => normText(a) === normText(raw))) return ok(item, "Matches (ignoring capitals).");
  const gw = g.split(" ").length, aw = target.split(" ").length;
  // Answer contains the expected phrase plus extra words: probably right, but let the teacher decide.
  if (accepted.some((a) => new RegExp(`\\b${escapeRe(normText(a, cs))}\\b`).test(g))) return unsure(`Contains "${best.a}" with extra words — check the meaning.`, 0.6);
  // Much longer wording might be a valid paraphrase; short and different is simply wrong.
  if (gw > aw + 3) return unsure(`Different wording from "${accepted[0]}" — it may still mean the same thing.`, 0.4);
  // Short and different is wrong; longer differing answers stay below the auto-final threshold for a teacher look.
  return no(`"${raw}" doesn't match "${accepted[0]}".`, gw <= 3 ? 0.9 : 0.7);
}
/**
 * The correct spelling when `raw` is a word answer accepted (or nearly accepted) with a small spelling slip,
 * e.g. "photosynthesys" → "photosynthesis". Null when it matches exactly, isn't a word answer, or is too far off.
 */
export function spellingSlip(raw: string | null | undefined, accepted: (string | null | undefined)[], caseSensitive = false, prompt?: string | null): string | null {
  const g = normText(String(raw ?? ""), caseSensitive).replace(ARTICLES, "");
  if (!g || !/\p{L}{3,}/u.test(g)) return null;
  let best: string | null = null, bd = Infinity;
  const strict = endingsMatter(prompt, ...accepted);
  for (const a0 of accepted) {
    if (!a0) continue;
    const a = normText(a0, caseSensitive).replace(ARTICLES, "");
    if (a === g) return null;
    if (!/^[\p{L}\s'’-]+$/u.test(a)) continue;
    const d = levenshtein(g, a);
    if (d < bd && closeness(g, a, strict) === "slip") { bd = d; best = a0; }
  }
  return best;
}
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A verdict can be finalised without a teacher when it's a definite result above the threshold. */
export const isAutoFinal = (v: Verdict, threshold = AUTO_THRESHOLD) =>
  ["correct", "incorrect", "partial", "blank"].includes(v.result) && v.confidence >= threshold && v.marks !== null;

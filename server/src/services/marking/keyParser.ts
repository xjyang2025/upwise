// Turns extracted answer-key text into structured items. Deterministic and explainable:
// every item carries a confidence and, when unsure, a plain-English reason for the teacher.
import { isLetterChoice, looksMath, normUnit, parseQuantity, TF } from "./normalize.js";
import type { PageText } from "../extract/index.js";

export type QType = "mcq" | "truefalse" | "short" | "numeric" | "math" | "subjective";
export interface ParsedItem {
  label: string; position: number; prompt: string | null; qtype: QType; answer: string;
  alternatives: string[]; marks: number; unit: string | null; unit_required: boolean;
  tolerance: number | null; tolerance_pct: number | null; explanation: string | null; instructions: string | null;
  confidence: number; review_status: "ready" | "needs_review"; review_reason: string | null;
  source_page: number | null; source_text: string; manual_only: boolean; rubric: string | null;
}

// "1.", "1)", "Q1", "Q1:", "Question 1 -", "1a", "1(a)", "1 (a)", "(b)" (sub-part of previous)
const LABEL = String.raw`(?:q(?:uestion)?\s*\.?\s*)?(\d{1,3})\s*(?:\(?([a-h]|i{1,3}|iv|v)\))?(?=[\s.):\-–]|$)`;
const LINE_RE = new RegExp(`^\\s*${LABEL}\\s*[.):\\-–]?\\s*(.*)$`, "i");
const SUB_RE = /^\s*\(([a-h]|i{1,3}|iv|v)\)\s*(.*)$/i;
const MARKS_RE = /[\[(]\s*(\d+(?:\.\d+)?)\s*(?:marks?|m|pts?|points?)?\s*[\])]|\b(\d+(?:\.\d+)?)\s*(?:marks?|pts?|points?)\b/i;
const TOL_RE = /(?:±|\+\/-|\+-)\s*(\d+(?:\.\d+)?)\s*(%)?|\(?\s*allow\s+([-\d.]+)\s*(?:-|–|to)\s*([-\d.]+)\s*\)?/i;
const ACCEPT_RE = /\b(?:accept|also accept|or accept|allow|alt(?:ernative)?s?)\s*[:\-]?\s*(.+)$/i;
const SUBJECTIVE_HINT = /\b(any (?:reasonable|valid|sensible)|award|explain|describe|discuss|justify|reasoning|e\.g\.|for example|points? (?:such as|include)|mark scheme|credit)\b/i;
const OCR_SUSPECT = /[?�¿|]|\b[il1]{3,}\b|[^\x20-\x7E -ɏΑ-ω²³°±×÷√π–—‘’“”€£¥µ]/;

export function parseAnswerKey(pages: PageText[]): { items: ParsedItem[]; notes: string[] } {
  const items: ParsedItem[] = [];
  const notes: string[] = [];
  let current: ParsedItem | null = null;
  let lastNum: string | null = null;

  const push = (it: ParsedItem) => { items.push(it); current = it; };

  for (const page of pages) {
    const lineConf = new Map<string, number>();
    for (const l of page.lines ?? []) lineConf.set(l.text.trim(), l.confidence);
    const rawLines = page.text.split(/\r?\n/);
    for (let raw of rawLines) {
      raw = raw.replace(/\t/g, " ").trim();
      if (!raw) continue;
      if (/^(answer\s*key|answers|mark\s*scheme|marking\s*scheme|solutions?|worksheet|name\s*:|class\s*:|date\s*:)\b/i.test(raw) && !LINE_RE.test(raw.replace(/^\D+/, ""))) continue;
      const conf = page.method === "ocr" ? (lineConf.get(raw) ?? page.confidence) : page.confidence;
      // Several answers on one line: "1. B  2. C  3. A"
      const multi = splitMulti(raw);
      for (const seg of multi) {
        const sub = seg.match(SUB_RE);
        const m = sub ? null : seg.match(LINE_RE);
        if (m && m[3] !== undefined && isPlausibleLabel(m[1], lastNum)) {
          lastNum = m[1];
          push(makeItem(m[1] + (m[2] ? m[2].toLowerCase() : ""), m[3], page, conf, items.length, seg));
        } else if (sub && lastNum) {
          push(makeItem(lastNum + sub[1].toLowerCase(), sub[2], page, conf, items.length, seg));
        } else if (current) {
          // Continuation line: accepted alternatives, explanation, or more of a subjective answer.
          const c: ParsedItem = current;
          const acc = seg.match(ACCEPT_RE);
          if (acc) { c.alternatives.push(...splitAlts(acc[1])); c.source_text += "\n" + seg; }
          else if (/^(because|working|method|explanation|note|reason)\b/i.test(seg) || c.qtype !== "subjective") {
            c.explanation = ((c.explanation ?? "") + " " + seg.replace(/^(working|method|explanation|note)\s*[:\-]\s*/i, "")).trim();
            c.source_text += "\n" + seg;
          } else { c.answer += " " + seg; c.rubric = c.answer; c.source_text += "\n" + seg; }
        }
      }
    }
  }

  // Quality checks across the whole key.
  const seen = new Map<string, number>();
  for (const it of items) seen.set(it.label, (seen.get(it.label) ?? 0) + 1);
  for (const it of items) if ((seen.get(it.label) ?? 0) > 1) flag(it, `Question ${it.label} appears more than once in the document.`);
  const nums = [...new Set(items.map((i) => Number(i.label.match(/\d+/)![0])))].sort((a, b) => a - b);
  for (let i = 1; i < nums.length; i++) if (nums[i] - nums[i - 1] > 1) notes.push(`Question numbers jump from ${nums[i - 1]} to ${nums[i]} — check whether answers are missing.`);
  if (!items.length) notes.push("No numbered answers were found. Answers must start with a question number (e.g. \"1. B\" or \"Q3: x = 4\").");
  // Dedupe labels by suffixing so the DB unique constraint holds.
  const used = new Set<string>();
  for (const it of items) { let l = it.label, k = 2; while (used.has(l)) l = `${it.label}#${k++}`; it.label = l; used.add(l); }
  return { items, notes };
}

function isPlausibleLabel(num: string, last: string | null) {
  const n = Number(num);
  if (n < 1 || n > 300) return false;
  if (last && Math.abs(n - Number(last)) > 40) return false; // probably a value, not a question number
  return true;
}

function splitMulti(line: string): string[] {
  // Split only when we see at least two "N." / "N)" markers separated by whitespace.
  const marks = [...line.matchAll(/(?:^|\s{2,}|\s(?=\d{1,3}[.)]\s))(?:q\s*)?\d{1,3}[a-h]?[.)]\s/gi)];
  if (marks.length < 2) return [line];
  const out: string[] = [];
  for (let i = 0; i < marks.length; i++) out.push(line.slice(marks[i].index, marks[i + 1]?.index).trim());
  return out.filter(Boolean);
}

function splitAlts(s: string) {
  return s.split(/\s*(?:;|,|\/|\bor\b)\s*/i).map((x) => x.trim().replace(/[.]$/, "")).filter(Boolean);
}

function flag(it: ParsedItem, reason: string) {
  it.review_status = "needs_review";
  it.review_reason = it.review_reason ? `${it.review_reason} ${reason}` : reason;
  it.confidence = Math.min(it.confidence, 0.6);
}

function makeItem(label: string, rest: string, page: PageText, conf: number, position: number, source: string): ParsedItem {
  let text = rest.trim();
  const it: ParsedItem = {
    label, position, prompt: null, qtype: "short", answer: "", alternatives: [], marks: 1, unit: null, unit_required: false,
    tolerance: null, tolerance_pct: null, explanation: null, instructions: null, confidence: Math.min(0.97, conf),
    review_status: "ready", review_reason: null, source_page: page.page, source_text: source, manual_only: false, rubric: null,
  };
  // Marks: "[2]", "(2 marks)", "2 marks"
  const mk = text.match(MARKS_RE);
  if (mk) { it.marks = Number(mk[1] ?? mk[2]); text = (text.slice(0, mk.index) + text.slice(mk.index! + mk[0].length)).trim(); }
  // Accepted alternatives inline: "colour (accept color)"
  const acc = text.match(/\(?\b(?:accept|allow|also accept|or)\s*[:\-]?\s*([^)]+)\)?\s*$/i);
  if (acc && acc.index! > 0) { it.alternatives.push(...splitAlts(acc[1])); text = text.slice(0, acc.index).trim(); }
  // Tolerance
  const tol = text.match(TOL_RE);
  if (tol) {
    if (tol[1]) { if (tol[2]) it.tolerance_pct = Number(tol[1]); else it.tolerance = Number(tol[1]); }
    else if (tol[3] && tol[4]) { const lo = Number(tol[3]), hi = Number(tol[4]); it.tolerance = Math.abs(hi - lo) / 2; text = text.replace(tol[0], ` ${((lo + hi) / 2)} `); }
    text = text.replace(tol[0], " ").replace(/\s+/g, " ").trim();
  }
  // "Q5 Explain why ...: answer" — question text before a colon/arrow when the remainder is short
  const qa = text.match(/^(.{12,}?\?)\s*(?:answer\s*[:\-]\s*)?(.+)$/i);
  if (qa) { it.prompt = qa[1].trim(); text = qa[2].trim(); }
  text = text.replace(/^(?:ans(?:wer)?\s*[:\-=]\s*)/i, "").trim();
  // Alternatives separated by " / " for short word answers: "colour / color"
  if (/^[\p{L}' -]+(\s*\/\s*[\p{L}' -]+)+$/u.test(text)) { const [first, ...rest2] = splitAlts(text); text = first; it.alternatives.push(...rest2); }
  it.answer = text;

  // Classify
  const tf = TF(text);
  const q = parseQuantity(text);
  if (!text) { flag(it, "No answer was found next to this question number."); }
  else if (isLetterChoice(text)) { it.qtype = "mcq"; it.answer = text.replace(/[^a-h]/gi, "").toUpperCase(); }
  else if (tf !== null && text.length <= 5) { it.qtype = "truefalse"; it.answer = tf ? "True" : "False"; }
  else if (q) {
    it.qtype = "numeric"; it.answer = String(q.value);
    if (q.unit && q.unit !== "%") { it.unit = q.unit; it.unit_required = true; }
    if (q.unit === "%") it.unit = "%";
  } else if (looksMath(text) && text.split(/\s+/).length <= 8) {
    it.qtype = "math";
    // "x = 4 cm": pull a trailing unit off simple equations
    const eqUnit = text.match(/^([a-z]\s*=\s*[-\d.,/]+)\s*([a-zA-Z°µ²³^]+[0-9²³]?)$/);
    if (eqUnit) { it.answer = eqUnit[1]; it.unit = normUnit(eqUnit[2]); it.unit_required = true; }
  } else if (text.split(/\s+/).length > 10 || SUBJECTIVE_HINT.test(text)) {
    it.qtype = "subjective"; it.rubric = text; it.manual_only = true;
  } else it.qtype = "short";

  // OCR / quality warnings
  if (OCR_SUSPECT.test(source)) {
    if (/\b(cm|m|mm|km|in|ft)\?/.test(source)) flag(it, "The unit may have been misread (e.g. \"cm?\" could be \"cm²\").");
    else flag(it, "Some characters look unclear in the scan.");
  }
  if (conf < 0.75) flag(it, `This line was hard to read (${Math.round(conf * 100)}% OCR confidence).`);
  if (it.qtype === "subjective") flag(it, "Open-ended answer: confirm the marking guidance, or keep it for manual marking.");
  if (it.qtype === "short" && /\d/.test(text) && /[a-z]/i.test(text) && !q) flag(it, "Mixed text and numbers — check how this should be marked.");
  return it;
}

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
  options?: { id: string; text: string }[] | null;
  /** Questions sharing one passage (gap-fill) or one box of options (word bank, matching). */
  group?: ItemGroup | null;
}
export interface ItemGroup {
  key: string; kind: "gapfill" | "bank" | "match"; title: string | null;
  /** Gap-fill text with {{1}}, {{2}} … where the group's 1st, 2nd … question goes. */
  passage: string | null;
  /** The box: words to choose from (bank) or lettered things to match to (match). */
  bank: { id: string; text: string }[] | null;
}

// "1.", "1)", "Q1", "Q1:", "Question 1 -", "1a", "1(a)", "1 (a)", "(b)" (sub-part of previous)
const LABEL = String.raw`(?:q(?:uestion)?\s*\.?\s*)?(\d{1,3})\s*(?:\(?([a-h]|i{1,3}|iv|v)\))?(?=[\s.):\-–]|$)`;
const LINE_RE = new RegExp(`^\\s*${LABEL}\\s*[.):\\-–]?\\s*(.*)$`, "i");
const SUB_RE = /^\s*\(([a-h]|i{1,3}|iv|v)\)\s*(.*)$/i;
const MARKS_RE = /[\[(]\s*(\d+(?:\.\d+)?)\s*(?:marks?|m|pts?|points?)?\s*[\])]|\b(\d+(?:\.\d+)?)\s*(?:marks?|pts?|points?)\b/i;
const TOL_RE = /(?:±|\+\/-|\+-)\s*(\d+(?:\.\d+)?)\s*(%)?|\(?\s*allow\s+([-\d.]+)\s*(?:-|–|to)\s*([-\d.]+)\s*\)?/i;
const ACCEPT_RE = /\b(?:accept|also accept|or accept|allow|alt(?:ernative)?s?)\s*[:\-]?\s*(.+)$/i;
const SUBJECTIVE_HINT = /\b(any (?:reasonable|valid|sensible)|award|explain|describe|discuss|justify|reasoning|e\.g\.|for example|points? (?:such as|include)|mark scheme|credit)\b/i;
// "Task 3", "Part B", "Section 2: Reading" on a line of their own start a new group of questions.
const SECTION_RE = /^(?:task|part|section|exercise|paper)\s+(\d{1,2}|[a-h]|[ivx]{1,4})\b\s*[:.\-–)]?\s*(.{0,60})$/i;
// Option lines under a question: "A) text", "(b) text", "C. text"
const OPTION_LINE = /^\(?([A-H])[).]\s+(.+)$/;
// "Word box: went | saw | had", "Choose from the box: …" — the questions after it use these words.
const BOX_RE = /^(?:word\s*(?:box|bank)|words?\s+to\s+use|choose\s+from(?:\s+the)?\s+box|box)\s*[:\-–]\s*(.+)$/i;
// "Match:" or "Matching: match 1–6 to a–f", then "a) …" lines, then "1. bedroom => a".
const MATCH_RE = /^match(?:ing)?\b[^=]{0,80}$/i;
const END_RE = /^end(?:\s+of)?(?:\s+the)?\s+(?:word\s*)?(?:box|bank|match(?:ing)?|gap[\s-]?fill)\b/i;
const SEP_RE = /^\s*(?:q(?:uestion)?\s*\.?\s*)?\d{1,3}\s*(?:\(?(?:[a-h]|i{1,3}|iv|v)\))?\s*[.):\-–]/i;
const MATCH_OPT = /(?:^|\s)\(?([a-z])[).]\s+/gi;
const OCR_SUSPECT = /[?�¿|]|\b[il1]{3,}\b|[^\x20-\x7E -ɏΑ-ω²³°±×÷√π–—‘’“”€£¥µ]/;

export function parseAnswerKey(pages: PageText[]): { items: ParsedItem[]; notes: string[] } {
  const csv = pages.length === 1 && pages[0].method !== "ocr" ? parseCsvKey(pages[0]) : null;
  if (csv) return csv;
  const items: ParsedItem[] = [];
  const notes: string[] = [];
  let current: ParsedItem | null = null;
  let lastNum: string | null = null;
  // Sections: numbering that restarts under "Task 3" / "Part B" (or simply restarts at 1) is kept apart as 3.1, 3.2 …
  let section: string | null = null, autoSection = 0, sectionNote = false;
  const sectionOf = new Map<ParsedItem, string | null>();
  const restOf = new Map<ParsedItem, string>();

  // An open word box or matching list: the questions that follow share it until "End box", a new heading or a new box.
  let open: ItemGroup | null = null, groups = 0;
  const push = (it: ParsedItem) => { items.push(it); current = it; sectionOf.set(it, section); if (open && !it.group) joinGroup(it, open); };

  for (const page of pages) {
    const lineConf = new Map<string, number>();
    for (const l of page.lines ?? []) lineConf.set(l.text.trim(), l.confidence);
    const rawLines = page.text.split(/\r?\n/);
    for (const [ln, line] of rawLines.entries()) {
      let raw = line.replace(/\t/g, " ").trim();
      if (!raw) continue;
      if (/^(answer\s*key|answers|mark\s*scheme|marking\s*scheme|solutions?|worksheet|name\s*:|class\s*:|date\s*:)\b/i.test(raw) && !LINE_RE.test(raw.replace(/^\D+/, ""))) continue;
      const conf = page.method === "ocr" ? (lineConf.get(raw) ?? page.confidence) : page.confidence;
      const head = raw.match(SECTION_RE);
      if (head && !LINE_RE.test(raw)) { section = head[1].toUpperCase(); lastNum = null; current = null; sectionNote = true; open = null; continue; }
      if (END_RE.test(raw)) { open = null; current = null; continue; }
      const box = raw.match(BOX_RE);
      if (box && !LINE_RE.test(raw)) {
        open = { key: `g${++groups}`, kind: "bank", title: null, passage: null, bank: splitBank(box[1]).map((t, i) => ({ id: String(i + 1), text: t })) };
        current = null; continue;
      }
      if (MATCH_RE.test(raw) && !LINE_RE.test(raw)) { open = { key: `g${++groups}`, kind: "match", title: raw.replace(/^match(?:ing)?\s*[:\-–]\s*/i, "").replace(/[:\s]+$/, "") || null, passage: null, bank: [] }; current = null; continue; }
      // The lettered list of a matching exercise: "a) a place to sleep", or several on one line.
      if (open?.kind === "match" && !items.some((i) => i.group === open) && /^\(?[a-z][).]\s+/i.test(raw)) {
        const ms = [...raw.matchAll(MATCH_OPT)];
        ms.forEach((m, j) => open!.bank!.push({ id: m[1].toLowerCase(), text: raw.slice(m.index! + m[0].length, ms[j + 1]?.index ?? raw.length).trim() }));
        continue;
      }
      // Several answers on one line: "1. B  2. C  3. A"
      const multi = splitMulti(raw, /^\s*=>/.test(rawLines.slice(ln + 1).find((l) => l.trim()) ?? ""));
      for (const seg of multi) {
        const optionLine = !!(current as ParsedItem | null)?.options && OPTION_LINE.test(seg) && !LINE_RE.test(seg);
        const sub = optionLine ? null : seg.match(SUB_RE);
        const m = sub || optionLine ? null : seg.match(LINE_RE);
        // A bare number with no "." ")" or ":" after it ("4 − x = 2") only starts a question when it's the next number.
        const bare = m && !SEP_RE.test(seg) && current && lastNum && Number(m[1]) !== Number(lastNum) + 1;
        if (m && m[3] !== undefined && !bare && isPlausibleLabel(m[1], lastNum)) {
          // Numbering went back to 1 without a heading: treat it as a new section.
          if (lastNum && Number(m[1]) === 1 && Number(lastNum) >= 2 && !m[2]) {
            if (section === null) { autoSection = 1; for (const it of items) if (sectionOf.get(it) === null) sectionOf.set(it, "1"); }
            section = String(++autoSection || 2); sectionNote = true;
          }
          lastNum = m[1];
          const label = m[1] + (m[2] ? m[2].toLowerCase() : "");
          const blanks = gapFill(label, m[3], page, conf, items.length, seg, `g${groups + 1}`, open);
          if (blanks) { groups++; for (const b of blanks) push(b); }
          else { const it = makeItem(label, m[3], page, conf, items.length, seg); restOf.set(it, m[3]); push(it); }
        } else if (sub && lastNum) {
          push(makeItem(lastNum + sub[1].toLowerCase(), sub[2], page, conf, items.length, seg));
        } else if (optionLine && current) {
          // An option under a "question => answer" line.
          const o = seg.match(OPTION_LINE)!; const c: ParsedItem = current;
          c.options!.push({ id: o[1].toUpperCase(), text: o[2].trim() }); c.source_text += "\n" + seg; settleChoice(c);
        } else if (current && seg.includes("=>") && !(current as ParsedItem).source_text.includes("=>") && restOf.has(current)) {
          // The question on one line, "=> answer" on the next (or a long question that carries on, "(2x + 5) => 13"): read them as one line.
          const c: ParsedItem = current;
          const again = makeItem(c.label, `${restOf.get(c)} ${seg}`, page, conf, c.position, `${c.source_text}\n${seg}`);
          again.group = c.group; Object.assign(c, again); if (c.group && c.group.kind !== "gapfill") joinGroup(c, c.group);
        } else if (current) {
          // Continuation line: accepted alternatives, explanation, or more of a subjective answer.
          const c: ParsedItem = current;
          const acc = seg.match(ACCEPT_RE);
          if (acc) { c.alternatives.push(...splitAlts(acc[1], true)); c.source_text += "\n" + seg; }
          else if (/^(because|working|method|explanation|note|reason)\b/i.test(seg) || c.qtype !== "subjective") {
            c.explanation = ((c.explanation ?? "") + " " + seg.replace(/^(working|method|explanation|note)\s*[:\-]\s*/i, "")).trim();
            c.source_text += "\n" + seg;
          } else { c.answer += " " + seg; c.rubric = c.answer; c.source_text += "\n" + seg; }
        }
      }
    }
  }

  for (const it of items) { const sec = sectionOf.get(it); if (sec) it.label = `${sec}.${it.label}`; }
  for (const g of new Set(items.map((i) => i.group).filter(Boolean) as ItemGroup[])) {
    if (g.kind === "match" && !g.bank?.length) for (const it of items.filter((i) => i.group === g)) flag(it, "The matching list (a), b), c) …) wasn't found above these questions.");
  }
  if (sectionNote && items.some((i) => i.label.includes("."))) notes.push("The numbering restarts in this key, so questions are labelled by section (e.g. 3.1 is question 1 of Task 3 or Part 3).");
  for (const it of items) if (it.options && !it.options.length) it.options = null;
  // Quality checks across the whole key.
  const seen = new Map<string, number>();
  for (const it of items) seen.set(it.label, (seen.get(it.label) ?? 0) + 1);
  for (const it of items) if ((seen.get(it.label) ?? 0) > 1) flag(it, `Question ${it.label} appears more than once in the document.`);
  const bySection = new Map<string, number[]>();
  for (const it of items) { const m = it.label.match(/^(?:([0-9A-Z]+)\.)?(\d+)/)!; (bySection.get(m[1] ?? "") ?? bySection.set(m[1] ?? "", []).get(m[1] ?? "")!).push(Number(m[2])); }
  for (const [sec, list] of bySection) {
    const nums = [...new Set(list)].sort((a, b) => a - b);
    for (let i = 1; i < nums.length; i++) if (nums[i] - nums[i - 1] > 1) notes.push(`Question numbers ${sec ? `in section ${sec} ` : ""}jump from ${nums[i - 1]} to ${nums[i]} — check whether answers are missing.`);
  }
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

function splitMulti(line: string, questionNext = false): string[] {
  // Several answers on one line ("1. B  2. C  3. A") only when the line starts with a number, every marker uses the
  // same style, the numbers count up one at a time, and nothing was written with "=>" (a typed question, on this
  // line or the next). Brackets inside maths ("5(2x − 3) − 3(4 − x)") never split a line, and nor does a number
  // that ends a sum or sentence: in "x = 4. Find y" and "2(x + 5) twice" the 4 and 5 are values, not questions.
  if (questionNext || line.includes("=>") || !/^\s*(?:q\s*)?\d{1,3}[a-h]?[.)]\s/i.test(line)) return [line];
  const marks = [...line.matchAll(/(?:^|\s)(?:q\s*)?(\d{1,3})[a-h]?([.)])(?=\s)/gi)].filter((m, i) => {
    if (i === 0 && m.index === 0) return true;
    const before = line.slice(0, m.index).trimEnd();
    if (/[=+\-−–×÷*/^<>≤≥(,]$/.test(before)) return false; // the end of a sum: "x = 4." or "(x + 5)"
    if (m[2] === ")" && (before.match(/\(/g)?.length ?? 0) > (before.match(/\)/g)?.length ?? 0)) return false; // closes a bracket
    return true;
  });
  if (marks.length < 2) return [line];
  for (let i = 1; i < marks.length; i++) if (Number(marks[i][1]) !== Number(marks[i - 1][1]) + 1 || marks[i][2] !== marks[0][2]) return [line];
  // Each answer must be short; a long piece is a question with brackets in it.
  const pieces = marks.map((m, i) => line.slice(m.index, marks[i + 1]?.index).trim());
  if (pieces.some((p) => p.replace(/^\S+\s*/, "").split(/\s+/).length > 4)) return [line];
  return pieces.filter(Boolean);
}

/** Alternatives: "|" always separates; so do ";", " / " and " or " with spaces round them. Commas only inside an explicit "accept …" list. */
function splitAlts(s: string, commas = false) {
  return s.split(commas ? /\s*\|\s*|\s*;\s*|\s+\/\s+|\s+or\s+|\s*,\s*/i : /\s*\|\s*|\s*;\s*|\s+\/\s+|\s+or\s+/i).map((x) => x.trim().replace(/[.]$/, "")).filter(Boolean);
}

/** A letter answer is multiple choice only when the options are known; otherwise it's a short answer (the letter). */
function settleChoice(it: ParsedItem) {
  if (it.options?.length && isLetterChoice(it.answer)) { it.qtype = "mcq"; it.answer = it.answer.replace(/[^a-h]/gi, "").toUpperCase(); }
}

function readMarks(text: string): { marks: number | null; text: string; note: string | null } {
  // "[4]" at the end of the line is the total and always wins over marks mentioned in the text.
  const end = text.match(/\[\s*(\d+(?:\.\d+)?)\s*(?:marks?|m|pts?|points?)?\s*\]\s*$/i);
  if (end) return { marks: Number(end[1]), text: text.slice(0, end.index).trim(), note: null };
  const all = [...text.matchAll(new RegExp(MARKS_RE.source, "gi"))];
  if (!all.length) return { marks: null, text, note: null };
  if (all.length === 1) { const mk = all[0]; return { marks: Number(mk[1] ?? mk[2]), text: (text.slice(0, mk.index) + text.slice(mk.index! + mk[0].length)).trim(), note: null }; }
  // Several parts, each with marks: add them up, keep the wording (it's marking guidance), and ask for a check.
  const sum = all.reduce((a, mk) => a + Number(mk[1] ?? mk[2]), 0);
  return { marks: sum, text, note: `Marks added up from ${all.length} parts (${sum}). Add the total as [n] at the end of the line if that's wrong.` };
}

/** Spreadsheet-style keys: a header row naming the columns, then one question per row. */
function parseCsvKey(page: PageText): { items: ParsedItem[]; notes: string[] } | null {
  const lines = page.text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return null;
  const sep = lines[0].includes("\t") ? "\t" : ",";
  const head = splitCsv(lines[0], sep).map((h) => h.trim().toLowerCase());
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const cAns = col("answer", "answers", "correct answer"), cQ = col("question", "prompt", "question text"), cNum = col("number", "no", "no.", "q", "#", "label", "question number");
  if (cAns < 0 || (cQ < 0 && cNum < 0)) return null;
  const cMarks = col("marks", "mark", "points"), cAlt = col("alternatives", "also accept", "accept"), cOpt = col("options", "choices"), cType = col("type");
  const notes: string[] = []; const items: ParsedItem[] = [];
  const TYPES: Record<string, QType> = { mcq: "mcq", "multiple choice": "mcq", short: "short", "short answer": "short", number: "numeric", numeric: "numeric", math: "math", "true/false": "truefalse", truefalse: "truefalse", "open-ended": "subjective", subjective: "subjective" };
  for (const [i, line] of lines.slice(1).entries()) {
    const c = splitCsv(line, sep);
    const label = (cNum >= 0 && c[cNum]?.trim()) || String(i + 1);
    const it = makeItem(label.replace(/^q/i, "").replace(/[().\s]/g, "").toLowerCase(), `${cQ >= 0 && c[cQ]?.trim() ? `${c[cQ].trim()} => ` : ""}${c[cAns] ?? ""}`, page, 1, i, line);
    if (cMarks >= 0 && c[cMarks]?.trim() && !isNaN(Number(c[cMarks]))) it.marks = Number(c[cMarks]);
    if (cAlt >= 0 && c[cAlt]?.trim()) it.alternatives.push(...splitAlts(c[cAlt], false));
    if (cOpt >= 0 && c[cOpt]?.trim()) { it.options = c[cOpt].split("|").map((t, j) => ({ id: "ABCDEFGH"[j], text: t.replace(/^\s*\(?[A-H][).]\s+/i, "").trim() })).filter((o) => o.id && o.text); settleChoice(it); }
    const ty = cType >= 0 ? TYPES[c[cType]?.trim().toLowerCase()] : undefined;
    if (ty) { it.qtype = ty; if (ty === "subjective") { it.manual_only = true; it.rubric = it.answer; } }
    items.push(it);
  }
  const used = new Set<string>();
  for (const it of items) { if (used.has(it.label)) { flag(it, `Question ${it.label} appears more than once.`); let k = 2; while (used.has(`${it.label}#${k}`)) k++; it.label = `${it.label}#${k}`; } used.add(it.label); }
  notes.push(`Read ${items.length} question${items.length === 1 ? "" : "s"} from the table.`);
  return { items, notes };
}
function splitCsv(line: string, sep: string) {
  const out: string[] = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur); return out;
}

function flag(it: ParsedItem, reason: string) {
  it.review_status = "needs_review";
  it.review_reason = it.review_reason ? `${it.review_reason} ${reason}` : reason;
}

function makeItem(label: string, rest: string, page: PageText, conf: number, position: number, source: string): ParsedItem {
  let text = rest.trim();
  const it: ParsedItem = {
    label, position, prompt: null, qtype: "short", answer: "", alternatives: [], marks: 1, unit: null, unit_required: false,
    tolerance: null, tolerance_pct: null, explanation: null, instructions: null, confidence: Math.min(0.97, conf),
    review_status: "ready", review_reason: null, source_page: page.page, source_text: source, manual_only: false, rubric: null,
  };
  // Marks: "[2]", "(2 marks)", "2 marks". A "[n]" at the end of the line always wins.
  const mk = readMarks(text);
  if (mk.marks !== null) { it.marks = mk.marks; text = mk.text; }
  // "Question text => answer": the teacher typed the question as well.
  const arrow = text.lastIndexOf("=>");
  if (arrow >= 0) {
    let q = text.slice(0, arrow).trim(); text = text.slice(arrow + 2).trim();
    // Options written inline: "Which is a mammal? A) shark B) whale C) trout"
    const marks = [...q.matchAll(/(?:^|\s)\(?([A-H])[).]\s+/g)];
    it.options = [];
    if (marks.length >= 2 && marks[0][1].toUpperCase() === "A") {
      it.options = marks.map((m, j) => ({ id: m[1].toUpperCase(), text: q.slice(m.index! + m[0].length, marks[j + 1]?.index ?? q.length).trim() }));
      q = q.slice(0, marks[0].index).trim();
    }
    it.prompt = q || null;
  }
  // Model working on the same line: "=> 13x − 27  working: 10x − 15 − 12 + 3x" (shown to students after release).
  const work = text.match(/(?:^|\s|;|\|)\s*(?:working|method|solution|steps)\s*[:\-–]\s*(.+)$/i);
  if (work && work.index! > 0) { it.explanation = work[1].trim(); text = text.slice(0, work.index).replace(/[;|,\s]+$/, "").trim(); }
  // Accepted alternatives inline: "colour (accept color)", "colour or color", "colour | color"
  // (" or " only splits short answers: in longer marking guidance it's part of the sentence.)
  const acc = text.match(/\(?\b(?:also accept|accept|allow)\b[\s:\-]+([^)]+)\)?\s*$/i) ?? (text.split(/\s+/).length <= 8 ? text.match(/\s+or\s+()([^)]+)$/i) : null);
  if (acc && acc.index! > 0) { it.alternatives.push(...splitAlts(acc[1] || acc[2], !!acc[1])); text = text.slice(0, acc.index).trim(); }
  // Tolerance
  const tol = text.match(TOL_RE);
  if (tol) {
    if (tol[1]) { if (tol[2]) it.tolerance_pct = Number(tol[1]); else it.tolerance = Number(tol[1]); }
    else if (tol[3] && tol[4]) { const lo = Number(tol[3]), hi = Number(tol[4]); it.tolerance = Math.abs(hi - lo) / 2; text = text.replace(tol[0], ` ${((lo + hi) / 2)} `); }
    text = text.replace(tol[0], " ").replace(/\s+/g, " ").trim();
  }
  // "Q5 Explain why ...: answer" — question text before a colon/arrow when the remainder is short
  const qa = arrow < 0 ? text.match(/^(.{12,}?\?)\s*(?:answer\s*[:\-]\s*)?(.+)$/i) : null;
  if (qa) { it.prompt = qa[1].trim(); text = qa[2].trim(); }
  text = text.replace(/^(?:ans(?:wer)?\s*[:\-=]\s*)/i, "").trim();
  // Alternatives: "colour | color", "don't understand / do not understand", "colour/color" (words of 3+ letters, so "km/h" stays whole)
  if (/\|/.test(text) || (/\s\/\s/.test(text) && text.split(/\s+\/\s+/).every((x) => /\p{L}{2,}/u.test(x)))) { const [first, ...rest2] = splitAlts(text); text = first ?? ""; it.alternatives.push(...rest2); }
  else if (/^\p{L}{3,}(\/\p{L}{3,})+$/u.test(text)) { const [first, ...rest2] = text.split("/"); text = first; it.alternatives.push(...rest2); }
  it.answer = text;

  // Classify
  const tf = TF(text);
  const q = parseQuantity(text);
  if (!text) { flag(it, "No answer was found next to this question number."); }
  else if (isLetterChoice(text)) { it.qtype = "short"; it.answer = text.replace(/[^a-h]/gi, "").toUpperCase(); settleChoice(it); }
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

  if (mk.note) flag(it, mk.note);
  // Scan quality warnings: only for scans and photos. Typed or pasted text can't be "unclear".
  if (page.method === "ocr") {
    if (OCR_SUSPECT.test(source)) {
      if (/\b(cm|m|mm|km|in|ft)\?/.test(source)) flag(it, "The unit may have been misread (e.g. \"cm?\" could be \"cm²\").");
      else flag(it, "Some characters look unclear in the scan.");
      it.confidence = Math.min(it.confidence, 0.6);
    }
    if (conf < 0.75) flag(it, `This line was hard to read (${Math.round(conf * 100)}% OCR confidence).`);
  }
  if (it.qtype === "subjective") flag(it, "Open-ended answer: confirm the marking guidance, or keep it for manual marking.");
  if (it.qtype === "short" && /\d/.test(text) && /[a-z]/i.test(text) && !q) flag(it, "Mixed text and numbers — check how this should be marked.");
  return it;
}

/**
 * The answer type the reader would give this answer on its own. Used to check types decided elsewhere (the AI reader,
 * questions copied from an activity), so "4n" or "x = 4" is never stored as a plain number.
 */
export function answerType(answer: string): QType {
  const text = String(answer ?? "").trim();
  if (!text) return "short";
  if (TF(text) !== null && text.length <= 5) return "truefalse";
  if (parseQuantity(text)) return "numeric";
  if (looksMath(text) && text.split(/\s+/).length <= 8) return "math";
  if (text.split(/\s+/).length > 10 || SUBJECTIVE_HINT.test(text)) return "subjective";
  return "short";
}

/** Words in a box: "went | saw | had", "went, saw, had" or "went / saw / had". */
function splitBank(s: string) {
  const sep = s.includes("|") ? /\s*\|\s*/ : s.includes(",") ? /\s*,\s*/ : s.includes(";") ? /\s*;\s*/ : /\s+\/\s+|\s{2,}/;
  return [...new Set(s.split(sep).map((x) => x.trim()).filter(Boolean))];
}

/** Put a question into a word box or matching group: its answer must be one of the box's entries. */
function joinGroup(it: ParsedItem, g: ItemGroup) {
  it.group = g; it.options = null;
  const all = [it.answer, ...it.alternatives].map((x) => x.trim()).filter(Boolean);
  if (g.kind === "match") {
    const letters = all.map((x) => x.replace(/[^a-z]/gi, "").toLowerCase()).filter((x) => x.length === 1);
    if (!letters.length) { flag(it, "For matching, give the letter of the answer (e.g. \"1. bedroom => c\")."); return; }
    it.qtype = "short"; it.answer = letters[0]; it.alternatives = letters.slice(1);
    if (g.bank?.length && !g.bank.some((b) => b.id === letters[0])) flag(it, `There's no "${letters[0]})" in the matching list.`);
  } else {
    const hit = g.bank?.find((b) => all.some((a) => a.toLowerCase() === b.text.toLowerCase()));
    if (!hit) { if (it.answer) flag(it, `"${it.answer}" isn't one of the words in the box.`); return; }
    it.qtype = "short"; it.answer = hit.text; it.alternatives = [];
  }
  // The answer is one of the box's entries, so warnings about how to compare free text no longer apply.
  if (it.review_reason?.startsWith("Mixed text and numbers")) { it.review_reason = null; it.review_status = "ready"; }
}

/**
 * A gap-fill passage on one numbered line, one question per blank:
 *   "4. I {was walking|walked} (walk) home when it {started} (start) to rain. [2]"
 *   "4. I ___ (walk) home when it ___ (start) to rain. => was walking; started"
 */
function gapFill(label: string, rest: string, page: PageText, conf: number, position: number, source: string, key: string, box: ItemGroup | null): ParsedItem[] | null {
  const mk = readMarks(rest.trim());
  let text = mk.text, answers: string[][] = [], passage = "";
  const braces = [...text.matchAll(/\{([^{}]+)\}/g)];
  if (braces.length) {
    let n = 0;
    passage = text.replace(/\{([^{}]+)\}/g, () => `{{${++n}}}`);
    answers = braces.map((b) => b[1].split(/\s*\|\s*|\s+\/\s+/).map((x) => x.trim()).filter(Boolean));
  } else {
    const arrow = text.lastIndexOf("=>");
    if (arrow < 0) return null;
    const q = text.slice(0, arrow).trim(), a = text.slice(arrow + 2).trim();
    const gaps = q.match(/_{3,}|…{2,}|\.{4,}/g)?.length ?? 0;
    if (gaps < 2) return null;
    const parts = a.split(/\s*;\s*/).length === gaps ? a.split(/\s*;\s*/) : a.split(/\s*,\s*/).length === gaps ? a.split(/\s*,\s*/) : null;
    if (!parts) return null;
    let n = 0;
    passage = q.replace(/_{3,}|…{2,}|\.{4,}/g, () => `{{${++n}}}`);
    answers = parts.map((p) => p.split(/\s*\|\s*|\s+\/\s+/).map((x) => x.trim()).filter(Boolean));
  }
  if (!answers.length) return null;
  const group: ItemGroup = { key, kind: "gapfill", title: null, passage, bank: box?.bank ?? null };
  const each = mk.marks !== null ? Math.round((mk.marks / answers.length) * 100) / 100 : 1;
  const tail = /[a-z]$/i.test(label) ? (i: number) => `${label}-${i + 1}` : (i: number) => `${label}${"abcdefghijklmnopqrstuvwxyz"[i] ?? `-${i + 1}`}`;
  return answers.map((alts, i) => {
    const it: ParsedItem = {
      label: answers.length === 1 ? label : tail(i), position: position + i,
      // Readable on marking screens: this blank as [ ? ], the others as ___.
      prompt: passage.replace(/\{\{(\d+)\}\}/g, (_m, n) => (Number(n) === i + 1 ? "[ ? ]" : "___")).slice(0, 2000), qtype: "short", answer: alts[0] ?? "", alternatives: alts.slice(1), marks: each,
      unit: null, unit_required: false, tolerance: null, tolerance_pct: null, explanation: null, instructions: null, confidence: Math.min(0.97, conf),
      review_status: "ready", review_reason: null, source_page: page.page, source_text: source, manual_only: false, rubric: null, options: null, group,
    };
    if (!it.answer) flag(it, `Blank ${i + 1} has no answer.`);
    else typeBlank(it);
    if (box?.bank?.length) joinGroup(it, { ...group, kind: "bank" }), (it.group = group);
    return it;
  });
}

/** A gap-fill blank takes the same type a whole answer would: a number, a maths expression, or words. */
function typeBlank(it: ParsedItem) {
  const q = parseQuantity(it.answer);
  if (q) { it.qtype = "numeric"; it.answer = String(q.value); if (q.unit && q.unit !== "%") { it.unit = q.unit; it.unit_required = true; } }
  else if (looksMath(it.answer) && it.answer.split(/\s+/).length <= 8) it.qtype = "math";
}

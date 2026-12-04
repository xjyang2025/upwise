// Local, deterministic concept analysis of study material text.
// Every concept keeps the exact source snippet it came from, so generated questions are traceable.

export interface Definition { term: string; definition: string; source: string }
export interface Sequence { title: string; steps: string[]; source: string }
export interface Category { name: string; members: string[]; source: string }
export interface Fact { sentence: string; keywords: string[]; source: string }
export interface Analysis {
  definitions: Definition[]; sequences: Sequence[]; categories: Category[]; facts: Fact[];
  keywords: string[]; formulas: string[]; summary: string; objectives: string[]; wordCount: number; warnings: string[];
}

const STOP = new Set("a an the and or but if of to in on at by for with from as is are was were be been being this that these those it its into than then so such can could should would may might will shall do does did has have had not no yes we you they he she i our your their his her them us also which who whom what when where why how there here very more most less least many much some any each every other another same both all one two three first second third about over under between within without during before after above below up down out off again further once only own too just while because until".split(" "));

const clean = (s: string) => s.replace(/\s+/g, " ").replace(/^[\s•\-–*·▪●○]+/, "").trim();
const sentenceSplit = (t: string) => t.replace(/\n(?=[a-z])/g, " ").split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])|\n+/).map(clean).filter((s) => s.length > 0);
const wc = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
const isTermLike = (t: string) => wc(t) >= 1 && wc(t) <= 5 && t.length <= 48 && /^[\p{L}][\p{L}\p{N}' ()\-/]*$/u.test(t) && !STOP.has(t.toLowerCase());

export function analyse(text: string): Analysis {
  const warnings: string[] = [];
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const definitions: Definition[] = [];
  const seenTerms = new Set<string>();
  const addDef = (term: string, def: string, source: string) => {
    term = clean(term).replace(/[:\-–]+$/, "").trim();
    def = clean(def).replace(/^(is|are|means|refers to|is defined as|is called)\s+/i, "").replace(/\s*\.$/, "");
    const k = term.toLowerCase();
    if (!isTermLike(term) || wc(def) < 3 || wc(def) > 45 || seenTerms.has(k)) return;
    if (def.toLowerCase().includes(k) && wc(def) < 6) return; // circular
    seenTerms.add(k);
    definitions.push({ term, definition: /^[a-zA-Z](\s*[<>=≤≥+\-−*/^(]|\s*$)/.test(def) ? def : def.charAt(0).toUpperCase() + def.slice(1), source: clean(source) });
  };

  // 1) Glossary lines: "Term: definition" / "Term – definition"
  const firstLine = lines.find((l) => l.length > 0);
  for (const l of lines) {
    // A document title such as "Vocabulary — Daily routine" is a heading, not a definition.
    if (/^#/.test(l) || (l === firstLine && wc(l) <= 10 && !/[.!?]$/.test(l))) continue;
    const m = l.match(/^[•\-–*·▪●]?\s*([^:–—]{2,48}?)\s*(?::|\s[–—-]\s)\s*(.{8,})$/);
    if (m && !/^(note|example|e\.g|step \d|answer|question|q\d|\d+)$/i.test(m[1].trim())) addDef(m[1], m[2], l);
  }
  // 2) Sentences: "X is a/an/the ...", "X means ...", "X refers to ...", "X is defined as ..."
  const sentences = sentenceSplit(text);
  for (const s of sentences) {
    const m = s.match(/^(?:an?\s+|the\s+)?([\p{L}][\p{L}\p{N}' \-]{1,40}?)\s+(is defined as|refers to|means|is called|is an?|are|is the|is)\s+(.{10,})$/u);
    if (m && wc(m[1]) <= 4 && !/^(it|this|that|there|these|those|he|she|they|we|you|i|which|what|one|each)$/i.test(m[1])) {
      const verb = m[2].toLowerCase();
      if (verb === "is called") continue;
      if ((verb === "is" || verb === "are") && !/^(a|an|the|when|how|where|used|made|found|known|any|one|part|process|type)\b/i.test(m[3])) continue;
      addDef(m[1], (verb.startsWith("is a") || verb === "is the" ? verb.replace(/^is /, "") + " " : "") + m[3], s);
    }
    const c = s.match(/^(.{10,}?)\s+(?:is|are) (?:called|known as|termed)\s+(?:an?\s+|the\s+)?([\p{L}][\p{L}' \-]{1,40}?)\.?$/u);
    if (c) addDef(c[2], c[1], s);
  }

  // Sequences: runs of numbered/"Step n" lines, or ordinal words in sentences
  const sequences: Sequence[] = [];
  let run: string[] = [], runTitle = "", runSrc: string[] = [], prevHeading = "";
  const flush = () => { if (run.length >= 3) sequences.push({ title: runTitle || prevHeading || "Put the steps in order", steps: run.slice(0, 8), source: runSrc.join("\n") }); run = []; runSrc = []; runTitle = ""; };
  for (const l of lines) {
    const m = l.match(/^(?:step\s*)?(\d{1,2})[.):]\s+(.{4,140})$/i);
    if (m && Number(m[1]) === run.length + 1) { run.push(clean(m[2]).replace(/\.$/, "")); runSrc.push(l); }
    else { flush(); if (m && m[1] === "1") { run.push(clean(m[2]).replace(/\.$/, "")); runSrc.push(l); } else if (l && wc(l) <= 8 && !/[.!?]$/.test(l)) prevHeading = l.replace(/:$/, ""); }
    if (run.length === 1 && prevHeading) runTitle = prevHeading;
  }
  flush();

  // Categories: heading followed by ≥2 bullet items, at least two such groups in a row
  const categories: Category[] = [];
  let cat: Category | null = null;
  for (const l of lines) {
    const bullet = l.match(/^[•\-–*·▪●]\s*(.{2,60})$/);
    if (bullet && cat) { cat.members.push(clean(bullet[1]).replace(/[.;,]$/, "")); cat.source += "\n" + l; }
    else if (l && !bullet && wc(l) <= 6 && /:?$/.test(l) && !/[.!?]$/.test(l)) {
      if (cat && cat.members.length >= 2) categories.push(cat);
      cat = { name: l.replace(/:$/, "").trim(), members: [], source: l };
    } else if (l) { if (cat && cat.members.length >= 2) categories.push(cat); cat = null; }
  }
  if (cat && (cat as Category).members.length >= 2) categories.push(cat);

  // Keywords by frequency (multi-word terms from definitions first)
  const freq = new Map<string, number>();
  for (const w of text.toLowerCase().match(/\p{L}[\p{L}'\-]{3,}/gu) ?? []) if (!STOP.has(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
  const keywords = [...new Set([...definitions.map((d) => d.term), ...[...freq.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([w]) => w)])].slice(0, 40);

  // Facts: informative sentences containing a keyword
  const kwSet = keywords.map((k) => k.toLowerCase());
  const facts: Fact[] = [];
  for (const s of sentences) {
    const n = wc(s);
    if (n < 6 || n > 40 || /\?$/.test(s)) continue;
    const hits = kwSet.filter((k) => new RegExp(`\\b${esc(k)}\\b`, "i").test(s));
    if (hits.length) facts.push({ sentence: s.replace(/\s*$/, ""), keywords: hits, source: s });
  }

  const formulas = lines.filter((l) => /^[\p{L}\s]{1,30}=\s*[^=]{1,60}$/u.test(l) && /[a-zA-Z]/.test(l) && /[=×*/+\-^]/.test(l)).slice(0, 10);
  const objectives = definitions.slice(0, 4).map((d) => `Explain what ${d.term.toLowerCase()} means`).concat(sequences.slice(0, 2).map((s) => `Describe the stages of ${s.title.toLowerCase()}`));
  const words = wc(text);
  if (words < 60) warnings.push("The material is very short, so only a few questions can be made from it.");
  if (definitions.length < 3) warnings.push("Few clear definitions were found. Activities that need terms (flashcards, matching, crossword) may be limited — a glossary in \"Term: meaning\" form helps.");
  const summary = sentences.filter((s) => wc(s) >= 6).slice(0, 3).join(" ");
  return { definitions, sequences, categories, facts: facts.slice(0, 60), keywords, formulas, summary, objectives, wordCount: words, warnings };
}
export const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

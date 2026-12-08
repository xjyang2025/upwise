import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAnswerKey } from "../src/services/marking/keyParser.js";

const page = (text: string, method: any = "txt", confidence = 1) => [{ page: 1, text, confidence, method }];
const byLabel = (text: string, method?: any) => Object.fromEntries(parseAnswerKey(page(text, method)).items.map((i) => [i.label, i]));

test("\"or\" inside a word is never an alternative", () => {
  const k = byLabel("1. Groups to organise the class\n2. organic\n3. colour or color\n4. Explain how the writer uses tension or suspense to build interest across the whole passage [4]");
  assert.equal(k["1"].answer, "Groups to organise the class"); assert.deepEqual(k["1"].alternatives, []);
  assert.equal(k["2"].answer, "organic"); assert.deepEqual(k["2"].alternatives, []);
  assert.equal(k["3"].answer, "colour"); assert.deepEqual(k["3"].alternatives, ["color"]);
  assert.deepEqual(k["4"].alternatives, [], "long guidance keeps its \"or\"");
});

test("alternatives with | and spaced /", () => {
  const k = byLabel("1. don't understand / do not understand\n2. big | large | huge\n3. 60 km/h\n4. colour/color");
  assert.equal(k["1"].answer, "don't understand"); assert.deepEqual(k["1"].alternatives, ["do not understand"]);
  assert.equal(k["2"].answer, "big"); assert.deepEqual(k["2"].alternatives, ["large", "huge"]);
  assert.equal(k["3"].qtype, "numeric"); assert.deepEqual(k["3"].alternatives, []);
  assert.equal(k["4"].answer, "colour"); assert.deepEqual(k["4"].alternatives, ["color"]);
});

test("[n] at the end wins over marks in the text", () => {
  const k = byLabel("1. Names the background actions (2 marks); explains their effect on the mood (2 marks). [4]\n2. Paris [2]\n3. 12 cm (2 marks)\n4. Identifies the verb (1 mark) and the tense (1 mark)");
  assert.equal(k["1"].marks, 4); assert.match(k["1"].answer, /\(2 marks\)/, "guidance text is kept");
  assert.equal(k["2"].marks, 2); assert.equal(k["2"].answer, "Paris");
  assert.equal(k["3"].marks, 2);
  assert.equal(k["4"].marks, 2); assert.equal(k["4"].review_status, "needs_review");
});

test("typed or pasted text is never flagged as an unclear scan", () => {
  const k = byLabel("1. Why? Because it rains | it is raining\n2. Is it true? => Yes");
  for (const it of Object.values(k)) { assert.ok(!/scan|OCR/i.test(it.review_reason ?? ""), it.review_reason!); assert.ok(it.confidence >= 0.9); }
  const ocr = parseAnswerKey(page("1. x?¿ y", "ocr", 0.9)).items[0];
  assert.match(ocr.review_reason!, /unclear/);
});

test("numbering that restarts under headings is kept apart", () => {
  const text = "Task 2\n" + [1, 2, 3, 4, 5, 6, 7].map((n) => `${n}. word${"abcdefg"[n - 1]}`).join("\n") + "\nTask 3: Vocabulary\n" + [1, 2, 3, 4, 5, 6, 7].map((n) => `${n}. term${"abcdefg"[n - 1]}`).join("\n");
  const { items, notes } = parseAnswerKey(page(text));
  assert.equal(items.length, 14);
  assert.equal(items[0].label, "2.1"); assert.equal(items[7].label, "3.1"); assert.equal(items[13].answer, "termg");
  assert.ok(items.every((i) => !i.label.includes("#") && i.review_status === "ready"), JSON.stringify(items.map((i) => [i.label, i.review_reason])));
  assert.ok(!notes.some((n) => /jump/.test(n)));
  const parts = parseAnswerKey(page("Part A\n1. x\n2. y\nPart B\n1. z")).items.map((i) => i.label);
  assert.deepEqual(parts, ["A.1", "A.2", "B.1"]);
  const plain = parseAnswerKey(page("1. a\n2. b\n3. c\n1. d\n2. e")).items.map((i) => i.label);
  assert.deepEqual(plain, ["1.1", "1.2", "1.3", "2.1", "2.2"]);
});

test("questions can be pasted with their answers", () => {
  const k = byLabel([
    "1. What is the capital of France? => Paris [2]",
    "2. Which is a mammal? A) shark B) whale C) trout D) eel E) ray F) cod => B",
    "3. Pick the odd one out => C",
    "A) red", "B) blue", "C) cat",
    "4. I ___ (not understand) the question. => don't understand / do not understand",
    "5. Letter only => D",
  ].join("\n"));
  assert.equal(k["1"].prompt, "What is the capital of France?"); assert.equal(k["1"].answer, "Paris"); assert.equal(k["1"].marks, 2);
  assert.equal(k["2"].qtype, "mcq"); assert.equal(k["2"].answer, "B"); assert.equal(k["2"].options!.length, 6); assert.equal(k["2"].options![5].text, "cod"); assert.equal(k["2"].prompt, "Which is a mammal?");
  assert.equal(k["3"].qtype, "mcq"); assert.deepEqual(k["3"].options!.map((o) => o.text), ["red", "blue", "cat"]);
  assert.equal(k["4"].answer, "don't understand"); assert.deepEqual(k["4"].alternatives, ["do not understand"]);
  assert.equal(k["5"].qtype, "short", "no options given, so not multiple choice"); assert.equal(k["5"].answer, "D");
});

test("CSV / spreadsheet keys", () => {
  const csv = 'Number,Question,Answer,Marks,Also accept,Options\n1,"Capital of France, the city?",Paris,2,Paree,\n2,Which is a mammal?,B,1,,shark|whale|trout\n3,Open question,Any sensible reason,3,,';
  const { items } = parseAnswerKey(page(csv));
  assert.equal(items.length, 3);
  assert.equal(items[0].prompt, "Capital of France, the city?"); assert.equal(items[0].marks, 2); assert.deepEqual(items[0].alternatives, ["Paree"]);
  assert.equal(items[1].qtype, "mcq"); assert.equal(items[1].options!.length, 3);
  assert.equal(items[2].marks, 3);
});

test("spelling tolerance never turns one answer into another", async () => {
  const { markAnswer } = await import("../src/services/marking/engine.js");
  const base = { id: "i", label: "1", qtype: "short" as const, alternatives: [], marks: 1, unit: null, unit_required: false, tolerance: null, tolerance_pct: null, case_sensitive: false, accept_spelling: true, manual_only: false };
  // Short answers: no tolerance at all.
  assert.equal(markAnswer({ ...base, answer: "b" }, { text: "c", source: "typed" }).result, "incorrect");
  assert.equal(markAnswer({ ...base, answer: "cat" }, { text: "cot", source: "typed" }).result, "incorrect");
  // Clashing answers in the same key: a near-miss goes to the teacher instead of being accepted.
  assert.equal(markAnswer({ ...base, answer: "formal", siblings: ["normal"] }, { text: "formel", source: "typed" }).result, "uncertain");
  assert.equal(markAnswer({ ...base, answer: "formal", siblings: ["informal"] }, { text: "formel", source: "typed" }).result, "correct");
  assert.equal(markAnswer({ ...base, answer: "formal", siblings: ["informal"] }, { text: "informal", source: "typed" }).result, "incorrect");
  assert.equal(markAnswer({ ...base, answer: "photosynthesis" }, { text: "photosynthesys", source: "typed" }).result, "correct");
});

test("gap-fill passage: one question per blank, sharing the passage", () => {
  const k = byLabel("1. I {was walking|walked} (walk) home when it {started} (start) to rain. [2]\n2. She ___ (not like) tea and he ___ (prefer) coffee. => doesn't like; prefers");
  assert.equal(k["1a"].answer, "was walking"); assert.deepEqual(k["1a"].alternatives, ["walked"]);
  assert.equal(k["1b"].answer, "started"); assert.equal(k["1a"].marks, 1);
  assert.equal(k["1a"].group?.kind, "gapfill"); assert.equal(k["1a"].group, k["1b"].group);
  assert.equal(k["1a"].group?.passage, "I {{1}} (walk) home when it {{2}} (start) to rain.");
  assert.equal(k["1b"].prompt, "I ___ (walk) home when it [ ? ] (start) to rain.");
  assert.equal(k["2a"].answer, "doesn't like"); assert.equal(k["2b"].answer, "prefers");
});

test("word box and matching: the box is shared, answers must come from it", () => {
  const k = byLabel("Word box: went | saw | had\n1. Yesterday I ___ to the park. => went\n2. They ___ tired. => were\nEnd box\nMatch: 1-2 to a-b\na) a place to sleep  b) a place to cook\n3. bedroom => a\n4. kitchen => B\n5. Paris");
  assert.equal(k["1"].group?.kind, "bank"); assert.deepEqual(k["1"].group?.bank?.map((b) => b.text), ["went", "saw", "had"]);
  assert.equal(k["1"].answer, "went"); assert.equal(k["1"].review_status, "ready");
  assert.equal(k["2"].review_status, "needs_review", "an answer that isn't in the box is flagged");
  assert.equal(k["3"].group?.kind, "match"); assert.equal(k["3"].group?.title, "1-2 to a-b");
  assert.deepEqual(k["3"].group?.bank, [{ id: "a", text: "a place to sleep" }, { id: "b", text: "a place to cook" }]);
  assert.equal(k["4"].answer, "b");
  assert.equal(k["5"].review_status, "needs_review", "a non-letter answer inside a matching list is flagged");
});

test("a gap-fill line inside a word box uses the box", () => {
  const k = byLabel("Word box: went | had\n1. I {went} home and {had} dinner.");
  assert.equal(k["1a"].group?.kind, "gapfill"); assert.deepEqual(k["1a"].group?.bank?.map((b) => b.text), ["went", "had"]);
  assert.equal(k["1b"].answer, "had");
});

test("brackets inside maths never start a new question; only a number at the start of a line does", () => {
  const r = parseAnswerKey(page("1. Expand and simplify 5(2x − 3) − 3(4 − x) => 13x − 27\n2. Simplify 3(4 − x) + 2(x + 1) => 14 − x\n3. 3(x + 2) − 2(x − 1)\n=> x + 8\n4. B  5. C  6. A"));
  assert.deepEqual(r.items.map((i) => i.label), ["1", "2", "3", "4", "5", "6"]);
  assert.equal(r.items[2].answer, "x + 8"); assert.equal(r.items[2].prompt, "3(x + 2) − 2(x − 1)");
});

test("letters with numbers are algebra, not a number with a unit", () => {
  const k = byLabel("1. nth term of 4, 8, 12 => 4n\n2. => 12 cm\n3. Factorise x² + 5x + 6 => (x + 2)(x + 3)\n4. The nth term is {3n + 2} and the 10th is {32}\n5. => 4 N");
  assert.equal(k["1"].qtype, "math"); assert.equal(k["1"].answer, "4n");
  assert.equal(k["2"].qtype, "numeric"); assert.equal(k["2"].unit, "cm");
  assert.equal(k["3"].qtype, "math");
  assert.equal(k["4a"].qtype, "math", "a gap-fill blank gets the type its answer needs"); assert.equal(k["4b"].qtype, "numeric");
  assert.equal(k["5"].qtype, "numeric", "an SI unit written as its symbol is still a unit");
});

test("working on the same line goes to the working field", () => {
  const k = byLabel("1. Expand 5(2x − 3) − 3(4 − x) => 13x − 27 working: 10x − 15 − 12 + 3x");
  assert.equal(k["1"].answer, "13x − 27"); assert.equal(k["1"].explanation, "10x − 15 − 12 + 3x");
});

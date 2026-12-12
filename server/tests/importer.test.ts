import { test } from "node:test";
import assert from "node:assert/strict";
import { importQuestions, parseDelimited, adaptItem } from "../src/services/activities/importer.js";
import { scoreItem } from "../src/services/activities/play.js";

const TEXT = `1. What is the capital of France?
a) Berlin
b) Paris *
c) Madrid
d) Rome
Explanation: Paris has been the capital for centuries.

2. Which are prime numbers?
a) 2
b) 4
c) 7
Answer: A, C

3. The sun is a star.
Answer: True

4. Water boils at ___ °C at sea level.
Answer: 100 | one hundred

5. Name the process plants use to make food.
Answer: photosynthesis
Also accept: photo-synthesis`;

test("text format: every quiz kind, stars and answer letters", () => {
  const r = importQuestions("practice", TEXT);
  assert.deepEqual(r.errors, []);
  assert.equal(r.format, "text");
  assert.deepEqual(r.items.map((i) => i.kind), ["mcq", "mcq", "truefalse", "fill", "short"]);
  const [q1, q2, q3, q4, q5] = r.items;
  assert.equal(q1.prompt, "What is the capital of France?");
  assert.deepEqual(q1.options.map((o: any) => o.text), ["Berlin", "Paris", "Madrid", "Rome"]);
  assert.deepEqual(q1.correct, ["b"]);
  assert.equal(q1.explanation, "Paris has been the capital for centuries.");
  assert.deepEqual(q2.correct, ["a", "c"]); assert.equal(q2.multiple, true);
  assert.equal(q3.statement, "The sun is a star."); assert.equal(q3.answer, true);
  assert.equal(q4.text, "Water boils at ___ °C at sea level."); assert.deepEqual(q4.answers, ["100", "one hundred"]);
  assert.equal(q5.answer, "photosynthesis"); assert.deepEqual(q5.alternatives, ["photo-synthesis"]);
  // Imported items score like hand-written ones.
  assert.equal(scoreItem("mcq", q1, ["b"]).correct, true);
  assert.equal(scoreItem("fill", q4, ["One hundred"]).correct, true);
});

test("text format: numbered questions without blank lines, and multi-line questions", () => {
  const r = importQuestions("mcq", "1. First?\na) x\n*b) y\n2. Second\nline two?\na) p *\nb) q");
  assert.deepEqual(r.errors, []);
  assert.equal(r.items.length, 2);
  assert.equal(r.items[1].prompt, "Second\nline two?");
  assert.equal(r.items[0].kind, undefined, "single-type activities carry no kind");
  assert.deepEqual(r.items.map((i) => i.correct[0]), ["b", "a"]);
});

test("refuses unsafe questions instead of guessing", () => {
  const r = importQuestions("practice", "Q with no answer\na) one\nb) two\n\nEmpty option\na) one\nb)  \nAnswer: A\n\nBad letter\na) one\nb) two\nAnswer: E\n\nShort with no answer\n\nGap\nAnswer: x\nType: fill\n\nOK?\na) yes *\nb) no");
  assert.equal(r.items.length, 1);
  assert.equal(r.errors.length, 5);
  assert.match(r.errors[0].message, /no correct answer/);
  assert.match(r.errors[0].at, /Question 1 \(line 1\)/);
  assert.match(r.errors.map((e) => e.message).join(" "), /two options|empty option/);
  assert.match(r.errors[2].message, /doesn't match any option/);
  assert.match(r.errors[3].message, /no answer/);
  assert.match(r.errors[4].message, /___/);
});

test("a kind the activity can't hold is reported, not silently converted", () => {
  const r = importQuestions("mcq", "Capital of Spain?\nAnswer: Madrid");
  assert.equal(r.items.length, 0);
  assert.match(r.errors[0].message, /two options/);
  assert.match(importQuestions("practice", "Order these\nType: ordering\nAnswer: x").errors[0].message, /unknown type/);
  // In a short-answer set, "Answer: true" stays a short answer.
  assert.equal(importQuestions("short", "Is it raining?\nAnswer: true").items[0].answer, "true");
});

test("CSV with quotes, commas and an answer column", () => {
  const csv = `question,a,b,c,d,answer,explanation
"Which is a mammal, not a fish?",Shark,Whale,Trout,Salmon,B,"Whales breathe air."
The Earth is flat.,,,,,False,
Plants need ___ to photosynthesise.,,,,,light|sunlight,
"Say ""hello"" in French",,,,,bonjour,`;
  const r = importQuestions("practice", csv);
  assert.deepEqual(r.errors, []);
  assert.equal(r.format, "table");
  assert.deepEqual(r.items.map((i) => i.kind), ["mcq", "truefalse", "fill", "short"]);
  assert.equal(r.items[0].prompt, "Which is a mammal, not a fish?");
  assert.deepEqual(r.items[0].correct, ["b"]);
  assert.equal(r.items[3].prompt, 'Say "hello" in French');
});

test("tab-separated cells pasted from a spreadsheet, and semicolon CSV", () => {
  const tsv = "Question\tOption A\tOption B\tCorrect answer\n2 + 2?\t3\t4\t4\n";
  const r = importQuestions("mcq", tsv);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.items[0].correct, ["b"], "answer given as the option text");
  assert.deepEqual(parseDelimited("a;b;c\n1;\"2;x\";3"), [["a", "b", "c"], ["1", "2;x", "3"]]);
  const bad = importQuestions("mcq", "foo;bar\nx;y", "csv");
  assert.equal(bad.items.length, 0);
  assert.match(bad.errors[0].message, /header/);
});

test("flashcards and crosswords from term | meaning lines or a two-column table", () => {
  const f = importQuestions("flashcards", "Osmosis | water moving through a membrane\nDiffusion: spreading out of particles\nMitosis - cell division");
  assert.deepEqual(f.errors, []);
  assert.deepEqual(f.items.map((i) => i.front), ["Osmosis", "Diffusion", "Mitosis"]);
  const c = importQuestions("crossword", "clue,answer\nA green pigment,chlorophyll");
  assert.deepEqual(c.items.map((i) => [i.answer, i.clue]), [["chlorophyll", "A green pigment"]]);
  assert.equal(importQuestions("ordering", "x").errors.length, 1);
});

test("copying items between activity types", () => {
  const mcq = { id: "q1", prompt: "?", options: [{ id: "a", text: "x" }, { id: "b", text: "y" }], correct: ["a"] };
  const toPractice = adaptItem("mcq", "practice", mcq);
  assert.equal(toPractice.item.kind, "mcq"); assert.notEqual(toPractice.item.id, "q1");
  assert.equal(adaptItem("practice", "mcq", { ...mcq, kind: "mcq" }).item.kind, undefined);
  assert.equal(adaptItem("practice", "mcq", { id: "q2", kind: "short", prompt: "?", answer: "x" }).item, undefined);
  assert.equal(adaptItem("crossword", "crossword", { id: "c", answer: "AB", clue: "c", row: 1, col: 2, number: 1, dir: "across" }).item.row, undefined);
});

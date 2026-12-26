import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAnswerKey } from "../src/services/marking/keyParser.js";
import { markAnswer, isAutoFinal, type KeyItem } from "../src/services/marking/engine.js";
import { scoreItem } from "../src/services/activities/play.js";
import { mathEquivalent } from "../src/services/marking/math.js";
import { readStudentAnswers } from "../src/services/marking/studentAnswers.js";

const page = (text: string, method: any = "text", confidence = 1) => [{ page: 1, text, confidence, method }];
const item = (p: Partial<KeyItem>): KeyItem => ({ id: "i", label: "1", qtype: "short", answer: "", alternatives: [], marks: 1, unit: null, unit_required: false, tolerance: null, tolerance_pct: null, case_sensitive: false, accept_spelling: true, manual_only: false, ...p });

test("parses a typical answer key", () => {
  const { items } = parseAnswerKey(page("Answer key - Worksheet 3\n1. B\n2. x = 4\n3. 12 cm² (2 marks)\n4. True\n5. photosynthesis (accept photo-synthesis)\nQ6) 3.5 ± 0.1 kg\n7(a) Paris\n(b) Lyon / Lyons"));
  const by = Object.fromEntries(items.map((i) => [i.label, i]));
  assert.equal(by["1"].qtype, "short"); assert.equal(by["1"].answer, "B");
  assert.equal(by["2"].qtype, "math");
  assert.equal(by["3"].qtype, "numeric"); assert.equal(by["3"].unit, "cm^2"); assert.equal(by["3"].marks, 2);
  assert.equal(by["4"].qtype, "truefalse");
  assert.deepEqual(by["5"].alternatives, ["photo-synthesis"]);
  assert.equal(by["6"].tolerance, 0.1); assert.equal(by["6"].unit, "kg");
  assert.equal(by["7a"].answer, "Paris"); assert.equal(by["7b"].answer, "Lyon"); assert.deepEqual(by["7b"].alternatives, ["Lyons"]);
  assert.ok(items.every((i) => i.review_status === "ready"), JSON.stringify(items.filter((i) => i.review_status !== "ready")));
});

test("flags OCR-mangled units and low confidence", () => {
  const { items } = parseAnswerKey([{ page: 1, text: "3.12 cm? (2 marks)\n4. True", confidence: 0.92, method: "ocr", lines: [{ text: "3.12 cm? (2 marks)", confidence: 0.9 }, { text: "4. True", confidence: 0.6 }] } as any]);
  assert.equal(items[0].review_status, "needs_review");
  assert.match(items[0].review_reason!, /unit/);
  assert.equal(items[1].review_status, "needs_review");
});

test("multiple answers on one line and numbering gaps", () => {
  const { items, notes } = parseAnswerKey(page("1. A   2. C   3. D\n5. B"));
  assert.deepEqual(items.map((i) => i.answer), ["A", "C", "D", "B"]);
  assert.ok(notes.some((n) => /3 to 5/.test(n)));
});

test("subjective answers are flagged for manual marking", () => {
  const { items } = parseAnswerKey(page("8. Any reasonable explanation that mentions the light-dependent reactions and chlorophyll [4]"));
  assert.equal(items[0].qtype, "subjective"); assert.equal(items[0].marks, 4); assert.equal(items[0].manual_only, true);
});

test("mcq marking handles formats", () => {
  const it = item({ qtype: "mcq", answer: "B" });
  for (const a of ["B", "b", "(b)", "Option B", "B) photosynthesis"]) assert.equal(markAnswer(it, { text: a, source: "typed" }).result, "correct", a);
  assert.equal(markAnswer(it, { text: "C", source: "typed" }).result, "incorrect");
  assert.equal(markAnswer(it, { text: "B or C", source: "typed" }).result, "uncertain");
  assert.equal(markAnswer(it, { text: "", source: "typed" }).result, "blank");
});

test("numeric with units and tolerance", () => {
  const it = item({ qtype: "numeric", answer: "12", unit: "cm^2", unit_required: true, marks: 2 });
  assert.equal(markAnswer(it, { text: "12 cm²", source: "typed" }).result, "correct");
  assert.equal(markAnswer(it, { text: "12cm2", source: "typed" }).result, "correct");
  assert.equal(markAnswer(it, { text: "12 sq cm", source: "typed" }).result, "correct");
  const p = markAnswer(it, { text: "12", source: "typed" });
  assert.equal(p.result, "partial"); assert.equal(p.marks, 1);
  assert.equal(markAnswer(it, { text: "0.0012 m^2", source: "typed" }).result, "uncertain");
  assert.equal(markAnswer(it, { text: "14 cm²", source: "typed" }).result, "incorrect");
  const t = item({ qtype: "numeric", answer: "3.5", tolerance: 0.1 });
  assert.equal(markAnswer(t, { text: "3.58", source: "typed" }).result, "correct");
  assert.equal(markAnswer(t, { text: "3.7", source: "typed" }).result, "incorrect");
  assert.equal(markAnswer(item({ qtype: "numeric", answer: "0.75" }), { text: "3/4", source: "typed" }).result, "correct");
  assert.equal(markAnswer(item({ qtype: "numeric", answer: "1250" }), { text: "1,250", source: "typed" }).result, "correct");
});

test("math equivalence", () => {
  assert.ok(mathEquivalent("x = 4", "4").equal);
  assert.ok(mathEquivalent("x = 4", "x=4").equal);
  assert.ok(mathEquivalent("2(x+1)", "2x + 2").equal);
  assert.ok(mathEquivalent("x^2 - 1", "(x-1)(x+1)").equal);
  assert.ok(mathEquivalent("1/2", "0.5").equal);
  assert.ok(!mathEquivalent("2x+2", "2x+1").equal);
  assert.ok(mathEquivalent("y = 2x + 1", "2x - y + 1 = 0").equal);
  assert.equal(markAnswer(item({ qtype: "math", answer: "x = 4" }), { text: "x = 5", source: "typed" }).result, "incorrect");
  assert.equal(markAnswer(item({ qtype: "math", answer: "x = 4" }), { text: "x = ???", source: "typed" }).result, "uncertain");
});

test("short text: case, spelling, alternatives, wording", () => {
  const it = item({ answer: "photosynthesis", alternatives: ["photo-synthesis"] });
  assert.equal(markAnswer(it, { text: "Photosynthesis", source: "typed" }).result, "correct");
  assert.equal(markAnswer(it, { text: "photosynthesys", source: "typed" }).result, "correct");
  assert.equal(markAnswer({ ...it, accept_spelling: false }, { text: "photosynthesys", source: "typed" }).result, "uncertain");
  assert.equal(markAnswer(it, { text: "respiration", source: "typed" }).result, "incorrect");
  assert.equal(markAnswer(it, { text: "it is photosynthesis", source: "typed" }).result, "uncertain");
  assert.equal(markAnswer(it, { text: "the process where plants use light to make glucose from carbon dioxide", source: "typed" }).result, "uncertain");
  assert.equal(markAnswer(item({ answer: "Paris" }), { text: "the Paris", source: "typed" }).result, "correct");
});

test("never auto-finalise unreadable or subjective answers", () => {
  const it = item({ qtype: "mcq", answer: "B" });
  const v = markAnswer(it, { text: "B", source: "ocr", readConfidence: 0.5 });
  assert.equal(v.result, "uncertain"); assert.ok(!isAutoFinal(v));
  assert.ok(!isAutoFinal(markAnswer(item({ qtype: "subjective" }), { text: "anything", source: "typed" })));
  assert.equal(markAnswer(it, { text: "", source: "document", found: false }).result, "uncertain");
  assert.ok(isAutoFinal(markAnswer(it, { text: "B", source: "typed" })));
});

test("reads labelled student answers", () => {
  const m = readStudentAnswers(page("Name: Mei\n1) b\n2. x=4\n3 (a) 12 cm2\n(b) Lyon\n4. Plants make food\nusing light"));
  assert.equal(m.get("1")!.text, "b"); assert.equal(m.get("3a")!.text, "12 cm2"); assert.equal(m.get("3b")!.text, "Lyon");
  assert.equal(m.get("4")!.text, "Plants make food\nusing light");
});

test("spacing and symbol variants are not marked wrong; rewritten inequalities go to review", () => {
  const it = item({ answer: "-1 < x < 4", marks: 2 });
  assert.equal(markAnswer(it, { text: "-1<x<4", source: "typed" }).result, "correct");
  assert.equal(markAnswer(it, { text: "−1 < x < 4", source: "typed" }).result, "correct");
  assert.equal(markAnswer(item({ answer: "x <= 3" }), { text: "x≤3", source: "typed" }).result, "correct");
  assert.equal(markAnswer(it, { text: "x > -1 and x < 4", source: "typed" }).result, "uncertain");
  const worded = markAnswer(it, { text: "x between -1 and 4", source: "typed" });
  assert.equal(worded.result, "uncertain"); assert.ok(!isAutoFinal(worded));
  assert.equal(markAnswer(it, { text: "x = 7", source: "typed" }).result !== "correct", true);
  assert.equal(markAnswer(item({ answer: "Paris" }), { text: "London", source: "typed" }).result, "incorrect");
});

test("maths answers: any equivalent form, but a different form goes to the teacher", () => {
  const it = (answer: string, qtype: any = "math"): KeyItem => ({ id: "1", label: "1", qtype, answer, alternatives: [], marks: 1, unit: null, unit_required: false, tolerance: null, tolerance_pct: null, case_sensitive: false, accept_spelling: true, manual_only: false });
  const r = (a: string, g: string, q?: any) => markAnswer(it(a, q), { text: g, source: "typed" }).result;
  assert.equal(r("13x − 27", "13x-27"), "correct");
  assert.equal(r("13x − 27", "-27 + 13x"), "correct");
  assert.equal(r("x² + 1", "x^2+1"), "correct");
  assert.equal(r("½x", "x/2"), "correct");
  assert.equal(r("(x + 2)(x + 3)", "(x+3)(x+2)"), "correct");
  assert.equal(r("(x + 2)(x + 3)", "x²+5x+6"), "uncertain", "expanded where factorised was expected");
  assert.equal(r("13x − 27", "10x − 15 − 12 + 3x"), "uncertain", "not simplified");
  assert.equal(r("4n", "4n+1"), "incorrect");
  assert.equal(r("13x − 27", "-27+13x", "short"), "correct", "algebra typed as a short answer is still compared as algebra");
});

test("French: a wrong verb form is wrong, and œ may be typed as oe", () => {
  const fill = (answer: string, given: string, prompt: string) => scoreItem("fill", { id: "f", text: prompt, answers: [answer] }, [given]);
  assert.equal(fill("manges", "manger", "Il faut que tu ___ des légumes.").correct, false);
  assert.equal(fill("manges", "mange", "Il faut que tu ___ des légumes.").correct, false);
  assert.equal(fill("petite", "petit", "La maison est ___ à côté.").correct, false);
  const short = (answer: string, given: string, prompt: string) => scoreItem("short", { id: "s", prompt, answer }, given);
  assert.equal(short("il faut que tu manges", "il faut que tu manger", "Traduisez : you must eat").correct, false);
  for (const [want, got] of [["œufs", "oeufs"], ["des œufs", "des oeufs"], ["oeufs", "œufs"], ["cœur", "coeur"], ["sœur", "SOEUR"]]) assert.equal(short(want, got, "Écrivez le mot.").correct, true, got);
  assert.equal(short("photosynthesis", "photosynthesys", "How do plants make food?").correct, true, "a plain spelling slip outside language work is still accepted");
});

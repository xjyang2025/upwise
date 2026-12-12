// Teacher feedback on setting homework: pasted maths, answer types, duplicate options and reusing questions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { answerType, parseAnswerKey } from "../src/services/marking/keyParser.js";
import { checkedType } from "../src/services/marking/service.js";
import { contentProblems, sameOptions } from "../src/services/activities/validate.js";
import { activityToKeyItems, keyToActivityItems } from "../src/services/activities/convert.js";

const read = (text: string) => parseAnswerKey([{ page: 1, text, confidence: 1, method: "txt" } as any]).items;

test("a number ending a sum or a bracket in a question isn't the next question number", () => {
  const items = read("3. If x = 4. Find 2x\n=> 8\n4) Expand 2(x + 5) twice\n=> 4x + 20");
  assert.deepEqual(items.map((i) => i.label), ["3", "4"]);
  assert.equal(items[0].prompt, "If x = 4. Find 2x"); assert.equal(items[0].answer, "8");
  assert.equal(items[1].prompt, "Expand 2(x + 5) twice"); assert.equal(items[1].answer, "4x + 20");
});

test("several answers on one line still split, around values in them", () => {
  const items = read("1. x = 4. 2. y = 5. 3. 7\n4. B  5. C");
  assert.deepEqual(items.map((i) => [i.label, i.answer]), [["1", "x = 4."], ["2", "y = 5."], ["3", "7"], ["4", "B"], ["5", "C"]]);
});

test("a question that carries on to the next line keeps its brackets", () => {
  const [q] = read("5. Work out the value when\n(2x + 5) => 13");
  assert.equal(q.prompt, "Work out the value when (2x + 5)"); assert.equal(q.answer, "13"); assert.equal(q.explanation, null);
});

test("algebra is never typed as a number", () => {
  for (const a of ["4n", "3x", "x = 4", "2(x + 5)"]) assert.equal(answerType(a), "math", a);
  for (const a of ["12", "12 cm", "0.75"]) assert.equal(answerType(a), "numeric", a);
  assert.equal(checkedType("numeric", "4n"), "math");
  assert.equal(checkedType("numeric", "Paris"), "short");
  assert.equal(checkedType("numeric", "12"), "numeric");
  assert.equal(checkedType("short", "4n"), "short", "a type the teacher or reader chose on purpose stays");
});

test("duplicate options are named, and capitals make options different", () => {
  assert.deepEqual(sameOptions([{ text: "RE-cord" }, { text: "re-CORD" }, { text: "record" }]), []);
  assert.deepEqual(sameOptions([{ text: "cat" }, { text: "dog" }, { text: " cat " }]), [["A", "C"]]);
  const c = { items: [{ kind: "mcq", prompt: "Stress?", options: [{ id: "a", text: "go" }, { id: "b", text: "go" }], correct: ["a"] }] };
  assert.deepEqual(contentProblems("practice", c), ["Question 1: options A and B are the same."]);
});

test("an answer key becomes a practice activity, and says what it left out", () => {
  const key = [
    { label: "1", qtype: "mcq", prompt: "Which is a mammal?", options: [{ id: "A", text: "shark" }, { id: "B", text: "whale" }], answer: "B", alternatives: [] },
    { label: "2", qtype: "math", prompt: "Simplify n + n + n + n", answer: "4n", alternatives: [] },
    { label: "3", qtype: "truefalse", prompt: "The sun is a star.", answer: "True", alternatives: [] },
    { label: "4", qtype: "short", prompt: "I ___ (go) yesterday.", answer: "went", alternatives: [] },
    { label: "5", qtype: "numeric", prompt: "Perimeter?", answer: "12", unit: "cm", unit_required: false, alternatives: [] },
    { label: "6", qtype: "subjective", prompt: "Explain why.", answer: "", manual_only: true, alternatives: [] },
    { label: "7", qtype: "short", prompt: null, answer: "Paris", alternatives: [] },
  ];
  const r = keyToActivityItems(key);
  assert.deepEqual(r.items.map((i) => i.kind), ["mcq", "short", "truefalse", "fill", "short"]);
  assert.deepEqual(r.items[0].correct, ["b"]);
  assert.equal(r.items[1].answer, "4n");
  assert.equal(r.items[2].answer, true);
  assert.deepEqual(r.items[3].answers, ["went"]);
  assert.equal(r.items[4].answer, "12 cm"); assert.deepEqual(r.items[4].alternatives, ["12"]);
  assert.deepEqual(r.skipped.map((s) => s.label), ["6", "7"]);
  assert.deepEqual(contentProblems("practice", { items: r.items }), [], "the activity can be saved as it is");
});

test("a practice activity becomes an answer key with the right types", () => {
  const r = activityToKeyItems("practice", [
    { kind: "mcq", prompt: "Pick", options: [{ id: "a", text: "x" }, { id: "b", text: "y" }], correct: ["b"] },
    { kind: "short", prompt: "Simplify", answer: "4n", alternatives: [] },
    { kind: "fill", text: "Capital: ___", answers: ["Paris"] },
    { kind: "truefalse", statement: "2 > 1", answer: true },
  ])!;
  assert.deepEqual(r.items.map((i) => [i.label, i.qtype, i.answer]), [["1", "mcq", "B"], ["2", "math", "4n"], ["3", "short", "Paris"], ["4", "truefalse", "True"]]);
  assert.equal(activityToKeyItems("crossword", []), null);
});

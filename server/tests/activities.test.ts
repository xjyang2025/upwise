import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { analyse } from "../src/services/activities/concepts.js";
import { generateLocal, ACTIVITY_TYPES, GenerationError } from "../src/services/activities/generate.js";
import { scoreAttempt, studentView, decodeAnswers } from "../src/services/activities/play.js";

const text = fs.readFileSync(new URL("./fixtures/photosynthesis.txt", import.meta.url), "utf8");

test("analysis finds definitions, sequence and categories from the material", () => {
  const a = analyse(text);
  const terms = a.definitions.map((d) => d.term.toLowerCase());
  for (const t of ["chlorophyll", "chloroplast", "stomata", "xylem", "phloem", "photosynthesis"]) assert.ok(terms.includes(t), `missing ${t}: ${terms}`);
  assert.equal(a.sequences[0].steps.length, 5);
  assert.deepEqual(a.categories.map((c) => c.name), ["Inputs", "Outputs"]);
  for (const d of a.definitions) assert.ok(text.includes(d.source.slice(0, 20)), "source must come from the text");
});

test("every activity type generates and scores", () => {
  const a = analyse(text);
  for (const type of ACTIVITY_TYPES) {
    const g = generateLocal(a, { type, count: 6, difficulty: "medium", engine: "local" });
    assert.ok(g.content.items.length > 0, type);
    const view = studentView(type, g.content, "s1");
    assert.ok(!JSON.stringify(view).includes('"correct"'), `${type} view leaks answers`);
  }
});

test("perfect answers score full marks; empty scores zero", () => {
  const a = analyse(text);
  const mcq = generateLocal(a, { type: "mcq", count: 5, difficulty: "medium", engine: "local" }).content;
  const perfect = Object.fromEntries(mcq.items.map((i: any) => [i.id, i.correct]));
  assert.equal(scoreAttempt("mcq", mcq, perfect).score, mcq.items.length);
  assert.equal(scoreAttempt("mcq", mcq, {}).score, 0);
  const cw = generateLocal(a, { type: "crossword", count: 8, difficulty: "medium", engine: "local" }).content;
  assert.ok(cw.items.length >= 3);
  const cwAns = Object.fromEntries(cw.items.map((e: any) => [e.id, e.answer.toLowerCase()]));
  assert.equal(scoreAttempt("crossword", cw, cwAns).score, cw.items.length);
  // crossword grid consistency: crossing cells agree
  const cells = new Map<string, string>();
  for (const e of cw.items) for (let k = 0; k < e.answer.length; k++) {
    const key = e.dir === "across" ? `${e.row},${e.col + k}` : `${e.row + k},${e.col}`;
    const ch = e.answer.toUpperCase().replace(/[^A-Z]/g, "")[k];
    if (cells.has(key)) assert.equal(cells.get(key), ch); else cells.set(key, ch);
  }
  const ws = generateLocal(a, { type: "wordsearch", count: 8, difficulty: "hard", engine: "local" }).content;
  const found = Object.fromEntries(ws.items.map((w: any) => [w.word, Array.from({ length: w.word.length }, (_, k) => [w.row + w.dr * k, w.col + w.dc * k])]));
  assert.equal(scoreAttempt("wordsearch", ws, { found }).score, ws.items.length);
  const ord = generateLocal(a, { type: "ordering", count: 1, difficulty: "medium", engine: "local" }).content;
  const it = ord.items[0];
  assert.equal(scoreAttempt("ordering", ord, { [it.id]: it.steps.map((_: any, k: number) => `${it.id}_${k}`) }).score, 1);
});

test("matching and ordering views don't reveal answers through ids; tokens decode for scoring", () => {
  const a = analyse(text);
  const m = generateLocal(a, { type: "matching", count: 5, difficulty: "medium", engine: "local" }).content;
  const mv = studentView("matching", m, "att1");
  const leftIds = new Set(mv.left.map((l: any) => l.id));
  assert.ok(mv.right.every((r: any) => !leftIds.has(r.id)), "right ids must not equal left ids");
  // the student picks the right card whose text matches
  const pairs = Object.fromEntries(m.items.map((i: any) => [i.id, mv.right.find((r: any) => r.text === i.right).id]));
  assert.equal(scoreAttempt("matching", m, decodeAnswers("matching", m, { pairs }, "att1")).score, m.items.length);
  assert.equal(scoreAttempt("matching", m, decodeAnswers("matching", m, { pairs }, "other-attempt")).score, 0, "tokens are per attempt");
  const o = generateLocal(a, { type: "ordering", count: 1, difficulty: "medium", engine: "local" }).content;
  const ov = studentView("ordering", o, "att2");
  const it = o.items[0];
  assert.ok(ov.items[0].steps.every((s: any) => !s.id.startsWith(it.id)), "step ids must not encode position");
  const order = it.steps.map((t: string) => ov.items[0].steps.find((s: any) => s.text === t).id);
  assert.equal(scoreAttempt("ordering", o, decodeAnswers("ordering", o, { [it.id]: order }, "att2")).score, 1);
});

test("insufficient material produces a clear error, not invented content", () => {
  const a = analyse("Plants are green. They grow.");
  assert.throws(() => generateLocal(a, { type: "crossword", count: 5, difficulty: "medium", engine: "local" }), GenerationError);
});

test("a document title line is not treated as a definition", () => {
  const a = analyse("Vocabulaire — La routine quotidienne\n\nse réveiller: to wake up in the morning\nse lever: to get out of bed\nse doucher: to have a shower\n");
  const terms = a.definitions.map((d) => d.term.toLowerCase());
  assert.ok(!terms.includes("vocabulaire"));
  assert.ok(terms.includes("se réveiller") && terms.includes("se lever"));
});

import { contentProblems, isMulti } from "../src/services/activities/validate.js";
import { scoreItem } from "../src/services/activities/play.js";

const mcq = (o: any = {}) => ({ id: "q1", prompt: "Capital of France?", options: [{ id: "a", text: "Paris" }, { id: "b", text: "Rome" }, { id: "c", text: "Oslo" }, { id: "d", text: "Bern" }], correct: ["a"], multi: false, ...o });

test("multiple choice: refuses no answer, blank options and extra ticks on single-answer questions", () => {
  assert.deepEqual(contentProblems("mcq", { items: [mcq()] }), []);
  assert.match(contentProblems("mcq", { items: [mcq({ correct: [] })] })[0], /Question 1: no correct answer/);
  assert.match(contentProblems("mcq", { items: [mcq({ options: [{ id: "a", text: "Paris" }, { id: "b", text: "  " }] })] }).join(), /option b is empty/);
  assert.match(contentProblems("mcq", { items: [mcq({ correct: ["a", "b"] })] }).join(), /2 answers are ticked/);
  assert.deepEqual(contentProblems("mcq", { items: [mcq({ correct: ["a", "b"], multi: true })] }), []);
  assert.match(contentProblems("mcq", { items: [mcq({ prompt: "" })] }).join(), /question is empty/);
  // Mixed practice tests are numbered the way the teacher sees them.
  assert.match(contentProblems("practice", { items: [{ kind: "truefalse", id: "t", statement: "Sky is blue", answer: true }, { kind: "mcq", ...mcq({ correct: [] }) }] })[0], /^Question 2:/);
});

test("older questions without the multiple-answers flag keep working", () => {
  assert.equal(isMulti({ correct: ["a", "b"] }), true);
  assert.equal(isMulti({ correct: ["a"] }), false);
  assert.equal(isMulti({ correct: ["a"], multi: true }), true);
  assert.deepEqual(contentProblems("mcq", { items: [mcq({ multi: undefined, correct: ["a", "b"] })] }), []);
  const v = studentView("mcq", { items: [mcq({ multi: true })] }, "s");
  assert.equal(v.items[0].multi, true);
});

test("blank lines in accepted answers are dropped before saving", () => {
  const c = { items: [{ id: "f", text: "I like ___.", answers: ["bananas", "", "  "] }] };
  assert.deepEqual(contentProblems("fill", c), []);
  assert.deepEqual(c.items[0].answers, ["bananas"]);
  assert.match(contentProblems("fill", { items: [{ id: "f", text: "I like ___.", answers: ["", " "] }] }).join(), /accepted answer/);
});

test("fill in the blank ignores capitals and extra spaces", () => {
  const item = { id: "f", text: "I like ___.", answers: ["bananas"] };
  for (const a of ["Bananas", "BANANAS", "  bananas  ", "bananas "]) assert.equal(scoreItem("fill", item, [a]).correct, true, a);
  const two = { id: "g", text: "___ is the capital of ___.", answers: ["Paris", "France"] };
  assert.equal(scoreItem("fill", two, [" paris", "FRANCE  "]).score, 1);
  assert.equal(scoreItem("fill", item, ["apples"]).correct, false);
});

import { normaliseSections, lockedItemIds, sectionMeta, scoreSection, passPctOf } from "../src/services/activities/sections.js";

test("levels: items are grouped, gated by the pass mark, and scored per level", () => {
  let n = 0; const mk = () => `s${++n}`;
  const q = (id: string, section?: string) => ({ id, kind: "truefalse", statement: id, answer: true, ...(section ? { section } : {}) });
  const content = normaliseSections("practice", {
    items: [q("a", "L2"), q("b", "L1"), q("c"), q("d", "L2")],
    sections: [{ id: "L1", title: "Level 1", difficulty: "easy" }, { id: "L2", title: " Level 2 ", difficulty: "hard" }], passPct: "75",
  }, mk);
  assert.deepEqual(content.items.map((i: any) => `${i.id}:${i.section}`), ["b:L1", "c:L1", "a:L2", "d:L2"], "unassigned go to the first level; stored level by level");
  assert.equal(content.sections[1].title, "Level 2");
  assert.equal(passPctOf("practice", content), 75);
  assert.deepEqual([...lockedItemIds("practice", content, [])], ["a", "d"]);
  assert.deepEqual([...lockedItemIds("practice", content, ["L1"])], []);
  assert.deepEqual(sectionMeta("practice", content, []).map((s) => [s.id, s.count, s.locked]), [["L1", 2, false], ["L2", 2, true]]);
  assert.equal(scoreSection("practice", content, "L1", { b: true, c: false }).pct, 50);
  assert.equal(scoreSection("practice", content, "L1", { b: true, c: true }).pct, 100);
  // No pass mark: everything open.
  assert.equal(lockedItemIds("practice", { ...content, passPct: null }, []).size, 0);
  // Removing levels strips them; empty levels and unsupported types are refused.
  const plain = normaliseSections("practice", { ...content, sections: null }, mk);
  assert.ok(!("sections" in plain) && plain.items.every((i: any) => !("section" in i)));
  assert.throws(() => normaliseSections("practice", { items: [q("x", "L1")], sections: [{ id: "L1", title: "One" }, { id: "L2", title: "Two" }] }, mk), /no questions/);
  assert.throws(() => normaliseSections("crossword", { items: [], sections: [{ title: "One" }] }, mk), /Only question activities/);
  assert.throws(() => normaliseSections("practice", { items: [q("x")], sections: [{ title: "One" }], passPct: 150 }, mk), /between 1 and 100/);
});

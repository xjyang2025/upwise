// Sections (levels) inside a question activity, and the optional pass mark that unlocks the next one.
// content.sections = [{ id, title, difficulty }]; each item carries `section` (a section id);
// content.passPct = null (every level open) or 1–100 (score at least this on a level to open the next).
// Progress within an attempt is the list of passed section ids, kept by the route in the attempt's answers.
import { scoreAttempt } from "./play.js";

export const SECTION_TYPES = new Set(["practice", "mcq", "truefalse", "fill", "short"]);
export type Difficulty = "easy" | "medium" | "hard";
export interface Section { id: string; title: string; difficulty: Difficulty | null }

/** The sections an activity uses, or [] when it has none (or its type can't have them). */
export function sectionsOf(type: string, content: any): Section[] {
  if (!SECTION_TYPES.has(type) || !Array.isArray(content?.sections)) return [];
  return content.sections;
}
export const passPctOf = (type: string, content: any): number | null =>
  sectionsOf(type, content).length > 1 && typeof content.passPct === "number" ? content.passPct : null;

/** Check and tidy the sections the teacher saved. Throws a readable message on bad input. */
export function normaliseSections(type: string, content: any, makeId: () => string): any {
  const raw = content.sections;
  if (raw === undefined || raw === null || (Array.isArray(raw) && !raw.length)) {
    const { sections: _s, passPct: _p, ...rest } = content;
    return { ...rest, items: content.items.map(({ section: _x, ...i }: any) => i) };
  }
  if (!SECTION_TYPES.has(type)) throw new Error("Only question activities (multiple choice, fill in the blank, true or false, short answer and mini tests) can have levels.");
  if (!Array.isArray(raw) || raw.length > 10) throw new Error("Use up to 10 levels.");
  const seen = new Set<string>();
  const sections: Section[] = raw.map((s: any, n: number) => {
    const title = String(s?.title ?? "").trim().slice(0, 80);
    if (!title) throw new Error(`Level ${n + 1} needs a name.`);
    let id = typeof s.id === "string" && s.id ? s.id : makeId();
    if (seen.has(id)) id = makeId();
    seen.add(id);
    const d = ["easy", "medium", "hard"].includes(s.difficulty) ? s.difficulty : null;
    return { id, title, difficulty: d };
  });
  let passPct: number | null = null;
  if (content.passPct !== undefined && content.passPct !== null && content.passPct !== "") {
    const p = Number(content.passPct);
    if (!Number.isFinite(p) || p < 1 || p > 100) throw new Error("The pass mark must be between 1 and 100%.");
    passPct = Math.round(p);
  }
  // Every question sits in a level: unknown or missing ones go into the first. Questions are stored level by level.
  const order = new Map(sections.map((s, k) => [s.id, k]));
  const items = content.items.map((i: any) => ({ ...i, section: order.has(i.section) ? i.section : sections[0].id }));
  items.sort((a: any, b: any) => order.get(a.section)! - order.get(b.section)!); // stable: keeps order within a level
  for (const s of sections) if (!items.some((i: any) => i.section === s.id)) throw new Error(`“${s.title}” has no questions. Add some or remove the level.`);
  return { ...content, sections, passPct, items };
}

/** Section ids the student can see now: all of them, or (with a pass mark) up to the first level not yet passed. */
export function unlockedIds(type: string, content: any, passed: string[]): Set<string> {
  const secs = sectionsOf(type, content);
  if (passPctOf(type, content) === null) return new Set(secs.map((s) => s.id));
  const open = new Set<string>();
  for (const s of secs) { open.add(s.id); if (!passed.includes(s.id)) break; }
  return open;
}

/** Ids of the questions a student can't reach yet. Empty when nothing is locked. */
export function lockedItemIds(type: string, content: any, passed: string[]): Set<string> {
  const secs = sectionsOf(type, content);
  if (!secs.length) return new Set();
  const open = unlockedIds(type, content, passed);
  return new Set(content.items.filter((i: any) => !open.has(i.section)).map((i: any) => i.id));
}

/** What the student sees about each level (never answers). */
export function sectionMeta(type: string, content: any, passed: string[]) {
  const secs = sectionsOf(type, content);
  const open = unlockedIds(type, content, passed);
  return secs.map((s) => ({ ...s, count: content.items.filter((i: any) => i.section === s.id).length, locked: !open.has(s.id), passed: passed.includes(s.id) }));
}

/** Score one level of an attempt. */
export function scoreSection(type: string, content: any, sectionId: string, answers: Record<string, any>) {
  const items = content.items.filter((i: any) => i.section === sectionId);
  const r = scoreAttempt(type, { ...content, items }, answers, content.items);
  // A level of only open questions has nothing to score: answering them all passes it.
  if (!r.max && r.open) return { score: r.score, max: r.max, pct: Math.round((r.results.filter((x) => x.correct).length / items.length) * 100) };
  return { score: r.score, max: r.max, pct: r.max ? Math.round((r.score / r.max) * 100) : 0 };
}

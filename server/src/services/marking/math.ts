// Mathematical equivalence via mathjs: parse both sides and compare at random points.
import { create, all } from "mathjs";

const math = create(all, {});
// Superscripts and vulgar fractions are converted before NFKC, which would turn "x²" into "x2" and "½" into "1⁄2".
const SUP: Record<string, string> = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁻": "-" };
const FRAC: Record<string, string> = { "½": "(1/2)", "⅓": "(1/3)", "⅔": "(2/3)", "¼": "(1/4)", "¾": "(3/4)", "⅕": "(1/5)", "⅛": "(1/8)" };
const prep = (s: string) => s.replace(/[⁻⁰¹²³⁴-⁹]+/g, (m) => `^(${[...m].map((c) => SUP[c]).join("")})`).replace(/[½⅓⅔¼¾⅕⅛]/g, (c) => FRAC[c])
  .normalize("NFKC").replace(/[−–]/g, "-").replace(/[·⋅]/g, "*").replace(/⁄/g, "/").replace(/×/g, "*").replace(/÷/g, "/").replace(/√\s*\(/g, "sqrt(").replace(/√\s*([\d.a-z]+)/gi, "sqrt($1)")
  .replace(/π/g, "pi").replace(/\*\*/g, "^").trim();

/** Split "x = 4" → {lhs:"x", rhs:"4"}. Handles "x=4, y=2" by returning null (handled as set). */
function sides(s: string) {
  const parts = s.split("=");
  if (parts.length === 2) return { lhs: parts[0].trim(), rhs: parts[1].trim() };
  return null;
}

export type MathVerdict = { equal: boolean; confident: boolean; note: string };

export function mathEquivalent(expected: string, given: string): MathVerdict {
  const e = prep(expected), g = prep(given);
  if (!g) return { equal: false, confident: true, note: "blank" };
  try {
    // Answer like "x = 4": accept "4" or "x=4", compare right-hand sides when the left sides match.
    const se = sides(e), sg = sides(g);
    if (se || sg) {
      const lhsE = se?.lhs, lhsG = sg?.lhs;
      if (se && sg && lhsE!.replace(/\s/g, "") !== lhsG!.replace(/\s/g, "")) {
        // Different variable on the left, e.g. "y = 4" vs "x = 4": compare full equations as differences.
        const d1 = `(${se.lhs})-(${se.rhs})`, d2 = `(${sg.lhs})-(${sg.rhs})`;
        const v = compareExpr(d1, d2, true);
        return v;
      }
      return compareExpr(se ? se.rhs : e, sg ? sg.rhs : g, false);
    }
    return compareExpr(e, g, false);
  } catch {
    return { equal: false, confident: false, note: "Couldn't interpret this as a mathematical expression." };
  }
}

function compareExpr(a: string, b: string, scaleFree: boolean): MathVerdict {
  const na = math.parse(a), nb = math.parse(b);
  const vars = new Set<string>();
  for (const n of [na, nb]) n.traverse((x: any) => { if (x.isSymbolNode && !(x.name in math) ) vars.add(x.name); });
  const fa = na.compile(), fb = nb.compile();
  const samples = vars.size ? 7 : 1;
  let ratio: number | null = null;
  for (let i = 0; i < samples; i++) {
    const scope: Record<string, number> = {};
    for (const v of vars) scope[v] = 0.37 + i * 1.13 + v.charCodeAt(0) * 0.011;
    const va = Number(fa.evaluate(scope)), vb = Number(fb.evaluate(scope));
    if (!Number.isFinite(va) || !Number.isFinite(vb)) return { equal: false, confident: false, note: "Expression couldn't be evaluated." };
    if (scaleFree) {
      if (Math.abs(vb) < 1e-12 && Math.abs(va) < 1e-12) continue;
      const r = va / vb;
      if (ratio === null) ratio = r; else if (Math.abs(r - ratio) > 1e-7 * Math.max(1, Math.abs(ratio))) return { equal: false, confident: true, note: "Not equivalent." };
    } else if (Math.abs(va - vb) > 1e-9 * Math.max(1, Math.abs(va))) return { equal: false, confident: true, note: "Not equivalent." };
  }
  return { equal: true, confident: true, note: vars.size ? "Algebraically equivalent." : "Same value." };
}

/** Terms at the top level: "10x − 15 − 12 + 3x" has 4, "13x − 27" has 2, "(x+2)(x+3)" has 1. */
function topTerms(s: string) {
  const t = prep(s).replace(/\s+/g, "").replace(/^[-+]/, "");
  let depth = 0, n = 1;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === "(") depth++; else if (c === ")") depth--;
    else if ((c === "+" || c === "-") && depth === 0 && i > 0 && !/[*/^(eE]/.test(t[i - 1])) n++;
  }
  return n;
}
const bracketed = (s: string) => /[(\[]/.test(s);

/**
 * Equivalent answers can still miss the point of the question: "x² + 5x + 6" for "factorise", or
 * "10x − 15 − 12 + 3x" for "simplify". Returns why the form differs from the key's answer, or null if it's the same kind.
 */
export function formDifference(expected: string, given: string): string | null {
  const sides = (x: string) => x.split("=").pop()!.trim();
  const e = sides(expected), g = sides(given);
  if (!/[a-z]/i.test(e)) return null; // a value: any form of the number is fine
  if (bracketed(e) && !bracketed(g)) return "It's equivalent, but expanded where the answer is factorised.";
  if (!bracketed(e) && bracketed(g)) return "It's equivalent, but still has brackets where the answer is expanded.";
  if (topTerms(g) > topTerms(e)) return "It's equivalent, but not fully simplified (like terms not collected).";
  return null;
}

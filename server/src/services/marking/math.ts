// Mathematical equivalence via mathjs: parse both sides and compare at random points.
import { create, all } from "mathjs";

const math = create(all, {});
const prep = (s: string) => s.normalize("NFKC").replace(/−/g, "-").replace(/×/g, "*").replace(/÷/g, "/").replace(/√\s*\(/g, "sqrt(").replace(/√\s*([\d.a-z]+)/gi, "sqrt($1)")
  .replace(/π/g, "pi").replace(/[²]/g, "^2").replace(/[³]/g, "^3").replace(/\*\*/g, "^").trim();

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

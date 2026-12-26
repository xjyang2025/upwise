// Shared text/number/unit normalisation used by the answer-key parser and the marking engine.

export const SUPERS: Record<string, string> = { "²": "^2", "³": "^3", "¹": "^1", "⁰": "^0" };
export function normText(s: string, caseSensitive = false) {
  let t = String(s ?? "").normalize("NFKC").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
  t = t.replace(/^[("'\s]+|[)"'.,;:!\s]+$/g, "");
  // œ and æ aren't on most keyboards: "oeufs" is "œufs".
  t = t.replace(/œ/g, "oe").replace(/Œ/g, "Oe").replace(/æ/g, "ae").replace(/Æ/g, "Ae");
  return caseSensitive ? t : t.toLowerCase();
}

/** Canonical unit form: "cm²", "cm2", "cm^2", "sq cm" → "cm^2"; "m/s" kept; "°c" → "degc". */
export function normUnit(u: string | null | undefined): string {
  if (!u) return "";
  let t = u.normalize("NFKC").toLowerCase().trim().replace(/\.$/, "");
  t = t.replace(/[²³¹⁰]/g, (c) => SUPERS[c]);
  t = t.replace(/^sq\.?\s*(\w+)$/, "$1^2").replace(/^square\s+(\w+)s?$/, "$1^2").replace(/^cubic\s+(\w+)s?$/, "$1^3");
  t = t.replace(/([a-z])(2|3)$/, "$1^$2").replace(/\s+/g, "").replace(/°/g, "deg").replace(/^degrees?/, "deg");
  const alias: Record<string, string> = { secs: "s", sec: "s", seconds: "s", second: "s", metres: "m", meters: "m", metre: "m", meter: "m", kgs: "kg", grams: "g", gram: "g", cms: "cm", mins: "min", minutes: "min", hrs: "h", hours: "h", hr: "h", litres: "l", liters: "l", litre: "l", liter: "l", dollars: "$", "s$": "$" };
  return alias[t] ?? t;
}

const NUM = String.raw`[-−+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|[-−+]?\.\d+`;
export const NUM_RE = new RegExp(`^(${NUM})(?:\\s*/\\s*(\\d+))?(?:\\s*(?:x|×)\\s*10\\^?\\s*([-−+]?\\d+))?\\s*(%|[a-zA-Z°µ$/²³^0-9 .]*)?$`);

/** "1,250.5 cm²" → {value:1250.5, unit:"cm^2"}; "3/4" → 0.75; "2.5 × 10^3" → 2500. Null when not a plain number. */
export function parseQuantity(raw: string): { value: number; unit: string } | null {
  const s = raw.normalize("NFKC").replace(/−/g, "-").trim().replace(/^\$\s*(?=\d)/, "").replace(/^([-+]?)\$/, "$1");
  const dollar = /^\$/.test(raw.trim());
  const m = s.match(NUM_RE);
  if (!m) return null;
  let v = Number(m[1].replace(/,/g, ""));
  if (m[2]) v = v / Number(m[2]);
  if (m[3]) v = v * 10 ** Number(m[3]);
  if (!Number.isFinite(v)) return null;
  const unit = (m[4] ?? "").trim();
  if (unit && !/^(%|[a-zA-Z°µ$][a-zA-Z°µ$/²³^0-9 .]*)$/.test(unit)) return null;
  // "4n", "3x", "2ab" are algebra, not a number with a unit: only real units count.
  if (unit && unit !== "%" && !isUnit(unit)) return null;
  return { value: v, unit: dollar ? "$" : normUnit(unit) };
}

export function levenshtein(a: string, b: string) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

export const isLetterChoice = (s: string) => /^\(?[a-hA-H]\)?\.?$/.test(s.trim());
export const TF = (s: string): boolean | null => {
  const t = normText(s);
  if (["t", "true", "yes", "y", "correct", "right", "✓"].includes(t)) return true;
  if (["f", "false", "no", "n", "incorrect", "wrong", "✗"].includes(t)) return false;
  return null;
};
export const looksMath = (s: string) => /[a-zA-Z]\s*[=+\-*/^]|[=+*/^]\s*[a-zA-Z]|√|π|\bsqrt\(|\d[a-zA-Z]{1,3}\b|\)\s*\(|\d\s*\(|[a-zA-Z]\^|\bx\b|=/.test(s) && !/^[a-zA-Z]+(\s+[a-zA-Z]+){2,}$/.test(s.trim());

// Units a quantity may carry. Single letters that are usually variables (n, x, t …) are not in the list.
const UNITS = new Set(["m", "cm", "mm", "km", "um", "µm", "nm", "in", "ft", "yd", "mi", "g", "kg", "mg", "lb", "lbs", "oz", "tonne", "tonnes", "s", "ms", "min", "h", "day", "days",
  "week", "weeks", "year", "years", "yr", "yrs", "l", "ml", "cl", "dl", "$", "deg", "degc", "degf", "k", "n", "kn", "j", "kj", "w", "kw", "v", "mv", "a", "ma", "ohm", "ω", "pa", "kpa", "hz", "khz",
  "mol", "cal", "kcal", "rad", "kwh", "mph", "kmh", "km/h", "m/s", "cm/s", "m/s^2", "g/cm^3", "kg/m^3", "kg/m3", "g/ml", "n/m^2", "rpm", "bytes", "kb", "mb", "gb", "cents", "pence", "p", "rm", "s$"]);
const CASE_SENSITIVE_UNITS = new Set(["N", "J", "W", "V", "A", "K", "Pa", "Hz", "kN", "kJ", "kW", "mA", "mV"]);
const LOWER_VARIABLES = new Set(["n", "a", "k", "p", "v", "w", "j"]);
export function isUnit(raw: string): boolean {
  const u = raw.trim();
  if (CASE_SENSITIVE_UNITS.has(u)) return true;
  if (LOWER_VARIABLES.has(u)) return false; // "4n", "3a", "2k": variables unless written as the SI symbol (N, A, K)
  const n = normUnit(u);
  return UNITS.has(n) || UNITS.has(u.toLowerCase()) || /^(?:sq\.?\s*|square\s+|cubic\s+)/i.test(u) || /^[a-z]+(\^[23])$/i.test(n) && UNITS.has(n.replace(/\^[23]$/, ""))
    || /^(?:[a-z]+\/[a-z]+)$/i.test(n) && n.split("/").every((x) => UNITS.has(x));
}

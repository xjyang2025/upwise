// Tells a slip of spelling ("photosynthesys") from a different form of the word ("manger" for "manges").
// A slip can be forgiven. A wrong ending is a wrong answer in a language exercise, however few letters differ.
import { levenshtein } from "./normalize.js";

export type Closeness = "same" | "slip" | "form" | "far";

/** Letters of difference allowed by "accept small spelling mistakes". None for short words (a/b/c, "yes", "cat"). */
export const spellingAllowance = (normalised: string) => (normalised.length >= 9 ? 2 : normalised.length >= 5 ? 1 : 0);
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const FUTURE = ["er", "ir", "r"].flatMap((r) => ["ai", "as", "a", "ons", "ez", "ont", "ais", "ait", "ions", "iez", "aient"].map((e) => r + e));
const ISS = ["ons", "ez", "ent", "ais", "ait", "aient", "ant"].map((e) => `iss${e}`);
/** Endings that carry tense, person, number or gender in French and English. */
const ENDINGS = new Set(["e", "s", "es", "x", "t", "d", "a", "as", "ai", "er", "ez", "é", "ée", "és", "ées", "ent", "ons", "ions", "iez", "ais", "ait", "aient", "ant", "ants", "ante", "eant", "ont", "i", "is", "it", "ie", "ies", "ir",
  "u", "us", "ue", "ues", "ut", "al", "ale", "ales", "aux", "eux", "euse", "euses", "if", "ive", "ifs", "ives", "ère", "ères", "ers", "ed", "ing", "ied", "y", ...FUTURE, ...ISS]);
/** Letters added to a whole word that change its form (petit, petite; parisien, parisienne). */
const ADDED = new Set(["e", "s", "es", "x", "a", "ne", "nes", "le", "les", "ed", "ing"]);

/** "restaurent" is a misspelt "restaurant", not another form of it; "mangons" is a misspelt "mangeons". */
const justSpelling = (a: string, b: string) => a === `e${b}` || b === `e${a}` || [a, b].sort().join() === "ant,ent";
const formPair = (a: string, b: string) => (!a ? ADDED.has(b) : !b ? ADDED.has(a) : ENDINGS.has(a) && ENDINGS.has(b) && !justSpelling(a, b));
/** Two words with the same stem and different grammatical endings. */
export function differentForm(a: string, b: string): boolean {
  if (a === b) return false;
  let same = 0;
  while (same < a.length && same < b.length && a[same] === b[same]) same++;
  for (let k = same; k >= 2; k--) if (formPair(a.slice(k), b.slice(k))) return true;
  return false;
}

/** Answers where endings are what is being tested: anything that looks French, or has letters English doesn't use. */
export const endingsMatter = (...texts: (string | null | undefined)[]) => texts.some((t) => /[À-ÖØ-öø-ÿŒœ]/.test(t ?? "")
  || /(^|[^\p{L}])(je|tu|il|elle|nous|vous|ils|elles|une|les|est|que|qui|dans|avec|sont|faut|c['’]est)(?=$|[^\p{L}])/iu.test(t ?? ""));

const words = (s: string) => s.split(/[\s'’-]+/).filter(Boolean);

function word(got: string, want: string, strict: boolean): Closeness {
  if (got === want) return "same";
  // Typed without its accents (no French keyboard): a slip, as long as the letters are right.
  if (want.length >= 5 && got === plain(want) && levenshtein(got, want) <= spellingAllowance(want)) return "slip";
  if (differentForm(got, want)) {
    // Outside language work, only a plural "s" is still a slip ("chloroplast" for "chloroplasts").
    if (strict || !(got === `${want}s` || want === `${got}s`)) return "form";
  }
  return levenshtein(got, want) <= spellingAllowance(want) ? "slip" : "far";
}

/**
 * How close a normalised answer is to the expected one, word by word, so a long phrase doesn't make a short wrong
 * word look like a slip ("je" for "tu"). `strict`: endings are part of what is being tested.
 */
export function closeness(got: string, want: string, strict: boolean): Closeness {
  if (got === want) return "same";
  const allowed = spellingAllowance(want);
  const g = words(got), w = words(want);
  if (g.length !== w.length) return allowed && g.join("") === w.join("") ? "slip" : "far"; // "quil", "well known"
  const each = w.map((x, i) => {
    const c = word(g[i], x, strict);
    if (c !== "far" || w.length === 1) return c;
    // Inside a phrase, short words may miss an accent ("a la maison") or swap two letters ("teh").
    return g[i] === plain(x) || (x.length >= 3 && [...g[i]].sort().join("") === [...x].sort().join("")) ? "slip" : c;
  });
  if (each.includes("far")) return "far";
  if (each.includes("form")) return "form";
  return levenshtein(got, want) <= allowed ? "slip" : "far";
}

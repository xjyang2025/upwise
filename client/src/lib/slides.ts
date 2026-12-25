// Slide links on a lesson: how to name them, and how to find ones typed into the objectives before lessons had a place for them.
export type Slide = { title: string; url: string };
export const MAX_SLIDES = 10;

/** What to call a link the tutor didn't name. */
export function slideName(s: Slide): string {
  if (s.title.trim()) return s.title.trim();
  try {
    const u = new URL(s.url), host = u.hostname.replace(/^www\./, "");
    if (host === "docs.google.com" && u.pathname.startsWith("/presentation")) return "Google Slides";
    if (host === "canva.com" || host.endsWith(".canva.com")) return "Canva";
    return host;
  } catch { return s.url; }
}

const URL_RE = /https?:\/\/[^\s<>"，。；、）】]+/gi;
/** A link without the full stop or bracket that ended its sentence. */
const tidy = (u: string) => { const v = u.replace(/[.,;:!?]+$/, ""); return v.endsWith(")") && !v.includes("(") ? v.slice(0, -1) : v; };

/**
 * Splits links out of some text. A line that is only a link, or a label and a link ("Slides: https://…"), goes with it
 * and the label names the link. Any other sentence stays in the text, without the address.
 */
export function pullLinks(text: string): { slides: Slide[]; rest: string } {
  const slides: Slide[] = [], keep: string[] = [];
  for (const line of text.split("\n")) {
    const urls = (line.match(URL_RE) ?? []).map(tidy);
    if (!urls.length) { keep.push(line); continue; }
    let left = line; for (const u of urls) left = left.replace(u, "");
    left = left.trim();
    const label = left.replace(/^[-•*\s]+/, "").replace(/[\s:：\-–—(（)）.,;。，；]+$/, "");
    const alone = !label || (label.length <= 60 && /[:：\-–—][\s.,;。，；]*$/.test(left));
    for (const url of urls) if (!slides.some((s) => s.url === url)) slides.push({ title: alone && urls.length === 1 ? label : "", url });
    if (!alone || (label && urls.length > 1)) keep.push(left.replace(/\(\s*\)|（\s*）/g, "").replace(/ {2,}/g, " ").trim());
  }
  return { slides, rest: keep.join("\n").replace(/\n{3,}/g, "\n\n").trim() };
}

/** Rows ready to save: empty ones dropped. */
export const cleanSlides = (rows: Slide[]) => rows.map((s) => ({ title: s.title.trim(), url: s.url.trim() })).filter((s) => s.title || s.url);

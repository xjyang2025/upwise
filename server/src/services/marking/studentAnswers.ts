// Reads labelled answers from a student's uploaded work (typed doc, PDF or OCR'd scan).
import type { PageText } from "../extract/index.js";

export interface ReadAnswer { text: string; confidence: number; page: number }
const LINE = /^\s*(?:q(?:uestion)?\s*\.?\s*)?(\d{1,3})\s*(?:\(?([a-h]|i{1,3}|iv|v)\))?(?:\s*[.):\-–]|(?<=\))\s)\s*(.*)$/i;
const SUB = /^\s*\(([a-h]|i{1,3}|iv|v)\)\s*(.*)$/i;

export function readStudentAnswers(pages: PageText[]): Map<string, ReadAnswer> {
  const out = new Map<string, ReadAnswer>();
  let cur: string | null = null, lastNum: string | null = null;
  for (const p of pages) {
    const conf = new Map((p.lines ?? []).map((l) => [l.text.trim(), l.confidence]));
    for (let line of p.text.split(/\r?\n/)) {
      line = line.trim();
      if (!line) continue;
      const c = p.method === "ocr" ? conf.get(line) ?? p.confidence : 1;
      const m = line.match(LINE), s = line.match(SUB);
      if (m && Number(m[1]) <= 300) {
        lastNum = m[1]; cur = m[1] + (m[2]?.toLowerCase() ?? "");
        out.set(cur, { text: m[3].trim(), confidence: c, page: p.page });
      } else if (s && lastNum) {
        cur = lastNum + s[1].toLowerCase();
        out.set(cur, { text: s[2].trim(), confidence: c, page: p.page });
      } else if (cur) {
        const a = out.get(cur)!;
        a.text = (a.text + "\n" + line).trim();
        a.confidence = Math.min(a.confidence, c);
      }
    }
  }
  return out;
}

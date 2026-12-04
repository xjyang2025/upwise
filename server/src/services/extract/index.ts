// Document → text pipeline. Every result records method, per-page confidence and warnings,
// so callers can decide what needs human review. Nothing fails silently.
import mammoth from "mammoth";
import JSZip from "jszip";
import { ocrImage, type OcrLine } from "./ocr.js";
import type { Kind } from "../storage.js";

export interface PageText { page: number; text: string; confidence: number; method: "text" | "ocr" | "docx" | "doc" | "pptx" | "txt"; lines?: OcrLine[] }
export interface Extraction { text: string; pages: PageText[]; method: string; confidence: number; warnings: string[]; html?: string }

const MAX_PDF_PAGES = 60, MAX_OCR_PAGES = 25;

export async function extractDocument(buf: Buffer, kind: Kind): Promise<Extraction> {
  switch (kind) {
    case "txt": {
      const t = buf.toString("utf8");
      return done([{ page: 1, text: t, confidence: 1, method: "txt" }], "text");
    }
    case "docx": {
      const [raw, html] = await Promise.all([mammoth.extractRawText({ buffer: buf }), mammoth.convertToHtml({ buffer: buf })]);
      const warnings = raw.messages.filter((m) => m.type === "error").map((m) => m.message);
      const imgs = (html.value.match(/<img /g) ?? []).length;
      if (imgs) warnings.push(`${imgs} embedded image(s) were not read — if answers are in pictures, upload them separately.`);
      const r = done([{ page: 1, text: raw.value, confidence: 1, method: "docx" }], "docx", warnings);
      r.html = html.value;
      return r;
    }
    case "doc": {
      const WordExtractor = (await import("word-extractor")).default as any;
      const d = await new WordExtractor().extract(buf);
      return done([{ page: 1, text: d.getBody() as string, confidence: 0.95, method: "doc" }], "doc");
    }
    case "pptx": return extractPptx(buf);
    case "png": case "jpg": case "webp": {
      const o = await ocrImage(buf);
      const warnings = o.confidence < 0.75 ? ["The image was hard to read. Check the extracted text carefully, or upload a clearer scan."] : [];
      return done([{ page: 1, text: o.text, confidence: o.confidence, method: "ocr", lines: o.lines }], "ocr", warnings);
    }
    case "pdf": return extractPdf(buf);
  }
}

async function extractPdf(buf: Buffer): Promise<Extraction> {
  const { getDocumentProxy, extractText, renderPageAsImage } = await import("unpdf");
  let pdf;
  try { pdf = await getDocumentProxy(new Uint8Array(buf)); }
  catch (e: any) { throw new Error(/password/i.test(String(e?.message)) ? "This PDF is password-protected. Remove the password and upload again." : "This PDF couldn't be opened — it may be damaged."); }
  const warnings: string[] = [];
  const n = Math.min(pdf.numPages, MAX_PDF_PAGES);
  if (pdf.numPages > MAX_PDF_PAGES) warnings.push(`Only the first ${MAX_PDF_PAGES} of ${pdf.numPages} pages were read.`);
  const { text } = await extractText(pdf, { mergePages: false });
  const pages: PageText[] = [];
  let ocrCount = 0;
  for (let i = 0; i < n; i++) {
    const t = (text[i] ?? "").trim();
    if (t.replace(/\s/g, "").length >= 25) { pages.push({ page: i + 1, text: t, confidence: 1, method: "text" }); continue; }
    // Little or no text layer: a scanned page. Render it and OCR.
    if (ocrCount >= MAX_OCR_PAGES) { warnings.push(`Page ${i + 1} looks scanned but the OCR page limit was reached.`); continue; }
    try {
      const img = await renderPageAsImage(pdf, i + 1, { canvasImport: () => import("@napi-rs/canvas"), scale: 2.2 });
      const o = await ocrImage(Buffer.from(img));
      ocrCount++;
      pages.push({ page: i + 1, text: o.text, confidence: o.confidence, method: "ocr", lines: o.lines });
      if (o.confidence < 0.75) warnings.push(`Page ${i + 1} was scanned and hard to read (${Math.round(o.confidence * 100)}% confidence).`);
    } catch (e: any) {
      warnings.push(`Page ${i + 1} could not be read: ${e?.message ?? "render failed"}.`);
    }
  }
  return done(pages, ocrCount ? (ocrCount === pages.length ? "pdf+ocr" : "pdf+partial-ocr") : "pdf-text", warnings);
}

async function extractPptx(buf: Buffer): Promise<Extraction> {
  const zip = await JSZip.loadAsync(buf);
  const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/g)!.pop()) - Number(b.match(/\d+/g)!.pop()));
  const pages: PageText[] = [];
  for (const [i, f] of slides.entries()) {
    const xml = await zip.file(f)!.async("string");
    const paras = xml.split(/<\/a:p>/).map((p) => [...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => decode(m[1])).join("")).filter((s) => s.trim());
    const notesF = zip.file(`ppt/notesSlides/notesSlide${i + 1}.xml`);
    let notes = "";
    if (notesF) notes = [...(await notesF.async("string")).matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => decode(m[1])).join(" ");
    pages.push({ page: i + 1, text: paras.join("\n") + (notes.trim() ? `\nSpeaker notes: ${notes}` : ""), confidence: 1, method: "pptx" });
  }
  return done(pages, "pptx");
}
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");

function done(pages: PageText[], method: string, warnings: string[] = []): Extraction {
  const text = pages.map((p) => p.text).join("\n\n").trim();
  const conf = pages.length ? pages.reduce((a, p) => a + p.confidence, 0) / pages.length : 0;
  if (!text) warnings.push("No readable text was found in this file.");
  return { text, pages, method, confidence: Math.round(conf * 100) / 100, warnings };
}

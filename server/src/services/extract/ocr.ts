import path from "node:path";
import { createRequire } from "node:module";
import { config } from "../../lib/config.js";

const require = createRequire(import.meta.url);
let workerP: Promise<any> | null = null;
let queue: Promise<unknown> = Promise.resolve();

async function worker() {
  if (!workerP) {
    workerP = (async () => {
      const { createWorker } = await import("tesseract.js");
      const dataDir = path.join(path.dirname(require.resolve("@tesseract.js-data/eng/package.json")), "4.0.0_best_int");
      return createWorker(config.ocr.lang, 1, { langPath: dataDir, cacheMethod: "none", gzip: true });
    })().catch((e) => { workerP = null; throw e; });
  }
  return workerP;
}

export interface OcrLine { text: string; confidence: number }
export interface OcrResult { text: string; confidence: number; lines: OcrLine[] }

/** OCR one image. Calls are serialised through a single worker to bound memory. */
export function ocrImage(buf: Buffer): Promise<OcrResult> {
  if (!config.ocr.enabled) return Promise.reject(new Error("OCR is disabled on this server (OCR_ENABLED=false)."));
  const job = queue.then(async () => {
    const w = await worker();
    const r = await w.recognize(buf, {}, { text: true, blocks: true });
    const lines: OcrLine[] = [];
    for (const b of r.data.blocks ?? []) for (const p of b.paragraphs ?? []) for (const l of p.lines ?? []) lines.push({ text: l.text.trim(), confidence: l.confidence / 100 });
    return { text: r.data.text as string, confidence: (r.data.confidence as number) / 100, lines: lines.filter((l) => l.text) };
  });
  queue = job.catch(() => undefined);
  return job;
}

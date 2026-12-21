import path from "node:path";
import { createRequire } from "node:module";
import { config } from "../../lib/config.js";

const require = createRequire(import.meta.url);
let workerP: Promise<any> | null = null;
let queue: Promise<unknown> = Promise.resolve();
let pending = 0, idleTimer: NodeJS.Timeout | null = null;
/** The OCR engine holds a few hundred MB. Small hosts (Render's free plan has 512 MB) can't keep it loaded, so it is closed once idle. */
const IDLE_MS = 60_000;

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
  pending++;
  if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
  const job = queue.then(async () => {
    const w = await worker();
    const r = await w.recognize(buf, {}, { text: true, blocks: true });
    const lines: OcrLine[] = [];
    for (const b of r.data.blocks ?? []) for (const p of b.paragraphs ?? []) for (const l of p.lines ?? []) lines.push({ text: l.text.trim(), confidence: l.confidence / 100 });
    return { text: r.data.text as string, confidence: (r.data.confidence as number) / 100, lines: lines.filter((l) => l.text) };
  });
  queue = job.catch(() => undefined).finally(() => { if (--pending === 0) { idleTimer = setTimeout(closeIdleWorker, IDLE_MS); idleTimer.unref(); } });
  return job;
}

function closeIdleWorker() {
  idleTimer = null;
  if (pending || !workerP) return;
  const p = workerP; workerP = null;
  void p.then((w) => w.terminate()).catch(() => undefined);
}

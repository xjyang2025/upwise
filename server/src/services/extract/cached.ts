// Extraction with content-hash dedupe: the same bytes are only processed once.
import { one, run, insert } from "../../lib/db.js";
import { nowIso, uid, parseJson } from "../../lib/util.js";
import { extractDocument, type Extraction } from "./index.js";
import { fileRow, readFileBytes, type Kind } from "../storage.js";

export async function extractFile(fileId: string): Promise<Extraction> {
  const f = await fileRow(fileId);
  if (!f) throw new Error("File missing.");
  const cached = await one<any>("SELECT * FROM extractions WHERE sha256 = ?", [f.sha256]);
  if (cached?.status === "done") {
    return { text: cached.text, pages: parseJson(cached.pages_json, []), method: cached.method, confidence: cached.confidence, warnings: parseJson(cached.warnings_json, []) };
  }
  const id = cached?.id ?? uid("ex_");
  if (!cached) await insert("extractions", { id, sha256: f.sha256, status: "processing", created_at: nowIso(), updated_at: nowIso() });
  else await run("UPDATE extractions SET status='processing', error=NULL, updated_at=? WHERE id=?", [nowIso(), id]);
  try {
    const r = await extractDocument(await readFileBytes(f), f.ext as Kind);
    await run("UPDATE extractions SET status='done', method=?, text=?, pages_json=?, confidence=?, warnings_json=?, updated_at=? WHERE id=?",
      [r.method, r.text, JSON.stringify(r.pages), r.confidence, JSON.stringify(r.warnings), nowIso(), id]);
    return r;
  } catch (e: any) {
    await run("UPDATE extractions SET status='failed', error=?, updated_at=? WHERE id=?", [String(e?.message ?? e), nowIso(), id]);
    throw e;
  }
}

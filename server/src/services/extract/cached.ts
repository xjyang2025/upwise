// Extraction with content-hash dedupe: the same bytes are only processed once.
import { one, run } from "../../lib/db.js";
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
  // Two uploads of the same file can be processed at the same moment: both may find no row, so the
  // insert must tolerate the other one winning (it used to fail the second job with a duplicate-key error).
  let id = cached?.id as string | undefined;
  if (!id) {
    await run("INSERT INTO extractions (id, sha256, status, created_at, updated_at) VALUES (?,?,?,?,?) ON CONFLICT (sha256) DO NOTHING", [uid("ex_"), f.sha256, "processing", nowIso(), nowIso()]);
    id = (await one<any>("SELECT id FROM extractions WHERE sha256 = ?", [f.sha256]))!.id as string;
  } else await run("UPDATE extractions SET status='processing', error=NULL, updated_at=? WHERE id=?", [nowIso(), id]);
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

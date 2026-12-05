import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { config } from "../lib/config.js";
import { insert, one, run } from "../lib/db.js";
import { badRequest, notFound, nowIso, sha256, uid } from "../lib/util.js";

export type Kind = "pdf" | "png" | "jpg" | "webp" | "docx" | "doc" | "pptx" | "txt";
const MIME: Record<Kind, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", webp: "image/webp",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", doc: "application/msword",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", txt: "text/plain; charset=utf-8",
};
export const KIND_LABEL: Record<Kind, string> = { pdf: "PDF", png: "PNG image", jpg: "JPEG image", webp: "WebP image", docx: "Word document", doc: "Word 97-2003 document", pptx: "PowerPoint", txt: "Text" };

/** Identify a file by its bytes (never trust the extension or the browser's MIME type). */
export async function sniff(buf: Buffer, name: string): Promise<Kind> {
  const ext = path.extname(name).toLowerCase().replace(".", "");
  const h = buf.subarray(0, 8);
  if (h.subarray(0, 4).toString("latin1") === "%PDF") return "pdf";
  if (h[0] === 0x89 && h.subarray(1, 4).toString("latin1") === "PNG") return "png";
  if (h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return "jpg";
  if (h.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "webp";
  if (h[0] === 0xd0 && h[1] === 0xcf && h[2] === 0x11 && h[3] === 0xe0) {
    if (ext === "doc") return "doc";
    throw badRequest("This older Office format isn't supported. Please save it as .docx, .pptx or PDF and upload again.");
  }
  if (h[0] === 0x50 && h[1] === 0x4b) {
    const zip = await JSZip.loadAsync(buf).catch(() => null);
    if (zip?.file("word/document.xml")) return "docx";
    if (zip?.file("ppt/presentation.xml")) return "pptx";
    throw badRequest("This zip-based file isn't a Word or PowerPoint document.");
  }
  if (["txt", "md", "csv", "text"].includes(ext) || ext === "") {
    if (!buf.includes(0) && isUtf8(buf)) return "txt";
  }
  throw badRequest(`"${name}" isn't a supported file. Use PDF, Word (.docx/.doc), PowerPoint (.pptx), PNG, JPG, WebP or plain text.`);
}
function isUtf8(b: Buffer) { try { new TextDecoder("utf-8", { fatal: true }).decode(b); return true; } catch { return false; } }

export interface StoredFile { id: string; original_name: string; mime: string; ext: Kind; size: number; sha256: string; storage_path: string }

export async function storeFile(buf: Buffer, originalName: string, ownerId: string, purpose: string, allowed?: Kind[]): Promise<StoredFile> {
  if (!buf.length) throw badRequest("That file is empty.");
  if (buf.length > config.maxUploadMb * 1024 * 1024) throw badRequest(`Files must be under ${config.maxUploadMb} MB.`);
  const kind = await sniff(buf, originalName);
  if (allowed && !allowed.includes(kind)) throw badRequest(`${KIND_LABEL[kind]} files aren't accepted here. Allowed: ${allowed.map((k) => KIND_LABEL[k]).join(", ")}.`);
  const hash = sha256(buf);
  const rel = path.join(hash.slice(0, 2), hash);
  // The bytes are stored in the database (deduplicated by hash), so uploads survive redeploys.
  await run("INSERT INTO file_blobs (sha256, data) VALUES (?, ?) ON CONFLICT DO NOTHING", [hash, buf]);
  const safeName = originalName.replace(/[^\p{L}\p{N} ._()-]/gu, "_").slice(0, 120) || `upload.${kind}`;
  const f: StoredFile = { id: uid("f_"), original_name: safeName, mime: MIME[kind], ext: kind, size: buf.length, sha256: hash, storage_path: rel };
  await insert("files", { ...f, owner_id: ownerId, purpose, created_at: nowIso() });
  return f;
}
export const fileRow = async (id: string) => await one<StoredFile & { owner_id: string; purpose: string }>("SELECT * FROM files WHERE id = ?", [id]);
export async function readFileBytes(f: { sha256: string; storage_path: string }): Promise<Buffer> {
  const row = await one<{ data: Buffer }>("SELECT data FROM file_blobs WHERE sha256 = ?", [f.sha256]);
  if (row) return row.data;
  // Files saved by an older version on local disk are still readable.
  const legacy = path.join(config.dataDir, "files", f.storage_path);
  if (fs.existsSync(legacy)) return fs.readFileSync(legacy);
  throw notFound("This file is no longer available.");
}

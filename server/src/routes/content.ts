// Files (authorised download/preview), materials (+ concept analysis), answer keys (upload → review → confirm), rubrics.
import { currentOf, describeKeys, familyOf } from "../services/answerKeys.js";
import { Router } from "express";
import { z } from "zod";
import mammoth from "mammoth";
import { h, parse, upload } from "../lib/http.js";
import { all, insert, one, run, tx, update } from "../lib/db.js";
import { requireRole, type AuthUser } from "../lib/auth.js";
import { badRequest, forbidden, notFound, nowIso, parseJson, sanitizeHtml, uid, mapAsync, someAsync } from "../lib/util.js";
import { canViewCourse, isStaff, studentClassIds, teachesCourse, canViewStudent, recipientsOf } from "../lib/access.js";
import { audit } from "../lib/audit.js";
import { fileRow, readFileBytes, storeFile, KIND_LABEL, type Kind } from "../services/storage.js";
import { extractFile } from "../services/extract/cached.js";
import { analyse } from "../services/activities/concepts.js";
import { enqueue, registerJob, PermanentJobError } from "../services/jobs.js";
import { keyItems, startAnswerKeyProcessing } from "../services/marking/service.js";
import { notify } from "../services/notify.js";
import { aiStatus } from "../services/ai/index.js";
import { keyToActivityItems } from "../services/activities/convert.js";

export const content = Router();
const staff = requireRole("teacher", "admin");
const MIME: Record<Kind, string> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", webp: "image/webp", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", doc: "application/msword", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", txt: "text/plain; charset=utf-8" };

/** Who may read a stored file: its owner, staff for anything linked to their courses, students for visible materials / their own submissions. */
async function canReadFile(u: AuthUser, fileId: string): Promise<boolean> {
  const f = await fileRow(fileId);
  if (!f) return false;
  if (u.role === "admin" || f.owner_id === u.id) return true;
  const mat = await all<any>("SELECT id, course_id, visible FROM materials WHERE file_id=?", [fileId]);
  if (await someAsync(mat, async (m) => (u.role === "teacher" ? await teachesCourse(u, m.course_id) : (m.visible || await attachedForStudent(m.id, u.id)) && await canViewCourse(u, m.course_id)))) return true;
  // A question's picture: staff who can see the key, and students set work that uses it.
  const keysWithImage = await all<any>("SELECT DISTINCT k.id, k.course_id, k.owner_id FROM key_items i JOIN answer_keys k ON k.id=i.answer_key_id WHERE i.image_file_id=?", [fileId]);
  if (keysWithImage.length) {
    if (u.role !== "student" && await someAsync(keysWithImage, async (k) => k.owner_id === u.id || (k.course_id && await teachesCourse(u, k.course_id)))) return true;
    if (u.role === "teacher" && await someAsync(keysWithImage, async (k) => !!await one("SELECT 1 FROM assignments WHERE answer_key_id=? AND created_by=?", [k.id, u.id]))) return true;
    if (u.role === "student") {
      const asg = await all<any>(`SELECT a.id FROM assignments a WHERE a.answer_key_id IN (${keysWithImage.map(() => "?").join(",")}) AND a.status!='draft' AND a.kind IN ('questions','mixed')`, keysWithImage.map((k) => k.id));
      if (await someAsync(asg, async (a) => (await recipientsOf(a.id)).some((r: any) => r.id === u.id))) return true;
    }
  }
  if (u.role === "teacher") {
    const subs = await all<any>("SELECT student_id FROM submissions WHERE file_id=?", [fileId]);
    if (await someAsync(subs, async (s) => await canViewStudent(u, s.student_id))) return true;
    const keys = await all<any>("SELECT course_id, owner_id FROM answer_keys WHERE source_file_id=?", [fileId]);
    if (await someAsync(keys, async (k) => k.owner_id === u.id || (k.course_id && await teachesCourse(u, k.course_id)))) return true;
  }
  return false;
}

/** A hidden material still opens for a student when it is attached to published work they were set. */
async function attachedForStudent(materialId: string, studentId: string) {
  const rows = await all<any>(`SELECT a.id FROM assignment_materials am JOIN assignments a ON a.id=am.assignment_id WHERE am.material_id=? AND a.status!='draft'`, [materialId]);
  return await someAsync(rows, async (r) => (await recipientsOf(r.id)).some((x: any) => x.id === studentId));
}

content.get("/files/:id", h(async (req, res) => {
  const f = await fileRow(req.params.id);
  if (!f || !await canReadFile(req.user!, f.id)) throw notFound("File not found.");
  res.setHeader("Content-Type", MIME[f.ext]);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Disposition", `${req.query.download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(f.original_name)}`);
  res.setHeader("Cache-Control", "private, max-age=300");
  res.send(await readFileBytes(f));
}));
content.get("/files/:id/preview", h(async (req) => {
  const f = await fileRow(req.params.id);
  if (!f || !await canReadFile(req.user!, f.id)) throw notFound("File not found.");
  if (f.ext === "docx") {
    const r = await mammoth.convertToHtml({ buffer: await readFileBytes(f) });
    return { kind: "html", html: sanitizeHtml(r.value), name: f.original_name };
  }
  if (["doc", "pptx", "txt"].includes(f.ext)) {
    const ex = await extractFile(f.id);
    return { kind: "text", text: ex.text, pages: ex.pages.map((p) => ({ page: p.page, text: p.text })), name: f.original_name };
  }
  return { kind: f.ext === "pdf" ? "pdf" : "image", url: `/api/files/${f.id}`, name: f.original_name };
}));
content.get("/files/:id/text", staff, h(async (req) => {
  const f = await fileRow(req.params.id);
  if (!f || !await canReadFile(req.user!, f.id)) throw notFound("File not found.");
  const ex = await extractFile(f.id);
  return { text: ex.text, pages: ex.pages.map(({ lines, ...p }) => p), method: ex.method, confidence: ex.confidence, warnings: ex.warnings };
}));

// ───────────────────────── materials
content.get("/materials", h(async (req) => {
  const u = req.user!;
  const q = parse(z.object({ course_id: z.string().optional(), topic_id: z.string().optional(), lesson_id: z.string().optional(), q: z.string().optional() }), req.query);
  let courses: string[];
  if (u.role === "admin") courses = (await all<any>("SELECT id FROM courses")).map((c) => c.id);
  else if (u.role === "teacher") courses = (await all<any>("SELECT DISTINCT course_id id FROM classes WHERE teacher_id=? AND archived=0", [u.id])).map((c) => c.id);
  else courses = [...new Set(await mapAsync((await studentClassIds(u.id)), async (k) => (await one<any>("SELECT course_id FROM classes WHERE id=?", [k]))!.course_id))];
  if (q.course_id) courses = courses.filter((c) => c === q.course_id);
  if (!courses.length) return [];
  const rows = await all<any>(`SELECT m.id, m.course_id, m.topic_id, m.lesson_id, m.title, m.description, m.kind, m.file_id, m.link_url, m.visible, m.created_at, m.analysis_status, m.analysis_error,
    c.name course_name, c.colour, t.title topic_title, l.title lesson_title, f.original_name, f.ext, f.size, u.name uploaded_by_name,
    (SELECT COUNT(*) FROM activities a WHERE a.material_id=m.id) activities
    FROM materials m JOIN courses c ON c.id=m.course_id LEFT JOIN topics t ON t.id=m.topic_id LEFT JOIN lessons l ON l.id=m.lesson_id LEFT JOIN files f ON f.id=m.file_id JOIN users u ON u.id=m.uploaded_by
    WHERE m.course_id IN (${courses.map(() => "?").join(",")}) ${u.role === "student" ? "AND m.visible=1" : ""} ${q.topic_id ? "AND m.topic_id=?" : ""} ${q.lesson_id ? "AND m.lesson_id=?" : ""}
    ${q.q ? "AND (m.title ILIKE ? OR m.description ILIKE ?)" : ""} ORDER BY m.created_at DESC`,
    [...courses, ...(q.topic_id ? [q.topic_id] : []), ...(q.lesson_id ? [q.lesson_id] : []), ...(q.q ? [`%${q.q}%`, `%${q.q}%`] : [])]);
  if (u.role === "student") return await mapAsync(rows, async (r) => ({ ...r, viewed: !!await one("SELECT 1 FROM material_views WHERE material_id=? AND student_id=?", [r.id, u.id]) }));
  return rows;
}));

const MaterialMeta = z.object({
  course_id: z.string(), topic_id: z.string().nullable().optional(), lesson_id: z.string().nullable().optional(), title: z.string().trim().min(1).max(160),
  description: z.string().max(2000).nullable().optional(), kind: z.enum(["notes", "slides", "worksheet", "reading", "vocabulary", "diagram", "guide", "other"]).default("notes"),
  visible: z.coerce.boolean().optional(), body_text: z.string().max(200_000).nullable().optional(),
  link_url: z.string().trim().max(1000).regex(/^https?:\/\/\S+$/i, "Links must start with http:// or https://").nullable().optional(),
});
content.post("/materials", staff, upload.single("file"), h(async (req) => {
  const raw = { ...req.body, visible: req.body.visible === undefined ? undefined : req.body.visible === "true" || req.body.visible === true };
  const b = parse(MaterialMeta, raw);
  if (!await teachesCourse(req.user!, b.course_id)) throw forbidden("You can only add materials to courses you teach.");
  if (!req.file && !b.body_text?.trim() && !b.link_url) throw badRequest("Attach a file, add a link or paste the material text.");
  if (b.topic_id && !await one("SELECT 1 FROM topics WHERE id=? AND course_id=?", [b.topic_id, b.course_id])) throw badRequest("That topic belongs to another course.");
  const f = req.file ? await storeFile(req.file.buffer, req.file.originalname, req.user!.id, "material", ["pdf", "docx", "doc", "pptx", "png", "jpg", "webp", "txt"]) : null;
  const id = uid("m_");
  const readable = !!f || !!b.body_text?.trim(); // a web link on its own has no text of ours to read
  await insert("materials", { id, ...b, visible: b.visible ?? true, file_id: f?.id ?? null, uploaded_by: req.user!.id, created_at: nowIso(), analysis_status: readable ? "queued" : "none" });
  if (readable) await enqueue("material.analyse", { materialId: id }, { dedupeKey: `mat:${id}` });
  if (b.visible !== false) await notifyMaterial(id);
  await audit(req, "material.create", "material", id, { title: b.title, file: f?.original_name });
  return { id };
}));
content.patch("/materials/:id", staff, h(async (req) => {
  const m = await one<any>("SELECT * FROM materials WHERE id=?", [req.params.id]);
  if (!m || !await teachesCourse(req.user!, m.course_id)) throw notFound();
  const b = parse(MaterialMeta.partial().omit({ course_id: true }), req.body);
  if (b.topic_id && !await one("SELECT 1 FROM topics WHERE id=? AND course_id=?", [b.topic_id, m.course_id])) throw badRequest("That topic belongs to another course.");
  await update("materials", m.id, b);
  if (b.visible && !m.visible) await notifyMaterial(m.id);
  if (b.body_text !== undefined) { await run("UPDATE materials SET analysis_status='queued' WHERE id=?", [m.id]); await enqueue("material.analyse", { materialId: m.id }, { dedupeKey: `mat:${m.id}`, force: true }); }
  return { ok: true };
}));
content.delete("/materials/:id", staff, h(async (req) => {
  const m = await one<any>("SELECT * FROM materials WHERE id=?", [req.params.id]);
  if (!m || !await teachesCourse(req.user!, m.course_id)) throw notFound();
  await run("DELETE FROM materials WHERE id=?", [m.id]);
  await audit(req, "material.delete", "material", m.id, { title: m.title });
  return { ok: true };
}));
content.get("/materials/:id", h(async (req) => {
  const u = req.user!;
  const m = await one<any>(`SELECT m.*, c.name course_name, t.title topic_title, f.original_name, f.ext, f.size FROM materials m JOIN courses c ON c.id=m.course_id LEFT JOIN topics t ON t.id=m.topic_id LEFT JOIN files f ON f.id=m.file_id WHERE m.id=?`, [req.params.id]);
  if (!m || !await canViewCourse(u, m.course_id) || (u.role === "student" && !m.visible && !await attachedForStudent(m.id, u.id))) throw notFound("Material not found.");
  if (u.role === "student") {
    await run(`INSERT INTO material_views (material_id, student_id, first_at, last_at, count) VALUES (?,?,?,?,1) ON CONFLICT(material_id, student_id) DO UPDATE SET last_at=excluded.last_at, count=material_views.count+1`, [m.id, u.id, nowIso(), nowIso()]);
    const { analysis_json, analysis_error, ...rest } = m;
    return { ...rest, activities: await all<any>(`SELECT a.id, a.title, a.type FROM activities a JOIN activity_classes ac ON ac.activity_id=a.id WHERE a.material_id=? AND a.status='published' AND ac.class_id IN (${(await studentClassIds(u.id)).map(() => "?").join(",") || "''"})`, [m.id, ...await studentClassIds(u.id)]) };
  }
  const views = await all<any>(`SELECT u.name, v.count, v.last_at FROM material_views v JOIN users u ON u.id=v.student_id WHERE v.material_id=? ORDER BY v.last_at DESC`, [m.id]);
  return { ...m, analysis: parseJson(m.analysis_json, null), activities: await all<any>("SELECT id, title, type, status FROM activities WHERE material_id=? ORDER BY created_at DESC", [m.id]), views };
}));
content.post("/materials/:id/analyse", staff, h(async (req) => {
  const m = await one<any>("SELECT * FROM materials WHERE id=?", [req.params.id]);
  if (!m || !await teachesCourse(req.user!, m.course_id)) throw notFound();
  await run("UPDATE materials SET analysis_status='queued', analysis_error=NULL WHERE id=?", [m.id]);
  await enqueue("material.analyse", { materialId: m.id }, { dedupeKey: `mat:${m.id}`, force: true });
  return { ok: true };
}));

async function notifyMaterial(materialId: string) {
  const m = (await one<any>("SELECT * FROM materials WHERE id=?", [materialId]))!;
  for (const s of await all<any>(`SELECT DISTINCT e.student_id FROM enrolments e JOIN classes k ON k.id=e.class_id WHERE k.course_id=? AND e.status='active'`, [m.course_id]))
    await notify(s.student_id, "material", `New material: ${m.title}`, null, `/materials/${m.id}`, `mat:${m.id}`);
}

/** Text of a material (file extraction or pasted body). */
export async function materialText(materialId: string): Promise<string> {
  const m = await one<any>("SELECT * FROM materials WHERE id=?", [materialId]);
  if (!m) throw new PermanentJobError("Material not found.");
  const parts: string[] = [];
  if (m.body_text) parts.push(m.body_text);
  if (m.file_id) parts.push((await extractFile(m.file_id)).text);
  return parts.join("\n\n").trim();
}

registerJob("material.analyse", async ({ materialId }) => {
  await run("UPDATE materials SET analysis_status='processing' WHERE id=?", [materialId]);
  try {
    const text = await materialText(materialId);
    const a = analyse(text);
    await run("UPDATE materials SET analysis_status='done', analysis_json=?, analysis_error=NULL WHERE id=?", [JSON.stringify(a), materialId]);
    return { words: a.wordCount };
  } catch (e: any) {
    await run("UPDATE materials SET analysis_status='failed', analysis_error=? WHERE id=?", [e.message ?? "Couldn't read this material.", materialId]);
    throw new PermanentJobError(e.message);
  }
});

// ───────────────────────── answer keys
content.get("/answer-keys", staff, h(async (req) => {
  const u = req.user!;
  const q = parse(z.object({ course_id: z.string().optional(), status: z.string().optional() }), req.query);
  const rows = await all<any>(`SELECT k.*, f.original_name, f.ext, u.name owner_name, (SELECT COUNT(*) FROM key_items i WHERE i.answer_key_id=k.id) items,
    (SELECT COUNT(*) FROM key_items i WHERE i.answer_key_id=k.id AND i.review_status='needs_review') flagged, (SELECT COALESCE(SUM(marks),0) FROM key_items i WHERE i.answer_key_id=k.id) total_marks
    FROM answer_keys k LEFT JOIN files f ON f.id=k.source_file_id JOIN users u ON u.id=k.owner_id
    WHERE (? = 'admin' OR k.owner_id = ? OR k.course_id IN (SELECT course_id FROM classes WHERE teacher_id=?)) ORDER BY k.updated_at DESC`, [u.role, u.id, u.id]);
  // Described before filtering, so a version keeps its place among all its versions.
  return (await describeKeys(rows)).filter((k) => (!q.course_id || k.course_id === q.course_id) && (!q.status || k.status === q.status));
}));
async function keyFor(req: any) {
  const k = await one<any>("SELECT * FROM answer_keys WHERE id=?", [req.params.id]);
  if (!k) throw notFound("Answer key not found.");
  const u = req.user;
  if (!(u.role === "admin" || k.owner_id === u.id || (k.course_id && await teachesCourse(u, k.course_id)))) throw notFound("Answer key not found.");
  return k;
}
content.post("/answer-keys", staff, upload.single("file"), h(async (req) => {
  const b = parse(z.object({ title: z.string().trim().min(1).max(160), course_id: z.string().optional().nullable(), text: z.string().max(100_000).optional() }), req.body);
  if (b.course_id && !await teachesCourse(req.user!, b.course_id)) throw forbidden();
  let fileId: string;
  if (req.file) fileId = (await storeFile(req.file.buffer, req.file.originalname, req.user!.id, "answer_key", ["pdf", "docx", "doc", "png", "jpg", "webp", "txt"])).id;
  else if (b.text?.trim()) fileId = (await storeFile(Buffer.from(b.text, "utf8"), `${b.title}.txt`, req.user!.id, "answer_key", ["txt"])).id;
  else throw badRequest("Upload the answer key file, or paste the answers.");
  const id = uid("ak_");
  await insert("answer_keys", { id, title: b.title, course_id: b.course_id ?? null, owner_id: req.user!.id, source_file_id: fileId, status: "processing", created_at: nowIso(), updated_at: nowIso() });
  await startAnswerKeyProcessing(id, req.user!.id);
  await audit(req, "answer_key.upload", "answer_key", id, { title: b.title });
  return { id, ai: aiStatus().configured };
}));
// A blank key teachers fill in by hand (e.g. for an online quiz).
content.post("/answer-keys/manual", staff, h(async (req) => {
  const b = parse(z.object({ title: z.string().trim().min(1).max(160), course_id: z.string().nullable().optional() }), req.body);
  if (b.course_id && !await teachesCourse(req.user!, b.course_id)) throw forbidden();
  const id = uid("ak_");
  await insert("answer_keys", { id, title: b.title, course_id: b.course_id ?? null, owner_id: req.user!.id, status: "review", extraction_method: "manual", created_at: nowIso(), updated_at: nowIso() });
  return { id };
}));
content.get("/answer-keys/:id", staff, h(async (req) => {
  const k = await keyFor(req);
  const f = k.source_file_id ? await fileRow(k.source_file_id) : null;
  return { ...k, notes: parseJson(k.error, []), file: f ? { id: f.id, name: f.original_name, ext: f.ext, kind: KIND_LABEL[f.ext] } : null, items: await keyItems(k.id), used_by: await all("SELECT id, title, status FROM assignments WHERE answer_key_id=?", [k.id]),
    activities: await linkedActivities(k.id), versions: await versionsOf(k) };
}));
/** Every version of this key, oldest first. */
async function versionsOf(k: any) {
  const vs = await all<any>(`SELECT id, title, status, created_at, current_at, archived_at, (SELECT COUNT(*) FROM assignments a WHERE a.answer_key_id=k.id) used_by FROM answer_keys k WHERE COALESCE(family_id, id)=? ORDER BY created_at, id`, [familyOf(k)]);
  const now = currentOf(vs).id;
  return vs.map((v, i) => ({ id: v.id, title: v.title, status: v.status, created_at: v.created_at, archived: !!v.archived_at, used_by: v.used_by, version: i + 1, current: v.id === now }));
}
/** Activities made from this key, or that this key was made from. */
const linkedActivities = async (keyId: string) => await all<any>("SELECT id, title, status FROM activities WHERE status!='archived' AND (settings_json::jsonb)->>'answer_key_id' = ? ORDER BY created_at", [keyId]);
// Renaming is always allowed, even once the key is used by published homework: the title isn't used for marking.
content.patch("/answer-keys/:id", staff, h(async (req) => {
  const k = await keyFor(req);
  const b = parse(z.object({ title: z.string().trim().min(1).max(160), rename_linked: z.boolean().optional() }), req.body);
  await run("UPDATE answer_keys SET title=?, updated_at=? WHERE id=?", [b.title, nowIso(), k.id]);
  let renamed = 0;
  if (b.rename_linked) for (const x of await linkedActivities(k.id)) {
    if (await teachesCourse(req.user!, (await one<any>("SELECT course_id FROM activities WHERE id=?", [x.id]))!.course_id)) { await run("UPDATE activities SET title=?, updated_at=? WHERE id=?", [b.title, nowIso(), x.id]); renamed++; }
  }
  await audit(req, "answer_key.rename", "answer_key", k.id, { from: k.title, to: b.title, activities: renamed });
  return { ok: true, renamed };
}));
// Make a practice activity from the key's questions, so the same questions don't have to be typed twice.
content.post("/answer-keys/:id/to-activity", staff, h(async (req) => {
  const k = await keyFor(req);
  const b = parse(z.object({ course_id: z.string().optional() }), req.body ?? {});
  const courseId = b.course_id ?? k.course_id;
  if (!courseId) throw badRequest("Choose the course for the activity.");
  if (!await teachesCourse(req.user!, courseId)) throw forbidden("Choose a course you teach.");
  if (k.status === "processing") throw badRequest("The key is still being read. Try again in a moment.");
  const r = keyToActivityItems(await keyItems(k.id));
  if (!r.items.length) throw badRequest(r.skipped.length ? `None of the questions could go into an activity: ${r.skipped.slice(0, 3).map((x) => `question ${x.label} (${x.reason})`).join("; ")}${r.skipped.length > 3 ? "…" : ""}.` : "This key has no questions yet.");
  const id = uid("x_");
  const notes = [...r.notes, ...(r.skipped.length ? [`Not copied: ${r.skipped.map((x) => `question ${x.label} (${x.reason})`).join("; ")}.`] : [])];
  await insert("activities", {
    id, course_id: courseId, topic_id: courseId === k.course_id ? k.topic_id : null, material_id: null, title: k.title, type: "practice", purpose: "homework", difficulty: "medium", status: "draft",
    content_json: JSON.stringify({ items: r.items }), settings_json: JSON.stringify({ feedback: "end", answer_key_id: k.id, ...(notes.length ? { notes } : {}) }),
    generated_by: "manual", created_by: req.user!.id, created_at: nowIso(), updated_at: nowIso(),
  });
  await audit(req, "activity.from_key", "activity", id, { answer_key_id: k.id, items: r.items.length, skipped: r.skipped.length });
  return { id, items: r.items.length, skipped: r.skipped };
}));
// Fix a misread key by editing its text (the pasted text, or what was read from the file) and reading it again.
content.put("/answer-keys/:id/text", staff, h(async (req) => {
  const k = await keyFor(req);
  if (await one("SELECT 1 FROM assignments WHERE answer_key_id=? AND status!='draft'", [k.id])) throw badRequest("This key is used by published homework. Duplicate it to make changes.");
  const b = parse(z.object({ text: z.string().max(100_000) }), req.body);
  if (!b.text.trim()) throw badRequest("Paste or type the questions and answers first.");
  const f = await storeFile(Buffer.from(b.text, "utf8"), `${k.title}.txt`, req.user!.id, "answer_key", ["txt"]);
  await run("UPDATE answer_keys SET source_file_id=?, status='processing', confirmed_at=NULL, confirmed_by=NULL, updated_at=? WHERE id=?", [f.id, nowIso(), k.id]);
  await startAnswerKeyProcessing(k.id, req.user!.id, true);
  await audit(req, "answer_key.edit_text", "answer_key", k.id, { chars: b.text.length });
  return { ok: true };
}));
content.post("/answer-keys/:id/reprocess", staff, h(async (req) => {
  const k = await keyFor(req);
  if (k.status === "confirmed" && await one("SELECT 1 FROM assignments WHERE answer_key_id=? AND status!='draft'", [k.id])) throw badRequest("This key is used by published homework. Duplicate it to make changes.");
  await startAnswerKeyProcessing(k.id, req.user!.id, true);
  return { ok: true };
}));

const ItemBody = z.object({
  label: z.string().trim().min(1).max(20), prompt: z.string().max(2000).nullable().optional(), qtype: z.enum(["mcq", "truefalse", "short", "numeric", "math", "subjective"]),
  options: z.array(z.object({ id: z.string(), text: z.string() })).nullable().optional(), answer: z.string().max(4000).nullable().optional(), alternatives: z.array(z.string().max(500)).max(30).optional(),
  marks: z.number().min(0).max(100), unit: z.string().max(20).nullable().optional(), unit_required: z.boolean().optional(), tolerance: z.number().min(0).nullable().optional(),
  tolerance_pct: z.number().min(0).max(100).nullable().optional(), case_sensitive: z.boolean().optional(), accept_spelling: z.boolean().optional(), manual_only: z.boolean().optional(),
  rubric: z.string().max(4000).nullable().optional(), explanation: z.string().max(4000).nullable().optional(), instructions: z.string().max(2000).nullable().optional(),
  review_status: z.enum(["ready", "needs_review"]).optional(),
});
async function editableKey(req: any) {
  const k = await keyFor(req);
  if (k.status === "confirmed" && await one("SELECT 1 FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE a.answer_key_id=?", [k.id]))
    throw badRequest("Students have already submitted against this key. Duplicate it to make a new version.");
  return k;
}
const itemRow = (b: Partial<z.infer<typeof ItemBody>>) => {
  const { options, alternatives, ...rest } = b;
  return { ...rest, ...(options !== undefined ? { options_json: options ? JSON.stringify(options) : null } : {}), ...(alternatives !== undefined ? { alternatives_json: JSON.stringify(alternatives) } : {}) };
};
content.post("/answer-keys/:id/items", staff, h(async (req) => {
  const k = await editableKey(req);
  const b = parse(ItemBody, req.body);
  if (await one("SELECT 1 FROM key_items WHERE answer_key_id=? AND label=?", [k.id, b.label])) throw badRequest(`Question ${b.label} already exists.`);
  const pos = (await one<{ p: number }>("SELECT COALESCE(MAX(position),-1)+1 p FROM key_items WHERE answer_key_id=?", [k.id]))!.p;
  const id = uid("ki_");
  await insert("key_items", { id, answer_key_id: k.id, position: pos, review_status: "ready", ...itemRow(b) });
  await run("UPDATE answer_keys SET status=CASE WHEN status='confirmed' THEN 'review' ELSE status END, updated_at=? WHERE id=?", [nowIso(), k.id]);
  return { id };
}));
content.patch("/answer-keys/:id/items/:itemId", staff, h(async (req) => {
  const k = await editableKey(req);
  const it = await one<any>("SELECT * FROM key_items WHERE id=? AND answer_key_id=?", [req.params.itemId, k.id]);
  if (!it) throw notFound();
  const b = parse(ItemBody.partial(), req.body);
  if (b.label && b.label !== it.label && await one("SELECT 1 FROM key_items WHERE answer_key_id=? AND label=?", [k.id, b.label])) throw badRequest(`Question ${b.label} already exists.`);
  // Editing an item counts as the teacher reviewing it unless they explicitly leave it flagged.
  await update("key_items", it.id, { ...itemRow(b), review_status: b.review_status ?? "ready", review_reason: b.review_status === "needs_review" ? it.review_reason : null });
  await run("UPDATE answer_keys SET status=CASE WHEN status='confirmed' THEN 'review' ELSE status END, updated_at=? WHERE id=?", [nowIso(), k.id]);
  return { ok: true };
}));
// A picture for a question (diagram, graph, photo). Students see it with the question.
content.post("/answer-keys/:id/items/:itemId/image", staff, upload.single("file"), h(async (req) => {
  const k = await editableKey(req);
  const it = await one<any>("SELECT id FROM key_items WHERE id=? AND answer_key_id=?", [req.params.itemId, k.id]);
  if (!it) throw notFound();
  if (!req.file) throw badRequest("Choose an image.");
  const f = await storeFile(req.file.buffer, req.file.originalname || "image.png", req.user!.id, "question_image", ["png", "jpg", "webp"]);
  await run("UPDATE key_items SET image_file_id=? WHERE id=?", [f.id, it.id]);
  return { file_id: f.id };
}));
content.delete("/answer-keys/:id/items/:itemId/image", staff, h(async (req) => {
  const k = await editableKey(req);
  await run("UPDATE key_items SET image_file_id=NULL WHERE id=? AND answer_key_id=?", [req.params.itemId, k.id]);
  return { ok: true };
}));
// A gap-fill passage, word box or matching list shared by several questions.
const GroupBody = z.object({
  title: z.string().max(200).nullable().optional(), passage: z.string().max(10_000).nullable().optional(),
  bank: z.array(z.object({ id: z.string().min(1).max(10), text: z.string().trim().min(1).max(300) })).max(60).nullable().optional(),
});
content.patch("/answer-keys/:id/groups/:groupKey", staff, h(async (req) => {
  const k = await editableKey(req);
  const rows = await all<any>("SELECT id, group_json FROM key_items WHERE answer_key_id=? AND group_key=?", [k.id, req.params.groupKey]);
  if (!rows.length) throw notFound();
  const b = parse(GroupBody, req.body);
  const g = { ...parseJson<any>(rows[0].group_json, {}), ...Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined)) };
  if (g.passage) {
    const n = (String(g.passage).match(/\{\{\d+\}\}/g) ?? []).length;
    if (n !== rows.length) throw badRequest(`The passage has ${n} blank${n === 1 ? "" : "s"} but ${rows.length} question${rows.length === 1 ? "" : "s"}. Keep one {{n}} for each.`);
  }
  await run("UPDATE key_items SET group_json=? WHERE answer_key_id=? AND group_key=?", [JSON.stringify(g), k.id, req.params.groupKey]);
  await run("UPDATE answer_keys SET status=CASE WHEN status='confirmed' THEN 'review' ELSE status END, updated_at=? WHERE id=?", [nowIso(), k.id]);
  return { ok: true };
}));
content.delete("/answer-keys/:id/items/:itemId", staff, h(async (req) => {
  const k = await editableKey(req);
  const it = await one<any>("SELECT id, group_key, group_json FROM key_items WHERE id=? AND answer_key_id=?", [req.params.itemId, k.id]);
  // Removing one blank of a gap-fill passage: take its gap out of the text and renumber the rest.
  const g = it?.group_key ? parseJson<any>(it.group_json, null) : null;
  if (g?.passage) {
    const ids = (await all<any>("SELECT id FROM key_items WHERE answer_key_id=? AND group_key=? ORDER BY position", [k.id, it.group_key])).map((r) => r.id);
    const gone = ids.indexOf(it.id) + 1;
    g.passage = String(g.passage).replace(/\{\{(\d+)\}\}/g, (m: string, n: string) => (Number(n) === gone ? "____" : Number(n) > gone ? `{{${Number(n) - 1}}}` : m));
    await run("UPDATE key_items SET group_json=? WHERE answer_key_id=? AND group_key=?", [JSON.stringify(g), k.id, it.group_key]);
  }
  await run("DELETE FROM key_items WHERE id=? AND answer_key_id=?", [req.params.itemId, k.id]);
  await run("UPDATE answer_keys SET status=CASE WHEN status='confirmed' THEN 'review' ELSE status END, updated_at=? WHERE id=?", [nowIso(), k.id]);
  return { ok: true };
}));
content.post("/answer-keys/:id/confirm", staff, h(async (req) => {
  const k = await keyFor(req);
  const items = await keyItems(k.id);
  if (!items.length) throw badRequest("Add at least one answer before confirming.");
  const flagged = items.filter((i) => i.review_status === "needs_review");
  if (flagged.length) throw badRequest(`Check the flagged answers first: question ${flagged.map((i) => i.label).join(", ")}.`, { flagged: flagged.map((i) => i.id) });
  const missing = items.filter((i) => !i.manual_only && i.qtype !== "subjective" && !String(i.answer ?? "").trim());
  if (missing.length) throw badRequest(`Question ${missing.map((i) => i.label).join(", ")} has no answer. Add one or mark it "teacher marks by hand".`);
  await run("UPDATE answer_keys SET status='confirmed', confirmed_at=?, current_at=?, confirmed_by=?, updated_at=? WHERE id=?", [nowIso(), nowIso(), req.user!.id, nowIso(), k.id]);
  await audit(req, "answer_key.confirm", "answer_key", k.id, { items: items.length });
  return { ok: true };
}));
content.post("/answer-keys/:id/duplicate", staff, h(async (req) => {
  const k = await keyFor(req);
  const id = uid("ak_");
  await tx(async () => {
    await insert("answer_keys", { id, title: `${k.title} (copy)`, course_id: k.course_id, topic_id: k.topic_id, family_id: familyOf(k), owner_id: req.user!.id, source_file_id: k.source_file_id, status: "review", extraction_method: k.extraction_method, created_at: nowIso(), updated_at: nowIso() });
    for (const it of await all<any>("SELECT * FROM key_items WHERE answer_key_id=?", [k.id])) await insert("key_items", { ...it, id: uid("ki_"), answer_key_id: id });
  });
  return { id };
}));
content.delete("/answer-keys/:id", staff, h(async (req) => {
  const k = await keyFor(req);
  if (await one("SELECT 1 FROM assignments WHERE answer_key_id=?", [k.id])) throw badRequest("This key is attached to homework and can't be deleted.");
  await run("DELETE FROM answer_keys WHERE id=?", [k.id]);
  await audit(req, "answer_key.delete", "answer_key", k.id);
  return { ok: true };
}));

// ───────────────────────── rubrics
const Criterion = z.object({ id: z.string().min(1).max(30), label: z.string().trim().min(1).max(80), description: z.string().max(1000).optional().default(""), max: z.number().min(0.5).max(100) });
content.get("/rubrics", staff, h(async (req) => (await all<any>("SELECT * FROM rubrics WHERE owner_id=? OR ?='admin' ORDER BY created_at DESC", [req.user!.id, req.user!.role])).map((r) => ({ ...r, criteria: JSON.parse(r.criteria_json) }))));
content.post("/rubrics", staff, h(async (req) => {
  const b = parse(z.object({ title: z.string().trim().min(1).max(120), criteria: z.array(Criterion).min(1).max(12) }), req.body);
  const id = uid("rb_");
  await insert("rubrics", { id, title: b.title, owner_id: req.user!.id, criteria_json: JSON.stringify(b.criteria), created_at: nowIso() });
  return { id };
}));
content.patch("/rubrics/:id", staff, h(async (req) => {
  const r = await one<any>("SELECT * FROM rubrics WHERE id=?", [req.params.id]);
  if (!r || (r.owner_id !== req.user!.id && req.user!.role !== "admin")) throw notFound();
  if (await one("SELECT 1 FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE a.rubric_id=? AND s.rubric_scores_json IS NOT NULL", [r.id])) throw badRequest("This rubric has been used for marking. Create a new rubric instead.");
  const b = parse(z.object({ title: z.string().trim().min(1).max(120).optional(), criteria: z.array(Criterion).min(1).max(12).optional() }), req.body);
  await update("rubrics", r.id, { ...(b.title ? { title: b.title } : {}), ...(b.criteria ? { criteria_json: JSON.stringify(b.criteria) } : {}) });
  return { ok: true };
}));
export { isStaff };

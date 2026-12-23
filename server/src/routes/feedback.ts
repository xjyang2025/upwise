// Feedback to the administrator: words and one picture, from a student or a tutor. Nobody else can read it, and a
// student's tutor least of all. The sender sees only their own.
import { Router } from "express";
import { z } from "zod";
import { h, parse, upload } from "../lib/http.js";
import { all, inReal, insert, one, update } from "../lib/db.js";
import { requireRole } from "../lib/auth.js";
import { badRequest, HttpError, notFound, nowIso, uid } from "../lib/util.js";
import { sniff } from "../services/storage.js";
import { notify } from "../services/notify.js";
import { audit } from "../lib/audit.js";

export const feedback = Router();
const IMAGES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" }, MAX_MB = 8, PER_HOUR = 10;
const admin = requireRole("admin");

feedback.post("/feedback", requireRole("student", "teacher"), upload.single("image"), h(async (req) => {
  const b = parse(z.object({ kind: z.enum(["problem", "idea", "question", "other"]), message: z.string().trim().min(5, "Tell us a little more.").max(4000), page: z.string().max(200).optional() }), req.body);
  let image: Buffer | null = null, type: string | null = null;
  if (req.file) {
    if (req.file.size > MAX_MB * 1024 * 1024) throw badRequest("Pictures must be under 8 MB.");
    type = IMAGES[await sniff(req.file.buffer, req.file.originalname).catch(() => "")] ?? null; // by its bytes, not its name
    if (!type) throw badRequest("Attach a PNG, JPG or WebP picture.");
    image = req.file.buffer;
  }
  const u = req.user!, sample = !!req.sample, id = uid("fb_");
  // What a sample account sends goes to the real administrator too, marked as a sample, so they can see it arrive.
  await inReal(async () => {
    const hour = new Date(Date.now() - 36e5).toISOString();
    if (!sample && Number((await one<any>("SELECT COUNT(*) n FROM feedback WHERE user_id=? AND created_at>?", [u.id, hour])).n) >= PER_HOUR) throw new HttpError(429, "That's a lot of feedback at once. Please try again in an hour.", "too_many");
    await insert("feedback", { id, user_id: sample ? null : u.id, sender_name: u.name, sender_role: u.role, sample, kind: b.kind, message: b.message, page: b.page || null, image, image_type: type, created_at: nowIso() });
    for (const a of sample ? [{ id: req.admin!.id }] : await all<{ id: string }>("SELECT id FROM users WHERE role='admin' AND status='active'")) await notify(a.id, "feedback", `Feedback from ${u.name}`, b.message.slice(0, 140), "/admin/feedback", `feedback:${id}`);
  });
  return { id };
}));

const COLUMNS = "f.id, f.kind, f.message, f.status, f.created_at, f.image_type IS NOT NULL has_image";
feedback.get("/feedback/mine", requireRole("student", "teacher"), h(async (req) => await inReal(() => (req.sample
  ? all<any>(`SELECT ${COLUMNS} FROM feedback f WHERE f.sample=1 AND f.sender_name=? ORDER BY f.created_at DESC LIMIT 20`, [req.user!.name])
  : all<any>(`SELECT ${COLUMNS} FROM feedback f WHERE f.user_id=? ORDER BY f.created_at DESC LIMIT 20`, [req.user!.id])))));

feedback.get("/admin/feedback", admin, h(async () => {
  const rows = await all<any>(`SELECT ${COLUMNS}, f.user_id, f.sender_name, f.sender_role, f.sample, f.page, f.handled_at, h.name handled_by_name FROM feedback f LEFT JOIN users h ON h.id=f.handled_by ORDER BY (f.status='done'), f.created_at DESC LIMIT 500`);
  return { rows, fresh: rows.filter((r) => r.status === "new").length };
}));
feedback.patch("/admin/feedback/:id", admin, h(async (req) => {
  const { status } = parse(z.object({ status: z.enum(["new", "read", "done"]) }), req.body), id = String(req.params.id);
  if (!await one("SELECT 1 FROM feedback WHERE id=?", [id])) throw notFound();
  await update("feedback", id, { status, handled_by: req.user!.id, handled_at: nowIso() });
  await audit(req, "feedback.update", "feedback", id, { status });
  return { ok: true };
}));
/** The picture: administrators only. Answers "not found" to everyone else, like a feedback that isn't there. */
feedback.get("/admin/feedback/:id/image", h(async (req, res) => {
  const f = req.user!.role === "admin" ? await one<any>("SELECT image, image_type FROM feedback WHERE id=?", [String(req.params.id)]) : null;
  if (!f?.image) throw notFound();
  res.setHeader("Content-Type", f.image_type); res.setHeader("X-Content-Type-Options", "nosniff"); res.setHeader("Cache-Control", "private, no-store");
  res.send(Buffer.from(f.image));
}));

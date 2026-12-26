// Tidying many activities or answer keys at once: move, put away and bring back, and versions of one answer key.
// Nothing here deletes anything. Whatever can't be done is left as it was and reported with the reason.
import { Router } from "express";
import { z } from "zod";
import { h, parse } from "../lib/http.js";
import { all, lock, one, run, tx } from "../lib/db.js";
import { requireRole } from "../lib/auth.js";
import { badRequest, notFound, nowIso, uid } from "../lib/util.js";
import { teachesCourse } from "../lib/access.js";
import { audit } from "../lib/audit.js";
import { familyOf } from "../services/answerKeys.js";

export const library = Router();
const staff = requireRole("teacher", "admin");
const Ids = z.array(z.string()).min(1).max(500).transform((x) => [...new Set(x)]);
const Place = z.object({ ids: Ids, course_id: z.string(), topic_id: z.string().nullable() });
type Skipped = { id: string; title: string; reason: string };
const list = (xs: unknown[]) => xs.map(() => "?").join(",");

async function place(req: any) {
  const b = parse(Place, req.body);
  if (!await teachesCourse(req.user, b.course_id)) throw badRequest("Choose a course you teach.");
  if (b.topic_id && !await one("SELECT 1 FROM topics WHERE id=? AND course_id=?", [b.topic_id, b.course_id])) throw badRequest("That topic belongs to another course.");
  return b;
}
async function chosen(req: any, table: "activities" | "answer_keys", ids: string[]) {
  const rows = await all<any>(`SELECT * FROM ${table} WHERE id IN (${list(ids)})`, ids), u = req.user;
  const ok = new Map<string, boolean>();
  for (const c of new Set(rows.map((r) => r.course_id).filter(Boolean))) ok.set(c, await teachesCourse(u, c));
  if (rows.length !== ids.length || rows.some((r) => !(u.role === "admin" || ok.get(r.course_id) || (table === "answer_keys" && r.owner_id === u.id)))) throw notFound("Some of these no longer exist. Reload the page and try again.");
  return rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}
/** Runs over the rows in one transaction; a returned string is the reason a row was left alone. */
const each = (rows: any[], fn: (r: any) => Promise<string | void>) => tx(async () => {
  const skipped: Skipped[] = []; let done = 0;
  for (const r of rows) { const why = await fn(r); if (why) skipped.push({ id: r.id, title: r.title, reason: why }); else done++; }
  return { done, skipped };
});

// ───────────── activities
library.post("/activities/bulk/move", staff, h(async (req) => {
  const b = await place(req), rows = await chosen(req, "activities", b.ids);
  const r = await each(rows, async (x) => {
    // Classes, scores and homework belong to the old course, so only something nobody has used can change course.
    if (x.course_id !== b.course_id && await one("SELECT 1 FROM activity_classes WHERE activity_id=? UNION ALL SELECT 1 FROM activity_attempts WHERE activity_id=? UNION ALL SELECT 1 FROM assignments WHERE activity_id=?", [x.id, x.id, x.id]))
      return "Students or homework already use it, so it stays in its course.";
    await run("UPDATE activities SET course_id=?, topic_id=? WHERE id=?", [b.course_id, b.topic_id, x.id]);
  });
  await audit(req, "activity.bulk_move", "course", b.course_id, { ids: b.ids, topic_id: b.topic_id, done: r.done });
  return r;
}));
library.post("/activities/bulk/archive", staff, h(async (req) => {
  const { ids } = parse(z.object({ ids: Ids }), req.body);
  const r = await each(await chosen(req, "activities", ids), async (x) => {
    if (x.status === "generating") return "It's still being made.";
    if (await one("SELECT 1 FROM assignments WHERE activity_id=? AND status IN ('draft','published')", [x.id])) return "Homework that is still open or in draft uses it.";
    await run("UPDATE activities SET status='archived' WHERE id=?", [x.id]); // classes and scores stay, so bringing it back is exact
  });
  await audit(req, "activity.bulk_archive", "activity", undefined, { ids, done: r.done });
  return r;
}));
library.post("/activities/bulk/restore", staff, h(async (req) => {
  const { ids } = parse(z.object({ ids: Ids }), req.body);
  const r = await each(await chosen(req, "activities", ids), async (x) => {
    if (x.status !== "archived") return "It isn't archived.";
    const live = await one("SELECT 1 FROM activity_classes WHERE activity_id=? UNION ALL SELECT 1 FROM assignments WHERE activity_id=? AND status='published'", [x.id, x.id]);
    await run("UPDATE activities SET status=? WHERE id=?", [live ? "published" : x.error ? "failed" : "draft", x.id]);
  });
  await audit(req, "activity.bulk_restore", "activity", undefined, { ids, done: r.done });
  return r;
}));

// ───────────── answer keys
library.post("/answer-keys/bulk/move", staff, h(async (req) => {
  const b = await place(req), rows = await chosen(req, "answer_keys", b.ids);
  const r = await each(rows, async (k) => {
    if (k.course_id !== b.course_id && await one("SELECT 1 FROM assignments WHERE answer_key_id=? AND course_id<>?", [k.id, b.course_id])) return "Homework in its course uses it.";
    await run("UPDATE answer_keys SET course_id=?, topic_id=? WHERE id=?", [b.course_id, b.topic_id, k.id]);
  });
  await audit(req, "answer_key.bulk_move", "course", b.course_id, { ids: b.ids, topic_id: b.topic_id, done: r.done });
  return r;
}));
for (const [path, away] of [["archive", true], ["restore", false]] as const) library.post(`/answer-keys/bulk/${path}`, staff, h(async (req) => {
  const { ids } = parse(z.object({ ids: Ids }), req.body);
  // Marking reads a key by its id, so homework that uses an archived key carries on as before.
  const r = await each(await chosen(req, "answer_keys", ids), async (k) => {
    if (k.status === "processing") return "It's still being read.";
    if (away && await one("SELECT 1 FROM assignments WHERE answer_key_id=? AND status='draft'", [k.id])) return "Draft homework uses it.";
    await run("UPDATE answer_keys SET archived_at=? WHERE id=?", [away ? nowIso() : null, k.id]);
  });
  await audit(req, `answer_key.bulk_${path}`, "answer_key", undefined, { ids, done: r.done });
  return r;
}));
library.post("/answer-keys/bulk/group", staff, h(async (req) => {
  const { ids } = parse(z.object({ ids: Ids }), req.body), rows = await chosen(req, "answer_keys", ids);
  if (rows.length < 2) throw badRequest("Choose at least two keys to group.");
  if (new Set(rows.map((k) => k.course_id).filter(Boolean)).size > 1) throw badRequest("Versions of one key belong to one course. Choose keys from the same course.");
  const families = [...new Set(rows.map(familyOf))], root = familyOf([...rows].sort((a, b) => a.created_at.localeCompare(b.created_at))[0]);
  await tx(async () => { await lock("key-families"); await run(`UPDATE answer_keys SET family_id=? WHERE COALESCE(family_id, id) IN (${list(families)})`, [root, ...families]); });
  await audit(req, "answer_key.group", "answer_key", root, { ids });
  return { done: rows.length, skipped: [] };
}));
library.post("/answer-keys/:id/make-current", staff, h(async (req) => {
  const [k] = await chosen(req, "answer_keys", [req.params.id as string]);
  if (k.status !== "confirmed") throw badRequest("Confirm this version first. Only confirmed keys mark homework.");
  if (k.archived_at) throw badRequest("Bring this version back from the archive first.");
  await run("UPDATE answer_keys SET current_at=? WHERE id=?", [nowIso(), k.id]);
  await audit(req, "answer_key.make_current", "answer_key", k.id);
  return { ok: true };
}));
library.post("/answer-keys/:id/ungroup", staff, h(async (req) => {
  const [k] = await chosen(req, "answer_keys", [req.params.id as string]);
  await tx(async () => {
    await lock("key-families");
    // A fresh name, because the others may still be grouped under this key's own id.
    await run("UPDATE answer_keys SET family_id=? WHERE id=?", [uid("fam_"), k.id]);
  });
  await audit(req, "answer_key.ungroup", "answer_key", k.id);
  return { ok: true };
}));

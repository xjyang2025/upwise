// Deleting an account or a course for good. Each has two halves: what it would take with it (shown before anyone
// confirms), and the deletion itself, which is one transaction: everything goes, or nothing does.
import { all, one, run, tx } from "../lib/db.js";

const n = async (sql: string, p: unknown[]) => Number((await one<any>(`SELECT COUNT(*) n ${sql}`, p))!.n);
const money = async (sql: string, p: unknown[]) => { const r = (await one<any>(`SELECT COUNT(*) n, COALESCE(SUM(f.amount_cents), 0) c FROM fee_payments f ${sql}`, p))!; return { payments: Number(r.n), payments_cents: Number(r.c) }; };
const list = (ids: string[]) => ids.map(() => "?").join(",");

/** Removes files nothing points at any more, and the stored bytes when no other file shares them. */
async function dropFiles(ids: (string | null)[]) {
  for (const id of new Set(ids.filter(Boolean) as string[])) {
    const f = await one<any>("SELECT id, sha256 FROM files WHERE id=?", [id]);
    if (!f || await one("SELECT 1 FROM materials WHERE file_id=? UNION ALL SELECT 1 FROM submissions WHERE file_id=? UNION ALL SELECT 1 FROM answer_keys WHERE source_file_id=? UNION ALL SELECT 1 FROM key_items WHERE image_file_id=?", [id, id, id, id])) continue;
    await run("DELETE FROM files WHERE id=?", [id]);
    if (!await one("SELECT 1 FROM files WHERE sha256=?", [f.sha256])) for (const t of ["file_blobs", "extractions"]) await run(`DELETE FROM ${t} WHERE sha256=?`, [f.sha256]);
  }
}
/** Columns that name who made something and would stop a person from being deleted. Read from the database, so a new table can't be forgotten. */
const madeBy = () => all<{ t: string; c: string }>(`SELECT k.conrelid::regclass::text t, a.attname c FROM pg_constraint k JOIN pg_attribute a ON a.attrelid=k.conrelid AND a.attnum=k.conkey[1]
  WHERE k.contype='f' AND k.confrelid='users'::regclass AND k.confdeltype='a'`);
const privateThreads = (id: string) => all<{ id: string }>("SELECT t.id FROM threads t WHERE EXISTS (SELECT 1 FROM thread_participants p WHERE p.thread_id=t.id AND p.user_id=?) AND (SELECT COUNT(*) FROM thread_participants p WHERE p.thread_id=t.id) <= 2", [id]);

/** `lose` disappears with the account. `move` was made for other people, so it stays and passes to whoever takes over. */
export async function userDeletion(id: string) {
  const lose = {
    submissions: await n("FROM submissions WHERE student_id=? AND status<>'draft'", [id]), marks: await n("FROM submissions WHERE student_id=? AND score IS NOT NULL", [id]), files: await n("FROM submissions WHERE student_id=? AND file_id IS NOT NULL", [id]),
    attendance: await n("FROM attendance WHERE student_id=?", [id]), activities: await n("FROM activity_attempts WHERE student_id=?", [id]), reports: await n("FROM reports WHERE student_id=?", [id]),
    ...await money("WHERE f.student_id=?", [id]), pets: await n("FROM pets WHERE student_id=?", [id]), conversations: (await privateThreads(id)).length, feedback: await n("FROM feedback WHERE user_id=?", [id]),
  };
  const move = {
    classes: await n("FROM classes WHERE teacher_id=?", [id]), assignments: await n("FROM assignments WHERE created_by=?", [id]), materials: await n("FROM materials WHERE uploaded_by=?", [id]), activities: await n("FROM activities WHERE created_by=?", [id]),
    answer_keys: await n("FROM answer_keys WHERE owner_id=?", [id]), reports: await n("FROM reports WHERE author_id=? AND student_id<>?", [id, id]), payments: await n("FROM fee_payments WHERE recorded_by=? AND student_id<>?", [id, id]), announcements: await n("FROM announcements WHERE author_id=?", [id]),
  };
  return { lose, move };
}
export async function deleteUser(id: string, heir: string) {
  await tx(async () => {
    const work = await all<any>("SELECT file_id FROM submissions WHERE student_id=?", [id]);
    for (const t of await privateThreads(id)) await run("DELETE FROM threads WHERE id=?", [t.id]);
    await run("DELETE FROM feedback WHERE user_id=?", [id]);
    await run("DELETE FROM messages WHERE sender_id=?", [id]);
    await run("DELETE FROM submission_comments WHERE author_id=? AND submission_id IN (SELECT id FROM submissions WHERE student_id=?)", [id, id]);
    await run("DELETE FROM writing_sessions WHERE student_id=?", [id]);
    await run("DELETE FROM submissions WHERE student_id=?", [id]);
    await dropFiles(work.map((w) => w.file_id));
    await run("UPDATE classes SET teacher_id=? WHERE teacher_id=?", [heir, id]);
    for (const { t, c } of await madeBy()) await run(`UPDATE ${t} SET ${c}=? WHERE ${c}=?`, [heir, id]);
    const u = await one<any>("SELECT u.email, p.guardian_email FROM users u LEFT JOIN student_profiles p ON p.user_id=u.id WHERE u.id=?", [id]);
    for (const e of [u?.email, u?.guardian_email]) if (e && !await one("SELECT 1 FROM users u LEFT JOIN student_profiles p ON p.user_id=u.id WHERE u.id<>? AND (lower(u.email)=lower(?) OR lower(p.guardian_email)=lower(?))", [id, e, e])) await run("DELETE FROM outbound_emails WHERE lower(to_email)=lower(?)", [e]);
    await run("DELETE FROM users WHERE id=?", [id]);
  });
}

const ownKeys = (id: string) => all<{ id: string; source_file_id: string | null }>("SELECT id, source_file_id FROM answer_keys k WHERE course_id=? AND NOT EXISTS (SELECT 1 FROM assignments a WHERE a.answer_key_id=k.id AND a.course_id<>?)", [id, id]);
export async function courseDeletion(id: string) {
  const work = "FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE a.course_id=?";
  return { lose: {
    classes: await n("FROM classes WHERE course_id=?", [id]), students: Number((await one<any>("SELECT COUNT(DISTINCT e.student_id) n FROM enrolments e JOIN classes k ON k.id=e.class_id WHERE k.course_id=? AND e.status='active'", [id]))!.n),
    lessons: await n("FROM lessons l JOIN classes k ON k.id=l.class_id WHERE k.course_id=?", [id]), attendance: await n("FROM attendance t JOIN lessons l ON l.id=t.lesson_id JOIN classes k ON k.id=l.class_id WHERE k.course_id=?", [id]),
    assignments: await n("FROM assignments WHERE course_id=?", [id]), submissions: await n(`${work} AND s.status<>'draft'`, [id]), marks: await n(`${work} AND s.score IS NOT NULL`, [id]),
    materials: await n("FROM materials WHERE course_id=?", [id]), files: await n(`${work} AND s.file_id IS NOT NULL`, [id]) + await n("FROM materials WHERE course_id=? AND file_id IS NOT NULL", [id]), activities: await n("FROM activities WHERE course_id=?", [id]), answer_keys: (await ownKeys(id)).length,
    ...await money("JOIN classes k ON k.id=f.class_id WHERE k.course_id=?", [id]),
  } };
}
export async function deleteCourse(id: string) {
  await tx(async () => {
    const keys = await ownKeys(id), ids = keys.map((k) => k.id);
    const files = [...(await all<any>("SELECT s.file_id f FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE a.course_id=? UNION SELECT file_id FROM materials WHERE course_id=?", [id, id])).map((r) => r.f), ...keys.map((k) => k.source_file_id),
      ...(ids.length ? (await all<any>(`SELECT image_file_id f FROM key_items WHERE answer_key_id IN (${list(ids)})`, ids)).map((r) => r.f) : [])];
    await run("DELETE FROM writing_sessions WHERE assignment_id IN (SELECT id FROM assignments WHERE course_id=?)", [id]);
    await run("DELETE FROM assignments WHERE course_id=?", [id]);
    if (ids.length) await run(`DELETE FROM answer_keys WHERE id IN (${list(ids)})`, ids);
    await run("DELETE FROM classes WHERE course_id=?", [id]);
    await run("DELETE FROM courses WHERE id=?", [id]);
    await dropFiles(files);
  });
}

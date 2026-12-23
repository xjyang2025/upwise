// One search box for everything a person may open. Results follow the same access rules as the pages they link to:
// students see their own classes, published work and visible materials; teachers see what they teach; admins see the centre.
import { Router } from "express";
import { z } from "zod";
import { h, parse } from "../lib/http.js";
import { all } from "../lib/db.js";
import { nowIso } from "../lib/util.js";
import { staffClassIds, studentClassIds } from "../lib/access.js";

export const search = Router();
type Hit = { type: string; id: string; title: string; sub: string | null; link: string };
const inList = (ids: unknown[]) => ids.map(() => "?").join(",") || "''";
const EACH = 5;

search.get("/search", h(async (req): Promise<Hit[]> => {
  const { q } = parse(z.object({ q: z.string().trim().max(80).default("") }), req.query);
  if (q.length < 2) return [];
  const u = req.user!, student = u.role === "student", admin = u.role === "admin";
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const cls = student ? await studentClassIds(u.id) : await staffClassIds(u);
  if (!cls.length && !admin) return [];
  const courses = admin ? (await all<any>("SELECT id FROM courses")).map((c) => c.id) : (await all<any>(`SELECT DISTINCT course_id id FROM classes WHERE id IN (${inList(cls)})`, cls)).map((c) => c.id);
  const none = Promise.resolve([] as any[]);
  const [people, classes, crs, asg, mats, acts, keys] = await Promise.all([
    student ? none : admin
      ? all<any>(`SELECT id, name, role, email FROM users WHERE status='active' AND (name ILIKE ? OR email ILIKE ?) ORDER BY name LIMIT ${EACH}`, [like, like])
      : all<any>(`SELECT DISTINCT u.id, u.name, u.role, (SELECT string_agg(k.name, ', ') FROM enrolments x JOIN classes k ON k.id=x.class_id WHERE x.student_id=u.id AND x.status='active' AND x.class_id IN (${inList(cls)})) email
          FROM users u JOIN enrolments e ON e.student_id=u.id WHERE e.class_id IN (${inList(cls)}) AND u.name ILIKE ? ORDER BY u.name LIMIT ${EACH}`, [...cls, ...cls, like]),
    student ? none : all<any>(`SELECT k.id, k.name, c.name course FROM classes k JOIN courses c ON c.id=k.course_id WHERE k.id IN (${inList(cls)}) AND (k.name ILIKE ? OR c.name ILIKE ?) ORDER BY k.name LIMIT ${EACH}`, [...cls, like, like]),
    student ? all<any>(`SELECT id, name, subject FROM courses WHERE id IN (${inList(courses)}) AND (name ILIKE ? OR subject ILIKE ?) ORDER BY name LIMIT ${EACH}`, [...courses, like, like]) : none,
    all<any>(`SELECT DISTINCT a.id, a.title, a.due_at, a.status, c.name course FROM assignments a JOIN courses c ON c.id=a.course_id JOIN assignment_classes ac ON ac.assignment_id=a.id
      WHERE ac.class_id IN (${inList(cls)}) AND a.title ILIKE ? ${student ? "AND a.status!='draft' AND (a.available_from IS NULL OR a.available_from <= ?) AND (NOT EXISTS (SELECT 1 FROM assignment_students s WHERE s.assignment_id=a.id) OR EXISTS (SELECT 1 FROM assignment_students s WHERE s.assignment_id=a.id AND s.student_id=?))" : ""}
      ORDER BY a.due_at DESC LIMIT ${EACH}`, student ? [...cls, like, nowIso(), u.id] : [...cls, like]),
    all<any>(`SELECT m.id, m.title, c.name course FROM materials m JOIN courses c ON c.id=m.course_id WHERE m.course_id IN (${inList(courses)}) AND (m.title ILIKE ? OR m.description ILIKE ?) ${student ? "AND m.visible=1" : ""} ORDER BY m.created_at DESC LIMIT ${EACH}`, [...courses, like, like]),
    student
      ? all<any>(`SELECT DISTINCT x.id, x.title, c.name course FROM activities x JOIN activity_classes ac ON ac.activity_id=x.id JOIN courses c ON c.id=x.course_id WHERE ac.class_id IN (${inList(cls)}) AND x.status='published' AND x.title ILIKE ? ORDER BY x.title LIMIT ${EACH}`, [...cls, like])
      : all<any>(`SELECT x.id, x.title, c.name course FROM activities x JOIN courses c ON c.id=x.course_id WHERE x.course_id IN (${inList(courses)}) AND x.status!='archived' AND x.title ILIKE ? ORDER BY x.title LIMIT ${EACH}`, [...courses, like]),
    student ? none : all<any>(`SELECT id, title FROM answer_keys WHERE ${admin ? "" : "owner_id=? AND "}title ILIKE ? ORDER BY title LIMIT ${EACH}`, admin ? [like] : [u.id, like]),
  ]);
  return [
    ...people.map((p) => ({ type: p.role === "student" ? "student" : "person", id: p.id, title: p.name, sub: p.email, link: p.role === "student" ? `/teach/students/${p.id}` : "/admin/users" })),
    ...classes.map((k) => ({ type: "class", id: k.id, title: k.name, sub: k.course, link: `/teach/classes/${k.id}` })),
    ...crs.map((c) => ({ type: "course", id: c.id, title: c.name, sub: c.subject, link: `/courses/${c.id}` })),
    ...asg.map((a) => ({ type: "assignment", id: a.id, title: a.title, sub: a.status === "draft" ? `${a.course} · Draft` : a.course, link: student ? `/homework/${a.id}` : `/teach/assignments/${a.id}` })),
    ...mats.map((m) => ({ type: "material", id: m.id, title: m.title, sub: m.course, link: `/materials/${m.id}` })),
    ...acts.map((x) => ({ type: "activity", id: x.id, title: x.title, sub: x.course, link: student ? `/play/${x.id}` : `/teach/activities/${x.id}` })),
    ...keys.map((k) => ({ type: "key", id: k.id, title: k.title, sub: null, link: `/teach/answer-keys/${k.id}` })),
  ];
}));

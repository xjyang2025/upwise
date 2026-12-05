// Resource-level access rules. Every route that touches academic data goes through these.
import { one, all } from "./db.js";
import type { AuthUser } from "./auth.js";
import { forbidden, notFound } from "./util.js";

export const isStaff = (u: AuthUser) => u.role === "teacher" || u.role === "admin";

export async function teachesClass(u: AuthUser, classId: string) {
  if (u.role === "admin") return true;
  if (u.role !== "teacher") return false;
  return !!await one("SELECT 1 FROM classes WHERE id = ? AND teacher_id = ?", [classId, u.id]);
}
export async function teachesCourse(u: AuthUser, courseId: string) {
  if (u.role === "admin") return true;
  if (u.role !== "teacher") return false;
  return !!await one("SELECT 1 FROM classes WHERE course_id = ? AND teacher_id = ? AND archived = 0", [courseId, u.id]);
}
export async function enrolledInCourse(studentId: string, courseId: string) {
  return !!await one("SELECT 1 FROM enrolments e JOIN classes c ON c.id = e.class_id WHERE e.student_id = ? AND c.course_id = ? AND e.status = 'active'", [studentId, courseId]);
}
export async function canViewCourse(u: AuthUser, courseId: string) {
  return u.role === "student" ? await enrolledInCourse(u.id, courseId) : await teachesCourse(u, courseId);
}
export async function canViewStudent(u: AuthUser, studentId: string) {
  if (u.role === "admin" || u.id === studentId) return true;
  if (u.role !== "teacher") return false;
  return !!await one("SELECT 1 FROM enrolments e JOIN classes c ON c.id = e.class_id WHERE e.student_id = ? AND c.teacher_id = ?", [studentId, u.id]);
}
/** Classes a teacher teaches (all for admin). */
export async function staffClassIds(u: AuthUser): Promise<string[]> {
  if (u.role === "admin") return (await all<{ id: string }>("SELECT id FROM classes WHERE archived = 0")).map((r) => r.id);
  return (await all<{ id: string }>("SELECT id FROM classes WHERE teacher_id = ? AND archived = 0", [u.id])).map((r) => r.id);
}
export async function studentClassIds(studentId: string): Promise<string[]> {
  return (await all<{ class_id: string }>("SELECT class_id FROM enrolments WHERE student_id = ? AND status = 'active'", [studentId])).map((r) => r.class_id);
}

export async function assignmentFor(u: AuthUser, assignmentId: string) {
  const a = await one<any>("SELECT * FROM assignments WHERE id = ?", [assignmentId]);
  if (!a) throw notFound("Assignment not found.");
  if (u.role === "admin") return a;
  if (u.role === "teacher") {
    const ok = a.created_by === u.id || !!await one("SELECT 1 FROM assignment_classes ac JOIN classes c ON c.id = ac.class_id WHERE ac.assignment_id = ? AND c.teacher_id = ?", [a.id, u.id]);
    if (!ok) throw forbidden();
    return a;
  }
  if (a.status === "draft" || !await isRecipient(a.id, u.id)) throw notFound("Assignment not found.");
  return a;
}

export async function isRecipient(assignmentId: string, studentId: string) {
  const targeted = (await one<{ n: number }>("SELECT COUNT(*) n FROM assignment_students WHERE assignment_id = ?", [assignmentId]))!.n;
  if (targeted) return !!await one("SELECT 1 FROM assignment_students WHERE assignment_id = ? AND student_id = ?", [assignmentId, studentId]);
  return !!await one(`SELECT 1 FROM assignment_classes ac JOIN enrolments e ON e.class_id = ac.class_id
    WHERE ac.assignment_id = ? AND e.student_id = ? AND e.status = 'active'`, [assignmentId, studentId]);
}
export async function recipientsOf(assignmentId: string): Promise<{ id: string; name: string; class_id: string }[]> {
  const targeted = await all<any>(`SELECT u.id, u.name, (SELECT ac.class_id FROM assignment_classes ac JOIN enrolments e ON e.class_id = ac.class_id AND e.student_id = u.id WHERE ac.assignment_id = s.assignment_id LIMIT 1) class_id
    FROM assignment_students s JOIN users u ON u.id = s.student_id WHERE s.assignment_id = ? ORDER BY u.name`, [assignmentId]);
  if (targeted.length) return targeted;
  return await all(`SELECT u.id, u.name, MIN(e.class_id) class_id FROM assignment_classes ac JOIN enrolments e ON e.class_id = ac.class_id AND e.status = 'active'
    JOIN users u ON u.id = e.student_id AND u.status = 'active' WHERE ac.assignment_id = ? GROUP BY u.id ORDER BY u.name`, [assignmentId]);
}

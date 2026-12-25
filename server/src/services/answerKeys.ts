// Answer keys as a tidy list: where each one is used, which topic it belongs to, and which version of a key is current.
import { all } from "../lib/db.js";
import { parseJson } from "../lib/util.js";

export interface KeyUse { kind: "homework" | "activity"; id: string; title: string; status: string }
export const familyOf = (k: { id: string; family_id?: string | null }) => k.family_id ?? k.id;

/** The version to use: the confirmed one confirmed (or chosen) last. With none confirmed, the newest. */
export function currentOf<T extends { id: string; status: string; created_at: string; current_at?: string | null; archived_at?: string | null }>(versions: T[]): T {
  const live = versions.filter((v) => !v.archived_at), pool = live.length ? live : versions;
  const confirmed = pool.filter((v) => v.status === "confirmed");
  const at = (v: T) => (confirmed.length ? v.current_at ?? "" : v.created_at);
  return [...(confirmed.length ? confirmed : pool)].sort((a, b) => at(b).localeCompare(at(a)) || b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))[0];
}

/** Adds to each key: uses, classes, folder (course and topic), last_used, and its place among its versions. */
export async function describeKeys(keys: any[]) {
  if (!keys.length) return [];
  const ids = keys.map((k) => k.id), marks = ids.map(() => "?").join(",");
  const [hw, hwClasses, acts] = await Promise.all([
    all<any>(`SELECT id, answer_key_id k, title, status, course_id, topic_id, created_at FROM assignments WHERE answer_key_id IN (${marks}) ORDER BY created_at DESC`, ids),
    all<any>(`SELECT DISTINCT a.answer_key_id k, ac.class_id FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id WHERE a.answer_key_id IN (${marks})`, ids),
    all<any>(`SELECT id, (settings_json::jsonb)->>'answer_key_id' k, title, status, course_id, topic_id, created_at FROM activities WHERE status<>'archived' AND (settings_json::jsonb)->>'answer_key_id' IN (${marks}) ORDER BY created_at DESC`, ids),
  ]);
  const topics = new Map((await all<any>("SELECT t.id, t.title, t.position, t.course_id, c.name course_name, c.colour FROM topics t JOIN courses c ON c.id=t.course_id")).map((t) => [t.id, t]));
  const courses = new Map((await all<any>("SELECT id, name, colour FROM courses")).map((c) => [c.id, c]));
  const by = <T extends { k: string }>(rows: T[]) => { const m = new Map<string, T[]>(); for (const r of rows) m.set(r.k, [...(m.get(r.k) ?? []), r]); return m; };
  const H = by(hw), C = by(hwClasses), A = by(acts);
  const families = new Map<string, any[]>();
  for (const k of keys) families.set(familyOf(k), [...(families.get(familyOf(k)) ?? []), k]);
  return keys.map((k) => {
    const h = H.get(k.id) ?? [], a = A.get(k.id) ?? [], used = [...h, ...a];
    // A key keeps its own course and topic. Without one it sits where the work that uses it sits.
    const course = k.course_id ?? used[0]?.course_id ?? null;
    const topic = topics.get([k.topic_id, ...used.map((u) => u.topic_id)].find((t) => t && topics.get(t)?.course_id === course));
    const all = [...families.get(familyOf(k))!].sort((x, y) => x.created_at.localeCompare(y.created_at) || x.id.localeCompare(y.id));
    return {
      ...k, notes: parseJson(k.error, []), course_id: course, course_name: courses.get(course)?.name ?? null, colour: courses.get(course)?.colour ?? null, own_course: !!k.course_id,
      topic_id: topic?.id ?? null, topic_title: topic?.title ?? null, topic_position: topic?.position ?? null,
      uses: [...h.map((u) => ({ kind: "homework", id: u.id, title: u.title, status: u.status })), ...a.map((u) => ({ kind: "activity", id: u.id, title: u.title, status: u.status }))] as KeyUse[],
      used_by: h.length, class_ids: (C.get(k.id) ?? []).map((c) => c.class_id), last_used: used.map((u) => u.created_at).sort().at(-1) ?? null,
      family: familyOf(k), version: all.findIndex((v) => v.id === k.id) + 1, versions: all.length, current: currentOf(all).id === k.id,
    };
  });
}

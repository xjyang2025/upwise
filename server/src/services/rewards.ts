// Rewards are written through a ledger with UNIQUE(student, source_key): the same event can never pay twice.
// Coins can never go negative (CHECK constraint + explicit validation on spend).
import { one, run, all, tx, insert } from "../lib/db.js";
import { config } from "../lib/config.js";
import { addDays, dayKey, nowIso, uid } from "../lib/util.js";
import { getSettings } from "../lib/settings.js";
import { notify } from "./notify.js";
import { addBond, foodFor, giveFood, petEvent, petLearned } from "./pets.js";
import { CATALOG } from "./catalog.js";

export const today = () => dayKey(new Date(), config.timezone);
export const xpForLevel = (l: number) => 25 * (l - 1) * (l + 2);
export const levelForXp = (x: number) => Math.max(1, Math.floor((-1 + Math.sqrt(1 + 4 * (2 + Math.max(0, x) / 25))) / 2));

export async function ensureStats(studentId: string) {
  await run("INSERT INTO student_stats (student_id) VALUES (?) ON CONFLICT DO NOTHING", [studentId]);
  return (await one<any>("SELECT * FROM student_stats WHERE student_id = ?", [studentId]))!;
}

/** Grant once. Returns true if this call actually paid out. */
export async function grant(studentId: string, sourceKey: string, xp: number, coins: number, reason: string, bond = 0): Promise<boolean> {
  return await tx(async () => {
    await ensureStats(studentId);
    const r = await run("INSERT INTO reward_ledger (id, student_id, source_key, xp, coins, bond, reason, created_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
      [uid("rw_"), studentId, sourceKey, xp, coins, bond, reason, nowIso()]);
    if (!r.changes) return false;
    const before = (await one<any>("SELECT xp FROM student_stats WHERE student_id = ?", [studentId]))!.xp;
    await run("UPDATE student_stats SET xp = xp + ?, coins = coins + ? WHERE student_id = ?", [Math.max(0, xp), Math.max(0, coins), studentId]);
    if (bond) await addBond(studentId, bond);
    await giveFood(studentId, foodFor(sourceKey));
    const lb = levelForXp(before), la = levelForXp(before + xp);
    if (la > lb) { await notify(studentId, "level", `Level up! You're now level ${la}`, "New shop items may have unlocked.", "/pet/shop", `level:${la}`); await petEvent(studentId, "celebrate"); }
    return true;
  });
}

export async function spend(studentId: string, coins: number) {
  const s = await ensureStats(studentId);
  if (coins < 0 || s.coins < coins) return false;
  return (await run("UPDATE student_stats SET coins = coins - ? WHERE student_id = ? AND coins >= ?", [coins, studentId, coins])).changes === 1;
}

/** Called on any meaningful learning action. Keeps the daily streak (with forgiving shields). */
export async function touchStreak(studentId: string) {
  await petLearned(studentId);
  const s = await ensureStats(studentId), d = today();
  if (s.last_active_date === d) return;
  let streak = 1, shields = s.shields;
  if (s.last_active_date === addDays(d, -1)) streak = s.streak + 1;
  else if (s.last_active_date === addDays(d, -2) && shields > 0) { streak = s.streak + 1; shields--; await notify(studentId, "streak", "A streak shield saved your streak!", null, "/me", `shield:${d}`); }
  await run("UPDATE student_stats SET streak = ?, longest_streak = GREATEST(longest_streak, ?), last_active_date = ?, shields = ? WHERE student_id = ?", [streak, streak, d, shields, studentId]);
  if (streak === 7 || streak === 30) await checkAchievements(studentId);
}

export async function bump(studentId: string, key: string, n = 1) {
  await run("INSERT INTO daily_counters (student_id, day, key, n) VALUES (?,?,?,?) ON CONFLICT(student_id, day, key) DO UPDATE SET n = daily_counters.n + excluded.n", [studentId, today(), key, n]);
}

export async function missions(studentId: string) {
  const d = today(), defs = (await getSettings()).missions;
  const [counters, claims] = await Promise.all([
    all<{ key: string; n: number }>("SELECT key, n FROM daily_counters WHERE student_id=? AND day=?", [studentId, d]),
    all<{ source_key: string }>("SELECT source_key FROM reward_ledger WHERE student_id=? AND source_key LIKE ?", [studentId, `mission:%:${d}`]),
  ]);
  const claimed = new Set(claims.map((r) => r.source_key));
  return defs.map((m: any) => {
    const progress = Math.min(m.target, counters.find((r) => r.key === m.code)?.n ?? 0);
    return { ...m, progress, done: progress >= m.target, claimed: claimed.has(`mission:${m.code}:${d}`) };
  });
}
export async function claimMission(studentId: string, code: string) {
  const m = (await missions(studentId)).find((x) => x.code === code);
  if (!m) return { ok: false, error: "Unknown mission." };
  if (!m.done) return { ok: false, error: "This mission isn't finished yet." };
  const paid = await grant(studentId, `mission:${code}:${today()}`, m.xp, m.coins, `Mission: ${m.label}`, 5);
  return { ok: paid, error: paid ? undefined : "Already claimed today." };
}

// ───────────── achievements
export const ACHIEVEMENTS = [
  { code: "first_homework", icon: "note", title: "First hand-in", desc: "Submit your first homework.", coins: 20 },
  { code: "early_bird", icon: "clock", title: "Early bird", desc: "Submit homework more than a day before it's due.", coins: 20 },
  { code: "streak_7", icon: "flame", title: "Week warrior", desc: "Learn 7 days in a row.", coins: 50 },
  { code: "streak_30", icon: "flame", title: "Unstoppable", desc: "Learn 30 days in a row.", coins: 150 },
  { code: "perfect_1", icon: "star", title: "Flawless", desc: "Get full marks on an activity.", coins: 15 },
  { code: "perfect_5", icon: "star", title: "Star student", desc: "Get full marks on 5 activities.", coins: 60 },
  { code: "activities_10", icon: "gamepad", title: "Practice makes progress", desc: "Complete 10 activities.", coins: 40 },
  { code: "mistakes_10", icon: "brain", title: "Learn from mistakes", desc: "Master 10 cards in your mistake notebook.", coins: 50 },
  { code: "improver", icon: "trend", title: "On the rise", desc: "Improve a topic score by 20 points or more.", coins: 50 },
  { code: "halfway", icon: "flag", title: "Halfway hero", desc: "Complete half the work in a course.", coins: 80 },
  { code: "carer_7", icon: "paw", title: "Good company", desc: "Feed your pet 7 days in a row.", coins: 40 },
  { code: "comeback", icon: "heart", title: "Comeback", desc: "Nurse your pet back to health.", coins: 20 },
  { code: "writer", icon: "edit", title: "Wordsmith", desc: "Submit a timed essay.", coins: 30 },
] as const;

export async function award(studentId: string, code: string) {
  const a = ACHIEVEMENTS.find((x) => x.code === code);
  if (!a) return false;
  const r = await run("INSERT INTO student_achievements (student_id, code, earned_at) VALUES (?,?,?) ON CONFLICT DO NOTHING", [studentId, code, nowIso()]);
  if (!r.changes) return false;
  await grant(studentId, `ach:${code}`, 0, a.coins, `Achievement: ${a.title}`, 10);
  const unlock = CATALOG.find((i) => i.earned === code);
  if (unlock) await run("INSERT INTO inventory (student_id, item_code, qty, acquired_at) VALUES (?,?,1,?) ON CONFLICT DO NOTHING", [studentId, unlock.code, nowIso()]);
  await notify(studentId, "achievement", `Achievement unlocked: ${a.title}`, unlock ? `${a.desc} You also unlocked "${unlock.name}" for your pet's room!` : a.desc, "/me", `ach:${code}`);
  await petEvent(studentId, "celebrate");
  return true;
}

export async function checkAchievements(studentId: string) {
  const n = async (sql: string, p: any = [studentId]) => (await one<{ n: number }>(sql, p))!.n;
  const s = await ensureStats(studentId);
  if (await n("SELECT COUNT(*) n FROM submissions WHERE student_id=? AND submitted_at IS NOT NULL") >= 1) await award(studentId, "first_homework");
  if (await n(`SELECT COUNT(*) n FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE s.student_id=? AND s.submitted_at IS NOT NULL AND a.due_at::timestamptz - s.submitted_at::timestamptz > interval '1 day'`) >= 1) await award(studentId, "early_bird");
  if (s.longest_streak >= 7) await award(studentId, "streak_7");
  if (s.longest_streak >= 30) await award(studentId, "streak_30");
  if (await n("SELECT COUNT(*) n FROM pets WHERE student_id=? AND best_care_streak>=7") >= 1) await award(studentId, "carer_7");
  const perfect = await n("SELECT COUNT(DISTINCT activity_id) n FROM activity_attempts WHERE student_id=? AND finished_at IS NOT NULL AND counts=1 AND max_score > 0 AND score >= max_score");
  if (perfect >= 1) await award(studentId, "perfect_1");
  if (perfect >= 5) await award(studentId, "perfect_5");
  if (await n("SELECT COUNT(DISTINCT activity_id) n FROM activity_attempts WHERE student_id=? AND finished_at IS NOT NULL") >= 10) await award(studentId, "activities_10");
  if (await n("SELECT COUNT(*) n FROM mistakes WHERE student_id=? AND mastered=1") >= 10) await award(studentId, "mistakes_10");
  if (await n("SELECT COUNT(*) n FROM submissions s JOIN assignments a ON a.id = s.assignment_id WHERE s.student_id=? AND (a.kind='essay' OR a.kind='mixed' AND COALESCE(s.text_plain,'') <> '') AND s.submitted_at IS NOT NULL") >= 1) await award(studentId, "writer");
  // Halfway: in some course, ≥50% of published work for the student is done (released homework or finished activity).
  for (const c of await all<{ course_id: string }>("SELECT DISTINCT c.course_id FROM enrolments e JOIN classes c ON c.id=e.class_id WHERE e.student_id=? AND e.status='active'", [studentId])) {
    const total = await n(`SELECT (SELECT COUNT(DISTINCT a.id) FROM assignments a JOIN assignment_classes ac ON ac.assignment_id=a.id JOIN enrolments e ON e.class_id=ac.class_id AND e.student_id=@s WHERE a.course_id=@c AND a.status='published')
      + (SELECT COUNT(DISTINCT x.id) FROM activities x JOIN activity_classes ac ON ac.activity_id=x.id JOIN enrolments e ON e.class_id=ac.class_id AND e.student_id=@s WHERE x.course_id=@c AND x.status='published') n`, { s: studentId, c: c.course_id } as any);
    const done = await n(`SELECT (SELECT COUNT(DISTINCT s.assignment_id) FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE s.student_id=@s AND a.course_id=@c AND s.submitted_at IS NOT NULL)
      + (SELECT COUNT(DISTINCT t.activity_id) FROM activity_attempts t JOIN activities x ON x.id=t.activity_id WHERE t.student_id=@s AND x.course_id=@c AND t.finished_at IS NOT NULL) n`, { s: studentId, c: c.course_id } as any);
    if (total >= 4 && done / total >= 0.5) await award(studentId, "halfway");
  }
}

/** Rewards for a released homework/essay. Idempotent per assignment. */
export async function rewardRelease(studentId: string, assignmentId: string, pctScore: number | null, title: string) {
  const R = (await getSettings()).rewards;
  if (pctScore !== null && pctScore >= R.homeworkGreat.threshold) {
    if (await grant(studentId, `hw-great:${assignmentId}`, R.homeworkGreat.xp, R.homeworkGreat.coins, `Great result: ${title}`, 10)) await petEvent(studentId, "celebrate");
  }
}
export async function ledger(studentId: string, limit = 50) {
  return await all("SELECT source_key, xp, coins, reason, created_at FROM reward_ledger WHERE student_id = ? ORDER BY created_at DESC LIMIT ?", [studentId, limit]);
}
export { insert };

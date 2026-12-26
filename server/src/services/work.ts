// Handing in homework, and the clock for timed homework of any type but essays (those have writing.ts).
// The server owns the clock. A student who closes the page, loses the connection or signs in elsewhere keeps the same
// deadline, and when it passes, whatever was saved is handed in for them.
import { all, insert, lock, one, run, tx } from "../lib/db.js";
import { audit } from "../lib/audit.js";
import { badRequest, HttpError, nowIso, parseJson, uid } from "../lib/util.js";
import { getSettings } from "../lib/settings.js";
import { queueSubmission } from "./marking/service.js";
import { notify, notifyHandIn } from "./notify.js";
import { bump, checkAchievements, grant, touchStreak } from "./rewards.js";
import { hasPart, partScores } from "./parts.js";
import { finishAttempt } from "../routes/activities.js";

/** The last save leaves the student's screen as the clock reaches zero; this is how long it may take to arrive. */
const SLACK_MS = 10_000;

/** Minutes, or null for no limit. Essays keep their own setting, and paper work can't be timed here. */
export const timeLimit = (a: any): number | null => (a.kind === "essay" || a.kind === "offline" ? null : Number(a.time_limit_min) || null);

export const workState = (w: any) => w && ({
  id: w.id, status: w.status, started_at: w.started_at, deadline_at: w.deadline_at, time_limit_sec: w.time_limit_sec, extension_sec: w.extension_sec,
  remaining_ms: new Date(w.deadline_at).getTime() - Date.now(), submitted_at: w.submitted_at, auto_submitted: !!w.auto_submitted,
});

const activeRow = (aid: string, sid: string) => one<any>("SELECT * FROM work_sessions WHERE assignment_id=? AND student_id=? AND status='active'", [aid, sid]);
/** The attempt whose clock is running, if any. One that has run out is handed in on the spot. */
export async function liveWork(aid: string, sid: string) {
  const w = await activeRow(aid, sid);
  if (!w) return null;
  if (Date.now() <= new Date(w.deadline_at).getTime() + SLACK_MS) return w;
  await timeUp(w.id);
  return null;
}
export const isTimedAttempt = async (submissionId: string) => !!await one("SELECT 1 FROM work_sessions WHERE submission_id=?", [submissionId]);

const latestSub = (aid: string, sid: string) => one<any>("SELECT * FROM submissions WHERE assignment_id=? AND student_id=? ORDER BY attempt DESC LIMIT 1", [aid, sid]);
/** Whether a student may start or carry on with a homework now. A running clock always lets them finish. */
export async function canSubmit(a: any, studentId: string): Promise<{ ok: boolean; reason?: string }> {
  if (timeLimit(a) && await liveWork(a.id, studentId)) return { ok: true };
  const now = new Date();
  if (a.status !== "published") return { ok: false, reason: "This assignment is closed." };
  if (a.available_from && new Date(a.available_from) > now) return { ok: false, reason: "This assignment isn't open yet." };
  if (new Date(a.due_at) < now) {
    if (!a.allow_late) return { ok: false, reason: "The deadline has passed and late work isn't accepted." };
    if (a.late_cutoff_at && new Date(a.late_cutoff_at) < now) return { ok: false, reason: "The late submission window has closed." };
  }
  const subs = await all<any>("SELECT status, submitted_at FROM submissions WHERE assignment_id=? AND student_id=? ORDER BY attempt DESC", [a.id, studentId]);
  const used = subs.filter((s) => s.submitted_at).length;
  const latest = subs[0];
  if (latest?.status === "returned") return { ok: true };
  if (used >= a.max_attempts) return { ok: false, reason: used ? "You've already handed this in." : "No attempts left." };
  // Activities are scored automatically, so a retry needn't wait for the teacher.
  if (latest && latest.submitted_at && !["released", "returned"].includes(latest.status) && a.max_attempts > 1 && a.kind !== "activity") return { ok: false, reason: "Wait for your last attempt to be marked." };
  return { ok: true };
}
/** Refuses work on a homework the student can't do now, or whose clock they haven't started. */
export async function mustBeOpen(a: any, sid: string) {
  const w = timeLimit(a) ? await liveWork(a.id, sid) : null;
  const c = await canSubmit(a, sid);
  if (!c.ok) throw badRequest(c.reason!);
  if (timeLimit(a) && !w) throw badRequest("Press Start first. The time begins when you do.");
}
/** The draft of the current attempt, made if there isn't one. Call inside tx(), after checking the student may work on it. */
export async function draftFor(aid: string, sid: string) {
  await lock(`submit:${aid}:${sid}`);
  const latest = await latestSub(aid, sid);
  if (latest?.status === "draft") return latest;
  const id = uid("sub_"), now = nowIso();
  await insert("submissions", { id, assignment_id: aid, student_id: sid, attempt: Number(latest?.attempt ?? 0) + 1, status: "draft", created_at: now, updated_at: now });
  return (await one<any>("SELECT * FROM submissions WHERE id=?", [id]))!;
}

/** The draft to save into, checked again under the lock so a save still on its way can't open a new attempt after a hand-in. */
export async function openDraft(a: any, sid: string) {
  await lock(`submit:${a.id}:${sid}`);
  await mustBeOpen(a, sid);
  return draftFor(a.id, sid);
}

/** Start the clock, or return to an attempt that's already running. */
export async function startWork(a: any, sid: string) {
  const limit = timeLimit(a);
  if (!limit) throw badRequest("This homework has no time limit.");
  const w = await tx(async () => {
    await lock(`submit:${a.id}:${sid}`);
    const running = await activeRow(a.id, sid);
    if (running) return running;
    const c = await canSubmit(a, sid);
    if (!c.ok) throw badRequest(c.reason!);
    const d = await draftFor(a.id, sid);
    const now = new Date(), sec = Math.round(limit * 60), id = uid("wk_");
    await insert("work_sessions", { id, assignment_id: a.id, student_id: sid, submission_id: d.id, started_at: now.toISOString(), time_limit_sec: sec, deadline_at: new Date(now.getTime() + sec * 1000).toISOString() });
    await audit(null, "work.start", "work_session", id, { assignment: a.id, student: sid, minutes: limit });
    return (await one<any>("SELECT * FROM work_sessions WHERE id=?", [id]))!;
  });
  return workState(w);
}

/** Hand in whatever was saved, once the time has run out. Safe to call twice: the second call finds nothing to do. */
export async function timeUp(workId: string) {
  const w = await one<any>("SELECT * FROM work_sessions WHERE id=?", [workId]);
  if (!w || w.status !== "active" || Date.now() < new Date(w.deadline_at).getTime()) return;
  const a = (await one<any>("SELECT * FROM assignments WHERE id=?", [w.assignment_id]))!;
  if (hasPart(a, "activity")) {
    const at = await one<any>("SELECT * FROM activity_attempts WHERE activity_id=? AND student_id=? AND finished_at IS NULL AND started_at >= ? ORDER BY started_at DESC LIMIT 1", [a.activity_id, w.student_id, w.started_at]);
    const x = at && await one<any>("SELECT * FROM activities WHERE id=?", [a.activity_id]);
    // Finishing it records its score on the homework below (and hands in a homework that is only this activity).
    if (x) try { await finishAttempt(w.student_id, x, at, parseJson<any>(at.answers_json, {})); } catch (e: any) { if (!(e instanceof HttpError) || e.status !== 409) throw e; }
  }
  await handIn(a, w.student_id, { auto: w });
}
/** Background round: hands in timed homework whose time has run out, even if the student never comes back. */
export async function sweepWork() {
  for (const w of await all<any>("SELECT id FROM work_sessions WHERE status='active' AND deadline_at < ?", [new Date(Date.now() - SLACK_MS).toISOString()]))
    try { await timeUp(w.id); } catch (e) { console.error("[work] time-up failed", w.id, e); }
}

export async function extendWork(id: string, minutes: number, reason: string, req: any) {
  const w = await one<any>("SELECT w.*, a.title FROM work_sessions w JOIN assignments a ON a.id=w.assignment_id WHERE w.id=?", [id]);
  const dl = w && new Date(Math.max(Date.now(), new Date(w.deadline_at).getTime()) + minutes * 60_000).toISOString();
  if (!w || !(await run("UPDATE work_sessions SET deadline_at=?, extension_sec=extension_sec+? WHERE id=? AND status='active'", [dl, minutes * 60, id])).changes) throw badRequest("This was already handed in. Return it for revision to give another attempt.");
  await audit(req, "work.extend", "work_session", id, { minutes, reason, old: w.deadline_at, new: dl });
  await notify(w.student_id, "homework", `More time: ${w.title}`, `${minutes} extra minutes. ${reason}`, `/homework/${w.assignment_id}`);
  return workState(await one<any>("SELECT * FROM work_sessions WHERE id=?", [id]));
}

export interface HandIn { answers?: Record<string, unknown>; fileId?: string | null; html?: { html: string; text: string; words: number } | null; auto?: any }
/**
 * Turn the draft into a hand-in, then mark, notify and reward. With `auto`, the timed attempt that ran out, the saved
 * draft goes in as it is; nothing happens if that attempt was handed in meanwhile.
 */
export async function handIn(a: any, sid: string, h: HandIn) {
  const auto = h.auto;
  const res = await tx(async () => {
    if (auto) await lock(`submit:${a.id}:${sid}`);
    const d = auto ? null : await openDraft(a, sid);
    const w = auto ? await one<any>("SELECT * FROM work_sessions WHERE id=? AND status='active'", [auto.id]) : await activeRow(a.id, sid);
    if (auto && (!w || Date.now() < new Date(w.deadline_at).getTime())) return null; // handed in, or given more time, meanwhile
    const sub = d ?? (await one<any>("SELECT * FROM submissions WHERE id=?", [w.submission_id]))!;
    if (sub.status !== "draft") { if (w) await run("UPDATE work_sessions SET status='submitted', submitted_at=? WHERE id=?", [nowIso(), w.id]); return null; }
    // Work that ran out counts from its deadline, not from when the server got round to it.
    const at = auto ? w.deadline_at : nowIso(), late = new Date(at) > new Date(a.due_at);
    const set: Record<string, unknown> = { status: "submitted", submitted_at: at, is_late: late, auto_submitted: !!auto, submit_reason: auto ? "Time ran out" : "Submitted by student", max_score: a.max_marks, updated_at: nowIso() };
    if (h.answers) set.answers_json = JSON.stringify(h.answers);
    if (h.fileId !== undefined) set.file_id = h.fileId;
    if (h.html) { set.text_html = h.html.html; set.text_plain = h.html.text; set.word_count = h.html.words; }
    await run(`UPDATE submissions SET ${Object.keys(set).map((k) => `${k}=@${k}`).join(", ")} WHERE id=@id`, { ...set, id: sub.id });
    if (w) await run("UPDATE work_sessions SET status='submitted', submitted_at=?, auto_submitted=? WHERE id=?", [at, auto ? 1 : 0, w.id]);
    return { late, sub: (await one<any>("SELECT * FROM submissions WHERE id=?", [sub.id]))! };
  });
  if (!res) return null;
  const { sub, late } = res;
  await queueSubmission(sub.id);
  const who = await one<{ name: string }>("SELECT name FROM users WHERE id=?", [sid]);
  await notifyHandIn(a, who?.name ?? "A student", late);
  if (auto) await audit(null, "submission.auto", "submission", sub.id, { assignment: a.id, student: sid, late });
  if (auto) await notify(sid, "homework", `Time's up: ${a.title}`, "Everything you had saved was handed in for you.", `/homework/${a.id}`, `timeup:${auto.id}`);
  const did = Object.values(parseJson<any>(sub.answers_json, {})).some((v) => String(v ?? "").trim()) || !!sub.file_id || !!String(sub.text_plain ?? "").trim() || !!partScores(sub).activity_auto;
  if (did) { // nothing at all was done before the time ran out: no reward
    const R = (await getSettings()).rewards, r = hasPart(a, "essay") ? R.essaySubmit : R.homeworkSubmit;
    await touchStreak(sid); await bump(sid, "homework");
    await grant(sid, `hw:${a.id}`, r.xp, r.coins, `Submitted: ${a.title}`, 5);
    if (!late) await grant(sid, `hw-ontime:${a.id}`, R.homeworkOnTime.xp, R.homeworkOnTime.coins, "On time!");
  }
  await checkAchievements(sid);
  return { id: sub.id as string, late };
}

/** Before a student goes on with an activity: hand in any timed homework using it whose time has run out. */
export async function settleActivity(activityId: string, sid: string) {
  for (const w of await all<any>("SELECT w.* FROM work_sessions w JOIN assignments a ON a.id=w.assignment_id WHERE a.activity_id=? AND w.student_id=? AND w.status='active'", [activityId, sid])) await liveWork(w.assignment_id, sid);
}
/** When the running timed homework that uses this activity started, so its attempt starts afresh. */
export const workStartedFor = async (activityId: string, sid: string) => (await one<any>("SELECT MAX(w.started_at) t FROM work_sessions w JOIN assignments a ON a.id=w.assignment_id WHERE a.activity_id=? AND w.student_id=? AND w.status='active'", [activityId, sid]))?.t as string | null;

/** A finished activity counts for a homework: on its own it is the hand-in; in a mixed homework it fills in its part. */
export async function recordActivity(a: any, sid: string, r: { score: number; max: number; review: boolean; answers: unknown; attempt_id: string }, mayStart: () => Promise<boolean>) {
  const timed = !!timeLimit(a);
  const w = await activeRow(a.id, sid);
  if (timed && !w) return; // played for practice, without starting the clock
  if (!w && !await mayStart()) return;
  if (a.kind === "mixed") {
    await tx(async () => {
      const d = await draftFor(a.id, sid), ps = partScores(d);
      if (ps.activity_auto) return; // the first finished try counts: the answers have been shown since
      await run("UPDATE submissions SET part_scores_json=?, updated_at=? WHERE id=?", [JSON.stringify({ ...ps, activity_auto: { score: r.score, max: r.max, attempt_id: r.attempt_id, ...(r.review ? { review: true } : {}) } }), nowIso(), d.id]);
    });
    return;
  }
  await tx(async () => {
    const d = await draftFor(a.id, sid);
    const over = !!w && Date.now() > new Date(w.deadline_at).getTime(), at = over ? w.deadline_at : nowIso();
    await run("UPDATE submissions SET status=?, answers_json=?, submitted_at=?, is_late=?, auto_submitted=?, score=?, max_score=?, submit_reason=?, updated_at=? WHERE id=?",
      [r.review ? "needs_review" : "ready", JSON.stringify(r.answers), at, new Date(at) > new Date(a.due_at), over, r.score, r.max, over ? "Time ran out" : "Activity completed", nowIso(), d.id]);
    if (w) await run("UPDATE work_sessions SET status='submitted', submitted_at=?, auto_submitted=? WHERE id=?", [at, over ? 1 : 0, w.id]);
  });
}

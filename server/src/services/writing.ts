// Timed writing. All times come from the server clock; the client only displays them.
// A refresh or re-login never resets a timer: the session row is the source of truth.
import { insert, one, run, tx, lock } from "../lib/db.js";
import { HttpError, conflict, nowIso, parseJson, sanitizeHtml, htmlToText, uid, words } from "../lib/util.js";
import { queueSubmission } from "./marking/service.js";
import { bump, grant, touchStreak, checkAchievements } from "./rewards.js";
import { getSettings } from "../lib/settings.js";
import { notify, notifyHandIn } from "./notify.js";
import { audit } from "../lib/audit.js";

export interface EssayCfg { prompt?: string; min_words?: number | null; max_words?: number | null; time_limit_min?: number | null; auto_submit?: boolean; grace_min?: number; allow_pause?: boolean; allow_resume?: boolean; formats?: string[] }
export const essayCfg = (a: any): EssayCfg => ({ auto_submit: true, grace_min: 0, allow_pause: false, allow_resume: true, formats: ["online"], ...parseJson(a.essay_json, {}) });

const RESUME_GAP_MS = 3 * 60_000;

export function sessionState(ws: any) {
  const now = Date.now();
  const deadline = ws.deadline_at ? new Date(ws.deadline_at).getTime() : null;
  const hardStop = deadline !== null ? deadline + ws.grace_sec * 1000 : null;
  const pausedFor = ws.status === "paused" && ws.paused_at ? now - new Date(ws.paused_at).getTime() : 0;
  const remainingMs = deadline === null ? null : ws.status === "paused" ? deadline + pausedFor - now : deadline - now;
  return {
    id: ws.id, status: ws.status, attempt: ws.attempt, started_at: ws.started_at, deadline_at: ws.deadline_at, grace_sec: ws.grace_sec,
    time_limit_sec: ws.time_limit_sec, remaining_ms: remainingMs, in_grace: hardStop !== null && now > deadline! && now <= hardStop,
    expired: hardStop !== null && now > hardStop && ws.status !== "paused", version: ws.version, html: ws.html, word_count: ws.word_count,
    last_saved_at: ws.last_saved_at, submitted_at: ws.submitted_at, auto_submitted: !!ws.auto_submitted, extension_sec: ws.extension_sec,
    server_now: new Date(now).toISOString(),
  };
}

export async function startSession(a: any, studentId: string) {
  const cfg = essayCfg(a);
  const now = new Date();
  if (a.available_from && new Date(a.available_from) > now) throw new HttpError(400, "This assignment isn't open yet.");
  if (!a.allow_late && new Date(a.late_cutoff_at ?? a.due_at) < now) throw new HttpError(400, "The deadline for this assignment has passed.");
  return await tx(async () => {
    await lock(`writing:${a.id}:${studentId}`);
    const latest = await one<any>("SELECT * FROM writing_sessions WHERE assignment_id=? AND student_id=? ORDER BY attempt DESC LIMIT 1", [a.id, studentId]);
    if (latest && latest.status !== "submitted") return await touch(latest);
    const attempt = (latest?.attempt ?? 0) + 1;
    if (attempt > a.max_attempts) throw new HttpError(400, "You've used all your attempts for this assignment.");
    const limit = cfg.time_limit_min ? Math.round(cfg.time_limit_min * 60) : null;
    const ws = {
      id: uid("ws_"), assignment_id: a.id, student_id: studentId, attempt, started_at: now.toISOString(), time_limit_sec: limit,
      grace_sec: Math.round((cfg.grace_min ?? 0) * 60), deadline_at: limit ? new Date(now.getTime() + limit * 1000).toISOString() : null,
      status: "active", version: 0, html: "", text_plain: "", word_count: 0, last_seen_at: now.toISOString(),
    };
    await insert("writing_sessions", ws);
    await audit(null, "writing.start", "writing_session", ws.id, { assignment: a.id, student: studentId, deadline: ws.deadline_at });
    return await one<any>("SELECT * FROM writing_sessions WHERE id=?", [ws.id]);
  });
}

/** Returning to a session. If the teacher disallowed resuming and the student left for a while, submit what was saved. */
async function touch(ws: any) {
  const a = await one<any>("SELECT * FROM assignments WHERE id=?", [ws.assignment_id]);
  const cfg = essayCfg(a);
  if (ws.status === "active" && cfg.allow_resume === false && ws.last_seen_at && Date.now() - new Date(ws.last_seen_at).getTime() > RESUME_GAP_MS) {
    await submitSession(ws.id, { auto: true, reason: "Left the writing session (resuming is not allowed for this assignment)" });
    return await one<any>("SELECT * FROM writing_sessions WHERE id=?", [ws.id]);
  }
  await run("UPDATE writing_sessions SET last_seen_at=? WHERE id=?", [nowIso(), ws.id]);
  return await expireIfDue(ws);
}

async function expireIfDue(ws: any) {
  if (ws.status !== "active" || !ws.deadline_at) return ws;
  const hardStop = new Date(ws.deadline_at).getTime() + ws.grace_sec * 1000;
  if (Date.now() <= hardStop) return ws;
  const a = await one<any>("SELECT essay_json FROM assignments WHERE id=?", [ws.assignment_id]);
  if (essayCfg(a).auto_submit) await submitSession(ws.id, { auto: true, reason: "Time expired" });
  return await one<any>("SELECT * FROM writing_sessions WHERE id=?", [ws.id]);
}

export async function getSession(id: string) {
  const ws = await one<any>("SELECT * FROM writing_sessions WHERE id=?", [id]);
  return ws ? await expireIfDue(ws) : null;
}

export async function saveDraft(id: string, studentId: string, html: string, baseVersion: number) {
  return await tx(async () => {
    await lock(`ws:${id}`);
    const ws = await getSession(id);
    if (!ws || ws.student_id !== studentId) throw new HttpError(404, "Writing session not found.");
    if (ws.status === "submitted") throw conflict("This work has already been submitted.", { state: sessionState(ws) });
    if (ws.status === "paused") throw conflict("The session is paused. Resume to keep writing.", { state: sessionState(ws) });
    if (ws.deadline_at && Date.now() > new Date(ws.deadline_at).getTime() + ws.grace_sec * 1000) throw conflict("Time is up — editing is closed.", { state: sessionState(ws) });
    if (baseVersion !== ws.version) throw conflict("This essay was changed somewhere else (another tab or device).", { state: sessionState(ws), reason: "version" });
    const clean = sanitizeHtml(html).slice(0, 400_000);
    const text = htmlToText(clean), wc = words(text), v = ws.version + 1, now = nowIso();
    await run("UPDATE writing_sessions SET html=?, text_plain=?, word_count=?, version=?, last_saved_at=?, last_seen_at=? WHERE id=?", [clean, text, wc, v, now, now, id]);
    const lastSnap = await one<any>("SELECT saved_at FROM writing_snapshots WHERE session_id=? ORDER BY version DESC LIMIT 1", [id]);
    if (!lastSnap || Date.now() - new Date(lastSnap.saved_at).getTime() > 120_000) await insert("writing_snapshots", { id: uid("sn_"), session_id: id, version: v, html: clean, word_count: wc, saved_at: now });
    await bump(studentId, "homework", 0);
    return sessionState(await one<any>("SELECT * FROM writing_sessions WHERE id=?", [id]));
  });
}

export async function setPaused(id: string, studentId: string, pause: boolean) {
  const ws = await getSession(id);
  if (!ws || ws.student_id !== studentId) throw new HttpError(404, "Writing session not found.");
  const a = await one<any>("SELECT * FROM assignments WHERE id=?", [ws.assignment_id]);
  if (!essayCfg(a).allow_pause) throw new HttpError(400, "Pausing isn't allowed for this assignment.");
  if (pause && ws.status === "active") await run("UPDATE writing_sessions SET status='paused', paused_at=? WHERE id=?", [nowIso(), id]);
  if (!pause && ws.status === "paused") {
    const paused = Math.round((Date.now() - new Date(ws.paused_at).getTime()) / 1000);
    const dl = ws.deadline_at ? new Date(new Date(ws.deadline_at).getTime() + paused * 1000).toISOString() : null;
    await run("UPDATE writing_sessions SET status='active', paused_at=NULL, paused_total_sec=paused_total_sec+?, deadline_at=? WHERE id=?", [paused, dl, id]);
  }
  return sessionState(await one<any>("SELECT * FROM writing_sessions WHERE id=?", [id]));
}

/** Final submission. With auto=true the last successfully saved draft is submitted. */
export async function submitSession(id: string, opts: { auto?: boolean; reason?: string; html?: string; baseVersion?: number; studentId?: string } = {}) {
  const res = await tx(async () => {
    await lock(`ws:${id}`);
    const ws = await one<any>("SELECT * FROM writing_sessions WHERE id=?", [id]);
    if (!ws) throw new HttpError(404, "Writing session not found.");
    if (opts.studentId && ws.student_id !== opts.studentId) throw new HttpError(404, "Writing session not found.");
    if (ws.status === "submitted") return { ws, sub: await one<any>("SELECT * FROM submissions WHERE id=?", [ws.submission_id]), already: true };
    let html = ws.html, text = ws.text_plain, wc = ws.word_count;
    const closed = ws.deadline_at && Date.now() > new Date(ws.deadline_at).getTime() + ws.grace_sec * 1000;
    // A manual submit may include a final save — only while the session is still open and the version matches.
    if (!opts.auto && opts.html !== undefined && !closed && opts.baseVersion !== ws.version) {
      throw conflict("This essay was changed somewhere else (another tab or device). Choose which version to keep, then submit.", { state: sessionState(ws), reason: "version" });
    }
    if (!opts.auto && opts.html !== undefined && !closed) {
      html = sanitizeHtml(opts.html).slice(0, 400_000); text = htmlToText(html); wc = words(text);
    }
    const a = (await one<any>("SELECT * FROM assignments WHERE id=?", [ws.assignment_id]))!;
    // Time that ran out counts from the deadline, even if the server only got round to it later.
    const now = opts.auto && closed ? ws.deadline_at : nowIso();
    const late = new Date(now) > new Date(a.due_at);
    const subId = uid("sub_");
    const reason = opts.auto ? opts.reason ?? "Time expired" : "Submitted by student";
    await insert("submissions", {
      id: subId, assignment_id: a.id, student_id: ws.student_id, attempt: ws.attempt, status: "submitted", text_html: html, text_plain: text, word_count: wc,
      submitted_at: now, is_late: late, auto_submitted: !!opts.auto, submit_reason: reason, max_score: a.max_marks, created_at: now, updated_at: now,
    });
    await run("UPDATE writing_sessions SET status='submitted', html=?, text_plain=?, word_count=?, submitted_at=?, auto_submitted=?, submission_id=?, version=version+1 WHERE id=?",
      [html, text, wc, now, opts.auto ? 1 : 0, subId, id]);
    await audit(null, opts.auto ? "writing.auto_submit" : "writing.submit", "writing_session", id, { reason, words: wc, late });
    return { ws, sub: await one<any>("SELECT * FROM submissions WHERE id=?", [subId]), already: false, a, late };
  });
  if (!res.already) {
    const R = (await getSettings()).rewards;
    await queueSubmission(res.sub.id);
    const who = await one<{ name: string }>("SELECT name FROM users WHERE id=?", [res.ws.student_id]);
    await notifyHandIn(res.a, who?.name ?? "A student", !!res.late);
    await touchStreak(res.ws.student_id);
    await bump(res.ws.student_id, "homework");
    await grant(res.ws.student_id, `hw:${res.ws.assignment_id}`, R.essaySubmit.xp, R.essaySubmit.coins, `Submitted: ${res.a.title}`, 5);
    if (!res.late) await grant(res.ws.student_id, `hw-ontime:${res.ws.assignment_id}`, R.homeworkOnTime.xp, R.homeworkOnTime.coins, "On time!");
    await checkAchievements(res.ws.student_id);
    if (opts.auto) await notify(res.ws.student_id, "essay", `Your essay "${res.a.title}" was submitted automatically`, `${opts.reason ?? "Time expired"}. Your last saved draft (${res.sub.word_count} words) was handed in.`, `/homework/${res.a.id}`, `autosub:${id}`);
  }
  return res.sub;
}

/** Staff-only: change one student's deadline. Always audited. */
export async function extendSession(id: string, minutes: number, reason: string, req: any) {
  const ws = await one<any>("SELECT * FROM writing_sessions WHERE id=?", [id]);
  if (!ws) throw new HttpError(404, "Writing session not found.");
  if (ws.status === "submitted") throw new HttpError(400, "This session was already submitted. Allow another attempt instead.");
  if (!ws.deadline_at) throw new HttpError(400, "This session has no time limit.");
  const base = Math.max(Date.now(), new Date(ws.deadline_at).getTime());
  const dl = new Date(base + minutes * 60_000).toISOString();
  await run("UPDATE writing_sessions SET deadline_at=?, extension_sec=extension_sec+? WHERE id=?", [dl, minutes * 60, id]);
  await audit(req, "writing.extend", "writing_session", id, { minutes, reason, old: ws.deadline_at, new: dl });
  await notify(ws.student_id, "essay", "Your writing time was extended", `${minutes} extra minutes. ${reason}`, `/write/${ws.assignment_id}`);
  return sessionState(await one<any>("SELECT * FROM writing_sessions WHERE id=?", [id]));
}

/** Background sweeper: auto-submit expired sessions even if the student closed the tab. */
export async function sweepExpired() {
  const due = await all("SELECT id FROM writing_sessions WHERE status='active' AND deadline_at IS NOT NULL");
  for (const r of due) { try { await getSession(r.id); } catch (e) { console.error("[writing] sweep failed", r.id, e); } }
}
import { all } from "../lib/db.js";

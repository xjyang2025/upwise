import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { draftWarning, dueLabel, fmtDateTime, relTime } from "../../lib/format";
import { AttachedMaterials, Chip, COLOUR_BG, RichText, Cols, Confirm, Empty, Field, Icon, Modal, PageHeader, ProgressBar, Query, Section, Stat, StatusChip, Tabs, useToast, Window } from "../../components/ui";
import { useT } from "../../lib/i18n";

const KIND: Record<string, string> = { questions: "Questions", essay: "Essay", file: "File upload", offline: "On paper", activity: "Activity", mixed: "Mixed" };
const PART: Record<string, string> = { ...KIND, essay: "Writing" };
const has = (a: any, k: string) => a.kind === k || (a.kind === "mixed" && a.parts?.some((p: any) => p.type === k));
const kindOf = (a: any, t: (k: string) => string) => a.kind === "mixed" && a.parts?.length ? a.parts.map((p: any) => t(PART[p.type])).join(" + ") : t(KIND[a.kind] ?? a.kind);
const minutesOf = (a: any) => (a.kind === "essay" ? a.essay?.time_limit_min : a.time_limit_min) || null;

export function Assignments() { const t = useT();
  const [status, setStatus] = useState<"active" | "draft" | "closed" | "all">("active");
  const q = useQuery({ queryKey: ["t-assignments"], queryFn: () => api.get("/assignments") });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon="clipboard" tone="peach" title="Assignments" sub="Homework, essays, quizzes and paper work." actions={<Link data-tour="asg-new" to="/teach/assignments/new" className="btn btn-primary"><Icon name="plus" size={14} /> {t("New assignment")}</Link>} />
      <Query q={q}>{(list: any[]) => {
        const rows = list.filter((a) => status === "all" || (status === "active" ? a.status === "published" : a.status === status));
        const n = (s: string) => list.filter((a) => (s === "active" ? a.status === "published" : a.status === s)).length;
        const review = list.reduce((x, a) => x + (a.counts?.needs_review ?? 0), 0);
        const forgotten = list.filter((a) => draftWarning(a)).length;
        return (
          <Window tour="asg-list" title="Set work" icon="clipboard" bar="peach-soft" fill  bodyClass="p-3 sm:p-4"
            actions={<div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-1.5 font-sans">{review > 0 && <Chip tone="warn">{t("{n} to review", { n: review })}</Chip>}{forgotten > 0 && status !== "draft" && <button className="chip bg-danger-soft text-danger-ink" onClick={() => setStatus("draft")}>{t(forgotten > 1 ? "{n} drafts due soon" : "{n} draft due soon", { n: forgotten })}</button>}<Tabs tabs={[["active", t("Published ({n})", { n: n("active") })], ["draft", t("Drafts ({n})", { n: n("draft") })], ["closed", "Closed"], ["all", "All"]]} value={status} onChange={setStatus} /></div>}>
          {rows.length === 0 ? <Empty title="Nothing here" icon="note">{status === "draft" ? t("Drafts you save appear here until you publish them.") : t("Set work with New assignment.")}</Empty> : (
          <Cols cols={{ xs: 1, lg: 2 }} g={2}>{rows.map((a) => {
            const c = a.counts; const toReview = c.needs_review; const ready = c.ready;
            return (
              <Link key={a.id} to={`/teach/assignments/${a.id}`} className="card lift flex h-full flex-wrap items-center gap-3 p-3 hover:bg-sunken">
                <span className={`w-1.5 self-stretch rounded-full ${COLOUR_BG[a.colour] ?? "bg-primary"}`} />
                <div className="min-w-[12.5rem] flex-1"><div className="font-semibold">{a.title}</div><div className="text-xs text-muted">{a.course_name} · {a.classes.map((k: any) => k.name).join(", ")} · {kindOf(a, t)}{minutesOf(a) ? ` · ${t("{n} min", { n: minutesOf(a) })}` : ""} · {dueLabel(a.due_at, false)}</div></div>
                <StatusChip s={a.status} />
                {draftWarning(a) && <Chip tone="danger"><Icon name="alert" size={12} /> {draftWarning(a)}</Chip>}
                {a.status !== "draft" && <div className="w-40"><div className="flex justify-between text-xs font-semibold"><span>{t("Handed in")}</span><span>{c.submitted}/{c.recipients}</span></div><ProgressBar value={c.submitted} max={Math.max(1, c.recipients)} tone="success" /></div>}
                {toReview > 0 && <Chip tone="warn">{t("{n} to review", { n: toReview })}</Chip>}{ready > 0 && <Chip tone="success">{t("{n} marked, not sent", { n: ready })}</Chip>}
              </Link>
            );
          })}</Cols>)}
          </Window>);
      }}</Query>
    </div>
  );
}

export function AssignmentDetail({ initialTab }: { initialTab?: "students" | "overview" | "analytics" }) { const t = useT();
  const { id } = useParams();
  const q = useQuery({ queryKey: ["t-assignment", id], queryFn: () => api.get(`/assignments/${id}`), refetchInterval: (qq) => ((qq.state.data as any)?.students?.some((s: any) => s.submission?.status === "processing" || s.writing || s.work) ? 5000 : false) });
  const [tab, setTab] = useState(initialTab ?? "students");
  const nav = useNavigate(); const toast = useToast(); const qc = useQueryClient();
  const [confirm, setConfirm] = useState<null | "publish" | "close" | "delete">(null);
  const [tell, setTell] = useState(true);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["t-assignment", id] }); qc.invalidateQueries({ queryKey: ["t-assignments"] }); qc.invalidateQueries({ queryKey: ["teach-dashboard"] }); };
  const doAction = async () => {
    try {
      if (confirm === "delete") { await api.del(`/assignments/${id}`); nav("/teach/assignments"); return; }
      if (confirm === "publish") {
        const r = await api.post(`/assignments/${id}/publish`, { notify: tell ? "now" : "none" });
        toast.ok(r.notify_at ? t("Published. Students will be notified when it opens ({when}).", { when: fmtDateTime(r.notify_at) }) : r.notified ? "Published — students have been notified." : "Published without a notification.");
      } else { await api.post(`/assignments/${id}/${confirm}`); toast.ok("Closed."); }
      refresh();
    } catch (e) { toast.err(e); } finally { setConfirm(null); }
  };
  const dup = async () => { try { const r = await api.post(`/assignments/${id}/duplicate`); nav(`/teach/assignments/${r.id}/edit`); } catch (e) { toast.err(e); } };
  return (
    <Query q={q}>{(a: any) => (
      <div className="space-y-4">
        <PageHeader icon="note" tone="peach" back="/teach/assignments" title={a.title} sub={<span className="flex flex-wrap items-center gap-2"><StatusChip s={a.status} />{a.status === "published" && a.notify_at && <Chip tone="info">{t("Students are told {when}", { when: fmtDateTime(a.notify_at) })}</Chip>}<Chip tone="info">{a.course.name}</Chip><Chip>{kindOf(a, t)}</Chip>{minutesOf(a) && <Chip tone="warn"><Icon name="clock" size={12} />{t("{n} min", { n: minutesOf(a) })}</Chip>}<span>{t("Due {when}", { when: fmtDateTime(a.due_at) })}</span>{a.classes.map((k: any) => <Chip key={k.id}>{k.name}</Chip>)}</span>}
          actions={<>
            <Link className="btn btn-soft btn-sm" to={`/teach/assignments/${a.id}/edit`}><Icon name="edit" size={12} /> {t("Edit")}</Link><Link className="btn btn-soft btn-sm" to={`/teach/assignments/${a.id}/preview`}><Icon name="eye" size={12} /> {t("Preview as student")}</Link>
            <button className="btn btn-soft btn-sm" onClick={dup}>{t("Duplicate")}</button>
            <a className="btn btn-soft btn-sm" href={`/api/assignments/${a.id}/export.csv`}>{t("Export CSV")}</a>
            {a.status === "draft" && (() => { const blocked = has(a, "questions") && (!a.key || a.key.status !== "confirmed");
              return <button className="btn btn-primary btn-sm" disabled={blocked} title={blocked ? t("Confirm the answer key first") : undefined} onClick={() => { setTell(true); setConfirm("publish"); }}>{t("Publish")}</button>; })()}
            {a.status === "published" && <button className="btn btn-ghost btn-sm" onClick={() => setConfirm("close")}>{t("Close")}</button>}
            {a.status === "draft" && <button className="btn btn-ghost btn-sm text-danger" onClick={() => setConfirm("delete")}>{t("Delete")}</button>}
          </>} />
        {has(a, "questions") && a.key && a.key.status !== "confirmed" && <div className="card bg-warn-soft p-3 text-sm font-semibold">{t("The answer key “{title}” isn't confirmed yet.", { title: a.key.title })} <Link className="link" to={`/teach/answer-keys/${a.key.id}`}>{t("Review it before publishing.")}</Link> <span className="font-normal">{t("Publish stays off until the key is confirmed.")}</span></div>}
        <Cols cols={{ xs: 2, md: 3, lg: 5 }}>

          <Stat label="Students" value={a.counts.recipients} icon="users" />
          <Stat label="Handed in" value={a.counts.submitted} icon="check" tone="success" />
          <Stat label="Marking" value={a.counts.processing} icon="clock" tone="lilac" />
          <Stat label="To review" value={a.counts.needs_review} icon="eye" tone="warn" />
          <Stat label="Released" value={a.counts.released} icon="rocket" tone="info" />
        </Cols>
        <Tabs tabs={[["students", "Students & marking"], ["overview", "Details"], ["analytics", "Question analysis"]]} value={tab} onChange={setTab as any} />
        {tab === "students" && (a.kind === "offline" ? <OfflineScores a={a} onSaved={refresh} /> : <StudentTable a={a} onChanged={refresh} />)}
        {tab === "overview" && <Overview a={a} />}
        {tab === "analytics" && <Analytics id={a.id} />}
        <Confirm open={!!confirm} danger={confirm === "delete"} title={confirm === "publish" ? "Publish to students?" : confirm === "close" ? "Close this assignment?" : "Delete this draft?"} confirmLabel={confirm === "publish" ? "Publish" : confirm === "close" ? "Close" : "Delete"} onConfirm={doAction} onClose={() => setConfirm(null)}>
          {confirm === "publish" && (() => { const later = a.available_from && new Date(a.available_from) > new Date(); return <div className="space-y-2">
            <p>{later ? t("It opens {when}. Until then students can't start it.", { when: fmtDateTime(a.available_from) }) : t("Students can start straight away.")}</p>
            <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={tell} onChange={(e) => setTell(e.target.checked)} /> {later ? t("Notify students when it opens") : t("Notify students now")}</label>
            {!tell && <p className="text-sm text-muted">{t("No notification is sent. Students still see it in their homework list.")}</p>}
            {!later && <p className="text-xs text-muted">{t("Getting it ready in advance? Set an “Opens” time under Edit → Dates & rules, and students are told when it opens.")}</p>}
          </div>; })()}
          {confirm === "close" && <p>{t("Students won't be able to hand in any more. Marking and releasing still work.")}</p>}
        </Confirm>
      </div>
    )}</Query>
  );
}

function StudentTable({ a, onChanged }: { a: any; onChanged: () => void }) { const t = useT();
  const toast = useToast(); const [busy, setBusy] = useState(false);
  const [extend, setExtend] = useState<any>(null);
  const [ask, setAsk] = useState<null | "release_ready" | "accept_confident">(null);
  const bulk = async (action: string) => {
    setBusy(true); setAsk(null);
    try {
      const r = await api.post(`/assignments/${a.id}/bulk`, { action });
      toast.ok(action === "release_ready" ? `Sent marks to ${r.released}.${r.waiting ? ` ${r.waiting} still need review.` : ""}` : action === "accept_confident" ? `Kept ${r.accepted} sure auto-marks. Answers the checker was unsure of still need you.` : `Reminded ${r.reminded} student${r.reminded === 1 ? "" : "s"}.`);
      onChanged();
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const missing = a.students.filter((s: any) => !s.submission?.submitted_at).length;
  return (
    <Section>
      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        <div><button className="btn btn-success btn-sm" disabled={busy || !a.counts.ready} onClick={() => setAsk("release_ready")}><Icon name="rocket" size={12} /> {t("Send marks to students ({n} ready)", { n: a.counts.ready })}</button>
          <p className="mt-1 text-xs text-muted">{a.counts.ready ? t("Students see their score and feedback for work that's fully marked.") : t("Nothing fully marked yet. Work appears here once every answer has a mark.")}</p></div>
        {has(a, "questions") && <div><button className="btn btn-soft btn-sm" disabled={busy || !a.counts.needs_review} onClick={() => setAsk("accept_confident")}><Icon name="check" size={12} /> {t("Accept the sure auto-marks")}</button>
          <p className="mt-1 text-xs text-muted">{t("Keeps the marks the checker is sure about. Answers it's unsure of still wait for you.")}</p></div>}
        <div><button className="btn btn-soft btn-sm" disabled={busy || !missing || a.status !== "published"} onClick={() => bulk("remind_missing")}><Icon name="bell" size={12} /> {t("Remind {n} not handed in", { n: missing })}</button>
          <p className="mt-1 text-xs text-muted">{t("Sends each of them a reminder in the app.")}</p></div>
      </div>
      <Confirm open={!!ask} title={ask === "release_ready" ? `Send marks to ${a.counts.ready} student${a.counts.ready === 1 ? "" : "s"}?` : "Accept the sure auto-marks?"} confirmLabel={ask === "release_ready" ? "Send marks" : "Accept"}
        onConfirm={() => ask && bulk(ask)} onClose={() => setAsk(null)}>
        {ask === "release_ready" ? <p>{t(a.show_answers ? "They'll see their score, feedback and the correct answers straight away. Work that still needs checking ({n}) isn't sent. You can still change a mark later; you'll be asked for a reason." : "They'll see their score and feedback straight away. Work that still needs checking ({n}) isn't sent. You can still change a mark later; you'll be asked for a reason.", { n: a.counts.needs_review ?? 0 })}</p>
          : <p>{t("Answers the checker marked right or wrong with confidence keep that mark. Anything it was unsure about, and open-ended answers, stay in your list to check.")}</p>}
      </Confirm>
      <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{t("Student")}</th><th>{t("Status")}</th><th>{t("Handed in")}</th><th>{t("Score")}</th><th>{a.kind === "essay" ? t("Words") : t("To check")}</th><th /></tr></thead><tbody>
        {a.students.map((r: any) => {
          const s = r.submission;
          return (
            <tr key={r.student_id}>
              <td className="font-semibold"><Link to={`/teach/students/${r.student_id}`} className="link">{r.name}</Link></td>
              <td>{r.work ? <span className="flex flex-col gap-0.5"><Chip tone="lilac">{t("Working now")}</Chip><span className="text-xs text-muted">{t("{n} min left", { n: Math.max(0, Math.ceil(r.work.remaining_ms / 60_000)) })}</span></span> : s ? <StatusChip s={s.status} /> : r.writing ? <span className="flex flex-col gap-0.5"><Chip tone="lilac">{t("Writing now")}</Chip><span className="text-xs text-muted">{t("{n} words", { n: r.writing.word_count })} · {t("saved {when}", { when: relTime(r.writing.last_saved_at) })}</span></span> : new Date(a.due_at) < new Date() ? <StatusChip s="missing" /> : <StatusChip s="todo" />}</td>
              <td className="whitespace-nowrap text-sm">{s?.submitted_at ? <>{relTime(s.submitted_at)}{s.is_late ? <Chip tone="warn" className="ml-1">{t("Late")}</Chip> : null}{s.auto_submitted ? <Chip tone="info" className="ml-1">{t("Auto")}</Chip> : null}</> : "—"}</td>
              <td className="font-semibold">{s?.score !== null && s?.score !== undefined ? `${s.score}/${s.max_score}` : "—"}</td>
              <td>{a.kind === "essay" ? (s?.word_count ?? "—") : s?.pending ? <Chip tone="warn">{s.pending}</Chip> : s ? "—" : ""}</td>
              <td className="whitespace-nowrap text-right">
                {(r.work || r.writing && a.essay?.time_limit_min) && <button className="btn btn-ghost btn-sm" onClick={() => setExtend(r)}>{t("+ Time")}</button>}
                {s?.submitted_at && <Link className="btn btn-soft btn-sm" to={`/teach/submissions/${s.id}`}>{s.status === "released" ? t("View") : t("Mark")}</Link>}
              </td>
            </tr>
          );
        })}
      </tbody></table></div>
      {extend && <ExtendModal row={extend} onClose={() => setExtend(null)} onDone={onChanged} />}
    </Section>
  );
}

function ExtendModal({ row, onClose, onDone }: { row: any; onClose: () => void; onDone: () => void }) { const t = useT();
  const [minutes, setMinutes] = useState(10); const [reason, setReason] = useState(""); const toast = useToast();
  const go = async () => { try { await api.post(row.work ? `/work/${row.work.id}/extend` : `/writing/${row.writing.id}/extend`, { minutes, reason }); toast.ok(t("Gave {name} {n} extra minutes.", { name: row.name, n: minutes })); onDone(); onClose(); } catch (e) { toast.err(e); } };
  return (
    <Modal open onClose={onClose} title={t("Extra time for {name}", { name: row.name })} footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={reason.trim().length < 3} onClick={go}>{t("Add time")}</button></>}>
      <div className="space-y-3"><Field label="Extra minutes"><input className="input" type="number" min={1} max={240} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} /></Field>
        <Field label="Reason (kept in the audit log)"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("e.g. Access arrangement")} /></Field></div>
    </Modal>
  );
}

function OfflineScores({ a, onSaved }: { a: any; onSaved: () => void }) { const t = useT();
  const [scores, setScores] = useState<Record<string, string>>(() => Object.fromEntries(a.students.map((r: any) => [r.student_id, r.submission?.score ?? ""])));
  const toast = useToast();
  const save = async () => {
    try { await api.post(`/assignments/${a.id}/offline-scores`, { scores: Object.entries(scores).map(([student_id, v]) => ({ student_id, score: v === "" ? null : Number(v) })) }); toast.ok("Scores saved. Release them when you're ready."); onSaved(); }
    catch (e) { toast.err(e); }
  };
  const bulk = async () => { try { const r = await api.post(`/assignments/${a.id}/bulk`, { action: "release_ready" }); toast.ok(t("Released {n}.", { n: r.released })); onSaved(); } catch (e) { toast.err(e); } };
  return (
    <Section icon="edit" tone="butter" title={t("Enter scores (out of {n})", { n: a.max_marks })} action={<button className="btn btn-success btn-sm" disabled={!a.counts.ready} onClick={bulk}>{t("Release ready ({n})", { n: a.counts.ready })}</button>}>
      <table className="tbl"><thead><tr><th>{t("Student")}</th><th>{t("Score")}</th><th>{t("Status")}</th></tr></thead><tbody>
        {a.students.map((r: any) => <tr key={r.student_id}><td className="font-semibold">{r.name}</td><td><input className="input w-24" type="number" min={0} max={a.max_marks} step="0.5" value={scores[r.student_id] ?? ""} onChange={(e) => setScores({ ...scores, [r.student_id]: e.target.value })} aria-label={`Score for ${r.name}`} /></td><td>{r.submission ? <StatusChip s={r.submission.status} /> : "—"}</td></tr>)}
      </tbody></table>
      <button className="btn btn-primary mt-3" onClick={save}>{t("Save scores")}</button>
    </Section>
  );
}

function Overview({ a }: { a: any }) { const t = useT();
  return (
    <div className="row row-stretch g-4">
      <div className="col-lg-6"><Section title="Settings" icon="gear" tone="lilac"><dl className="grid grid-cols-[150px_1fr] gap-y-1.5 text-sm">
        <dt className="text-muted">{t("Category")}</dt><dd className="capitalize">{t(a.category)}</dd>
        {a.kind !== "offline" && <><dt className="text-muted">{t("Time limit")}</dt><dd>{minutesOf(a) ? t("{n} min", { n: minutesOf(a) }) : t("No time limit")}</dd></>}
        {a.kind === "mixed" && <><dt className="text-muted">{t("Parts")}</dt><dd>{a.parts.map((p: any) => t(PART[p.type])).join(" + ")}</dd></>}
        <dt className="text-muted">{t("Opens")}</dt><dd>{a.available_from ? fmtDateTime(a.available_from) : t("Straight away")}</dd>
        <dt className="text-muted">{t("Due")}</dt><dd>{fmtDateTime(a.due_at)}</dd>
        <dt className="text-muted">{t("Late work")}</dt><dd>{a.allow_late ? `${t("Accepted")}${a.late_penalty_pct ? `, −${a.late_penalty_pct}%` : ""}${a.late_cutoff_at ? ` ${t("until {when}", { when: fmtDateTime(a.late_cutoff_at) })}` : ""}` : t("Not accepted")}</dd>
        <dt className="text-muted">{t("Attempts")}</dt><dd>{a.max_attempts}</dd>
        <dt className="text-muted">{t("Show answers")}</dt><dd>{a.show_answers ? t("After release") : t("No")}</dd>
        <dt className="text-muted">{t("Max marks")}</dt><dd>{a.max_marks}</dd>
        {a.key && <><dt className="text-muted">{t("Answer key")}</dt><dd><Link className="link" to={`/teach/answer-keys/${a.key.id}`}>{a.key.title}</Link> <StatusChip s={a.key.status === "review" ? "review" : a.key.status} /></dd></>}
        {a.activity && <><dt className="text-muted">{t("Activity")}</dt><dd><Link className="link" to={`/teach/activities/${a.activity.id}`}>{a.activity.title}</Link></dd></>}
        {a.essay && <><dt className="text-muted">{t("Essay")}</dt><dd>{a.kind !== "essay" ? "" : a.essay.time_limit_min ? `${a.essay.time_limit_min} min` : t("Untimed")}{a.essay.min_words ? ` · ≥${a.essay.min_words}` : ""}{a.essay.max_words ? ` · ≤${a.essay.max_words} words` : ""}{a.essay.allow_pause ? t(" · pausing allowed") : ""}{a.essay.grace_min ? ` · ${a.essay.grace_min} min grace` : ""}</dd></>}
      </dl></Section></div>
      <div className="col-lg-6"><Section title="Instructions" icon="clipboard" tone="peach">{a.instructions ? <RichText text={a.instructions} className="text-sm" /> : <p className="text-sm text-muted">{t("None.")}</p>}{a.materials?.length > 0 && <div className="mt-3"><AttachedMaterials items={a.materials} /></div>}{a.essay?.prompt && <p className="mt-2 pxc bg-primary-soft p-2 text-sm font-semibold">{a.essay.prompt}</p>}
        {a.rubric && <><h3 className="mt-3 font-semibold">{a.rubric.title}</h3><ul className="text-sm">{a.rubric.criteria.map((c: any) => <li key={c.id}>{c.label} — {c.max}</li>)}</ul></>}
        {a.questions?.length > 0 && <p className="mt-3 text-sm">{t("{n} questions from the answer key.", { n: a.questions.length })}</p>}</Section></div>
    </div>
  );
}

function Analytics({ id }: { id: string }) { const t = useT();
  const q = useQuery({ queryKey: ["asg-analytics", id], queryFn: () => api.get(`/assignments/${id}/analytics`) });
  return (
    <Query q={q}>{(d: any) => (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2"><Stat label="Average (released)" value={d.average !== null ? `${d.average}%` : "—"} icon="chart" /><Stat label="Released" value={d.released} icon="rocket" tone="info" /></div>
        {d.released > 0 && <Section title="Score spread" icon="chart" tone="sage"><div className="flex h-32 items-end gap-3">{d.bands.map((b: any) => <div key={b.band} className="flex flex-1 flex-col items-center gap-1"><span className="text-xs font-semibold">{b.n}</span><div className="w-full pxc border border-edge bg-primary" style={{ height: `${(b.n / Math.max(1, ...d.bands.map((x: any) => x.n))) * 90}px` }} /><span className="text-xs text-muted">{b.band}</span></div>)}</div></Section>}
        {d.items.length > 0 && (
          <Section title="Questions, hardest first" icon="target" tone="pink">
            <table className="tbl"><thead><tr><th>Q</th><th>{t("Question")}</th><th>{t("Average")}</th><th>{t("Common wrong answers")}</th></tr></thead><tbody>
              {[...d.items].sort((x: any, y: any) => (x.avg ?? 101) - (y.avg ?? 101)).map((it: any) => <tr key={it.id}><td className="font-semibold">{it.label}</td><td className="text-sm">{it.prompt ?? "—"}</td><td className="w-40">{it.avg !== null ? <><ProgressBar value={it.avg} tone={it.avg < 50 ? "danger" : it.avg < 75 ? "warn" : "success"} /><span className="text-xs font-semibold">{it.avg}% · {t("{n}/{total} right", { n: it.correct, total: it.answered })}</span></> : <span className="text-xs text-muted">{t("No data")}</span>}{it.pending > 0 && <div className="text-xs text-warn">{t("{n} unchecked", { n: it.pending })}</div>}</td><td className="text-xs">{it.common_wrong.map((w: any) => <span key={w.a} className="mr-1 inline-block pxc bg-danger-soft px-1.5 font-mono">{w.a} ×{w.n}</span>)}</td></tr>)}
            </tbody></table>
          </Section>
        )}
      </div>
    )}</Query>
  );
}

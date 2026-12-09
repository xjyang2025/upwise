import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../../lib/api";
import { dueLabel, fmtDateTime, pct, relTime } from "../../lib/format";
import { AttachedMaterials, Chip, Cols, Linkify, Confirm, Empty, FileDrop, Icon, IconTile, Notice, PageHeader, ProgressBar, Query, Section, Tabs, TILE, useToast, Vignette, Window } from "../../components/ui";

const KIND_ICON: Record<string, string> = { questions: "note", essay: "pencil", file: "upload", offline: "file", activity: "puzzle" };

const KIND: Record<string, string> = { questions: "Questions", essay: "Writing", file: "File upload", offline: "On paper", activity: "Activity" };
const studentState = (a: any) => {
  if (a.state === "graded") return ["Marked", "success"];
  if (a.latest?.status === "returned") return ["Returned — try again", "warn"];
  if (a.latest?.submitted_at) return ["Handed in", "primary"];
  if (a.writing) return ["In progress", "lilac"];
  if (new Date(a.due_at) < new Date()) return [a.kind === "offline" ? "Past due" : "Overdue", "danger"];
  return ["To do", "info"];
};

const isDone = (a: any) => !!a.latest?.submitted_at && a.latest?.status !== "returned";

export function HomeworkList() {
  const q = useQuery({ queryKey: ["assignments"], queryFn: () => api.get("/assignments") });
  const [tab, setTab] = useState<"todo" | "done" | "all">("todo");
  return (
    <div className="fit flex flex-col gap-4">
      <PageHeader icon="note" tone="peach" title="Homework" sub="Everything your teachers have set, with deadlines from the server clock." />
      <Query q={q}>{(list: any[]) => {
        const todo = list.filter((a) => !isDone(a)), done = list.filter(isDone);
        const overdue = todo.filter((a) => new Date(a.due_at) < new Date()).length;
        const weekEnd = Date.now() + 7 * 864e5;
        const thisWeek = todo.filter((a) => { const t = +new Date(a.due_at); return t >= Date.now() && t <= weekEnd; }).length;
        const marked = list.filter((a) => a.latest?.status === "released" && a.latest.score !== null);
        const avg = marked.length ? Math.round(marked.reduce((n, a) => n + (pct(a.latest.score, a.latest.max_score) ?? 0), 0) / marked.length) : null;
        const rows = (tab === "all" ? list : tab === "done" ? done : todo)
          .slice().sort((a, b) => tab === "done" ? +new Date(b.due_at) - +new Date(a.due_at) : +new Date(a.due_at) - +new Date(b.due_at));
        const next = todo.filter((a) => new Date(a.due_at) >= new Date()).sort((a, b) => +new Date(a.due_at) - +new Date(b.due_at))[0];
        return (
          <div className="row row-fill row-stretch g-4">
            <div className="col-lg-8 col-xl-9">
              <Window tour="hw-list" title={tab === "todo" ? "To do" : tab === "done" ? "Handed in & marked" : "All homework"} icon="note" bar="peach-soft" fill bodyClass="p-3 sm:p-4"
                actions={<div className="font-sans" data-tour="hw-filters"><Tabs tabs={[["todo", `To do (${todo.length})`], ["done", `Done (${done.length})`], ["all", "All"]]} value={tab} onChange={setTab} /></div>}>
                {!rows.length ? <Empty title={tab === "todo" ? "Nothing to do — nice!" : "Nothing here yet"} icon="check">{tab === "todo" ? "New homework from your teachers shows up here." : "Work you hand in appears here, with marks once they're released."}</Empty> : (
                  <Cols cols={{ xs: 1, md: 2, xxl: 3 }}>{rows.map((a) => {
                    const [label, tone] = studentState(a);
                    return (
                      <Link key={a.id} to={`/homework/${a.id}`} className="card lift flex h-full gap-3.5 p-4">
                        <IconTile name={KIND_ICON[a.kind] ?? "note"} tone={TILE[a.colour] ?? "primary"} size={44} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2"><h3 className="font-semibold leading-snug">{a.title}</h3><Chip tone={tone}>{label}</Chip></div>
                          <p className="text-sm text-muted">{a.course_name}{a.topic_title ? ` · ${a.topic_title}` : ""}</p>
                          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs font-medium">
                            <Chip>{KIND[a.kind] ?? a.kind}</Chip>
                            <span className={new Date(a.due_at) < new Date() && !a.latest?.submitted_at ? "text-danger" : "text-muted"}>{dueLabel(a.due_at)}</span>
                            {a.latest?.status === "released" && a.latest.score !== null && <span className="ml-auto font-pixel text-xl text-primary-ink">{pct(a.latest.score, a.latest.max_score)}%</span>}
                          </div>
                        </div>
                      </Link>
                    );
                  })}</Cols>)}
              </Window>
            </div>
            <div className="col-lg-4 col-xl-3">
              <Window title="At a glance" icon="chart" bar="butter-soft" fill bodyClass="p-3 flex flex-col gap-3">
                <Cols cols={{ xs: 2 }} g={2}>
                  <button className="h-full rounded-2xl bg-info-soft p-3 text-left transition hover:-translate-y-0.5" onClick={() => setTab("todo")}><span className="block font-pixel text-3xl text-info-ink">{todo.length}</span><span className="text-xs font-semibold">To do</span></button>
                  <button className="h-full rounded-2xl bg-danger-soft p-3 text-left transition hover:-translate-y-0.5" onClick={() => setTab("todo")}><span className="block font-pixel text-3xl text-danger-ink">{overdue}</span><span className="text-xs font-semibold">Overdue</span></button>
                  <div className="h-full rounded-2xl bg-warn-soft p-3"><span className="block font-pixel text-3xl text-warn-ink">{thisWeek}</span><span className="text-xs font-semibold">Due in 7 days</span></div>
                  <button className="h-full rounded-2xl bg-success-soft p-3 text-left transition hover:-translate-y-0.5" onClick={() => setTab("done")}><span className="block font-pixel text-3xl text-success-ink">{avg === null ? "—" : `${avg}%`}</span><span className="text-xs font-semibold">Average mark</span></button>
                </Cols>
                {next ? (
                  <div className="rounded-2xl bg-sunken p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Up next</p>
                    <p className="mt-1 font-display font-semibold leading-tight">{next.title}</p>
                    <p className="text-xs text-muted">{next.course_name} · {dueLabel(next.due_at)}</p>
                    <Link to={`/homework/${next.id}`} className="btn btn-primary btn-sm mt-2"><Icon name="play" size={12} />Start</Link>
                  </div>
                ) : <p className="rounded-2xl bg-sunken p-3 text-sm text-muted">No upcoming deadlines. Try a practice game while it's quiet.</p>}
                <Link to="/planner" className="btn-quiet mt-auto text-xs">Plan your week in the planner →</Link>
              </Window>
            </div>
          </div>
        );
      }}</Query>
    </div>
  );
}

export function HomeworkDetail() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ["assignment", id], queryFn: () => api.get(`/assignments/${id}`) });
  return <Query q={q}>{(a: any) => <Detail a={a} />}</Query>;
}

/** Teacher's "Preview as student": the real student page, with nothing saved or handed in. */
export function HomeworkPreview() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ["assignment-preview", id], queryFn: () => api.get(`/assignments/${id}/preview`) });
  return <Query q={q}>{(a: any) => <div className="space-y-3">
    <div role="status" className="card flex flex-wrap items-center gap-2 bg-info-soft p-3 text-sm font-semibold"><Icon name="eye" size={16} /><span className="flex-1">Preview: this is what your students see. You can try the questions, but nothing is saved or handed in.</span><Link className="btn btn-soft btn-sm" to={`/teach/assignments/${a.id}`}>Back to the assignment</Link></div>
    <Detail a={a} preview />
  </div>}</Query>;
}

function Detail({ a, preview }: { a: any; preview?: boolean }) {
  const latest = a.submissions[0];
  const released = a.submissions.find((s: any) => s.status === "released");
  const returned = latest?.status === "returned";
  // After marks are out, a further attempt opens with a button so the results stay the focus.
  const [retry, setRetry] = useState(false);
  const attemptsLeft = a.max_attempts - a.submissions.filter((x: any) => x.submitted_at).length;
  const canRetry = a.can_submit && latest?.status === "released" && attemptsLeft > 0;
  const showForm = a.can_submit && (!latest?.submitted_at || returned || (canRetry && retry));
  // A new attempt starts from the last one: answers are filled in, and earlier files can be reused.
  const lastHanded = a.submissions.find((s: any) => s.submitted_at);
  const draft = latest?.status === "draft" ? latest : null;
  const startAnswers = draft ? draft.answers : lastHanded?.answers;
  const fromLast = !draft && !!lastHanded && Object.keys(lastHanded.answers ?? {}).length > 0;
  return (
    <div className="space-y-4">
      <PageHeader back={preview ? `/teach/assignments/${a.id}` : "/homework"} title={a.title} sub={<span className="flex flex-wrap items-center gap-2"><Chip tone="info">{a.course.name}</Chip><Chip>{KIND[a.kind]}</Chip><span>{dueLabel(a.due_at)} · {fmtDateTime(a.due_at)}</span>{a.allow_late ? <span className="text-xs">Late work accepted{a.late_penalty_pct ? ` (−${a.late_penalty_pct}%)` : ""}</span> : <span className="text-xs font-semibold text-danger">No late work</span>}</span>} />
      <div className="row g-4 items-start">
      <aside className="col-lg-4 space-y-4 lg:sticky lg:top-20" data-tour="hw-brief">
        <Window title="The brief" icon="clipboard" bar="sky-soft" bodyClass="p-4 space-y-3">
          {a.instructions ? <p className="whitespace-pre-wrap text-[15px] leading-relaxed"><Linkify text={a.instructions} /></p> : <p className="text-sm text-muted">No extra instructions. Follow the task on the right.</p>}
          <AttachedMaterials items={a.materials} />
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 rounded-2xl bg-sunken p-3 text-sm">
            <dt className="text-muted">Course</dt><dd className="font-semibold">{a.course.name}</dd>
            <dt className="text-muted">Type</dt><dd>{KIND[a.kind]}</dd>
            <dt className="text-muted">Due</dt><dd>{fmtDateTime(a.due_at)}</dd>
            <dt className="text-muted">Late work</dt><dd>{a.allow_late ? `Accepted${a.late_penalty_pct ? ` (−${a.late_penalty_pct}%)` : ""}` : "Not accepted"}</dd>
          </dl>
        </Window>
        {a.not_open && <Notice tone="info" icon="clock">This opens {fmtDateTime(a.available_from)}.</Notice>}
        {returned && latest.feedback && <Notice tone="warn" icon="replay" title="Your teacher returned this for another go"><p className="whitespace-pre-wrap">{latest.feedback}</p></Notice>}
      </aside>
      <div className="col-lg-8 space-y-4">
      {released && <Results a={a} s={released} />}
      {latest?.submitted_at && !released && !returned && <Pending a={a} s={latest} preview={preview} />}
      <div data-tour="hw-submit" className="space-y-4">
      {canRetry && !retry && !preview && <Section><div className="flex flex-wrap items-center gap-3"><p className="flex-1 text-sm"><b>You can try again.</b> {attemptsLeft} more attempt{attemptsLeft === 1 ? "" : "s"} left. Your last answers are filled in, so you only change what you want to fix.</p><button className="btn btn-primary" onClick={() => setRetry(true)}><Icon name="replay" size={14} /> Start attempt {a.submissions.filter((x: any) => x.submitted_at).length + 1}</button></div></Section>}
      {a.kind === "questions" && showForm && <QuestionForm a={a} preview={preview} draft={startAnswers} fromLast={fromLast ? lastHanded.attempt : 0} files={draft?.files ?? []} lastFiles={draft ? [] : lastHanded?.files ?? []} />}
      {a.kind === "questions" && preview && !a.questions.length && <Notice tone="warn" icon="alert">No questions yet: attach an answer key with questions so students have something to answer online.</Notice>}
      {preview && a.kind !== "questions" && a.kind !== "offline" && <Notice tone="info" icon="eye">{a.kind === "essay" ? "Students start a writing session here (with your timer and word limits)." : a.kind === "activity" ? `Students open the activity${a.activity ? ` "${a.activity.title}"` : ""} from here.` : "Students upload their file here."} The preview stops before anything is saved.</Notice>}
      {a.kind === "file" && showForm && !preview && <UploadForm a={a} accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.txt" files={draft?.files ?? []} lastFiles={draft ? [] : lastHanded?.files ?? []} />}
      {a.kind === "essay" && showForm && !preview && <EssayStart a={a} files={draft?.files ?? []} lastFiles={draft ? [] : lastHanded?.files ?? []} />}
      {a.kind === "offline" && !released && <Section title="Hand in on paper" icon="file" tone="peach"><p>Bring this to class. Your teacher will enter your mark here once it's marked.</p></Section>}
      {a.kind === "activity" && a.activity && showForm && !preview && <Section title="Activity" icon="puzzle" tone="lilac"><p className="mb-3">Complete the activity to hand this in — your score is recorded automatically.</p><Link className="btn btn-primary" to={`/play/${a.activity.id}?assignment=${a.id}`}><Icon name="play" size={14} /> Start {a.activity.title}</Link></Section>}
      {!a.can_submit && !latest?.submitted_at && a.submit_block && <Notice tone="danger" icon="lock">{a.submit_block}</Notice>}
      </div>
      </div>
      </div>
    </div>
  );
}


function Pending({ a, s, preview }: { a: any; s: any; preview?: boolean }) {
  const [ask, setAsk] = useState(false); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const t = useToast();
  const takeBack = async () => {
    setBusy(true);
    try {
      await api.post(`/submissions/${s.id}/take-back`);
      t.ok("Taken back. Make your changes, then hand it in again.");
      setAsk(false);
      qc.invalidateQueries({ queryKey: ["assignment", a.id] }); qc.invalidateQueries({ queryKey: ["assignments"] }); qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (e) { t.err(e); } finally { setBusy(false); }
  };
  const files: any[] = s.files ?? (s.file ? [s.file] : []);
  const late = new Date(a.due_at) < new Date();
  return (
    <Section>
      <div className="flex flex-wrap items-start gap-4">
        <Vignette seed="handed-in" pick={0} size={76} />
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-xl font-semibold">Handed in {relTime(s.submitted_at)}{s.is_late && <span className="ml-2"><Chip tone="warn">Late</Chip></span>}</h3>
          <p className="text-sm text-muted">{s.auto_submitted ? `${s.submit_reason}. ` : ""}Your teacher checks every mark before you see it, so results appear once they release them.</p>
          {files.length > 0 && <ul className="mt-1 space-y-0.5">{files.map((f) => <li key={f.id}><a className="link text-sm" href={`/api/files/${f.id}`} target="_blank" rel="noopener noreferrer">{f.name}</a></li>)}</ul>}
          {s.word_count ? <p className="text-sm">{s.word_count} words</p> : null}
          {!preview && (s.take_back === "" ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button className="btn btn-soft btn-sm" onClick={() => setAsk(true)}><Icon name="replay" size={14} /> Take back to edit</button>
              <span className="text-xs text-muted">Handed in by mistake or want to change something? You can until your teacher starts marking.</span>
            </div>
          ) : s.take_back && <p className="mt-2 text-xs text-muted">{s.take_back} It can't be taken back now.</p>)}
        </div>
      </div>
      <Confirm open={ask} title="Take this back to edit?" confirmLabel="Take back" busy={busy} onConfirm={takeBack} onClose={() => setAsk(false)}>
        <p>Your {a.kind === "questions" && !files.length ? "answers stay" : "files stay"} as they are. Change what you need, then press Hand in again.</p>
        <p className="mt-1 text-sm text-muted">It won't count as handed in until you do{late ? ", and handing in again now counts as late" : ""}.</p>
      </Confirm>
    </Section>
  );
}

function Results({ a, s }: { a: any; s: any }) {
  const p = pct(s.score, s.max_score);
  return (
    <Section title="Your result" icon="star" tone="butter">
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <div className="grid h-24 w-24 place-items-center pxc2 bg-sage-soft" style={{ border: "3px solid rgb(var(--plum))" }}><span className="font-pixel text-3xl">{p}%</span></div>
        <div><div className="font-pixel text-3xl">{s.score} / {s.max_score}</div>{s.penalty_pct ? <div className="text-sm text-danger font-semibold">Includes a {s.penalty_pct}% late penalty</div> : null}<div className="text-sm text-muted">Released {relTime(s.released_at)}</div></div>
      </div>
      {s.feedback && <div className="mb-4 card-flat p-3.5"><div className="eyebrow mb-1">Teacher's feedback</div><p className="whitespace-pre-wrap">{s.feedback}</p></div>}
      {s.rubric_scores && a.rubric && (
        <table className="tbl mb-4"><thead><tr><th>Criterion</th><th className="text-right">Score</th></tr></thead><tbody>
          {a.rubric.criteria.map((c: any) => <tr key={c.id}><td><b>{c.label}</b><div className="text-xs text-muted">{c.description}</div></td><td className="text-right font-semibold">{s.rubric_scores[c.id] ?? "—"} / {c.max}</td></tr>)}
        </tbody></table>
      )}
      {s.text_html && <div className="prose-essay mb-4 pxc border-2 border-edge p-4" dangerouslySetInnerHTML={{ __html: s.text_html }} />}
      {s.comments?.length > 0 && <div className="mb-4 space-y-2">{s.comments.map((c: any) => <div key={c.id} className="pxc border-l-4 border-primary bg-primary-soft p-2 text-sm">{c.quote && <q className="block italic text-muted">{c.quote}</q>}<b>{c.author}:</b> {c.body}</div>)}</div>}
      {s.results?.length > 0 && (
        <ul className="space-y-2">{s.results.map((r: any) => (
          <li key={r.item_id} className={`pxc border-2 p-3 ${r.final_result === "correct" ? "border-success/50 bg-success-soft/40" : r.final_result === "partial" ? "border-warn/60 bg-warn-soft/40" : "border-danger/50 bg-danger-soft/30"}`}>
            <div className="flex items-start justify-between gap-2"><div className="flex items-start gap-2 font-semibold"><span className={`mt-0.5 ${r.final_result === "correct" ? "text-success" : r.final_result === "partial" ? "text-warn" : "text-danger"}`}><Icon name={r.final_result === "correct" ? "check" : r.final_result === "partial" ? "star" : "close"} size={14} label={r.final_result} /></span>Q{r.label}. {r.prompt}</div><span className="whitespace-nowrap font-pixel text-lg">{r.final_marks}/{r.marks}</span></div>
            {r.image_file_id && <div className="mt-1.5"><QuestionImage id={r.image_file_id} label={r.label} /></div>}
            <div className="mt-1 text-sm">Your answer: <span className="font-mono">{r.student_answer || <i className="text-muted">blank</i>}</span></div>
            {r.answer && r.final_result !== "correct" && <div className="text-sm">Expected: <span className="font-mono">{r.answer}{r.unit ? ` ${r.unit}` : ""}</span></div>}
            {r.explanation && <div className="mt-1 whitespace-pre-wrap rounded-lg bg-sunken/70 px-2 py-1 text-sm text-muted"><b className="text-ink">Working:</b> {r.explanation}</div>}
            {r.feedback && <div className="mt-1 text-sm"><b>Teacher:</b> {r.feedback}</div>}
          </li>))}</ul>
      )}
      {s.results?.some((r: any) => r.final_result !== "correct") && <p className="mt-3 text-sm text-muted">Questions you missed were added to your <Link to="/mistakes" className="link">mistake notebook</Link> for review.</p>}
    </Section>
  );
}

function QuestionForm({ a, draft, preview, fromLast, files, lastFiles }: { a: any; draft?: Record<string, string>; preview?: boolean; fromLast?: number; files: any[]; lastFiles: any[] }) {
  const [answers, setAnswers] = useState<Record<string, string>>(draft ?? {});
  const [saved, setSaved] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState(false);
  const [confirm, setConfirm] = useState(false); const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"online" | "upload">(files.length || (!Object.keys(draft ?? {}).length && lastFiles.length) ? "upload" : "online");
  const dirty = useRef(false); const qc = useQueryClient(); const t = useToast(); const nav = useNavigate();
  const backupKey = `upwise:hw:${a.id}`;
  useEffect(() => { // restore a newer local backup (e.g. after going offline)
    if (preview) return;
    try { const b = JSON.parse(localStorage.getItem(backupKey) ?? "null"); if (b && Object.keys(b.answers ?? {}).length && JSON.stringify(b.answers) !== JSON.stringify(draft ?? {})) { setAnswers(b.answers); dirty.current = true; t.info("Restored answers saved on this device."); } } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    if (!dirty.current || preview) return;
    localStorage.setItem(backupKey, JSON.stringify({ answers, at: Date.now() }));
    const h = window.setTimeout(async () => {
      try { await api.put(`/assignments/${a.id}/draft`, { answers }); setSaved(new Date().toISOString()); setSaveErr(false); }
      catch { setSaveErr(true); }
    }, 1200);
    return () => window.clearTimeout(h);
  }, [answers]);
  const set = (k: string, v: string) => { dirty.current = true; setAnswers((x) => ({ ...x, [k]: v })); };
  const answered = a.questions.filter((qq: any) => String(answers[qq.label] ?? "").trim()).length;
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/assignments/${a.id}/submit`, { answers });
      localStorage.removeItem(backupKey);
      t.ok(r.late ? "Handed in (late)." : "Handed in! Your teacher will check it soon.");
      qc.invalidateQueries({ queryKey: ["assignment", a.id] }); qc.invalidateQueries({ queryKey: ["assignments"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); qc.invalidateQueries({ queryKey: ["me"] });
      setConfirm(false);
    } catch (e) { t.err(e); } finally { setBusy(false); }
  };
  const canUpload = a.submission_modes.includes("upload");
  const renderOne = (qq: any) => (
            <li key={qq.id} className="card-flat p-3.5 sm:p-4">
              <div className="mb-2.5 flex justify-between gap-3"><label htmlFor={`q-${qq.id}`} className="flex gap-2.5 font-medium leading-snug"><span className={`grid h-7 min-w-7 shrink-0 place-items-center px-1 font-pixel text-sm pxc ${String(answers[qq.label] ?? "").trim() ? "bg-primary text-white" : "bg-surface text-ink"}`} style={{ border: "2px solid rgb(var(--plum) / .7)" }}>{qq.label}</span><span className="pt-0.5">{qq.prompt}</span></label><Chip tone="butter">{qq.marks} mark{qq.marks === 1 ? "" : "s"}</Chip></div>
              {qq.instructions && <p className="mb-2 text-sm text-muted">{qq.instructions}</p>}
              {qq.image_file_id && <QuestionImage id={qq.image_file_id} label={qq.label} />}
              {qq.qtype === "mcq" && qq.options?.length ? (
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">{qq.options.map((o: any) => (
                  <label key={o.id} className={`flex cursor-pointer items-center gap-2 pxc border-2 bg-surface p-2.5 transition ${answers[qq.label] === o.id ? "border-primary bg-primary-soft" : "border-edge hover:border-primary/50"}`}>
                    <input type="radio" name={qq.id} checked={answers[qq.label] === o.id} onChange={() => set(qq.label, o.id)} /> <b>{o.id}.</b> {o.text}</label>))}</div>
              ) : qq.qtype === "truefalse" ? (
                <div className="flex gap-2">{["True", "False"].map((v) => <button type="button" key={v} className={`btn ${answers[qq.label] === v ? "btn-primary" : "btn-soft"}`} onClick={() => set(qq.label, v)}>{v}</button>)}</div>
              ) : qq.qtype === "subjective" || qq.qtype === "long" ? (
                <textarea id={`q-${qq.id}`} className="input min-h-[110px]" value={answers[qq.label] ?? ""} onChange={(e) => set(qq.label, e.target.value)} />
              ) : (
                <div className="flex items-center gap-2"><input id={`q-${qq.id}`} className="input" value={answers[qq.label] ?? ""} onChange={(e) => set(qq.label, e.target.value)} autoComplete="off" />{qq.unit && <span className="font-semibold text-muted">{qq.unit}</span>}</div>
              )}
            </li>);
  return (
    <Section title="Your answers" icon="pencil" tone="primary" action={<span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted" aria-live="polite">{saveErr ? <Chip tone="danger"><Icon name="alert" size={12} />Not saved to the server, kept on this device</Chip> : saved ? <Chip tone="success"><Icon name="check" size={12} />Draft saved {relTime(saved)}</Chip> : preview ? "Preview: nothing is saved" : "Answers save automatically"}</span>}>
      {canUpload && !preview && <div className="mb-4"><Tabs tabs={[["online", "Type answers"], ["upload", "Upload my work"]]} value={mode} onChange={setMode} /></div>}
      {mode === "upload" ? <UploadForm a={a} files={files} lastFiles={lastFiles} accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.doc,.txt" inline hint="Photos of handwritten work are fine: add one per page. We'll read your answers and your teacher checks anything unclear." /> : (
        <>
          {fromLast ? <p className="mb-3 pxc bg-info-soft p-2.5 text-sm font-semibold">Your answers from attempt {fromLast} are filled in. Change what you need, then hand in again.</p> : null}
          <ol className="space-y-4">{blocks(a.questions).map((b) => b.group ? (
            <li key={b.key}><GroupBlock g={b.group} items={b.items} answers={answers} set={set} /></li>
          ) : renderOne(b.items[0]))}</ol>
          <div className="sticky bottom-[72px] lg:bottom-3 z-10 mt-4 flex flex-wrap items-center justify-between gap-3 bg-surface p-3 pxc" style={{ border: "2px solid rgb(var(--plum))" }}>
            <div className="flex min-w-[10rem] flex-1 items-center gap-3"><span className="font-pixel text-lg whitespace-nowrap">{answered}/{a.questions.length}</span><div className="flex-1 max-w-xs"><ProgressBar value={answered} max={a.questions.length} tone="sage" label="Questions answered" /></div></div>
            <button className="btn btn-primary" disabled={!answered || preview} title={preview ? "Students hand in here. Disabled in preview." : undefined} onClick={() => setConfirm(true)}>Hand in</button>
          </div>
        </>
      )}
      <Confirm open={confirm} title="Hand in your answers?" confirmLabel="Hand in" busy={busy} onConfirm={submit} onClose={() => setConfirm(false)}>
        {answered < a.questions.length ? <p className="font-semibold text-warn">You've left {a.questions.length - answered} question{a.questions.length - answered === 1 ? "" : "s"} blank.</p> : <p>All questions answered.</p>}
        <TakeBackNote a={a} />
      </Confirm>
    </Section>
  );
}

function TakeBackNote({ a }: { a: any }) {
  return <p className="mt-1 text-sm text-muted">You can take it back to edit until your teacher starts marking it.{a.max_attempts === 1 ? " After that, this is your only attempt." : ""}</p>;
}

/** Files are added one by one (or several at once) and kept until hand-in, so a new upload never replaces the others. */
function UploadForm({ a, accept, inline, hint, files: initial, lastFiles }: { a: any; accept: string; inline?: boolean; hint?: string; files: any[]; lastFiles: any[] }) {
  const [files, setFiles] = useState<any[]>(initial);
  const [adding, setAdding] = useState<string[]>([]); const [busy, setBusy] = useState(false); const [ask, setAsk] = useState(false);
  const qc = useQueryClient(); const t = useToast();
  useEffect(() => { setFiles(initial); }, [initial.map((f) => f.id).join()]);
  const add = async (list: File[]) => {
    for (const file of list) {
      setAdding((x) => [...x, file.name]);
      try { const fd = new FormData(); fd.append("file", file); const r = await api.upload(`/assignments/${a.id}/draft/files`, fd); setFiles(r.files); }
      catch (e) { t.err(e); } finally { setAdding((x) => x.filter((n) => n !== file.name)); }
    }
  };
  const remove = async (id: string) => { try { const r = await api.del(`/assignments/${a.id}/draft/files/${id}`); setFiles(r.files); } catch (e) { t.err(e); } };
  const reuse = async () => { try { const r = await api.post(`/assignments/${a.id}/draft/reuse-files`); setFiles(r.files); } catch (e) { t.err(e); } };
  const send = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/assignments/${a.id}/submit`, { with_files: true });
      t.ok(r.late ? "Handed in (late)." : "Handed in! Your teacher will check it soon.");
      setAsk(false);
      qc.invalidateQueries({ queryKey: ["assignment", a.id] }); qc.invalidateQueries({ queryKey: ["assignments"] }); qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (e) { t.err(e); } finally { setBusy(false); }
  };
  const body = (
    <div className="space-y-3">
      {lastFiles.length > 0 && !files.length && <div className="flex flex-wrap items-center gap-2 pxc bg-info-soft p-2.5 text-sm"><span className="flex-1 font-semibold">Last time you handed in {lastFiles.map((f) => f.name).join(", ")}.</span><button className="btn btn-soft btn-sm" onClick={reuse}>Use those again</button></div>}
      <FileDrop accept={accept} onFiles={add} hint={hint ?? `Accepted: ${accept.replaceAll(".", " ").trim()}. Add as many as you need.`} disabled={busy} />
      {(files.length > 0 || adding.length > 0) && (
        <ul className="space-y-1.5" aria-live="polite">
          {files.map((f, i) => (
            <li key={f.id} className="flex items-center gap-2 card-flat p-2.5 text-sm">
              <span className="font-pixel text-xs text-muted">{i + 1}</span>
              <a className="link min-w-0 flex-1 truncate font-semibold" href={`/api/files/${f.id}`} target="_blank" rel="noopener noreferrer">{f.name}</a>
              {f.size ? <span className="text-xs text-muted">{(f.size / 1024).toFixed(0)} KB</span> : null}
              <button className="btn btn-ghost btn-sm" aria-label={`Remove ${f.name}`} disabled={busy} onClick={() => remove(f.id)}><Icon name="trash" size={14} /></button>
            </li>))}
          {adding.map((n) => <li key={n} className="card-flat p-2.5 text-sm text-muted">Uploading {n}…</li>)}
        </ul>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted">{files.length ? "Files are kept here until you hand in. Nothing is sent to your teacher yet." : ""}</span>
        <button className="btn btn-primary" disabled={!files.length || busy || adding.length > 0} onClick={() => setAsk(true)}>Hand in {files.length > 1 ? `${files.length} files` : "my file"}</button>
      </div>
      <Confirm open={ask} title={`Hand in ${files.length} file${files.length === 1 ? "" : "s"}?`} confirmLabel="Hand in" busy={busy} onConfirm={send} onClose={() => setAsk(false)}>
        <ul className="list-disc pl-5 text-sm">{files.map((f) => <li key={f.id}>{f.name}</li>)}</ul>
        <TakeBackNote a={a} />
      </Confirm>
    </div>
  );
  return inline ? body : <Section title="Upload your work" icon="upload" tone="sky">{body}</Section>;
}

function EssayStart({ a, files, lastFiles }: { a: any; files: any[]; lastFiles: any[] }) {
  const e = a.essay ?? {};
  const formats: string[] = e.formats ?? ["online"];
  const [mode, setMode] = useState<"online" | "upload">(formats.includes("online") ? "online" : "upload");
  return (
    <Section title="Writing task" icon="pencil" tone="lilac">
      {e.prompt && <blockquote className="mb-3 pxc border-l-4 border-primary bg-primary-soft p-3 font-semibold">{e.prompt}</blockquote>}
      <ul className="mb-4 flex flex-wrap gap-2 text-sm">
        {e.time_limit_min ? <Chip tone="warn"><Icon name="clock" size={12} />{e.time_limit_min} min once you start</Chip> : <Chip>No time limit</Chip>}
        {e.min_words ? <Chip>Min {e.min_words} words</Chip> : null}{e.max_words ? <Chip>Max {e.max_words} words</Chip> : null}
        {e.allow_pause ? <Chip tone="info">Pausing allowed</Chip> : null}
      </ul>
      {a.rubric && <details className="mb-4 pxc border-2 border-edge p-3"><summary className="cursor-pointer font-semibold">How it's marked: {a.rubric.title}</summary><ul className="mt-2 space-y-1 text-sm">{a.rubric.criteria.map((c: any) => <li key={c.id}><b>{c.label}</b> ({c.max}) — {c.description}</li>)}</ul></details>}
      {formats.length > 1 && <div className="mb-3"><Tabs tabs={[["online", "Write online"], ["upload", "Upload a file"]]} value={mode} onChange={setMode} /></div>}
      {mode === "online" ? (
        <div>
          {a.writing ? <p className="mb-2 font-semibold text-lilac-ink">You've already started — your work is saved. {a.writing.remaining_ms !== null ? "The timer kept running on the server." : ""}</p>
            : e.time_limit_min ? <p className="mb-2 text-sm"><b>The timer starts when you press Start</b> and keeps running even if you close the page. When it ends, your work is handed in automatically{e.grace_min ? ` after a ${e.grace_min}-minute grace period` : ""}.</p> : null}
          <Link to={`/write/${a.id}`} className="btn btn-primary"><Icon name="edit" size={14} /> {a.writing ? "Continue writing" : "Start writing"}</Link>
        </div>
      ) : <UploadForm a={a} files={files} lastFiles={lastFiles} accept=".pdf,.doc,.docx,.txt" inline hint="Word or PDF, up to the size limit." />}
    </Section>
  );
}

/** Consecutive questions that share a passage or a box are shown together. */
function blocks(qs: any[]): { key: string; group: any | null; items: any[] }[] {
  const out: { key: string; group: any | null; items: any[] }[] = [];
  for (const q of qs) {
    const last = out[out.length - 1];
    if (q.group_key && q.group && last?.key === `g:${q.group_key}`) last.items.push(q);
    else out.push({ key: q.group_key && q.group ? `g:${q.group_key}` : q.id, group: q.group_key ? q.group : null, items: [q] });
  }
  return out;
}

/** The box of words (or the lettered list for matching), shown once for the whole group. */
function BankBox({ g }: { g: any }) {
  if (!g.bank?.length) return null;
  if (g.kind === "match") return (
    <ul className="mb-3 grid gap-1.5 rounded-2xl border-2 border-dashed border-edge p-3 text-sm sm:grid-cols-2">{g.bank.map((b: any) => <li key={b.id}><b className="mr-1.5">{b.id})</b>{b.text}</li>)}</ul>);
  return (
    <div className="mb-3 rounded-2xl border-2 border-dashed border-edge p-3" aria-label="Words to choose from">
      <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Choose from the box</div>
      <div className="flex flex-wrap gap-1.5">{g.bank.map((b: any) => <span key={b.id} className="chip bg-butter-soft text-butter-ink !text-[13px]">{b.text}</span>)}</div>
    </div>);
}

/** One answer control for a grouped question: a short list to pick from when there's a box, else a text box. */
function GroupAnswer({ g, q, value, set, inline }: { g: any; q: any; value: string; set: (k: string, v: string) => void; inline?: boolean }) {
  const label = `Answer ${q.label}`;
  const width = inline ? { width: `${Math.max(6, Math.min(18, (value?.length ?? 0) + 3))}ch` } : undefined;
  if (g.bank?.length) return (
    <select aria-label={label} className={`input ${inline ? "!inline-block !w-auto !py-0.5 !px-1.5 align-baseline" : "max-w-xs"}`} value={value ?? ""} onChange={(e) => set(q.label, e.target.value)}>
      <option value="">{inline ? "…" : "Choose…"}</option>
      {g.bank.map((b: any) => g.kind === "match" ? <option key={b.id} value={b.id}>{b.id}) {b.text.length > 40 ? b.text.slice(0, 38) + "…" : b.text}</option> : <option key={b.id} value={b.text}>{b.text}</option>)}
    </select>);
  return <input aria-label={label} className={`input ${inline ? "!inline-block !py-0.5 !px-1.5 align-baseline" : ""}`} style={width} value={value ?? ""} onChange={(e) => set(q.label, e.target.value)} autoComplete="off" />;
}

function GroupBlock({ g, items, answers, set }: { g: any; items: any[]; answers: Record<string, string>; set: (k: string, v: string) => void }) {
  const done = items.filter((q) => String(answers[q.label] ?? "").trim()).length;
  const marks = items.reduce((t, q) => t + (Number(q.marks) || 0), 0);
  const range = items.length > 1 ? `${items[0].label}–${items[items.length - 1].label}` : items[0].label;
  const heading = g.title || (g.kind === "gapfill" ? "Fill in the gaps" : g.kind === "match" ? "Match each one to a letter" : "Use a word from the box");
  return (
    <div className="card-flat p-3.5 sm:p-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 font-medium"><span className={`grid h-7 min-w-7 shrink-0 place-items-center px-1.5 font-pixel text-sm pxc ${done === items.length ? "bg-primary text-white" : "bg-surface text-ink"}`}>{range}</span>{heading}</div>
        <span className="text-xs text-muted">{done}/{items.length} · {marks} mark{marks === 1 ? "" : "s"}</span>
      </div>
      {items[0].instructions && <p className="mb-2 text-sm text-muted">{items[0].instructions}</p>}
      <BankBox g={g} />
      {g.kind === "gapfill" && g.passage ? (
        <p className="text-[15px] leading-[2.4]">{String(g.passage).split(/(\{\{\d+\}\})/).map((part: string, i: number) => {
          const m = part.match(/^\{\{(\d+)\}\}$/); const q = m ? items[Number(m[1]) - 1] : null;
          return q ? <span key={i} className="mx-0.5 inline-flex items-baseline gap-1"><sup className="text-[10px] font-semibold text-muted">{q.label}</sup><GroupAnswer g={g} q={q} value={answers[q.label]} set={set} inline /></span> : <React.Fragment key={i}>{part}</React.Fragment>;
        })}</p>
      ) : (
        <ol className="space-y-2">{items.map((q) => (
          <li key={q.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {q.image_file_id && <div className="w-full"><QuestionImage id={q.image_file_id} label={q.label} /></div>}
            <span className="min-w-[2rem] font-semibold">{q.label}.</span>
            {q.prompt && <span className="min-w-[8rem] flex-1">{q.prompt}</span>}
            <GroupAnswer g={g} q={q} value={answers[q.label]} set={set} />
          </li>))}</ol>
      )}
    </div>
  );
}

/** A question's picture: tap to open it full size. */
function QuestionImage({ id, label }: { id: string; label: string }) {
  return <a href={`/api/files/${id}`} target="_blank" rel="noopener noreferrer" className="mb-2.5 block w-fit"><img src={`/api/files/${id}`} alt={`Picture for question ${label}`} className="max-h-72 max-w-full rounded-xl border-2 border-edge bg-white object-contain" loading="lazy" /></a>;
}

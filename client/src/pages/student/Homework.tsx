import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../../lib/api";
import { dueLabel, fmtDateTime, pct, relTime } from "../../lib/format";
import { Chip, Confirm, Empty, FileDrop, Icon, IconTile, Notice, PageHeader, ProgressBar, Query, Section, Tabs, TILE, useToast, Vignette } from "../../components/ui";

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

export function HomeworkList() {
  const q = useQuery({ queryKey: ["assignments"], queryFn: () => api.get("/assignments") });
  const [tab, setTab] = useState<"todo" | "done" | "all">("todo");
  return (
    <div>
      <PageHeader icon="note" tone="peach" title="Homework" sub="Everything your teachers have set, with deadlines from the server clock." />
      <div className="mb-4" data-tour="hw-filters"><Tabs tabs={[["todo", "To do"], ["done", "Handed in & marked"], ["all", "All"]]} value={tab} onChange={setTab} /></div>
      <Query q={q}>{(list: any[]) => {
        const rows = list.filter((a) => tab === "all" ? true : tab === "done" ? !!a.latest?.submitted_at && a.latest?.status !== "returned" : !a.latest?.submitted_at || a.latest?.status === "returned")
          .sort((a, b) => tab === "done" ? +new Date(b.due_at) - +new Date(a.due_at) : +new Date(a.due_at) - +new Date(b.due_at));
        if (!rows.length) return <Empty title={tab === "todo" ? "Nothing to do — nice!" : "Nothing here yet"} icon="check" />;
        return (
          <div className="grid gap-3 md:grid-cols-2" data-tour="hw-list">{rows.map((a) => {
            const [label, tone] = studentState(a);
            return (
              <Link key={a.id} to={`/homework/${a.id}`} className="card lift flex gap-3.5 p-4">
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
          })}</div>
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

function Detail({ a }: { a: any }) {
  const latest = a.submissions[0];
  const released = a.submissions.find((s: any) => s.status === "released");
  const returned = latest?.status === "returned";
  const showForm = a.can_submit && (!latest?.submitted_at || returned);
  return (
    <div className="space-y-4">
      <PageHeader back="/homework" title={a.title} sub={<span className="flex flex-wrap items-center gap-2"><Chip tone="info">{a.course.name}</Chip><Chip>{KIND[a.kind]}</Chip><span>{dueLabel(a.due_at)} · {fmtDateTime(a.due_at)}</span>{a.allow_late ? <span className="text-xs">Late work accepted{a.late_penalty_pct ? ` (−${a.late_penalty_pct}%)` : ""}</span> : <span className="text-xs font-semibold text-danger">No late work</span>}</span>} />
      {a.instructions && <div data-tour="hw-brief"><Section title="Instructions"><p className="whitespace-pre-wrap">{a.instructions}</p></Section></div>}
      {a.not_open && <Notice tone="info" icon="clock">This opens {fmtDateTime(a.available_from)}.</Notice>}
      {returned && latest.feedback && <Notice tone="warn" icon="replay" title="Your teacher returned this for another go"><p className="whitespace-pre-wrap">{latest.feedback}</p></Notice>}
      {released && <Results a={a} s={released} />}
      {latest?.submitted_at && !released && !returned && <Pending s={latest} />}
      <div data-tour="hw-submit" className="space-y-4">
      {a.kind === "questions" && showForm && <QuestionForm a={a} draft={latest?.status === "draft" ? latest.answers : undefined} />}
      {a.kind === "file" && showForm && <UploadForm a={a} accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.txt" />}
      {a.kind === "essay" && showForm && <EssayStart a={a} />}
      {a.kind === "offline" && !released && <Section title="Hand in on paper" icon="file" tone="peach"><p>Bring this to class. Your teacher will enter your mark here once it's marked.</p></Section>}
      {a.kind === "activity" && a.activity && showForm && <Section title="Activity" icon="puzzle" tone="lilac"><p className="mb-3">Complete the activity to hand this in — your score is recorded automatically.</p><Link className="btn btn-primary" to={`/play/${a.activity.id}?assignment=${a.id}`}><Icon name="play" size={14} /> Start {a.activity.title}</Link></Section>}
      {!a.can_submit && !latest?.submitted_at && a.submit_block && <Notice tone="danger" icon="lock">{a.submit_block}</Notice>}
      </div>
    </div>
  );
}

function Pending({ s }: { s: any }) {
  return (
    <Section>
      <div className="flex flex-wrap items-start gap-4">
        <Vignette seed="handed-in" pick={0} size={76} />
        <div>
          <h3 className="font-display text-xl font-semibold">Handed in {relTime(s.submitted_at)}{s.is_late && <span className="ml-2"><Chip tone="warn">Late</Chip></span>}</h3>
          <p className="text-sm text-muted">{s.auto_submitted ? `${s.submit_reason}. ` : ""}Your teacher checks every mark before you see it, so results appear once they release them.</p>
          {s.file && <a className="link text-sm" href={`/api/files/${s.file.id}`}>{s.file.name}</a>}
          {s.word_count ? <p className="text-sm">{s.word_count} words</p> : null}
        </div>
      </div>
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
            <div className="mt-1 text-sm">Your answer: <span className="font-mono">{r.student_answer || <i className="text-muted">blank</i>}</span></div>
            {r.answer && r.final_result !== "correct" && <div className="text-sm">Expected: <span className="font-mono">{r.answer}{r.unit ? ` ${r.unit}` : ""}</span></div>}
            {r.explanation && <div className="text-sm text-muted">{r.explanation}</div>}
            {r.feedback && <div className="mt-1 text-sm"><b>Teacher:</b> {r.feedback}</div>}
          </li>))}</ul>
      )}
      {s.results?.some((r: any) => r.final_result !== "correct") && <p className="mt-3 text-sm text-muted">Questions you missed were added to your <Link to="/mistakes" className="link">mistake notebook</Link> for review.</p>}
    </Section>
  );
}

function QuestionForm({ a, draft }: { a: any; draft?: Record<string, string> }) {
  const [answers, setAnswers] = useState<Record<string, string>>(draft ?? {});
  const [saved, setSaved] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState(false);
  const [confirm, setConfirm] = useState(false); const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"online" | "upload">("online");
  const dirty = useRef(false); const qc = useQueryClient(); const t = useToast(); const nav = useNavigate();
  const backupKey = `upwise:hw:${a.id}`;
  useEffect(() => { // restore a newer local backup (e.g. after going offline)
    try { const b = JSON.parse(localStorage.getItem(backupKey) ?? "null"); if (b && Object.keys(b.answers ?? {}).length && JSON.stringify(b.answers) !== JSON.stringify(draft ?? {})) { setAnswers(b.answers); dirty.current = true; t.info("Restored answers saved on this device."); } } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    if (!dirty.current) return;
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
  return (
    <Section title="Your answers" icon="pencil" tone="primary" action={<span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted" aria-live="polite">{saveErr ? <Chip tone="danger"><Icon name="alert" size={12} />Not saved to the server, kept on this device</Chip> : saved ? <Chip tone="success"><Icon name="check" size={12} />Draft saved {relTime(saved)}</Chip> : "Answers save automatically"}</span>}>
      {canUpload && <div className="mb-4"><Tabs tabs={[["online", "Type answers"], ["upload", "Upload my work"]]} value={mode} onChange={setMode} /></div>}
      {mode === "upload" ? <UploadForm a={a} accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.doc,.txt" inline hint="Photos of handwritten work are fine. We'll read your answers and your teacher checks anything unclear." /> : (
        <>
          <ol className="space-y-4">{a.questions.map((qq: any) => (
            <li key={qq.id} className="card-flat p-3.5 sm:p-4">
              <div className="mb-2.5 flex justify-between gap-3"><label htmlFor={`q-${qq.id}`} className="flex gap-2.5 font-medium leading-snug"><span className={`grid h-7 min-w-7 shrink-0 place-items-center px-1 font-pixel text-sm pxc ${String(answers[qq.label] ?? "").trim() ? "bg-primary text-white" : "bg-surface text-ink"}`} style={{ border: "2px solid rgb(var(--plum) / .7)" }}>{qq.label}</span><span className="pt-0.5">{qq.prompt}</span></label><Chip tone="butter">{qq.marks} mark{qq.marks === 1 ? "" : "s"}</Chip></div>
              {qq.instructions && <p className="mb-2 text-sm text-muted">{qq.instructions}</p>}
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
            </li>))}</ol>
          <div className="sticky bottom-[72px] lg:bottom-3 z-10 mt-4 flex flex-wrap items-center justify-between gap-3 bg-surface p-3 pxc" style={{ border: "2px solid rgb(var(--plum))" }}>
            <div className="flex min-w-[10rem] flex-1 items-center gap-3"><span className="font-pixel text-lg whitespace-nowrap">{answered}/{a.questions.length}</span><div className="flex-1 max-w-xs"><ProgressBar value={answered} max={a.questions.length} tone="sage" label="Questions answered" /></div></div>
            <button className="btn btn-primary" disabled={!answered} onClick={() => setConfirm(true)}>Hand in</button>
          </div>
        </>
      )}
      <Confirm open={confirm} title="Hand in your answers?" confirmLabel="Hand in" busy={busy} onConfirm={submit} onClose={() => setConfirm(false)}>
        {answered < a.questions.length ? <p className="font-semibold text-warn">You've left {a.questions.length - answered} question{a.questions.length - answered === 1 ? "" : "s"} blank.</p> : <p>All questions answered.</p>}
        {a.max_attempts === 1 && <p className="text-sm text-muted mt-1">You only get one attempt at this.</p>}
      </Confirm>
    </Section>
  );
}

function UploadForm({ a, accept, inline, hint }: { a: any; accept: string; inline?: boolean; hint?: string }) {
  const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const t = useToast();
  const send = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData(); fd.append("file", file);
      const r = await api.upload(`/assignments/${a.id}/submit`, fd);
      t.ok(r.late ? "Uploaded (late)." : "Uploaded and handed in.");
      qc.invalidateQueries({ queryKey: ["assignment", a.id] }); qc.invalidateQueries({ queryKey: ["assignments"] }); qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (e) { t.err(e); } finally { setBusy(false); }
  };
  const body = (
    <div className="space-y-3">
      <FileDrop accept={accept} onFile={setFile} hint={hint ?? `Accepted: ${accept.replaceAll(".", " ").trim()}`} disabled={busy} />
      {file && <div className="flex items-center justify-between gap-2 card-flat p-2.5 text-sm"><span className="truncate font-semibold">{file.name} · {(file.size / 1024).toFixed(0)} KB</span><button className="btn btn-primary btn-sm" disabled={busy} onClick={send}>{busy ? "Uploading…" : "Hand in this file"}</button></div>}
    </div>
  );
  return inline ? body : <Section title="Upload your work">{body}</Section>;
}

function EssayStart({ a }: { a: any }) {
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
      ) : <UploadForm a={a} accept=".pdf,.doc,.docx,.txt" inline hint="Word or PDF, up to the size limit." />}
    </Section>
  );
}

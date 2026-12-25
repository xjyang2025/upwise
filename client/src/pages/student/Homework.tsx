import React, { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { dueLabel, fmtDateTime, pct, relTime } from "../../lib/format";
import { AttachedMaterials, Chip, Cols, RichText, Confirm, Empty, FileDrop, Icon, IconTile, Notice, PageHeader, ProgressBar, Query, Section, Spinner, Tabs, TILE, useToast, Window } from "../../components/ui";
import { FileLink } from "../../components/FileViewer";
import { PaperLabel, praise, Sticker } from "../../components/Scenery";
import { useT } from "../../lib/i18n";
import { Countdown, TypedOnly, useSaver, type Work } from "../../lib/work";

const EssayBox = lazy(() => import("../../components/EssayBox"));

const KIND_ICON: Record<string, string> = { questions: "note", essay: "pencil", file: "upload", offline: "file", activity: "puzzle", mixed: "clipboard" };

const KIND: Record<string, string> = { questions: "Questions", essay: "Writing", file: "File upload", offline: "On paper", activity: "Activity", mixed: "Mixed" };
/** "Questions", or "Questions + Writing" for homework that mixes types. */
export const kindLabel = (a: any, t: (k: string) => string) => a.kind === "mixed" && a.parts?.length ? a.parts.map((p: any) => t(KIND[p.type ?? p])).join(" + ") : t(KIND[a.kind] ?? a.kind);
const refresh = (qc: ReturnType<typeof useQueryClient>, id: string) => { for (const k of [["assignment", id], ["assignments"], ["dashboard"], ["me"]]) void qc.invalidateQueries({ queryKey: k }); };
const studentState = (a: any) => {
  if (a.state === "graded") return ["Marked", "success"];
  if (a.latest?.status === "returned") return ["Returned — try again", "warn"];
  if (a.latest?.submitted_at) return ["Handed in", "primary"];
  if (a.writing) return ["In progress", "lilac"];
  if (new Date(a.due_at) < new Date()) return [a.kind === "offline" ? "Past due" : "Overdue", "danger"];
  return ["To do", "info"];
};

const isDone = (a: any) => !!a.latest?.submitted_at && a.latest?.status !== "returned";

export function HomeworkList() { const t = useT();
  const q = useQuery({ queryKey: ["assignments"], queryFn: () => api.get("/assignments") });
  const [tab, setTab] = useState<"todo" | "done" | "all">("todo");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon="note" tone="peach" sticker="pen" title="Homework" sub="Everything your teachers have set, with deadlines from the server clock." />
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
          <div className="row row-stretch g-4">
            <div className="col-lg-8 col-xl-9">
              <Window tour="hw-list" title={tab === "todo" ? "To do" : tab === "done" ? "Handed in & marked" : "All homework"} icon="note" bar="peach-soft" fill bodyClass="p-3 sm:p-4"
                actions={<div className="font-sans" data-tour="hw-filters"><Tabs tabs={[["todo", t("To do ({n})", { n: todo.length })], ["done", t("Done ({n})", { n: done.length })], ["all", "All"]]} value={tab} onChange={setTab} /></div>}>
                {!rows.length ? <Empty title={tab === "todo" ? "Nothing to do — nice!" : "Nothing here yet"} icon="check">{tab === "todo" ? t("New homework from your teachers shows up here.") : t("Work you hand in appears here, with marks once they're released.")}</Empty> : (
                  <Cols cols={{ xs: 1, md: 2, lg: 1, xl: 2, xxl: 3 }}>{rows.map((a) => {
                    const [label, tone] = studentState(a);
                    return (
                      <Link key={a.id} to={`/homework/${a.id}`} className="card lift flex h-full gap-3.5 p-4">
                        <IconTile name={KIND_ICON[a.kind] ?? "note"} tone={TILE[a.colour] ?? "primary"} size={44} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2"><h3 className="font-semibold leading-snug">{a.title}</h3><Chip tone={tone}>{t(label)}</Chip></div>
                          <p className="text-sm text-muted">{a.course_name}{a.topic_title ? ` · ${a.topic_title}` : ""}</p>
                          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs font-medium">
                            <Chip>{kindLabel(a, t)}</Chip>
                            {a.time_limit_min && a.kind !== "essay" ? <Chip tone="warn"><Icon name="clock" size={11} />{t("{n} min", { n: a.time_limit_min })}</Chip> : null}
                            <span className={new Date(a.due_at) < new Date() && !a.latest?.submitted_at ? "text-danger" : "text-muted"}>{dueLabel(a.due_at, !a.latest?.submitted_at)}</span>
                            {a.latest?.status === "released" && a.latest.score !== null && <span className="ml-auto num text-xl text-primary-ink">{pct(a.latest.score, a.latest.max_score)}%</span>}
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
                  <button className="h-full rounded-2xl bg-info-soft p-3 text-left transition hover:-translate-y-0.5" onClick={() => setTab("todo")}><span className="block num text-3xl text-info-ink">{todo.length}</span><span className="text-xs font-semibold">{t("To do")}</span></button>
                  <button className="h-full rounded-2xl bg-danger-soft p-3 text-left transition hover:-translate-y-0.5" onClick={() => setTab("todo")}><span className="block num text-3xl text-danger-ink">{overdue}</span><span className="text-xs font-semibold">{t("Overdue")}</span></button>
                  <div className="h-full rounded-2xl bg-warn-soft p-3"><span className="block num text-3xl text-warn-ink">{thisWeek}</span><span className="text-xs font-semibold">{t("Due in 7 days")}</span></div>
                  <button className="h-full rounded-2xl bg-success-soft p-3 text-left transition hover:-translate-y-0.5" onClick={() => setTab("done")}><span className="block num text-3xl text-success-ink">{avg === null ? "—" : `${avg}%`}</span><span className="text-xs font-semibold">{t("Average mark")}</span></button>
                </Cols>
                {next ? (
                  <div className="rounded-2xl bg-sunken p-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted">{t("Up next")}</p>
                    <p className="mt-1 font-display font-extrabold leading-tight">{next.title}</p>
                    <p className="text-xs text-muted">{next.course_name} · {dueLabel(next.due_at)}</p>
                    <Link to={`/homework/${next.id}`} className="btn btn-primary btn-sm mt-2"><Icon name="play" size={12} />{t("Start")}</Link>
                  </div>
                ) : <p className="rounded-2xl bg-sunken p-3 text-sm text-muted">{t("No upcoming deadlines. Try a practice game while it's quiet.")}</p>}
                <Link to="/planner" className="btn-quiet mt-auto text-xs">{t("Plan your week in the planner →")}</Link>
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
export function HomeworkPreview() { const t = useT();
  const { id } = useParams();
  const q = useQuery({ queryKey: ["assignment-preview", id], queryFn: () => api.get(`/assignments/${id}/preview`) });
  return <Query q={q}>{(a: any) => <div className="space-y-3">
    <div role="status" className="card flex flex-wrap items-center gap-2 bg-info-soft p-3 text-sm font-semibold"><Icon name="eye" size={16} /><span className="flex-1">{t("Preview: this is what your students see. You can try the questions, but nothing is saved or handed in.")}</span><Link className="btn btn-soft btn-sm" to={`/teach/assignments/${a.id}`}>{t("Back to the assignment")}</Link></div>
    <Detail a={a} preview />
  </div>}</Query>;
}

function Detail({ a, preview }: { a: any; preview?: boolean }) { const t = useT();
  const latest = a.submissions[0];
  const released = a.submissions.find((s: any) => s.status === "released");
  const returned = latest?.status === "returned";
  const sentBack = returned ? latest : latest?.status === "draft" && a.submissions[1]?.status === "returned" ? a.submissions[1] : null; // stays in view while they redo it
  const limit = a.kind === "essay" || a.kind === "offline" ? null : a.time_limit_min;
  const work: Work | null = a.work ?? null; // the running clock of a timed homework
  const [locked, setLocked] = useState(false);
  useEffect(() => { if (!work) setLocked(false); }, [work]);
  const showForm = a.can_submit && !a.needs_start && (!latest?.submitted_at || returned);
  const keptFile = latest?.status === "draft" ? latest.file : null; // a file handed in, then taken back
  // Reading tasks: a long brief gets half the screen (students can switch), and stays in view while they answer.
  const longRead = String(a.instructions ?? "").length > 600 || (a.materials ?? []).length > 0;
  const [wide, setWide] = useBriefWidth(longRead);
  const side = longRead && !released; // short instructions sit above the work, so nothing is left empty beside it
  return (
    <div className="space-y-4">
      <PageHeader back={preview ? `/teach/assignments/${a.id}` : "/homework"} title={a.title} sub={<span className="flex flex-wrap items-center gap-2"><Chip tone="info">{a.course.name}</Chip><Chip>{kindLabel(a, t)}</Chip>{limit ? <Chip tone="warn"><Icon name="clock" size={12} />{t("{n} min", { n: limit })}</Chip> : null}<span>{t(new Date(a.due_at) < new Date() ? "Was due {when}" : "Due {when}", { when: fmtDateTime(a.due_at) })}</span>{a.allow_late ? <span className="text-xs">{t("Late work accepted")}{a.late_penalty_pct ? ` (−${a.late_penalty_pct}%)` : ""}</span> : <span className="text-xs font-semibold text-danger">{t("No late work")}</span>}</span>} />
      {work && <Countdown assignmentId={a.id} work={work} onLock={setLocked} onOver={() => setLocked(true)} />}
      <div className="row g-4 items-start">
      <aside className={side ? `${wide ? "col-lg-6" : "col-lg-4"} side-pane space-y-4` : "col-12 space-y-4"} data-tour="hw-brief">
        <Window title="The brief" icon="clipboard" bar="sky-soft" bodyClass="p-4 space-y-3" actions={side && <button type="button" className="btn-quiet hidden !py-0.5 text-xs lg:inline-flex" aria-pressed={wide} onClick={() => setWide(!wide)}>{wide ? t("Narrower") : t("Wider")}</button>}>
          {a.instructions ? <RichText text={a.instructions} className="text-[0.9375rem] leading-relaxed" /> : <p className="text-sm text-muted">{t("No extra instructions.")}</p>}
          <AttachedMaterials items={a.materials} />
        </Window>
        {a.not_open && <Notice tone="info" icon="clock">{t("This opens {when}.", { when: fmtDateTime(a.available_from) })}</Notice>}
        {sentBack?.feedback && <Notice tone="warn" icon="replay" title="Your teacher returned this for another go"><p className="whitespace-pre-wrap">{sentBack.feedback}</p></Notice>}
      </aside>
      <div className={side ? `${wide ? "col-lg-6" : "col-lg-8"} space-y-4` : "col-12 space-y-4"}>
      {released && <Results a={a} s={released} />}
      {latest?.submitted_at && !released && !returned && <Pending a={a} s={latest} preview={preview} />}
      <div data-tour="hw-submit">
      <TypedOnly className="space-y-4">
      {preview && limit ? <StartCard a={a} preview /> : null}
      {a.needs_start && <StartCard a={a} again={!!latest?.submitted_at && !returned} />}
      <fieldset disabled={locked} className="min-w-0 space-y-4">
      {a.kind === "questions" && showForm && <QuestionForm a={a} roomy={!side} preview={preview} draft={latest?.status === "draft" ? latest.answers : undefined} kept={keptFile} locked={locked} />}
      {a.kind === "mixed" && showForm && <MixedForm a={a} roomy={!side} preview={preview} draft={latest?.status === "draft" ? latest : undefined} locked={locked} />}
      {(a.kind === "questions" || a.parts?.some((x: any) => x.type === "questions")) && preview && !a.questions.length && <Notice tone="warn" icon="alert">{t("No questions yet: attach an answer key with questions so students have something to answer online.")}</Notice>}
      {preview && !["questions", "offline", "mixed"].includes(a.kind) && <Notice tone="info" icon="eye">{a.kind === "essay" ? t("Students start a writing session here (with your timer and word limits).") : a.kind === "activity" ? (a.activity ? t("Students open the activity “{title}” from here.", { title: a.activity.title }) : t("Students open the activity from here.")) : t("Students upload their file here.")} {t("The preview stops before anything is saved.")}</Notice>}
      {a.kind === "file" && showForm && !preview && (limit ? <Section icon="upload" tone="sky" title="Upload your work"><KeptUpload a={a} kept={keptFile} accept={FILES} /></Section> : <UploadForm a={a} kept={keptFile} accept={FILES} />)}
      {a.kind === "essay" && showForm && !preview && <EssayStart a={a} kept={keptFile} />}
      {a.kind === "offline" && !released && <Section title="Hand in on paper" icon="file" tone="peach"><p>{t("Bring this to class. Your teacher will enter your mark here once it's marked.")}</p></Section>}
      {a.kind === "activity" && a.activity && a.can_submit && !a.needs_start && !preview && <Section title="Activity" icon="puzzle" tone="lilac"><p className="mb-3">{latest?.submitted_at ? t("You can try again ({used} of {max} attempts used). Your latest score is the one that counts.", { used: a.submissions.filter((x: any) => x.submitted_at).length, max: a.max_attempts }) : t("Complete the activity to hand this in — your score is recorded automatically.")}</p><Link className="btn btn-primary" to={`/play/${a.activity.id}?assignment=${a.id}`}><Icon name="play" size={14} /> {latest?.submitted_at ? t("Try again: {title}", { title: a.activity.title }) : t("Start {title}", { title: a.activity.title })}</Link></Section>}
      {!a.can_submit && !latest?.submitted_at && a.submit_block && <Notice tone="danger" icon="lock">{a.submit_block}</Notice>}
      </fieldset>
      </TypedOnly>
      </div>
      </div>
      </div>
    </div>
  );
}


function Pending({ a, s, preview }: { a: any; s: any; preview?: boolean }) { const t = useT();
  const [ask, setAsk] = useState(false); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const toast = useToast();
  const takeBack = async () => {
    setBusy(true);
    try {
      await api.post(`/submissions/${s.id}/take-back`);
      toast.ok("Taken back. Make your changes, then hand it in again.");
      setAsk(false);
      qc.invalidateQueries({ queryKey: ["assignment", a.id] }); qc.invalidateQueries({ queryKey: ["assignments"] }); qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const late = new Date(a.due_at) < new Date();
  return (
    <Section>
      <div className="flex flex-wrap items-start gap-4">
        <Sticker name="coffee" size={92} tilt={-4} />
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-xl font-semibold">{t("Handed in {when}", { when: relTime(s.submitted_at) })}{s.is_late && <span className="ml-2"><Chip tone="warn">{t("Late")}</Chip></span>}</h3>
          <p className="text-sm text-muted">{s.auto_submitted ? `${t(s.submit_reason)}. ` : ""}{t("Your teacher checks every mark before you see it, so results appear once they release them.")}</p>
          {s.file && <FileLink className="link text-sm" fileId={s.file.id} name={s.file.name}>{s.file.name}</FileLink>}
          {s.word_count ? <p className="text-sm">{t("{n} words", { n: s.word_count })}</p> : null}
          {!preview && (s.take_back === "" ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button className="btn btn-soft btn-sm" onClick={() => setAsk(true)}><Icon name="replay" size={14} /> {t("Take back to edit")}</button>
              <span className="text-xs text-muted">{t("Handed in by mistake or want to change something? You can until your teacher starts marking.")}</span>
            </div>
          ) : s.take_back && <p className="mt-2 text-xs text-muted">{t(s.take_back)} {t("It can't be taken back now.")}</p>)}
        </div>
      </div>
      <Confirm open={ask} title="Take this back to edit?" confirmLabel="Take back" busy={busy} onConfirm={takeBack} onClose={() => setAsk(false)}>
        <p>{t(s.file ? "Your file stays as it is. Change what you need, then hand it in again." : "Your answers stay as they are. Change what you need, then hand it in again.")}</p>
        <p className="mt-1 text-sm text-muted">{t(late ? "It won't count as handed in until you do, and handing in again now counts as late." : "It won't count as handed in until you do.")}</p>
      </Confirm>
    </Section>
  );
}

function Results({ a, s }: { a: any; s: any }) { const t = useT();
  const p = pct(s.score, s.max_score);
  return (
    <Section title="Your result" icon="star" tone="butter">
      <div className={s.text_html ? "grid items-start gap-x-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]" : ""}>
      <div>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <div className="grid h-24 w-24 place-items-center pxc2 bg-sage-soft" style={{ border: "1.5px solid rgb(var(--edge-strong) / .8)" }}><span className="num text-3xl">{p}%</span></div>
        <div><div className="num text-3xl">{s.score} / {s.max_score}</div>{s.penalty_pct ? <div className="text-sm text-danger font-semibold">{t("Includes a {n}% late penalty", { n: s.penalty_pct })}</div> : null}<div className="text-sm text-muted">{t("Released {when}", { when: relTime(s.released_at) })}</div></div>
        <Sticker name={praise(p)} size={96} tilt={5} className="ml-auto mr-2 max-sm:hidden" />
      </div>
      {s.feedback && <div className="mb-4 card-flat p-3.5"><PaperLabel className="mb-2">{t("Teacher's feedback")}</PaperLabel><p className="whitespace-pre-wrap">{s.feedback}</p></div>}
      {s.parts?.length > 0 && (
        <table className="tbl mb-4"><thead><tr><th>{t("Part")}</th><th className="text-right">{t("Score")}</th></tr></thead><tbody>
          {s.parts.map((x: any) => <tr key={x.type}><td><span className="inline-flex items-center gap-2 font-semibold"><Icon name={KIND_ICON[x.type]} size={14} />{t(KIND[x.type])}</span></td><td className="text-right font-semibold">{x.score ?? "—"} / {x.max}</td></tr>)}
        </tbody></table>
      )}
      {s.file && <p className="mb-4 text-sm">{t("Your file:")} <FileLink className="link font-semibold" fileId={s.file.id} name={s.file.name}>{s.file.name}</FileLink></p>}
      {s.rubric_scores && a.rubric && (
        <table className="tbl mb-4"><thead><tr><th>{t("Criterion")}</th><th className="text-right">{t("Score")}</th></tr></thead><tbody>
          {a.rubric.criteria.map((c: any) => <tr key={c.id}><td><b>{c.label}</b><div className="text-xs text-muted">{c.description}</div></td><td className="text-right font-semibold">{s.rubric_scores[c.id] ?? "—"} / {c.max}</td></tr>)}
        </tbody></table>
      )}
      {s.comments?.length > 0 && <div className="mb-4 space-y-2">{s.comments.map((c: any) => <div key={c.id} className="pxc border-l-4 border-primary bg-primary-soft p-2 text-sm">{c.quote && <q className="block italic text-muted">{c.quote}</q>}<b>{c.author}:</b> {c.body}</div>)}</div>}
      </div>
      {s.text_html && <div className="prose-essay mb-4 pxc border border-edge p-4" dangerouslySetInnerHTML={{ __html: s.text_html }} />}
      </div>
      {s.results?.length > 0 && (
        <ul className="grid items-start gap-2.5 lg:grid-cols-2">{s.results.map((r: any) => (
          <li key={r.item_id} className={`pxc border-2 p-3 ${r.final_result === "correct" ? "border-success/50 bg-success-soft/40" : r.final_result === "partial" ? "border-warn/60 bg-warn-soft/40" : "border-danger/50 bg-danger-soft/30"}`}>
            <div className="flex items-start justify-between gap-2"><div className="flex items-start gap-2 font-semibold"><span className={`mt-0.5 ${r.final_result === "correct" ? "text-success" : r.final_result === "partial" ? "text-warn" : "text-danger"}`}><Icon name={r.final_result === "correct" ? "check" : r.final_result === "partial" ? "star" : "close"} size={14} label={r.final_result} /></span>Q{r.label}. {r.prompt}</div><span className="whitespace-nowrap num text-lg">{r.final_marks}/{r.marks}</span></div>
            {r.image_file_id && <div className="mt-1.5"><QuestionImage id={r.image_file_id} label={r.label} /></div>}
            <div className="mt-1 text-sm">{t("Your answer:")} <span className="font-mono">{r.student_answer || <i className="text-muted">{t("blank")}</i>}</span></div>
            {r.spelling && <div className="text-sm">{t("Check the spelling:")} <b>{r.spelling}</b></div>}
            {r.answer && r.final_result !== "correct" && <div className="text-sm">{t("Expected:")} <span className="font-mono">{r.answer}{r.unit ? ` ${r.unit}` : ""}</span></div>}
            {r.explanation && <div className="mt-1 whitespace-pre-wrap rounded-lg bg-sunken/70 px-2 py-1 text-sm text-muted"><b className="text-ink">{t("Working:")}</b> {r.explanation}</div>}
            {r.feedback && <div className="mt-1 text-sm"><b>{t("Teacher:")}</b> {r.feedback}</div>}
          </li>))}</ul>
      )}
      {s.results?.some((r: any) => r.final_result !== "correct") && <p className="mt-3 text-sm text-muted">{t("Questions you missed were added to your")} <Link to="/mistakes" className="link">{t("mistake notebook")}</Link> {t("for review.")}</p>}
    </Section>
  );
}

/** Answers to the questions: saved as they're typed, kept on this device until the server has them, and paged when there are many. */
function useAnswers(a: any, draft?: Record<string, string>, off = false) {
  const [answers, setAnswers] = useState<Record<string, string>>(draft ?? {});
  const toast = useToast(); const qc = useQueryClient();
  const backupKey = `upwise:hw:${a.id}${a.work ? `:${a.work.id}` : ""}`;
  const saver = useSaver(answers, async () => {
    const sent = JSON.stringify(answers);
    await api.put(`/assignments/${a.id}/draft`, { answers });
    keepDraft(qc, a.id, { answers });
    try { if (JSON.stringify(JSON.parse(localStorage.getItem(backupKey) ?? "null")?.answers) === sent) localStorage.removeItem(backupKey); } catch { /* ignore */ }
  }, off);
  useEffect(() => { // restore what hadn't reached the server (e.g. after going offline)
    if (off) return;
    try { const b = JSON.parse(localStorage.getItem(backupKey) ?? "null"); if (b && Object.keys(b.answers ?? {}).length && JSON.stringify(b.answers) !== JSON.stringify(draft ?? {})) { saver.touch(); setAnswers(b.answers); toast.info("Restored answers saved on this device."); } } catch { /* ignore */ }
  }, []);
  const set = (k: string, v: string) => { saver.touch(); setAnswers((x) => { const y = { ...x, [k]: v }; if (!off) localStorage.setItem(backupKey, JSON.stringify({ answers: y, at: Date.now() })); return y; }); };
  const answered = a.questions.filter((qq: any) => String(answers[qq.label] ?? "").trim()).length;
  const blank: string[] = a.questions.filter((qq: any) => !String(answers[qq.label] ?? "").trim()).map((qq: any) => qq.label);
  const [showBlank, setShowBlank] = useState(false);
  // Long homework (more than 15 questions) is split into exercises, one page at a time.
  const allBlocks = useMemo(() => blocks(a.questions), [a.questions]);
  const pages = useMemo(() => (a.questions.length > 15 ? exercisePages(allBlocks) : null), [allBlocks, a.questions.length]);
  const [page, setPage] = useState(0);
  const pageOf = (label: string) => pages ? Math.max(0, pages.findIndex((p) => p.labels.includes(label))) : 0;
  const focusOn = (label: string) => {
    const el = document.querySelector<HTMLElement>(`[data-q="${CSS.escape(label)}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    (el.matches("input,textarea,select,button") ? el : el.querySelector<HTMLElement>("input,textarea,select,button"))?.focus({ preventScroll: true });
  };
  const jump = (label: string) => {
    const p = pageOf(label);
    if (pages && p !== page) { setPage(p); window.setTimeout(() => focusOn(label), 60); } else focusOn(label);
  };
  const goPage = (p: number) => { setPage(p); window.setTimeout(() => document.getElementById("hw-exercise")?.scrollIntoView({ behavior: "smooth", block: "start" }), 30); };
  const clear = () => { saver.done(); localStorage.removeItem(backupKey); };
  return { answers, set, saver, answered, blank, showBlank, setShowBlank, allBlocks, pages, page, pageOf, jump, goPage, clear };
}
type Answers = ReturnType<typeof useAnswers>;
/** Put a saved draft in the page's cache too, so coming back to it doesn't show older work. */
const keepDraft = (qc: ReturnType<typeof useQueryClient>, id: string, part: Record<string, unknown>) => qc.setQueryData(["assignment", id], (a: any) => {
  if (!a) return a;
  const [d, ...rest] = a.submissions;
  return { ...a, submissions: d?.status === "draft" ? [{ ...d, ...part }, ...rest] : [{ id: "new", status: "draft", submitted_at: null, answers: {}, ...part }, ...a.submissions] };
});

const SaveChip = ({ savers, preview }: { savers: { saved: string | null; failed: boolean }[]; preview?: boolean }) => { const t = useT();
  const saved = savers.map((x) => x.saved).filter(Boolean).sort().pop();
  return <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted" aria-live="polite">{savers.some((x) => x.failed) ? <Chip tone="danger"><Icon name="alert" size={12} />{t("Not saved to the server, kept on this device")}</Chip> : saved ? <Chip tone="success"><Icon name="check" size={12} />{t("Draft saved {when}", { when: relTime(saved) })}</Chip> : preview ? t("Preview: nothing is saved") : t("Answers save automatically")}</span>;
};

function QuestionList({ q, roomy }: { q: Answers; roomy?: boolean }) { const t = useT();
  const { answers, set, blank, showBlank, allBlocks, pages, page, pageOf, jump, goPage } = q;
  const renderOne = (qq: any) => (
            <li key={qq.id} data-q={qq.label} className={`card-flat p-3.5 sm:p-4 ${showBlank && blank.includes(qq.label) ? "ring-2 ring-warn" : ""}`}>
              <div className="mb-2.5 flex justify-between gap-3"><label htmlFor={`q-${qq.id}`} className="flex gap-2.5 font-medium leading-snug"><span className={`grid h-7 min-w-7 shrink-0 place-items-center px-1 num text-sm pxc ${String(answers[qq.label] ?? "").trim() ? "bg-primary text-primary-on" : "bg-surface text-ink"}`} style={{ border: "1.5px solid rgb(var(--edge-strong) / .8)" }}>{qq.label}</span><span className="pt-0.5">{qq.prompt}</span></label><Chip tone="butter">{t(qq.marks === 1 ? "{n} mark" : "{n} marks", { n: qq.marks })}</Chip></div>
              {qq.instructions && <p className="mb-2 text-sm text-muted">{qq.instructions}</p>}
              {qq.image_file_id && <QuestionImage id={qq.image_file_id} label={qq.label} />}
              {qq.qtype === "mcq" && qq.options?.length ? (
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">{qq.options.map((o: any) => (
                  <label key={o.id} className={`flex cursor-pointer items-center gap-2 pxc border-2 bg-surface p-2.5 transition ${answers[qq.label] === o.id ? "border-primary bg-primary-soft" : "border-edge hover:border-primary/50"}`}>
                    <input type="radio" name={qq.id} checked={answers[qq.label] === o.id} onChange={() => set(qq.label, o.id)} /> <b>{o.id}.</b> {o.text}</label>))}</div>
              ) : qq.qtype === "truefalse" ? (
                <div className="flex gap-2">{["True", "False"].map((v) => <button type="button" key={v} className={`btn ${answers[qq.label] === v ? "btn-primary" : "btn-soft"}`} onClick={() => set(qq.label, v)}>{v}</button>)}</div>
              ) : qq.qtype === "subjective" || qq.qtype === "long" ? (
                <textarea id={`q-${qq.id}`} className="input min-h-[6.875rem]" value={answers[qq.label] ?? ""} onChange={(e) => set(qq.label, e.target.value)} />
              ) : (
                <div className="flex items-center gap-2"><input id={`q-${qq.id}`} className="input" value={answers[qq.label] ?? ""} onChange={(e) => set(qq.label, e.target.value)} autoComplete="off" />{qq.unit && <span className="font-semibold text-muted">{qq.unit}</span>}</div>
              )}
            </li>);
  return (
    <>
          {pages && <ExerciseNav pages={pages} page={page} answers={answers} goPage={goPage} next={blank.find((l) => pageOf(l) === page) ?? blank.find((l) => pageOf(l) > page) ?? blank[0]} jump={jump} />}
          <ol className={`grid gap-3 ${roomy ? "lg:grid-cols-2" : ""}`}>{(pages ? pages[page].blocks : allBlocks).map((b) => b.group ? (
            <li key={b.key} className="col-span-full"><GroupBlock g={b.group} items={b.items} answers={answers} set={set} flag={showBlank} /></li>
          ) : renderOne(b.items[0]))}</ol>
          {pages && <div className="mt-3 flex flex-wrap justify-between gap-2">
            <button type="button" className="btn btn-soft" disabled={page === 0} onClick={() => goPage(page - 1)}>‹ {t("Previous exercise")}</button>
            {page < pages.length - 1 && <button type="button" className="btn btn-primary" onClick={() => goPage(page + 1)}>{t("Next exercise")} ›</button>}
          </div>}
    </>
  );
}
function BlankList({ q, children }: { q: Answers; children?: React.ReactNode }) { const t = useT();
  const { blank, jump } = q;
  return (
              <div role="alert" className="w-full text-sm">
                <p className="font-semibold text-warn">{t(blank.length === 1 ? "Answer every question before handing in. {n} is still blank:" : "Answer every question before handing in. {n} are still blank:", { n: blank.length })}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">{blank.slice(0, 30).map((l) => <button key={l} type="button" className="btn btn-soft btn-sm tabular-nums" onClick={() => jump(l)} aria-label={t("Go to question {n}", { n: l })}>{l}</button>)}{blank.length > 30 && <span className="self-center text-muted">{t("and {n} more", { n: blank.length - 30 })}</span>}</div>
                {children}
              </div>
  );
}
/** Blanks only stop an early hand-in. When the clock runs out the work goes in as it is. */
function BlanksAtTimeUp() { const t = useT();
  return <p className="mt-1.5 text-xs text-muted">{t("Not sure of an answer? Keep going. When the time ends, your work is handed in even with blanks.")}</p>;
}
const BAR = "sticky bottom-[4.5rem] lg:bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 bg-surface p-3 pxc", BAR_EDGE = { border: "1.5px solid rgb(var(--edge-strong) / .8)" };

function QuestionForm({ a, draft, preview, kept, roomy, locked }: { roomy?: boolean; a: any; draft?: Record<string, string>; preview?: boolean; kept?: any; locked: boolean }) { const t = useT();
  const q = useAnswers(a, draft, preview);
  const { answers, answered, blank, showBlank, setShowBlank, jump } = q;
  const [confirm, setConfirm] = useState(false); const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"online" | "upload">(kept ? "upload" : "online");
  const qc = useQueryClient(); const toast = useToast();
  // Handing in is blocked until every question has an answer: list the blank ones and go to the first.
  const tryHandIn = () => {
    if (blank.length) { setShowBlank(true); jump(blank[0]); return; }
    setShowBlank(false); setConfirm(true);
  };
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/assignments/${a.id}/submit`, { answers });
      q.clear();
      toast.ok(r.late ? "Handed in (late)." : "Handed in! Your teacher will check it soon.");
      refresh(qc, a.id);
      setConfirm(false);
    } catch (e: any) {
      if (e?.details?.unanswered?.length) { setConfirm(false); setShowBlank(true); jump(e.details.unanswered[0]); }
      toast.err(e);
    } finally { setBusy(false); }
  };
  const canUpload = a.submission_modes.includes("upload");
  return (
    <Section title="Your answers" icon="pencil" tone="primary" action={<SaveChip savers={[q.saver]} preview={preview} />}>
      {canUpload && !preview && <div className="mb-4"><Tabs tabs={[["online", "Type answers"], ["upload", "Upload my work"]]} value={mode} onChange={setMode} /></div>}
      {mode === "upload" ? (a.work ? <KeptUpload a={a} kept={kept} accept={FILES} hint={PHOTOS} /> : <UploadForm a={a} kept={kept} accept={FILES} inline hint={PHOTOS} />) : (
        <>
          <QuestionList q={q} roomy={roomy} />
          <div className={`${BAR} mt-4`} style={BAR_EDGE}>
            {showBlank && blank.length > 0 && <BlankList q={q}>{a.work && <BlanksAtTimeUp />}{canUpload && <p className="mt-1.5 text-xs text-muted">{t("Handing in a photo or PDF instead? Upwise can't check those for blanks, so make sure every answer is there.")}</p>}</BlankList>}
            <div className="flex min-w-[10rem] flex-1 items-center gap-3"><span className="text-lg font-semibold tabular-nums whitespace-nowrap">{answered}/{a.questions.length}</span><div className="flex-1 max-w-xs"><ProgressBar value={answered} max={a.questions.length} tone="sage" label="Questions answered" /></div></div>
            <button className="btn btn-primary" disabled={preview} title={preview ? "Students hand in here. Disabled in preview." : blank.length ? t("Answer every question first") : undefined} onClick={tryHandIn}>{t("Hand in")}</button>
          </div>
        </>
      )}
      <Confirm open={confirm && !locked} title="Hand in your answers?" confirmLabel="Hand in" busy={busy} onConfirm={submit} onClose={() => setConfirm(false)}>
        <p>{t("All questions answered.")}</p>
        {a.max_attempts === 1 && <p className="text-sm text-muted mt-1">{t("You only get one attempt at this.")}</p>}
        <TakeBackNote timed={!!a.work} />
      </Confirm>
    </Section>
  );
}

/** Homework with several types of work: one section for each, saved as the student goes, and handed in together. */
function MixedForm({ a, draft, preview, roomy, locked }: { a: any; draft?: any; preview?: boolean; roomy?: boolean; locked: boolean }) { const t = useT();
  const q = useAnswers(a, draft?.answers, preview);
  const qc = useQueryClient(); const toast = useToast();
  const backupKey = `upwise:hw-essay:${a.id}${a.work ? `:${a.work.id}` : ""}`;
  const [start] = useState<string>(() => (!preview && localStorage.getItem(backupKey)) || draft?.text_html || "");
  const [essay, setEssay] = useState({ html: start, words: draft?.word_count ?? 0 });
  const essaySaver = useSaver(essay.html, async () => {
    await api.put(`/assignments/${a.id}/draft`, { html: essay.html });
    keepDraft(qc, a.id, { text_html: essay.html, word_count: essay.words });
    if (localStorage.getItem(backupKey) === essay.html) localStorage.removeItem(backupKey);
  }, preview);
  useEffect(() => { if (start !== (draft?.text_html ?? "")) { essaySaver.touch(); setEssay((x) => ({ ...x })); void essaySaver.flush(); toast.info("Restored writing saved on this device that hadn't reached the server yet."); } }, []);
  const [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false), [showMissing, setShowMissing] = useState(false);
  const e = a.essay ?? {}, over = !!e.max_words && essay.words > e.max_words, under = !!e.min_words && essay.words < e.min_words;
  const state: Record<string, boolean> = { questions: !q.blank.length, essay: essay.words > 0 && !over, file: !!draft?.file, activity: !!draft?.activity };
  const parts: any[] = a.parts ?? [], missing = parts.filter((p) => !state[p.type]), others = missing.filter((p) => p.type !== "questions");
  const goTo = (type: string) => document.getElementById(`part-${type}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const tryHandIn = () => {
    if (!missing.length) { setShowMissing(false); setConfirm(true); return; }
    setShowMissing(true); q.setShowBlank(true);
    if (missing[0].type === "questions") q.jump(q.blank[0]); else goTo(missing[0].type);
  };
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/assignments/${a.id}/submit`, { answers: q.answers, html: essay.html });
      q.clear(); essaySaver.done(); localStorage.removeItem(backupKey);
      toast.ok(r.late ? "Handed in (late)." : "Handed in! Your teacher will check it soon.");
      setConfirm(false); refresh(qc, a.id);
    } catch (err) { setConfirm(false); toast.err(err); } finally { setBusy(false); }
  };
  const need: Record<string, string> = { essay: over ? t("Your essay is over the {n}-word maximum", { n: e.max_words }) : t("Write your essay"), file: t("Add your file"), activity: t("Finish the activity") };
  return (
    <div className="space-y-4">
      {parts.map((p, i) => (
        <div key={p.type} id={`part-${p.type}`} className="scroll-mt-32">
          <Section title={t("Part {n}: {name}", { n: i + 1, name: t(KIND[p.type]) })} icon={KIND_ICON[p.type]} tone={({ questions: "primary", essay: "lilac", file: "sky", activity: "butter" } as any)[p.type]}
            action={state[p.type] ? <Chip tone="success"><Icon name="check" size={12} />{t("Done")}</Chip> : <Chip>{t("To do")}</Chip>}>
            {p.instructions && <RichText text={p.instructions} className="mb-3 text-[0.9375rem]" />}
            {p.type === "questions" && <QuestionList q={q} roomy={roomy} />}
            {p.type === "essay" && <>
              {e.prompt && <blockquote className="mb-3 whitespace-pre-wrap pxc border-l-4 border-primary bg-primary-soft p-3 font-semibold">{e.prompt}</blockquote>}
              {a.rubric && <details className="mb-3 pxc border border-edge p-3"><summary className="cursor-pointer font-semibold">{t("How it's marked:")} {a.rubric.title}</summary><ul className="mt-2 space-y-1 text-sm">{a.rubric.criteria.map((c: any) => <li key={c.id}><b>{c.label}</b> ({c.max}): {c.description}</li>)}</ul></details>}
              <Suspense fallback={<Spinner label="Opening your essay…" />}>
                <EssayBox html={start} locked={locked} onChange={(html, words, typed) => { if (typed) { essaySaver.touch(); if (!preview) localStorage.setItem(backupKey, html); setEssay({ html, words }); } else setEssay((x) => ({ ...x, words })); }} />
              </Suspense>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs"><span className={`chip ${over ? "bg-danger-soft text-danger-ink" : under ? "bg-warn-soft text-warn-ink" : "bg-sage-soft text-sage-ink"}`}>{t("{n} words", { n: e.max_words ? `${essay.words} / ${e.max_words}` : essay.words })}</span>{e.min_words ? <span className="text-muted">{t("At least {n} words.", { n: e.min_words })}</span> : null}</div>
            </>}
            {p.type === "file" && (preview ? <p className="text-sm text-muted">{t("Students upload their file here.")}</p> : <DraftFile a={a} kept={draft?.file} accept={FILES} />)}
            {p.type === "activity" && a.activity && (draft?.activity
              ? <p className="flex flex-wrap items-center gap-2 font-semibold"><Icon name="check" size={16} />{t("“{title}” is done. You scored {score} out of {max}.", { title: a.activity.title, score: draft.activity.score, max: draft.activity.max })}</p>
              : <div className="flex flex-wrap items-center gap-3"><p className="min-w-[12rem] flex-1 text-sm">{t("Your first finished try counts. You come back here when it's done.")}</p>
                {preview ? <span className="btn btn-soft pointer-events-none opacity-60">{a.activity.title}</span> : locked ? null : <Link className="btn btn-primary" to={`/play/${a.activity.id}?assignment=${a.id}`}><Icon name="play" size={14} /> {t("Start {title}", { title: a.activity.title })}</Link>}</div>)}
          </Section>
        </div>
      ))}
      <div className={BAR} style={BAR_EDGE}>
        {showMissing && missing.length > 0 && <div className="w-full space-y-2">
          {others.length > 0 && <p role="alert" className="text-sm font-semibold text-warn">{t("Finish every part before handing in:")} {others.map((p) => need[p.type]).join(" · ")}</p>}
          {q.blank.length > 0 && state.questions === false && parts.some((p) => p.type === "questions") && <BlankList q={q} />}
          {a.work && <BlanksAtTimeUp />}
        </div>}
        <div className="flex min-w-[10rem] flex-1 flex-wrap items-center gap-1.5">{parts.map((p, i) => <button key={p.type} type="button" className="btn btn-soft btn-sm" aria-label={`${i + 1}. ${t(KIND[p.type])}${state[p.type] ? `, ${t("Done")}` : ""}`} onClick={() => goTo(p.type)}><Icon name={state[p.type] ? "check" : KIND_ICON[p.type]} size={13} />{i + 1}<span className="-ml-1.5 max-sm:hidden">. {t(KIND[p.type])}</span></button>)}<SaveChip savers={[q.saver, essaySaver]} preview={preview} /></div>
        <button className="btn btn-primary" disabled={preview} title={preview ? t("Students hand in here. Disabled in preview.") : undefined} onClick={tryHandIn}>{t("Hand in")}</button>
      </div>
      <Confirm open={confirm && !locked} title="Hand in your homework?" confirmLabel="Hand in" busy={busy} onConfirm={submit} onClose={() => setConfirm(false)}>
        <p>{t("Every part is done, and they are handed in together.")}</p>
        {under && parts.some((p) => p.type === "essay") && <p className="mt-1 text-sm font-semibold text-warn">{t("That's below the {n}-word minimum — you can still hand in.", { n: e.min_words })}</p>}
        {a.max_attempts === 1 && <p className="mt-1 text-sm text-muted">{t("You only get one attempt at this.")}</p>}
        <TakeBackNote timed={!!a.work} />
      </Confirm>
    </div>
  );
}

/** Timed homework stays closed until the student starts the clock, which can't be stopped. */
function StartCard({ a, again, preview }: { a: any; again?: boolean; preview?: boolean }) { const t = useT();
  const [ask, setAsk] = useState(false), [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const toast = useToast();
  const go = async () => {
    setBusy(true);
    try { await api.post(`/assignments/${a.id}/start`); await qc.invalidateQueries({ queryKey: ["assignment", a.id] }); void qc.invalidateQueries({ queryKey: ["assignments"] }); window.scrollTo({ top: 0 }); }
    catch (e) { toast.err(e); } finally { setBusy(false); setAsk(false); }
  };
  const n = a.time_limit_min, count = a.question_count ?? a.questions?.length;
  const has = (k: string) => a.kind === k || a.parts?.some((p: any) => p.type === k);
  return (
    <Section title="Timed homework" icon="clock" tone="butter">
      <div className="flex flex-wrap items-start gap-4">
        <Sticker name="hourglass" size={84} />
        <div className="min-w-[14rem] flex-1 space-y-2 text-sm">
          <p className="text-base font-semibold">{t("You have {n} minutes once you press Start.", { n })}</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>{t("The clock keeps running even if you close the page.")}</li>
            <li>{t("When the time ends, whatever you have done is handed in by itself, even if some of it is blank.")}</li>
            {(has("questions") || a.kind === "mixed") && <li>{t("To hand in before the time ends, finish everything first.")}</li>}
            {(has("questions") || has("essay")) && <li>{t("Type your answers yourself: copy and paste are off.")}</li>}
          </ul>
          <p className="flex flex-wrap gap-1.5">{(a.kind === "mixed" ? a.parts.map((p: any) => p.type) : [a.kind]).map((k: string) => <Chip key={k} tone="info"><Icon name={KIND_ICON[k]} size={12} />{k === "questions" && count ? t(count === 1 ? "{n} question" : "{n} questions", { n: count }) : t(KIND[k])}</Chip>)}{a.hidden_materials ? <Chip><Icon name="file" size={12} />{t(a.hidden_materials === 1 ? "{n} attached file, opens when you start" : "{n} attached files, open when you start", { n: a.hidden_materials })}</Chip> : null}</p>
        </div>
        {preview ? <p className="w-full text-xs text-muted">{t("Students see this first. The work below opens when they press Start.")}</p>
          : <button className="btn btn-primary self-end" onClick={() => setAsk(true)}><Icon name="play" size={14} /> {again ? t("Start another attempt") : t("Start")}</button>}
      </div>
      <Confirm open={ask} title="Start the clock?" confirmLabel="Start now" busy={busy} onConfirm={go} onClose={() => setAsk(false)}><p>{t("You'll have {n} minutes, and it can't be paused.", { n })}</p></Confirm>
    </Section>
  );
}

const FILES = ".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.txt";
const PHOTOS = "Photos of handwritten work are fine. We'll read your answers and your teacher checks anything unclear.";
/** A file kept with the draft as soon as it's chosen, so it's handed in with the rest or when the time runs out. */
function DraftFile({ a, kept, accept, hint }: { a: any; kept?: any; accept: string; hint?: string }) { const t = useT();
  const [busy, setBusy] = useState(false); const qc = useQueryClient(); const toast = useToast();
  const change = async (f: () => Promise<unknown>) => { setBusy(true); try { await f(); await qc.invalidateQueries({ queryKey: ["assignment", a.id] }); } catch (e) { toast.err(e); } finally { setBusy(false); } };
  const send = (file: File) => change(() => { const fd = new FormData(); fd.append("file", file); return api.upload(`/assignments/${a.id}/draft-file`, fd); });
  return (
    <div className="space-y-3">
      {kept && <div className="flex flex-wrap items-center justify-between gap-2 pxc bg-success-soft p-2.5 text-sm"><span className="min-w-0"><Icon name="check" size={14} className="mr-1 inline" />{t("Your file:")} <FileLink className="link font-semibold" fileId={kept.id} name={kept.name}>{kept.name}</FileLink></span><button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => change(() => api.del(`/assignments/${a.id}/draft-file`))}>{t("Remove")}</button></div>}
      <FileDrop accept={accept} onFile={send} label={busy ? "Uploading…" : kept ? "Or choose a different file" : undefined} hint={hint ?? `${t("Accepted:")} ${accept.replaceAll(".", " ").trim()}`} disabled={busy} />
    </div>
  );
}
/** Timed homework handed in as one file. */
function KeptUpload({ a, kept, accept, hint }: { a: any; kept?: any; accept: string; hint?: string }) { const t = useT();
  const [busy, setBusy] = useState(false); const qc = useQueryClient(); const toast = useToast();
  const send = async () => { setBusy(true); try { const r = await api.post(`/assignments/${a.id}/submit`, { keep_file: true }); toast.ok(r.late ? "Handed in (late)." : "Handed in."); refresh(qc, a.id); } catch (e) { toast.err(e); } finally { setBusy(false); } };
  return <div className="space-y-3"><DraftFile a={a} kept={kept} accept={accept} hint={hint} />
    <div className="flex flex-wrap items-center justify-end gap-3">{kept && <span className="text-xs text-muted">{t("Not handed in yet. Press the button, or it goes in when the time ends.")}</span>}<button className="btn btn-primary" disabled={!kept || busy} onClick={send}>{busy ? t("Handing in…") : t("Hand in this file")}</button></div></div>;
}

function TakeBackNote({ timed }: { timed?: boolean }) { const t = useT();
  if (timed) return <p className="mt-1 text-sm text-muted">{t("Timed homework can't be changed after you hand it in.")}</p>;
  return <p className="mt-1 text-sm text-muted">{t("If you change your mind, you can take it back to edit until your teacher starts marking it.")}</p>;
}

function UploadForm({ a, accept, inline, hint, kept }: { a: any; accept: string; inline?: boolean; hint?: string; kept?: any }) { const t = useT();
  const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const toast = useToast();
  const send = async () => {
    if (!file && !kept) return;
    setBusy(true);
    try {
      let r;
      if (file) { const fd = new FormData(); fd.append("file", file); r = await api.upload(`/assignments/${a.id}/submit`, fd); }
      else r = await api.post(`/assignments/${a.id}/submit`, { keep_file: true });
      toast.ok(r.late ? "Handed in (late)." : "Handed in.");
      qc.invalidateQueries({ queryKey: ["assignment", a.id] }); qc.invalidateQueries({ queryKey: ["assignments"] }); qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const body = (
    <div className="space-y-3">
      {kept && !file && <div className="flex flex-wrap items-center justify-between gap-2 pxc bg-info-soft p-2.5 text-sm"><span>{t("Your file:")} <FileLink className="link font-semibold" fileId={kept.id} name={kept.name}>{kept.name}</FileLink>{t(". Hand it in again as it is, or choose a different file below.")}</span><button className="btn btn-primary btn-sm" disabled={busy} onClick={send}>{busy ? t("Handing in…") : t("Hand in this file")}</button></div>}
      <FileDrop accept={accept} onFile={setFile} label={kept ? "Or choose a different file" : undefined} hint={hint ?? `${t("Accepted:")} ${accept.replaceAll(".", " ").trim()}`} disabled={busy} />
      {file && <div className="flex items-center justify-between gap-2 card-flat p-2.5 text-sm"><span className="truncate font-semibold">{file.name} · {(file.size / 1024).toFixed(0)} KB</span><button className="btn btn-primary btn-sm" disabled={busy} onClick={send}>{busy ? t("Uploading…") : t("Hand in this file")}</button></div>}
    </div>
  );
  return inline ? body : <Section icon="upload" tone="sky" title="Upload your work">{body}</Section>;
}

function EssayStart({ a, kept }: { a: any; kept?: any }) { const t = useT();
  const e = a.essay ?? {};
  const formats: string[] = e.formats ?? ["online"];
  const [mode, setMode] = useState<"online" | "upload">(formats.includes("online") && !kept ? "online" : "upload");
  return (
    <Section title="Writing task" icon="pencil" tone="lilac">
      {e.prompt && <blockquote className="mb-3 pxc border-l-4 border-primary bg-primary-soft p-3 font-semibold">{e.prompt}</blockquote>}
      <ul className="mb-4 flex flex-wrap gap-2 text-sm">
        {e.time_limit_min ? <Chip tone="warn"><Icon name="clock" size={12} />{t("{n} min once you start", { n: e.time_limit_min })}</Chip> : <Chip>{t("No time limit")}</Chip>}
        {e.min_words ? <Chip>{t("Min {n} words", { n: e.min_words })}</Chip> : null}{e.max_words ? <Chip>{t("Max {n} words", { n: e.max_words })}</Chip> : null}
        {e.allow_pause ? <Chip tone="info">{t("Pausing allowed")}</Chip> : null}
      </ul>
      {a.rubric && <details className="mb-4 pxc border border-edge p-3"><summary className="cursor-pointer font-semibold">{t("How it's marked:")} {a.rubric.title}</summary><ul className="mt-2 space-y-1 text-sm">{a.rubric.criteria.map((c: any) => <li key={c.id}><b>{c.label}</b> ({c.max}) — {c.description}</li>)}</ul></details>}
      {formats.length > 1 && <div className="mb-3"><Tabs tabs={[["online", "Write online"], ["upload", "Upload a file"]]} value={mode} onChange={setMode} /></div>}
      {mode === "online" ? (
        <div>
          {a.writing ? <p className="mb-2 font-semibold text-lilac-ink">{t("You've already started — your work is saved.")} {a.writing.remaining_ms !== null ? t("The timer kept running on the server.") : ""}</p>
            : e.time_limit_min ? <p className="mb-2 flex items-center gap-3 text-sm"><Sticker name="hourglass" size={64} /><span><b>{t("The timer starts when you press Start")}</b> {e.grace_min ? t("and keeps running even if you close the page. When it ends, your work is handed in automatically after a {n}-minute grace period.", { n: e.grace_min }) : t("and keeps running even if you close the page. When it ends, your work is handed in automatically.")}</span></p> : null}
          <Link to={`/write/${a.id}`} className="btn btn-primary"><Icon name="edit" size={14} /> {a.writing ? t("Continue writing") : t("Start writing")}</Link>
        </div>
      ) : <UploadForm a={a} kept={kept} accept=".pdf,.doc,.docx,.txt" inline hint="Word or PDF, up to the size limit." />}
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
function BankBox({ g }: { g: any }) { const t = useT();
  if (!g.bank?.length) return null;
  if (g.kind === "match") return (
    <ul className="mb-3 grid gap-1.5 rounded-2xl border-2 border-dashed border-edge p-3 text-sm sm:grid-cols-2">{g.bank.map((b: any) => <li key={b.id}><b className="mr-1.5">{b.id})</b>{b.text}</li>)}</ul>);
  return (
    <div className="mb-3 rounded-2xl border-2 border-dashed border-edge p-3" aria-label={t("Words to choose from")}>
      <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{t("Choose from the box")}</div>
      <div className="flex flex-wrap gap-1.5">{g.bank.map((b: any) => <span key={b.id} className="chip bg-butter-soft text-butter-ink !text-[0.8125rem]">{b.text}</span>)}</div>
    </div>);
}

/** One answer control for a grouped question: a short list to pick from when there's a box, else a text box. */
function GroupAnswer({ g, q, value, set, inline }: { g: any; q: any; value: string; set: (k: string, v: string) => void; inline?: boolean }) { const t = useT();
  const label = `Answer ${q.label}`;
  const width = inline ? { width: `${Math.max(6, Math.min(18, (value?.length ?? 0) + 3))}ch` } : undefined;
  if (g.bank?.length) return (
    <select aria-label={label} data-q={q.label} className={`input ${inline ? "!inline-block !w-auto !py-0.5 !px-1.5 align-baseline" : "max-w-xs"}`} value={value ?? ""} onChange={(e) => set(q.label, e.target.value)}>
      <option value="">{inline ? "…" : t("Choose…")}</option>
      {g.bank.map((b: any) => g.kind === "match" ? <option key={b.id} value={b.id}>{b.id}) {b.text.length > 40 ? b.text.slice(0, 38) + "…" : b.text}</option> : <option key={b.id} value={b.text}>{b.text}</option>)}
    </select>);
  return <input aria-label={label} data-q={q.label} className={`input ${inline ? "!inline-block !py-0.5 !px-1.5 align-baseline" : ""}`} style={width} value={value ?? ""} onChange={(e) => set(q.label, e.target.value)} autoComplete="off" />;
}

function GroupBlock({ g, items, answers, set, flag }: { g: any; items: any[]; answers: Record<string, string>; set: (k: string, v: string) => void; flag?: boolean }) {
  const t = useT();
  const done = items.filter((q) => String(answers[q.label] ?? "").trim()).length;
  const marks = items.reduce((tp, q) => tp + (Number(q.marks) || 0), 0);
  const range = items.length > 1 ? `${items[0].label}–${items[items.length - 1].label}` : items[0].label;
  const heading = g.title || (g.kind === "gapfill" ? "Fill in the gaps" : g.kind === "match" ? "Match each one to a letter" : "Use a word from the box");
  return (
    <div className={`card-flat p-3.5 sm:p-4 ${flag && done < items.length ? "ring-2 ring-warn" : ""}`}>
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 font-medium"><span className={`grid h-7 min-w-7 shrink-0 place-items-center px-1.5 num text-sm pxc ${done === items.length ? "bg-primary text-primary-on" : "bg-surface text-ink"}`}>{range}</span>{heading}</div>
        <span className="text-xs text-muted">{done}/{items.length} · {t(marks === 1 ? "{n} mark" : "{n} marks", { n: marks })}</span>
      </div>
      {items[0].instructions && <p className="mb-2 text-sm text-muted">{items[0].instructions}</p>}
      <BankBox g={g} />
      {g.kind === "gapfill" && g.passage ? (
        <p className="text-[0.9375rem] leading-[2.4]">{String(g.passage).split(/(\{\{\d+\}\})/).map((part: string, i: number) => {
          const m = part.match(/^\{\{(\d+)\}\}$/); const q = m ? items[Number(m[1]) - 1] : null;
          return q ? <span key={i} className="mx-0.5 inline-flex items-baseline gap-1"><sup className="text-xs font-semibold text-muted">{q.label}</sup><GroupAnswer g={g} q={q} value={answers[q.label]} set={set} inline /></span> : <React.Fragment key={i}>{part}</React.Fragment>;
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
  const t = useT();
  const alt = t("Picture for question {n}", { n: label });
  return <FileLink fileId={id} name={alt} kind="image" className="mb-2.5 block w-fit"><img src={`/api/files/${id}`} alt={alt} className="max-h-72 max-w-full rounded-xl border border-edge bg-white object-contain" loading="lazy" /></FileLink>;
}

/** Width of the brief beside the answers, remembered on this device. */
function useBriefWidth(defaultWide: boolean): [boolean, (v: boolean) => void] {
  const [v, setV] = useState<boolean>(() => { const s = localStorage.getItem("upwise:brief-width"); return s ? s === "wide" : defaultWide; });
  return [v, (x: boolean) => { setV(x); localStorage.setItem("upwise:brief-width", x ? "wide" : "narrow"); }];
}

type ExercisePage = { blocks: ReturnType<typeof blocks>; labels: string[] };
/**
 * Pages for long homework: every grouped exercise (gap fill, matching, word box) is a page of its own; single
 * questions go together, starting a new page at each new set of instructions, and at most 8 to a page.
 */
function exercisePages(bs: ReturnType<typeof blocks>): ExercisePage[] {
  const out: ExercisePage[] = [];
  let cur: ExercisePage | null = null;
  let instr: string | null = null;
  for (const b of bs) {
    const q = b.items[0];
    const fresh = b.group || !cur || cur.blocks[0].group || cur.labels.length >= 8 || (q.instructions && q.instructions !== instr);
    if (fresh) { cur = { blocks: [], labels: [] }; out.push(cur); }
    cur!.blocks.push(b); cur!.labels.push(...b.items.map((i: any) => i.label));
    if (!b.group) instr = q.instructions ?? instr;
  }
  return out;
}

function ExerciseNav({ pages, page, answers, goPage, next, jump }: { pages: ExercisePage[]; page: number; answers: Record<string, string>; goPage: (p: number) => void; next?: string; jump: (l: string) => void }) { const t = useT();
  const done = (p: ExercisePage) => p.labels.every((l) => String(answers[l] ?? "").trim());
  return (
    <div id="hw-exercise" className="mb-3 scroll-mt-24 card-flat p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b className="num">{t("Exercise {n} of {total}", { n: page + 1, total: pages.length })}</b>
        <span className="text-xs text-muted tabular-nums">{t("Questions {from}–{to}", { from: pages[page].labels[0], to: pages[page].labels[pages[page].labels.length - 1] })}</span>
        {next && <button type="button" className="btn btn-soft btn-sm" onClick={() => jump(next)}>{t("Next unanswered: {n}", { n: next })}</button>}
      </div>
      <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label={t("Exercises")}>{pages.map((p, i) => (
        <button key={i} type="button" onClick={() => goPage(i)} aria-current={i === page ? "step" : undefined} aria-label={t(done(p) ? "Exercise {n}, done" : "Exercise {n}", { n: i + 1 })}
          className={`grid h-8 min-w-8 place-items-center px-1.5 pxc border-2 text-sm font-semibold tabular-nums ${i === page ? "border-primary bg-primary text-primary-on" : done(p) ? "border-success bg-success-soft text-success-ink" : "border-edge bg-surface"}`}>{i + 1}</button>))}</div>
    </div>
  );
}

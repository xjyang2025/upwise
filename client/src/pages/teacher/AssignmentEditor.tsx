import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { isoLocalInput } from "../../lib/format";
import { Field, Icon, PageHeader, Section, Spinner, useToast } from "../../components/ui";
import { useMyCourses } from "./Materials";

const KINDS: [string, string, string][] = [
  ["questions", "Questions", "Students type answers online (or upload their work); marked against a confirmed answer key."],
  ["essay", "Essay / writing", "Rich text editor with optional timer, word limits and rubric. Or a Word/PDF upload."],
  ["file", "File upload", "Students upload a file; you mark it."],
  ["activity", "Activity", "One of your practice activities, scored automatically."],
  ["offline", "On paper", "Handed in on paper; you enter scores here."],
];
const local = (iso?: string | null) => (iso ? isoLocalInput(new Date(iso)) : "");
const toIso = (v: string) => (v ? new Date(v).toISOString() : null);

export default function AssignmentEditor() {
  const { id } = useParams(); const [sp] = useSearchParams();
  const existing = useQuery({ queryKey: ["t-assignment", id], queryFn: () => api.get(`/assignments/${id}`), enabled: !!id });
  if (id && !existing.data) return <Spinner />;
  return <Editor a={existing.data} preset={{ answer_key_id: sp.get("key"), activity_id: sp.get("activity"), course_id: sp.get("course"), class_id: sp.get("class"), lesson_id: sp.get("lesson"), topic_id: sp.get("topic") }} />;
}

function Editor({ a, preset }: { a?: any; preset: Record<string, string | null> }) {
  const courses = useMyCourses();
  const classes = useQuery({ queryKey: ["classes"], queryFn: () => api.get("/classes") });
  const keys = useQuery({ queryKey: ["answer-keys"], queryFn: () => api.get("/answer-keys") });
  const acts = useQuery({ queryKey: ["t-activities"], queryFn: () => api.get("/activities") });
  const rubrics = useQuery({ queryKey: ["rubrics"], queryFn: () => api.get("/rubrics") });
  const nav = useNavigate(); const t = useToast(); const qc = useQueryClient();
  const due = new Date(Date.now() + 7 * 864e5); due.setHours(23, 0, 0, 0);
  const [f, setF] = useState<any>(() => a ? {
    ...a, class_ids: a.classes.map((k: any) => k.id), due_at: local(a.due_at), available_from: local(a.available_from), late_cutoff_at: local(a.late_cutoff_at),
    essay: a.essay ?? {}, submission_modes: a.submission_modes ?? ["online"], allow_late: !!a.allow_late, show_answers: !!a.show_answers, instructions: a.instructions ?? "",
  } : {
    course_id: preset.course_id ?? "", class_ids: preset.class_id ? [preset.class_id] : [], topic_id: preset.topic_id ?? "", lesson_id: preset.lesson_id ?? null, title: "", kind: preset.activity_id ? "activity" : "questions", category: "homework", instructions: "",
    answer_key_id: preset.answer_key_id ?? "", activity_id: preset.activity_id ?? "", rubric_id: "", max_marks: 10, due_at: isoLocalInput(due), available_from: "",
    allow_late: true, late_penalty_pct: 0, late_cutoff_at: "", max_attempts: 1, show_answers: true, submission_modes: ["online"],
    essay: { prompt: "", min_words: 250, max_words: 600, time_limit_min: 60, grace_min: 2, auto_submit: true, allow_pause: false, formats: ["online"] },
  });
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [newRubric, setNewRubric] = useState(false);
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const setE = (k: string, v: any) => setF((x: any) => ({ ...x, essay: { ...x.essay, [k]: v } }));
  // Preselect course from a preset key/activity.
  useEffect(() => {
    if (f.course_id) return;
    const k = keys.data?.find((x: any) => x.id === f.answer_key_id); const x = acts.data?.find((y: any) => y.id === f.activity_id);
    if (k?.course_id) set("course_id", k.course_id); else if (x?.course_id) set("course_id", x.course_id);
  }, [keys.data, acts.data]);
  const course = (courses.data ?? []).find((c: any) => c.id === f.course_id);
  const myClasses = (classes.data ?? []).filter((k: any) => k.course_id === f.course_id);
  const submitted = a && a.counts?.submitted > 0;
  const dueChanged = a && a.status === "published" && toIso(f.due_at) !== a.due_at;
  const save = async () => {
    setBusy(true);
    const body: any = {
      course_id: f.course_id, topic_id: f.topic_id || null, ...(a ? {} : { lesson_id: f.lesson_id || null }), title: f.title, kind: f.kind, category: f.kind === "essay" ? "essay" : f.category, instructions: f.instructions || null,
      due_at: toIso(f.due_at), available_from: toIso(f.available_from), late_cutoff_at: f.allow_late ? toIso(f.late_cutoff_at) : null, allow_late: f.allow_late, late_penalty_pct: Number(f.late_penalty_pct) || 0,
      max_attempts: Number(f.max_attempts) || 1, show_answers: f.show_answers, class_ids: f.class_ids,
      answer_key_id: f.kind === "questions" ? f.answer_key_id || null : null, activity_id: f.kind === "activity" ? f.activity_id || null : null,
      rubric_id: f.kind === "essay" || f.kind === "file" ? f.rubric_id || null : null,
      max_marks: ["essay", "file", "offline"].includes(f.kind) && !f.rubric_id ? Number(f.max_marks) : undefined,
      submission_modes: f.kind === "questions" ? f.submission_modes : undefined,
      essay: f.kind === "essay" ? { ...f.essay, min_words: f.essay.min_words ? Number(f.essay.min_words) : null, max_words: f.essay.max_words ? Number(f.essay.max_words) : null, time_limit_min: f.essay.time_limit_min ? Number(f.essay.time_limit_min) : null, grace_min: Number(f.essay.grace_min) || 0 } : undefined,
    };
    try {
      if (a) { await api.patch(`/assignments/${a.id}`, { ...body, reason: reason || undefined }); t.ok(dueChanged ? "Saved. Students were told about the new due date." : "Saved."); qc.invalidateQueries({ queryKey: ["t-assignment", a.id] }); nav(`/teach/assignments/${a.id}`); }
      else { const r = await api.post("/assignments", body); t.ok("Saved as a draft. Publish it when you're ready."); nav(`/teach/assignments/${r.id}`); }
      qc.invalidateQueries({ queryKey: ["t-assignments"] });
    } catch (e) { t.err(e); } finally { setBusy(false); }
  };
  const confirmedKeys = (keys.data ?? []).filter((k: any) => (!f.course_id || !k.course_id || k.course_id === f.course_id));
  const courseActs = (acts.data ?? []).filter((x: any) => x.course_id === f.course_id && ["draft", "published"].includes(x.status));
  const ready = f.title && f.course_id && f.class_ids.length && f.due_at && (f.kind !== "questions" || f.answer_key_id) && (f.kind !== "activity" || f.activity_id);
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageHeader icon="edit" tone="peach" back={a ? `/teach/assignments/${a.id}` : "/teach/assignments"} title={a ? `Edit: ${a.title}` : "New assignment"} sub={a?.status === "published" ? "This is live. Students are notified if the due date changes." : "Saved as a draft until you publish."} />
      <Section title="What kind of work?" icon="sparkle" tone="lilac">
        <div role="group" aria-label="Kind of work" className="grid gap-2 sm:grid-cols-5">{KINDS.map(([k, l, d]) => (
          <button key={k} type="button" aria-pressed={f.kind === k} aria-label={l} aria-describedby={`kind-${k}`} disabled={!!submitted && k !== f.kind} onClick={() => set("kind", k)} className={`pxc border-2 p-3 text-left disabled:opacity-40 ${f.kind === k ? "border-primary bg-primary-soft" : "border-edge hover:bg-sunken"}`}><b className="block text-sm" aria-hidden="true">{l}</b><span id={`kind-${k}`} className="text-[11px] text-muted">{d}</span></button>))}</div>
        {submitted && <p className="mt-2 text-xs text-muted">Students have handed in work, so the type and marking can't change. Duplicate the assignment to change them.</p>}
      </Section>
      <Section title="Basics" icon="note" tone="peach">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title"><input className="input" value={f.title} onChange={(e) => set("title", e.target.value)} /></Field>
          <Field label="Course"><select className="input" value={f.course_id} disabled={!!submitted} onChange={(e) => setF({ ...f, course_id: e.target.value, class_ids: [], topic_id: "" })}><option value="">Choose…</option>{(courses.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="Classes">{myClasses.length ? <div className="flex flex-wrap gap-2">{myClasses.map((k: any) => <label key={k.id} className={`chip cursor-pointer border-2 ${f.class_ids.includes(k.id) ? "border-primary bg-primary-soft" : "border-edge"}`}><input type="checkbox" className="sr-only" checked={f.class_ids.includes(k.id)} onChange={(e) => set("class_ids", e.target.checked ? [...f.class_ids, k.id] : f.class_ids.filter((x: string) => x !== k.id))} />{k.name} ({k.students})</label>)}</div> : <p className="text-sm text-muted">{f.course_id ? "You don't teach a class in this course." : "Choose a course first."}</p>}</Field>
          <Field label="Topic"><select className="input" value={f.topic_id ?? ""} onChange={(e) => set("topic_id", e.target.value)}><option value="">—</option>{(course?.topics ?? []).map((tp: any) => <option key={tp.id} value={tp.id}>{tp.title}</option>)}</select></Field>
          {f.kind !== "essay" && <Field label="Counts as"><select className="input" value={f.category} onChange={(e) => set("category", e.target.value)}>{["homework", "quiz", "exam"].map((c) => <option key={c}>{c}</option>)}</select></Field>}
        </div>
        <Field label="Instructions"><textarea className="input min-h-[90px]" value={f.instructions} onChange={(e) => set("instructions", e.target.value)} /></Field>
      </Section>
      {f.kind === "questions" && (
        <Section title="Marking" icon="check" tone="sage">
          <Field label="Answer key" hint="Only confirmed keys can be published. Drafts can use a key you're still checking."><div className="flex gap-2"><select className="input" value={f.answer_key_id ?? ""} disabled={!!submitted} onChange={(e) => set("answer_key_id", e.target.value)}><option value="">Choose…</option>{confirmedKeys.map((k: any) => <option key={k.id} value={k.id}>{k.title} — {k.items} questions{k.status !== "confirmed" ? " (not confirmed yet)" : ""}</option>)}</select><Link to="/teach/answer-keys" className="btn btn-soft whitespace-nowrap">New key</Link></div></Field>
          <div className="mt-3 flex flex-wrap gap-4 text-sm font-semibold">
            <label className="flex items-center gap-2"><input type="checkbox" checked={f.submission_modes.includes("upload")} onChange={(e) => set("submission_modes", e.target.checked ? ["online", "upload"] : ["online"])} /> Students may upload photos/PDFs of handwritten work</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={f.show_answers} onChange={(e) => set("show_answers", e.target.checked)} /> Show correct answers after release</label>
          </div>
        </Section>
      )}
      {f.kind === "activity" && <Section title="Activity" icon="puzzle" tone="lilac">{!f.course_id ? <p className="text-sm text-muted">Choose a course under Basics first. The activities for that course are listed here.</p> : <>
        <Field label="Which activity?"><select className="input" value={f.activity_id ?? ""} disabled={!courseActs.length} onChange={(e) => set("activity_id", e.target.value)}><option value="">{courseActs.length ? "Choose…" : "No activities in this course yet"}</option>{courseActs.map((x: any) => <option key={x.id} value={x.id}>{x.title} ({x.label}{x.status === "draft" ? ", draft" : ""})</option>)}</select></Field>
        {!courseActs.length && <div className="mt-3 pxc bg-sunken p-3 text-sm"><p>You haven't made an activity for {course?.name ?? "this course"} yet. Make one, then use <b>Set as homework</b> on it (or come back here and pick it).</p>
          <div className="mt-2 flex flex-wrap gap-2"><Link className="btn btn-soft btn-sm" to={`/teach/activities?new=write&course=${f.course_id}`}>Write my own questions</Link><Link className="btn btn-soft btn-sm" to={`/teach/activities?new=material&course=${f.course_id}`}>Make from an uploaded material</Link></div></div>}
        <p className="mt-2 text-xs text-muted">Publishing the assignment also publishes the activity to these classes.</p></>}</Section>}
      {f.kind === "essay" && (
        <Section title="Writing settings" icon="pencil" tone="peach">
          <Field label="Prompt (shown at the top of the editor)"><textarea className="input" value={f.essay.prompt ?? ""} onChange={(e) => setE("prompt", e.target.value)} /></Field>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            <Field label="Min words"><input className="input" type="number" value={f.essay.min_words ?? ""} onChange={(e) => setE("min_words", e.target.value)} /></Field>
            <Field label="Max words"><input className="input" type="number" value={f.essay.max_words ?? ""} onChange={(e) => setE("max_words", e.target.value)} /></Field>
            <Field label="Time limit (min)" hint="Blank = untimed"><input className="input" type="number" value={f.essay.time_limit_min ?? ""} onChange={(e) => setE("time_limit_min", e.target.value)} /></Field>
            <Field label="Grace (min)"><input className="input" type="number" value={f.essay.grace_min ?? 0} onChange={(e) => setE("grace_min", e.target.value)} /></Field>
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-sm font-semibold">
            <label className="flex items-center gap-2"><input type="checkbox" checked={!!f.essay.allow_pause} onChange={(e) => setE("allow_pause", e.target.checked)} /> Allow pausing</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={(f.essay.formats ?? ["online"]).includes("upload")} onChange={(e) => setE("formats", e.target.checked ? ["online", "upload"] : ["online"])} /> Also accept Word/PDF upload</label>
            <span className="text-muted">Auto-submit when time runs out is always on for timed essays.</span>
          </div>
          <div className="mt-3"><Field label="Rubric"><div className="flex gap-2"><select className="input" value={f.rubric_id ?? ""} onChange={(e) => set("rubric_id", e.target.value)}><option value="">No rubric — one overall mark</option>{(rubrics.data ?? []).map((r: any) => <option key={r.id} value={r.id}>{r.title} ({r.criteria.reduce((s: number, c: any) => s + c.max, 0)} marks)</option>)}</select><button className="btn btn-soft whitespace-nowrap" onClick={() => setNewRubric(true)}>New rubric</button></div></Field></div>
          {newRubric && <RubricMaker onDone={(rid) => { setNewRubric(false); qc.invalidateQueries({ queryKey: ["rubrics"] }); set("rubric_id", rid); }} onCancel={() => setNewRubric(false)} />}
        </Section>
      )}
      {(["file", "offline"].includes(f.kind) || (f.kind === "essay" && !f.rubric_id)) && <Section title="Marks" icon="star" tone="butter"><Field label="Out of"><input className="input w-32" type="number" min={1} value={f.max_marks ?? ""} onChange={(e) => set("max_marks", e.target.value)} /></Field></Section>}
      <Section title="Dates & rules" icon="calendar" tone="sky">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Due"><input className="input" type="datetime-local" value={f.due_at} onChange={(e) => set("due_at", e.target.value)} /></Field>
          <Field label="Opens (optional)"><input className="input" type="datetime-local" value={f.available_from ?? ""} onChange={(e) => set("available_from", e.target.value)} /></Field>
          <Field label="Attempts"><input className="input" type="number" min={1} max={10} value={f.max_attempts} onChange={(e) => set("max_attempts", e.target.value)} /></Field>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={f.allow_late} onChange={(e) => set("allow_late", e.target.checked)} /> Accept late work</label>
        {f.allow_late && <div className="mt-2 grid gap-3 sm:grid-cols-2"><Field label="Late penalty %"><input className="input" type="number" min={0} max={100} value={f.late_penalty_pct} onChange={(e) => set("late_penalty_pct", e.target.value)} /></Field><Field label="Late cut-off (optional)"><input className="input" type="datetime-local" value={f.late_cutoff_at ?? ""} onChange={(e) => set("late_cutoff_at", e.target.value)} /></Field></div>}
        {dueChanged && <div className="mt-3"><Field label="Reason for changing the due date (recorded in the audit log)"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Lesson cancelled" /></Field></div>}
      </Section>
      <div className="flex justify-end gap-2"><Link className="btn btn-ghost" to={a ? `/teach/assignments/${a.id}` : "/teach/assignments"}>Cancel</Link><button className="btn btn-primary" disabled={busy || !ready} onClick={save}>{busy ? "Saving…" : a ? "Save changes" : "Save draft"}</button></div>
    </div>
  );
}

function RubricMaker({ onDone, onCancel }: { onDone: (id: string) => void; onCancel: () => void }) {
  const [title, setTitle] = useState("");
  const [crit, setCrit] = useState([{ id: "c1", label: "Content & ideas", description: "", max: 10 }, { id: "c2", label: "Organisation", description: "", max: 10 }, { id: "c3", label: "Language & accuracy", description: "", max: 10 }]);
  const t = useToast();
  const save = async () => { try { const r = await api.post("/rubrics", { title, criteria: crit.map((c) => ({ ...c, max: Number(c.max) })) }); onDone(r.id); } catch (e) { t.err(e); } };
  return (
    <div className="mt-3 pxc border-2 border-primary bg-primary-soft/40 p-3">
      <Field label="Rubric name"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <div className="mt-2 space-y-2">{crit.map((c, i) => (
        <div key={c.id} className="grid grid-cols-[1fr_2fr_80px_auto] gap-2"><input className="input" value={c.label} onChange={(e) => setCrit(crit.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} aria-label="Criterion" /><input className="input" placeholder="What good looks like" value={c.description} onChange={(e) => setCrit(crit.map((x, j) => j === i ? { ...x, description: e.target.value } : x))} /><input className="input" type="number" min={1} value={c.max} onChange={(e) => setCrit(crit.map((x, j) => j === i ? { ...x, max: Number(e.target.value) } : x))} aria-label="Max marks" /><button className="btn btn-ghost btn-sm" onClick={() => setCrit(crit.filter((_, j) => j !== i))} aria-label="Remove"><Icon name="close" size={12} /></button></div>))}</div>
      <div className="mt-2 flex gap-2"><button className="btn btn-soft btn-sm" onClick={() => setCrit([...crit, { id: `c${Date.now() % 100000}`, label: "", description: "", max: 5 }])}>Add criterion</button><span className="flex-1" /><button className="btn btn-ghost btn-sm" onClick={onCancel}>Cancel</button><button className="btn btn-primary btn-sm" disabled={!title || !crit.length || crit.some((c) => !c.label)} onClick={save}>Save rubric</button></div>
    </div>
  );
}

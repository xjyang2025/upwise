import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDateTime, isoLocalInput } from "../../lib/format";
import { Field, Icon, PageHeader, Section, Spinner, useToast } from "../../components/ui";
import { useMyCourses } from "./Materials";
import { useT } from "../../lib/i18n";

const KINDS: [string, string, string][] = [
  ["questions", "Questions", "Students type answers online (or upload their work); marked against a confirmed answer key."],
  ["essay", "Essay / writing", "Rich text editor with optional timer, word limits and rubric. Or a Word/PDF upload."],
  ["file", "File upload", "Students upload a file; you mark it."],
  ["activity", "Activity", "One of your practice activities, scored automatically."],
  ["mixed", "Mixed", "Two or more of these in one homework, handed in together."],
  ["offline", "On paper", "Handed in on paper; you enter scores here."],
];
const PARTS: [string, string, string][] = [["questions", "Questions", "note"], ["essay", "Essay / writing", "pencil"], ["file", "File upload", "upload"], ["activity", "Activity", "puzzle"]];
const local = (iso?: string | null) => (iso ? isoLocalInput(new Date(iso)) : "");
const toIso = (v: string) => (v ? new Date(v).toISOString() : null);

export default function AssignmentEditor() {
  const { id } = useParams(); const [sp] = useSearchParams();
  const existing = useQuery({ queryKey: ["t-assignment", id], queryFn: () => api.get(`/assignments/${id}`), enabled: !!id });
  if (id && !existing.data) return <Spinner />;
  return <Editor a={existing.data} preset={{ answer_key_id: sp.get("key"), activity_id: sp.get("activity"), course_id: sp.get("course"), class_id: sp.get("class"), lesson_id: sp.get("lesson"), topic_id: sp.get("topic") }} />;
}

function Editor({ a, preset }: { a?: any; preset: Record<string, string | null> }) { const t = useT();
  const courses = useMyCourses();
  const classes = useQuery({ queryKey: ["classes"], queryFn: () => api.get("/classes") });
  const keys = useQuery({ queryKey: ["answer-keys"], queryFn: () => api.get("/answer-keys") });
  const acts = useQuery({ queryKey: ["t-activities"], queryFn: () => api.get("/activities") });
  const rubrics = useQuery({ queryKey: ["rubrics"], queryFn: () => api.get("/rubrics") });
  const nav = useNavigate(); const toast = useToast(); const qc = useQueryClient();
  const due = new Date(Date.now() + 7 * 864e5); due.setHours(23, 0, 0, 0);
  const [f, setF] = useState<any>(() => a ? {
    ...a, class_ids: a.classes.map((k: any) => k.id), due_at: local(a.due_at), available_from: local(a.available_from), late_cutoff_at: local(a.late_cutoff_at),
    essay: a.essay ?? {}, submission_modes: a.submission_modes ?? ["online"], allow_late: !!a.allow_late, show_answers: !!a.show_answers, instructions: a.instructions ?? "", parts: a.parts?.length > 1 ? a.parts : [], time_limit_min: a.time_limit_min ?? "",
    material_ids: (a.materials ?? []).map((m: any) => m.id), auto_remind: Number(a.auto_remind ?? 1) !== 0,
  } : {
    material_ids: [], parts: [], time_limit_min: "",
    course_id: preset.course_id ?? "", class_ids: preset.class_id ? [preset.class_id] : [], topic_id: preset.topic_id ?? "", lesson_id: preset.lesson_id ?? null, title: "", kind: preset.activity_id ? "activity" : "questions", category: "homework", instructions: "",
    answer_key_id: preset.answer_key_id ?? "", activity_id: preset.activity_id ?? "", rubric_id: "", max_marks: 10, due_at: isoLocalInput(due), available_from: "",
    allow_late: true, late_penalty_pct: 0, late_cutoff_at: "", auto_remind: true, max_attempts: 1, show_answers: true, submission_modes: ["online", "upload"],
    essay: { prompt: "", min_words: 250, max_words: 600, time_limit_min: 60, grace_min: 2, auto_submit: true, allow_pause: false, formats: ["online"] },
  });
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [newRubric, setNewRubric] = useState(false);
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const mixed = f.kind === "mixed", uses = (k: string) => f.kind === k || (mixed && f.parts.some((x: any) => x.type === k));
  // Ticked types are done in the order they were ticked. What was set for an unticked one is kept in case it's ticked again.
  const [spare, setSpare] = useState<Record<string, any>>({});
  const togglePart = (k: string) => { const p = f.parts.find((x: any) => x.type === k); if (p) { setSpare({ ...spare, [k]: p }); set("parts", f.parts.filter((x: any) => x !== p)); } else set("parts", [...f.parts, spare[k] ?? { type: k, marks: ["essay", "file"].includes(k) ? 10 : null, instructions: "" }]); };
  const part = (k: string) => f.parts.find((x: any) => x.type === k) ?? {};
  const setPart = (k: string, v: any) => set("parts", f.parts.map((x: any) => (x.type === k ? { ...x, ...v } : x)));
  const setE = (k: string, v: any) => setF((x: any) => ({ ...x, essay: { ...x.essay, [k]: v } }));
  // Preselect course from a preset key/activity.
  useEffect(() => {
    if (f.course_id) return;
    const k = keys.data?.find((x: any) => x.id === f.answer_key_id); const x = acts.data?.find((y: any) => y.id === f.activity_id);
    if (k?.course_id) set("course_id", k.course_id); else if (x?.course_id) set("course_id", x.course_id);
  }, [keys.data, acts.data]);
  const course = (courses.data ?? []).find((c: any) => c.id === f.course_id);
  const myClasses = (classes.data ?? []).filter((k: any) => k.course_id === f.course_id);
  // New work: fill in the only course / only class, once, so the teacher can still clear them.
  const autoPicked = useRef(false);
  useEffect(() => {
    if (a || autoPicked.current || !courses.data || !classes.data) return;
    autoPicked.current = true;
    setF((x: any) => {
      const courseId = x.course_id || (courses.data.length === 1 ? courses.data[0].id : "");
      const mine = classes.data.filter((k: any) => k.course_id === courseId);
      return { ...x, course_id: courseId, class_ids: x.class_ids.length ? x.class_ids : mine.length === 1 ? [mine[0].id] : [] };
    });
  }, [courses.data, classes.data]);
  // Due date: until the teacher picks one, it follows the start of the next lesson of the chosen classes.
  const [dueTouched, setDueTouched] = useState(!!a);
  const nextLesson = useMemo(() => (classes.data ?? []).filter((k: any) => f.class_ids.includes(k.id) && k.next_lesson_at).map((k: any) => k.next_lesson_at).sort()[0] ?? null, [classes.data, f.class_ids]);
  useEffect(() => { if (!dueTouched && nextLesson) set("due_at", isoLocalInput(new Date(nextLesson))); }, [nextLesson, dueTouched]);
  // Set from a lesson: class, topic, a title and a due time (the class's next lesson after it), in one go.
  const t0 = useMemo(() => Date.now(), []);
  const lessons = useQuery({ queryKey: ["lessons-near", Math.floor(t0 / 36e5)], enabled: !a, queryFn: () => api.get(`/lessons?from=${new Date(t0 - 14 * 864e5).toISOString()}&to=${new Date(t0 + 14 * 864e5).toISOString()}`) });
  const [fromLesson, setFromLesson] = useState<string>("");
  const applyLesson = async (l: any) => {
    setFromLesson(l.id);
    let due: string | null = null;
    try {
      const after: any[] = await api.get(`/lessons?class_id=${l.class_id}&from=${encodeURIComponent(new Date(new Date(l.starts_at).getTime() + 60_000).toISOString())}&to=${encodeURIComponent(new Date(new Date(l.starts_at).getTime() + 60 * 864e5).toISOString())}`);
      due = after.find((x) => x.status !== "cancelled")?.starts_at ?? null;
    } catch { /* keep the current due date */ }
    setF((x: any) => ({ ...x, course_id: l.course_id, class_ids: [l.class_id], topic_id: l.topic_id ?? x.topic_id ?? "", lesson_id: l.id,
      title: x.title && x.title !== titleFor(x.lessonRef) ? x.title : titleFor(l), lessonRef: l,
      ...(due ? { due_at: isoLocalInput(new Date(due)) } : {}) }));
    if (due) setDueTouched(true);
  };
  const presetDone = useRef(false);
  useEffect(() => {
    if (a || presetDone.current || !preset.lesson_id) return;
    presetDone.current = true;
    api.get(`/lessons/${preset.lesson_id}`).then(applyLesson).catch(() => {});
  }, []);
  const weightOf = (cat: string) => course?.grading?.[cat];
  const countsLabel = (cat: string) => { const w = weightOf(cat); return course ? `${t(cat)} (${w ? t("{n}% of the grade", { n: w }) : t("not counted in the grade")})` : t(cat); };
  const submitted = a && a.counts?.submitted > 0;
  const dueChanged = a && a.status === "published" && toIso(f.due_at) !== a.due_at;
  const save = async () => {
    setBusy(true);
    const body: any = {
      course_id: f.course_id, topic_id: f.topic_id || null, ...(a ? {} : { lesson_id: f.lesson_id || null }), title: f.title, kind: f.kind, category: f.kind === "essay" ? "essay" : f.category, instructions: f.instructions || null,
      due_at: toIso(f.due_at), available_from: toIso(f.available_from), late_cutoff_at: f.allow_late ? toIso(f.late_cutoff_at) : null, allow_late: f.allow_late, late_penalty_pct: Number(f.late_penalty_pct) || 0, auto_remind: f.auto_remind,
      max_attempts: Number(f.max_attempts) || 1, show_answers: f.show_answers, class_ids: f.class_ids, material_ids: f.material_ids,
      answer_key_id: uses("questions") ? f.answer_key_id || null : null, activity_id: uses("activity") ? f.activity_id || null : null,
      parts: mixed ? f.parts.map((x: any) => ({ type: x.type, marks: x.type === "file" || (x.type === "essay" && !f.rubric_id) ? Number(x.marks) || null : null, instructions: x.instructions?.trim() || null })) : null,
      time_limit_min: f.kind === "essay" || f.kind === "offline" ? null : Number(f.time_limit_min) || null,
      rubric_id: uses("essay") || f.kind === "file" ? f.rubric_id || null : null,
      max_marks: ["essay", "file", "offline"].includes(f.kind) && !f.rubric_id ? Number(f.max_marks) : undefined,
      submission_modes: f.kind === "questions" ? f.submission_modes : undefined,
      essay: uses("essay") ? { ...f.essay, ...(mixed ? { formats: ["online"], allow_pause: false } : {}), min_words: f.essay.min_words ? Number(f.essay.min_words) : null, max_words: f.essay.max_words ? Number(f.essay.max_words) : null, time_limit_min: !mixed && f.essay.time_limit_min ? Number(f.essay.time_limit_min) : null, grace_min: Number(f.essay.grace_min) || 0 } : undefined,
    };
    try {
      if (a) { await api.patch(`/assignments/${a.id}`, { ...body, reason: reason || undefined }); toast.ok(dueChanged ? "Saved. Students were told about the new due date." : "Saved."); qc.invalidateQueries({ queryKey: ["t-assignment", a.id] }); nav(`/teach/assignments/${a.id}`); }
      else { const r = await api.post("/assignments", body); toast.ok("Saved as a draft. Publish it when you're ready."); nav(`/teach/assignments/${r.id}`); }
      qc.invalidateQueries({ queryKey: ["t-assignments"] });
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const confirmedKeys = (keys.data ?? []).filter((k: any) => k.id === f.answer_key_id || (!k.archived_at && (!f.course_id || !k.own_course || k.course_id === f.course_id)));
  const courseActs = (acts.data ?? []).filter((x: any) => x.course_id === f.course_id && ["draft", "published"].includes(x.status));
  const ready = f.title && f.course_id && f.class_ids.length && f.due_at && (!uses("questions") || f.answer_key_id) && (!uses("activity") || f.activity_id) && (!mixed || f.parts.length > 1);
  if (!courses.data || !classes.data) return <Spinner label="Loading your courses and classes…" />;
  return (
    <div className="space-y-4">
      <PageHeader icon="edit" tone="peach" back={a ? `/teach/assignments/${a.id}` : "/teach/assignments"} title={a ? `Edit: ${a.title}` : "New assignment"} sub={a?.status === "published" ? "This is live. Students are notified if the due date changes." : "Saved as a draft until you publish."} />
      <Section title="What kind of work?" icon="sparkle" tone="lilac">
        <div role="group" aria-label={t("Kind of work")} className="grid gap-2 sm:grid-cols-3 xl:grid-cols-6">{KINDS.map(([k, l, d]) => (
          <button key={k} type="button" aria-pressed={f.kind === k} aria-label={t(l)} aria-describedby={`kind-${k}`} disabled={!!submitted && k !== f.kind} onClick={() => set("kind", k)} className={`pxc flex flex-col border-2 p-3 text-left disabled:opacity-40 ${f.kind === k ? "border-primary bg-primary-soft" : "border-edge hover:bg-sunken"}`}><b className="block text-sm" aria-hidden="true">{t(l)}</b><span id={`kind-${k}`} className="mt-0.5 text-[0.8125rem] leading-snug text-muted">{t(d)}</span></button>))}</div>
        {mixed && <div className="mt-3 pxc bg-sunken p-3">
          <p className="mb-2 text-sm font-semibold">{t("Which types? Tick at least two. Students do them in this order.")}</p>
          <div role="group" aria-label={t("Types in this homework")} className="flex flex-wrap gap-2">{PARTS.map(([k, l, icon]) => { const at = f.parts.findIndex((x: any) => x.type === k); return (
            <button key={k} type="button" aria-pressed={at >= 0} disabled={!!submitted} onClick={() => togglePart(k)} className={`inline-flex min-h-[2.5rem] items-center gap-2 pxc border-2 px-3 py-1.5 text-sm font-semibold disabled:opacity-60 ${at >= 0 ? "border-primary bg-primary-soft" : "border-edge bg-surface hover:bg-sunken"}`}>{at >= 0 ? <span className="grid h-6 min-w-6 place-items-center rounded-lg bg-primary px-1 num text-sm text-primary-on">{at + 1}</span> : <Icon name={icon} size={15} />}{t(l)}</button>); })}</div>
          {f.parts.length > 1 && !submitted && <button type="button" className="link mt-2 text-xs" onClick={() => set("parts", [...f.parts.slice(1), f.parts[0]])}>{t("Move the first one to the end")}</button>}
        </div>}
        {submitted && <p className="mt-2 text-xs text-muted">{t("Students have handed in work, so the type and marking can't change. Duplicate the assignment to change them.")}</p>}
      </Section>
      <div className="grid items-start gap-5 lg:grid-cols-2">
      <div className="space-y-4">
      {!a && (lessons.data?.length ?? 0) > 0 && <Section title="Set from a lesson" icon="calendar" tone="sky" sub="Fills in the class, topic, a title and the due time (the start of that class's next lesson).">
        <select className="input" aria-label={t("Set from a lesson")} value={fromLesson} onChange={(e) => { const l = lessons.data.find((x: any) => x.id === e.target.value); if (l) applyLesson(l); else setFromLesson(""); }}>
          <option value="">{t("Choose a lesson…")}</option>
          {(["Recent lessons", "Coming up"] as const).map((g) => { const now = new Date().toISOString(); const ls = lessons.data.filter((l: any) => l.status !== "cancelled" && (g === "Recent lessons" ? l.starts_at <= now : l.starts_at > now)); const list = g === "Recent lessons" ? [...ls].reverse() : ls;
            return list.length ? <optgroup key={g} label={g}>{list.map((l: any) => <option key={l.id} value={l.id}>{fmtDateTime(l.starts_at)} · {l.class_name} · {l.title}</option>)}</optgroup> : null; })}
        </select>
      </Section>}
      <Section title="Basics" icon="note" tone="peach">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title"><input className="input" value={f.title} onChange={(e) => set("title", e.target.value)} /></Field>
          <Field label="Course"><select className="input" value={f.course_id} disabled={!!submitted} onChange={(e) => setF({ ...f, course_id: e.target.value, class_ids: [], topic_id: "" })}><option value="">{t("Choose…")}</option>{(courses.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="Classes">{myClasses.length ? <div className="flex flex-wrap gap-2">{myClasses.map((k: any) => <label key={k.id} className={`chip cursor-pointer border-2 ${f.class_ids.includes(k.id) ? "border-primary bg-primary-soft" : "border-edge"}`}><input type="checkbox" className="sr-only" checked={f.class_ids.includes(k.id)} onChange={(e) => set("class_ids", e.target.checked ? [...f.class_ids, k.id] : f.class_ids.filter((x: string) => x !== k.id))} />{k.name} ({k.students})</label>)}</div> : <p className="text-sm text-muted">{f.course_id ? t("You don't teach a class in this course.") : t("Choose a course first.")}</p>}</Field>
          <Field label="Topic"><TopicPicker courseId={f.course_id} topics={course?.topics ?? []} value={f.topic_id ?? ""} onChange={(v) => set("topic_id", v)} /></Field>
          {f.kind !== "essay" ? <Field label="Counts as" hint={course ? t("Grade weights for {name}: {list}.", { name: course.name, list: Object.entries(course.grading ?? {}).map(([k, v]) => `${t(k)} ${v}%`).join(", ") || t("none set") }) : undefined}><select className="input" value={f.category} onChange={(e) => set("category", e.target.value)}>{["homework", "quiz", "exam"].map((c) => <option key={c} value={c}>{countsLabel(c)}</option>)}</select></Field>
            : course && <p className="self-end pb-2 text-sm text-muted">{t("Counts as")} {countsLabel("essay")}.</p>}
        </div>
        <div className="h-3" />
        <Field label="Instructions" hint="Web links (https://…) become clickable for students."><textarea className="input min-h-[5.625rem]" value={f.instructions} onChange={(e) => set("instructions", e.target.value)} />
          {mentionsAttachment(f.instructions) && !f.material_ids.length && <p role="status" className="mt-1.5 pxc bg-warn-soft p-2 text-sm"><Icon name="alert" size={14} className="mr-1 inline" />{t("The instructions mention an attachment, but no file is attached. Add it under Attached materials below, or students won't find it.")}</p>}</Field>
        {f.course_id && <MaterialPicker courseId={f.course_id} lessonId={f.lesson_id} value={f.material_ids} onChange={(v) => set("material_ids", v)} />}
      </Section>
      {f.kind !== "offline" && (() => { const essay = f.kind === "essay", v = (essay ? f.essay.time_limit_min : f.time_limit_min) ?? "", put = (x: any) => (essay ? setE("time_limit_min", x) : set("time_limit_min", x)); return (
        <Section title="Time limit" icon="clock" tone="butter">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-40"><Field label="Time limit (min)"><input className="input" type="number" min={1} max={600} value={v} placeholder={t("No limit")} onChange={(e) => put(e.target.value)} /></Field></div>
            {essay && Number(v) > 0 && <div className="w-28"><Field label="Grace (min)"><input className="input" type="number" min={0} value={f.essay.grace_min ?? 0} onChange={(e) => setE("grace_min", e.target.value)} /></Field></div>}
            <div className="flex flex-wrap gap-1.5 pb-1" role="group" aria-label={t("Quick choices")}>{["", 15, 30, 45, 60].map((n) => <button key={n} type="button" aria-pressed={String(v) === String(n)} className={`btn btn-sm ${String(v) === String(n) ? "btn-primary" : "btn-soft"}`} onClick={() => put(n)}>{n ? t("{n} min", { n }) : t("No limit")}</button>)}</div>
          </div>
          <p className="mt-2 text-sm text-muted">{Number(v) > 0 ? t("The clock starts when a student presses Start and keeps running if they close the page. When it ends, whatever they have done is handed in by itself.") : t("Students can take as long as they like until it's due.")}</p>
          {essay && Number(v) > 0 && <label className="mt-2 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={!!f.essay.allow_pause} onChange={(e) => setE("allow_pause", e.target.checked)} /> {t("Allow pausing")}</label>}
        </Section>); })()}
      </div>
      <div className="space-y-4">
      {uses("questions") && (
        <Section title={mixed ? "Questions" : "Marking"} icon="check" tone="sage">
          <Field label="Answer key" hint="Only confirmed keys can be published. Drafts can use a key you're still checking."><div className="flex gap-2"><select className="input" value={f.answer_key_id ?? ""} disabled={!!submitted} onChange={(e) => set("answer_key_id", e.target.value)}><option value="">{t("Choose…")}</option>{confirmedKeys.map((k: any) => <option key={k.id} value={k.id}>{k.title} — {t("{n} questions", { n: k.items })}{k.status !== "confirmed" ? ` ${t("(not confirmed yet)")}` : k.versions > 1 && !k.current ? ` ${t("(older version)")}` : ""}</option>)}</select><Link to="/teach/answer-keys" className="btn btn-soft whitespace-nowrap">{t("New key")}</Link></div></Field>
          {(() => { const k = keys.data?.find((x: any) => x.id === f.answer_key_id); return k && k.status !== "confirmed" && <p className="mt-2 pxc bg-warn-soft p-2 text-sm font-semibold" role="status">{t("“{title}” isn't confirmed yet. You can save this as a draft now, but you can only publish it after you confirm the key.", { title: k.title })} <Link className="link" to={`/teach/answer-keys/${k.id}`}>{t("Check and confirm the key")}</Link></p>; })()}
          <div className="mt-3 flex flex-wrap gap-4 text-sm font-semibold">
            {!mixed && <label className="flex items-center gap-2"><input type="checkbox" checked={f.submission_modes.includes("upload")} onChange={(e) => set("submission_modes", e.target.checked ? ["online", "upload"] : ["online"])} /> {t("Students may upload photos/PDFs of handwritten work")}</label>}
            <label className="flex items-center gap-2"><input type="checkbox" checked={f.show_answers} onChange={(e) => set("show_answers", e.target.checked)} /> {t("Show correct answers after release")}</label>
          </div>
        </Section>
      )}
      {uses("activity") && <Section title="Activity" icon="puzzle" tone="lilac">{!f.course_id ? <p className="text-sm text-muted">{t("Choose a course under Basics first. The activities for that course are listed here.")}</p> : <>
        <Field label="Which activity?"><select className="input" value={f.activity_id ?? ""} disabled={!courseActs.length} onChange={(e) => set("activity_id", e.target.value)}><option value="">{courseActs.length ? t("Choose…") : t("No activities in this course yet")}</option>{courseActs.map((x: any) => <option key={x.id} value={x.id}>{x.title} ({x.label}{x.status === "draft" ? t(", draft") : ""})</option>)}</select></Field>
        {!courseActs.length && <div className="mt-3 pxc bg-sunken p-3 text-sm"><p>{t("You haven't made an activity for {course} yet. Make one, then use “Set as homework” on it (or come back here and pick it).", { course: course?.name ?? t("this course") })}</p>
          <div className="mt-2 flex flex-wrap gap-2"><Link className="btn btn-soft btn-sm" to={`/teach/activities?new=write&course=${f.course_id}`}>{t("Write my own questions")}</Link><Link className="btn btn-soft btn-sm" to={`/teach/activities?new=material&course=${f.course_id}`}>{t("Make from an uploaded material")}</Link></div></div>}
        <p className="mt-2 text-xs text-muted">{t("Publishing the assignment also publishes the activity to these classes.")}</p></>}</Section>}
      {uses("essay") && (
        <Section title="Writing settings" icon="pencil" tone="peach">
          <Field label="Prompt (shown at the top of the editor)"><textarea className="input" value={f.essay.prompt ?? ""} onChange={(e) => setE("prompt", e.target.value)} /></Field>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Field label="Min words"><input className="input" type="number" value={f.essay.min_words ?? ""} onChange={(e) => setE("min_words", e.target.value)} /></Field>
            <Field label="Max words"><input className="input" type="number" value={f.essay.max_words ?? ""} onChange={(e) => setE("max_words", e.target.value)} /></Field>
          </div>
          {!mixed && <div className="mt-3 flex flex-wrap gap-4 text-sm font-semibold">
            <label className="flex items-center gap-2"><input type="checkbox" checked={(f.essay.formats ?? ["online"]).includes("upload")} onChange={(e) => setE("formats", e.target.checked ? ["online", "upload"] : ["online"])} /> {t("Also accept Word/PDF upload")}</label>
          </div>}
          <div className="mt-3"><Field label="Rubric"><div className="flex gap-2"><select className="input" value={f.rubric_id ?? ""} onChange={(e) => set("rubric_id", e.target.value)}><option value="">{t("No rubric — one overall mark")}</option>{(rubrics.data ?? []).map((r: any) => <option key={r.id} value={r.id}>{r.title} {t("({n} marks)", { n: r.criteria.reduce((s: number, c: any) => s + c.max, 0) })}</option>)}</select><button className="btn btn-soft whitespace-nowrap" onClick={() => setNewRubric(true)}>{t("New rubric")}</button></div></Field></div>
          {newRubric && <RubricMaker onDone={(rid) => { setNewRubric(false); qc.invalidateQueries({ queryKey: ["rubrics"] }); set("rubric_id", rid); }} onCancel={() => setNewRubric(false)} />}
          {mixed && !f.rubric_id && <div className="mt-3"><Field label="Essay is out of"><input className="input w-32" type="number" min={1} value={part("essay").marks ?? ""} onChange={(e) => setPart("essay", { marks: e.target.value })} /></Field></div>}
        </Section>
      )}
      {mixed && uses("file") && <Section title="File upload" icon="upload" tone="sky">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
          <Field label="What should they upload?"><input className="input" value={part("file").instructions ?? ""} onChange={(e) => setPart("file", { instructions: e.target.value })} placeholder={t("e.g. A photo of your working")} /></Field>
          <Field label="File is out of"><input className="input" type="number" min={1} value={part("file").marks ?? ""} onChange={(e) => setPart("file", { marks: e.target.value })} /></Field>
        </div>
      </Section>}
      {(["file", "offline"].includes(f.kind) || (f.kind === "essay" && !f.rubric_id)) && <Section title="Marks" icon="star" tone="butter"><Field label="Out of"><input className="input w-32" type="number" min={1} value={f.max_marks ?? ""} onChange={(e) => set("max_marks", e.target.value)} /></Field></Section>}
      <Section title="Dates & rules" icon="calendar" tone="sky">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Due" hint={nextLesson ? (!dueTouched ? t("Set to the start of the next lesson ({when}).", { when: fmtDateTime(nextLesson) }) : undefined) : f.class_ids.length ? "No upcoming lesson found for these classes." : undefined}><input className="input" type="datetime-local" value={f.due_at} onChange={(e) => { setDueTouched(true); set("due_at", e.target.value); }} />
            {nextLesson && dueTouched && <button type="button" className="link mt-1 text-xs" onClick={() => { setDueTouched(false); set("due_at", isoLocalInput(new Date(nextLesson))); }}>{t("Due before next lesson ({when})", { when: fmtDateTime(nextLesson) })}</button>}</Field>
          <Field label="Opens (optional)"><input className="input" type="datetime-local" value={f.available_from ?? ""} onChange={(e) => set("available_from", e.target.value)} /></Field>
          <Field label="Attempts"><input className="input" type="number" min={1} max={10} value={f.max_attempts} onChange={(e) => set("max_attempts", e.target.value)} /></Field>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={f.allow_late} onChange={(e) => set("allow_late", e.target.checked)} /> {t("Accept late work")}</label>
        {f.allow_late && <div className="mt-2 grid gap-3 sm:grid-cols-2"><Field label="Late penalty %"><input className="input" type="number" min={0} max={100} value={f.late_penalty_pct} onChange={(e) => set("late_penalty_pct", e.target.value)} /></Field><Field label="Late cut-off (optional)"><input className="input" type="datetime-local" value={f.late_cutoff_at ?? ""} onChange={(e) => set("late_cutoff_at", e.target.value)} /></Field></div>}
        {f.kind !== "offline" && <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5" checked={f.auto_remind} onChange={(e) => set("auto_remind", e.target.checked)} /><span><b>{t("Remind students the day before it's due")}</b><span className="block text-xs text-muted">{t("Only students who haven't handed in. The reminder states your late rule: {rule}", { rule: t(!f.allow_late ? "Late work is not accepted." : Number(f.late_penalty_pct) > 0 ? "Late work loses {n}%." : "Late work is accepted.", { n: Number(f.late_penalty_pct) }) })}</span></span></label>}
        {dueChanged && <div className="mt-3"><Field label="Reason for changing the due date (recorded in the audit log)"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("e.g. Lesson cancelled")} /></Field></div>}
      </Section>
      </div>
      </div>
      <div className="flex justify-end gap-2"><Link className="btn btn-ghost" to={a ? `/teach/assignments/${a.id}` : "/teach/assignments"}>{t("Cancel")}</Link><button className="btn btn-primary" disabled={busy || !ready} onClick={save}>{busy ? t("Saving…") : a ? t("Save changes") : t("Save draft")}</button></div>
    </div>
  );
}

function RubricMaker({ onDone, onCancel }: { onDone: (id: string) => void; onCancel: () => void }) { const t = useT();
  const [title, setTitle] = useState("");
  const [crit, setCrit] = useState([{ id: "c1", label: "Content & ideas", description: "", max: 10 }, { id: "c2", label: "Organisation", description: "", max: 10 }, { id: "c3", label: "Language & accuracy", description: "", max: 10 }]);
  const toast = useToast();
  const save = async () => { try { const r = await api.post("/rubrics", { title, criteria: crit.map((c) => ({ ...c, max: Number(c.max) })) }); onDone(r.id); } catch (e) { toast.err(e); } };
  return (
    <div className="mt-3 pxc border-2 border-primary bg-primary-soft/40 p-3">
      <Field label="Rubric name"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <div className="mt-2 space-y-2">{crit.map((c, i) => (
        <div key={c.id} className="grid grid-cols-[1fr_2fr_80px_auto] gap-2"><input className="input" value={c.label} onChange={(e) => setCrit(crit.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} aria-label={t("Criterion")} /><input className="input" placeholder={t("What good looks like")} value={c.description} onChange={(e) => setCrit(crit.map((x, j) => j === i ? { ...x, description: e.target.value } : x))} /><input className="input" type="number" min={1} value={c.max} onChange={(e) => setCrit(crit.map((x, j) => j === i ? { ...x, max: Number(e.target.value) } : x))} aria-label={t("Max marks")} /><button className="btn btn-ghost btn-sm" onClick={() => setCrit(crit.filter((_, j) => j !== i))} aria-label={t("Remove")}><Icon name="close" size={12} /></button></div>))}</div>
      <div className="mt-2 flex gap-2"><button className="btn btn-soft btn-sm" onClick={() => setCrit([...crit, { id: `c${Date.now() % 100000}`, label: "", description: "", max: 5 }])}>{t("Add criterion")}</button><span className="flex-1" /><button className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Cancel")}</button><button className="btn btn-primary btn-sm" disabled={!title || !crit.length || crit.some((c) => !c.label)} onClick={save}>{t("Save rubric")}</button></div>
    </div>
  );
}

/** Topics grouped by their prefix ("Grammar: …" → Grammar), with a search box once the list gets long. */
function TopicPicker({ courseId, topics, value, onChange }: { courseId?: string; topics: any[]; value: string; onChange: (v: string) => void }) { const t = useT();
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState<string | null>(null);
  const qc = useQueryClient(); const toast = useToast();
  const add = async () => {
    try {
      const r = await api.post(`/courses/${courseId}/topics`, { title: adding!.trim() });
      await qc.refetchQueries({ queryKey: ["courses"] }); onChange(r.id); setAdding(null); toast.ok("Topic added to the course.");
    } catch (e) { toast.err(e); }
  };
  const groups = useMemo(() => {
    const m = new Map<string, { id: string; label: string; title: string }[]>();
    for (const t of topics) {
      const i = t.title.indexOf(":"); const g = i > 0 && i < 30 ? t.title.slice(0, i).trim() : "Other";
      if (q && !t.title.toLowerCase().includes(q.toLowerCase()) && t.id !== value) continue;
      (m.get(g) ?? m.set(g, []).get(g)!).push({ id: t.id, title: t.title, label: i > 0 && i < 30 ? t.title.slice(i + 1).trim() : t.title });
    }
    return [...m];
  }, [topics, q, value]);
  const grouped = groups.length > 1 || (groups[0] && groups[0][0] !== "Other");
  return <div className="space-y-1.5">
    {topics.length > 8 && <input className="input h-9" type="search" placeholder={t("Search topics…")} aria-label={t("Search topics")} value={q} onChange={(e) => setQ(e.target.value)} />}
    <select className="input" aria-label={t("Topic")} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{q && !groups.length ? t("No topic matches") : "—"}</option>
      {grouped ? groups.map(([g, ts]) => <optgroup key={g} label={g}>{ts.map((tp) => <option key={tp.id} value={tp.id}>{tp.label}</option>)}</optgroup>)
        : groups.flatMap(([, ts]) => ts).map((tp) => <option key={tp.id} value={tp.id}>{tp.title}</option>)}
    </select>
    {courseId && (adding === null ? <button type="button" className="btn-quiet !px-0 text-xs" onClick={() => setAdding(q)}><Icon name="plus" size={11} /> {t("New topic")}</button> : (
      <div className="flex gap-1.5">
        <input className="input h-9 flex-1" autoFocus aria-label={t("New topic title")} placeholder={t("e.g. Algebra: foundations")} value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (adding.trim()) add(); } if (e.key === "Escape") setAdding(null); }} />
        <button type="button" className="btn btn-soft btn-sm" disabled={!adding.trim()} onClick={add}>{t("Add")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdding(null)}>{t("Cancel")}</button>
      </div>))}
  </div>;
}

/** Attach lesson materials (notes, worksheets, files) of the course; this lesson's come first. */
function MaterialPicker({ courseId, lessonId, value, onChange }: { courseId: string; lessonId?: string | null; value: string[]; onChange: (v: string[]) => void }) { const t = useT();
  const q = useQuery({ queryKey: ["materials", courseId], queryFn: () => api.get(`/materials?course_id=${courseId}`) });
  const [find, setFind] = useState("");
  const [open, setOpen] = useState(false);
  const all: any[] = q.data ?? [];
  const chosen = value.map((id) => all.find((m) => m.id === id)).filter(Boolean);
  const fromLesson = lessonId ? all.filter((m) => m.lesson_id === lessonId) : [];
  const list = [...all].sort((x, y) => Number(y.lesson_id === lessonId) - Number(x.lesson_id === lessonId))
    .filter((m) => !find || `${m.title} ${m.topic_title ?? ""} ${m.lesson_title ?? ""}`.toLowerCase().includes(find.toLowerCase()));
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <Field label="Attached materials" hint={all.length ? "Students see these next to the instructions, even ones hidden from the materials list." : "No materials in this course yet. Add them under Materials."}>
      <div className="flex flex-col gap-2">
        {chosen.length > 0 && <ul className="flex flex-wrap gap-1.5">{chosen.map((m: any) => <li key={m.id}><span className="chip bg-sky-soft text-sky-ink"><Icon name={m.file_id ? "file" : "note"} size={12} />{m.title}
          <button type="button" aria-label={`Remove ${m.title}`} className="ml-0.5" onClick={() => toggle(m.id)}><Icon name="close" size={10} /></button></span></li>)}</ul>}
        <div className="flex flex-wrap gap-2">
          {all.length > 0 && <button type="button" className="btn btn-soft !py-1 text-xs" onClick={() => setOpen(!open)}><Icon name="link" size={12} />{open ? t("Done") : t("Attach materials")}</button>}
          {fromLesson.some((m) => !value.includes(m.id)) && <button type="button" className="btn btn-quiet !py-1 text-xs" onClick={() => onChange([...new Set([...value, ...fromLesson.map((m) => m.id)])])}>{t("Attach this lesson's materials ({n})", { n: fromLesson.length })}</button>}
        </div>
        {open && <div className="rounded-xl border border-edge p-2">
          {all.length > 6 && <input className="input mb-2 !py-1 text-sm" placeholder={t("Search materials…")} aria-label={t("Search materials")} value={find} onChange={(e) => setFind(e.target.value)} />}
          <ul className="max-h-56 overflow-auto text-sm">{list.map((m) => <li key={m.id}><label className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-sunken">
            <input type="checkbox" checked={value.includes(m.id)} onChange={() => toggle(m.id)} />
            <span className="flex-1">{m.title}<span className="text-xs text-muted">{m.lesson_id && m.lesson_id === lessonId ? t(" · this lesson") : m.topic_title ? ` · ${m.topic_title}` : ""}{!m.visible ? t(" · hidden") : ""}</span></span></label></li>)}
            {list.length === 0 && <li className="px-1.5 py-1 text-muted">{t("No match.")}</li>}</ul>
        </div>}
      </div>
    </Field>
  );
}

const titleFor = (l?: any) => (l ? `${l.title} – homework` : "");

/** "See the attached worksheet", "attachment", "enclosed"… without a file is a common slip. */
const mentionsAttachment = (text: string) => /\b(attach(ed|ments?)|enclosed|see (the )?(file|worksheet|pdf|handout|document|sheet))\b/i.test(text ?? "");

import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate, fmtDateTime, isoLocalInput } from "../../lib/format";
import { linkProblem } from "../../components/Schedule";
import { BookLessons } from "../../components/Booking";
import { srv } from "../../lib/server-text";
import { Avatar, Chip, COLOUR_SOFT, Confirm, Empty, Field, Icon, Modal, PageHeader, ProgressBar, Query, Section, StatusChip, Tabs, TILE, useToast } from "../../components/ui";
import { useT } from "../../lib/i18n";
import { SlideFields, slidesProblem } from "../../components/Slides";
import { cleanSlides } from "../../lib/slides";

export function Classes() { const t = useT();
  const q = useQuery({ queryKey: ["classes"], queryFn: () => api.get("/classes") });
  const [add, setAdd] = useState(false);
  const make = <button className="btn btn-primary" onClick={() => setAdd(true)}><Icon name="plus" size={14} />{t("New class")}</button>;
  return (
    <div className="space-y-5">
      <PageHeader title="Classes" sub="Groups and one-to-one students, with their next lesson." actions={make} />
      <Query q={q}>{(ks: any[]) => { const groups = ks.filter((k) => k.format !== "solo"), solo = ks.filter((k) => k.format === "solo"); return ks.length === 0 ? <Empty title="No classes yet" icon="users" action={make}>{t("Make a class for a group, or add a one-to-one student from the Students page.")}</Empty> : <>
        {groups.length > 0 && <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-tour="cls-list">{groups.map((k) => (
          <Link key={k.id} to={`/teach/classes/${k.id}`} className="card lift flex flex-col overflow-hidden">
            <span className={`course-cover block px-5 pb-3.5 pt-4 ${COLOUR_SOFT[TILE[k.colour] ?? "primary"]} text-${TILE[k.colour] ?? "primary"}-ink`}><span className="relative z-[1] block text-sm">{k.course_name}</span><h2 className="relative z-[1] mt-0.5 font-display text-xl font-extrabold leading-snug">{k.name}</h2></span>
            <p className="px-5 pt-3 text-sm text-muted">{k.schedule ? srv(k.schedule) : t("Lessons booked one at a time")}</p>
            <div className="mt-auto flex items-end justify-between gap-3 px-5 pb-4 pt-4"><span><span className="block text-sm text-muted">{t("Next lesson")}</span><b>{k.next_lesson_at ? fmtDateTime(k.next_lesson_at) : t("Not booked")}</b></span><span className="text-right"><b className="num text-xl">{k.students}</b><span className="block text-sm text-muted">{t(k.students === 1 ? "student" : "students")}</span></span></div>
          </Link>))}</div>}
        {solo.length > 0 && <Section icon="users" tone="peach" title="One-to-one"><ul className="rows">{solo.map((k) => <li key={k.id}><Link to={`/teach/classes/${k.id}`} className="row-item hover:bg-sunken"><Avatar name={k.name} size={40} /><span className="min-w-0 flex-1"><b className="block truncate">{k.name}</b><span className="text-sm text-muted">{t("{n} min", { n: k.duration_min })}{k.room ? ` · ${k.room}` : ""}</span></span><span className="text-right text-sm"><span className="block text-muted">{t("Next lesson")}</span><b>{k.next_lesson_at ? fmtDateTime(k.next_lesson_at) : t("Not booked")}</b></span></Link></li>)}</ul></Section>}
      </>; }}</Query>
      {add && <NewClass classes={q.data ?? []} onClose={() => setAdd(false)} />}
    </div>
  );
}
function NewClass({ classes, onClose }: { classes: any[]; onClose: () => void }) { const t = useT();
  const courses = [...new Map(classes.map((k) => [k.course_id, k.course_name])).entries()] as [string, string][];
  const [f, setF] = useState({ name: "", course: courses[0]?.[0] ?? "new", subject: "", duration_min: 60, room: "" }); const toast = useToast(); const qc = useQueryClient(); const nav = useNavigate(); const [busy, setBusy] = useState(false);
  const own = f.course === "new";
  const save = async () => { setBusy(true); try { const r = await api.post<{ id: string }>("/teach/classes", { name: f.name, ...(own ? { subject: f.subject } : { course_id: f.course }), duration_min: Number(f.duration_min), room: f.room }); qc.invalidateQueries({ queryKey: ["classes"] }); toast.ok("Class made. Add students or share its join code."); nav(`/teach/classes/${r.id}`); } catch (e) { toast.err(e); } finally { setBusy(false); } };
  return <Modal open onClose={onClose} title="New class" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={!f.name.trim() || (own && f.subject.trim().length < 2) || busy} onClick={save}>{t("Make class")}</button></>}>
    <div className="space-y-3"><Field label="Class name"><input className="input" maxLength={80} value={f.name} placeholder={t("e.g. Year 10 English")} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Subject"><select className="input" value={f.course} onChange={(e) => setF({ ...f, course: e.target.value })}>{courses.map(([id, n]) => <option key={id} value={id}>{n}</option>)}<option value="new">{t("A new subject…")}</option></select></Field>
      {own && <input className="input" aria-label={t("New subject")} placeholder={t("e.g. Piano, Chinese, Physics")} maxLength={60} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} />}
      <div className="grid grid-cols-2 gap-3"><Field label="Usual length (min)"><input className="input" type="number" min={15} max={480} value={f.duration_min} onChange={(e) => setF({ ...f, duration_min: Number(e.target.value) })} /></Field><Field label="Place"><input className="input" maxLength={120} value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })} /></Field></div></div></Modal>;
}

export function ClassDetail() { const t = useT();
  const { id } = useParams();
  const q = useQuery({ queryKey: ["class", id], queryFn: () => api.get(`/classes/${id}`) });
  const [picked, setTab] = useState<"roster" | "lessons" | "register" | "progress" | null>(null); const tab = picked ?? (q.data?.format === "solo" ? "lessons" : "roster");
  return (
    <Query q={q}>{(k: any) => (
      <div className="space-y-4">
        <PageHeader back="/teach/classes" title={k.name} sub={<span className="flex flex-wrap items-center gap-x-2">{k.course_name} · {k.teacher_name}{k.room ? ` · ${k.room}` : ""}{k.schedule ? ` · ${srv(k.schedule)}` : ""}{k.link_url && <a className="link inline-flex items-center gap-1" href={k.link_url} target="_blank" rel="noopener noreferrer"><Icon name="link" size={12} />{t("Class link")}</a>}</span>}
          actions={<><Link className="btn btn-primary" to={`/teach/assignments/new?course=${k.course_id}&class=${k.id}`}><Icon name="plus" size={14} /> {t("Set work")}</Link><Link className="btn btn-soft" to={`/teach/gradebook/${k.id}`}><Icon name="chart" size={14} /> {t("Gradebook")}</Link><JoinCode k={k} /></>} />
        <Tabs tabs={[["roster", t("Students ({n})", { n: k.roster.length })], ["lessons", "Lessons"], ["register", "Register"], ["progress", "Topic progress"]]} value={tab} onChange={setTab} />
        {tab === "roster" && <Roster k={k} />}
        {tab === "lessons" && <Lessons k={k} />}
        {tab === "register" && <Register k={k} />}
        {tab === "progress" && (
          <Section>
            <ol className="space-y-3">{k.topics.map((tp: any) => (
              <li key={tp.id}><div className="flex flex-wrap items-center justify-between gap-2"><b>{tp.title}</b><span className="flex items-center gap-2 text-xs"><StatusChip s={!tp.lessons ? "not_planned" : tp.state === "covered" ? "taught" : tp.state === "current" ? "in_progress" : "scheduled"} />{tp.lessons ? <span className="tabular-nums">{t("{n} of {total} planned lessons taught", { n: tp.taught, total: tp.lessons })}</span> : <span>{t("No lessons planned for this topic yet")}</span>}</span></div>
                <ProgressBar value={tp.taught} max={Math.max(1, tp.lessons)} tone={k.colour} />
                {(() => { const behind = k.roster.filter((s: any) => s.topics?.find((x: any) => x.id === tp.id)?.student?.state === "catchup");
                  return behind.length ? <div className="mt-1 flex items-center gap-1 text-xs font-semibold text-warn-ink"><Icon name="alert" size={12} />{t(behind.length === 1 ? "{names} needs to catch up" : "{names} need to catch up", { names: behind.map((s: any) => s.name).join(", ") })}</div> : null; })()}</li>))}</ol>
            <p className="mt-3 text-xs text-muted">{t("\"Lessons taught\" means every lesson planned for the topic so far has happened. Plan more lessons and it goes back to in progress.")}</p>
          </Section>
        )}
      </div>
    )}</Query>
  );
}

function JoinCode({ k }: { k: any }) { const t = useT();
  const toast = useToast(); const qc = useQueryClient(); const [ask, setAsk] = useState(false);
  const regen = async () => { try { await api.post(`/classes/${k.id}/join-code`); await qc.invalidateQueries({ queryKey: ["class", k.id] }); qc.invalidateQueries({ queryKey: ["classes"] }); setAsk(false); toast.ok("New join code made. The old one no longer works."); } catch (e) { toast.err(e); } };
  return <span className="inline-flex min-h-[2.75rem] items-center gap-2 rounded-xl bg-sunken px-3.5 text-sm">{t("Join code")} <code className="font-semibold">{k.join_code}</code>
    <button className="link text-xs" aria-label={`Copy join code ${k.join_code}`} onClick={() => { navigator.clipboard?.writeText(k.join_code); toast.ok("Copied."); }}>{t("Copy")}</button>
    <button className="link text-xs" aria-label={t("Make a new join code")} onClick={() => setAsk(true)}>{t("New code")}</button>
    <Confirm open={ask} title="Replace the join code?" confirmLabel="Make new code" onClose={() => setAsk(false)} onConfirm={regen}>{t("Students who haven't joined yet will need the new code.")} <b>{k.join_code}</b> {t("will stop working. Students already in the class aren't affected.")}</Confirm></span>;
}

function Roster({ k }: { k: any }) { const t = useT();
  if (!k.roster.length) return <Empty title="No students yet" icon="users" action={<Link className="btn btn-primary" to={`/teach/students?new=1&class=${k.id}`}>{t("Add student")}</Link>}>{t("Share the join code")} <b>{k.join_code}</b> {t("with your students.")}</Empty>;
  return (
    <div className="card overflow-x-auto">
      <table className="tbl"><thead><tr><th>{t("Student")}</th><th>{t("Year")}</th><th>{t("Attendance")}</th><th>{t("Average")}</th><th>{t("Flags")}</th><th>{t("Guardian")}</th></tr></thead><tbody>
        {k.roster.map((s: any) => (
          <tr key={s.id}>
            <td><Link className="link font-semibold" to={`/teach/students/${s.id}`}>{s.name}</Link><div className="text-xs text-muted">{s.email}</div></td>
            <td>{s.year_level ?? "—"}</td>
            <td>{s.attendance.total ? `${s.attendance.rate}%` : "—"}<div className="text-xs text-muted">{t("{n} absent", { n: s.attendance.absent })}</div></td>
            <td className="font-semibold">{s.average !== null ? `${s.average}%` : "—"}</td>
            <td>{s.flags.length ? s.flags.map((f: string) => <Chip key={f} tone="warn" className="mr-1 mb-1">{srv(f)}</Chip>) : <span className="text-xs text-muted">—</span>}</td>
            <td className="text-xs">{s.guardian_name ?? "—"}{s.guardian_email && <div className="text-muted">{s.guardian_email}</div>}</td>
          </tr>))}
      </tbody></table>
    </div>
  );
}

function Lessons({ k }: { k: any }) { const t = useT();
  const q = useQuery({ queryKey: ["lessons", k.id], queryFn: () => api.get(`/lessons?class_id=${k.id}`) });
  const [add, setAdd] = useState(false); const [book, setBook] = useState(false);
  return (
    <Section icon="calendar" tone="sky" title="Lessons" action={<span className="flex gap-2"><button className="btn btn-soft btn-sm" onClick={() => setAdd(true)}>{t("Plan one in detail")}</button><button className="btn btn-primary btn-sm" onClick={() => setBook(true)}><Icon name="book_lesson" size={14} />{t("Book lessons")}</button></span>}>
      <Query q={q}>{(ls: any[]) => ls.length === 0 ? <Empty compact icon="calendar" title="No lessons booked">{t("Book lessons at any day and time. They don't have to repeat.")}</Empty> : (
        <table className="tbl"><thead><tr><th>{t("When")}</th><th>{t("Lesson")}</th><th>{t("Topic")}</th><th>{t("Status")}</th><th>{t("Register")}</th></tr></thead><tbody>
          {ls.map((l) => <tr key={l.id} className={new Date(l.starts_at).toDateString() === new Date().toDateString() ? "bg-primary-soft" : ""}><td className="whitespace-nowrap">{fmtDateTime(l.starts_at)}</td><td><Link className="link font-semibold" to={`/teach/lessons/${l.id}`}>{l.title}</Link></td><td>{l.topic_title ?? "—"}</td><td><StatusChip s={l.status} /></td><td>{l.attendance_recorded_at ? <span className="text-success-ink"><Icon name="check" size={13} label="Register taken" /></span> : new Date(l.starts_at) < new Date() && l.status !== "cancelled" ? <span className="font-semibold text-warn">{t("Due")}</span> : ""}</td></tr>)}
        </tbody></table>)}</Query>
      {book && <BookLessons open onClose={() => setBook(false)} k={k} />}
      {add && <LessonModal open onClose={() => setAdd(false)} k={k} />}
    </Section>
  );
}

export function LessonModal({ open, onClose, k, lesson }: { open: boolean; onClose: () => void; k: any; lesson?: any }) { const t = useT();
  const [f, setF] = useState<any>(() => lesson ? { title: lesson.title, topic_id: lesson.topic_id ?? "", starts_at: isoLocalInput(new Date(lesson.starts_at)), duration_min: Math.round((+new Date(lesson.ends_at) - +new Date(lesson.starts_at)) / 60000), room: lesson.room ?? "", link_url: lesson.link_url ?? "", objectives: lesson.objectives ?? "", slides: lesson.slides ?? [] }
    : { title: "", topic_id: "", starts_at: isoLocalInput(new Date(Date.now() + 864e5)), duration_min: k.duration_min, room: k.room ?? "", link_url: k.link_url ?? "", objectives: "", slides: [] });
  const [clash, setClash] = useState<any[] | null>(null);
  const qc = useQueryClient(); const toast = useToast();
  const save = async (force = false) => {
    const body = { ...f, topic_id: f.topic_id || null, room: f.room.trim() || null, link_url: f.link_url.trim() || null, starts_at: new Date(f.starts_at).toISOString(), duration_min: Number(f.duration_min), slides: cleanSlides(f.slides), force };
    try {
      if (lesson) await api.patch(`/lessons/${lesson.id}`, body); else await api.post(`/classes/${k.id}/lessons`, body);
      toast.ok(lesson ? "Lesson updated. Students were notified of any time change." : "Lesson added."); setClash(null); onClose();
      qc.invalidateQueries({ queryKey: ["lessons"] }); qc.invalidateQueries({ queryKey: ["lesson"] }); qc.invalidateQueries({ queryKey: ["calendar"] });
    } catch (e: any) { if (e.status === 409 && e.details?.conflicts) setClash(e.details.conflicts); else toast.err(e); }
  };
  return (
    <Modal open={open} onClose={onClose} title={lesson ? "Edit lesson" : "Add a lesson"} footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button>{clash ? <button className="btn btn-danger" onClick={() => save(true)}>{t("Save anyway")}</button> : <button className="btn btn-primary" disabled={!f.title || !!linkProblem(f.link_url) || slidesProblem(f.slides)} onClick={() => save()}>{t("Save")}</button>}</>}>
      <div className="space-y-3">
        <Field label="Title"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Starts"><input className="input" type="datetime-local" value={f.starts_at} onChange={(e) => { setClash(null); setF({ ...f, starts_at: e.target.value }); }} /></Field>
          <Field label="Minutes"><input className="input" type="number" value={f.duration_min} onChange={(e) => { setClash(null); setF({ ...f, duration_min: e.target.value }); }} /></Field>
          <Field label="Location"><input className="input" maxLength={120} value={f.room} onChange={(e) => { setClash(null); setF({ ...f, room: e.target.value }); }} /></Field>
          <Field label="Topic"><select className="input" value={f.topic_id} onChange={(e) => setF({ ...f, topic_id: e.target.value })}><option value="">—</option>{(k.topics ?? []).map((tp: any) => <option key={tp.id} value={tp.id}>{tp.title}</option>)}</select></Field>
        </div>
        <SlideFields slides={f.slides} objectives={f.objectives} onChange={(p) => setF({ ...f, ...p })} />
        <Field label="Link (optional)" hint="Meeting or class page, e.g. a Zoom or Teams link." error={linkProblem(f.link_url)}><input className="input" type="url" inputMode="url" placeholder={t("https://")} maxLength={500} value={f.link_url} onChange={(e) => setF({ ...f, link_url: e.target.value })} /></Field>
        <Field label="Objectives"><textarea className="input" value={f.objectives} onChange={(e) => setF({ ...f, objectives: e.target.value })} /></Field>
        {clash && <div className="pxc bg-danger-soft p-3 text-sm"><b>{t("This clashes with:")}</b><ul className="list-disc pl-5">{clash.map((c: any, i: number) => <li key={i}>{String(c)}</li>)}</ul></div>}
      </div>
    </Modal>
  );
}

function Register({ k }: { k: any }) { const t = useT();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const q = useQuery({ queryKey: ["register", k.id, month], queryFn: () => api.get(`/classes/${k.id}/register?month=${month}`) });
  const sym: Record<string, string> = { present: "P", absent: "A", late: "L", excused: "E" };
  const tone: Record<string, string> = { present: "bg-sage-soft text-sage-ink", absent: "bg-pink-soft text-danger-ink", late: "bg-peach-soft text-warn-ink", excused: "bg-sky-soft text-sky-ink" };
  return (
    <Section action={<input type="month" className="input w-44" value={month} onChange={(e) => setMonth(e.target.value)} />}>
      <Query q={q}>{(r: any) => r.lessons.length === 0 ? <Empty title="No lessons this month" /> : (
        <div className="overflow-x-auto"><table className="tbl tbl-wide"><thead><tr><th>{t("Student")}</th>{r.lessons.map((l: any) => <th key={l.id} className="text-center"><Link to={`/teach/lessons/${l.id}`} className="link">{fmtDate(l.starts_at)}</Link></th>)}</tr></thead><tbody>
          {r.students.map((s: any) => <tr key={s.id}><td className="font-semibold">{s.name}</td>{r.lessons.map((l: any) => { const m = r.marks.find((x: any) => x.lesson_id === l.id && x.student_id === s.id); return <td key={l.id} className="text-center">{m ? <span title={t(m.status)} aria-label={t(m.status)} className={`inline-grid h-6 w-6 place-items-center pxc font-display font-extrabold text-sm ${tone[m.status]}`}>{sym[m.status]}</span> : <span className="text-faint">{l.status === "cancelled" ? "—" : "·"}</span>}</td>; })}</tr>)}
        </tbody></table><p className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted">{Object.entries(sym).map(([k, v]) => <span key={k} className="inline-flex items-center gap-1"><span className={`inline-grid h-5 w-5 place-items-center pxc num text-xs ${tone[k]}`}>{v}</span>{k}</span>)}<span>{t("“·” not recorded")}</span></p></div>)}</Query>
    </Section>
  );
}

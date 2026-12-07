import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { fmtDate, fmtDateTime, isoLocalInput } from "../../lib/format";
import { linkProblem } from "../../components/Schedule";
import { Chip, COLOUR_BG, Cols, Confirm, Empty, Field, Icon, Modal, PageHeader, ProgressBar, Query, Section, StatusChip, Tabs, useToast } from "../../components/ui";


export function Classes() {
  const q = useQuery({ queryKey: ["classes"], queryFn: () => api.get("/classes") });
  return (
    <div>
      <PageHeader icon="users" tone="pink" title="Classes" sub="Your rosters, join codes and progress." />
      <Query q={q}>{(ks: any[]) => ks.length === 0 ? <Empty title="No classes yet" icon="users">An administrator assigns classes to teachers.</Empty> : (
        <Cols cols={{ xs: 1, md: 2, xl: 3 }} tour="cls-list">{ks.map((k) => (
          <Link key={k.id} to={`/teach/classes/${k.id}`} className="px-card lift block h-full p-4">
            <div className="mb-2 flex items-center gap-2"><i className={`h-3 w-3 ${COLOUR_BG[k.colour] ?? "bg-primary"}`} /><span className="text-xs font-semibold text-muted">{k.course_name}</span></div>
            <h3 className="font-semibold">{k.name}</h3>
            <p className="text-sm text-muted">{k.schedule ? `${k.schedule} · ` : ""}{k.duration_min} min{k.room ? ` · ${k.room}` : ""}</p>
            <div className="mt-3 flex items-center justify-between text-sm"><span><b>{k.students}</b> students</span><code className="pxc bg-sunken px-2 py-0.5 font-semibold">{k.join_code}</code></div>
          </Link>))}</Cols>)}</Query>

    </div>
  );
}

export function ClassDetail() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ["class", id], queryFn: () => api.get(`/classes/${id}`) });
  const [tab, setTab] = useState<"roster" | "lessons" | "register" | "progress">("roster");
  return (
    <Query q={q}>{(k: any) => (
      <div className="space-y-4">
        <PageHeader icon="users" tone="pink" back="/teach/classes" title={k.name} sub={<span className="flex flex-wrap items-center gap-x-2">{k.course_name} · {k.teacher_name}{k.room ? ` · ${k.room}` : ""}{k.schedule ? ` · ${k.schedule}` : ""}{k.link_url && <a className="link inline-flex items-center gap-1" href={k.link_url} target="_blank" rel="noopener noreferrer"><Icon name="link" size={12} />Class link</a>}</span>}
          actions={<><Link className="btn btn-primary" to={`/teach/assignments/new?course=${k.course_id}&class=${k.id}`}><Icon name="plus" size={14} /> Set work</Link><Link className="btn btn-soft" to={`/teach/gradebook/${k.id}`}><Icon name="chart" size={14} /> Gradebook</Link><JoinCode k={k} /></>} />
        <Tabs tabs={[["roster", `Students (${k.roster.length})`], ["lessons", "Lessons"], ["register", "Register"], ["progress", "Topic progress"]]} value={tab} onChange={setTab} />
        {tab === "roster" && <Roster k={k} />}
        {tab === "lessons" && <Lessons k={k} />}
        {tab === "register" && <Register k={k} />}
        {tab === "progress" && (
          <Section>
            <ol className="space-y-3">{k.topics.map((t: any) => (
              <li key={t.id}><div className="flex flex-wrap items-center justify-between gap-2"><b>{t.title}</b><span className="flex items-center gap-2 text-xs"><StatusChip s={t.state === "covered" ? "completed" : t.state === "current" ? "in_progress" : "scheduled"} />{t.taught}/{t.lessons} lessons</span></div>
                <ProgressBar value={t.taught} max={Math.max(1, t.lessons)} tone={k.colour} />
                <div className="mt-1 text-xs text-muted">{k.roster.filter((s: any) => s.topics?.find((x: any) => x.id === t.id)?.student?.state === "catchup").map((s: any) => s.name).join(", ") || ""}{k.roster.some((s: any) => s.topics?.find((x: any) => x.id === t.id)?.student?.state === "catchup") ? " need to catch up" : ""}</div></li>))}</ol>
          </Section>
        )}
      </div>
    )}</Query>
  );
}

function JoinCode({ k }: { k: any }) {
  const t = useToast(); const qc = useQueryClient(); const [ask, setAsk] = useState(false);
  const regen = async () => { try { await api.post(`/classes/${k.id}/join-code`); await qc.invalidateQueries({ queryKey: ["class", k.id] }); qc.invalidateQueries({ queryKey: ["classes"] }); setAsk(false); t.ok("New join code made. The old one no longer works."); } catch (e) { t.err(e); } };
  return <span className="chip bg-sunken border border-edge text-sm">Join code <code className="font-semibold">{k.join_code}</code>
    <button className="link text-xs" aria-label={`Copy join code ${k.join_code}`} onClick={() => { navigator.clipboard?.writeText(k.join_code); t.ok("Copied."); }}>Copy</button>
    <button className="link text-xs" aria-label="Make a new join code" onClick={() => setAsk(true)}>New code</button>
    <Confirm open={ask} title="Replace the join code?" confirmLabel="Make new code" onClose={() => setAsk(false)} onConfirm={regen}>Students who haven't joined yet will need the new code. <b>{k.join_code}</b> will stop working. Students already in the class aren't affected.</Confirm></span>;
}

function Roster({ k }: { k: any }) {
  if (!k.roster.length) return <Empty title="No students yet" icon="users">Share the join code <b>{k.join_code}</b> with your students.</Empty>;
  return (
    <div className="card overflow-x-auto">
      <table className="tbl"><thead><tr><th>Student</th><th>Year</th><th>Attendance</th><th>Average</th><th>Flags</th><th>Guardian</th></tr></thead><tbody>
        {k.roster.map((s: any) => (
          <tr key={s.id}>
            <td><Link className="link font-semibold" to={`/teach/students/${s.id}`}>{s.name}</Link><div className="text-xs text-muted">{s.email}</div></td>
            <td>{s.year_level ?? "—"}</td>
            <td>{s.attendance.total ? `${s.attendance.rate}%` : "—"}<div className="text-xs text-muted">{s.attendance.absent} absent</div></td>
            <td className="font-semibold">{s.average !== null ? `${s.average}%` : "—"}</td>
            <td>{s.flags.length ? s.flags.map((f: string) => <Chip key={f} tone="warn" className="mr-1 mb-1">{f}</Chip>) : <span className="text-xs text-muted">—</span>}</td>
            <td className="text-xs">{s.guardian_name ?? "—"}{s.guardian_email && <div className="text-muted">{s.guardian_email}</div>}</td>
          </tr>))}
      </tbody></table>
    </div>
  );
}

function Lessons({ k }: { k: any }) {
  const q = useQuery({ queryKey: ["lessons", k.id], queryFn: () => api.get(`/lessons?class_id=${k.id}`) });
  const [add, setAdd] = useState(false);
  return (
    <Section action={<button className="btn btn-primary btn-sm" onClick={() => setAdd(true)}><Icon name="plus" size={12} /> Add lesson</button>}>
      <Query q={q}>{(ls: any[]) => ls.length === 0 ? <Empty title="No lessons scheduled" /> : (
        <table className="tbl"><thead><tr><th>When</th><th>Lesson</th><th>Topic</th><th>Status</th><th>Register</th></tr></thead><tbody>
          {ls.map((l) => <tr key={l.id} className={new Date(l.starts_at).toDateString() === new Date().toDateString() ? "bg-primary-soft" : ""}><td className="whitespace-nowrap">{fmtDateTime(l.starts_at)}</td><td><Link className="link font-semibold" to={`/teach/lessons/${l.id}`}>{l.title}</Link></td><td>{l.topic_title ?? "—"}</td><td><StatusChip s={l.status} /></td><td>{l.attendance_recorded_at ? <span className="text-success-ink"><Icon name="check" size={13} label="Register taken" /></span> : new Date(l.starts_at) < new Date() && l.status !== "cancelled" ? <span className="font-semibold text-warn">Due</span> : ""}</td></tr>)}
        </tbody></table>)}</Query>
      <LessonModal open={add} onClose={() => setAdd(false)} k={k} />
    </Section>
  );
}

export function LessonModal({ open, onClose, k, lesson }: { open: boolean; onClose: () => void; k: any; lesson?: any }) {
  const [f, setF] = useState<any>(() => lesson ? { title: lesson.title, topic_id: lesson.topic_id ?? "", starts_at: isoLocalInput(new Date(lesson.starts_at)), duration_min: Math.round((+new Date(lesson.ends_at) - +new Date(lesson.starts_at)) / 60000), room: lesson.room ?? "", link_url: lesson.link_url ?? "", objectives: lesson.objectives ?? "" }
    : { title: "", topic_id: "", starts_at: isoLocalInput(new Date(Date.now() + 864e5)), duration_min: k.duration_min, room: k.room ?? "", link_url: k.link_url ?? "", objectives: "" });
  const [clash, setClash] = useState<any[] | null>(null);
  const qc = useQueryClient(); const t = useToast();
  const save = async (force = false) => {
    const body = { ...f, topic_id: f.topic_id || null, room: f.room.trim() || null, link_url: f.link_url.trim() || null, starts_at: new Date(f.starts_at).toISOString(), duration_min: Number(f.duration_min), force };
    try {
      if (lesson) await api.patch(`/lessons/${lesson.id}`, body); else await api.post(`/classes/${k.id}/lessons`, body);
      t.ok(lesson ? "Lesson updated. Students were notified of any time change." : "Lesson added."); setClash(null); onClose();
      qc.invalidateQueries({ queryKey: ["lessons"] }); qc.invalidateQueries({ queryKey: ["lesson"] }); qc.invalidateQueries({ queryKey: ["calendar"] });
    } catch (e: any) { if (e.status === 409 && e.details?.conflicts) setClash(e.details.conflicts); else t.err(e); }
  };
  return (
    <Modal open={open} onClose={onClose} title={lesson ? "Edit lesson" : "Add a lesson"} footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button>{clash ? <button className="btn btn-danger" onClick={() => save(true)}>Save anyway</button> : <button className="btn btn-primary" disabled={!f.title || !!linkProblem(f.link_url)} onClick={() => save()}>Save</button>}</>}>
      <div className="space-y-3">
        <Field label="Title"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Starts"><input className="input" type="datetime-local" value={f.starts_at} onChange={(e) => { setClash(null); setF({ ...f, starts_at: e.target.value }); }} /></Field>
          <Field label="Minutes"><input className="input" type="number" value={f.duration_min} onChange={(e) => { setClash(null); setF({ ...f, duration_min: e.target.value }); }} /></Field>
          <Field label="Location"><input className="input" maxLength={120} value={f.room} onChange={(e) => { setClash(null); setF({ ...f, room: e.target.value }); }} /></Field>
          <Field label="Topic"><select className="input" value={f.topic_id} onChange={(e) => setF({ ...f, topic_id: e.target.value })}><option value="">—</option>{(k.topics ?? []).map((tp: any) => <option key={tp.id} value={tp.id}>{tp.title}</option>)}</select></Field>
        </div>
        <Field label="Link (optional)" hint="Meeting or class page, e.g. a Zoom or Teams link." error={linkProblem(f.link_url)}><input className="input" type="url" inputMode="url" placeholder="https://" maxLength={500} value={f.link_url} onChange={(e) => setF({ ...f, link_url: e.target.value })} /></Field>
        <Field label="Objectives"><textarea className="input" value={f.objectives} onChange={(e) => setF({ ...f, objectives: e.target.value })} /></Field>
        {clash && <div className="pxc bg-danger-soft p-3 text-sm"><b>This clashes with:</b><ul className="list-disc pl-5">{clash.map((c: any, i: number) => <li key={i}>{String(c)}</li>)}</ul></div>}
      </div>
    </Modal>
  );
}

function Register({ k }: { k: any }) {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const q = useQuery({ queryKey: ["register", k.id, month], queryFn: () => api.get(`/classes/${k.id}/register?month=${month}`) });
  const sym: Record<string, string> = { present: "P", absent: "A", late: "L", excused: "E" };
  const tone: Record<string, string> = { present: "bg-sage-soft text-sage-ink", absent: "bg-pink-soft text-danger-ink", late: "bg-peach-soft text-warn-ink", excused: "bg-sky-soft text-sky-ink" };
  return (
    <Section action={<input type="month" className="input w-44" value={month} onChange={(e) => setMonth(e.target.value)} />}>
      <Query q={q}>{(r: any) => r.lessons.length === 0 ? <Empty title="No lessons this month" /> : (
        <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Student</th>{r.lessons.map((l: any) => <th key={l.id} className="text-center"><Link to={`/teach/lessons/${l.id}`} className="link">{fmtDate(l.starts_at)}</Link></th>)}</tr></thead><tbody>
          {r.students.map((s: any) => <tr key={s.id}><td className="font-semibold">{s.name}</td>{r.lessons.map((l: any) => { const m = r.marks.find((x: any) => x.lesson_id === l.id && x.student_id === s.id); return <td key={l.id} className="text-center">{m ? <span title={m.status} aria-label={m.status} className={`inline-grid h-6 w-6 place-items-center pxc font-pixel text-sm ${tone[m.status]}`}>{sym[m.status]}</span> : <span className="text-faint">{l.status === "cancelled" ? "—" : "·"}</span>}</td>; })}</tr>)}
        </tbody></table><p className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted">{Object.entries(sym).map(([k, v]) => <span key={k} className="inline-flex items-center gap-1"><span className={`inline-grid h-5 w-5 place-items-center pxc font-pixel text-xs ${tone[k]}`}>{v}</span>{k}</span>)}<span>“·” not recorded</span></p></div>)}</Query>
    </Section>
  );
}

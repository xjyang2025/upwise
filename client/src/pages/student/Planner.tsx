import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate, fmtDateTime, isoLocalInput } from "../../lib/format";
import { COLOUR_BG, Chip, Empty, Field, Icon, Modal, PageHeader, Query, Section, useToast } from "../../components/ui";

export default function Planner() {
  const q = useQuery({ queryKey: ["planner"], queryFn: () => api.get("/planner") });
  const sugg = useQuery({ queryKey: ["planner-suggestions"], queryFn: () => api.get("/planner/suggestions") });
  const courses = useQuery({ queryKey: ["courses"], queryFn: () => api.get("/courses") });
  const qc = useQueryClient(); const t = useToast();
  const [edit, setEdit] = useState<any>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["planner"] }); qc.invalidateQueries({ queryKey: ["planner-suggestions"] }); qc.invalidateQueries({ queryKey: ["calendar"] }); };
  const toggle = async (task: any) => {
    try { const r = await api.patch(`/planner/${task.id}`, { status: task.status === "done" ? "todo" : "done" }); if (r.reward) t.ok("Nice planning! Reward added."); refresh(); qc.invalidateQueries({ queryKey: ["me"] }); }
    catch (e) { t.err(e); }
  };
  const del = async (id: string) => { try { await api.del(`/planner/${id}`); refresh(); } catch (e) { t.err(e); } };
  const addSuggestion = async (s: any) => {
    try { await api.post("/planner", { title: s.title, kind: s.kind, assignment_id: s.assignment_id ?? null, course_id: s.course_id ?? null, due_date: s.due_date ?? null, duration_min: s.duration_min ?? 30 }); t.ok("Added to your plan."); refresh(); }
    catch (e) { t.err(e); }
  };
  return (
    <div className="space-y-4">
      <PageHeader title="Study planner" sub="Plan when you'll study. Planned sessions show on your calendar." actions={<button className="btn btn-primary" onClick={() => setEdit({ title: "", kind: "study", course_id: "", scheduled_at: isoLocalInput(new Date(Date.now() + 36e5)), duration_min: 30, notes: "" })}><Icon name="plus" size={14} /> Add a task</button>} />
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Section title="Your plan">
          <Query q={q}>{(tasks: any[]) => tasks.length === 0 ? <Empty title="Nothing planned yet" icon="calendar">Add a task, or pick a suggestion.</Empty> : (
            <ul className="space-y-2">{tasks.map((task) => (
              <li key={task.id} className={`flex items-start gap-3 rounded-[8px] border-2 border-edge p-3 ${task.status === "done" ? "opacity-60" : ""}`}>
                <input type="checkbox" className="mt-1 h-5 w-5" checked={task.status === "done"} onChange={() => toggle(task)} aria-label={`Mark ${task.title} ${task.status === "done" ? "not done" : "done"}`} />
                <div className="min-w-0 flex-1">
                  <div className={`font-extrabold ${task.status === "done" ? "line-through" : ""}`}>{task.title}</div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Chip>{task.kind}</Chip>{task.course_name && <span className="flex items-center gap-1"><i className={`h-2 w-2 rounded-full ${COLOUR_BG[task.colour] ?? "bg-primary"}`} />{task.course_name}</span>}
                    {task.scheduled_at && <span>{fmtDateTime(task.scheduled_at)} · {task.duration_min} min</span>}{task.due_date && <span>Due {fmtDate(task.due_date)}</span>}
                    {task.assignment_id && <Link to={`/homework/${task.assignment_id}`} className="link">Open homework</Link>}
                  </div>
                  {task.notes && <p className="mt-1 text-sm">{task.notes}</p>}
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => setEdit({ ...task, scheduled_at: task.scheduled_at ? isoLocalInput(new Date(task.scheduled_at)) : "", course_id: task.course_id ?? "" })} aria-label="Edit"><Icon name="edit" size={14} /></button>
                <button className="btn btn-ghost btn-sm" onClick={() => del(task.id)} aria-label="Delete"><Icon name="trash" size={14} /></button>
              </li>))}</ul>)}</Query>
        </Section>
        <Section title="Suggestions">
          <p className="mb-2 text-sm text-muted">Based on your deadlines, catch-up topics and mistake notebook.</p>
          <Query q={sugg}>{(list: any[]) => list.length === 0 ? <p className="text-sm text-muted">No suggestions right now.</p> : (
            <ul className="space-y-2">{list.map((s) => (
              <li key={s.key} className="flex items-center gap-2 rounded-[8px] bg-sunken p-2"><div className="min-w-0 flex-1"><div className="text-sm font-bold">{s.title}</div><div className="text-xs text-muted">{s.why}</div></div><button className="btn btn-soft btn-sm" onClick={() => addSuggestion(s)}>Add</button></li>))}</ul>)}</Query>
        </Section>
      </div>
      <TaskModal task={edit} courses={courses.data ?? []} onClose={() => setEdit(null)} onSaved={refresh} />
    </div>
  );
}

function TaskModal({ task, courses, onClose, onSaved }: { task: any; courses: any[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<any>(task);
  const t = useToast();
  React.useEffect(() => setF(task), [task]);
  if (!task || !f) return null;
  const save = async () => {
    const body = { title: f.title, kind: f.kind, notes: f.notes || null, course_id: f.course_id || null, scheduled_at: f.scheduled_at ? new Date(f.scheduled_at).toISOString() : null, duration_min: Number(f.duration_min) || null, due_date: f.due_date || null };
    try { if (task.id) await api.patch(`/planner/${task.id}`, body); else await api.post("/planner", body); onSaved(); onClose(); } catch (e) { t.err(e); }
  };
  return (
    <Modal open onClose={onClose} title={task.id ? "Edit task" : "New task"} footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!f.title?.trim()} onClick={save}>Save</button></>}>
      <div className="space-y-3">
        <Field label="What will you do?"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Revise completing the square" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type"><select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{["study", "revision", "homework", "goal"].map((k) => <option key={k}>{k}</option>)}</select></Field>
          <Field label="Course"><select className="input" value={f.course_id} onChange={(e) => setF({ ...f, course_id: e.target.value })}><option value="">—</option>{courses.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="When"><input className="input" type="datetime-local" value={f.scheduled_at ?? ""} onChange={(e) => setF({ ...f, scheduled_at: e.target.value })} /></Field>
          <Field label="Minutes"><input className="input" type="number" min={5} max={480} value={f.duration_min ?? 30} onChange={(e) => setF({ ...f, duration_min: e.target.value })} /></Field>
        </div>
        <Field label="Notes"><textarea className="input" value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

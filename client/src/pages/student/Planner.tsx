import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate, fmtDateTime, isoLocalInput } from "../../lib/format";
import { Chip, COLOUR_BG, Empty, Field, Icon, IconTile, Modal, PageHeader, ProgressBar, Query, useToast, Window } from "../../components/ui";
import { srv } from "../../lib/server-text";
import { useT } from "../../lib/i18n";
import { WeekBoard } from "../../components/CalendarKit";

export default function Planner() { const t = useT();
  const q = useQuery({ queryKey: ["planner"], queryFn: () => api.get("/planner") });
  const sugg = useQuery({ queryKey: ["planner-suggestions"], queryFn: () => api.get("/planner/suggestions") });
  const courses = useQuery({ queryKey: ["courses"], queryFn: () => api.get("/courses") });
  const qc = useQueryClient(); const toast = useToast();
  const [edit, setEdit] = useState<any>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["planner"] }); qc.invalidateQueries({ queryKey: ["planner-suggestions"] }); qc.invalidateQueries({ queryKey: ["calendar"] }); };
  const toggle = async (task: any) => {
    try { const r = await api.patch(`/planner/${task.id}`, { status: task.status === "done" ? "todo" : "done" }); if (r.reward) toast.ok("Nice planning! Reward added."); refresh(); qc.invalidateQueries({ queryKey: ["me"] }); }
    catch (e) { toast.err(e); }
  };
  const del = async (id: string) => { try { await api.del(`/planner/${id}`); refresh(); } catch (e) { toast.err(e); } };
  const addSuggestion = async (s: any) => {
    try { await api.post("/planner", { title: s.title, kind: s.kind, assignment_id: s.assignment_id ?? null, course_id: s.course_id ?? null, due_date: s.due_date ?? null, duration_min: s.duration_min ?? 30 }); toast.ok("Added to your plan."); refresh(); }
    catch (e) { toast.err(e); }
  };
  const doneN = (q.data ?? []).filter((x: any) => x.status === "done").length;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon="flag" tone="butter" sticker="clock" title="Study planner" sub="Plan when you'll study. Planned sessions show on your calendar." actions={<button data-tour="planner-add" className="btn btn-primary" onClick={() => setEdit({ title: "", kind: "study", course_id: "", scheduled_at: isoLocalInput(new Date(Date.now() + 36e5)), duration_min: 30, notes: "" })}><Icon name="plus" size={14} /> {t("Add a task")}</button>} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-5"><Window tour="planner-list" title="Your plan" icon="flag" bar="butter-soft" bodyClass="p-3 sm:p-4"
          actions={q.data?.length ? <span className="flex items-center gap-2 font-sans text-xs text-muted"><span className="w-20"><ProgressBar value={doneN} max={q.data.length} tone="success" label="Tasks done" /></span>{t("{n}/{total} done", { n: doneN, total: q.data.length })}</span> : null}>
          <Query q={q}>{(tasks: any[]) => tasks.length === 0 ? <Empty title="Nothing planned yet" icon="calendar">{t("Add a task, or pick a suggestion.")}</Empty> : (
            <ul className="space-y-2">{tasks.map((task) => (
              <li key={task.id} className={`row-item !items-start ${task.status === "done" ? "!bg-sage-soft/50" : ""}`}>
                <button type="button" role="checkbox" aria-checked={task.status === "done"} onClick={() => toggle(task)} aria-label={`Mark ${task.title} ${task.status === "done" ? "not done" : "done"}`}
                  className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center pxc transition ${task.status === "done" ? "bg-success text-primary-on" : "bg-surface hover:bg-sage-soft"}`} style={{ border: "1.5px solid rgb(var(--edge-strong) / .8)" }}>{task.status === "done" && <Icon name="check" size={13} />}</button>
                <div className="min-w-0 flex-1">
                  <div className={`font-semibold ${task.status === "done" ? "line-through text-muted" : ""}`}>{task.title}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Chip tone={({ study: "sky", revision: "lilac", homework: "peach", goal: "butter" } as Record<string, string>)[task.kind] ?? "muted"}><span className="capitalize">{t(task.kind)}</span></Chip>{task.course_name && <span className="flex items-center gap-1"><i className={`h-2 w-2 ${COLOUR_BG[task.colour] ?? "bg-primary"}`} />{task.course_name}</span>}
                    {task.scheduled_at && <span>{fmtDateTime(task.scheduled_at)} · {t("{n} min", { n: task.duration_min })}</span>}{task.due_date && <span>{t("Due")} {fmtDate(task.due_date)}</span>}
                    {task.assignment_id && <Link to={`/homework/${task.assignment_id}`} className="link">{t("Open homework")}</Link>}
                  </div>
                  {task.notes && <p className="mt-1 text-sm">{task.notes}</p>}
                </div>
                <button className="btn btn-ghost btn-sm btn-icon" onClick={() => setEdit({ ...task, scheduled_at: task.scheduled_at ? isoLocalInput(new Date(task.scheduled_at)) : "", course_id: task.course_id ?? "" })} aria-label={t("Edit")}><Icon name="edit" size={14} /></button>
                <button className="btn btn-ghost btn-sm btn-icon text-danger" onClick={() => del(task.id)} aria-label={t("Delete")}><Icon name="trash" size={14} /></button>
              </li>))}</ul>)}</Query>
        </Window><WeekBoard staff={false} /></div>
        <div><Window title="Suggestions" icon="sparkle" bar="lilac-soft" bodyClass="p-3 sm:p-4">
          <p className="mb-2 text-sm text-muted">{t("Based on your deadlines, catch-up topics and mistake notebook.")}</p>
          <Query q={sugg}>{(list: any[]) => list.length === 0 ? <p className="text-sm text-muted">{t("No suggestions right now.")}</p> : (
            <ul className="space-y-2">{list.slice(0, 6).map((s) => (
              <li key={s.key} className="card-flat flex items-center gap-2.5 p-2.5"><IconTile name="sparkle" tone="lilac" size={30} /><div className="min-w-0 flex-1"><div className="text-sm font-semibold">{srv(s.title)}</div><div className="text-sm text-muted">{srv(s.why)}</div></div><button className="btn btn-soft btn-sm" onClick={() => addSuggestion(s)}><Icon name="plus" size={12} />{t("Add")}</button></li>))}</ul>)}</Query>
        </Window></div>
      </div>
      <TaskModal
 task={edit} courses={courses.data ?? []} onClose={() => setEdit(null)} onSaved={refresh} />
    </div>
  );
}

function TaskModal({ task, courses, onClose, onSaved }: { task: any; courses: any[]; onClose: () => void; onSaved: () => void }) { const t = useT();
  const [f, setF] = useState<any>(task);
  const toast = useToast();
  React.useEffect(() => setF(task), [task]);
  if (!task || !f) return null;
  const save = async () => {
    const body = { title: f.title, kind: f.kind, notes: f.notes || null, course_id: f.course_id || null, scheduled_at: f.scheduled_at ? new Date(f.scheduled_at).toISOString() : null, duration_min: Number(f.duration_min) || null, due_date: f.due_date || null };
    try { if (task.id) await api.patch(`/planner/${task.id}`, body); else await api.post("/planner", body); onSaved(); onClose(); } catch (e) { toast.err(e); }
  };
  return (
    <Modal open onClose={onClose} title={task.id ? "Edit task" : "New task"} footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={!f.title?.trim()} onClick={save}>{t("Save")}</button></>}>
      <div className="space-y-3">
        <Field label="What will you do?"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={t("e.g. Revise completing the square")} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type"><select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{["study", "revision", "homework", "goal"].map((k) => <option key={k} value={k}>{t(k)}</option>)}</select></Field>
          <Field label="Course"><select className="input" value={f.course_id} onChange={(e) => setF({ ...f, course_id: e.target.value })}><option value="">—</option>{courses.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="When"><input className="input" type="datetime-local" value={f.scheduled_at ?? ""} onChange={(e) => setF({ ...f, scheduled_at: e.target.value })} /></Field>
          <Field label="Minutes"><input className="input" type="number" min={5} max={480} value={f.duration_min ?? 30} onChange={(e) => setF({ ...f, duration_min: e.target.value })} /></Field>
        </div>
        <Field label="Notes"><textarea className="input" value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

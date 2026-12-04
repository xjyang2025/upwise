import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { relTime } from "../../lib/format";
import { Chip, Empty, Field, Icon, Modal, PageHeader, Query, Tabs, useToast } from "../../components/ui";

export default function Mistakes() {
  const [filter, setFilter] = useState<"due" | "all" | "mastered">("due");
  const q = useQuery({ queryKey: ["mistakes", filter], queryFn: () => api.get(`/mistakes?filter=${filter}`) });
  const [review, setReview] = useState(false);
  const [adding, setAdding] = useState(false);
  return (
    <div>
      <PageHeader title="Mistake notebook" sub="Questions you got wrong come back for review at just the right time, until you've mastered them."
        actions={<><button className="btn btn-soft" onClick={() => setAdding(true)}><Icon name="plus" size={14} /> Add my own</button><button className="btn btn-primary" onClick={() => setReview(true)}><Icon name="replay" size={14} /> Review now</button></>} />
      <div className="mb-4"><Tabs tabs={[["due", "Due for review"], ["all", "All"], ["mastered", "Mastered"]]} value={filter} onChange={setFilter} /></div>
      <Query q={q}>{(list: any[]) => list.length === 0 ? <Empty title={filter === "due" ? "Nothing to review right now" : "No mistakes here"} icon="check">{filter === "due" ? "Come back later — cards return when they're due." : ""}</Empty> : (
        <ul className="grid gap-3 md:grid-cols-2">{list.map((m) => <MistakeCard key={m.id} m={m} />)}</ul>)}</Query>
      {review && <Review onClose={() => setReview(false)} />}
      <AddMistake open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}

function MistakeCard({ m }: { m: any }) {
  const [note, setNote] = useState(m.note ?? ""); const [editing, setEditing] = useState(false);
  const qc = useQueryClient(); const t = useToast();
  const save = async () => { try { await api.patch(`/mistakes/${m.id}`, { note: note || null }); setEditing(false); qc.invalidateQueries({ queryKey: ["mistakes"] }); } catch (e) { t.err(e); } };
  const del = async () => { try { await api.del(`/mistakes/${m.id}`); qc.invalidateQueries({ queryKey: ["mistakes"] }); } catch (e) { t.err(e); } };
  return (
    <li className="card p-3">
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs"><Chip tone="info">{m.course_name ?? "General"}</Chip>{m.topic_title && <Chip>{m.topic_title}</Chip>}<Chip>{m.source_type}</Chip>{m.mastered ? <Chip tone="success">Mastered</Chip> : <span className="text-muted">Next review {relTime(m.due_at)}</span>}</div>
      <p className="font-bold">{m.question}</p>
      {m.my_answer && <p className="text-sm text-danger">You wrote: {m.my_answer}</p>}
      {m.correct_answer && <p className="text-sm text-success">Answer: {m.correct_answer}</p>}
      {m.explanation && <p className="text-sm text-muted">{m.explanation}</p>}
      {m.teacher_feedback && <p className="text-sm"><b>Teacher:</b> {m.teacher_feedback}</p>}
      {editing ? <div className="mt-2 flex gap-2"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="My note: what to remember" /><button className="btn btn-primary btn-sm" onClick={save}>Save</button></div>
        : <div className="mt-2 flex items-center gap-2">{m.note && <p className="flex-1 rounded bg-butter/40 p-1.5 text-sm">📝 {m.note}</p>}<button className="link text-xs" onClick={() => setEditing(true)}>{m.note ? "Edit note" : "Add a note"}</button><button className="link ml-auto text-xs text-danger" onClick={del}>Remove</button></div>}
    </li>
  );
}

function Review({ onClose }: { onClose: () => void }) {
  const q = useQuery({ queryKey: ["mistakes", "due"], queryFn: () => api.get("/mistakes?filter=due"), staleTime: Infinity });
  const [i, setI] = useState(0); const [show, setShow] = useState(false); const [done, setDone] = useState(0);
  const qc = useQueryClient(); const t = useToast();
  const list: any[] = q.data ?? [];
  const cur = list[i];
  const grade = async (g: string) => {
    try { await api.post(`/mistakes/${cur.id}/review`, { grade: g }); setDone(done + 1); setShow(false); setI(i + 1); }
    catch (e) { t.err(e); }
  };
  const close = () => { qc.invalidateQueries({ queryKey: ["mistakes"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); onClose(); };
  return (
    <Modal open onClose={close} title="Review" wide>
      {q.isLoading ? <p>Loading…</p> : !cur ? (
        <div className="py-8 text-center"><p className="h2">{done ? `Reviewed ${done} card${done > 1 ? "s" : ""}!` : "Nothing due right now"}</p><p className="text-muted">Cards you found hard come back sooner.</p><button className="btn btn-primary mt-4" onClick={close}>Done</button></div>
      ) : (
        <div>
          <p className="mb-1 text-xs font-bold text-muted">{i + 1} of {list.length} · {cur.course_name}</p>
          <p className="text-lg font-black">{cur.question}</p>
          {!show ? <button className="btn btn-primary mt-4" onClick={() => setShow(true)}>Show answer</button> : (
            <div className="mt-3">
              <div className="rounded-[8px] bg-success-soft p-3"><b>{cur.correct_answer ?? "No answer recorded — check with your teacher."}</b>{cur.explanation && <p className="text-sm">{cur.explanation}</p>}{cur.note && <p className="text-sm">📝 {cur.note}</p>}</div>
              <p className="mt-3 text-sm font-bold">How well did you remember it?</p>
              <div className="mt-2 grid grid-cols-4 gap-2">{[["again", "Forgot", "btn-danger"], ["hard", "Hard", "btn-soft"], ["good", "Good", "btn-soft"], ["easy", "Easy", "btn-success"]].map(([g, l, c]) => <button key={g} className={`btn ${c}`} onClick={() => grade(g)}>{l}</button>)}</div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function AddMistake({ open, onClose }: { open: boolean; onClose: () => void }) {
  const courses = useQuery({ queryKey: ["courses"], queryFn: () => api.get("/courses"), enabled: open });
  const [f, setF] = useState({ question: "", my_answer: "", correct_answer: "", note: "", course_id: "" });
  const qc = useQueryClient(); const t = useToast();
  const save = async () => { try { await api.post("/mistakes", { ...f, course_id: f.course_id || null }); qc.invalidateQueries({ queryKey: ["mistakes"] }); setF({ question: "", my_answer: "", correct_answer: "", note: "", course_id: "" }); onClose(); t.ok("Added."); } catch (e) { t.err(e); } };
  return (
    <Modal open={open} onClose={onClose} title="Add a mistake to review" footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={f.question.trim().length < 2} onClick={save}>Add</button></>}>
      <div className="space-y-3">
        <Field label="Question"><textarea className="input" value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="What I wrote"><input className="input" value={f.my_answer} onChange={(e) => setF({ ...f, my_answer: e.target.value })} /></Field><Field label="Correct answer"><input className="input" value={f.correct_answer} onChange={(e) => setF({ ...f, correct_answer: e.target.value })} /></Field></div>
        <Field label="Course"><select className="input" value={f.course_id} onChange={(e) => setF({ ...f, course_id: e.target.value })}><option value="">—</option>{(courses.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Note to self"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

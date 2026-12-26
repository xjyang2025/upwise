import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { relTime } from "../../lib/format";
import { Chip, Cols, Empty, Field, Icon, Modal, PageHeader, ProgressBar, Query, Spinner, Tabs, useToast, Vignette, Window } from "../../components/ui";
import { useT } from "../../lib/i18n";

export default function Mistakes() { const t = useT();
  const [filter, setFilter] = useState<"due" | "all" | "mastered">("due");
  const q = useQuery({ queryKey: ["mistakes", filter], queryFn: () => api.get(`/mistakes?filter=${filter}`) });
  const [review, setReview] = useState(false);
  const [adding, setAdding] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon="target" tone="pink" sticker="checklist" title="Mistake notebook" sub="Questions you got wrong come back for review at just the right time, until you've mastered them."
        actions={<><button className="btn btn-soft" onClick={() => setAdding(true)}><Icon name="plus" size={14} /> {t("Add my own")}</button><button className="btn btn-primary" onClick={() => setReview(true)}><Icon name="replay" size={14} /> {t("Review now")}</button></>} />
      <Window tour="mist-list" title={filter === "due" ? "Due for review" : filter === "mastered" ? "Mastered" : "All mistakes"} icon="target" bar="pink-soft" fill  bodyClass="p-3 sm:p-4"
        actions={<div className="font-sans"><Tabs tabs={[["due", "Due for review"], ["all", "All"], ["mastered", "Mastered"]]} value={filter} onChange={setFilter} /></div>}>
        <Query q={q}>{(list: any[]) => list.length === 0 ? <Empty title={filter === "due" ? "Nothing to review right now" : "No mistakes here"} icon="check">{filter === "due" ? t("Come back later — cards return when they're due.") : filter === "mastered" ? t("Cards you remember easily a few times in a row move here.") : t("Wrong answers from homework and games are collected here automatically.")}</Empty> : (
          <Cols cols={{ xs: 1, md: 2, xxl: 3 }}>{list.map((m) => <MistakeCard key={m.id} m={m} />)}</Cols>)}</Query>
      </Window>
      {review && <Review onClose={() => setReview(false)} />}
      <AddMistake open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}

function MistakeCard({ m }: { m: any }) { const t = useT();
  const [note, setNote] = useState(m.note ?? ""); const [editing, setEditing] = useState(false);
  const qc = useQueryClient(); const toast = useToast();
  const save = async () => { try { await api.patch(`/mistakes/${m.id}`, { note: note || null }); setEditing(false); qc.invalidateQueries({ queryKey: ["mistakes"] }); } catch (e) { toast.err(e); } };
  const del = async () => { try { await api.del(`/mistakes/${m.id}`); qc.invalidateQueries({ queryKey: ["mistakes"] }); } catch (e) { toast.err(e); } };
  return (
    <article className="card h-full p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs"><Chip tone="sky">{m.course_name ?? t("General")}</Chip>{m.topic_title && <Chip>{m.topic_title}</Chip>}<Chip>{t(m.source_type)}</Chip>{m.mastered ? <Chip tone="success"><Icon name="star" size={11} />{t("Mastered")}</Chip> : <span className="inline-flex items-center gap-1 text-muted"><Icon name="clock" size={12} />{t("Review {when}", { when: relTime(m.due_at) })}</span>}</div>
      <p className="font-semibold leading-snug">{m.question}</p>
      <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
        {m.my_answer && <p className="pxc bg-danger-soft/70 px-2.5 py-1.5 text-sm"><span className="block text-xs font-semibold uppercase tracking-wide text-danger-ink">{t("You wrote")}</span>{m.my_answer}</p>}
        {m.tomorrow && <p className="pxc bg-info-soft px-2.5 py-1.5 text-sm">{t("The answer shows here tomorrow, or once you open the answers after the game.")}</p>}
        {m.correct_answer && <p className="pxc bg-success-soft px-2.5 py-1.5 text-sm"><span className="block text-xs font-semibold uppercase tracking-wide text-success-ink">{t("Answer")}</span>{m.correct_answer}</p>}
      </div>
      {m.explanation && <p className="mt-2 text-sm text-muted">{m.explanation}</p>}
      {m.teacher_feedback && <p className="text-sm"><b>{t("Teacher:")}</b> {m.teacher_feedback}</p>}
      {editing ? <div className="mt-2 flex gap-2"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("My note: what to remember")} /><button className="btn btn-primary btn-sm" onClick={save}>{t("Save")}</button></div>
        : <div className="mt-3 flex flex-wrap items-center gap-2">{m.note && <p className="flex flex-1 items-start gap-1.5 pxc bg-butter-soft p-2 text-sm"><span className="mt-0.5 text-butter-ink"><Icon name="pencil" size={13} label="My note" /></span>{m.note}</p>}<button className="link text-xs" onClick={() => setEditing(true)}>{m.note ? t("Edit note") : t("Add a note")}</button><button className="link ml-auto text-xs !text-danger-ink" onClick={del}>{t("Remove")}</button></div>}
    </article>
  );
}

function Review(
{ onClose }: { onClose: () => void }) { const t = useT();
  const q = useQuery({ queryKey: ["mistakes", "due"], queryFn: () => api.get("/mistakes?filter=due"), staleTime: Infinity });
  const [i, setI] = useState(0); const [show, setShow] = useState(false); const [done, setDone] = useState(0);
  const qc = useQueryClient(); const toast = useToast();
  const list: any[] = q.data ?? [];
  const cur = list[i];
  const grade = async (g: string) => {
    try { await api.post(`/mistakes/${cur.id}/review`, { grade: g }); setDone(done + 1); setShow(false); setI(i + 1); }
    catch (e) { toast.err(e); }
  };
  const close = () => { qc.invalidateQueries({ queryKey: ["mistakes"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); onClose(); };
  return (
    <Modal open onClose={close} title="Review" wide>
      {q.isLoading ? <Spinner /> : !cur ? (
        <div className="py-6 text-center"><Vignette seed="review-done" pick={2} size={96} /><p className="h2 mt-2">{done ? `Reviewed ${done} card${done > 1 ? "s" : ""}!` : t("Nothing due right now")}</p><p className="text-muted">{t("Cards you found hard come back sooner.")}</p><button className="btn btn-primary mt-4" onClick={close}>{t("Done")}</button></div>
      ) : (
        <div>
          <div className="mb-3 flex items-center gap-3"><span className="num text-sm text-muted whitespace-nowrap">{i + 1} / {list.length}</span><div className="flex-1"><ProgressBar value={i} max={list.length} tone="pink" label="Review progress" /></div><Chip tone="sky">{cur.course_name ?? t("General")}</Chip></div>
          <div className="card-flat p-5"><p className="text-lg font-medium leading-relaxed">{cur.question}</p></div>
          {!show ? <button className="btn btn-primary mt-4" onClick={() => setShow(true)}>{t("Show answer")}</button> : (
            <div className="mt-3">
              <div className="pxc bg-success-soft p-4 anim-rise"><b>{cur.correct_answer ?? (cur.tomorrow ? t("The answer shows here tomorrow, or once you open the answers after the game.") : t("No answer recorded. Check with your teacher."))}</b>{cur.explanation && <p className="text-sm">{cur.explanation}</p>}{cur.note && <p className="mt-1 flex items-center gap-1.5 text-sm"><Icon name="pencil" size={12} label="My note" />{cur.note}</p>}</div>
              <p className="mt-4 text-sm font-semibold">{t("How well did you remember it?")}</p>
              <div className="mt-2 grid grid-cols-4 gap-2">{[["again", "Forgot", "btn-danger"], ["hard", "Hard", "btn-soft"], ["good", "Good", "btn-soft"], ["easy", "Easy", "btn-success"]].map(([g, l, c]) => <button key={g} className={`btn ${c}`} onClick={() => grade(g)}>{l}</button>)}</div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function AddMistake({ open, onClose }: { open: boolean; onClose: () => void }) { const t = useT();
  const courses = useQuery({ queryKey: ["courses"], queryFn: () => api.get("/courses"), enabled: open });
  const [f, setF] = useState({ question: "", my_answer: "", correct_answer: "", note: "", course_id: "" });
  const qc = useQueryClient(); const toast = useToast();
  const save = async () => { try { await api.post("/mistakes", { ...f, course_id: f.course_id || null }); qc.invalidateQueries({ queryKey: ["mistakes"] }); setF({ question: "", my_answer: "", correct_answer: "", note: "", course_id: "" }); onClose(); toast.ok("Added."); } catch (e) { toast.err(e); } };
  return (
    <Modal open={open} onClose={onClose} title="Add a mistake to review" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={f.question.trim().length < 2} onClick={save}>{t("Add")}</button></>}>
      <div className="space-y-3">
        <Field label="Question"><textarea className="input" value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="What I wrote"><input className="input" value={f.my_answer} onChange={(e) => setF({ ...f, my_answer: e.target.value })} /></Field><Field label="Correct answer"><input className="input" value={f.correct_answer} onChange={(e) => setF({ ...f, correct_answer: e.target.value })} /></Field></div>
        <Field label="Course"><select className="input" value={f.course_id} onChange={(e) => setF({ ...f, course_id: e.target.value })}><option value="">—</option>{(courses.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Note to self"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

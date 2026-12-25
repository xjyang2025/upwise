import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDateTime, fmtTime } from "../../lib/format";
import { Avatar, Chip, Field, Icon, Modal, PageHeader, Query, Section, StatusChip, useToast } from "../../components/ui";
import { LessonModal } from "./Classes";
import { MoveRequest } from "../../components/Booking";
import { SlidesCard } from "../../components/Slides";
import { VideosCard } from "../../components/Videos";
import { useT } from "../../lib/i18n";

const STATUSES = ["present", "late", "absent", "excused"] as const;

export default function LessonDetail() { const t = useT();
  const { id } = useParams();
  const q = useQuery({ queryKey: ["lesson", id], queryFn: () => api.get(`/lessons/${id}`) });
  const cls = useQuery({ queryKey: ["class", q.data?.class_id], queryFn: () => api.get(`/classes/${q.data.class_id}`), enabled: !!q.data?.class_id });
  const [edit, setEdit] = useState(false); const [cancel, setCancel] = useState(false);
  return (
    <Query q={q}>{(l: any) => (
      <div className="space-y-4">
        <PageHeader back={`/teach/classes/${l.class_id}`} title={l.title} sub={<span className="flex flex-wrap items-center gap-2">{fmtDateTime(l.starts_at)}–{fmtTime(l.ends_at)} · {l.class_name}{l.room ? ` · ${l.room}` : ""} <StatusChip s={l.status} />{l.link_url && <a className="btn btn-soft btn-sm" href={l.link_url} target="_blank" rel="noopener noreferrer"><Icon name="link" size={12} /> {t("Join link")}</a>}{l.topic_title && <Chip>{l.topic_title}</Chip>}</span>}
          actions={l.can_manage && l.status !== "cancelled" && <><button className="btn btn-soft" onClick={() => setEdit(true)}><Icon name="edit" size={14} /> {t("Edit / move")}</button><button className="btn btn-ghost text-danger" onClick={() => setCancel(true)}>{t("Cancel lesson")}</button></>} />
        {l.status === "cancelled" && <div className="card flex flex-wrap items-center gap-2 bg-danger-soft p-3 font-semibold"><span className="flex-1">{t("Cancelled")}{l.cancel_reason ? `: ${l.cancel_reason}` : ""}</span>{l.can_manage && <RestoreButton id={l.id} />}</div>}
        {l.series_at && new Date(l.series_at).toDateString() !== new Date(l.starts_at).toDateString() && <div className="card bg-info-soft p-3 text-sm">{t("Moved from {when}. Other lessons are unchanged.", { when: fmtDateTime(l.series_at) })}</div>}
        {l.status === "scheduled" && l.requests?.map((r: any) => <MoveRequest key={r.id} r={r} />)}
        {(() => { const about = <>
            <Section icon="note" tone="butter" title="Plan">{l.objectives ? <p className="whitespace-pre-wrap text-sm">{l.objectives}</p> : <p className="text-sm text-muted">{t("No objectives written.")}</p>}{l.topic_objectives && <p className="mt-2 text-xs text-muted">{t("Topic objectives:")} {l.topic_objectives}</p>}</Section>
            <Section icon="folder" tone="sky" title="Materials" action={<Link className="link text-sm" to="/teach/materials">{t("Upload")}</Link>}>{l.materials.length ? <ul className="space-y-1 ">{l.materials.map((m: any) => <li key={m.id}><Link className="link" to={`/materials/${m.id}`}>{m.title}</Link></li>)}</ul> : <p className="text-sm text-muted">{t("None linked to this lesson.")}</p>}</Section>
            <Section icon="clipboard" tone="peach" title="Work set in this lesson" action={l.can_manage && cls.data && <Link className="btn btn-primary btn-sm" to={`/teach/assignments/new?course=${cls.data.course_id}&class=${l.class_id}&lesson=${l.id}${l.topic_id ? `&topic=${l.topic_id}` : ""}`}><Icon name="plus" size={12} /> {t("Set work")}</Link>}>{l.assignments.length ? <ul className="space-y-1 text-sm">{l.assignments.map((a: any) => <li key={a.id}><Link className="link" to={`/teach/assignments/${a.id}`}>{a.title}</Link></li>)}</ul> : <p className="text-sm text-muted">{t("None.")}</p>}</Section>
          </>;
          return l.status === "cancelled" ? <div className="grid items-start gap-5 md:grid-cols-2"><SlidesCard l={l} /><VideosCard l={l} />{about}</div> : <Attendance key={l.id} l={l} about={about} />; })()}
        {edit && cls.data && <LessonModal open onClose={() => setEdit(false)} k={cls.data} lesson={l} />}
        <CancelModal open={cancel} onClose={() => setCancel(false)} id={l.id} />
      </div>
    )}</Query>
  );
}

function RestoreButton({ id }: { id: string }) { const t = useT();
  const toast = useToast(); const qc = useQueryClient();
  const go = async () => { try { await api.patch(`/lessons/${id}`, { status: "scheduled" }); toast.ok("Lesson restored. Students have been told."); qc.invalidateQueries({ queryKey: ["lesson", id] }); } catch (e) { toast.err(e); } };
  return <button className="btn btn-soft btn-sm" onClick={go}><Icon name="replay" size={13} /> {t("Restore lesson")}</button>;
}

function CancelModal({ open, onClose, id }: { open: boolean; onClose: () => void; id: string }) { const t = useT();
  const [reason, setReason] = useState(""); const toast = useToast(); const qc = useQueryClient();
  const go = async () => { try { await api.patch(`/lessons/${id}`, { status: "cancelled", cancel_reason: reason || null }); toast.ok("Lesson cancelled. Students have been told."); qc.invalidateQueries({ queryKey: ["lesson", id] }); onClose(); } catch (e) { toast.err(e); } };
  return <Modal open={open} onClose={onClose} title="Cancel this lesson?" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Keep it")}</button><button className="btn btn-danger" onClick={go}>{t("Cancel lesson")}</button></>}><Field label="Reason (shown to students)"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field></Modal>;
}

/** Register and write-up together: who came, how it went, and what's next. */
function Attendance({ l, about }: { l: any; about: React.ReactNode }) { const t = useT();
  type Rec = { status: string; note: string; effort: number | null; went_well: string; next_step: string; private_note: string };
  const [rec, setRec] = useState<Record<string, Rec>>({}); const [recap, setRecap] = useState(l.recap ?? ""); const [notes, setNotes] = useState(l.notes ?? "");
  const [open, setOpen] = useState<string | null>(l.roster.length === 1 ? l.roster[0].id : null); const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false); const toast = useToast(); const qc = useQueryClient();
  useEffect(() => { if (dirty) return; setRec(Object.fromEntries(l.roster.map((s: any) => [s.id, { status: s.status ?? "", note: s.note ?? "", effort: s.effort === null || s.effort === undefined ? null : Number(s.effort), went_well: s.went_well ?? "", next_step: s.next_step ?? "", private_note: s.private_note ?? "" }]))); setRecap(l.recap ?? ""); setNotes(l.notes ?? ""); }, [l]); // eslint-disable-line react-hooks/exhaustive-deps
  const future = new Date(l.starts_at).getTime() - Date.now() > 30 * 60_000;
  const set = (id: string, p: Partial<Rec>) => { setDirty(true); setRec((r) => ({ ...r, [id]: { ...r[id], ...p } })); };
  const rest = () => { setDirty(true); setRec((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { ...v, status: v.status || "present" }]))); };
  const save = async () => {
    const records = Object.entries(rec).filter(([, v]) => v.status).map(([student_id, v]) => ({ student_id, status: v.status, note: v.note || null }));
    const said = Object.values(rec).some((v) => v.effort || v.went_well || v.next_step || v.private_note);
    if (!records.length && !said && !recap.trim() && !notes.trim()) return toast.err("Mark at least one student.");
    setBusy(true);
    try {
      if (records.length) await api.put(`/lessons/${l.id}/attendance`, { records });
      await api.put(`/lessons/${l.id}/writeup`, { recap, notes, students: Object.entries(rec).map(([student_id, v]) => ({ student_id, effort: v.effort, went_well: v.went_well, next_step: v.next_step, private_note: v.private_note })) });
      setDirty(false); toast.ok("Lesson saved."); for (const k of ["lesson", "teach-dashboard", "class", "lessons", "t-student"]) qc.invalidateQueries({ queryKey: [k] });
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const unmarked = Object.values(rec).filter((v) => !v.status).length;
  const TONE: Record<string, string> = { present: "bg-success text-primary-on", late: "bg-warn text-primary-on", absent: "bg-danger text-primary-on", excused: "bg-info text-primary-on" };
  // A long register gets everything else beside it; a short one gets the notes beside it and the rest in a row below.
  const long = l.roster.length > 3;
  return (
    <>
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
    <div className="min-w-0 space-y-5"><Section icon="clipboard" tone="sage" title="Register" action={<span className="flex items-center gap-2">{unmarked > 0 && l.roster.length > 1 && <button className="btn-quiet" onClick={rest}>{t("Mark the rest present")}</button>}{l.attendance_recorded_at ? <Chip tone="success">{t("Saved")}</Chip> : <Chip tone={future ? "muted" : "warn"}>{t("Not taken")}</Chip>}</span>}>
      {future && <p className="mb-2 text-sm text-muted">{t("This lesson hasn't started yet. You can still prepare the register.")}</p>}
      {!l.roster.length && <p className="text-muted">{t("No students in this class yet.")}</p>}
      <ul className="rows">{l.roster.map((s: any) => { const r = rec[s.id]; const on = open === s.id, has = !!(r?.effort || r?.went_well || r?.next_step || r?.private_note); return (
        <li key={s.id} className="!py-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><Avatar name={s.name} size={38} />
            <Link to={`/teach/students/${s.id}`} className="min-w-[7rem] flex-1 font-semibold hover:underline">{s.name}</Link>
            <div className="flex gap-0.5 rounded-xl bg-plum/[.07] p-0.5" role="radiogroup" aria-label={t("Attendance for {name}", { name: s.name })}>{STATUSES.map((st) => (
              <button key={st} role="radio" aria-checked={r?.status === st} onClick={() => set(s.id, { status: st })} className={`min-h-[2.25rem] rounded-[.65rem] px-2.5 text-sm font-semibold transition-colors ${r?.status === st ? TONE[st] : "text-muted hover:text-ink"}`}>{t(st[0].toUpperCase() + st.slice(1))}</button>))}</div>
            <button className={`btn btn-sm ${on || has ? "bg-primary-soft text-primary-ink" : "btn-ghost"}`} aria-expanded={on} onClick={() => setOpen(on ? null : s.id)}><Icon name={has ? "check" : "edit"} size={14} />{t("Feedback")}</button></div>
          {r?.status && r.status !== "present" && <input className="input mt-2 sm:ml-[3.1rem] sm:!w-[calc(100%-3.1rem)]" aria-label={t("Note about {name}'s attendance", { name: s.name })} placeholder={t("Reason or note")} value={r.note} onChange={(e) => set(s.id, { note: e.target.value })} />}
          {on && r && <div className="mt-3 space-y-3 rounded-xl bg-sunken p-4 sm:ml-[3.1rem]">
            <div className="flex flex-wrap items-center gap-3"><span className="text-sm font-semibold">{t("Effort")}</span><div role="radiogroup" aria-label={t("Effort")} className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} role="radio" aria-checked={r.effort === n} aria-label={t("{n} of 5", { n })} onClick={() => set(s.id, { effort: r.effort === n ? null : n })} className={`num grid h-9 w-9 place-items-center rounded-lg text-sm ${(r.effort ?? 0) >= n ? "bg-butter text-[#382D28]" : "bg-surface text-muted"}`}>{n}</button>)}</div></div>
            <div className="grid gap-3 sm:grid-cols-2"><Field label="Went well"><textarea className="input" rows={2} maxLength={600} value={r.went_well} onChange={(e) => set(s.id, { went_well: e.target.value })} /></Field><Field label="Next step"><textarea className="input" rows={2} maxLength={600} value={r.next_step} onChange={(e) => set(s.id, { next_step: e.target.value })} /></Field></div>
            <Field label="Private note" hint="Only you see this. It's never in reports."><input className="input" maxLength={1000} value={r.private_note} onChange={(e) => set(s.id, { private_note: e.target.value })} /></Field></div>}
        </li>); })}</ul>
    </Section>{!long && <VideosCard l={l} />}</div>
    <div className="space-y-5"><Section icon="pencil" tone="lilac" title="Lesson notes"><div className="grid gap-3 sm:max-lg:grid-cols-2"><Field label="What we covered" hint="Students see this, and it can go in reports."><textarea className="input" rows={3} maxLength={3000} value={recap} onChange={(e) => { setDirty(true); setRecap(e.target.value); }} /></Field><Field label="Private notes" hint="Only you see this."><textarea className="input" rows={3} maxLength={5000} value={notes} onChange={(e) => { setDirty(true); setNotes(e.target.value); }} /></Field></div></Section><SlidesCard l={l} />{long && <><VideosCard l={l} />{about}</>}</div>
    </div>
    {!long && <div className="grid gap-5 md:grid-cols-3">{about}</div>}
    <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface/95 px-4 py-3 shadow-pop backdrop-blur lg:bottom-4"><span className="text-sm text-muted" aria-live="polite">{dirty ? t("Unsaved changes") : unmarked ? t(unmarked === 1 ? "1 student not marked yet" : "{n} not marked yet", { n: unmarked }) : t("Everyone marked")}</span><button className="btn btn-primary" disabled={busy || (!dirty && !!l.attendance_recorded_at)} onClick={save}>{t("Save lesson")}</button></div>
    </>
  );
}

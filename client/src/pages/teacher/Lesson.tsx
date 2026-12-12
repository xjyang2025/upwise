import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDateTime, fmtTime } from "../../lib/format";
import { Chip, Field, Icon, Modal, PageHeader, Query, Section, StatusChip, useToast } from "../../components/ui";
import { LessonModal } from "./Classes";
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
        <PageHeader icon="calendar" tone="sky" back={`/teach/classes/${l.class_id}`} title={l.title} sub={<span className="flex flex-wrap items-center gap-2">{fmtDateTime(l.starts_at)}–{fmtTime(l.ends_at)} · {l.class_name}{l.room ? ` · ${l.room}` : ""} <StatusChip s={l.status} />{l.link_url && <a className="btn btn-soft btn-sm" href={l.link_url} target="_blank" rel="noopener noreferrer"><Icon name="link" size={12} /> {t("Join link")}</a>}{l.topic_title && <Chip>{l.topic_title}</Chip>}</span>}
          actions={l.can_manage && l.status !== "cancelled" && <><button className="btn btn-soft" onClick={() => setEdit(true)}><Icon name="edit" size={14} /> {t("Edit / move")}</button><button className="btn btn-ghost text-danger" onClick={() => setCancel(true)}>{t("Cancel lesson")}</button></>} />
        {l.status === "cancelled" && <div className="card flex flex-wrap items-center gap-2 bg-danger-soft p-3 font-semibold"><span className="flex-1">{t("Cancelled")}{l.cancel_reason ? `: ${l.cancel_reason}` : ""}</span>{l.can_manage && <RestoreButton id={l.id} />}</div>}
        {l.series_at && new Date(l.series_at).toDateString() !== new Date(l.starts_at).toDateString() && <div className="card bg-info-soft p-3 text-sm">{t("Moved from its usual time ({when}). Other weeks are unchanged.", { when: fmtDateTime(l.series_at) })}</div>}
        <div className="row g-4 items-start">
          <div className="col-lg-7">{l.status !== "cancelled" && <Attendance l={l} />}</div>
          <div className="col-lg-5"><div className="space-y-4">
            <Section title="Plan" icon="map" tone="sage">{l.objectives ? <p className="whitespace-pre-wrap text-sm">{l.objectives}</p> : <p className="text-sm text-muted">{t("No objectives written.")}</p>}{l.topic_objectives && <p className="mt-2 text-xs text-muted">{t("Topic objectives:")} {l.topic_objectives}</p>}</Section>
            <Section title="Materials" icon="book" tone="sky" action={<Link className="link text-sm" to="/teach/materials">{t("Upload")}</Link>}>{l.materials.length ? <ul className="space-y-1 text-sm">{l.materials.map((m: any) => <li key={m.id}><Link className="link" to={`/materials/${m.id}`}>{m.title}</Link></li>)}</ul> : <p className="text-sm text-muted">{t("None linked to this lesson.")}</p>}</Section>
            <Section title="Work set in this lesson" icon="note" tone="peach" action={l.can_manage && cls.data && <Link className="btn btn-primary btn-sm" to={`/teach/assignments/new?course=${cls.data.course_id}&class=${l.class_id}&lesson=${l.id}${l.topic_id ? `&topic=${l.topic_id}` : ""}`}><Icon name="plus" size={12} /> {t("Set work")}</Link>}>{l.assignments.length ? <ul className="space-y-1 text-sm">{l.assignments.map((a: any) => <li key={a.id}><Link className="link" to={`/teach/assignments/${a.id}`}>{a.title}</Link></li>)}</ul> : <p className="text-sm text-muted">{t("None.")}</p>}</Section>
          </div></div>
        </div>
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

function Attendance({ l }: { l: any }) { const t = useT();
  const [rec, setRec] = useState<Record<string, { status: string; note: string }>>({});
  const [busy, setBusy] = useState(false); const toast = useToast(); const qc = useQueryClient();
  useEffect(() => { setRec(Object.fromEntries(l.roster.map((s: any) => [s.id, { status: s.status ?? "", note: s.note ?? "" }]))); }, [l.id, l.attendance_recorded_at]);
  const future = new Date(l.starts_at).getTime() - Date.now() > 30 * 60_000;
  const all = (st: string) => setRec(Object.fromEntries(Object.entries(rec).map(([k, v]) => [k, { ...v, status: v.status || st }])));
  const save = async () => {
    const records = Object.entries(rec).filter(([, v]) => v.status).map(([student_id, v]) => ({ student_id, status: v.status, note: v.note || null }));
    if (!records.length) return toast.err("Mark at least one student.");
    setBusy(true);
    try { await api.put(`/lessons/${l.id}/attendance`, { records }); toast.ok("Register saved."); qc.invalidateQueries({ queryKey: ["lesson", l.id] }); qc.invalidateQueries({ queryKey: ["teach-dashboard"] }); }
    catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const unmarked = Object.values(rec).filter((v) => !v.status).length;
  return (
    <Section title="Register" icon="users" tone="pink" action={l.attendance_recorded_at ? <Chip tone="success">{t("Saved")}</Chip> : <Chip tone="warn">{t("Not taken")}</Chip>}>
      {future && <p className="mb-2 pxc bg-info-soft p-2 text-sm">{t("This lesson hasn't started yet — you can still prepare the register.")}</p>}
      <div className="mb-3 flex gap-2"><button className="btn btn-soft btn-sm" onClick={() => all("present")}>{t("Mark the rest present")}</button></div>
      <ul className="divide-y divide-edge/60">{l.roster.map((s: any) => (
        <li key={s.id} className="flex flex-wrap items-center gap-2 py-2">
          <span className="min-w-[140px] flex-1 font-semibold">{s.name}</span>
          <div className="flex gap-1" role="radiogroup" aria-label={t("Attendance for {name}", { name: s.name })}>{STATUSES.map((st) => (
            <button key={st} role="radio" aria-checked={rec[s.id]?.status === st} onClick={() => setRec({ ...rec, [s.id]: { ...rec[s.id], status: st } })}
              className={`pxc border-2 px-2 py-1 text-xs font-semibold capitalize ${rec[s.id]?.status === st ? st === "present" ? "border-success bg-success-soft" : st === "absent" ? "border-danger bg-danger-soft" : st === "late" ? "border-warn bg-warn-soft" : "border-info bg-info-soft" : "border-edge"}`}>{t(st)}</button>))}</div>
          {rec[s.id]?.status && rec[s.id].status !== "present" && <input className="input h-8 w-40 text-sm" placeholder={t("Note")} value={rec[s.id]?.note ?? ""} onChange={(e) => setRec({ ...rec, [s.id]: { ...rec[s.id], note: e.target.value } })} />}
        </li>))}</ul>
      <div className="mt-3 flex items-center justify-between"><span className="text-xs text-muted">{unmarked ? t("{n} not marked yet", { n: unmarked }) : t("Everyone marked")}</span><button className="btn btn-primary" disabled={busy} onClick={save}>{t("Save register")}</button></div>
    </Section>
  );
}

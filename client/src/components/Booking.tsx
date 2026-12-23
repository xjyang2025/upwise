// Flexible lesson times: book several at once, and agree a new time when someone can't make it.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { dateLocale, fmtDateTime, isoLocalInput } from "../lib/format";
import { useT } from "../lib/i18n";
import { linkProblem } from "./Schedule";
import { Avatar, Field, Icon, Modal, Notice, useToast } from "./ui";

export function useRefreshLessons() { const qc = useQueryClient(); return () => { for (const k of ["lesson", "lessons", "calendar", "timetable", "teach-dashboard", "dashboard", "classes", "class", "t-students", "t-student"]) qc.invalidateQueries({ queryKey: [k] }); }; }
const next = (iso: string, days: number) => { const d = new Date(iso); d.setDate(d.getDate() + days); return isoLocalInput(d); };
const soon = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(17, 0, 0, 0); return isoLocalInput(d); };
export function ClashList({ items }: { items: string[] }) { return <Notice tone="danger" title="These times clash"><ul className="mt-1 list-disc pl-5">{items.map((c, i) => <li key={i}>{c}</li>)}</ul></Notice>; }

/** Any number of lessons, each with its own day, time and length. */
export function BookLessons({ open, onClose, k }: { open: boolean; onClose: () => void; k: { id: string; name: string; duration_min: number; room?: string | null; link_url?: string | null } }) {
  const t = useT(); const toast = useToast(); const refresh = useRefreshLessons();
  const [slots, setSlots] = useState([{ at: soon(), min: k.duration_min }]); const [title, setTitle] = useState(""); const [room, setRoom] = useState(k.room ?? ""); const [link, setLink] = useState(k.link_url ?? "");
  const [clash, setClash] = useState<string[] | null>(null); const [busy, setBusy] = useState(false);
  const edit = (i: number, p: Partial<{ at: string; min: number }>) => { setClash(null); setSlots(slots.map((s, x) => (x === i ? { ...s, ...p } : s))); };
  const add = () => { const l = slots[slots.length - 1]; setSlots([...slots, { at: next(l.at, 7), min: l.min }]); };
  const save = async (force = false) => {
    setBusy(true);
    try {
      await api.post(`/classes/${k.id}/lessons/book`, { slots: slots.map((s) => ({ starts_at: new Date(s.at).toISOString(), duration_min: Number(s.min) })), title: title.trim() || undefined, room: room.trim() || null, link_url: link.trim() || null, force });
      toast.ok(slots.length === 1 ? "Lesson booked. The student has been told." : "Lessons booked. Students have been told."); refresh(); setSlots([{ at: soon(), min: k.duration_min }]); setClash(null); onClose();
    } catch (e: any) { if (e.status === 409 && e.details?.conflicts) setClash(e.details.conflicts); else toast.err(e); } finally { setBusy(false); }
  };
  const ok = slots.every((s) => s.at && Number(s.min) >= 10 && Number(s.min) <= 600) && !linkProblem(link);
  return (
    <Modal open={open} onClose={onClose} title={<>{t("Book lessons")} <span className="block text-sm font-normal text-muted">{k.name}</span></>} footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button>{clash ? <button className="btn btn-danger" disabled={busy} onClick={() => save(true)}>{t("Book anyway")}</button> : <button className="btn btn-primary" disabled={!ok || busy} onClick={() => save()}>{slots.length === 1 ? t("Book lesson") : t("Book {n} lessons", { n: slots.length })}</button>}</>}>
      <div className="space-y-4">
        <ul className="space-y-2">{slots.map((s, i) => (
          <li key={i} className="flex items-end gap-2 rounded-xl bg-sunken p-2.5">
            <label className="min-w-0 flex-1"><span className="mb-1 block text-sm text-muted">{s.at ? new Date(s.at).toLocaleDateString(dateLocale(), { weekday: "long" }) : t("Day and time")}</span><input type="datetime-local" className="input !px-2.5" aria-label={t("Lesson {n} starts", { n: i + 1 })} value={s.at} onChange={(e) => edit(i, { at: e.target.value })} /></label>
            <label className="w-24 shrink-0"><span className="mb-1 block text-sm text-muted">{t("Minutes")}</span><input type="number" min={10} max={600} step={5} className="input !px-2.5" value={s.min} onChange={(e) => edit(i, { min: Number(e.target.value) })} /></label>
            <button type="button" className="btn btn-ghost btn-icon shrink-0 max-sm:!w-9" disabled={slots.length === 1} aria-label={t("Remove this lesson")} onClick={() => { setClash(null); setSlots(slots.filter((_, x) => x !== i)); }}><Icon name="close" size={15} /></button>
          </li>))}</ul>
        <button type="button" className="btn btn-soft btn-sm" disabled={slots.length >= 40} onClick={add}><Icon name="plus" size={14} />{t("Add another time")}</button>
        <details className="group"><summary className="link cursor-pointer list-none text-sm">{t("Title, place and link")}</summary><div className="mt-3 space-y-3"><Field label="Title (optional)" hint="Left empty, lessons are numbered for you."><input className="input" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></Field><Field label="Place"><input className="input" maxLength={120} value={room} onChange={(e) => { setClash(null); setRoom(e.target.value); }} /></Field><Field label="Video call link" error={linkProblem(link)}><input className="input" type="url" value={link} placeholder="https://" onChange={(e) => setLink(e.target.value)} /></Field></div></details>
        {clash && <ClashList items={clash} />}
      </div>
    </Modal>
  );
}

/** Student: "I can't make it", with up to three other times. */
export function AskToMove({ l, onDone, onBack }: { l: any; onDone: () => void; onBack: () => void }) {
  const t = useT(); const toast = useToast(); const refresh = useRefreshLessons();
  const [reason, setReason] = useState(""); const [opts, setOpts] = useState<string[]>([next(l.starts_at, 1)]); const [busy, setBusy] = useState(false);
  const past = opts.some((o) => o && new Date(o) < new Date());
  const send = async () => { setBusy(true); try { await api.post(`/lessons/${l.id}/reschedule`, { reason: reason.trim() || null, options: opts.filter(Boolean).map((o) => new Date(o).toISOString()) }); toast.ok("Sent. Your tutor will answer here."); refresh(); onDone(); } catch (e) { toast.err(e); } finally { setBusy(false); } };
  return (
    <div className="space-y-4">
      <Field label="What's up? (optional)"><input className="input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("e.g. School concert that evening")} /></Field>
      <div><span className="label">{t("Times that work for you")}</span><ul className="space-y-2">{opts.map((o, i) => <li key={i} className="flex gap-2"><input type="datetime-local" className="input" aria-label={t("Time {n}", { n: i + 1 })} value={o} onChange={(e) => setOpts(opts.map((x, k) => (k === i ? e.target.value : x)))} /><button type="button" className="btn btn-ghost btn-icon" aria-label={t("Remove")} onClick={() => setOpts(opts.filter((_, k) => k !== i))}><Icon name="close" size={15} /></button></li>)}</ul>
        {opts.length < 3 && <button type="button" className="btn-quiet mt-1.5" onClick={() => setOpts([...opts, next(opts[opts.length - 1] || l.starts_at, 1)])}><Icon name="plus" size={13} />{t("Suggest another time")}</button>}
        {past && <p className="mt-1 text-sm font-semibold text-danger-ink">{t("Suggest times in the future.")}</p>}</div>
      <p className="text-sm text-muted">{t("The lesson stays where it is until your tutor agrees.")}</p>
      <div className="flex justify-end gap-2"><button className="btn btn-ghost" onClick={onBack}>{t("Back")}</button><button className="btn btn-primary" disabled={busy || past} onClick={send}>{t("Ask to move")}</button></div>
    </div>
  );
}

/** Tutor: answer a student's request in one tap, or choose another time. */
export function MoveRequest({ r }: { r: { id: string; name: string; reason: string | null; options: string[] } }) {
  const t = useT(); const toast = useToast(); const refresh = useRefreshLessons();
  const [own, setOwn] = useState(""); const [mode, setMode] = useState<"" | "own" | "no">(""); const [reply, setReply] = useState(""); const [clash, setClash] = useState<{ at: string; items: string[] } | null>(null); const [busy, setBusy] = useState(false);
  const go = async (at: string | null, force = false) => {
    setBusy(true);
    try { await api.post(`/reschedule/${r.id}/decide`, { starts_at: at, reply: reply.trim() || null, force }); toast.ok(at ? "Lesson moved. Everyone in the class has been told." : "The student has been told."); refresh(); }
    catch (e: any) { if (e.status === 409 && e.details?.conflicts && at) setClash({ at, items: e.details.conflicts }); else toast.err(e); } finally { setBusy(false); }
  };
  return (
    <section className="panel !bg-butter-soft p-5" aria-label={t("Request to move this lesson")}>
      <div className="flex items-start gap-3"><Avatar name={r.name} size={40} /><div className="min-w-0"><p className="font-display text-lg font-extrabold leading-tight">{t("{name} asked to move this lesson", { name: r.name })}</p>{r.reason && <p className="mt-0.5">“{r.reason}”</p>}</div></div>
      <div className="mt-4 flex flex-wrap gap-2">{r.options.map((o) => <button key={o} className="btn btn-primary" disabled={busy || new Date(o) < new Date()} onClick={() => go(o)}><Icon name="check" size={15} />{fmtDateTime(o)}</button>)}
        <button className="btn btn-soft" onClick={() => setMode(mode === "own" ? "" : "own")}>{t("Another time")}</button><button className="btn btn-ghost" onClick={() => setMode(mode === "no" ? "" : "no")}>{t("Keep the time")}</button></div>
      {mode === "own" && <div className="mt-3 flex flex-wrap items-end gap-2"><Field label="New time"><input type="datetime-local" className="input" value={own} onChange={(e) => setOwn(e.target.value)} /></Field><button className="btn btn-primary" disabled={!own || busy} onClick={() => go(new Date(own).toISOString())}>{t("Move lesson")}</button></div>}
      {mode === "no" && <div className="mt-3 flex flex-wrap items-end gap-2"><div className="min-w-[14rem] flex-1"><Field label="Message to the student (optional)"><input className="input" maxLength={300} value={reply} onChange={(e) => setReply(e.target.value)} /></Field></div><button className="btn btn-primary" disabled={busy} onClick={() => go(null)}>{t("Keep the time")}</button></div>}
      {clash && <div className="mt-3 space-y-2"><ClashList items={clash.items} /><button className="btn btn-danger btn-sm" onClick={() => go(clash.at, true)}>{t("Move anyway")}</button></div>}
    </section>
  );
}

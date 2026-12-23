// Progress reports for parents: choose a student and dates, check the draft, put it in your own words, then send it.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate, relTime } from "../../lib/format";
import { useLang, useT, type Lang } from "../../lib/i18n";
import { Avatar, Chip, Confirm, Empty, Field, Icon, IconTile, Modal, Notice, PageHeader, Query, SearchBox, Section, Tabs, useToast } from "../../components/ui";
import { printSheet, ReportSheet, sheetToPdf, type ReportContent } from "../../components/ReportSheet";

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Ready-made periods; anything else is chosen by hand. */
export const PERIODS: [string, string, () => [string, string]][] = [
  ["month", "This month", () => { const n = new Date(); return [ymd(new Date(n.getFullYear(), n.getMonth(), 1)), ymd(n)]; }],
  ["last", "Last month", () => { const n = new Date(); return [ymd(new Date(n.getFullYear(), n.getMonth() - 1, 1)), ymd(new Date(n.getFullYear(), n.getMonth(), 0))]; }],
  ["quarter", "Last 3 months", () => { const n = new Date(); return [ymd(new Date(n.getFullYear(), n.getMonth() - 3, n.getDate() + 1)), ymd(n)]; }],
  ["half", "Last 6 months", () => { const n = new Date(); return [ymd(new Date(n.getFullYear(), n.getMonth() - 6, n.getDate() + 1)), ymd(n)]; }],
];
const day = (d: string) => fmtDate(`${d}T12:00:00`, { day: "numeric", month: "short", year: "numeric" });

export function NewReport({ open, onClose, student }: { open: boolean; onClose: () => void; student?: { id: string; name: string } }) {
  const { lang, t } = useLang(); const nav = useNavigate(); const toast = useToast();
  const people = useQuery({ queryKey: ["t-students"], queryFn: () => api.get<any[]>("/teach/students"), enabled: open });
  const [sid, setSid] = useState(student?.id ?? ""); const [period, setPeriod] = useState("month"); const [range, setRange] = useState<[string, string]>(() => PERIODS[0][2]());
  const [cls, setCls] = useState<string[] | null>(null); const [rl, setRl] = useState<Lang>(lang); const [busy, setBusy] = useState(false);
  useEffect(() => { if (student) setSid(student.id); }, [student?.id]);
  useEffect(() => setCls(null), [sid]);
  const s = people.data?.find((x) => x.id === sid), all: string[] = s?.classes.map((k: any) => k.id) ?? [], on = cls ?? all;
  const bad = range[0] && range[1] && range[1] < range[0] ? t("The end date is before the start date.") : null;
  const go = async () => {
    setBusy(true);
    try { const r = await api.post<{ id: string }>("/reports", { student_id: sid, from: range[0], to: range[1], lang: rl, ...(cls ? { class_ids: cls } : {}) }); onClose(); nav(`/teach/reports/${r.id}`); }
    catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="New progress report" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={!sid || !range[0] || !range[1] || !!bad || !on.length || busy} onClick={go}>{t(busy ? "Gathering the figures…" : "Make report")}</button></>}>
      <div className="space-y-4">
        <Field label="Student"><select className="input" value={sid} onChange={(e) => setSid(e.target.value)}><option value="">{t("Choose a student…")}</option>{(people.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        <div><span className="label">{t("Period")}</span>
          <div className="flex flex-wrap gap-1.5">{[...PERIODS.map(([k, l]) => [k, l]), ["custom", "Custom dates"]].map(([k, l]) => <button key={k} type="button" aria-pressed={period === k} onClick={() => { setPeriod(k); const p = PERIODS.find((x) => x[0] === k); if (p) setRange(p[2]()); }} className={`btn btn-sm ${period === k ? "bg-primary-soft text-primary-ink" : "btn-soft"}`}>{t(l)}</button>)}</div>
          <div className="mt-3 grid grid-cols-2 gap-3"><Field label="From"><input type="date" className="input" value={range[0]} onChange={(e) => { setPeriod("custom"); setRange([e.target.value, range[1]]); }} /></Field><Field label="To" error={bad}><input type="date" className="input" value={range[1]} onChange={(e) => { setPeriod("custom"); setRange([range[0], e.target.value]); }} /></Field></div></div>
        {s && s.classes.length > 1 && <div><span className="label">{t("Classes to include")}</span><div className="space-y-1">{s.classes.map((k: any) => <label key={k.id} className="flex min-h-[2.5rem] items-center gap-2.5"><input type="checkbox" checked={on.includes(k.id)} onChange={(e) => setCls(e.target.checked ? [...on, k.id] : on.filter((x) => x !== k.id))} />{k.name}</label>)}</div></div>}
        <div><span className="label">{t("Report language")}</span><Tabs tabs={[["en", "English"], ["zh", "简体中文"]]} value={rl} onChange={setRl} /></div>
      </div>
    </Modal>
  );
}

export function ReportRow({ r, showName = true }: { r: any; showName?: boolean }) { const t = useT();
  return <Link to={`/teach/reports/${r.id}`} className="row-item hover:bg-sunken">
    {showName ? <Avatar name={r.student_name} size={40} /> : <IconTile name="file" tone="sage" size={40} />}
    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{showName ? r.student_name : r.title}</span><span className="block text-sm text-muted">{day(r.period_from)} – {day(r.period_to)}</span></span>
    <span className="flex shrink-0 flex-col items-end gap-1 text-sm">{r.emailed_at ? <Chip tone="success">{t("Emailed")}</Chip> : r.shared ? <Chip tone="info">{t("Shared")}</Chip> : <Chip>{t("Draft")}</Chip>}
      <span className="text-muted">{r.views > 0 ? t(r.views === 1 ? "Opened once" : "Opened {n} times", { n: r.views }) : t("Edited {when}", { when: relTime(r.updated_at) })}</span></span>
  </Link>;
}
export function Reports() { const t = useT();
  const [sp, setSp] = useSearchParams(); const [open, setOpen] = useState(sp.get("new") === "1"); const [s, setS] = useState("");
  const q = useQuery({ queryKey: ["reports"], queryFn: () => api.get<any[]>("/reports") });
  const close = () => { setOpen(false); if (sp.get("new")) setSp({}, { replace: true }); };
  useEffect(() => { if (sp.get("new") === "1") setOpen(true); }, [sp]);
  return (
    <div className="space-y-4">
      <PageHeader title="Progress reports" sub="Attendance, homework, results and your own words, ready for parents." actions={<button className="btn btn-primary" onClick={() => setOpen(true)}><Icon name="plus" size={14} />{t("New report")}</button>} />
      <Query q={q}>{(rs) => !rs.length ? <Empty title="No reports yet" icon="file" action={<button className="btn btn-primary" onClick={() => setOpen(true)}>{t("Make the first one")}</button>}>{t("Choose a student and a period. Upwise gathers the figures and drafts the wording for you to check.")}</Empty> : (
        <Section icon="file" tone="sky" title="Your reports" action={rs.length > 6 && <SearchBox value={s} onChange={setS} label="Find a report" placeholder="Find a student…" />}>
          <ul className="rows">{rs.filter((r) => r.student_name.toLowerCase().includes(s.toLowerCase())).map((r) => <li key={r.id}><ReportRow r={r} /></li>)}</ul></Section>)}</Query>
      <NewReport open={open} onClose={close} />
    </div>
  );
}

const SECTIONS: [string, string][] = [["results", "Results"], ["topics", "Topics"], ["attendance", "Attendance"], ["homework", "Homework"], ["practice", "Own practice"], ["lessons", "Lesson notes"]];

function Lines({ label, hint, value, onChange }: { label: string; hint?: string; value: string[]; onChange: (v: string[]) => void }) { const t = useT();
  const items = value.length ? value : [];
  return <div><div className="flex items-center justify-between"><span className="label !mb-0">{t(label)}</span><button type="button" className="btn-quiet" onClick={() => onChange([...items, ""])}><Icon name="plus" size={13} />{t("Add")}</button></div>
    {!items.length && <p className="text-sm text-muted">{t(hint ?? "Nothing here, so this part is left out.")}</p>}
    <ul className="mt-1.5 space-y-2">{items.map((x, i) => <li key={i} className="flex items-start gap-1.5"><textarea rows={x.length > 48 ? 2 : 1} className="input !min-h-0 resize-y !py-2" aria-label={`${t(label)} ${i + 1}`} value={x} onChange={(e) => onChange(items.map((y, k) => (k === i ? e.target.value : y)))} /><button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={t("Remove")} onClick={() => onChange(items.filter((_, k) => k !== i))}><Icon name="close" size={14} /></button></li>)}</ul></div>;
}

export function ReportEditor() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ["report", id], queryFn: () => api.get<any>(`/reports/${id}`), refetchOnWindowFocus: false });
  return <Query q={q}>{(r) => <Editor key={r.id} r={r} />}</Query>;
}
function Editor({ r }: { r: any }) { const t = useT();
  const toast = useToast(); const qc = useQueryClient(); const nav = useNavigate();
  const [title, setTitle] = useState<string>(r.title); const [c, setC] = useState<ReportContent>(r.content);
  const [saved, setSaved] = useState<"saved" | "saving" | "failed">("saved"); const [view, setView] = useState<"edit" | "preview">("edit");
  const [share, setShare] = useState(false); const [dates, setDates] = useState(false); const [del, setDel] = useState(false); const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null), first = useRef(true), latest = useRef({ title, c }); latest.current = { title, c };
  const put = async () => { setSaved("saving"); try { await api.patch(`/reports/${r.id}`, { title: latest.current.title.trim() || r.title, content: latest.current.c }); setSaved("saved"); qc.invalidateQueries({ queryKey: ["reports"] }); return true; } catch (e) { setSaved("failed"); toast.err(e); return false; } };
  const timer = useRef<number>();
  useEffect(() => { if (first.current) { first.current = false; return; } setSaved("saving"); window.clearTimeout(timer.current); timer.current = window.setTimeout(put, 800); }, [title, c]); // eslint-disable-line react-hooks/exhaustive-deps
  // Leaving within that moment still keeps the last words typed.
  const pending = useRef(saved); pending.current = saved;
  useEffect(() => () => { if (pending.current === "saving") { window.clearTimeout(timer.current); void put(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const flush = async () => { window.clearTimeout(timer.current); return saved === "saved" || await put(); };
  const set = (p: Partial<ReportContent>) => setC((x) => ({ ...x, ...p }));
  const sheet = useMemo(() => ({ ...r, title, content: c }), [r, title, c]);
  const pdf = async () => { setBusy(true); try { await sheetToPdf(ref.current!, `${r.student_name} ${r.period_from} ${r.period_to}.pdf`); toast.ok("PDF saved to your downloads."); } catch { toast.err("The PDF couldn't be made. Try Print, then Save as PDF."); } finally { setBusy(false); } };
  const update = (v: any) => { qc.setQueryData(["report", r.id], (o: any) => ({ ...o, ...v })); qc.invalidateQueries({ queryKey: ["reports"] }); };
  return (
    <div className="space-y-4">
      <PageHeader back="/teach/reports" title={r.student_name} sub={<span className="flex flex-wrap items-center gap-x-3 gap-y-1">{day(r.period_from)} – {day(r.period_to)}<button className="link text-sm" onClick={() => setDates(true)}>{t("Change dates or language")}</button><span aria-live="polite" className={`text-sm ${saved === "failed" ? "text-danger-ink" : ""}`}>{t(saved === "saving" ? "Saving…" : saved === "failed" ? "Not saved" : "Saved")}</span></span>}
        actions={<><button className="btn btn-ghost btn-icon" aria-label={t("Delete report")} title={t("Delete report")} onClick={() => setDel(true)}><Icon name="trash" size={16} /></button><button className="btn btn-soft" onClick={printSheet}><Icon name="print" size={15} />{t("Print")}</button><button className="btn btn-soft" disabled={busy} onClick={pdf}><Icon name="download" size={15} />{t(busy ? "Preparing…" : "Download PDF")}</button><button className="btn btn-primary" onClick={() => setShare(true)}><Icon name="share" size={15} />{t("Send to parents")}</button></>} />
      <div className="xl:hidden"><Tabs tabs={[["edit", "Edit"], ["preview", "Preview"]]} value={view} onChange={setView} /></div>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(21rem,26rem)_minmax(0,1fr)]">
        <div className={`panel space-y-4 p-5 xl:side-pane ${view === "preview" ? "max-xl:hidden" : ""}`}>
          <Field label="Title"><input className="input" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Summary"><textarea className="input" rows={4} value={c.summary} onChange={(e) => set({ summary: e.target.value })} /></Field>
          <Lines label="Strengths" value={c.strengths} onChange={(strengths) => set({ strengths })} />
          <Lines label="To work on" value={c.improve} onChange={(improve) => set({ improve })} />
          <Lines label="Next steps" value={c.next_steps} onChange={(next_steps) => set({ next_steps })} />
          <Field label="Your note to the parents" hint="Optional. Signed with your name."><textarea className="input" rows={4} value={c.message} onChange={(e) => set({ message: e.target.value })} /></Field>
          <div><span className="label">{t("Show in this report")}</span><div className="grid grid-cols-2 gap-x-3">{SECTIONS.map(([k, l]) => <label key={k} className="flex min-h-[2.5rem] items-center gap-2.5 text-[0.9375rem]"><input type="checkbox" checked={!!c.show[k]} onChange={(e) => set({ show: { ...c.show, [k]: e.target.checked } })} />{t(l)}</label>)}</div></div>
          <p className="text-sm text-muted">{t("Drafted from this student's own records. Your private notes are never included.")}</p>
        </div>
        <div className={view === "edit" ? "max-xl:h-0 max-xl:overflow-hidden" : ""}><ReportSheet r={sheet} lang={r.lang} sheetRef={ref} /></div>
      </div>
      {share && <Share r={r} title={title} onClose={() => setShare(false)} flush={flush} update={update} />}
      {dates && <Dates r={r} onClose={() => setDates(false)} flush={flush} done={(v) => { first.current = true; setC(v.content); update(v); setDates(false); }} />}
      <Confirm open={del} title="Delete this report?" danger confirmLabel="Delete" onClose={() => setDel(false)} onConfirm={async () => { try { await api.del(`/reports/${r.id}`); qc.invalidateQueries({ queryKey: ["reports"] }); toast.ok("Report deleted."); nav("/teach/reports"); } catch (e) { toast.err(e); } }}>{t("Its link will stop working too. This can't be undone.")}</Confirm>
    </div>
  );
}

function Dates({ r, onClose, done, flush }: { r: any; onClose: () => void; done: (v: any) => void; flush: () => Promise<boolean> }) { const t = useT();
  const [f, setF] = useState({ from: r.period_from, to: r.period_to, lang: r.lang as Lang }); const [redraft, setRe] = useState(false); const [busy, setBusy] = useState(false); const toast = useToast();
  const go = async () => { setBusy(true); try { if (await flush()) { done(await api.post(`/reports/${r.id}/refresh`, { ...f, redraft })); toast.ok("Report updated."); } } catch (e) { toast.err(e); } finally { setBusy(false); } };
  return <Modal open onClose={onClose} title="Dates and language" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={busy || f.to < f.from} onClick={go}>{t("Update report")}</button></>}>
    <div className="space-y-4"><div className="grid grid-cols-2 gap-3"><Field label="From"><input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field><Field label="To"><input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field></div>
      <div><span className="label">{t("Report language")}</span><Tabs tabs={[["en", "English"], ["zh", "简体中文"]]} value={f.lang} onChange={(l) => { setF({ ...f, lang: l }); setRe(l !== r.lang || redraft); }} /></div>
      <label className="flex items-start gap-2.5"><input type="checkbox" className="mt-0.5" checked={redraft} onChange={(e) => setRe(e.target.checked)} /><span>{t("Write a new draft")}<span className="block text-sm text-muted">{t("Replaces the wording you have now. Leave this off to update the figures only.")}</span></span></label></div></Modal>;
}

function Share({ r, title, onClose, flush, update }: { r: any; title: string; onClose: () => void; flush: () => Promise<boolean>; update: (v: any) => void }) { const t = useT();
  const toast = useToast(); const [days, setDays] = useState("90"); const [busy, setBusy] = useState(false); const [stop, setStop] = useState(false);
  const [to, setTo] = useState<string>(r.guardian?.email ?? ""); const [msg, setMsg] = useState("");
  const url = r.share ? r.share.url ?? `${window.location.origin}${r.share.path}` : "";
  const run = async (f: () => Promise<any>, ok?: string) => { setBusy(true); try { if (!await flush()) return; update(await f()); if (ok) toast.ok(ok); } catch (e) { toast.err(e); } finally { setBusy(false); } };
  const text = `${title} · ${r.student_name}\n${url}`, phone = (r.guardian?.phone ?? "").replace(/[^\d]/g, "");
  return (
    <Modal open onClose={onClose} title="Send to parents" footer={<button className="btn btn-primary" onClick={onClose}>{t("Done")}</button>}>
      {!r.share ? <div className="space-y-4"><p>{t("Make a private link. Parents open it on any phone or computer, without an account.")}</p>
        <Field label="The link works for"><select className="input" value={days} onChange={(e) => setDays(e.target.value)}>{[["30", "30 days"], ["90", "90 days"], ["365", "1 year"]].map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select></Field>
        <button className="btn btn-primary w-full" disabled={busy} onClick={() => run(() => api.post(`/reports/${r.id}/share`, { days: Number(days) }))}><Icon name="link" size={15} />{t("Make the link")}</button></div>
      : <div className="space-y-5">
        <div><span className="label">{t("Private link")}</span><div className="flex gap-2"><input className="input" readOnly value={url} aria-label={t("Private link")} onFocus={(e) => e.target.select()} /><button className="btn btn-primary" onClick={async () => { try { await navigator.clipboard.writeText(url); toast.ok("Link copied."); } catch { toast.err("Select the link and copy it."); } }}><Icon name="copy" size={15} />{t("Copy")}</button></div>
          <p className="mt-1.5 text-sm text-muted">{r.share.until ? t("Works until {when}.", { when: fmtDate(r.share.until, { day: "numeric", month: "long", year: "numeric" }) }) : ""} {r.views ? t("Last opened {when}.", { when: relTime(r.last_viewed_at) }) : t("Not opened yet.")} {t("Changes you make here show on the link straight away.")}</p></div>
        <div className="flex flex-wrap gap-2">
          <a className="btn btn-soft" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`}><Icon name="chat" size={15} />WhatsApp</a>
          {typeof navigator.share === "function" && <button className="btn btn-soft" onClick={() => navigator.share({ title, url }).catch(() => undefined)}><Icon name="share" size={15} />{t("Share another way")}</button>}
          <a className="btn btn-soft" target="_blank" rel="noopener noreferrer" href={r.share.path}><Icon name="eye" size={15} />{t("See what parents see")}</a></div>
        <div className="border-t border-line pt-4">{r.email_ready ? <div className="space-y-3"><Field label="Email it to"><input type="email" className="input" value={to} onChange={(e) => setTo(e.target.value)} placeholder="parent@example.com" /></Field><Field label="Message (optional)"><textarea className="input" rows={2} value={msg} onChange={(e) => setMsg(e.target.value)} /></Field>
            <button className="btn btn-soft" disabled={busy || !/^\S+@\S+\.\S+$/.test(to)} onClick={() => run(() => api.post(`/reports/${r.id}/email`, { to, message: msg }), "Email sent.")}><Icon name="mail" size={15} />{t(r.emailed_at ? "Send again" : "Send email")}</button>{r.emailed_at && <p className="text-sm text-muted">{t("Sent to {email} {when}.", { email: r.emailed_to, when: relTime(r.emailed_at) })}</p>}</div>
          : <Notice tone="info" title="Email isn't set up on this site">{t("Copy the link into your own email or messaging app. An administrator can turn on email in the server settings.")}</Notice>}</div>
        <button className="link text-sm text-danger-ink" onClick={() => setStop(true)}>{t("Stop sharing")}</button>
        <Confirm open={stop} title="Stop sharing this report?" danger confirmLabel="Stop sharing" busy={busy} onClose={() => setStop(false)} onConfirm={() => { setStop(false); void run(() => api.del(`/reports/${r.id}/share`), "The link no longer works."); }}>{t("Anyone with the link will no longer be able to open it.")}</Confirm>
      </div>}
    </Modal>
  );
}

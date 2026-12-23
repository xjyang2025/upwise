// Everyone this tutor teaches, one-to-one or in a class, and adding new students.
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate, fmtDateTime } from "../../lib/format";
import { useT } from "../../lib/i18n";
import { Avatar, Chip, Empty, Field, Icon, Modal, PageHeader, Query, SearchBox, Tabs, useToast } from "../../components/ui";
import { BookLessons } from "../../components/Booking";

export default function Students() { const t = useT();
  const [sp, setSp] = useSearchParams(); const [open, setOpen] = useState(sp.get("new") === "1"); const [s, setS] = useState(""); const [f, setF] = useState<"all" | "solo" | "group">("all"); const [book, setBook] = useState<any>(null);
  const q = useQuery({ queryKey: ["t-students"], queryFn: () => api.get<any[]>("/teach/students") });
  const add = <button className="btn btn-primary" onClick={() => setOpen(true)}><Icon name="adduser" size={15} />{t("Add student")}</button>;
  return (
    <div className="space-y-4">
      <PageHeader title="Students" sub="Everyone you teach, one-to-one or in a class." actions={add} />
      <Query q={q}>{(all) => { const rows = all.filter((x) => (f === "all" || x.classes.some((k: any) => k.format === f)) && x.name.toLowerCase().includes(s.toLowerCase()));
        return !all.length ? <Empty title="Add your first student" icon="users" action={add}>{t("Teach them one-to-one at times that change each week, or put them in a class.")}</Empty> : (
        <section className="panel overflow-hidden" data-tour="stu-list">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4"><Tabs tabs={[["all", t("All ({n})", { n: all.length })], ["solo", "One-to-one"], ["group", "In a class"]]} value={f} onChange={setF} /><SearchBox value={s} onChange={setS} label="Find a student" placeholder="Find a student…" /></div>
          {!rows.length ? <Empty compact title="No one matches" icon="search" /> : <>
          <div className="hidden overflow-x-auto md:block"><table className="tbl"><thead><tr><th className="!pl-5">{t("Student")}</th><th>{t("Taught in")}</th><th>{t("Next lesson")}</th><th className="text-right">{t("Average")}</th><th className="text-right">{t("Attendance")}</th><th>{t("Last report")}</th><th className="!pr-5"><span className="sr-only">{t("Actions")}</span></th></tr></thead><tbody>
            {rows.map((x) => { const solo = x.classes.find((k: any) => k.format === "solo"); return <tr key={x.id}>
              <td className="!pl-5"><Link to={`/teach/students/${x.id}`} className="group flex items-center gap-3"><Avatar name={x.name} size={38} /><span><span className="block font-semibold group-hover:underline">{x.name}</span>{x.year_level && <span className="block text-sm text-muted">{x.year_level}</span>}</span></Link></td>
              <td><span className="flex flex-wrap gap-1">{x.classes.map((k: any) => k.format === "solo" ? <Chip key={k.id} tone="peach">{t("One-to-one")}</Chip> : <Link key={k.id} to={`/teach/classes/${k.id}`}><Chip tone="sky">{k.name}</Chip></Link>)}</span></td>
              <td className="whitespace-nowrap">{x.next_lesson_at ? fmtDateTime(x.next_lesson_at) : <span className="text-muted">{t("Not booked")}</span>}</td>
              <td className="num text-right">{x.average === null ? "–" : `${x.average}%`}</td><td className="num text-right">{x.attendance === null ? "–" : `${x.attendance}%`}</td>
              <td className="whitespace-nowrap text-muted">{x.last_report_at ? fmtDate(x.last_report_at) : t("None yet")}</td>
              <td className="!pr-5 text-right"><span className="inline-flex gap-1">{solo && <button className="btn btn-ghost btn-sm" onClick={() => setBook(solo)}><Icon name="book_lesson" size={14} />{t("Book")}</button>}<Link className="btn btn-ghost btn-sm btn-icon" to={`/messages?to=${x.id}`} aria-label={t("Message {name}", { name: x.name })} title={t("Message")}><Icon name="chat" size={15} /></Link></span></td></tr>; })}</tbody></table></div>
          <ul className="rows px-3 pb-3 md:hidden">{rows.map((x) => <li key={x.id}><Link to={`/teach/students/${x.id}`} className="row-item !px-1"><Avatar name={x.name} size={42} /><span className="min-w-0 flex-1"><span className="block font-semibold">{x.name}</span><span className="block text-sm text-muted">{x.next_lesson_at ? fmtDateTime(x.next_lesson_at) : t("No lesson booked")}</span></span><span className="num text-lg">{x.average === null ? "–" : `${x.average}%`}</span></Link></li>)}</ul></>}
        </section>); }}</Query>
      {open && <AddStudent onClose={() => { setOpen(false); if (sp.get("new")) setSp({}, { replace: true }); }} classId={sp.get("class") ?? undefined} />}
      {book && <BookSolo id={book.id} onClose={() => setBook(null)} />}
    </div>
  );
}
export function BookSolo({ id, onClose }: { id: string; onClose: () => void }) {
  const k = useQuery({ queryKey: ["class", id], queryFn: () => api.get<any>(`/classes/${id}`) });
  return k.data ? <BookLessons open onClose={onClose} k={k.data} /> : null;
}

export function AddStudent({ onClose, classId }: { onClose: () => void; classId?: string }) { const t = useT();
  const toast = useToast(); const qc = useQueryClient();
  const classes = useQuery({ queryKey: ["classes"], queryFn: () => api.get<any[]>("/classes") });
  const groups = (classes.data ?? []).filter((k) => k.format !== "solo"), courses = [...new Map((classes.data ?? []).map((k) => [k.course_id, k.course_name])).entries()];
  const [f, setF] = useState({ name: "", email: "", year_level: "", guardian_name: "", guardian_email: "", guardian_phone: "" });
  const [how, setHow] = useState<"solo" | "group">(classId ? "group" : "solo"); const [cls, setCls] = useState(classId ?? ""); const [course, setCourse] = useState<string | null>(null); const [subject, setSubject] = useState(""); const [min, setMin] = useState(60);
  const [busy, setBusy] = useState(false); const [done, setDone] = useState<any>(null); const [book, setBook] = useState(false);
  const chosen = course ?? (courses[0]?.[0] || "new"), own = chosen === "new";
  const ready = f.name.trim().length > 1 && /^\S+@\S+\.\S+$/.test(f.email) && (how === "group" ? !!cls : !own || subject.trim().length > 1);
  const save = async () => {
    setBusy(true);
    try { setDone(await api.post("/teach/students", { ...f, ...(how === "group" ? { class_id: cls } : { solo: { ...(own ? { subject: subject.trim() } : { course_id: chosen }), duration_min: Number(min) } }) })); for (const k of ["t-students", "classes", "class", "teach-dashboard"]) qc.invalidateQueries({ queryKey: [k] }); }
    catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const inp = (k: keyof typeof f, p?: any) => <input className="input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...p} />;
  if (book && done) return <BookSolo id={done.class_id} onClose={onClose} />;
  if (done) { const text = `${window.location.origin}\n${t("Email")}: ${f.email}\n${t("Temporary password")}: ${done.temp_password}`;
    return <Modal open onClose={onClose} title="Student added" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Done")}</button>{how === "solo" && <button className="btn btn-primary" onClick={() => setBook(true)}><Icon name="book_lesson" size={15} />{t("Book lessons")}</button>}</>}>
      <p>{t("Give {name} these sign-in details. The password is shown only once, and they'll choose their own the first time they sign in.", { name: f.name })}</p>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl bg-sunken p-4"><dt className="text-muted">{t("Email")}</dt><dd className="break-all font-semibold">{f.email}</dd><dt className="text-muted">{t("Temporary password")}</dt><dd className="num select-all">{done.temp_password}</dd></dl>
      <button className="btn btn-soft mt-3" onClick={async () => { try { await navigator.clipboard.writeText(text); toast.ok("Copied."); } catch { toast.err("Select the details and copy them."); } }}><Icon name="copy" size={15} />{t("Copy details")}</button></Modal>; }
  return (
    <Modal open wide onClose={onClose} title="Add a student" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={!ready || busy} onClick={save}>{t("Add student")}</button></>}>
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_8rem]"><Field label="Name">{inp("name", { maxLength: 80, autoComplete: "off" })}</Field><Field label="Email" hint="They sign in with this.">{inp("email", { type: "email", autoComplete: "off" })}</Field><Field label="Year">{inp("year_level", { maxLength: 40, placeholder: t("e.g. Year 10") })}</Field></div>
        <div><span className="label">{t("How do you teach them?")}</span><div className="grid gap-2 sm:grid-cols-2">{([["solo", "One-to-one", "Book each lesson at whatever time suits."], ["group", "In a class", "They join lessons with other students."]] as const).map(([k, l, d]) => <button key={k} type="button" aria-pressed={how === k} onClick={() => setHow(k)} className={`card p-3.5 text-left ${how === k ? "is-sel" : ""}`}><b className="block">{t(l)}</b><span className="text-sm text-muted">{t(d)}</span></button>)}</div>
          <div className="mt-3">{how === "group" ? <Field label="Class"><select className="input" value={cls} onChange={(e) => setCls(e.target.value)}><option value="">{t("Choose a class…")}</option>{groups.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></Field>
            : <div className="grid gap-3 sm:grid-cols-[1fr_9rem]"><div className="space-y-2"><Field label="Subject"><select className="input" value={chosen} onChange={(e) => setCourse(e.target.value)}>{courses.map(([id, n]) => <option key={id} value={id}>{n}</option>)}<option value="new">{t("A new subject…")}</option></select></Field>{own && <input className="input" autoFocus={course === "new"} aria-label={t("New subject")} placeholder={t("e.g. Piano, Chinese, Physics")} maxLength={60} value={subject} onChange={(e) => setSubject(e.target.value)} />}</div><Field label="Usual length (min)"><input className="input" type="number" min={15} max={480} step={5} value={min} onChange={(e) => setMin(Number(e.target.value))} /></Field></div>}</div></div>
        <div><span className="label">{t("Parent or guardian")} <span className="font-normal text-muted">({t("optional, for sending reports")})</span></span><div className="grid gap-3 sm:grid-cols-3">{inp("guardian_name", { placeholder: t("Name"), "aria-label": t("Guardian's name") })}{inp("guardian_email", { type: "email", placeholder: t("Email"), "aria-label": t("Guardian's email") })}{inp("guardian_phone", { type: "tel", placeholder: t("Phone"), "aria-label": t("Guardian's phone") })}</div></div>
      </div>
    </Modal>
  );
}

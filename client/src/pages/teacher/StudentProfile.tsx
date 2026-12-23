// One student: how they're doing, what happened in lessons, and sending news home. Only this tutor's classes are shown.
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate, fmtDateTime, relTime } from "../../lib/format";
import { Avatar, Chip, COLOUR_BG, Empty, Field, Icon, Modal, PageHeader, Query, Section, Stat, StatusChip, Tabs, useToast } from "../../components/ui";
import { BarRows, TrendChart } from "../../components/Charts";
import { StudentPayments } from "./Payments";
import { NewReport, ReportRow } from "./Reports";
import { BookLessons } from "../../components/Booking";
import { useT } from "../../lib/i18n";
import { srv } from "../../lib/server-text";

export default function StudentProfile() { const t = useT();
  const { id } = useParams();
  const q = useQuery({ queryKey: ["t-student", id], queryFn: () => api.get(`/teach/students/${id}`) });
  const reports = useQuery({ queryKey: ["reports", id], queryFn: () => api.get<any[]>(`/reports?student_id=${id}`) });
  const [tab, setTab] = useState<"overview" | "lessons" | "work" | "reports">("overview"); const [rep, setRep] = useState(false); const [book, setBook] = useState<any>(null); const [edit, setEdit] = useState(false);
  return <Query q={q}>{(s: any) => {
    const now = new Date(), marks = s.submissions.filter((x: any) => x.status === "released" && x.score !== null && x.max_score > 0).reverse(), avg = marks.length ? Math.round(marks.reduce((a: number, x: any) => a + (x.score / x.max_score) * 100, 0) / marks.length) : null;
    const att = s.classes.reduce((a: any, k: any) => ({ on: a.on + k.attendance.present + k.attendance.late, total: a.total + k.attendance.total }), { on: 0, total: 0 });
    const next = [...s.lessons].reverse().find((l: any) => new Date(l.starts_at) > now), past = s.lessons.filter((l: any) => new Date(l.ends_at) < now), solo = s.classes.find((k: any) => k.format === "solo");
    const facts: [string, string, string][] = [["Average mark", avg === null ? "–" : `${avg}%`, marks.length ? t(marks.length === 1 ? "1 marked piece" : "{n} marked pieces", { n: marks.length }) : t("No marks yet")], ["Attendance", att.total ? `${Math.round((att.on / att.total) * 100)}%` : "–", t("{n} of {total} lessons", { n: att.on, total: att.total })], ["Learning streak", String(s.stats.streak ?? 0), t(s.stats.streak === 1 ? "day" : "days")], ["Mistakes mastered", `${s.mistakes?.mastered ?? 0}/${s.mistakes?.total ?? 0}`, t("in the mistake notebook")]];
    return (
    <div className="space-y-5">
      <PageHeader back="/teach/students" title={<span className="flex items-center gap-3"><Avatar name={s.name} size={52} />{s.name}</span>} sub={<span className="flex flex-wrap items-center gap-x-2 gap-y-1">{[s.year_level, ...s.classes.map((k: any) => (k.format === "solo" ? `${k.course_name}, ${t("one-to-one")}` : k.name))].filter(Boolean).join(" · ")}{s.status !== "active" && <Chip tone="warn">{t(s.status)}</Chip>}</span>}
        actions={<><Link className="btn btn-ghost" to={`/messages?to=${s.id}`}><Icon name="chat" size={15} />{t("Message")}</Link>{solo && <button className="btn btn-soft" onClick={() => setBook(solo)}><Icon name="book_lesson" size={15} />{t("Book lessons")}</button>}<button className="btn btn-primary" onClick={() => setRep(true)}><Icon name="file" size={15} />{t("Progress report")}</button></>} />
      <Tabs tabs={[["overview", "Overview"], ["lessons", "Lessons"], ["work", "Work"], ["reports", t("Reports ({n})", { n: reports.data?.length ?? 0 })]]} value={tab} onChange={setTab} />
      {tab === "overview" && <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">{facts.map(([l, v, n], i) => <Stat key={l} label={l} value={v} sub={n} icon={["chart", "check", "flame", "notebook"][i]} tone={["sage", "butter", "peach", "lilac"][i]} />)}</div>
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="space-y-5">
            <Section icon="trend" tone="sage" title="Marks over time">{marks.length > 1 ? <TrendChart label={t("Marks over time")} points={marks.map((x: any) => ({ label: x.title, value: Math.round((x.score / x.max_score) * 100), note: fmtDate(x.submitted_at), detail: `${x.score}/${x.max_score}` }))} /> : <Empty compact icon="chart" title="Not enough marks yet">{t("The chart starts after two marked pieces of work.")}</Empty>}</Section>
            {s.classes.map((k: any) => k.topics.length > 0 && <Section key={k.id} icon="book" tone="lilac" title={k.course_name} sub="Topics so far"><BarRows empty="No scores yet" rows={k.topics.map((x: any) => ({ id: x.id, label: x.title, value: x.student.mastery, tone: x.student.mastery !== null && x.student.mastery < 60 ? "danger" : x.student.state === "catchup" || (x.student.mastery ?? 100) < 70 ? "warn" : "primary", note: x.student.reasons.length ? x.student.reasons.map(srv).join(" · ") : undefined }))} /></Section>)}
          </div>
          <div className="space-y-5">
            <Section icon="calendar" tone="sky" title="Next lesson">{next ? <Link to={`/teach/lessons/${next.id}`} className="flex items-center gap-3 hover:underline"><i className={`h-10 w-1 rounded-full ${COLOUR_BG[next.colour] ?? "bg-primary"}`} /><span><b className="block">{fmtDateTime(next.starts_at)}</b><span className="text-sm text-muted">{next.title}</span></span></Link> : <p className="text-muted">{t("Nothing booked.")} {solo && <button className="link" onClick={() => setBook(solo)}>{t("Book a lesson")}</button>}</p>}</Section>
            <Section icon="users" tone="peach" title="Parent or guardian" action={<button className="btn-quiet" onClick={() => setEdit(true)}><Icon name="edit" size={14} />{t("Edit")}</button>}>{s.guardian_name || s.guardian_email || s.guardian_phone ? <ul className="space-y-1.5"><li className="font-semibold">{s.guardian_name}</li>{s.guardian_email && <li><a className="link break-all" href={`mailto:${s.guardian_email}`}>{s.guardian_email}</a></li>}{s.guardian_phone && <li><a className="link" href={`tel:${s.guardian_phone}`}>{s.guardian_phone}</a></li>}</ul> : <p className="text-muted">{t("Add a contact so you can send reports home.")}</p>}</Section>
            <StudentPayments id={s.id} />
            {s.pet && <PetBreak id={s.id} pet={s.pet} />}
            <Section icon="gamepad" tone="butter" title="Practice">{!s.activity.length ? <p className="text-muted">{t("No activities played yet.")}</p> : <ul className="rows">{s.activity.slice(0, 5).map((a: any, i: number) => <li key={i} className="flex items-baseline justify-between gap-3 !py-2"><span className="min-w-0"><span className="block truncate">{a.title}</span><span className="text-sm text-muted">{relTime(a.finished_at)}</span></span><b className="num">{a.score}/{a.max_score}</b></li>)}</ul>}</Section>
          </div></div></>}
      {tab === "lessons" && <Section icon="calendar" tone="sky" title="Lessons so far" sub="Attendance and what you wrote, newest first">{!past.length ? <Empty compact title="No lessons yet" icon="calendar" /> : <ul className="rows">{past.map((l: any) => <li key={l.id} className="grid gap-x-5 gap-y-1 !py-4 sm:grid-cols-[7rem_1fr_auto]"><span className="text-muted">{fmtDate(l.starts_at, { weekday: "short", day: "numeric", month: "short" })}</span>
          <div className="min-w-0 space-y-1"><Link to={`/teach/lessons/${l.id}`} className="font-semibold hover:underline">{l.title}</Link>{l.recap && <p>{l.recap}</p>}{l.went_well && <p><b className="font-semibold">{t("Went well:")}</b> {l.went_well}</p>}{l.next_step && <p><b className="font-semibold">{t("Next:")}</b> {l.next_step}</p>}{l.private_note && <p className="flex items-start gap-1.5 text-sm text-muted"><Icon name="lock" size={13} className="mt-1" />{l.private_note}</p>}{l.note && <p className="text-sm text-muted">{l.note}</p>}</div>
          <span className="flex items-start gap-2">{l.effort !== null && <Chip tone="butter">{t("Effort")} {Number(l.effort)}/5</Chip>}{l.status ? <StatusChip s={l.status} /> : <Chip>{t("No register")}</Chip>}</span></li>)}</ul>}</Section>}
      {tab === "work" && <Section icon="inbox" tone="peach" title="Handed in">{!s.submissions.length ? <Empty compact title="Nothing handed in yet." icon="note" /> : <ul className="rows">{s.submissions.map((x: any) => <li key={x.id}><Link className="row-item hover:bg-sunken" to={`/teach/submissions/${x.id}`}><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{x.title}</span><span className="text-sm text-muted">{x.submitted_at ? relTime(x.submitted_at) : t("Not handed in")}{x.is_late ? ` · ${t("Late")}` : ""}</span></span><StatusChip s={x.status} /><b className="num w-16 text-right">{x.score !== null && x.status === "released" ? `${x.score}/${x.max_score}` : ""}</b></Link></li>)}</ul>}</Section>}
      {tab === "reports" && (!reports.data?.length ? <Empty title={t("No reports for {name} yet", { name: s.name.split(" ")[0] })} icon="file" action={<button className="btn btn-primary" onClick={() => setRep(true)}>{t("Make a report")}</button>} /> : <Section title="Reports"><ul className="rows">{reports.data.map((r) => <li key={r.id}><ReportRow r={r} showName={false} /></li>)}</ul></Section>)}
      {rep && <NewReport open onClose={() => setRep(false)} student={s} />}
      {book && <BookLessons open onClose={() => setBook(null)} k={book} />}
      {edit && <EditContact s={s} onClose={() => setEdit(false)} />}
    </div>); }}</Query>;
}

function EditContact({ s, onClose }: { s: any; onClose: () => void }) { const t = useT();
  const [f, setF] = useState({ year_level: s.year_level ?? "", guardian_name: s.guardian_name ?? "", guardian_email: s.guardian_email ?? "", guardian_phone: s.guardian_phone ?? "" }); const toast = useToast(); const qc = useQueryClient();
  const save = async () => { try { await api.patch(`/teach/students/${s.id}`, f); toast.ok("Saved."); for (const k of ["t-student", "t-students", "class"]) qc.invalidateQueries({ queryKey: [k] }); onClose(); } catch (e) { toast.err(e); } };
  return <Modal open onClose={onClose} title="Edit details" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" onClick={save}>{t("Save")}</button></>}><div className="space-y-3">{([["year_level", "Year", "text"], ["guardian_name", "Guardian's name", "text"], ["guardian_email", "Guardian's email", "email"], ["guardian_phone", "Guardian's phone", "tel"]] as const).map(([k, l, ty]) => <Field key={k} label={l}><input className="input" type={ty} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>)}</div></Modal>;
}

/** Holidays and illness shouldn't cost a student their pet: a tutor can give it a break. */
function PetBreak({ id, pet }: { id: string; pet: any }) { const t = useT(); const toast = useToast(); const qc = useQueryClient();
  const go = async (days: number) => { try { await api.post(`/teach/students/${id}/pet-break`, { days }); toast.ok(days ? "The pet is having a rest." : "The pet is back."); qc.invalidateQueries({ queryKey: ["t-student", id] }); } catch (e) { toast.err(e); } };
  return <Section icon="paw" tone="pink" title="Study pet"><p>{pet.paused ? t("{name} is on a break until {when}.", { name: pet.name, when: fmtDate(pet.paused_until) }) : pet.stage === "critical" ? t("{name} is very unwell and needs three good days.", { name: pet.name }) : pet.stage === "poorly" ? t("{name} is feeling poorly.", { name: pet.name }) : pet.stage === "hungry" ? t("{name} is hungry.", { name: pet.name }) : t("{name} is doing well.", { name: pet.name })}</p>
    <p className="mt-1 text-sm text-muted">{t("Away or ill? Give the pet a break so nothing is lost.")}</p>
    <div className="mt-3 flex gap-2">{pet.paused ? <button className="btn btn-soft btn-sm" onClick={() => go(0)}>{t("End the break")}</button> : [7, 14].map((n) => <button key={n} className="btn btn-soft btn-sm" onClick={() => go(n)}>{t("{n} days off", { n })}</button>)}</div></Section>;
}

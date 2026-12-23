// Courses (with topics and grading weights) and their classes (teacher, schedule, fees, lessons, enrolment).
import { DeleteForever } from "../../components/DeleteForever";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { dateLocale, money } from "../../lib/format";
import { linkProblem, schedBody, schedFrom, ScheduleFields, type Sched } from "../../components/Schedule";
import { Chip, Confirm, Empty, Field, Icon, Modal, PageHeader, Query, COLOUR_SOFT, Section, TILE, useToast } from "../../components/ui";
import { srv } from "../../lib/server-text";
import { useT } from "../../lib/i18n";


const FEE_PER: Record<string, string> = { lesson: "/ lesson", month: "/ month", term: "/ term" };
export default function AdminCourses() { const t = useT();
  const q = useQuery({ queryKey: ["courses"], queryFn: () => api.get("/courses") });
  const [course, setCourse] = useState<any>(null); const [klass, setKlass] = useState<any>(null); const [topics, setTopics] = useState<any>(null); const [enrol, setEnrol] = useState<any>(null);
  // Deep link from a lesson ("Edit every lesson in this class"): /admin/courses?class=<id>
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const id = params.get("class"); if (!id || !q.data) return;
    const k = (q.data as any[]).flatMap((c) => c.classes).find((x: any) => x.id === id);
    if (k) setKlass(k);
    params.delete("class"); setParams(params, { replace: true });
  }, [q.data, params, setParams]);
  return (
    <div className="space-y-4">
      <PageHeader icon="book" tone="sage" title="Courses & classes" actions={<button className="btn btn-primary" onClick={() => setCourse({})}><Icon name="plus" size={14} /> {t("New course")}</button>} />
      <Query q={q}>{(cs: any[]) => !cs.length ? <Empty title="No courses yet" action={<button className="btn btn-primary" onClick={() => setCourse({})}>{t("Create the first course")}</button>} /> : (
        <div className="space-y-4">{cs.map((c) => (
          <Section key={c.id} icon={c.icon === "calc" ? "calculator" : c.icon ?? "book"} tone={TILE[c.colour]} title={<span className="flex items-center gap-2">{c.name} <span className="whitespace-nowrap text-sm font-semibold opacity-80">{c.code}</span></span>}
            action={<div className="flex gap-1"><button className="btn btn-ghost btn-sm" onClick={() => setTopics(c)}>{t("Topics ({n})", { n: c.topics.length })}</button><button className="btn btn-ghost btn-sm" onClick={() => setCourse(c)}>{t("Edit")}</button><button className="btn btn-soft btn-sm" onClick={() => setKlass({ course_id: c.id })}>{t("+ Class")}</button></div>}>
            <p className="mb-2 text-sm text-muted">{c.subject}{c.level ? ` · ${c.level}` : ""} · {t("weights:")} {Object.entries(c.grading).map(([k, v]) => `${t(k)} ${v}%`).join(", ")}</p>
            {!c.classes.length ? <p className="text-sm text-muted">{t("No classes yet.")}</p> : (
              <div className="-mx-1 overflow-x-auto px-1"><table className="tbl sm:min-w-[40rem] lg:min-w-[50rem] sm:table-fixed"><thead><tr><th className="w-[19%]">{t("Class")}</th><th className="w-[21%] lg:w-[13%]">{t("Teacher")}</th><th className="w-[19%]">{t("When")}</th><th className="w-[8%] sm:max-lg:hidden">{t("Location")}</th><th className="w-[11%] lg:w-[8%]">{t("Students")}</th><th className="w-[10%]">{t("Fee")}</th><th className="w-[8%] sm:max-lg:hidden">{t("Code")}</th><th /></tr></thead><tbody>
                {c.classes.map((k: any) => (
                  <tr key={k.id}>
                    <td className="font-semibold"><Link className="link" to={`/teach/classes/${k.id}`}>{k.name}</Link></td>
                    <td className="[overflow-wrap:anywhere]">{k.teacher_name ?? <Chip tone="warn">{t("Unassigned")}</Chip>}</td>
                    <td className="text-sm">{srv(k.schedule) || "—"}</td>
                    <td className="text-sm sm:max-lg:hidden">{k.room ?? "—"}</td>
                    <td>{k.students}</td>
                    <td className="text-sm">{k.fee_cents ? <>{money(k.fee_cents)} <span className="text-muted">{t(FEE_PER[k.fee_mode] ?? FEE_PER.term)}</span></> : "—"}</td>
                    <td className="sm:max-lg:hidden"><code className="whitespace-nowrap text-xs">{k.join_code}</code></td>
                    <td className="whitespace-nowrap"><button className="btn btn-ghost btn-sm" onClick={() => setEnrol(k)}>{t("Enrol")}</button><button className="btn btn-ghost btn-sm" onClick={() => setKlass(k)}>{t("Edit")}</button></td>
                  </tr>))}
              </tbody></table></div>)}
          </Section>))}</div>)}</Query>
      <Archived />
      {course && <CourseModal c={course} onClose={() => setCourse(null)} />}
      {klass && <ClassModal k={klass} onClose={() => setKlass(null)} />}
      {topics && <TopicsModal c={topics} onClose={() => setTopics(null)} />}
      {enrol && <EnrolModal k={enrol} onClose={() => setEnrol(null)} />}
    </div>
  );
}

function CourseModal({ c, onClose }: { c: any; onClose: () => void }) { const t = useT();
  const isNew = !c.id;
  const [f, setF] = useState<any>({ code: c.code ?? "", name: c.name ?? "", subject: c.subject ?? "", level: c.level ?? "", description: c.description ?? "", colour: c.colour ?? "primary", grading: c.grading ?? { homework: 40, quiz: 20, exam: 30, essay: 10 } });
  const [arch, setArch] = useState(false); const [del, setDel] = useState(false); const toast = useToast(); const qc = useQueryClient();
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const total = Object.values(f.grading).reduce((a: number, b: any) => a + Number(b), 0);
  const save = async () => { try { if (isNew) await api.post("/courses", f); else { const { code, ...rest } = f; await api.patch(`/courses/${c.id}`, code !== c.code ? f : rest); } qc.invalidateQueries({ queryKey: ["courses"] }); qc.invalidateQueries({ queryKey: ["archived"] }); onClose(); } catch (e) { toast.err(e); } };
  const archive = async () => { try { await api.patch(`/courses/${c.id}`, { archived: true }); qc.invalidateQueries({ queryKey: ["courses"] }); qc.invalidateQueries({ queryKey: ["archived"] }); onClose(); } catch (e) { toast.err(e); } };
  if (del) return <DeleteForever kind="courses" id={c.id} onClose={() => setDel(false)} onDone={onClose} instead={{ label: "Archive instead", text: "Archiving hides the course and keeps every class, mark and material. You can restore it at any time.", run: archive }} />;
  return (
    <Modal open onClose={onClose} title={isNew ? "New course" : t("Edit {name}", { name: c.name })} footer={<>{!isNew && <span className="mr-auto flex flex-wrap gap-2"><button className="btn btn-ghost text-danger" onClick={() => setDel(true)}><Icon name="trash" size={14} />{t("Delete")}</button><button className="btn btn-ghost" onClick={() => setArch(true)}>{t("Archive")}</button></span>}<button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={!f.code || !f.name || !f.subject || total !== 100} onClick={save}>{t("Save")}</button></>}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3"><Field label="Code"><input className="input" value={f.code} onChange={set("code")} /></Field><Field label="Name"><input className="input" value={f.name} onChange={set("name")} /></Field><Field label="Subject"><input className="input" value={f.subject} onChange={set("subject")} /></Field></div>
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Level"><input className="input" value={f.level} onChange={set("level")} /></Field>
          <Field label="Colour"><select className="input" value={f.colour} onChange={set("colour")}>{["primary", "lilac", "success", "warn", "info", "danger"].map((c) => <option key={c} value={c}>{t(c)}</option>)}</select></Field></div>
        <Field label="Description"><textarea className="input" value={f.description} onChange={set("description")} /></Field>
        <Field label={t("Grade weights (must total 100 — now {n})", { n: total })}><div className="grid grid-cols-4 gap-2">{Object.keys(f.grading).map((k) => <label key={k} className="text-xs font-semibold capitalize">{k}<input className="input mt-1" type="number" min={0} max={100} value={f.grading[k]} onChange={(e) => setF({ ...f, grading: { ...f.grading, [k]: Number(e.target.value) } })} /></label>)}</div></Field>
      </div>
      <Confirm open={arch} danger title="Archive this course?" onClose={() => setArch(false)} onConfirm={archive}>{t("It's hidden from menus. Classes, marks and materials are kept, and you can restore it from \"Archived\" at the bottom of this page.")}</Confirm>
    </Modal>
  );
}

function ClassModal({ k, onClose }: { k: any; onClose: () => void }) { const t = useT();
  const isNew = !k.id;
  // Teachers and administrators can both be given a class (an administrator can teach).
  const teachers = useQuery({ queryKey: ["admin-users", "teach-capable"], queryFn: async () => [...await api.get<any[]>("/admin/users?role=teacher"), ...await api.get<any[]>("/admin/users?role=admin")] });
  const [f, setF] = useState<any>({ name: k.name ?? "", teacher_id: k.teacher_id ?? "", fee: k.fee_cents ? k.fee_cents / 100 : "", fee_mode: k.fee_mode ?? "lesson", generate_lessons: isNew });
  const [sched, setSched] = useState<Sched>(() => schedFrom(k));
  const [warn, setWarn] = useState<string[] | null>(null); const [arch, setArch] = useState(false); const toast = useToast(); const qc = useQueryClient();
  const set = (key: string) => (e: any) => setF({ ...f, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const save = async () => {
    const body: any = { name: f.name, teacher_id: f.teacher_id || null, ...schedBody(sched), fee_cents: f.fee === "" ? 0 : Math.round(Number(f.fee) * 100), fee_mode: f.fee_mode, generate_lessons: f.generate_lessons };
    try {
      const r = isNew ? await api.post("/classes", { course_id: k.course_id, ...body }) : await api.patch(`/classes/${k.id}`, body);
      qc.invalidateQueries({ queryKey: ["courses"] }); qc.invalidateQueries({ queryKey: ["classes"] });
      if (r.warnings?.length) setWarn(r.warnings); else { toast.ok(isNew ? `Class created. Join code ${r.join_code}.` : "Saved."); onClose(); }
    } catch (e) { toast.err(e); }
  };
  if (warn) return <Modal open onClose={onClose} title="Saved, with clashes" footer={<button className="btn btn-primary" onClick={onClose}>{t("OK")}</button>}><p className="text-sm">{t("Some lessons need a look. Review them in the timetable:")}</p><ul className="mt-2 list-disc pl-5 text-sm">{warn.slice(0, 15).map((w, i) => <li key={i}>{w}</li>)}</ul></Modal>;
  return (
    <Modal open onClose={onClose} title={isNew ? "New class" : t("Edit {name}", { name: k.name })} footer={<>{!isNew && <button className="btn btn-ghost mr-auto text-danger" onClick={() => setArch(true)}>{t("Archive")}</button>}<button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={!f.name || !!linkProblem(sched.link_url)} onClick={save}>{t("Save")}</button></>}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Name"><input className="input" value={f.name} onChange={set("name")} /></Field>
          <Field label="Teacher"><select className="input" value={f.teacher_id} onChange={set("teacher_id")}><option value="">{t("Unassigned")}</option>{(teachers.data ?? []).filter((u: any) => u.status === "active").map((u: any) => <option key={u.id} value={u.id}>{u.name}{u.role === "admin" ? t(" (admin)") : ""}</option>)}</select></Field></div>
        <ScheduleFields s={sched} onChange={setSched} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Fee" hint={t("Leave empty if the class is free.")}><input className="input" type="number" min={0} step="0.01" value={f.fee} onChange={set("fee")} /></Field>
          <Field label="Charged" hint={t(f.fee_mode === "lesson" ? "Billed monthly: the fee × lessons attended that month." : f.fee_mode === "month" ? "Billed monthly: the same fee each month the student is enrolled." : f.fee_mode === "custom" ? "Nothing is billed by itself. Add what is owed under Fees › By student." : "One fee per enrolment, recorded under Fees › Term fees.")}>
            <select className="input" value={f.fee_mode} onChange={set("fee_mode")}><option value="lesson">{t("Per lesson attended")}</option><option value="month">{t("Per month")}</option><option value="term">{t("Per term")}</option><option value="custom">{t("Our own arrangement")}</option></select></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.generate_lessons} onChange={set("generate_lessons")} /> {isNew ? t("Create the lessons now (flags clashes)") : t("Update lessons to match (adds missing ones, removes untouched upcoming ones that no longer fit, flags clashes)")}</label>
      </div>
      <Confirm open={arch} danger title="Archive this class?" onClose={() => setArch(false)} onConfirm={async () => { try { await api.patch(`/classes/${k.id}`, { archived: true }); qc.invalidateQueries({ queryKey: ["courses"] }); qc.invalidateQueries({ queryKey: ["archived"] }); onClose(); } catch (e) { toast.err(e); } }}>{t("It's hidden from the timetable and students can't join it. Marks and history are kept, and you can restore it from \"Archived\" at the bottom of this page.")}</Confirm>
    </Modal>
  );
}

/** Archived courses and classes: hidden from menus, timetable and joining, but kept — and restorable. */
function Archived() { const t = useT();
  const q = useQuery({ queryKey: ["archived"], queryFn: () => api.get<any>("/archived") });
  const [open, setOpen] = useState(false); const [del, setDel] = useState<string | null>(null); const toast = useToast(); const qc = useQueryClient();
  const restore = async (kind: "courses" | "classes", id: string, name: string) => {
    try {
      await api.patch(`/${kind}/${id}`, { archived: false });
      toast.ok(t("{name} restored.", { name }));
      for (const key of ["archived", "courses", "classes", "timetable", "calendar"]) qc.invalidateQueries({ queryKey: [key] });
    } catch (e) { toast.err(e); }
  };
  const d = q.data; const n = (d?.courses.length ?? 0) + (d?.classes.length ?? 0);
  if (!d || !n) return null;
  return (
    <Section title={<button type="button" className="flex items-center gap-2" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="archive" size={16} /> {t("Archived ({n})", { n })} <span className={`inline-flex transition-transform ${open ? "rotate-90" : ""}`}><Icon name="chevron" size={12} /></span></button>}>
      {!open ? <p className="text-sm text-muted">{t("Archived courses and classes are kept with all their marks and history. Open this to see or restore them.")}</p> : (
        <div className="space-y-4">
          {d.courses.length > 0 && <div><h3 className="mb-1 text-sm font-semibold text-muted">{t("Courses")}</h3>
            <ul className="space-y-1">{d.courses.map((c: any) => (
              <li key={c.id} className="flex items-center gap-2 pxc bg-sunken px-2 py-1.5"><span className={`grid h-7 w-7 place-items-center pxc ${COLOUR_SOFT[c.colour] ?? ""}`}><Icon name={c.icon ?? "book"} size={14} /></span>
                <span className="flex-1"><b>{c.name}</b> <span className="text-xs text-muted">{c.code} · {t(c.classes === 1 ? "{n} class" : "{n} classes", { n: c.classes })}</span></span>
                <button className="btn btn-soft btn-sm" onClick={() => restore("courses", c.id, c.name)}><Icon name="replay" size={13} /> {t("Restore")}</button>
                <button className="btn btn-ghost btn-sm text-danger" aria-label={t("Delete {name}", { name: c.name })} onClick={() => setDel(c.id)}><Icon name="trash" size={13} /> {t("Delete")}</button></li>))}</ul></div>}
          {d.classes.length > 0 && <div><h3 className="mb-1 text-sm font-semibold text-muted">{t("Classes")}</h3>
            <table className="tbl"><thead><tr><th>{t("Class")}</th><th>{t("Course")}</th><th>{t("Teacher")}</th><th>{t("Students")}</th><th>{t("Last lesson")}</th><th /></tr></thead><tbody>
              {d.classes.map((k: any) => (
                <tr key={k.id}><td className="font-semibold">{k.name}</td><td className="text-sm">{k.course_name}{k.course_archived ? <Chip tone="muted" className="ml-1">{t("course archived")}</Chip> : null}</td>
                  <td className="text-sm">{k.teacher_name ?? "—"}</td><td>{k.students}</td><td className="text-sm">{k.last_lesson ? new Date(k.last_lesson).toLocaleDateString(dateLocale(), { day: "numeric", month: "short", year: "numeric" }) : "—"}</td>
                  <td><button className="btn btn-soft btn-sm" onClick={() => restore("classes", k.id, k.name)}><Icon name="replay" size={13} /> {t("Restore")}</button></td></tr>))}
            </tbody></table>
            {d.classes.some((k: any) => k.course_archived) && <p className="mt-1 text-xs text-muted">{t("A class in an archived course shows up again once its course is restored.")}</p>}</div>}
        </div>)}
      {del && <DeleteForever kind="courses" id={del} onClose={() => setDel(null)} onDone={() => setDel(null)} />}
    </Section>
  );
}

function TopicsModal({ c, onClose }: { c: any; onClose: () => void }) { const t = useT();
  const [list, setList] = useState<any[]>(c.topics); const [title, setTitle] = useState(""); const [del, setDel] = useState<any>(null);
  const toast = useToast(); const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["courses"] });
  const add = async () => { try { const r = await api.post(`/courses/${c.id}/topics`, { title }); setList([...list, { id: r.id, title }]); setTitle(""); refresh(); } catch (e) { toast.err(e); } };
  const move = async (i: number, d: number) => { const n = [...list]; [n[i], n[i + d]] = [n[i + d], n[i]]; setList(n); try { await api.post(`/courses/${c.id}/topics/order`, { ids: n.map((x) => x.id) }); refresh(); } catch (e) { toast.err(e); } };
  const rename = async (x: any, v: string) => { if (v.trim() && v !== x.title) try { await api.patch(`/topics/${x.id}`, { title: v.trim() }); refresh(); } catch (e) { toast.err(e); } };
  return (
    <Modal open onClose={onClose} title={t("Topics · {name}", { name: c.name })} footer={<button className="btn btn-primary" onClick={onClose}>{t("Done")}</button>}>
      <ol className="space-y-1">{list.map((x, i) => (
        <li key={x.id} className="flex items-center gap-1"><span className="w-6 text-sm font-semibold text-muted">{i + 1}</span><input className="input h-8" defaultValue={x.title} onBlur={(e) => rename(x, e.target.value)} aria-label={`Topic ${i + 1}`} />
          <button className="btn btn-ghost btn-sm" disabled={!i} onClick={() => move(i, -1)} aria-label={t("Move up")}><span className="inline-flex -rotate-90"><Icon name="arrow" size={12} /></span></button><button className="btn btn-ghost btn-sm" disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label={t("Move down")}><span className="inline-flex rotate-90"><Icon name="arrow" size={12} /></span></button>
          <button className="btn btn-ghost btn-sm text-danger" onClick={() => setDel(x)} aria-label={t("Delete topic")}><Icon name="trash" size={13} /></button></li>))}</ol>
      <div className="mt-3 flex gap-2"><input className="input" placeholder={t("New topic")} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && title.trim() && add()} /><button className="btn btn-soft" disabled={!title.trim()} onClick={add}>{t("Add")}</button></div>
      <Confirm open={!!del} danger title={t("Delete “{title}”?", { title: del?.title ?? "" })} onClose={() => setDel(null)} onConfirm={async () => { try { await api.del(`/topics/${del.id}`); setList(list.filter((x) => x.id !== del.id)); setDel(null); refresh(); } catch (e) { toast.err(e); } }}>{t("Lessons, materials and homework linked to it stay, but lose the topic link.")}</Confirm>
    </Modal>
  );
}

function EnrolModal({ k, onClose }: { k: any; onClose: () => void }) { const t = useT();
  const students = useQuery({ queryKey: ["admin-users", "student", ""], queryFn: () => api.get("/admin/users?role=student") });
  const [sel, setSel] = useState<string[]>([]); const [search, setSearch] = useState(""); const toast = useToast(); const qc = useQueryClient();
  const list = (students.data ?? []).filter((s: any) => s.status === "active" && !(s.classes ?? "").split(", ").includes(k.name) && (!search || s.name.toLowerCase().includes(search.toLowerCase())));
  const go = async () => { try { const r = await api.post(`/classes/${k.id}/enrol`, { student_ids: sel }); toast.ok(t("Enrolled {n}.", { n: r.added })); qc.invalidateQueries({ queryKey: ["courses"] }); qc.invalidateQueries({ queryKey: ["admin-users"] }); onClose(); } catch (e) { toast.err(e); } };
  return (
    <Modal open onClose={onClose} title={t("Enrol into {name}", { name: k.name })} footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={!sel.length} onClick={go}>{t("Enrol")} {sel.length || ""}</button></>}>
      <input className="input mb-2" placeholder={t("Search students")} value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="max-h-72 space-y-1 overflow-auto">{list.map((s: any) => <label key={s.id} className="flex items-center gap-2 pxc px-1 hover:bg-sunken"><input type="checkbox" checked={sel.includes(s.id)} onChange={(e) => setSel(e.target.checked ? [...sel, s.id] : sel.filter((x) => x !== s.id))} /><span className="font-semibold">{s.name}</span><span className="text-xs text-muted">{s.year_level ?? ""}</span></label>)}{!list.length && <p className="text-sm text-muted">{t("No students to add.")}</p>}</div>
      <p className="mt-2 text-xs text-muted">{t("Students can also join themselves with the code")} <code>{k.join_code}</code>.</p>
    </Modal>
  );
}

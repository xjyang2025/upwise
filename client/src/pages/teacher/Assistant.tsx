// AI teaching assistant. Uses only the teacher's own class data; everything it writes is a draft for the teacher.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Empty, Field, Icon, IconTile, PageHeader, useToast, Window } from "../../components/ui";
import { tr, useT } from "../../lib/i18n";

const TASKS: [string, string, string][] = [
  ["summary", "Class summary", "How is the class doing and what should I focus on next?"],
  ["lesson_plan", "Lesson plan", "Plan a 90-minute lesson on "],
  ["differentiate", "Differentiate", "Suggest support and stretch tasks for "],
  ["feedback", "Feedback draft", "Draft feedback for "],
  ["parent_update", "Guardian update", "Draft a short update for this student's guardian."],
  ["ask", "Ask anything", ""],
];

export default function Assistant() { const t = useT();
  const dash = useQuery({ queryKey: ["teach-dashboard"], queryFn: () => api.get("/teach/dashboard") });
  const [task, setTask] = useState("summary"); const [q, setQ] = useState(() => tr(TASKS[0][2])); const [cls, setCls] = useState(""); const [student, setStudent] = useState("");
  const roster = useQuery({ queryKey: ["class", cls], queryFn: () => api.get(`/classes/${cls}`), enabled: !!cls });
  const [hist, setHist] = useState<any[]>([]); const [busy, setBusy] = useState(false); const toast = useToast();
  const ai = dash.data?.ai;
  const ask = async () => {
    setBusy(true);
    try { const r = await api.post("/teach/assistant", { task, question: q, class_id: cls || undefined, student_id: student || undefined }); setHist([{ q, task, ...r }, ...hist]); }
    catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  return (
    <div className="fit flex flex-col gap-4">
      <PageHeader icon="sparkle" tone="lilac" title="Teaching assistant" sub="Drafts plans, feedback and updates from your class data. You review everything — nothing is sent to students or guardians automatically." />
      {ai && !ai.configured && (
        <div className="card flex items-center gap-4 bg-lilac-soft p-4"><IconTile name="sparkle" tone="lilac" size={52} /><div><p className="font-semibold">{t("The assistant isn't switched on")}</p><p className="text-sm">{t("It needs an AI provider key, which your administrator adds in the server settings (see the README, “AI features”). Marking, activities and everything else work without it.")}</p></div></div>
      )}
      <div className="row row-fill row-stretch g-4">
      <div className="col-lg-5 col-xl-4"><Window title="Ask" icon="sparkle" bar="lilac-soft" fill bodyClass="p-4">
        <div className="mb-3 flex flex-wrap gap-2">{TASKS.map(([k, l, p]) => <button key={k} className={`btn btn-sm ${task === k ? "btn-primary" : "btn-soft"}`} aria-pressed={task === k} onClick={() => { setTask(k); setQ(t(p)); }}>{t(l)}</button>)}</div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <Field label="Class"><select className="input" value={cls} onChange={(e) => { setCls(e.target.value); setStudent(""); }}><option value="">{t("All my classes")}</option>{(dash.data?.classes ?? []).map((k: any) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></Field>
          <Field label="Student (optional)"><select className="input" value={student} disabled={!cls} onChange={(e) => setStudent(e.target.value)}><option value="">{t("Whole class")}</option>{((roster.data?.roster ?? []).filter((s: any) => s.status === "active")).map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        </div>
        <Field label="Your request"><textarea className="input mt-1 min-h-[5.625rem]" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
        <div className="mt-3 flex items-center gap-3"><button className="btn btn-primary" disabled={busy || q.trim().length < 3 || (ai && !ai.configured)} onClick={ask}><Icon name="sparkle" size={14} /> {busy ? t("Thinking…") : t("Ask")}</button><span className="text-xs text-muted">{t("Only data from your own classes is shared with the AI provider. Student surnames aren't sent.")}</span></div>
      </Window></div>
      <div className="col-lg-7 col-xl-8"><Window title="Drafts" icon="note" bar="sky-soft" fill bodyClass="p-4 space-y-4" actions={hist.length ? <span className="font-sans text-[0.6875rem] text-muted">{t("{n} this session", { n: hist.length })}</span> : null}>
      {hist.length === 0 && <Empty title="Your drafts appear here" icon="sparkle">{t("Pick a task, choose a class and ask. Nothing is sent to anyone: copy what you want to use.")}</Empty>}
      {hist.map((h, i) => (
        <article key={i} className="card p-4"><div className="mb-2 flex items-start justify-between gap-3"><h3 className="font-display font-semibold leading-snug">{h.q}</h3><button className="btn btn-ghost btn-sm" onClick={() => { navigator.clipboard.writeText(h.answer); toast.ok("Copied."); }}><Icon name="clipboard" size={13} />{t("Copy")}</button></div>
          <div className="whitespace-pre-wrap">{h.answer}</div>
          {h.suggestions?.length > 0 && <><p className="mt-3 font-semibold">{t("Suggestions")}</p><ul className="list-disc pl-5">{h.suggestions.map((s: string, j: number) => <li key={j}>{s}</li>)}</ul></>}
          {h.caveats?.length > 0 && <p className="mt-3 pxc bg-warn-soft p-2 text-sm"><b>{t("Check:")}</b> {h.caveats.join(" ")}</p>}
          <p className="mt-2 text-xs text-muted">{t("Draft by {provider} — review before using.", { provider: h.provider })}</p>
        </article>
      ))}
      </Window></div>
      </div>
    </div>
  );
}

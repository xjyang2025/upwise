// Activities from materials: generated from the teacher's own content (never invented facts),
// always land as drafts, and only reach students when the teacher publishes them.
import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDateTime, fmtDuration, isoLocalInput, relTime } from "../../lib/format";
import { Chip, Cols, Confirm, Empty, Field, Icon, Modal, NotesEditor, PageHeader, PxDots, Query, Section, Stat, StatusChip, Tabs, useToast, Window } from "../../components/ui";
import { useMyCourses } from "./Materials";

const TYPE_ICON: Record<string, string> = { flashcards: "cards", matching: "link", mcq: "list", truefalse: "check", fill: "pencil", short: "pencil", ordering: "list", categorise: "grid", crossword: "grid", wordsearch: "search", practice: "sparkle" };

export function TeacherActivities() {
  const [sp, setSp] = useSearchParams();
  const [status, setStatus] = useState<string>("all");
  const q = useQuery({ queryKey: ["t-activities"], queryFn: () => api.get("/activities"), refetchInterval: (qq) => ((qq.state.data as any[])?.some((x) => x.status === "generating") ? 3000 : false) });
  const [gen, setGen] = useState(!!sp.get("material") || !!sp.get("new"));
  return (
    <div className="fit flex flex-col gap-4">
      <PageHeader icon="puzzle" tone="lilac" title="Activities" sub="Games and practice made from your materials. New ones are drafts until you review and publish them." actions={<button className="btn btn-primary" onClick={() => setGen(true)}><Icon name="sparkle" size={14} /> New activity</button>} />
      <Window title="Activity library" icon="puzzle" bar="lilac-soft" fill className="fit-body" bodyClass="p-3 sm:p-4"
        actions={<div className="font-sans"><Tabs tabs={[["all", "All"], ["draft", "Drafts"], ["published", "Published"], ["failed", "Couldn't create"]]} value={status as any} onChange={setStatus} /></div>}>
      <Query q={q}>{(list: any[]) => {
        const rows = list.filter((x) => status === "all" || x.status === status || (status === "draft" && x.status === "generating"));
        if (!rows.length) return <Empty title="No activities here" action={<button className="btn btn-primary" onClick={() => setGen(true)}>New activity</button>}>Write your own questions (multiple choice, fill in the blanks and more), or let Upwise build them from a material you upload.</Empty>;
        return (
          <Cols cols={{ xs: 1, sm: 2, xl: 3, xxl: 4 }}>
            {rows.map((x) => (
              <Link key={x.id} to={`/teach/activities/${x.id}`} className="card lift flex h-full flex-col gap-2 p-4">
                <div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center pxc bg-primary-soft"><Icon name={TYPE_ICON[x.type] ?? "sparkle"} size={18} /></span><div className="min-w-0 flex-1"><p className="truncate font-semibold">{x.title}</p><p className="text-xs text-muted">{x.label} · {x.course_name}{x.topic_title ? ` · ${x.topic_title}` : ""}</p></div></div>
                <div className="mt-auto flex flex-wrap items-center gap-2 text-xs">
                  {x.status === "generating" ? <Chip tone="info">Generating…</Chip> : <StatusChip s={x.status} />}
                  <Chip>{x.difficulty}</Chip>
                  {x.generated_by && <span className="text-muted">{x.generated_by === "ai" ? "AI-assisted" : x.generated_by === "manual" ? "Written by you" : "Built from text"}</span>}
                  {x.status === "published" && <span className="ml-auto font-semibold">{x.players} played</span>}
                </div>
                {x.status === "failed" && <p className="text-xs text-danger">{x.error}</p>}
              </Link>
            ))}
          </Cols>
        );
      }}</Query>
      </Window>
      <GenerateModal open={gen} materialId={sp.get("material")} preset={{ source: sp.get("new"), course_id: sp.get("course") }} onClose={() => { setGen(false); if (sp.get("material") || sp.get("new")) { ["material", "new", "course"].forEach((k) => sp.delete(k)); setSp(sp, { replace: true }); } }} />
    </div>
  );
}

// Types a teacher can sensibly write by hand. "Mini practice test" mixes question kinds.
const WRITE_TYPES = ["practice", "mcq", "fill", "truefalse", "short", "matching", "flashcards", "ordering", "categorise", "crossword", "wordsearch"];
const PRACTICE_KINDS: [string, string][] = [["mcq", "Multiple choice"], ["fill", "Fill in the blank"], ["truefalse", "True or false"], ["short", "Short answer"]];

function GenerateModal({ open, onClose, materialId, preset }: { open: boolean; onClose: () => void; materialId: string | null; preset?: { source?: string | null; course_id?: string | null } }) {
  const types = useQuery({ queryKey: ["activity-types"], queryFn: () => api.get("/activities/types"), enabled: open });
  const mats = useQuery({ queryKey: ["materials"], queryFn: () => api.get("/materials"), enabled: open });
  const courses = useMyCourses();
  const startSource = materialId ? "material" : preset?.source === "material" || preset?.source === "text" ? preset.source : "write";
  const [f, setF] = useState<any>({ source: startSource, material_id: materialId ?? "", text: "", course_id: preset?.course_id ?? "", type: startSource === "write" ? "practice" : "flashcards", count: 10, difficulty: "medium", purpose: "practice", engine: "auto", focus: "", title: "" });
  useEffect(() => { if (materialId) setF((x: any) => ({ ...x, material_id: materialId, source: "material" })); }, [materialId]);
  useEffect(() => { if (open && (preset?.source || preset?.course_id)) setF((x: any) => ({ ...x, source: preset?.source === "material" || preset?.source === "text" ? preset.source : preset?.source ? "write" : x.source, course_id: preset?.course_id ?? x.course_id, type: preset?.source && !["material", "text"].includes(preset.source) ? "practice" : x.type })); }, [open, preset?.source, preset?.course_id]);
  const [busy, setBusy] = useState(false); const t = useToast(); const nav = useNavigate(); const qc = useQueryClient();
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === "number" ? Number(e.target.value) : e.target.value });
  const ai = types.data?.ai;
  const go = async () => {
    setBusy(true);
    try {
      if (f.source === "write") {
        const r = await api.post("/activities", { course_id: f.course_id, type: f.type, title: f.title || undefined, difficulty: f.difficulty, purpose: f.purpose });
        qc.invalidateQueries({ queryKey: ["t-activities"] }); onClose(); nav(`/teach/activities/${r.id}`); return;
      }
      const body: any = { type: f.type, count: f.count, difficulty: f.difficulty, purpose: f.purpose, engine: f.engine, focus: f.focus || undefined, title: f.title || undefined };
      if (f.source === "material") body.material_id = f.material_id; else { body.text = f.text; body.course_id = f.course_id; }
      const r = await api.post("/activities/generate", body);
      qc.invalidateQueries({ queryKey: ["t-activities"] }); onClose(); nav(`/teach/activities/${r.id}`);
    } catch (e) { t.err(e); } finally { setBusy(false); }
  };
  const ok = f.source === "write" ? !!f.course_id : f.source === "material" ? !!f.material_id : f.text.trim().length > 40 && !!f.course_id;
  const write = f.source === "write";
  const typeList = (types.data?.types ?? []).filter((ty: any) => !write || WRITE_TYPES.includes(ty.type)).sort((a: any, b: any) => (write ? WRITE_TYPES.indexOf(a.type) - WRITE_TYPES.indexOf(b.type) : 0));
  return (
    <Modal open={open} onClose={onClose} wide title="New activity" footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!ok || busy} onClick={go}>{busy ? "Starting…" : write ? "Start writing" : "Create draft"}</button></>}>
      <div className="space-y-3">
        <Tabs tabs={[["write", "Write my own"], ["material", "From a material"], ["text", "Paste text"]]} value={f.source} onChange={(v) => setF({ ...f, source: v, type: v === "write" ? "practice" : f.type })} />
        {write ? (<>
          <p className="text-sm text-muted">Start with an empty draft and type the questions yourself. Pick <b>Mini practice test</b> to mix multiple choice, fill in the blanks, true or false and short answers in one set.</p>
          <Field label="Course"><select className="input" value={f.course_id} onChange={set("course_id")}><option value="">Choose…</option>{(courses.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        </>) : f.source === "material" ? (<>
          <Field label="Material" hint="Uploaded worksheets, notes and slides are turned into questions."><select className="input" value={f.material_id} onChange={set("material_id")}><option value="">Choose…</option>{(mats.data ?? []).map((m: any) => <option key={m.id} value={m.id}>{m.course_name} · {m.title}</option>)}</select></Field>
          <p className="text-xs text-muted">Not uploaded yet? <Link className="link" to="/teach/materials" onClick={onClose}>Upload a material</Link>, then come back here.</p>
        </>) : (<>
          <Field label="Course"><select className="input" value={f.course_id} onChange={set("course_id")}><option value="">Choose…</option>{(courses.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="Text" hint="Definitions like “Term: meaning”, numbered steps and headed lists work best."><textarea className="input min-h-[140px]" value={f.text} onChange={set("text")} /></Field>
        </>)}
        <Field label="Activity type"><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{typeList.map((ty: any) => <button key={ty.type} type="button" onClick={() => setF({ ...f, type: ty.type })} aria-pressed={f.type === ty.type} className={`btn btn-sm justify-start ${f.type === ty.type ? "btn-primary" : "btn-soft"}`}><Icon name={TYPE_ICON[ty.type] ?? "sparkle"} size={14} /> {ty.label}</button>)}</div></Field>
        {write ? <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Title (optional)"><input className="input" value={f.title} onChange={set("title")} /></Field>
          <Field label="Difficulty"><select className="input" value={f.difficulty} onChange={set("difficulty")}>{["easy", "medium", "hard"].map((d) => <option key={d}>{d}</option>)}</select></Field>
          <Field label="Purpose"><select className="input" value={f.purpose} onChange={set("purpose")}>{["practice", "revision", "challenge", "homework"].map((d) => <option key={d}>{d}</option>)}</select></Field>
        </div> : <>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="How many"><input className="input" type="number" min={1} max={30} value={f.count} onChange={set("count")} /></Field>
          <Field label="Difficulty"><select className="input" value={f.difficulty} onChange={set("difficulty")}>{["easy", "medium", "hard"].map((d) => <option key={d}>{d}</option>)}</select></Field>
          <Field label="Purpose"><select className="input" value={f.purpose} onChange={set("purpose")}>{["practice", "revision", "challenge", "homework"].map((d) => <option key={d}>{d}</option>)}</select></Field>
          <Field label="Engine"><select className="input" value={f.engine} onChange={set("engine")}><option value="auto">Best available</option><option value="local">From the text only</option><option value="ai" disabled={!ai?.configured}>AI-assisted{ai?.configured ? "" : " (not set up)"}</option></select></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title (optional)"><input className="input" value={f.title} onChange={set("title")} /></Field>
          <Field label="Focus (optional)" hint="e.g. “only the reflexive verbs”"><input className="input" value={f.focus} onChange={set("focus")} /></Field>
        </div>
        <p className="text-xs text-muted">Every question links back to the sentence it came from. Nothing is published until you review it.{!ai?.configured && " AI-assisted generation needs an API key (see README)."}</p>
        </>}
      </div>
    </Modal>
  );
}

export function ActivityEditor() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ["t-activity", id], queryFn: () => api.get(`/activities/${id}`), refetchInterval: (qq) => ((qq.state.data as any)?.status === "generating" ? 2500 : false) });
  return <Query q={q}>{(x: any) => <EditorView x={x} />}</Query>;
}

function EditorView({ x }: { x: any }) {
  const qc = useQueryClient(); const t = useToast(); const nav = useNavigate();
  const refresh = () => { qc.invalidateQueries({ queryKey: ["t-activity", x.id] }); qc.invalidateQueries({ queryKey: ["t-activities"] }); };
  const [tab, setTab] = useState<"content" | "publish" | "analytics">(x.status === "published" ? "analytics" : "content");
  const [del, setDel] = useState(false); const [hw, setHw] = useState(false);
  const act = async (path: string, body?: any, msg?: string) => { try { const r = await api.post(`/activities/${x.id}/${path}`, body); if (msg) t.ok(msg); refresh(); return r; } catch (e) { t.err(e); } };
  if (x.status === "generating") return <div className="space-y-4"><PageHeader icon="puzzle" tone="lilac" back="/teach/activities" title={x.title} /><div className="card flex items-center gap-3 p-6 font-semibold"><PxDots className="bg-primary" /> Building your {x.label.toLowerCase()} from the material…</div></div>;
  return (
    <div className="space-y-4">
      <PageHeader icon="puzzle" tone="lilac" back="/teach/activities" title={x.title} sub={<span className="flex flex-wrap items-center gap-2"><StatusChip s={x.status} /> {x.label} · {x.difficulty}{x.material && <> · from <Link className="link" to={`/materials/${x.material.id}`}>{x.material.title}</Link></>}</span>}
        actions={<>
          {x.status !== "failed" && <button className="btn btn-soft btn-sm" onClick={() => setHw(true)}>Set as homework</button>}
          <button className="btn btn-ghost btn-sm" onClick={async () => { const r = await act("duplicate", undefined, "Copied as a new draft."); if (r) nav(`/teach/activities/${r.id}`); }}>Duplicate</button>
          <button className="btn btn-ghost btn-sm text-danger" onClick={() => setDel(true)}>Delete</button>
        </>} />
      {x.status === "failed" && <div className="card bg-danger-soft p-4"><p className="font-semibold">{x.error}</p>{x.material_id && <button className="btn btn-soft btn-sm mt-2" onClick={() => act("regenerate", {}, "Trying again…")}>Try again</button>}</div>}
      {x.notes?.length > 0 && <div className="card bg-info-soft p-3 text-sm"><ul className="list-disc pl-5">{x.notes.map((n: string, i: number) => <li key={i}>{n}</li>)}</ul></div>}
      {x.status !== "failed" && <>
        <Tabs tabs={[["content", "Review & edit"], ["publish", "Publish"], ["analytics", "Results"]]} value={tab} onChange={setTab} />
        {tab === "content" && <ContentEditor x={x} onSaved={refresh} onRegenerate={(b: any) => act("regenerate", b, "Regenerating…")} />}
        {tab === "publish" && <PublishPanel x={x} onDone={refresh} />}
        {tab === "analytics" && <ActivityAnalytics id={x.id} />}
      </>}
      <Confirm open={del} danger title="Delete this activity?" confirmLabel="Delete" onClose={() => setDel(false)} onConfirm={async () => { try { const r = await api.del(`/activities/${x.id}`); t.ok(r.archived ? "Archived — students' results are kept." : "Deleted."); qc.invalidateQueries({ queryKey: ["t-activities"] }); nav("/teach/activities"); } catch (e) { t.err(e); } }}>If students have played it, it's archived instead so their results are kept.</Confirm>
      <ToHomework open={hw} x={x} onClose={() => setHw(false)} />
    </div>
  );
}

// Field layouts per item kind: [key, label, kind]
const FIELDS: Record<string, [string, string, "text" | "area" | "list" | "bool" | "options"][]> = {
  flashcards: [["front", "Front", "text"], ["back", "Back", "area"]],
  matching: [["left", "Left", "text"], ["right", "Matches", "area"]],
  mcq: [["prompt", "Question", "area"], ["options", "Options", "options"], ["explanation", "Explanation", "area"]],
  truefalse: [["statement", "Statement", "area"], ["answer", "Answer", "bool"], ["explanation", "Explanation", "area"]],
  fill: [["text", "Sentence (use ___ for the gap)", "area"], ["answers", "Accepted answers (one per line)", "list"], ["explanation", "Explanation", "area"]],
  short: [["prompt", "Question", "area"], ["answer", "Answer", "text"], ["alternatives", "Also accept (one per line)", "list"], ["explanation", "Explanation", "area"]],
  ordering: [["prompt", "Title", "text"], ["steps", "Steps in the right order (one per line)", "list"]],
  crossword: [["answer", "Answer", "text"], ["clue", "Clue", "area"]],
  wordsearch: [["word", "Word", "text"], ["clue", "Clue (optional)", "area"]],
};
const blank = (kind: string): any => ({ flashcards: { front: "", back: "" }, matching: { left: "", right: "" }, mcq: { prompt: "", options: [{ id: "a", text: "" }, { id: "b", text: "" }], correct: ["a"] }, truefalse: { statement: "", answer: true }, fill: { text: "", answers: [] }, short: { prompt: "", answer: "", alternatives: [] }, ordering: { prompt: "", steps: ["", ""] }, crossword: { answer: "", clue: "" }, wordsearch: { word: "", clue: "" }, categorise: { prompt: "Drag each item into the right group.", categories: [{ name: "", members: [] }, { name: "", members: [] }] } } as any)[kind];

// Question activities can be split into levels (sections), each with its own difficulty and an optional pass mark to open the next.
const LEVEL_TYPES = ["practice", "mcq", "truefalse", "fill", "short"];
const newSectionId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** Keep questions grouped level by level (stable within a level). */
const byLevel = (items: any[], sections: any[]) => {
  if (!sections.length) return items;
  const at = (id: string) => { const k = sections.findIndex((s) => s.id === id); return k < 0 ? 0 : k; };
  return [...items].sort((a, b) => at(a.section) - at(b.section));
};

function ContentEditor({ x, onSaved, onRegenerate }: { x: any; onSaved: () => void; onRegenerate: (b: any) => void }) {
  const [items, setItems] = useState<any[]>(() => structuredClone(x.content.items));
  const [sections, setSectionsRaw] = useState<any[]>(() => structuredClone(x.content.sections ?? []));
  const [passPct, setPassPctRaw] = useState<string>(x.content.passPct != null ? String(x.content.passPct) : "");
  const [meta, setMeta] = useState({ title: x.title, difficulty: x.difficulty, purpose: x.purpose, timeLimitMin: x.settings?.timeLimitMin ?? "", instructions: x.settings?.instructions ?? "" });
  const [dirty, setDirty] = useState(false); const [busy, setBusy] = useState(false); const t = useToast();
  useEffect(() => { setItems(structuredClone(x.content.items)); setSectionsRaw(structuredClone(x.content.sections ?? [])); setPassPctRaw(x.content.passPct != null ? String(x.content.passPct) : ""); setDirty(false); }, [x.updated_at]);
  useEffect(() => { setMeta((m) => ({ ...m, instructions: x.settings?.instructions ?? "" })); }, [x.settings?.instructions]);
  const locked = x.players > 0 || x.locked;
  const canLevel = LEVEL_TYPES.includes(x.type);
  const upd = (i: number, patch: any) => { setItems(items.map((it, j) => (j === i ? { ...it, ...patch } : it))); setDirty(true); };
  const setSections = (next: any[], nextItems = items) => { setSectionsRaw(next); setItems(byLevel(nextItems, next)); setDirty(true); };
  const setPassPct = (v: string) => { setPassPctRaw(v); setDirty(true); };
  const startLevels = () => { const s0 = { id: newSectionId(), title: "Level 1", difficulty: meta.difficulty }; setSections([s0], items.map((it) => ({ ...it, section: s0.id }))); };
  const addLevel = () => setSections([...sections, { id: newSectionId(), title: `Level ${sections.length + 1}`, difficulty: (["easy", "medium", "hard"] as const)[Math.min(2, sections.length)] }]);
  const removeLevel = (j: number) => {
    const gone = sections[j].id; const rest = sections.filter((_, m) => m !== j);
    if (!rest.length) { setPassPctRaw(""); setSections([], items.map(({ section: _s, ...it }) => it)); return; }
    const to = rest[Math.max(0, j - 1)].id; // its questions join the level before it
    setSections(rest, items.map((it) => (it.section === gone ? { ...it, section: to } : it)));
  };
  const moveLevel = (j: number, d: -1 | 1) => { const k = j + d; if (k < 0 || k >= sections.length) return; const next = [...sections]; [next[j], next[k]] = [next[k], next[j]]; setSections(next); };
  const save = async () => {
    setBusy(true);
    try {
      const content = { ...x.content, items, sections: sections.length ? sections : null, passPct: sections.length > 1 && passPct !== "" ? Number(passPct) : null };
      const r = await api.patch(`/activities/${x.id}`, { title: meta.title, difficulty: meta.difficulty, purpose: meta.purpose, timeLimitMin: meta.timeLimitMin === "" ? null : Number(meta.timeLimitMin), instructions: meta.instructions.trim() || null, ...(dirty ? { content } : {}) });
      t.ok(r.dropped?.length ? `Saved. ${r.dropped.length} item(s) couldn't fit the grid: ${r.dropped.join(", ")}` : "Saved."); setDirty(false); onSaved();
    } catch (e) { t.err(e); } finally { setBusy(false); }
  };
  const addKind = x.type === "practice" ? null : x.type;
  const add = (kind: string) => { setItems([...items, { id: `q${Date.now().toString(36)}`, ...(x.type === "practice" ? { kind } : {}), ...(sections.length ? { section: sections[sections.length - 1].id } : {}), ...blank(kind) }]); setDirty(true); };
  return (
    <div className="space-y-4">
      <Section title="Settings" icon="gear" tone="lilac">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Title"><input className="input" value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} /></Field>
          <Field label="Difficulty"><select className="input" value={meta.difficulty} onChange={(e) => setMeta({ ...meta, difficulty: e.target.value })}>{["easy", "medium", "hard"].map((d) => <option key={d}>{d}</option>)}</select></Field>
          <Field label="Purpose"><select className="input" value={meta.purpose} onChange={(e) => setMeta({ ...meta, purpose: e.target.value })}>{["practice", "revision", "challenge", "homework"].map((d) => <option key={d}>{d}</option>)}</select></Field>
          <Field label="Time limit (min, optional)"><input className="input" type="number" min={1} max={180} value={meta.timeLimitMin} onChange={(e) => setMeta({ ...meta, timeLimitMin: e.target.value })} /></Field>
        </div>
        <div className="mt-3"><NotesEditor label="Instructions / notes for students (optional)" value={meta.instructions} onChange={(v) => setMeta({ ...meta, instructions: v })}
          placeholder={"What to do, tips, or links to read first. For example:\n- Read [the notes](https://…) before you start\n- **Level 2** needs full sentences"}
          hint="Students see this before they start and can open it while they work. Use the buttons for bold, italic, bullet points and links." /></div>
      </Section>
      {canLevel && <Section title="Levels" icon="target" tone="peach">
        {!sections.length ? <div className="flex flex-wrap items-center gap-3">
          <p className="flex-1 text-sm text-muted">Split the questions into levels (for example Level 1, 2 and 3), each with its own difficulty. You can make students reach a pass mark on one level before the next opens.</p>
          {!locked && <button className="btn btn-soft btn-sm" onClick={startLevels}>Group into levels</button>}
        </div> : <>
          <ul className="space-y-2">{sections.map((sec, j) => (
            <li key={sec.id} className="flex flex-wrap items-center gap-2 pxc border-2 border-edge p-2">
              <span className="grid h-6 min-w-[24px] place-items-center bg-peach-soft text-xs font-semibold">{j + 1}</span>
              <input className="input h-8 w-auto flex-1 font-semibold" disabled={locked} aria-label={`Level ${j + 1} name`} value={sec.title} onChange={(e) => setSections(sections.map((s, m) => (m === j ? { ...s, title: e.target.value } : s)))} />
              <select className="input h-8 w-auto" disabled={locked} aria-label={`Level ${j + 1} difficulty`} value={sec.difficulty ?? ""} onChange={(e) => setSections(sections.map((s, m) => (m === j ? { ...s, difficulty: e.target.value || null } : s)))}><option value="">No difficulty</option>{["easy", "medium", "hard"].map((d) => <option key={d} value={d}>{d}</option>)}</select>
              <span className="text-xs text-muted">{((n) => `${n} question${n === 1 ? "" : "s"}`)(items.filter((it) => it.section === sec.id).length)}</span>
              {!locked && <span className="ml-auto flex gap-1">
                <button className="btn btn-ghost btn-sm" disabled={j === 0} onClick={() => moveLevel(j, -1)} aria-label={`Move ${sec.title} up`}>↑</button>
                <button className="btn btn-ghost btn-sm" disabled={j === sections.length - 1} onClick={() => moveLevel(j, 1)} aria-label={`Move ${sec.title} down`}>↓</button>
                <button className="btn btn-ghost btn-sm text-danger" onClick={() => removeLevel(j)} aria-label={`Remove ${sec.title}`}>Remove</button>
              </span>}
            </li>))}</ul>
          {!locked && sections.length < 10 && <button className="btn btn-soft btn-sm mt-2" onClick={addLevel}>+ Level</button>}
          {sections.length > 1 && <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <label className="flex items-center gap-2 font-semibold"><input type="checkbox" disabled={locked} checked={passPct !== ""} onChange={(e) => setPassPct(e.target.checked ? "80" : "")} /> Only open the next level after a pass mark of</label>
            <input className="input h-8 w-20" type="number" min={1} max={100} disabled={locked || passPct === ""} aria-label="Pass mark (%)" value={passPct} onChange={(e) => setPassPct(e.target.value)} /> %
          </div>}
          <p className="mt-2 text-xs text-muted">{passPct !== "" && sections.length > 1 ? "Students check each level when they've answered it. They see their score but not which answers were wrong, and can change answers and check again until they pass. Questions in levels they haven't opened count as unanswered." : "Use the level picker on each question to move it. Removing a level moves its questions into the level above."}</p>
        </>}
      </Section>}
      <Section title={`Questions (${items.length})`} action={!locked && x.material_id && <button className="btn btn-ghost btn-sm" onClick={() => onRegenerate({})}>Regenerate from material</button>}>
        <p className="mb-3 text-sm text-muted">{x.generated_by === "manual" ? "Type your questions below, then save." : <>Check each item against its source. Edit anything that isn't quite right{locked ? "" : ", or remove it"}.</>}</p>
        {!items.length && <p className="mb-3 pxc bg-sunken p-3 text-sm">No questions yet. Use the button{x.type === "practice" ? "s" : ""} below to add one.</p>}
        {locked && <p className="mb-3 pxc bg-warn-soft p-2 text-sm font-semibold">Students have played this activity, so the questions are locked. Duplicate it to make changes.</p>}
        <ol className="space-y-3">
          {items.map((it, i) => {
            const kind = x.type === "practice" ? it.kind : x.type;
            const sec = sections.find((s) => s.id === it.section) ?? sections[0];
            const head = sec && (i === 0 || (sections.find((s) => s.id === items[i - 1].section) ?? sections[0]).id !== sec.id);
            return (
              <React.Fragment key={it.id ?? i}>
              {head && <li className="flex items-center gap-2 pt-2 font-semibold"><Icon name="target" size={14} />{sec.title || "Untitled level"}{sec.difficulty && <Chip>{sec.difficulty}</Chip>}</li>}
              <li className="pxc border-2 border-edge p-3">
                <div className="mb-2 flex items-center gap-2"><span className="grid h-6 min-w-[24px] place-items-center bg-primary-soft text-xs font-semibold">{i + 1}</span>{x.type === "practice" && <Chip>{PRACTICE_KINDS.find(([k]) => k === kind)?.[1] ?? kind}</Chip>}
                  {sections.length > 1 && <select className="input h-8 w-auto text-xs" disabled={locked} aria-label={`Level for item ${i + 1}`} value={sec.id} onChange={(e) => { setItems(byLevel(items.map((q, j) => (j === i ? { ...q, section: e.target.value } : q)), sections)); setDirty(true); }}>{sections.map((s) => <option key={s.id} value={s.id}>{s.title || "Untitled level"}</option>)}</select>}
                  {!locked && <button className="btn btn-ghost btn-sm ml-auto text-danger" onClick={() => { setItems(items.filter((_, j) => j !== i)); setDirty(true); }} aria-label={`Remove item ${i + 1}`}>Remove</button>}</div>
                {kind === "categorise" ? <CategoriseEdit it={it} disabled={locked} onChange={(p) => upd(i, p)} /> :
                  <div className="grid gap-2 sm:grid-cols-2">{(FIELDS[kind] ?? []).map(([k, label, ty]) => <ItemField key={k} it={it} k={k} label={label} ty={ty} disabled={locked} onChange={(p) => upd(i, p)} />)}</div>}
                {it.source && <details className="mt-2 text-xs text-muted"><summary className="cursor-pointer font-semibold">Source in material</summary><blockquote className="mt-1 whitespace-pre-wrap border-l-4 border-edge pl-2">{it.source}</blockquote></details>}
              </li>
              </React.Fragment>
            );
          })}
        </ol>
        {!locked && addKind && (FIELDS[addKind] || addKind === "categorise") && <button className="btn btn-soft btn-sm mt-3" onClick={() => add(addKind)}>+ Add item</button>}
        {!locked && x.type === "practice" && <div className="mt-3 flex flex-wrap gap-2">{PRACTICE_KINDS.map(([k, l]) => <button key={k} className="btn btn-soft btn-sm" onClick={() => add(k)}>+ {l}</button>)}</div>}
      </Section>
      <div className="sticky bottom-2 flex justify-end"><button className="btn btn-primary shadow-lg" disabled={busy} onClick={save}>{busy ? "Saving…" : dirty ? "Save changes" : "Save settings"}</button></div>
    </div>
  );
}

function ItemField({ it, k, label, ty, disabled, onChange }: { it: any; k: string; label: string; ty: string; disabled: boolean; onChange: (p: any) => void }) {
  if (ty === "bool") return <Field label={label}><select className="input" disabled={disabled} value={String(it[k])} onChange={(e) => onChange({ [k]: e.target.value === "true" })}><option value="true">True</option><option value="false">False</option></select></Field>;
  if (ty === "list") return <Field label={label}><textarea className="input min-h-[70px]" disabled={disabled} value={(it[k] ?? []).join("\n")} onChange={(e) => onChange({ [k]: e.target.value.split("\n") })} onBlur={(e) => onChange({ [k]: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) })} /></Field>;
  if (ty === "options") return (
    <div className="sm:col-span-2"><p className="mb-1 text-sm font-semibold">{label} <span className="font-normal text-muted">(tick the correct one{it.correct?.length > 1 ? "s" : ""})</span></p>
      <ul className="space-y-1">{(it.options ?? []).map((o: any, j: number) => (
        <li key={o.id} className="flex items-center gap-2">
          <input type="checkbox" disabled={disabled} checked={it.correct?.includes(o.id)} aria-label={`Option ${o.id} correct`} onChange={(e) => onChange({ correct: e.target.checked ? [...(it.correct ?? []), o.id] : it.correct.filter((c: string) => c !== o.id) })} />
          <span className="w-5 font-semibold">{o.id}</span>
          <input className="input h-8" disabled={disabled} value={o.text} onChange={(e) => onChange({ options: it.options.map((p: any, m: number) => (m === j ? { ...p, text: e.target.value } : p)) })} />
          {!disabled && it.options.length > 2 && <button className="btn btn-ghost btn-sm" onClick={() => onChange({ options: it.options.filter((_: any, m: number) => m !== j), correct: it.correct.filter((c: string) => c !== o.id) })} aria-label="Remove option"><Icon name="close" size={12} /></button>}
        </li>))}</ul>
      {!disabled && it.options.length < 6 && <button className="btn btn-ghost btn-sm mt-1" onClick={() => { const nid = "abcdef".split("").find((c) => !it.options.some((o: any) => o.id === c))!; onChange({ options: [...it.options, { id: nid, text: "" }] }); }}>+ Option</button>}
    </div>);
  return <Field label={label}>{ty === "area" ? <textarea className="input min-h-[60px]" disabled={disabled} value={it[k] ?? ""} onChange={(e) => onChange({ [k]: e.target.value })} /> : <input className="input" disabled={disabled} value={it[k] ?? ""} onChange={(e) => onChange({ [k]: e.target.value })} />}</Field>;
}

function CategoriseEdit({ it, disabled, onChange }: { it: any; disabled: boolean; onChange: (p: any) => void }) {
  const cats = it.categories ?? [];
  const setCat = (j: number, p: any) => onChange({ categories: cats.map((c: any, m: number) => (m === j ? { ...c, ...p } : c)) });
  return (
    <div className="space-y-2">
      <Field label="Instructions"><input className="input" disabled={disabled} value={it.prompt ?? ""} onChange={(e) => onChange({ prompt: e.target.value })} /></Field>
      <div className="grid gap-2 sm:grid-cols-2">{cats.map((c: any, j: number) => (
        <div key={j} className="pxc bg-sunken p-2">
          <div className="flex gap-1"><input className="input h-8 font-semibold" disabled={disabled} placeholder="Group name" value={c.name} onChange={(e) => setCat(j, { name: e.target.value })} />{!disabled && cats.length > 2 && <button className="btn btn-ghost btn-sm" onClick={() => onChange({ categories: cats.filter((_: any, m: number) => m !== j) })} aria-label="Remove group"><Icon name="close" size={12} /></button>}</div>
          <textarea className="input mt-1 min-h-[80px]" disabled={disabled} placeholder="One item per line" value={(c.members ?? []).join("\n")} onChange={(e) => setCat(j, { members: e.target.value.split("\n") })} onBlur={(e) => setCat(j, { members: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) })} />
        </div>))}</div>
      {!disabled && cats.length < 5 && <button className="btn btn-ghost btn-sm" onClick={() => onChange({ categories: [...cats, { name: "", members: [] }] })}>+ Group</button>}
    </div>
  );
}

function PublishPanel({ x, onDone }: { x: any; onDone: () => void }) {
  const current = useMemo(() => Object.fromEntries(x.classes.map((c: any) => [c.class_id, c.due_at ? isoLocalInput(new Date(c.due_at)) : ""])), [x.classes]);
  const [sel, setSel] = useState<Record<string, string | undefined>>(current);
  const [busy, setBusy] = useState(false); const t = useToast();
  const chosen = Object.entries(sel).filter(([, v]) => v !== undefined);
  const go = async () => {
    setBusy(true);
    try { await api.post(`/activities/${x.id}/publish`, { classes: chosen.map(([class_id, due]) => ({ class_id, due_at: due ? new Date(due).toISOString() : null })) }); t.ok("Published — students have been notified."); onDone(); }
    catch (e) { t.err(e); } finally { setBusy(false); }
  };
  const unpub = async (class_id?: string) => { try { await api.post(`/activities/${x.id}/unpublish`, class_id ? { class_id } : {}); t.ok("Unpublished."); onDone(); } catch (e) { t.err(e); } };
  return (
    <Section title="Publish to classes" icon="rocket" tone="primary">
      {!x.available_classes.length ? <p className="text-muted">You don't teach any classes in this course.</p> : (
        <ul className="space-y-2">{x.available_classes.map((k: any) => {
          const on = sel[k.id] !== undefined; const live = current[k.id] !== undefined;
          return (
            <li key={k.id} className="flex flex-wrap items-center gap-3 pxc border-2 border-edge p-2">
              <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={on} onChange={(e) => setSel({ ...sel, [k.id]: e.target.checked ? "" : undefined })} />{k.name}</label>
              {live && <Chip tone="success">Live</Chip>}
              {on && <label className="flex items-center gap-1 text-sm">Due (optional) <input className="input h-8 w-auto" type="datetime-local" value={sel[k.id] ?? ""} onChange={(e) => setSel({ ...sel, [k.id]: e.target.value })} /></label>}
              {live && <button className="btn btn-ghost btn-sm ml-auto" onClick={() => unpub(k.id)}>Unpublish</button>}
            </li>);
        })}</ul>
      )}
      <div className="mt-3 flex gap-2"><button className="btn btn-primary" disabled={!chosen.length || busy} onClick={go}>{x.status === "published" ? "Update" : "Publish"}</button>{x.status === "published" && <button className="btn btn-ghost" onClick={() => unpub()}>Unpublish everywhere</button>}</div>
      <p className="mt-2 text-xs text-muted">Publishing confirms you've reviewed the content. Students in the chosen classes get a notification.</p>
    </Section>
  );
}

function ActivityAnalytics({ id }: { id: string }) {
  const q = useQuery({ queryKey: ["act-analytics", id], queryFn: () => api.get(`/activities/${id}/analytics`) });
  return <Query q={q}>{(a: any) => !a.attempts ? <Empty title="No results yet">Once students play, you'll see completion, average scores and the hardest questions here.</Empty> : (
    <div className="space-y-4">
      <Cols cols={{ xs: 1, sm: 4 }}>
        <Stat label="Completed" value={`${a.completed}/${a.assigned}`} icon="users" />
        <Stat label="Attempts" value={a.attempts} icon="refresh" tone="lilac" />
        <Stat label="Average" value={a.average != null ? `${a.average}%` : "—"} icon="chart" tone="success" />
        <Stat label="Avg time" value={a.avg_time_sec ? fmtDuration(a.avg_time_sec) : "—"} icon="clock" tone="warn" />
      </Cols>
      <Section title="Hardest first" icon="target" tone="pink">
        <table className="tbl"><thead><tr><th>Question</th><th className="w-32">Right</th></tr></thead><tbody>
          {a.items.map((i: any) => <tr key={i.id}><td>{i.section && <Chip>{i.section}</Chip>} {i.question}</td><td>{i.total ? <span className={i.right / i.total < 0.5 ? "font-semibold text-danger" : ""}>{i.right}/{i.total} ({Math.round((i.right / i.total) * 100)}%)</span> : "—"}</td></tr>)}
        </tbody></table>
      </Section>
      <Section title="Recent attempts" icon="clock" tone="sky"><table className="tbl"><thead><tr><th>Student</th><th>Score</th><th>Time</th><th>When</th></tr></thead><tbody>
        {a.recent.map((r: any, i: number) => <tr key={i}><td>{r.name}</td><td>{r.score}/{r.max}</td><td>{fmtDuration(r.time_spent_sec ?? 0)}</td><td>{relTime(r.finished_at)}</td></tr>)}
      </tbody></table></Section>
    </div>)}</Query>;
}

function ToHomework({ open, x, onClose }: { open: boolean; x: any; onClose: () => void }) {
  const [cls, setCls] = useState<string[]>([]); const [due, setDue] = useState(""); const [cat, setCat] = useState("homework");
  const [notes, setNotes] = useState(""); const [retry, setRetry] = useState(false); const [tries, setTries] = useState(3);
  const t = useToast(); const nav = useNavigate();
  const go = async () => { try { const r = await api.post(`/activities/${x.id}/to-assignment`, { class_ids: cls, due_at: new Date(due).toISOString(), category: cat, instructions: notes.trim() || null, max_attempts: retry ? Math.min(10, Math.max(2, Number(tries) || 2)) : 1 }); t.ok("Draft homework created — check it and publish."); nav(`/teach/assignments/${r.id}/edit`); } catch (e) { t.err(e); } };
  return (
    <Modal open={open} onClose={onClose} wide title="Set as homework" footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!cls.length || !due} onClick={go}>Create draft</button></>}>
      <div className="space-y-3">
        <Field label="Classes">{x.available_classes.map((k: any) => <label key={k.id} className="flex items-center gap-2"><input type="checkbox" checked={cls.includes(k.id)} onChange={(e) => setCls(e.target.checked ? [...cls, k.id] : cls.filter((c) => c !== k.id))} />{k.name}</label>)}</Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Due"><input className="input" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
          <Field label="Type"><select className="input" value={cat} onChange={(e) => setCat(e.target.value)}><option value="homework">Homework</option><option value="quiz">Quiz</option></select></Field>
        </div>
        <NotesEditor label="Instructions for this homework (optional)" value={notes} onChange={setNotes} minRows={4} placeholder="e.g. Finish Level 1 and 2 by Friday. Read the notes first."
          hint={x.settings?.instructions ? "Students also see the activity's own instructions when they open it." : "Shown on the homework page. Tip: add notes to the activity itself (Review & edit) so practice players see them too."} />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={retry} onChange={(e) => setRetry(e.target.checked)} /> Students may retry</label>
          {retry && <label className="flex items-center gap-1">up to <input className="input h-8 w-16" type="number" min={2} max={10} value={tries} onChange={(e) => setTries(Number(e.target.value))} aria-label="Attempts allowed" /> attempts; the latest score counts</label>}
        </div>
        <p className="text-xs text-muted">Scores go into the gradebook. It's created as a draft so you can check it before students see it.</p>
      </div>
    </Modal>
  );
}

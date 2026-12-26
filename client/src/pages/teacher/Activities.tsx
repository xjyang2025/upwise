// Activities from materials: generated from the teacher's own content (never invented facts),
// always land as drafts, and only reach students when the teacher publishes them.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { isMulti, itemProblems, itemSummary, longestIsRight, optionLetter } from "../../lib/activityChecks";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDuration, isoLocalInput, relTime } from "../../lib/format";
import { Chip, Cols, Confirm, Empty, Field, Icon, Modal, NotesEditor, PageHeader, PxDots, Query, Section, Stat, StatusChip, Tabs, useToast } from "../../components/ui";
import { ActivityLibrary } from "./ActivityLibrary";
import { useMyCourses } from "./Materials";
import { TopicField, topicId } from "../../components/TopicField";
import { AnswerSheet } from "../../components/AnswerSheet";
import { ImportQuestionsModal, TransferModal, canImport } from "./QuestionTools";
import { VideoLinkNote, VideoTrouble } from "../../components/Videos";
import { clock, readClock, VideoPlayer, type VideoHandle } from "../../components/VideoPlayer";
import { videoOf } from "../../lib/video";
import { useT } from "../../lib/i18n";

export const TYPE_ICON: Record<string, string> = { flashcards: "cards", matching: "link", mcq: "list", truefalse: "check", fill: "pencil", short: "pencil", ordering: "list", categorise: "grid", crossword: "grid", wordsearch: "search", practice: "sparkle", video: "video" };

export function TeacherActivities() { const t = useT();
  const [sp, setSp] = useSearchParams();
  const [gen, setGen] = useState(!!sp.get("material") || !!sp.get("new"));
  return (
    <div>
      <PageHeader icon="puzzle" tone="lilac" title="Activities" sub="Games and practice made from your materials. New ones are drafts until you review and publish them." actions={<><Link className="btn btn-soft" to="/teach/quest-map"><Icon name="map" size={14} /> {t("Quest map")}</Link><button className="btn btn-primary" onClick={() => setGen(true)}><Icon name="sparkle" size={14} /> {t("New activity")}</button></>} />
      <ActivityLibrary onNew={() => setGen(true)} />
      <GenerateModal open={gen} materialId={sp.get("material")} preset={{ source: sp.get("new"), course_id: sp.get("course") }} onClose={() => { setGen(false); if (sp.get("material") || sp.get("new")) { ["material", "new", "course"].forEach((k) => sp.delete(k)); setSp(sp, { replace: true }); } }} />
    </div>
  );
}

// Types a teacher can sensibly write by hand. "Mini practice test" mixes question kinds.
const WRITE_TYPES = ["practice", "mcq", "fill", "truefalse", "short", "matching", "flashcards", "ordering", "categorise", "crossword", "wordsearch"];
const KEY_TYPES = ["practice", "mcq", "fill", "truefalse", "short"];
const PRACTICE_KINDS: [string, string][] = [["mcq", "Multiple choice"], ["fill", "Fill in the blank"], ["truefalse", "True or false"], ["short", "Short answer"], ["open", "Open question"]];

function GenerateModal({ open, onClose, materialId, preset }: { open: boolean; onClose: () => void; materialId: string | null; preset?: { source?: string | null; course_id?: string | null } }) { const t = useT();
  const types = useQuery({ queryKey: ["activity-types"], queryFn: () => api.get("/activities/types"), enabled: open });
  const mats = useQuery({ queryKey: ["materials"], queryFn: () => api.get("/materials"), enabled: open });
  const courses = useMyCourses();
  const startSource = materialId ? "material" : preset?.source === "material" || preset?.source === "text" ? preset.source : "write";
  const [f, setF] = useState<any>({ source: startSource, material_id: materialId ?? "", text: "", course_id: preset?.course_id ?? "", type: startSource === "write" ? "practice" : "flashcards", count: 10, difficulty: "medium", purpose: "practice", engine: "auto", focus: "", title: "", video_url: "" });
  const [topic, setTopic] = useState({ id: "", name: "" });
  useEffect(() => { if (materialId) setF((x: any) => ({ ...x, material_id: materialId, source: "material" })); }, [materialId]);
  useEffect(() => { if (open && (preset?.source || preset?.course_id)) setF((x: any) => ({ ...x, source: preset?.source === "material" || preset?.source === "text" ? preset.source : preset?.source ? "write" : x.source, course_id: preset?.course_id ?? x.course_id, type: preset?.source && !["material", "text"].includes(preset.source) ? "practice" : x.type })); }, [open, preset?.source, preset?.course_id]);
  const [busy, setBusy] = useState(false); const toast = useToast(); const nav = useNavigate(); const qc = useQueryClient();
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === "number" ? Number(e.target.value) : e.target.value });
  const ai = types.data?.ai;
  const go = async () => {
    setBusy(true);
    try {
      const topic_id = await topicId(course, topic); if (topic.id === "new") { setTopic({ id: topic_id!, name: "" }); qc.invalidateQueries({ queryKey: ["courses"] }); }
      if (f.source === "write") {
        const r = await api.post("/activities", { course_id: f.course_id, topic_id, ...(f.type === "video" ? { type: "practice", video_url: f.video_url.trim() } : { type: f.type }), title: f.title || undefined, difficulty: f.difficulty, purpose: f.purpose });
        qc.invalidateQueries({ queryKey: ["t-activities"] }); onClose(); nav(`/teach/activities/${r.id}`); return;
      }
      const body: any = { topic_id, type: f.type, count: f.count, difficulty: f.difficulty, purpose: f.purpose, engine: f.engine, focus: f.focus || undefined, title: f.title || undefined };
      if (f.source === "material") body.material_id = f.material_id; else { body.text = f.text; body.course_id = f.course_id; }
      const r = await api.post("/activities/generate", body);
      qc.invalidateQueries({ queryKey: ["t-activities"] }); onClose(); nav(`/teach/activities/${r.id}`);
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const material = f.source === "material" ? (mats.data ?? []).find((m: any) => m.id === f.material_id) : null;
  const course: string = f.source === "material" ? material?.course_id ?? "" : f.course_id;
  // Another course has other topics. A material brings its own.
  useEffect(() => { setTopic({ id: material?.topic_id ?? "", name: "" }); }, [course, material?.id]);
  const ok = topic.id === "new" && !topic.name.trim() ? false : f.source === "write" ? !!f.course_id && (f.type !== "video" || !!videoOf(f.video_url)) : f.source === "material" ? !!f.material_id : f.text.trim().length > 40 && !!f.course_id;
  const write = f.source === "write";
  const typeList = (types.data?.types ?? []).filter((ty: any) => !write || WRITE_TYPES.includes(ty.type)).sort((a: any, b: any) => (write ? WRITE_TYPES.indexOf(a.type) - WRITE_TYPES.indexOf(b.type) : 0));
  // A video activity is a mini test with a video on it, so it exists only among the ones a tutor writes.
  if (write && types.data) typeList.unshift({ type: "video", label: "Video" });
  return (
    <Modal open={open} onClose={onClose} wide title="New activity" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={!ok || busy} onClick={go}>{busy ? t("Starting…") : write ? t("Start writing") : t("Create draft")}</button></>}>
      <div className="space-y-3">
        <Tabs tabs={[["write", "Write my own"], ["material", "From a material"], ["text", "Paste text"]]} value={f.source} onChange={(v) => setF({ ...f, source: v, type: v === "write" ? "practice" : f.type === "video" ? "flashcards" : f.type })} />
        {write ? (<>
          <p className="text-sm text-muted">{t("Start with an empty draft and type the questions yourself. Pick")} <b>{t("Mini practice test")}</b> {t("to mix multiple choice, fill in the blanks, true or false, short answers and open questions in one set.")} {t("Already have a list? On the next screen,")} <b>{t("Import questions")}</b> {t("reads pasted text or a CSV, no AI needed.")}</p>
          <Field label="Course"><select className="input" value={f.course_id} onChange={set("course_id")}><option value="">{t("Choose…")}</option>{(courses.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        </>) : f.source === "material" ? (<>
          <Field label="Material" hint="Uploaded worksheets, notes and slides are turned into questions."><select className="input" value={f.material_id} onChange={set("material_id")}><option value="">{t("Choose…")}</option>{(mats.data ?? []).map((m: any) => <option key={m.id} value={m.id}>{m.course_name} · {m.title}</option>)}</select></Field>
          <p className="text-xs text-muted">{t("Not uploaded yet?")} <Link className="link" to="/teach/materials" onClick={onClose}>{t("Upload a material")}</Link>{t(", then come back here.")}</p>
        </>) : (<>
          <Field label="Course"><select className="input" value={f.course_id} onChange={set("course_id")}><option value="">{t("Choose…")}</option>{(courses.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="Text" hint="Definitions like “Term: meaning”, numbered steps and headed lists work best."><textarea className="input min-h-[8.75rem]" value={f.text} onChange={set("text")} /></Field>
        </>)}
        <TopicField course={course} value={topic} onChange={setTopic} hint="A topic is a stage on the quest map." />
        <div role="group" aria-label={t("Activity type")}><p className="label">{t("Activity type")}</p><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{typeList.map((ty: any) => <button key={ty.type} type="button" onClick={() => setF({ ...f, type: ty.type })} aria-pressed={f.type === ty.type} className={`btn btn-sm justify-start ${f.type === ty.type ? "btn-primary" : "btn-soft"}`}><Icon name={TYPE_ICON[ty.type] ?? "sparkle"} size={14} /> {t(ty.label)}</button>)}</div></div>
        {write && f.type === "video" && <div><Field label="Link to the video"><input className="input" type="url" inputMode="url" placeholder="https://" maxLength={2000} value={f.video_url} onChange={set("video_url")} /></Field><VideoLinkNote url={f.video_url} questions /></div>}
        {write ? <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Title (optional)"><input className="input" value={f.title} onChange={set("title")} /></Field>
          <Field label="Difficulty"><select className="input" value={f.difficulty} onChange={set("difficulty")}>{["easy", "medium", "hard"].map((d) => <option key={d} value={d}>{t(d)}</option>)}</select></Field>
          <Field label="Purpose"><select className="input" value={f.purpose} onChange={set("purpose")}>{["practice", "revision", "challenge", "homework"].map((d) => <option key={d} value={d}>{t(d)}</option>)}</select></Field>
        </div> : <>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="How many"><input className="input" type="number" min={1} max={30} value={f.count} onChange={set("count")} /></Field>
          <Field label="Difficulty"><select className="input" value={f.difficulty} onChange={set("difficulty")}>{["easy", "medium", "hard"].map((d) => <option key={d} value={d}>{t(d)}</option>)}</select></Field>
          <Field label="Purpose"><select className="input" value={f.purpose} onChange={set("purpose")}>{["practice", "revision", "challenge", "homework"].map((d) => <option key={d} value={d}>{t(d)}</option>)}</select></Field>
          <Field label="Engine"><select className="input" value={f.engine} onChange={set("engine")}><option value="auto">{t("Best available")}</option><option value="local">{t("From the text only")}</option><option value="ai" disabled={!ai?.configured}>{t("AI-assisted")}{ai?.configured ? "" : ` ${t("(not set up)")}`}</option></select></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title (optional)"><input className="input" value={f.title} onChange={set("title")} /></Field>
          <Field label="Focus (optional)" hint="e.g. “only the reflexive verbs”"><input className="input" value={f.focus} onChange={set("focus")} /></Field>
        </div>
        <p className="text-xs text-muted">{t("Every question links back to the sentence it came from. Nothing is published until you review it.")}{!ai?.configured && ` ${t("AI-assisted generation needs an API key (see README).")}`}</p>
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

function EditorView({ x }: { x: any }) { const t = useT();
  const qc = useQueryClient(); const toast = useToast(); const nav = useNavigate();
  const refresh = () => { qc.invalidateQueries({ queryKey: ["t-activity", x.id] }); qc.invalidateQueries({ queryKey: ["t-activities"] }); };
  const [tab, setTab] = useState<"content" | "publish" | "analytics">(x.status === "published" ? "analytics" : "content");
  const [del, setDel] = useState(false); const [hw, setHw] = useState(false);
  const editor = useRef<EditorHandle | null>(null);
  // Preview shows the saved version, so save first (a save with problems stops here and points at them).
  const preview = async () => { if (editor.current?.dirty() && !(await editor.current.save())) { setTab("content"); return; } nav(`/teach/activities/${x.id}/preview`); };
  // An answer key with the same questions, for online homework marked against a key.
  const toKey = async () => {
    if (editor.current?.dirty() && !(await editor.current.save())) { setTab("content"); return; }
    if (x.answer_key && !window.confirm(t("This activity is already linked to the answer key “{title}”. Make another one?", { title: x.answer_key.title }))) return;
    try { const r = await api.post(`/activities/${x.id}/to-answer-key`); toast.ok(r.skipped.length ? t("Made an answer key with {n} questions ({m} left out). Check it, then confirm it.", { n: r.items, m: r.skipped.length }) : t("Made an answer key with {n} questions. Check it, then confirm it.", { n: r.items })); refresh(); qc.invalidateQueries({ queryKey: ["answer-keys"] }); nav(`/teach/answer-keys/${r.id}`); }
    catch (e) { toast.err(e); }
  };
  const act = async (path: string, body?: any, msg?: string) => { try { const r = await api.post(`/activities/${x.id}/${path}`, body); if (msg) toast.ok(msg); refresh(); return r; } catch (e) { toast.err(e); } };
  if (x.status === "generating") return <div className="space-y-4"><PageHeader icon="puzzle" tone="lilac" back="/teach/activities" title={x.title} /><div className="card flex items-center gap-3 p-6 font-semibold"><PxDots className="bg-primary" /> {t("Building your {kind} from the material…", { kind: t(x.label).toLowerCase() })}</div></div>;
  return (
    <div className="space-y-4">
      <PageHeader icon="puzzle" tone="lilac" back="/teach/activities" title={x.title} sub={<span className="flex flex-wrap items-center gap-2"><StatusChip s={x.status} /> {t(x.label)}{x.content?.sections?.length ? ` · ${t(x.content.sections.length === 1 ? "{n} level" : "{n} levels", { n: x.content.sections.length })}` : ` · ${t(x.difficulty)}`}{x.material && <> {t("· from")} <Link className="link" to={`/materials/${x.material.id}`}>{x.material.title}</Link></>}{x.answer_key && <> · <Link className="link" to={`/teach/answer-keys/${x.answer_key.id}`}><Icon name="key" size={12} /> {t("Answer key: {title}", { title: x.answer_key.title })}</Link></>}</span>}
        actions={<>
          {x.status !== "failed" && x.content?.items?.length > 0 && <button className="btn btn-soft btn-sm" onClick={() => void preview()}><Icon name="eye" size={14} /> {t("Preview as student")}</button>}
          {x.status !== "failed" && <button className="btn btn-soft btn-sm" onClick={() => setHw(true)}>{t("Set as homework")}</button>}
          {x.status !== "failed" && KEY_TYPES.includes(x.type) && x.content?.items?.length > 0 && <button className="btn btn-ghost btn-sm" onClick={() => void toKey()}><Icon name="key" size={14} /> {t("Make an answer key")}</button>}
          <button className="btn btn-ghost btn-sm" onClick={async () => { const r = await act("duplicate", undefined, "Copied as a new draft."); if (r) nav(`/teach/activities/${r.id}`); }}>{t("Duplicate")}</button>
          <button className="btn btn-ghost btn-sm text-danger" onClick={() => setDel(true)}>{t("Delete")}</button>
        </>} />
      {x.status === "failed" && <div className="card bg-danger-soft p-4"><p className="font-semibold">{x.error}</p>{x.material_id && <button className="btn btn-soft btn-sm mt-2" onClick={() => act("regenerate", {}, "Trying again…")}>{t("Try again")}</button>}</div>}
      {x.notes?.length > 0 && <div className="card bg-info-soft p-3 text-sm"><ul className="list-disc pl-5">{x.notes.map((n: string, i: number) => <li key={i}>{n}</li>)}</ul></div>}
      {x.status !== "failed" && <>
        <Tabs tabs={[["content", "Review & edit"], ["publish", "Publish"], ["analytics", "Results"]]} value={tab} onChange={setTab} />
        {/* Kept mounted on other tabs so unsaved edits survive a look at Publish or Results. */}
        <div hidden={tab !== "content"}><ContentEditor x={x} handle={editor} onSaved={refresh} onRegenerate={(b: any) => act("regenerate", b, "Regenerating…")} /></div>
        {tab === "publish" && <PublishPanel x={x} onDone={refresh} />}
        {tab === "analytics" && <ActivityAnalytics id={x.id} />}
      </>}
      <Confirm open={del} danger title="Delete this activity?" confirmLabel="Delete" onClose={() => setDel(false)} onConfirm={async () => { try { const r = await api.del(`/activities/${x.id}`); toast.ok(r.archived ? "Archived — students' results are kept." : "Deleted."); qc.invalidateQueries({ queryKey: ["t-activities"] }); nav("/teach/activities"); } catch (e) { toast.err(e); } }}>{t("If students have played it, it's archived instead so their results are kept.")}</Confirm>
      <ToHomework open={hw} x={x} onClose={() => setHw(false)} />
    </div>
  );
}

// Field layouts per item kind: [key, label, kind]
const MARKING_HINT = "Marking ignores capitals and extra spaces, and allows a small spelling slip in longer words.";
const FIELDS: Record<string, [string, string, "text" | "area" | "list" | "bool" | "options", string?][]> = {
  flashcards: [["front", "Front", "text"], ["back", "Back", "area"]],
  matching: [["left", "Left", "text"], ["right", "Matches", "area"]],
  mcq: [["prompt", "Question", "area"], ["options", "Options", "options"], ["explanation", "Explanation", "area"]],
  truefalse: [["statement", "Statement", "area"], ["answer", "Answer", "bool"], ["explanation", "Explanation", "area"]],
  fill: [["text", "Sentence (use ___ for the gap)", "area"], ["answers", "Accepted answers (one per line)", "list", MARKING_HINT], ["explanation", "Explanation", "area"]],
  short: [["prompt", "Question", "area"], ["answer", "Answer", "text", MARKING_HINT], ["alternatives", "Also accept (one per line)", "list"], ["explanation", "Explanation", "area"]],
  open: [["prompt", "Question", "area"], ["answer", "A good answer (optional)", "area", "Students write in their own words and you read it under Results. It isn't scored. In homework it's worth 1 mark, which you give. Students see this with the answers."]],
  ordering: [["prompt", "Title", "text"], ["steps", "Steps in the right order (one per line)", "list"]],
  crossword: [["answer", "Answer", "text"], ["clue", "Clue", "area"]],
  wordsearch: [["word", "Word", "text"], ["clue", "Clue (optional)", "area"]],
};
// New multiple-choice questions start with four empty options and nothing ticked, so a forgotten tick can't mark a wrong answer right.
const blank = (kind: string): any => ({ flashcards: { front: "", back: "" }, matching: { left: "", right: "" }, mcq: { prompt: "", options: ["a", "b", "c", "d"].map((id) => ({ id, text: "" })), correct: [], multi: false }, truefalse: { statement: "", answer: true }, fill: { text: "", answers: [] }, short: { prompt: "", answer: "", alternatives: [] }, open: { prompt: "", answer: "" }, ordering: { prompt: "", steps: ["", ""] }, crossword: { answer: "", clue: "" }, wordsearch: { word: "", clue: "" }, categorise: { prompt: "Drag each item into the right group.", categories: [{ name: "", members: [] }, { name: "", members: [] }] } } as any)[kind];
const newId = () => `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** Gives every item an id (keys, jump links) and an explicit multiple-answers flag. */
const prepare = (items: any[]) => structuredClone(items).map((it: any) => ({ ...it, id: it.id ?? newId(), ...((it.kind ?? "") === "mcq" || Array.isArray(it.options) ? { multi: isMulti(it) } : {}) }));
const draftKey = (id: string) => `upwise.activityDraft.${id}`;
type Draft = { items: any[]; meta: any; video?: any; sections?: any[]; passPct?: string; base: string; at: number };
const readDraft = (id: string): Draft | null => { try { return JSON.parse(localStorage.getItem(draftKey(id)) ?? "null"); } catch { return null; } };

// Question activities can be split into levels (sections), each with its own difficulty and an optional pass mark to open the next.
const LEVEL_TYPES = ["practice", "mcq", "truefalse", "fill", "short"];
const newSectionId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** Keep questions grouped level by level (stable within a level). */
const byLevel = (items: any[], sections: any[]) => {
  if (!sections.length) return items;
  const at = (id: string) => { const k = sections.findIndex((s) => s.id === id); return k < 0 ? 0 : k; };
  return [...items].sort((a, b) => at(a.section) - at(b.section));
};

export type EditorHandle = { dirty: () => boolean; save: () => Promise<boolean> };

function ContentEditor({ x, onSaved, onRegenerate, handle }: { x: any; onSaved: () => void; onRegenerate: (b: any) => void; handle: React.MutableRefObject<EditorHandle | null> }) { const t = useT();
  const metaOf = (y: any) => ({ title: y.title, difficulty: y.difficulty, purpose: y.purpose, timeLimitMin: y.settings?.timeLimitMin ?? "", instructions: y.settings?.instructions ?? "", topic: { id: y.topic_id ?? "", name: "" } });
  const [items, setItemsRaw] = useState<any[]>(() => prepare(x.content.items));
  const [meta, setMetaRaw] = useState(() => metaOf(x));
  const [sections, setSectionsRaw] = useState<any[]>(() => structuredClone(x.content.sections ?? []));
  const [passPct, setPassPctRaw] = useState<string>(x.content.passPct != null ? String(x.content.passPct) : "");
  const [dirty, setDirty] = useState(false); const [busy, setBusy] = useState(false); const toast = useToast(); const qc = useQueryClient();
  const [tried, setTried] = useState(false);
  const [open, setOpen] = useState<Set<string>>(() => new Set(x.content.items.length <= 8 ? prepare(x.content.items).map((i: any) => i.id) : []));
  const [sel, setSel] = useState<string[]>([]); const [imp, setImp] = useState(false); const [xfer, setXfer] = useState(false); const [bulkDel, setBulkDel] = useState(false);
  const saved = new Set(x.content.items.map((i: any) => i.id));
  const [draft, setDraft] = useState<Draft | null>(() => { const d = readDraft(x.id); return d && (JSON.stringify(d.items) !== JSON.stringify(prepare(x.content.items).map((i: any) => ({ ...i }))) || JSON.stringify(d.meta) !== JSON.stringify(metaOf(x)) || JSON.stringify(d.video ?? null) !== JSON.stringify(x.content.video ?? null) || JSON.stringify(d.sections ?? []) !== JSON.stringify(x.content.sections ?? [])) ? d : null; });
  const [video, setVideoRaw] = useState<{ url: string; title: string } | null>(x.content.video ?? null); const player = useRef<VideoHandle | null>(null);
  const canPause = !!video && !!videoOf(video.url)?.pause;
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null); const [armed, setArmed] = useState<string | null>(null);
  const refs = useRef<Record<string, HTMLLIElement | null>>({});
  useEffect(() => { if (!dirty) { setItemsRaw(prepare(x.content.items)); setMetaRaw(metaOf(x)); setSectionsRaw(structuredClone(x.content.sections ?? [])); setVideoRaw(x.content.video ?? null); setPassPctRaw(x.content.passPct != null ? String(x.content.passPct) : ""); } setSel((s) => s.filter((id) => x.content.items.some((i: any) => i.id === id) || items.some((i) => i.id === id))); }, [x.updated_at]);
  const setItems = (v: any[]) => { setItemsRaw(v); setDirty(true); };
  const setMeta = (v: any) => { setMetaRaw(v); setDirty(true); };
  const locked = x.players > 0 || x.locked;
  const canLevel = LEVEL_TYPES.includes(x.type) && !video;
  // Questions sit in the order the video asks them; the ones for afterwards come last.
  const inOrder = (v: any[]) => (video ? [...v].sort((a, b) => ((a.at ?? Infinity) === (b.at ?? Infinity) ? 0 : (a.at ?? Infinity) - (b.at ?? Infinity))) : v);
  const setAt = (i: number, at: number | null) => setItems(inOrder(items.map((it, j) => (j === i ? { ...it, at } : it))));
  const setSections = (next: any[], nextItems = items) => { setSectionsRaw(next); setItems(byLevel(nextItems, next)); };
  const setPassPct = (v: string) => { setPassPctRaw(v); setDirty(true); };
  // Vocabulary and spelling quizzes: a small slip counts as wrong instead of being accepted.
  const [exactSpelling, setExactRaw] = useState<boolean>(!!x.content.exactSpelling);
  const setExact = (v: boolean) => { setExactRaw(v); setDirty(true); };
  // New levels start with no difficulty: "Easy → hard" below steps them up in one go.
  const startLevels = () => { const s0 = { id: newSectionId(), title: "Level 1", difficulty: null }; setSections([s0], items.map((it) => ({ ...it, section: s0.id }))); };
  const addLevel = () => setSections([...sections, { id: newSectionId(), title: `Level ${sections.length + 1}`, difficulty: null }]);
  /** easy, medium, hard spread over the levels in order (2 levels: easy, hard; 4: easy, medium, medium, hard …). */
  const stepUp = () => setSections(sections.map((s, j) => ({ ...s, difficulty: sections.length === 1 ? s.difficulty : (["easy", "medium", "hard"] as const)[Math.round((j / (sections.length - 1)) * 2)] })));
  /** Levels follow question order: the first questions go in Level 1, the next in Level 2 …, as evenly as possible. */
  const splitEvenly = () => { const per = items.length / sections.length; setSections(sections, items.map((it, i) => ({ ...it, section: sections[Math.min(sections.length - 1, Math.floor(i / per))].id }))); };
  const toLevel = (sid: string, ids: string[]) => { const set = new Set(ids); setItems(byLevel(items.map((q) => (set.has(q.id) ? { ...q, section: sid } : q)), sections)); };
  const removeLevel = (j: number) => {
    const gone = sections[j].id; const rest = sections.filter((_, m) => m !== j);
    if (!rest.length) { setPassPctRaw(""); setSections([], items.map(({ section: _s, ...it }) => it)); return; }
    const to = rest[Math.max(0, j - 1)].id; // its questions join the level before it
    setSections(rest, items.map((it) => (it.section === gone ? { ...it, section: to } : it)));
  };
  const moveLevel = (j: number, d: -1 | 1) => { const k = j + d; if (k < 0 || k >= sections.length) return; const next = [...sections]; [next[j], next[k]] = [next[k], next[j]]; setSections(next); };
  const kindOf = (it: any) => (x.type === "practice" ? it.kind : x.type);
  const problems = useMemo(() => items.map((it) => itemProblems(kindOf(it), it)), [items, t]);
  const longest = longestIsRight(kindOf, items), guessable = longest.length >= 3 && longest.length * 100 >= items.filter((it) => kindOf(it) !== "open").length * 60;
  const bad = problems.map((p, i) => (p.length ? i : -1)).filter((i) => i >= 0);

  // Keep a copy of unsaved work on this device, so a closed tab or a failed save loses nothing.
  useEffect(() => {
    if (!dirty) return;
    const h = window.setTimeout(() => { try { localStorage.setItem(draftKey(x.id), JSON.stringify({ items, meta, sections, passPct, video, base: x.updated_at, at: Date.now() })); } catch { /* storage full: the leave warning still protects the work */ } }, 600);
    return () => window.clearTimeout(h);
  }, [items, meta, sections, passPct, video, dirty]);
  // Warn before leaving with unsaved edits: closing or reloading the tab, and links inside the app.
  useEffect(() => {
    if (!dirty) return;
    const unload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    const click = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || e.defaultPrevented || e.metaKey || e.ctrlKey) return;
      if (!window.confirm(t("You have unsaved changes to these questions. Leave without saving?\n\nA copy stays on this device and you can restore it when you come back."))) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("beforeunload", unload); document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", unload); document.removeEventListener("click", click, true); };
  }, [dirty]);

  // Long lists stay light: opening a question closes the others (Expand all still opens everything).
  const single = items.length > 8;
  const openOnly = (id: string) => setOpen((o) => (single ? new Set([id]) : new Set(o).add(id)));
  const toggle = (id: string) => setOpen((o) => { if (o.has(id)) { const n = new Set(o); n.delete(id); return n; } return single ? new Set([id]) : new Set(o).add(id); });
  const jump = (i: number) => { const id = items[i]?.id; if (!id) return; openOnly(id); window.setTimeout(() => refs.current[id]?.scrollIntoView({ behavior: "smooth", block: "start" }), 30); };
  const save = async (): Promise<boolean> => {
    if (dirty && bad.length) {
      setTried(true); jump(bad[0]);
      toast.err(t(bad.length === 1 ? "Question {list} needs fixing before you can save." : "Questions {list} need fixing before you can save.", { list: `${bad.slice(0, 8).map((i) => i + 1).join(", ")}${bad.length > 8 ? "…" : ""}` }));
      return false;
    }
    setBusy(true);
    try {
      const content = { ...x.content, items, sections: sections.length ? sections : null, passPct: sections.length > 1 && passPct !== "" ? Number(passPct) : null, exactSpelling: exactSpelling || undefined, video: video ?? undefined };
      const topic_id = await topicId(x.course_id, meta.topic); if (meta.topic.id === "new") { setMetaRaw({ ...meta, topic: { id: topic_id!, name: "" } }); qc.invalidateQueries({ queryKey: ["courses"] }); }
      const r = await api.patch(`/activities/${x.id}`, { title: meta.title, topic_id, difficulty: meta.difficulty, purpose: meta.purpose, timeLimitMin: meta.timeLimitMin === "" ? null : Number(meta.timeLimitMin), instructions: meta.instructions.trim() || null, ...(dirty ? { content } : {}) });
      toast.ok(r.dropped?.length ? t("Saved. {n} item(s) couldn't fit the grid: {list}", { n: r.dropped.length, list: r.dropped.join(", ") }) : "Saved.");
      setDirty(false); setTried(false); localStorage.removeItem(draftKey(x.id)); setDraft(null); onSaved(); return true;
    } catch (e) { toast.err(e); setTried(true); return false; } finally { setBusy(false); }
  };
  handle.current = { dirty: () => dirty, save };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (!busy) void save(); } };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  });
  const upd = (i: number, patch: any) => setItems(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  // Moving a question past a level heading puts it in that level.
  const move = (from: number, to: number) => { if (to < 0 || to >= items.length || from === to) return; const c = [...items]; const [m] = c.splice(from, 1); c.splice(to, 0, sections.length ? { ...m, section: items[to].section } : m); setItems(inOrder(byLevel(c, sections))); };
  const addKind = x.type === "practice" ? null : x.type;
  const add = (kind: string) => { const id = newId(); setItems([...items, { id, ...(x.type === "practice" ? { kind } : {}), ...(sections.length ? { section: sections[sections.length - 1].id } : {}), ...(canPause && player.current?.duration() ? { at: Math.floor(player.current.time()) } : {}), ...blank(kind) }].sort(video ? (a, b) => ((a.at ?? Infinity) === (b.at ?? Infinity) ? 0 : (a.at ?? Infinity) - (b.at ?? Infinity)) : () => 0)); player.current?.pause(); openOnly(id); window.setTimeout(() => refs.current[id]?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); };
  const allOpen = items.length > 0 && items.every((it) => open.has(it.id));
  return (
    <div className={video ? "ve" : "space-y-4"}>
      {draft && <div className="card flex flex-wrap items-center gap-2 bg-warn-soft p-3 text-sm" role="alert">
        <Icon name="alert" size={16} /><span className="flex-1"><b>{t("Unsaved changes found")}</b> {t("from {when} on this device.", { when: relTime(new Date(draft.at).toISOString()) })}{draft.base !== x.updated_at && ` ${t("The activity has been saved since then, so check before you restore.")}`}</span>
        <button className="btn btn-primary btn-sm" onClick={() => { setItemsRaw(prepare(draft.items)); setMetaRaw({ ...metaOf(x), ...draft.meta }); if (draft.sections) setSectionsRaw(draft.sections); if (draft.video !== undefined) setVideoRaw(draft.video); if (draft.passPct !== undefined) setPassPctRaw(draft.passPct); setDirty(true); setDraft(null); setOpen(new Set()); toast.info("Restored. Save to keep these changes."); }}>{t("Restore")}</button>
        <button className="btn btn-ghost btn-sm" onClick={() => { localStorage.removeItem(draftKey(x.id)); setDraft(null); }}>{t("Discard")}</button>
      </div>}
      {video && <VideoPanel key={x.id} video={video} locked={locked} items={items} player={player} onChange={(v) => { setVideoRaw(v); setDirty(true); }} />}
      <Section className="ve-late" title="Settings" icon="gear" tone="lilac">
        <div className="grid gap-4 lg:grid-cols-2"><div className="grid content-start gap-3 sm:grid-cols-2">
          <Field label="Title"><input className="input" value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} /></Field>
          {sections.length ? <Field label="Difficulty"><p className="pt-2 text-sm text-muted">{t("Set for each level below.")}</p></Field>
            : <Field label="Difficulty"><select className="input" value={meta.difficulty} onChange={(e) => setMeta({ ...meta, difficulty: e.target.value })}>{["easy", "medium", "hard"].map((d) => <option key={d} value={d}>{t(d)}</option>)}</select></Field>}
          <Field label="Purpose"><select className="input" value={meta.purpose} onChange={(e) => setMeta({ ...meta, purpose: e.target.value })}>{["practice", "revision", "challenge", "homework"].map((d) => <option key={d} value={d}>{t(d)}</option>)}</select></Field>
          <TopicField course={x.course_id} value={meta.topic} onChange={(topic) => setMeta({ ...meta, topic })} hint={x.status === "published" ? "Published activities move to that stage of the quest map. Scores are kept." : "A topic is a stage on the quest map."} />
          <Field label="Time limit (min, optional)"><input className="input" type="number" min={1} max={180} value={meta.timeLimitMin} onChange={(e) => setMeta({ ...meta, timeLimitMin: e.target.value })} /></Field>
        </div>
        <div><NotesEditor label={t("Instructions / notes for students (optional)")} value={meta.instructions} onChange={(v) => setMeta({ ...meta, instructions: v })}
          placeholder={t("What to do, tips, or links to read first. For example:\n- Read [the notes](https://…) before you start\n- **Level 2** needs full sentences")}
          hint={t(video ? "This stays open beside the video, so it is a good place for a list of new words." : "Students see this before they start and can open it while they work. Use the buttons for bold, italic, bullet points and links.")} /></div></div>
      </Section>
      {canLevel && <Section title="Levels" icon="target" tone="peach">
        {!sections.length ? <div className="flex flex-wrap items-center gap-3">
          <p className="flex-1 text-sm text-muted">{t("Split the questions into levels (for example Level 1, 2 and 3), each with its own difficulty. You can make students reach a pass mark on one level before the next opens.")}</p>
          {!locked && <button className="btn btn-soft btn-sm" onClick={startLevels}>{t("Group into levels")}</button>}
        </div> : <>
          <ul className="space-y-2">{sections.map((sec, j) => (
            <li key={sec.id} className="flex flex-wrap items-center gap-2 pxc border border-edge p-2">
              <span className="grid h-6 min-w-[1.5rem] place-items-center bg-peach-soft text-xs font-semibold">{j + 1}</span>
              <input className="input h-8 w-auto flex-1 font-semibold" disabled={locked} aria-label={t("Level {n} name", { n: j + 1 })} value={sec.title} onChange={(e) => setSections(sections.map((s, m) => (m === j ? { ...s, title: e.target.value } : s)))} />
              <select className="input h-8 w-auto" disabled={locked} aria-label={t("Level {n} difficulty", { n: j + 1 })} value={sec.difficulty ?? ""} onChange={(e) => setSections(sections.map((s, m) => (m === j ? { ...s, difficulty: e.target.value || null } : s)))}><option value="">{t("No difficulty")}</option>{["easy", "medium", "hard"].map((d) => <option key={d} value={d}>{t(d)}</option>)}</select>
              <span className="text-xs text-muted">{((n) => t(n === 1 ? "{n} question" : "{n} questions", { n }))(items.filter((it) => it.section === sec.id).length)}</span>
              {!locked && <span className="ml-auto flex gap-1">
                <button className="btn btn-ghost btn-sm" disabled={j === 0} onClick={() => moveLevel(j, -1)} aria-label={t("Move {name} up", { name: sec.title })}>↑</button>
                <button className="btn btn-ghost btn-sm" disabled={j === sections.length - 1} onClick={() => moveLevel(j, 1)} aria-label={t("Move {name} down", { name: sec.title })}>↓</button>
                <button className="btn btn-ghost btn-sm text-danger" onClick={() => removeLevel(j)} aria-label={t("Remove {name}", { name: sec.title })}>{t("Remove")}</button>
              </span>}
            </li>))}</ul>
          {!locked && <div className="mt-2 flex flex-wrap gap-2">
            {sections.length < 10 && <button className="btn btn-soft btn-sm" onClick={addLevel}>{t("+ Level")}</button>}
            {sections.length > 1 && items.length > 0 && <button className="btn btn-ghost btn-sm" onClick={splitEvenly} title={t("The first questions go in Level 1, the next in Level 2, and so on.")}>{t("Split questions evenly, in order")}</button>}
            {sections.length > 1 && <button className="btn btn-ghost btn-sm" onClick={stepUp}>{t("Set difficulty easy → hard")}</button>}
          </div>}
          {sections.length > 1 && <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <label className="flex items-center gap-2 font-semibold"><input type="checkbox" disabled={locked} checked={passPct !== ""} onChange={(e) => setPassPct(e.target.checked ? "80" : "")} /> {t("Only open the next level after a pass mark of")}</label>
            <input className="input h-8 w-20" type="number" min={1} max={100} disabled={locked || passPct === ""} aria-label={t("Pass mark (%)")} value={passPct} onChange={(e) => setPassPct(e.target.value)} /> %
          </div>}
          <p className="mt-2 text-xs text-muted">{t(passPct !== "" && sections.length > 1 ? "Students check each level when they've answered it. Wrong answers are marked with a hint, and after a second wrong try they also see your explanation. They can change answers and check again until they pass. Questions in levels they haven't opened count as unanswered." : "Use the level picker on each question to move it, or tick several questions and use “Move to”. Removing a level moves its questions into the level above.")}</p>
        </>}
      </Section>}
      {["short", "fill", "practice"].includes(x.type) && <label className="ve-late flex items-start gap-2 px-1 text-sm"><input type="checkbox" className="mt-0.5" disabled={locked} checked={exactSpelling} onChange={(e) => setExact(e.target.checked)} /><span><b>{t("Spelling must be exact")}</b><span className="block text-xs text-muted">{t(exactSpelling ? "A typed answer with a spelling slip is marked wrong, and the student is told to check the spelling." : "Small spelling slips are accepted, and the student sees “Correct, but check the spelling: …”. Tick this for vocabulary and spelling quizzes.")}</span></span></label>}
      <Section icon="puzzle" tone="lilac" title={t("Questions ({n})", { n: items.length })} action={<div className="flex gap-1">{items.length > 1 && <button className="btn btn-ghost btn-sm" onClick={() => setOpen(allOpen ? new Set() : new Set(items.map((i) => i.id)))}>{allOpen ? t("Collapse all") : t("Expand all")}</button>}{!locked && x.material_id && <button className="btn btn-ghost btn-sm" onClick={() => onRegenerate({})}>{t("Regenerate from material")}</button>}</div>}>
        <p className="mb-3 text-sm text-muted">{x.generated_by === "manual" ? t("Type your questions below, then save.") : t(locked ? "Check each item against its source. Edit anything that isn't quite right." : "Check each item against its source. Edit anything that isn't quite right, or remove it.")}{!locked && items.length > 1 && ` ${t("Drag ⠿ or use the arrows to reorder.")}`}</p>
        {video && !locked && <p className="mb-3 text-sm text-muted">{t(canPause ? "Pause the video where you want a question, then add it. The video stops there and waits for an answer. Leave the time empty to ask after the video." : "Upwise can't pause this site's videos, so questions come after the video.")}</p>}
        {!items.length && <p className="mb-3 pxc bg-sunken p-3 text-sm">{t(x.type === "practice" ? "No questions yet. Use the buttons below to add one." : "No questions yet. Use the button below to add one.")}{canImport(x.type) && ` ${t("Or use Import questions to paste or upload a whole list.")}`}</p>}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {!locked && canImport(x.type) && <button className="btn btn-soft btn-sm" onClick={() => setImp(true)}><Icon name="upload" size={14} /> {t("Import questions")}</button>}
          {items.length > 0 && <button className="btn btn-ghost btn-sm" onClick={() => setSel(sel.length ? [] : items.filter((i) => !locked || saved.has(i.id)).map((i) => i.id))}>{sel.length ? t("Clear selection") : t("Select all")}</button>}
          {sel.length > 0 && <button className="btn btn-soft btn-sm" disabled={dirty || sel.some((id) => !saved.has(id))} title={dirty ? t("Save your changes first") : undefined} onClick={() => setXfer(true)}>{t("Copy or move {n} selected…", { n: sel.length })}</button>}
          {sel.length > 0 && !locked && sections.length > 1 && <label className="flex items-center gap-1 text-sm">{t("Move to")}
            <select className="input h-8 w-auto" aria-label={t("Move selected questions to a level")} value="" onChange={(e) => { if (e.target.value) { toLevel(e.target.value, sel); toast.ok(t(sel.length === 1 ? "Moved {n} question to {level}." : "Moved {n} questions to {level}.", { n: sel.length, level: sections.find((s) => s.id === e.target.value)?.title || t("Untitled level") })); } }}>
              <option value="">{t("Choose a level…")}</option>{sections.map((s) => <option key={s.id} value={s.id}>{s.title || t("Untitled level")}</option>)}</select></label>}
          {sel.length > 0 && !locked && <button className="btn btn-ghost btn-sm text-danger" onClick={() => setBulkDel(true)}><Icon name="trash" size={12} /> {t("Delete {n} selected", { n: sel.length })}</button>}
          {sel.length > 0 && dirty && <span className="text-xs text-muted">{t("Save your changes first, then copy or move.")}</span>}
        </div>
        {locked && <p className="mb-3 pxc bg-warn-soft p-2 text-sm font-semibold">{t("Students have played this activity, so the questions are locked. Duplicate it to make changes.")}</p>}
        {guessable && <div className="mb-3 flex flex-wrap items-center gap-2 pxc bg-warn-soft p-3 text-sm" role="note"><Icon name="alert" size={16} />
          <span className="min-w-[14rem] flex-1"><b>{t("Easy to guess.")}</b> {t("The right answer is the longest option in {n} of {total} questions, so a student can pass by always picking the longest. Make a wrong option just as long in:", { n: longest.length, total: items.length })}</span>
          <span className="flex flex-wrap gap-1">{longest.map((n) => <button key={n} type="button" className="btn btn-soft btn-sm num px-2" aria-label={t("Go to question {n}", { n: n + 1 })} onClick={() => jump(n)}>{n + 1}</button>)}</span></div>}
        <ol className={`grid items-start gap-3 ${video ? "" : "lg:grid-cols-2"}`}>
          {items.map((it, i) => {
            const kind = kindOf(it); const isOpen = open.has(it.id); const probs = problems[i];
            // A question being written for the first time isn't nagged until a save; anything else shows why it needs fixing.
            const showProbs = probs.length > 0 && (tried || !isOpen || saved.has(it.id));
            const sec = sections.find((s) => s.id === it.section) ?? sections[0];
            const head = sec && (i === 0 || (sections.find((s) => s.id === items[i - 1].section) ?? sections[0]).id !== sec.id);
            return (
              <React.Fragment key={it.id}>
              {head && <li className="col-span-full flex items-center gap-2 pt-2 font-semibold"><Icon name="target" size={14} />{sec.title || t("Untitled level")}{sec.difficulty && <Chip>{t(sec.difficulty)}</Chip>}</li>}
              <li ref={(el) => { refs.current[it.id] = el; }} data-testid={`question-${i + 1}`} style={{ scrollMarginTop: 80 }}
                className={`pxc min-w-0 border-2 p-3 ${isOpen && (FIELDS[kind] ?? []).length !== 2 && !video ? "lg:col-span-2" : ""} ${drag && drag.over === i && drag.from !== i ? "border-primary" : showProbs && tried ? "border-danger" : "border-edge"} ${drag?.from === i ? "opacity-50" : ""}`}
                draggable={!locked && armed === it.id}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; setDrag({ from: i, over: i }); }}
                onDragOver={(e) => { if (!drag) return; e.preventDefault(); if (drag.over !== i) setDrag({ ...drag, over: i }); }}
                onDrop={(e) => { e.preventDefault(); if (drag) move(drag.from, i); setDrag(null); setArmed(null); }}
                onDragEnd={() => { setDrag(null); setArmed(null); }}>
                <div className="flex items-center gap-2 max-sm:flex-wrap">
                  {(!locked || saved.has(it.id)) && <input type="checkbox" checked={sel.includes(it.id)} aria-label={t("Select item {n}", { n: i + 1 })} onChange={(e) => setSel(e.target.checked ? [...sel, it.id] : sel.filter((s) => s !== it.id))} />}
                  {!locked && items.length > 1 && <span className="cursor-grab select-none px-1 text-muted" title={t("Drag to reorder")} aria-hidden onMouseDown={() => setArmed(it.id)} onMouseUp={() => setArmed(null)}>⠿</span>}
                  <button type="button" className="flex min-w-0 flex-1 max-sm:min-w-[11rem] items-center gap-2 text-left" onClick={() => toggle(it.id)} aria-expanded={isOpen}>
                    <span className="grid h-6 min-w-[1.5rem] place-items-center bg-primary-soft text-xs font-semibold">{i + 1}</span>
                    {x.type === "practice" && <Chip>{t(PRACTICE_KINDS.find(([k]) => k === kind)?.[1] ?? kind)}</Chip>}
                    {!isOpen && <span className="truncate text-sm">{itemSummary(kind, it)}</span>}
                    {probs.length > 0 && <span className="shrink-0 text-xs font-semibold text-danger" title={probs.map((p) => t(p)).join(" ")}>{t("Needs fixing")}</span>}
                    <span className={`ml-auto shrink-0 text-muted transition ${isOpen ? "rotate-90" : ""}`}><Icon name="chevron" size={14} /></span>
                  </button>
                  {sections.length > 1 && <select className="input h-8 w-auto text-xs" disabled={locked} aria-label={t("Level for item {n}", { n: i + 1 })} value={sec.id} onChange={(e) => setItems(byLevel(items.map((q, j) => (j === i ? { ...q, section: e.target.value } : q)), sections))}>{sections.map((s) => <option key={s.id} value={s.id}>{s.title || t("Untitled level")}</option>)}</select>}
                  {!locked && <>
                    <button className="btn btn-ghost btn-sm px-2" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={t("Move question {n} up", { n: i + 1 })}>↑</button>
                    <button className="btn btn-ghost btn-sm px-2" disabled={i === items.length - 1} onClick={() => move(i, i + 1)} aria-label={t("Move question {n} down", { n: i + 1 })}>↓</button>
                    <button className="btn btn-ghost btn-sm text-danger" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label={t("Remove item {n}", { n: i + 1 })}>{t("Remove")}</button>
                  </>}
                </div>
                {showProbs && <ul className="mt-2 list-disc pl-6 text-sm text-danger" role="alert">{probs.map((p) => <li key={p}>{t(p)}</li>)}</ul>}
                {canPause && <PauseAt n={i + 1} at={it.at ?? null} locked={locked} player={player} onChange={(at) => setAt(i, at)} />}
                {isOpen && <div className="mt-2">
                  {kind === "categorise" ? <CategoriseEdit it={it} disabled={locked} onChange={(p) => upd(i, p)} /> :
                    <div className={`grid gap-2 sm:grid-cols-2 ${video ? "lg:grid-cols-1" : ""}`}>{(FIELDS[kind] ?? []).map(([k, label, ty, hint]) => <ItemField key={k} it={it} k={k} label={label} ty={ty} hint={hint} disabled={locked} onChange={(p) => upd(i, p)} />)}</div>}
                  {it.source && <details className="mt-2 text-xs text-muted"><summary className="cursor-pointer font-semibold">{t("Source in material")}</summary><blockquote className="mt-1 whitespace-pre-wrap border-l-4 border-edge pl-2">{it.source}</blockquote></details>}
                </div>}
              </li>
              </React.Fragment>
            );
          })}
        </ol>
        {!locked && addKind && (FIELDS[addKind] || addKind === "categorise") && <button className="btn btn-soft btn-sm mt-3" onClick={() => add(addKind)}>{t("+ Add item")}</button>}
        {!locked && x.type === "practice" && <div className="mt-3 flex flex-wrap gap-2">{PRACTICE_KINDS.map(([k, l]) => <button key={k} className="btn btn-soft btn-sm" onClick={() => add(k)}>+ {t(l)}</button>)}</div>}
      </Section>
      <div className="ve-last sticky bottom-2 z-10 flex flex-wrap items-center justify-end gap-2 pxc border border-edge bg-surface p-2 shadow-lg">
        {items.length > 3 && <nav aria-label={t("Jump to question")} className="flex w-full gap-1 overflow-x-auto pb-1">
          {items.map((it, i) => <button key={it.id} type="button" onClick={() => jump(i)} title={problems[i].length ? problems[i].map((p) => t(p)).join(" ") : itemSummary(kindOf(it), it)} aria-label={t(problems[i].length ? "Go to question {n} (needs fixing)" : "Go to question {n}", { n: i + 1 })}
            className={`h-7 min-w-[1.75rem] shrink-0 px-1 text-xs font-semibold pxc border-2 ${problems[i].length ? "border-danger bg-danger-soft text-danger-ink" : "border-edge hover:bg-sunken"}`}>{i + 1}</button>)}
        </nav>}
        <span className="mr-auto text-sm text-muted" aria-live="polite">{dirty ? <><b className="text-warn-ink">{t("Unsaved changes")}</b> · {t("a copy is kept on this device")}{bad.length ? ` · ${t("{n} to fix", { n: bad.length })}` : ""}</> : t("All changes saved")}</span>
        <button className="btn btn-primary" disabled={busy} onClick={() => void save()}>{busy ? t("Saving…") : dirty ? t("Save changes") : t("Save settings")}</button>
      </div>
      <ImportQuestionsModal open={imp} onClose={() => setImp(false)} x={x} current={items.length} onImport={(more) => { const add = prepare(more).map((q: any) => (sections.length ? { ...q, section: sections[sections.length - 1].id } : q)); setItems([...items, ...add]); if (items.length + add.length <= 8) setOpen((o) => { const n = new Set(o); add.forEach((q: any) => n.add(q.id)); return n; }); }} />
      <Confirm open={bulkDel} danger title={t(sel.length === 1 ? "Delete {n} question?" : "Delete {n} questions?", { n: sel.length })} confirmLabel="Delete" onClose={() => setBulkDel(false)}
        onConfirm={() => { const gone = new Set(sel); setItems(items.filter((q) => !gone.has(q.id))); setSel([]); setBulkDel(false); }}>
        {t("They're removed from this draft. Nothing changes for students until you save, and you can leave without saving to undo.")}</Confirm>
      <TransferModal open={xfer} onClose={() => setXfer(false)} x={x} selected={sel} locked={locked} onDone={({ mode }) => { setSel([]); if (mode === "move") onSaved(); }} />
    </div>
  );
}

/** The video of a video activity: watch it, or change the link. */
function VideoPanel({ video, locked, items, player, onChange }: { video: { url: string; title: string }; locked: boolean; items: any[]; player: React.MutableRefObject<VideoHandle | null>; onChange: (v: { url: string; title: string }) => void }) { const t = useT();
  const [edit, setEdit] = useState(false); const [url, setUrl] = useState(video.url);
  return <div className="ve-video"><Section title="Video" icon="video" tone="sky" action={!locked && !edit && <button className="btn btn-soft btn-sm" onClick={() => { setUrl(video.url); setEdit(true); }}><Icon name="edit" size={12} />{t("Change video")}</button>}>
    {edit ? <div><Field label="Link to the video"><input className="input" type="url" inputMode="url" placeholder="https://" maxLength={2000} value={url} onChange={(e) => setUrl(e.target.value)} /></Field><VideoLinkNote url={url} questions />
      <div className="mt-3 flex gap-2"><button className="btn btn-primary btn-sm" disabled={!videoOf(url)} onClick={() => { onChange({ ...video, url: url.trim() }); setEdit(false); }}>{t("Use this video")}</button><button className="btn btn-ghost btn-sm" onClick={() => setEdit(false)}>{t("Cancel")}</button></div></div>
      : <VideoPlayer ref={player} url={video.url} title={video.title} marks={items.filter((i) => typeof i.at === "number").map((i) => ({ at: i.at }))} />}
    {!edit && <VideoTrouble url={video.url} />}
  </Section></div>;
}

/** Where the video stops for a question. Empty means after the video. */
function PauseAt({ n, at, locked, player, onChange }: { n: number; at: number | null; locked: boolean; player: React.MutableRefObject<VideoHandle | null>; onChange: (at: number | null) => void }) { const t = useT();
  const [v, setV] = useState(at === null ? "" : clock(at)); const [bad, setBad] = useState(false);
  useEffect(() => { setV(at === null ? "" : clock(at)); setBad(false); }, [at]);
  const commit = () => { if (!v.trim()) { setBad(false); if (at !== null) onChange(null); return; } const s = readClock(v), end = player.current?.duration() ?? 0; if (s === null || (end > 0 && s > end)) return setBad(true); setBad(false); if (s !== at) onChange(s); else setV(clock(s)); };
  return <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
    <label className="flex items-center gap-2 font-semibold">{t("Pause at")}<input className="input num !w-24 !py-1.5" inputMode="text" disabled={locked} aria-label={t("Pause for question {n} at", { n })} aria-invalid={bad} placeholder={t("After")} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }} /></label>
    {!locked && <button type="button" className="btn btn-soft btn-sm" onClick={() => onChange(Math.floor(player.current?.time() ?? 0))}>{t("Use this moment")}</button>}
    {bad && <span role="alert" className="font-semibold text-danger-ink">{t("Write a time in the video, like 1:05.")}</span>}</div>;
}

function ItemField({ it, k, label, ty, hint, disabled, onChange }: { it: any; k: string; label: string; ty: string; hint?: string; disabled: boolean; onChange: (p: any) => void }) { const t = useT();
  if (ty === "bool") return <Field label={label}><select className="input" disabled={disabled} value={String(it[k])} onChange={(e) => onChange({ [k]: e.target.value === "true" })}><option value="true">{t("True")}</option><option value="false">{t("False")}</option></select></Field>;
  if (ty === "list") return <Field label={label} hint={hint}><textarea className="input min-h-[4.375rem]" disabled={disabled} value={(it[k] ?? []).join("\n")} onChange={(e) => onChange({ [k]: e.target.value.split("\n") })} onBlur={(e) => onChange({ [k]: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) })} /></Field>;
  if (ty === "options") {
    const multi = isMulti(it); const correct: string[] = it.correct ?? []; const opts: any[] = it.options ?? [];
    const tick = (id: string, on: boolean) => onChange({ correct: multi ? (on ? [...correct.filter((c) => c !== id), id] : correct.filter((c) => c !== id)) : [id] });
    return (
      <div className="sm:col-span-2">
        <div className="mb-1 flex flex-wrap items-center gap-x-4 gap-y-1">
          <p className="text-sm font-semibold">{t(label)} <span className="font-normal text-muted">({multi ? t("tick every correct answer") : t("choose the correct answer")})</span></p>
          <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" role="switch" disabled={disabled} checked={multi} onChange={(e) => onChange({ multi: e.target.checked })} />{t("Allow multiple answers")}</label>
        </div>
        <ul className="space-y-1" role={multi ? "group" : "radiogroup"} aria-label={t("Correct answer")}>{opts.map((o: any, j: number) => (
          <li key={o.id} className="flex items-center gap-2">
            <input type={multi ? "checkbox" : "radio"} name={`correct-${it.id}`} disabled={disabled} checked={correct.includes(o.id)} aria-label={t("Option {letter} is correct", { letter: optionLetter(j) })} onChange={(e) => tick(o.id, e.target.checked)} />
            <span className="w-5 font-semibold">{optionLetter(j)}</span>
            <input className="input h-8" disabled={disabled} placeholder={t("Option {letter}", { letter: optionLetter(j) })} value={o.text} onChange={(e) => onChange({ options: opts.map((p: any, m: number) => (m === j ? { ...p, text: e.target.value } : p)) })} />
            {!disabled && opts.length > 2 && <button className="btn btn-ghost btn-sm" onClick={() => onChange({ options: opts.filter((_: any, m: number) => m !== j), correct: correct.filter((c: string) => c !== o.id) })} aria-label={t("Remove option {letter}", { letter: optionLetter(j) })}><Icon name="close" size={12} /></button>}
          </li>))}</ul>
        {!disabled && opts.length < 6 && <button className="btn btn-ghost btn-sm mt-1" onClick={() => { const nid = "abcdefghij".split("").find((c) => !opts.some((o: any) => o.id === c))!; onChange({ options: [...opts, { id: nid, text: "" }] }); }}>{t("+ Option")}</button>}
      </div>);
  }
  return <Field label={label} hint={hint}>{ty === "area" ? <textarea className="input min-h-[3.75rem]" disabled={disabled} value={it[k] ?? ""} onChange={(e) => onChange({ [k]: e.target.value })} /> : <input className="input" disabled={disabled} value={it[k] ?? ""} onChange={(e) => onChange({ [k]: e.target.value })} />}</Field>;
}

function CategoriseEdit({ it, disabled, onChange }: { it: any; disabled: boolean; onChange: (p: any) => void }) { const t = useT();
  const cats = it.categories ?? [];
  const setCat = (j: number, p: any) => onChange({ categories: cats.map((c: any, m: number) => (m === j ? { ...c, ...p } : c)) });
  return (
    <div className="space-y-2">
      <Field label="Instructions"><input className="input" disabled={disabled} value={it.prompt ?? ""} onChange={(e) => onChange({ prompt: e.target.value })} /></Field>
      <div className="grid gap-2 sm:grid-cols-2">{cats.map((c: any, j: number) => (
        <div key={j} className="pxc bg-sunken p-2">
          <div className="flex gap-1"><input className="input h-8 font-semibold" disabled={disabled} placeholder={t("Group name")} value={c.name} onChange={(e) => setCat(j, { name: e.target.value })} />{!disabled && cats.length > 2 && <button className="btn btn-ghost btn-sm" onClick={() => onChange({ categories: cats.filter((_: any, m: number) => m !== j) })} aria-label={t("Remove group")}><Icon name="close" size={12} /></button>}</div>
          <textarea className="input mt-1 min-h-[5rem]" disabled={disabled} placeholder={t("One item per line")} value={(c.members ?? []).join("\n")} onChange={(e) => setCat(j, { members: e.target.value.split("\n") })} onBlur={(e) => setCat(j, { members: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) })} />
        </div>))}</div>
      {!disabled && cats.length < 5 && <button className="btn btn-ghost btn-sm" onClick={() => onChange({ categories: [...cats, { name: "", members: [] }] })}>{t("+ Group")}</button>}
    </div>
  );
}

function PublishPanel({ x, onDone }: { x: any; onDone: () => void }) { const t = useT();
  const current = useMemo(() => Object.fromEntries(x.classes.map((c: any) => [c.class_id, c.due_at ? isoLocalInput(new Date(c.due_at)) : ""])), [x.classes]);
  const [sel, setSel] = useState<Record<string, string | undefined>>(current);
  const [busy, setBusy] = useState(false); const toast = useToast(); const [tell, setTell] = useState(true);
  const chosen = Object.entries(sel).filter(([, v]) => v !== undefined);
  const go = async () => {
    setBusy(true);
    try { await api.post(`/activities/${x.id}/publish`, { notify: tell, classes: chosen.map(([class_id, due]) => ({ class_id, due_at: due ? new Date(due).toISOString() : null })) }); toast.ok(tell ? "Published — students have been notified." : "Published without a notification."); onDone(); }
    catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const unpub = async (class_id?: string) => { try { await api.post(`/activities/${x.id}/unpublish`, class_id ? { class_id } : {}); toast.ok("Unpublished."); onDone(); } catch (e) { toast.err(e); } };
  return (
    <Section title="Publish to classes" icon="rocket" tone="primary">
      {!x.available_classes.length ? <p className="text-muted">{t("You don't teach any classes in this course.")}</p> : (
        <ul className="space-y-2">{x.available_classes.map((k: any) => {
          const on = sel[k.id] !== undefined; const live = current[k.id] !== undefined;
          return (
            <li key={k.id} className="flex flex-wrap items-center gap-3 pxc border border-edge p-2">
              <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={on} onChange={(e) => setSel({ ...sel, [k.id]: e.target.checked ? "" : undefined })} />{k.name}</label>
              {live && <Chip tone="success">{t("Live")}</Chip>}
              {on && <label className="flex items-center gap-1 text-sm">{t("Due (optional)")} <input className="input h-8 w-auto" type="datetime-local" value={sel[k.id] ?? ""} onChange={(e) => setSel({ ...sel, [k.id]: e.target.value })} /></label>}
              {live && <button className="btn btn-ghost btn-sm ml-auto" onClick={() => unpub(k.id)}>{t("Unpublish")}</button>}
            </li>);
        })}</ul>
      )}
      <label className="mt-3 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={tell} onChange={(e) => setTell(e.target.checked)} /> {t("Notify students")}</label>
      <div className="mt-3 flex gap-2"><button className="btn btn-primary" disabled={!chosen.length || busy} onClick={go}>{x.status === "published" ? t("Update") : t("Publish")}</button>{x.status === "published" && <button className="btn btn-ghost" onClick={() => unpub()}>{t("Unpublish everywhere")}</button>}</div>
      <p className="mt-2 text-xs text-muted">{t(tell ? "Publishing confirms you've reviewed the content. Students in the chosen classes get a notification." : "Publishing confirms you've reviewed the content. Students can find it in their activities, but aren't sent a notification.")}</p>
    </Section>
  );
}

function ActivityAnalytics({ id }: { id: string }) { const t = useT(); const [openId, setOpenId] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["act-analytics", id], queryFn: () => api.get(`/activities/${id}/analytics`) });
  return <Query q={q}>{(a: any) => !a.attempts ? <Empty title="No results yet">{t("Once students play, you'll see completion, average scores and the hardest questions here.")}</Empty> : (
    <div className="space-y-4">
      <Cols cols={{ xs: 2, sm: 4 }} g={2}>
        <Stat label="Completed" value={`${a.completed}/${a.assigned}`} icon="users" />
        <Stat label="Attempts" value={a.attempts} icon="refresh" tone="lilac" />
        <Stat label="Average" value={a.average != null ? `${a.average}%` : "—"} icon="chart" tone="success" />
        <Stat label="Avg time" value={a.avg_time_sec ? fmtDuration(a.avg_time_sec) : "—"} icon="clock" tone="warn" />
      </Cols>
      {a.open.map((q: any) => <Section key={q.id} title={t("Open question: {q}", { q: q.question })} icon="pencil" tone="lilac">{!q.answers.length ? <p className="text-sm text-muted">{t("Nobody has answered this yet.")}</p>
        : <ul className="space-y-2">{q.answers.map((r: any, i: number) => <li key={i} className="card-flat p-3"><p className="text-xs text-muted"><b className="text-ink">{r.name}</b> · {relTime(r.at)}</p><p className="mt-1 whitespace-pre-wrap text-sm">{r.text}</p></li>)}</ul>}</Section>)}
      {a.items.length > 0 && <Section title="Hardest first" icon="target" tone="pink">
        <table className="tbl"><thead><tr><th>{t("Question")}</th><th>{t("What students answered")}</th><th className="w-32">{t("Right")}</th></tr></thead><tbody>
          {a.items.map((i: any) => <tr key={i.id}><td>{i.section && <Chip>{i.section}</Chip>} {i.question}</td><td><ul className="space-y-0.5 text-left text-sm">{i.picks.map((p: any) => <li key={p.text} className={`flex items-start gap-1.5 ${p.right ? "text-success-ink" : ""}`}><span className="mt-0.5 shrink-0"><Icon name={p.right ? "check" : "close"} size={12} label={t(p.right ? "Right" : "Wrong")} /></span><span className="min-w-0 break-words">{["True", "False"].includes(p.text) ? t(p.text) : p.text}</span><span className="num shrink-0 text-muted">×{p.n}</span></li>)}</ul></td><td>{i.total ? <span className={i.right / i.total < 0.5 ? "font-semibold text-danger" : ""}>{i.right}/{i.total} ({Math.round((i.right / i.total) * 100)}%)</span> : "—"}</td></tr>)}
        </tbody></table>
      </Section>}
      <Section title="Recent attempts" icon="clock" tone="sky"><table className="tbl"><thead><tr><th>{t("Student")}</th><th>{t("Score")}</th><th>{t("Time")}</th><th>{t("When")}</th><th><span className="sr-only">{t("Answers")}</span></th></tr></thead><tbody>
        {a.recent.map((r: any) => <React.Fragment key={r.id}><tr><td>{r.name}</td><td>{r.score}/{r.max}</td><td>{fmtDuration(r.time_spent_sec ?? 0)}</td><td>{relTime(r.finished_at)}</td>
          <td className="text-right"><button className="btn btn-soft btn-sm" aria-expanded={openId === r.id} aria-label={t("Answers from {name}", { name: r.name })} onClick={() => setOpenId(openId === r.id ? null : r.id)}>{t(openId === r.id ? "Hide answers" : "See answers")}</button></td></tr>
          {openId === r.id && <tr><td colSpan={5}><Attempt activity={id} id={r.id} /></td></tr>}</React.Fragment>)}
      </tbody></table></Section>
    </div>)}</Query>;
}

function Attempt({ activity, id }: { activity: string; id: string }) {
  const q = useQuery({ queryKey: ["act-attempt", id], queryFn: () => api.get(`/activities/${activity}/attempts/${id}`) });
  return <Query q={q}>{(a: any) => <AnswerSheet rows={a.rows} />}</Query>;
}

function ToHomework({ open, x, onClose }: { open: boolean; x: any; onClose: () => void }) { const t = useT();
  const [cls, setCls] = useState<string[]>([]); const [due, setDue] = useState(""); const [cat, setCat] = useState("homework");
  const [notes, setNotes] = useState(""); const [retry, setRetry] = useState(false); const [tries, setTries] = useState(3);
  const toast = useToast(); const nav = useNavigate();
  const go = async () => { try { const r = await api.post(`/activities/${x.id}/to-assignment`, { class_ids: cls, due_at: new Date(due).toISOString(), category: cat, instructions: notes.trim() || null, max_attempts: retry ? Math.min(10, Math.max(2, Number(tries) || 2)) : 1 }); toast.ok("Draft homework created — check it and publish."); nav(`/teach/assignments/${r.id}/edit`); } catch (e) { toast.err(e); } };
  return (
    <Modal open={open} onClose={onClose} wide title="Set as homework" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={!cls.length || !due} onClick={go}>{t("Create draft")}</button></>}>
      <div className="space-y-3">
        <Field label="Classes">{x.available_classes.map((k: any) => <label key={k.id} className="flex items-center gap-2"><input type="checkbox" checked={cls.includes(k.id)} onChange={(e) => setCls(e.target.checked ? [...cls, k.id] : cls.filter((c) => c !== k.id))} />{k.name}</label>)}</Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Due"><input className="input" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
          <Field label="Type"><select className="input" value={cat} onChange={(e) => setCat(e.target.value)}><option value="homework">{t("Homework")}</option><option value="quiz">{t("Quiz")}</option></select></Field>
        </div>
        <NotesEditor label={t("Instructions for this homework (optional)")} value={notes} onChange={setNotes} minRows={4} placeholder={t("e.g. Finish Level 1 and 2 by Friday. Read the notes first.")}
          hint={t(x.settings?.instructions ? "Students also see the activity's own instructions when they open it." : "Shown on the homework page. Tip: add notes to the activity itself (Review & edit) so practice players see them too.")} />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={retry} onChange={(e) => setRetry(e.target.checked)} /> {t("Students may retry")}</label>
          {retry && <label className="flex items-center gap-1">{t("up to")} <input className="input h-8 w-16" type="number" min={2} max={10} value={tries} onChange={(e) => setTries(Number(e.target.value))} aria-label={t("Attempts allowed")} /> {t("attempts; the latest score counts")}</label>}
        </div>
        <p className="text-xs text-muted">{t("Scores go into the gradebook. It's created as a draft so you can check it before students see it.")}</p>
      </div>
    </Modal>
  );
}

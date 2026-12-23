// Answer keys: upload → automatic reading → teacher review/edit → confirm. Only confirmed keys mark homework.
import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDateTime, relTime } from "../../lib/format";
import { Chip, Confirm, Empty, Field, FileDrop, Icon, Modal, PageHeader, PxDots, Query, Section, Spinner, StatusChip, Tabs, useToast } from "../../components/ui";
import { FilePreview } from "../common/MaterialView";
import { useMyCourses } from "./Materials";
import { useT } from "../../lib/i18n";

const QTYPES: [string, string][] = [["short", "Short answer"], ["numeric", "Number"], ["math", "Maths expression"], ["mcq", "Multiple choice"], ["truefalse", "True / false"], ["subjective", "Open-ended (teacher marks)"]];

export function AnswerKeys() { const t = useT();
  const q = useQuery({ queryKey: ["answer-keys"], queryFn: () => api.get("/answer-keys"), refetchInterval: (qq) => ((qq.state.data as any[])?.some((k) => k.status === "processing") ? 3000 : false) });
  const [open, setOpen] = useState(false);
  return (
    <div>
      <PageHeader icon="key" tone="butter" title="Answer keys" sub="Upload a key in any format. We read it, you check it, and only confirmed keys are used for marking."
        actions={<button className="btn btn-primary" onClick={() => setOpen(true)}><Icon name="upload" size={14} /> {t("New answer key")}</button>} />
      <Query q={q}>{(ks: any[]) => ks.length === 0 ? <Empty title="No answer keys yet" icon="note" action={<button className="btn btn-primary" onClick={() => setOpen(true)}>{t("Upload one")}</button>} /> : (
        <div className="card overflow-x-auto"><table className="tbl"><thead><tr><th>{t("Key")}</th><th>{t("Course")}</th><th>{t("Questions")}</th><th>{t("Status")}</th><th>{t("Used by")}</th><th>{t("Updated")}</th></tr></thead><tbody>
          {ks.map((k) => (
            <tr key={k.id}>
              <td><Link className="link font-semibold" to={`/teach/answer-keys/${k.id}`}>{k.title}</Link><div className="text-xs text-muted">{k.original_name ?? t("Typed by hand")}</div></td>
              <td className="text-sm">{k.course_name ?? "—"}</td>
              <td>{k.items} <span className="text-xs text-muted">{t("({n} marks)", { n: k.total_marks })}</span>{k.flagged > 0 && <Chip tone="warn" className="ml-1">{t("{n} to check", { n: k.flagged })}</Chip>}</td>
              <td><StatusChip s={k.status === "processing" ? "reading" : k.status} /></td>
              <td>{k.used_by || "—"}</td>
              <td className="whitespace-nowrap text-sm">{relTime(k.updated_at)}</td>
            </tr>))}
        </tbody></table></div>)}</Query>
      <NewKey open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

function NewKey({ open, onClose }: { open: boolean; onClose: () => void }) { const t = useT();
  const courses = useMyCourses();
  const [mode, setMode] = useState<"file" | "text" | "manual">("file");
  const [title, setTitle] = useState(""); const [course, setCourse] = useState(""); const [file, setFile] = useState<File | null>(null); const [text, setText] = useState("");
  const [busy, setBusy] = useState(false); const nav = useNavigate(); const toast = useToast(); const qc = useQueryClient();
  const go = async () => {
    setBusy(true);
    try {
      let r: any;
      if (mode === "manual") r = await api.post("/answer-keys/manual", { title, course_id: course || null });
      else { const fd = new FormData(); fd.append("title", title); if (course) fd.append("course_id", course); if (mode === "file" && file) fd.append("file", file); else fd.append("text", text); r = await api.upload("/answer-keys", fd); }
      qc.invalidateQueries({ queryKey: ["answer-keys"] }); onClose(); nav(`/teach/answer-keys/${r.id}`);
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} wide title="New answer key" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={busy || !title || (mode === "file" && !file) || (mode === "text" && !text.trim())} onClick={go}>{busy ? t("Uploading…") : mode === "manual" ? t("Create") : t("Upload & read")}</button></>}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("e.g. Quadratics Homework 2")} /></Field>
          <Field label="Course"><select className="input" value={course} onChange={(e) => setCourse(e.target.value)}><option value="">—</option>{(courses.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        </div>
        <Tabs tabs={[["file", "Upload file"], ["text", "Paste questions & answers"], ["manual", "Type it in"]]} value={mode} onChange={setMode} />
        {mode === "file" && <><FileDrop accept=".pdf,.docx,.doc,.png,.jpg,.jpeg,.webp,.txt,.csv" onFile={(f) => { setFile(f); if (!title) setTitle(f.name.replace(/\.[^.]+$/, "")); }} hint="PDF, Word, a photo or scan (read with OCR), text, or a CSV spreadsheet with Number, Question, Answer and Marks columns." />{file && <p className="text-sm font-semibold">{file.name}</p>}</>}
        {mode === "text" && <>
          <textarea className="input min-h-[13.75rem] font-mono text-sm" aria-label={t("Questions and answers")} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Task 2\n1. What is the capital of France? => Paris [2]\n2. Which is a mammal? A) shark B) whale C) trout => B\n3. I ___ (not understand). => don't understand | do not understand\n4. x = 3\n\nTask 3\n1. colour / color [1]"} />
          <PasteHelp />
        </>}
        {mode === "manual" && <p className="text-sm text-muted">{t("You'll add each question and answer yourself on the next screen.")}</p>}
      </div>
    </Modal>
  );
}

export function AnswerKeyReview() { const t = useT();
  const { id } = useParams();
  const q = useQuery({ queryKey: ["answer-key", id], queryFn: () => api.get(`/answer-keys/${id}`), refetchInterval: (qq) => ((qq.state.data as any)?.status === "processing" ? 2500 : false) });
  // The original is tucked away once the key has been read (it's long, especially on a phone); open it when you need it.
  const [showSourcePref, setShowSource] = useState<boolean | null>(null);
  // Holds the question being edited: its id, or a blank new question. The form always reads the latest saved copy.
  const [edit, setEdit] = useState<any>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [groupEdit, setGroupEdit] = useState<string | null>(null);
  const [editText, setEditText] = useState(false);
  const [rename, setRename] = useState(false); const [toAct, setToAct] = useState(false);
  const qc = useQueryClient(); const toast = useToast(); const nav = useNavigate();
  const refresh = () => { qc.invalidateQueries({ queryKey: ["answer-key", id] }); qc.invalidateQueries({ queryKey: ["answer-keys"] }); };
  const act = async (path: string, ok: string) => { try { const r = await api.post(`/answer-keys/${id}/${path}`); toast.ok(ok); refresh(); if (path === "duplicate") nav(`/teach/answer-keys/${r.id}`); } catch (e) { toast.err(e); } };
  const approve = async (it: any) => { try { await api.patch(`/answer-keys/${id}/items/${it.id}`, { review_status: "ready" }); refresh(); } catch (e) { toast.err(e); } };
  return (
    <Query q={q}>{(k: any) => {
      const flagged = k.items.filter((i: any) => i.review_status === "needs_review");
      const showSource = showSourcePref ?? (k.status === "failed" || (k.status !== "processing" && k.items.length === 0));
      const order: string[] = k.items.map((i: any) => i.id);
      const locked = k.status === "confirmed" && k.used_by.some((a: any) => a.status !== "draft");
      return (
        <div className="space-y-4">
          <PageHeader icon="key" tone="butter" back="/teach/answer-keys" title={k.title} sub={<span className="flex flex-wrap items-center gap-2"><StatusChip s={k.status === "processing" ? "reading" : k.status} />{k.extraction_method && <span className="text-xs">{t("Read with:")} {k.extraction_method}</span>}{k.confirmed_at && <span className="text-xs">{t("Confirmed {when}", { when: fmtDateTime(k.confirmed_at) })}</span>}</span>}
            actions={<>
              <button className="btn btn-ghost btn-sm" onClick={() => setRename(true)}><Icon name="edit" size={12} /> {t("Rename")}</button>
              {k.status !== "processing" && k.items.length > 0 && <button className="btn btn-soft btn-sm" onClick={() => setToAct(true)}><Icon name="puzzle" size={12} /> {t("Make an activity")}</button>}
              {k.file && <button className="btn btn-ghost btn-sm" onClick={() => setShowSource(!showSource)}>{showSource ? t("Hide original") : t("Show original")}</button>}
              {!locked && k.status !== "processing" && <button className="btn btn-soft btn-sm" onClick={() => setEditText(true)}><Icon name="edit" size={12} /> {t("Edit text & read again")}</button>}
              {k.file && !locked && k.file.ext !== "txt" && <button className="btn btn-soft btn-sm" onClick={() => act("reprocess", "Reading the file again…")}>{t("Read again")}</button>}
              <button className="btn btn-soft btn-sm" onClick={() => act("duplicate", "Copied.")}>{t("Duplicate")}</button>
              {k.status !== "confirmed" && k.status !== "processing" && <button className="btn btn-success" disabled={!!flagged.length || !k.items.length} title={flagged.length ? "Check the flagged answers first" : undefined} onClick={() => act("confirm", "Confirmed — this key can now mark homework.")}><Icon name="check" size={14} /> {t("Confirm key")}</button>}
            </>} />
          {k.status === "processing" && <div className="card flex items-center gap-3 bg-lilac-soft p-4 font-semibold"><PxDots className="bg-plum" /> {t("Reading your answer key… this page updates by itself.")}</div>}
          {k.status === "failed" && <div className="card bg-danger-soft p-4"><b>{t("We couldn't read this file.")}</b> {k.notes?.join(" ")} {t("You can try again, paste the answers, or add them by hand below.")}</div>}
          {k.notes?.length > 0 && k.status !== "failed" && <div className="card bg-info-soft p-3 text-sm"><b>{t("Notes from reading:")}</b><ul className="list-disc pl-5">{k.notes.map((n: string) => <li key={n}>{n}</li>)}</ul></div>}
          {k.status === "review" && <div className={`card p-3 text-sm font-semibold ${flagged.length ? "bg-warn-soft" : "bg-success-soft"}`}>{flagged.length ? `${flagged.length} answer${flagged.length > 1 ? "s" : ""} flagged — check ${flagged.length > 1 ? "them" : "it"} against the original, then confirm.` : t("Everything looks readable. Check the answers, then confirm the key.")}</div>}
          {locked && <div className="card bg-sunken p-3 text-sm">{t("This key is used by published homework, so its answers are locked. You can still rename it. Duplicate it to change the answers.")}</div>}
          {k.status !== "confirmed" && k.used_by.some((a: any) => a.status === "draft") && <div className="card bg-warn-soft p-3 text-sm font-semibold">{t("Draft homework uses this key ({list}). Confirm the key before you publish it.", { list: k.used_by.filter((a: any) => a.status === "draft").map((a: any) => a.title).join(", ") })}</div>}
          <div className={`grid gap-4 ${showSource && k.file ? "lg:grid-cols-2" : ""}`}>
            {showSource && k.file && <Section title="Original" icon="image" tone="sky" className="lg:sticky lg:top-20 lg:self-start"><OriginalView file={k.file} /></Section>}
            <Section icon="answer" tone="butter" title={t("Answers ({n} · {m} marks)", { n: k.items.length, m: k.items.reduce((a: number, i: any) => a + i.marks, 0) })} action={!locked && <button className="btn btn-primary btn-sm" onClick={() => setEdit({ label: String(k.items.length + 1), qtype: "short", marks: 1, answer: "", alternatives: [], prompt: "" })}><Icon name="plus" size={12} /> {t("Add question")}</button>}>
              {k.items.length === 0 ? <Empty title="No answers yet" /> : (
                <ul className="space-y-2">{k.items.map((it: any, ix: number) => (<React.Fragment key={it.id}>
                  {it.group_key && it.group && k.items[ix - 1]?.group_key !== it.group_key && <li><GroupHeader g={it.group} items={k.items.filter((x: any) => x.group_key === it.group_key)} onEdit={locked ? undefined : () => setGroupEdit(it.group_key)} /></li>}
                  <li className={`pxc border-2 p-3 ${it.group_key ? "ml-3 sm:ml-5" : ""} ${it.review_status === "needs_review" ? "border-warn bg-warn-soft" : "border-edge"}`}>
                    <div className="flex flex-wrap items-start gap-2">
                      <span className="grid h-7 min-w-[1.75rem] place-items-center bg-primary-soft px-1 text-sm font-semibold">{it.label}</span>
                      <div className="min-w-0 flex-1">
                        {it.prompt && <div className="text-sm text-muted">{it.prompt}</div>}
                        {it.image_file_id && <img src={`/api/files/${it.image_file_id}`} alt={`Picture for question ${it.label}`} className="my-1 max-h-24 rounded-md border border-edge" loading="lazy" />}
                        {it.options?.length > 0 && <div className="text-xs text-muted">{it.options.map((o: any) => `${o.id}) ${o.text}`).join("   ")}</div>}
                        <div className="font-mono font-semibold">{it.manual_only || it.qtype === "subjective" ? <span className="font-sans italic text-muted">{t("Teacher marks by hand")}{it.answer ? ` · ${t("model answer:")} ${it.answer}` : ""}</span> : it.answer || <span className="text-danger">{t("No answer")}</span>}{it.unit ? ` ${it.unit}` : ""}</div>
                        <div className="mt-1 flex flex-wrap gap-1 text-xs"><Chip>{t(QTYPES.find(([q]) => q === it.qtype)?.[1] ?? it.qtype)}</Chip><Chip>{t(it.marks === 1 ? "{n} mark" : "{n} marks", { n: it.marks })}</Chip>{it.alternatives?.length > 0 && <Chip tone="info">{t("Also accepts:")} {it.alternatives.join(" · ")}</Chip>}{it.tolerance !== null && <Chip>±{it.tolerance}</Chip>}{it.confidence < 0.8 && it.review_status === "needs_review" && <Chip tone="warn">{t("Read confidence")} {Math.round(it.confidence * 100)}%</Chip>}</div>
                        {it.review_reason && it.review_status === "needs_review" && <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-warn-ink"><Icon name="alert" size={13} />{it.review_reason}</p>}
                        {it.source_text && <p className="mt-1 text-xs text-muted">{t("From the file:")} “{it.source_text}”</p>}
                      </div>
                      {!locked && <div className="flex gap-1">{it.review_status === "needs_review" && <button className="btn btn-success btn-sm" aria-label={`Question ${it.label} looks right`} onClick={() => approve(it)}>{t("Looks right")}</button>}<button className="btn btn-soft btn-sm" aria-label={`Edit question ${it.label}`} disabled={q.isFetching} onClick={() => setEdit({ id: it.id })}>{t("Edit")}</button></div>}
                    </div>
                  </li></React.Fragment>))}</ul>)}
            </Section>
          </div>
          {(k.used_by.length > 0 || k.activities?.length > 0) && <Section title="Used by" icon="link" tone="lilac">
            {k.used_by.map((a: any) => <Link key={a.id} className="link mr-3" to={`/teach/assignments/${a.id}`}>{a.title}</Link>)}
            {k.activities?.map((x: any) => <Link key={x.id} className="link mr-3" to={`/teach/activities/${x.id}`}><Icon name="puzzle" size={12} /> {x.title}</Link>)}</Section>}
          {rename && <RenameKey k={k} onClose={() => setRename(false)} onDone={refresh} />}
          {toAct && <KeyToActivity k={k} onClose={() => setToAct(false)} />}
          {!k.used_by.length && <div className="flex justify-end border-t border-edge/60 pt-3"><button className="btn btn-ghost btn-sm text-danger" onClick={() => setConfirmDel(true)}><Icon name="trash" size={12} /> {t("Delete this key")}</button></div>}
          {editText && <EditKeyText k={k} onClose={() => setEditText(false)} onDone={refresh} />}
          {edit && (() => { const item = edit.id ? k.items.find((i: any) => i.id === edit.id) : edit; const at = edit.id ? order.indexOf(edit.id) : -1;
            return item && <ItemEditor key={edit.id ?? "new"} keyId={k.id} item={item} position={at >= 0 ? `${at + 1} of ${order.length}` : null}
              onGo={at >= 0 ? (d: number) => { const nx = order[at + d]; if (nx) setEdit({ id: nx }); else setEdit(null); return !!nx; } : undefined}
              hasPrev={at > 0} hasNext={at >= 0 && at < order.length - 1} onClose={() => setEdit(null)} onSaved={() => qc.refetchQueries({ queryKey: ["answer-key", id] }).then(() => qc.invalidateQueries({ queryKey: ["answer-keys"] }))} />; })()}
          {groupEdit && (() => { const members = k.items.filter((x: any) => x.group_key === groupEdit); return members.length > 0 && <GroupEditor keyId={k.id} groupKey={groupEdit} g={members[0].group} items={members} onClose={() => setGroupEdit(null)} onSaved={refresh} />; })()}
          <Confirm open={confirmDel} danger title="Delete this answer key?" confirmLabel="Delete" onClose={() => setConfirmDel(false)} onConfirm={async () => { try { await api.del(`/answer-keys/${k.id}`); nav("/teach/answer-keys"); } catch (e) { toast.err(e); } }} />
        </div>
      );
    }}</Query>
  );
}

const LETTERS = "ABCDEFGH";
// The same rules the server's reader uses, so a typed "4n" or "x = 4" is a maths expression, not a number.
const UNITS = new Set(["%", "m", "cm", "mm", "km", "in", "ft", "yd", "mi", "g", "kg", "mg", "lb", "lbs", "oz", "s", "ms", "min", "h", "day", "days", "week", "weeks", "year", "years", "l", "ml",
  "$", "°", "°c", "°f", "deg", "k", "kn", "kj", "kw", "mv", "ma", "pa", "kpa", "hz", "mol", "cal", "kcal", "rad", "kwh", "mph", "km/h", "m/s", "cm/s", "m/s²", "m/s2", "cents", "p", "rm",
  "cm²", "cm2", "m²", "m2", "mm²", "km²", "cm³", "cm3", "m³", "m3", "ml", "sq cm", "sq m"]);
const SI = new Set(["N", "J", "W", "V", "A", "K", "Pa", "Hz", "kN", "kJ", "kW", "mA", "mV"]);
const looksNumber = (s: string) => { const m = String(s ?? "").trim().replace(/−/g, "-").match(/^[-+]?\$?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\s*\/\s*\d+)?\s*(.*)$/); return !!m && (!m[1] || SI.has(m[1]) || (UNITS.has(m[1].toLowerCase()) && !["n", "a", "k", "p", "v", "w", "j"].includes(m[1]))); };
const looksMaths = (s: string) => /[a-zA-Z]\s*[=+\-*/^]|[=+*/^]\s*[a-zA-Z]|√|π|\d[a-zA-Z]{1,3}\b|\)\s*\(|\d\s*\(|[a-zA-Z]\^|\bx\b|=/.test(s) && !/^[a-zA-Z]+(\s+[a-zA-Z]+){2,}$/.test(s.trim());
function guessType(answer: string): string {
  const a = String(answer ?? "").trim();
  if (!a) return "short";
  if (/^(true|false)$/i.test(a)) return "truefalse";
  if (looksNumber(a)) return "numeric";
  if (looksMaths(a) && a.split(/\s+/).length <= 8) return "math";
  return "short";
}
const formFor = (item: any) => ({ ...item, alternatives: (item.alternatives ?? []).join("\n"), options: item.options?.length ? item.options : ["A", "B", "C", "D"].map((id) => ({ id, text: "" })) });
function ItemEditor({ keyId, item, onClose, onSaved, onGo, hasPrev, hasNext, position }: { keyId: string; item: any; onClose: () => void; onSaved: () => Promise<unknown> | void; onGo?: (d: number) => boolean; hasPrev?: boolean; hasNext?: boolean; position?: string | null }) { const t = useT();
  const [f, setF] = useState<any>(() => formFor(item));
  // A new question takes its type from the answer as you type ("4n" → maths, "12 cm" → number) until you pick one.
  const [typeChosen, setTypeChosen] = useState(!!item.id);
  // Rendered with key={question id}, so each question gets a fresh form; this also picks up a newer saved copy.
  useEffect(() => { setF(formFor(item)); }, [item.id]);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const [pendingImage, setPendingImage] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const preview = useMemo(() => (pendingImage ? URL.createObjectURL(pendingImage) : null), [pendingImage]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const imageSrc = preview ?? (!removeImage && item.image_file_id ? `/api/files/${item.image_file_id}` : null);
  const takeImage = (file?: File | null) => { if (!file) return; if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) { toast.err(new Error("Use a PNG, JPG or WebP picture.")); return; } setPendingImage(file); setRemoveImage(false); };
  const dirty = JSON.stringify(f) !== JSON.stringify(formFor(item)) || !!pendingImage || removeImage;
  const g = item.group_key ? item.group : null;
  // Save, then close or move to the previous/next question (moving without changes doesn't save).
  const save = async (go?: number) => {
    if (go && item.id && !dirty) { onGo?.(go); return; }
    const body: any = {
      label: String(f.label), prompt: f.prompt || null, qtype: f.qtype, answer: f.answer ?? null, marks: Number(f.marks),
      alternatives: String(f.alternatives).split("\n").map((s: string) => s.trim()).filter(Boolean), unit: f.unit || null, unit_required: !!f.unit_required,
      tolerance: f.tolerance === "" || f.tolerance === null || f.tolerance === undefined ? null : Number(f.tolerance), case_sensitive: !!f.case_sensitive, accept_spelling: !!f.accept_spelling,
      manual_only: f.qtype === "subjective" ? true : !!f.manual_only, rubric: f.rubric || null, explanation: f.explanation || null,
      options: f.qtype === "mcq" ? f.options.filter((o: any) => o.text.trim()) : null,
    };
    setBusy(true);
    try {
      let itemId = item.id;
      if (item.id) await api.patch(`/answer-keys/${keyId}/items/${item.id}`, body); else itemId = (await api.post(`/answer-keys/${keyId}/items`, body)).id;
      if (pendingImage && itemId) { const fd = new FormData(); fd.append("file", pendingImage); await api.upload(`/answer-keys/${keyId}/items/${itemId}/image`, fd); }
      else if (removeImage && itemId) await api.del(`/answer-keys/${keyId}/items/${itemId}/image`);
      await onSaved();
      if (go && onGo) { toast.ok(t("Saved question {n}.", { n: f.label })); onGo(go); } else onClose();
    }
    catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const del = async () => { if (!item.id) return onClose(); try { await api.del(`/answer-keys/${keyId}/items/${item.id}`); await onSaved(); onClose(); } catch (e) { toast.err(e); } };
  const setOpt = (i: number, p: any) => { const c = [...f.options]; c[i] = { ...c[i], ...p }; setF({ ...f, options: c }); };
  const short = String(f.answer ?? "").trim().length > 0 && String(f.answer ?? "").replace(/[^\p{L}\p{N}]/gu, "").length <= 4;
  return (
    <Modal open onClose={onClose} wide title={item.id ? `Question ${item.label}${position ? ` · ${position}` : ""}` : "Add a question"} footer={<>
      {item.id && <button className="btn btn-ghost mr-auto text-danger" onClick={del}>{t("Delete")}</button>}
      {onGo && <span className="flex gap-1">
        <button className="btn btn-ghost btn-sm" disabled={busy || !hasPrev} aria-label={t("Previous question")} title={dirty ? "Save and go to the previous question" : "Previous question"} onClick={() => save(-1)}><Icon name="back" size={14} /></button>
        <button className="btn btn-ghost btn-sm" disabled={busy || !hasNext} aria-label={t("Next question")} title={dirty ? "Save and go to the next question" : "Next question"} onClick={() => save(1)}><Icon name="arrow" size={14} /></button>
      </span>}
      <button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button>
      {onGo && hasNext && <button className="btn btn-soft" disabled={busy} onClick={() => save(1)}>{dirty ? t("Save & next") : t("Next")}</button>}
      <button className="btn btn-primary" disabled={busy} onClick={() => save()}>{busy ? t("Saving…") : t("Save")}</button></>}>
      <div className="space-y-3" onPaste={(e) => { const img = [...e.clipboardData.files].find((x) => x.type.startsWith("image/")); if (img) { e.preventDefault(); takeImage(img); } }} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && onGo && hasNext) { e.preventDefault(); save(1); } }}>
        {g && <p className="rounded-xl bg-sky-soft p-2.5 text-sm text-sky-ink"><Icon name="link" size={12} /> {g.kind === "gapfill" ? t("A blank in a gap-fill passage. Edit the passage with “Edit” above the group.") : g.kind === "match" ? t("Part of a matching exercise: the answer is a letter from the list.") : t("Part of a word box: the answer is one of the words in the box.")}</p>}
        <div className="grid grid-cols-3 gap-3">
          <Field label="Number"><input className="input" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
          <Field label="Type"><select className="input" value={f.qtype} onChange={(e) => { setTypeChosen(true); setF({ ...f, qtype: e.target.value }); }}>{QTYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <Field label="Marks"><input className="input" type="number" min={0} step={0.5} value={f.marks} onChange={(e) => setF({ ...f, marks: e.target.value })} /></Field>
        </div>
        <Field label={g?.kind === "gapfill" ? "Context (shown on marking screens)" : "Question (shown to students)"}><textarea className="input min-h-[3.75rem]" value={f.prompt ?? ""} onChange={(e) => setF({ ...f, prompt: e.target.value })} /></Field>
        <Field label="Picture (optional)" hint="A diagram, graph or photo shown with the question. You can also paste a screenshot here (Ctrl+V).">
          <div className="flex flex-wrap items-center gap-3">
            {imageSrc && <img src={imageSrc} alt={`Picture for question ${f.label}`} className="max-h-32 max-w-[15rem] rounded-lg border border-edge object-contain" />}
            <label className="btn btn-soft btn-sm cursor-pointer"><Icon name="image" size={12} /> {imageSrc ? t("Replace") : t("Add picture")}<input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" onChange={(e) => takeImage(e.target.files?.[0])} /></label>
            {imageSrc && <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => { setPendingImage(null); setRemoveImage(!!item.image_file_id); }}>{t("Remove")}</button>}
          </div>
        </Field>
        {f.qtype === "mcq" && <Field label="Options">
          {f.options.map((o: any, i: number) => <div key={i} className="mb-1 flex gap-2">
            <input className="input w-14" aria-label={`Letter for option ${i + 1}`} value={o.id} onChange={(e) => setOpt(i, { id: e.target.value.toUpperCase() })} />
            <input className="input" aria-label={`Option ${o.id} text`} value={o.text} onChange={(e) => setOpt(i, { text: e.target.value })} />
            {f.options.length > 2 && <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove option ${o.id}`} onClick={() => setF({ ...f, options: f.options.filter((_: any, j: number) => j !== i) })}>{t("Remove")}</button>}
          </div>)}
          {f.options.length < LETTERS.length && <button type="button" className="btn btn-soft btn-sm mt-1" onClick={() => setF({ ...f, options: [...f.options, { id: LETTERS.split("").find((c) => !f.options.some((o: any) => o.id === c)) ?? "", text: "" }] })}><Icon name="plus" size={12} /> {t("Add option")}</button>}
        </Field>}
        {f.qtype !== "mcq" && f.qtype !== "subjective" && f.qtype !== "truefalse" && /^[A-H]$/i.test(String(f.answer ?? "").trim()) && <p className="text-xs text-muted">{t("Is this a letter choice? Change the type to Multiple choice and add the options so students can pick one.")}</p>}
        <Field label={f.qtype === "subjective" ? "Model answer (optional)" : "Correct answer"} hint={f.qtype === "mcq" ? "The letter of the correct option." : f.qtype === "truefalse" ? "True or False" : undefined}>{g?.bank?.length ? (
          <select className="input font-mono" value={f.answer ?? ""} onChange={(e) => setF({ ...f, answer: e.target.value })}><option value="">{t("Choose…")}</option>{g.bank.map((b: any) => g.kind === "match" ? <option key={b.id} value={b.id}>{b.id}) {b.text}</option> : <option key={b.id} value={b.text}>{b.text}</option>)}</select>
        ) : <input className="input font-mono" value={f.answer ?? ""} onChange={(e) => setF({ ...f, answer: e.target.value, ...(typeChosen ? {} : { qtype: guessType(e.target.value) }) })} />}</Field>
        {f.qtype === "numeric" && !looksNumber(f.answer) && guessType(f.answer) === "math" && <p className="text-xs text-muted">{t("This answer has letters in it, so it's marked as a maths expression, not a number.")} <button type="button" className="link" onClick={() => setF({ ...f, qtype: "math" })}>{t("Change to Maths expression")}</button></p>}
        {f.qtype !== "subjective" && f.qtype !== "mcq" && f.qtype !== "truefalse" && <Field label="Also accept (one per line)"><textarea className="input font-mono text-sm" value={f.alternatives} onChange={(e) => setF({ ...f, alternatives: e.target.value })} /></Field>}
        {(f.qtype === "numeric") && <div className="grid grid-cols-3 gap-3"><Field label="Unit"><input className="input" value={f.unit ?? ""} onChange={(e) => setF({ ...f, unit: e.target.value })} /></Field><Field label="± tolerance"><input className="input" type="number" step="any" value={f.tolerance ?? ""} onChange={(e) => setF({ ...f, tolerance: e.target.value })} /></Field><label className="mt-6 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={!!f.unit_required} onChange={(e) => setF({ ...f, unit_required: e.target.checked })} /> {t("Unit required")}</label></div>}
        {f.qtype === "short" && <div className="flex flex-wrap gap-4 text-sm font-semibold"><label className="flex items-center gap-2"><input type="checkbox" checked={!!f.accept_spelling} onChange={(e) => setF({ ...f, accept_spelling: e.target.checked })} /> {t("Accept small spelling mistakes")}</label>{f.accept_spelling && short && <span className="w-full text-xs font-normal text-muted">{t("Not used for this answer: answers of 4 letters or fewer must be exact. It's also skipped when another answer in this key is only a letter or two different.")}</span>}<label className="flex items-center gap-2"><input type="checkbox" checked={!!f.case_sensitive} onChange={(e) => setF({ ...f, case_sensitive: e.target.checked })} /> {t("Capitals matter")}</label></div>}
        {f.qtype !== "subjective" && <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={!!f.manual_only} onChange={(e) => setF({ ...f, manual_only: e.target.checked })} /> {t("Always let me mark this one by hand")}</label>}
        {(f.qtype === "subjective" || f.manual_only) && <Field label="Marking guidance"><textarea className="input" value={f.rubric ?? ""} onChange={(e) => setF({ ...f, rubric: e.target.value })} placeholder={t("e.g. 1 mark for the method, 1 for the conclusion")} /></Field>}
        <Field label="Working / explanation" hint="Shown to students after you send marks, if the assignment shows answers."><textarea className="input min-h-[4.375rem] font-mono text-sm" value={f.explanation ?? ""} onChange={(e) => setF({ ...f, explanation: e.target.value })} placeholder="e.g. 10x − 15 − 12 + 3x = 13x − 27" /></Field>
      </div>
    </Modal>
  );
}

const passageView = (g: any, items: any[]) => String(g.passage ?? "").replace(/\{\{(\d+)\}\}/g, (_m, n) => `[${items[Number(n) - 1]?.label ?? "?"}]`);

/** Shown above the questions of a gap-fill passage, word box or matching list. */
function GroupHeader({ g, items, onEdit }: { g: any; items: any[]; onEdit?: () => void }) { const t = useT();
  const name = g.kind === "gapfill" ? "Gap-fill passage" : g.kind === "match" ? "Matching" : "Word box";
  return (
    <div className="rounded-2xl border-2 border-dashed border-sky/60 bg-sky-soft/40 p-3 text-sm">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2"><span className="font-semibold"><Icon name="link" size={12} /> {name}{g.title ? `: ${g.title}` : ""} <span className="font-normal text-muted">· {t(items.length === 1 ? "{n} question" : "{n} questions", { n: items.length })}</span></span>
        {onEdit && <button className="btn btn-soft btn-sm" onClick={onEdit}>{t(g.kind === "gapfill" ? "Edit passage" : g.kind === "match" ? "Edit list" : "Edit box")}</button>}</div>
      {g.passage && <p className="leading-relaxed">{passageView(g, items)}</p>}
      {g.bank?.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{g.bank.map((b: any) => <Chip key={b.id} tone="butter">{g.kind === "match" ? `${b.id}) ${b.text}` : b.text}</Chip>)}</div>}
    </div>
  );
}

function GroupEditor({ keyId, groupKey, g, items, onClose, onSaved }: { keyId: string; groupKey: string; g: any; items: any[]; onClose: () => void; onSaved: () => void }) { const t = useT();
  const [title, setTitle] = useState(g.title ?? "");
  const [passage, setPassage] = useState(String(g.passage ?? ""));
  const [bank, setBank] = useState(g.kind === "match" ? (g.bank ?? []).map((b: any) => `${b.id}) ${b.text}`).join("\n") : (g.bank ?? []).map((b: any) => b.text).join("\n"));
  const [busy, setBusy] = useState(false); const toast = useToast();
  const blanks = (passage.match(/\{\{\d+\}\}/g) ?? []).length;
  const save = async () => {
    const lines = bank.split("\n").map((x: string) => x.trim()).filter(Boolean);
    const parsed = g.kind === "match" ? lines.map((l: string, i: number) => { const m = l.match(/^\(?([a-z])[).]\s*(.+)$/i); return m ? { id: m[1].toLowerCase(), text: m[2].trim() } : { id: "abcdefghijklmnopqrstuvwxyz"[i] ?? String(i + 1), text: l }; })
      : lines.map((l: string, i: number) => ({ id: String(i + 1), text: l }));
    setBusy(true);
    try { await api.patch(`/answer-keys/${keyId}/groups/${groupKey}`, { title: title || null, ...(g.kind === "gapfill" ? { passage } : {}), bank: parsed.length ? parsed : null }); toast.ok("Saved."); onSaved(); onClose(); }
    catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} wide title={g.kind === "gapfill" ? "Edit gap-fill passage" : g.kind === "match" ? "Edit matching list" : "Edit word box"}
      footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={busy || (g.kind === "gapfill" && blanks !== items.length)} onClick={save}>{busy ? t("Saving…") : t("Save")}</button></>}>
      <div className="space-y-3">
        <Field label="Heading (optional)" hint="Shown to students above the questions."><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={g.kind === "gapfill" ? "Fill in the gaps" : g.kind === "match" ? "Match 1–6 to a–f" : "Use a word from the box"} /></Field>
        {g.kind === "gapfill" && <Field label="Passage" hint={`Keep one {{n}} per blank: {{1}} is question ${items[0]?.label}, {{2}} is ${items[1]?.label ?? "the next"} … (${blanks} of ${items.length} blanks).`}>
          <textarea className="input min-h-[7.5rem]" value={passage} onChange={(e) => setPassage(e.target.value)} /></Field>}
        <Field label={g.kind === "match" ? "Matching list (one per line, e.g. a) a place to sleep)" : g.kind === "gapfill" ? "Word box (optional, one word per line)" : "Words in the box (one per line)"}>
          <textarea className="input min-h-[6.25rem] font-mono text-sm" value={bank} onChange={(e) => setBank(e.target.value)} /></Field>
        <p className="text-xs text-muted">{t("Answers stay on each question. If you rename a word here, update the answers that use it.")}</p>
      </div>
    </Modal>
  );
}

/** Edit the key's text — what was pasted, or what was read from the file — and read it again. */
function EditKeyText({ k, onClose, onDone }: { k: any; onClose: () => void; onDone: () => void }) { const t = useT();
  const src = useQuery({ queryKey: ["key-text", k.file?.id], queryFn: () => api.get(`/files/${k.file.id}/text`), enabled: !!k.file, staleTime: 0 });
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); const toast = useToast();
  // A key typed in by hand has no text yet: start from its questions in the paste format.
  const fromItems = () => k.items.map((i: any) => `${i.label}. ${i.prompt ? `${i.prompt} => ` : ""}${i.answer ?? ""}${i.alternatives?.length ? ` | ${i.alternatives.join(" | ")}` : ""} [${i.marks}]`).join("\n");
  const value = text ?? (k.file ? (src.data ? src.data.text : "") : fromItems());
  const save = async () => {
    setBusy(true);
    try { await api.put(`/answer-keys/${k.id}/text`, { text: value }); toast.ok("Reading your key…"); onDone(); onClose(); } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} wide title="Edit text & read again" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={busy || !value.trim() || (!!k.file && src.isLoading && text === null)} onClick={save}>{busy ? t("Saving…") : t("Read again")}</button></>}>
      <div className="space-y-2">
        <p className="text-sm text-muted">{k.file?.ext === "txt" ? t("This is the text you pasted.") : k.file ? t("This is the text read from {name}. Fix anything misread.", { name: k.file.name }) : t("Your questions, written in the paste format.")} {t(k.items.length ? "Reading again replaces the questions below, including changes you made to them one by one." : "Reading again replaces the questions below.")}</p>
        {k.file && src.isLoading && text === null ? <Spinner label="Loading the text…" /> :
          <textarea className="input min-h-[20rem] font-mono text-sm" aria-label={t("Answer key text")} value={value} onChange={(e) => setText(e.target.value)} />}
        <PasteHelp />
      </div>
    </Modal>
  );
}

function RenameKey({ k, onClose, onDone }: { k: any; onClose: () => void; onDone: () => void }) { const t = useT();
  const [title, setTitle] = useState(k.title); const [linked, setLinked] = useState(true); const [busy, setBusy] = useState(false); const toast = useToast(); const qc = useQueryClient();
  const acts: any[] = k.activities ?? [];
  const save = async () => {
    setBusy(true);
    try { const r = await api.patch(`/answer-keys/${k.id}`, { title: title.trim(), rename_linked: linked && acts.length > 0 }); toast.ok(r.renamed ? t("Renamed, with {n} linked activity.", { n: r.renamed }) : "Renamed."); qc.invalidateQueries({ queryKey: ["t-activities"] }); onDone(); onClose(); }
    catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Rename answer key" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={busy || !title.trim() || title.trim() === k.title} onClick={save}>{busy ? t("Saving…") : t("Rename")}</button></>}>
      <div className="space-y-3">
        <Field label="Title"><input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && title.trim()) void save(); }} /></Field>
        {acts.length > 0 && <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={linked} onChange={(e) => setLinked(e.target.checked)} /> {t("Also rename the linked activity ({list})", { list: acts.map((x) => x.title).join(", ") })}</label>}
        <p className="text-xs text-muted">{t("Only the name changes. Answers and marks stay as they are, so this works even when published homework uses the key.")}</p>
      </div>
    </Modal>
  );
}

/** Turn the key's questions into a practice activity (a draft to check), so they don't have to be typed again. */
function KeyToActivity({ k, onClose }: { k: any; onClose: () => void }) { const t = useT();
  const courses = useMyCourses();
  const [course, setCourse] = useState<string>(k.course_id ?? ""); const [busy, setBusy] = useState(false);
  const toast = useToast(); const nav = useNavigate(); const qc = useQueryClient();
  useEffect(() => { if (!course && courses.data?.length === 1) setCourse(courses.data[0].id); }, [courses.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const byHand = k.items.filter((i: any) => i.manual_only || i.qtype === "subjective").length;
  const noText = k.items.filter((i: any) => !i.manual_only && i.qtype !== "subjective" && !String(i.prompt ?? "").trim()).length;
  const go = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/answer-keys/${k.id}/to-activity`, { course_id: course || undefined });
      toast.ok(r.skipped.length ? t("Made an activity with {n} questions. {m} couldn't be copied: see the note at the top.", { n: r.items, m: r.skipped.length }) : t("Made an activity with {n} questions. Check it, then publish.", { n: r.items }));
      qc.invalidateQueries({ queryKey: ["t-activities"] }); qc.invalidateQueries({ queryKey: ["answer-key", k.id] }); nav(`/teach/activities/${r.id}`);
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Make an activity from this key" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={busy || !course} onClick={go}>{busy ? t("Creating…") : t("Create draft activity")}</button></>}>
      <div className="space-y-3">
        <p className="text-sm">{t("Copies the questions and answers into a new Mini practice test called “{title}”. It's a draft: check it, then publish it or set it as homework.", { title: k.title })}</p>
        {!k.course_id && <Field label="Course"><select className="input" value={course} onChange={(e) => setCourse(e.target.value)}><option value="">{t("Choose…")}</option>{(courses.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
        {(byHand > 0 || noText > 0) && <ul className="list-disc pl-5 text-sm text-muted">
          {byHand > 0 && <li>{t(byHand === 1 ? "{n} question is marked by hand, so it stays out." : "{n} questions are marked by hand, so they stay out.", { n: byHand })}</li>}
          {noText > 0 && <li>{t(noText === 1 ? "{n} question has an answer but no question text, so it stays out. Add the question with “Edit” first if you want it." : "{n} questions have an answer but no question text, so they stay out. Add the questions with “Edit” first if you want them.", { n: noText })}</li>}
        </ul>}
        {k.activities?.length > 0 && <p className="text-sm text-warn-ink">{t("You've already made {list} from this key. This makes another one.", { list: k.activities.map((x: any) => `“${x.title}”`).join(", ") })}</p>}
      </div>
    </Modal>
  );
}

function PasteHelp() { const t = useT();
  return (
<details className="text-sm text-muted"><summary className="cursor-pointer font-semibold">{t("How to write it")}</summary><ul className="mt-1 list-disc space-y-0.5 pl-5">
            <li>{t("One question per line, starting with its number. Answers alone (")}<code>1. Paris</code>{t(") work too.")}</li>
            <li>{t("Add the question with")} <code>{"=>"}</code>: <code>{"1. Capital of France? => Paris"}</code></li>
            <li>{t("Marks go at the end in square brackets:")} <code>[2]</code>{t(". That number always wins.")}</li>
            <li>{t("Working: add it after the answer,")} <code>{"=> 13x − 27 working: 10x − 15 − 12 + 3x"}</code>{t(", or on the next line starting")} <code>Working:</code>{t(". Students see it after you send marks.")}</li>
            <li>{t("Maths answers are checked for equivalence, so")} <code>13x − 27</code> {t("also accepts")} <code>-27 + 13x</code> {t("and")} <code>x²</code> {t("accepts")} <code>x^2</code>{t(". An answer in a different form (expanded instead of factorised, not simplified) is left for you to check.")}</li>
            <li>{t("Other accepted answers:")} <code>don't | do not</code> {t("or")} <code>colour / color</code>.</li>
            <li>{t("Multiple choice: list the options (")}<code>A) … B) … C) …</code>{t(", any number up to H) on the line or on the lines below, then")} <code>{"=> B"}</code>.</li>
            <li>{t("Numbering can restart under a heading like")} <code>Task 3</code> {t("or")} <code>Part B</code>{t("; those questions become 3.1, 3.2 … or B.1, B.2 …")}</li>
            <li>{t("Gap-fill with several blanks: put each answer in curly brackets,")} <code>4. I {t("{was walking}")} (walk) home when it {"{started}"} (start) to rain.</code> {t("Each blank becomes 4a, 4b … Or use")} <code>___</code> {t("and list the answers after")} <code>{"=>"}</code> {t("separated by")} <code>;</code>.</li>
            <li>{t("Word box: a line")} <code>Word box: went | saw | had</code>{t(", then the questions. Students pick from the box; it's shown once. End it with")} <code>End box</code>.</li>
            <li>{t("Matching: a line")} <code>Match:</code>{t(", the list")} <code>a) … b) …</code>{t(", then")} <code>{"1. bedroom => a"}</code>.</li>
          </ul></details>
  );
}

/** The uploaded file, or the text read from it (handy on a phone, and to spot what was misread). */
function OriginalView({ file }: { file: any }) { const t = useT();
  const [tab, setTab] = useState<"file" | "text">("file");
  const text = useQuery({ queryKey: ["key-text", file.id], queryFn: () => api.get(`/files/${file.id}/text`), enabled: tab === "text" });
  return (
    <div className="space-y-2">
      {file.ext !== "txt" && <Tabs tabs={[["file", "File"], ["text", "Text read from it"]]} value={tab} onChange={setTab} />}
      <div className="max-h-[75vh] overflow-auto">
        {tab === "file" ? <FilePreview fileId={file.id} /> : <Query q={text} label="Loading the text…">{(d: any) => <pre className="whitespace-pre-wrap font-mono text-sm">{d.text || t("No text could be read from this file.")}</pre>}</Query>}
      </div>
    </div>
  );
}

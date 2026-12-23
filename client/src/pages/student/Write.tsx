// Timed essay writing. The server owns the clock and the saved draft; this page only mirrors them.
// Safety rules: never overwrite a newer server version silently, keep a local backup while offline,
// and lock editing the moment the server says time is up.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Highlight from "@tiptap/extension-highlight";
import CharacterCount from "@tiptap/extension-character-count";
import Placeholder from "@tiptap/extension-placeholder";
import { api, ApiError } from "../../lib/api";
import { relTime } from "../../lib/format";
import { AttachedMaterials, Chip, Confirm, ErrorBox, Icon, IconTile, Modal, Notice, RichText, Spinner, useToast, Vignette } from "../../components/ui";
import { FilePreview } from "../common/MaterialView";
import { useT } from "../../lib/i18n";

type State = { id: string; status: string; version: number; html: string; word_count: number; remaining_ms: number | null; in_grace: boolean; expired: boolean; grace_sec: number; last_saved_at: string | null; submitted_at: string | null; auto_submitted: boolean; time_limit_sec: number | null; extension_sec: number };
type SaveState = "saved" | "saving" | "dirty" | "offline" | "error";

const backupKey = (sid: string) => `upwise:essay:${sid}`;
const readBackup = (sid: string) => { try { return JSON.parse(localStorage.getItem(backupKey(sid)) ?? "null") as { html: string; base: number; at: number } | null; } catch { return null; } };
const countWords = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0); // same rule as the server
const clock = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${h ? h + ":" : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(x).padStart(2, "0")}`; };

export default function Write() {
  const { id } = useParams(); // assignment id
  const a = useQuery({ queryKey: ["assignment", id], queryFn: () => api.get(`/assignments/${id}`) });
  const [state, setState] = useState<State | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const start = useCallback(async () => { setErr(null); try { setState(await api.post(`/assignments/${id}/writing`)); } catch (e) { setErr(e); } }, [id]);
  useEffect(() => { start(); }, [start]);
  if (err) return <ErrorBox error={err} retry={start} />;
  if (!state || !a.data) return <Spinner label="Opening your essay…" />;
  return <Writer a={a.data} initial={state} />;
}

function Writer({ a, initial }: { a: any; initial: State }) { const t = useT();
  const cfg = a.essay ?? {};
  const toast = useToast(); const qc = useQueryClient();
  const [st, setSt] = useState<State>(initial);
  const version = useRef(initial.version);
  const [save, setSave] = useState<SaveState>("saved");
  const [conflictState, setConflict] = useState<State | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [words, setWords] = useState(initial.word_count ?? 0);
  // Timer: anchor the server's remaining time to the local monotonic-ish clock at receipt (immune to wrong device clocks).
  const anchor = useRef({ at: Date.now(), remaining: initial.remaining_ms });
  const [now, setNow] = useState(Date.now());
  const locked = st.status === "submitted" || st.status === "paused" || st.expired;
  const applyState = (s: State) => { setSt(s); version.current = s.version; anchor.current = { at: Date.now(), remaining: s.remaining_ms }; };

  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [2, 3] } }), Underline, Highlight, CharacterCount, Placeholder.configure({ placeholder: "Start writing here…" })],
    content: initial.html || "",
    editable: !locked,
    onUpdate: ({ editor }) => { setWords(countWords(editor.getText())); setSave("dirty"); localStorage.setItem(backupKey(initial.id), JSON.stringify({ html: editor.getHTML(), base: version.current, at: Date.now() })); },
  });
  useEffect(() => { editor?.setEditable(!locked); }, [locked, editor]);

  // Restore an unsaved local backup made against the current server version (e.g. typed while offline).
  useEffect(() => {
    if (!editor) return;
    setWords(countWords(editor.getText()));
    const b = readBackup(initial.id);
    if (b && b.base === initial.version && b.html !== initial.html && !locked) { editor.commands.setContent(b.html); setWords(countWords(editor.getText())); setSave("dirty"); toast.info("Restored writing saved on this device that hadn't reached the server yet."); }
    else if (b && b.base < initial.version) localStorage.removeItem(backupKey(initial.id)); // server already has newer work
  }, [editor]);

  const saving = useRef(false);
  const doSave = useCallback(async () => {
    if (!editor || saving.current || locked) return;
    saving.current = true; setSave("saving");
    const html = editor.getHTML();
    try {
      const s: State = await api.put(`/writing/${st.id}`, { html, version: version.current });
      applyState(s);
      const cur = editor.getHTML();
      if (cur === html) { setSave("saved"); localStorage.removeItem(backupKey(st.id)); } else setSave("dirty");
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        const server: State | undefined = e.details?.state;
        if (e.details?.reason === "version" && server) setConflict(server);
        else if (server) { applyState(server); toast.err(e.message); }
        setSave("error");
      } else if (e instanceof ApiError && e.status === 0) setSave("offline");
      else { setSave("error"); }
    } finally { saving.current = false; }
  }, [editor, st.id, locked]);

  // Autosave: shortly after typing stops, and at least every 15 s while there are changes.
  useEffect(() => { if (save !== "dirty") return; const h = window.setTimeout(doSave, 1500); return () => window.clearTimeout(h); }, [save, words, doSave]);
  useEffect(() => { const h = window.setInterval(() => { if (save === "dirty" || save === "offline" || save === "error") doSave(); }, 15_000); return () => window.clearInterval(h); }, [save, doSave]);
  useEffect(() => { const on = () => doSave(); window.addEventListener("online", on); return () => window.removeEventListener("online", on); }, [doSave]);
  useEffect(() => { const warn = (e: BeforeUnloadEvent) => { if (save !== "saved" && !locked) { e.preventDefault(); e.returnValue = ""; } }; window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn); }, [save, locked]);

  // Tick + re-sync with the server every 30 s (picks up extensions, pauses from elsewhere, auto-submit).
  useEffect(() => { const h = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(h); }, []);
  useEffect(() => {
    if (st.status === "submitted") return;
    const h = window.setInterval(async () => { try { const s: State = await api.get(`/writing/${st.id}`); if (s.version !== version.current && s.status !== "submitted") setConflict(s); else applyState(s); } catch { /* offline: keep local timer */ } }, 30_000);
    return () => window.clearInterval(h);
  }, [st.id, st.status]);

  const remaining = anchor.current.remaining === null ? null : st.status === "paused" ? anchor.current.remaining : anchor.current.remaining - (now - anchor.current.at);
  const graceLeft = remaining !== null ? remaining + st.grace_sec * 1000 : null;
  // When the hard stop passes, flush and ask the server (which auto-submits the last saved draft).
  const stopped = useRef(false);
  useEffect(() => {
    if (graceLeft === null || graceLeft > 0 || stopped.current || st.status === "submitted") return;
    stopped.current = true;
    editor?.setEditable(false);
    window.setTimeout(async () => { try { applyState(await api.get(`/writing/${st.id}`)); } catch { /* ignore */ } }, 4000);
  }, [graceLeft]);
  // Last-minute save so the auto-submitted draft is as fresh as possible.
  useEffect(() => { if (remaining !== null && remaining < 20_000 && remaining > -st.grace_sec * 1000 && save === "dirty") doSave(); }, [Math.floor((remaining ?? 1e9) / 5000)]);

  const pause = async (p: boolean) => { setBusy(true); try { if (p && save !== "saved") await doSave(); applyState(await api.post(`/writing/${st.id}/${p ? "pause" : "resume"}`)); } catch (e) { toast.err(e); } finally { setBusy(false); } };
  const submit = async () => {
    if (!editor) return;
    setBusy(true);
    try {
      const r = await api.post(`/writing/${st.id}/submit`, { html: editor.getHTML(), version: version.current });
      localStorage.removeItem(backupKey(st.id)); applyState(r.state); setConfirmSubmit(false); setSave("saved");
      toast.ok("Essay handed in!");
      qc.invalidateQueries({ queryKey: ["assignment", a.id] }); qc.invalidateQueries({ queryKey: ["assignments"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); qc.invalidateQueries({ queryKey: ["me"] });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.details?.reason === "version") { setConflict(e.details.state); setConfirmSubmit(false); }
      else toast.err(e);
    } finally { setBusy(false); }
  };
  const resolve = async (keep: "server" | "mine") => {
    if (!conflictState || !editor) return;
    if (keep === "server") { editor.commands.setContent(conflictState.html || ""); applyState(conflictState); setWords(conflictState.word_count); setSave("saved"); localStorage.removeItem(backupKey(st.id)); }
    else { version.current = conflictState.version; setSt({ ...st, version: conflictState.version }); setSave("dirty"); }
    setConflict(null);
  };

  if (st.status === "submitted") {
    return (
      <div className="mx-auto max-w-2xl px-card p-8 text-center pop-in">
        <div className="mb-3 flex justify-center"><Vignette seed={a.id} size={120} /></div>
        <h1 className="h1">{st.auto_submitted ? t("Time's up — your essay was handed in") : t("Essay handed in")}</h1>
        <p className="mt-2 text-muted">{st.auto_submitted ? `${t("Your last saved draft was submitted automatically.")} ` : ""}{t("{n} words · submitted {when}. Your teacher will mark it and release your result.", { n: st.word_count, when: relTime(st.submitted_at) })}</p>
        <Link to={`/homework/${a.id}`} className="btn btn-primary mt-5">{t("Back to the assignment")}</Link>
      </div>
    );
  }
  const over = cfg.max_words && words > cfg.max_words;
  const under = cfg.min_words && words < cfg.min_words;
  const timerTone = remaining === null ? "" : remaining <= 0 ? "bg-danger text-primary-on" : remaining < 5 * 60_000 ? "bg-danger-soft text-danger-ink" : remaining < 15 * 60_000 ? "bg-warn-soft text-warn-ink" : "bg-sky-soft text-sky-ink";
  // A reading to write about (a long brief or attached materials) sits beside the editor on wide screens, always in view.
  const reading = String(a.instructions ?? "").length > 300 || (a.materials ?? []).length > 0;
  const task = (
    <>
      {cfg.prompt && <p className="mt-2 font-semibold">{cfg.prompt}</p>}
      {a.instructions && <RichText text={a.instructions} className={`mt-1 ${reading ? "text-[0.9375rem] leading-relaxed" : "text-sm text-muted"}`} />}
      <p className="mt-1 text-xs text-muted">{cfg.min_words ? `${t("At least {n} words.", { n: cfg.min_words })} ` : ""}{cfg.max_words ? t("No more than {n} words.", { n: cfg.max_words }) : ""}</p>
      {a.rubric && <ul className="mt-2 grid gap-1 text-xs sm:grid-cols-2">{a.rubric.criteria.map((c: any) => <li key={c.id} className="pxc bg-lilac-soft p-1.5"><b>{c.label}</b> · {t("{n} marks", { n: c.max })}</li>)}</ul>}
      {(a.materials ?? []).length > 0 && <div className="mt-3"><AttachedMaterials items={a.materials} /></div>}
      {(a.materials ?? []).filter((m: any) => m.file_id).slice(0, 3).map((m: any, i: number) => (
        <details key={m.id} className="mt-2 card-flat p-2" open={i === 0}><summary className="cursor-pointer text-sm font-semibold">{m.title}</summary><div className="mt-2 text-[0.9375rem] leading-relaxed"><FilePreview fileId={m.file_id} /></div></details>))}
    </>
  );
  return (
    <div className={`mx-auto ${reading ? "max-w-[100rem]" : "max-w-4xl"}`}>
      <div className="sticky top-16 z-10 -mx-2 mb-3 flex flex-wrap items-center gap-2 frame bg-surface/95 px-3 py-2 backdrop-blur">
        <Link to={`/homework/${a.id}`} className="btn btn-ghost btn-sm"><Icon name="back" size={12} /> {t("Exit")}</Link>
        <IconTile name="pencil" tone="peach" size={36} className="hidden sm:grid" /><div className="min-w-0 flex-1"><div className="truncate font-semibold">{a.title}</div><div className="flex items-center gap-1 text-xs text-muted" aria-live="polite"><span className={`inline-block h-2 w-2 ${save === "saved" ? "bg-success" : save === "saving" || save === "dirty" ? "bg-warn" : "bg-danger"}`} aria-hidden="true" />{save === "saved" ? `Saved${st.last_saved_at ? " " + relTime(st.last_saved_at) : ""}` : save === "saving" ? t("Saving…") : save === "dirty" ? t("Unsaved changes…") : save === "offline" ? t("Offline — saved on this device, will sync when you reconnect") : t("Couldn't save — retrying")}</div></div>
        {remaining !== null && (
          <div className={`inline-flex items-center gap-1.5 pxc border border-edge px-3 py-1 text-center num text-lg ${timerTone}`} role="timer" aria-label={t("Time remaining")}>
            <Icon name="clock" size={14} />{st.status === "paused" ? `Paused ${clock(remaining)}` : remaining > 0 ? clock(remaining) : graceLeft! > 0 ? `Grace ${clock(graceLeft!)}` : t("Time's up")}
          </div>
        )}
        <span className={`chip ${over ? "bg-danger-soft text-danger-ink" : under ? "bg-warn-soft text-warn-ink" : "bg-sage-soft text-sage-ink"}`}>{t("{n} words", { n: cfg.max_words ? `${words} / ${cfg.max_words}` : words })}</span>
        {cfg.allow_pause && remaining !== null && <button className="btn btn-soft btn-sm" disabled={busy || st.expired} onClick={() => pause(st.status !== "paused")}>{st.status === "paused" ? t("Resume") : t("Pause")}</button>}
        <button data-tour="write-submit" className="btn btn-primary btn-sm" disabled={busy || !words || !!over || st.status === "paused" || (graceLeft !== null && graceLeft <= 0)} onClick={() => setConfirmSubmit(true)}>{t("Hand in")}</button>
      </div>
      {remaining !== null && remaining <= 0 && graceLeft! > 0 && <Notice tone="danger" icon="alert" title="Time's up!" className="mb-3">{t("You're in the grace period — hand in now. Your last saved work is submitted automatically when it ends.")}</Notice>}
      {st.status === "paused" && <Notice tone="info" icon="clock" title="Paused" className="mb-3">{t("The timer has stopped. Resume when you're ready.")}</Notice>}
      {st.extension_sec > 0 && <div className="mb-3"><Chip tone="info">{t("Your teacher added {n} extra minutes", { n: Math.round(st.extension_sec / 60) })}</Chip></div>}
      <div className={reading ? "grid gap-4 lg:grid-cols-2 lg:items-start" : ""}>
        {reading
          ? <aside aria-label={t("Task and reading")} className="card-flat p-3 lg:sticky lg:top-[8.5rem] lg:max-h-[calc(100vh-9.5rem)] lg:overflow-y-auto"><div className="flex items-center gap-2 font-semibold"><Icon name="clipboard" size={15} />{t("Task and reading")}</div>{task}</aside>
          : <details className="mb-3 card-flat p-3" open={!initial.html}><summary className="flex cursor-pointer items-center gap-2 font-semibold"><Icon name="clipboard" size={15} />{t("Task")}</summary>{task}</details>}
        <div>
          <Toolbar editor={editor} disabled={locked} />
          <div data-tour="write-editor" className={`px-card paper prose-essay min-h-[55vh] p-5 sm:p-8 ${locked ? "opacity-80" : ""}`}><EditorContent editor={editor} /></div>
        </div>
      </div>
      <Confirm open={confirmSubmit} title="Hand in your essay?" confirmLabel="Hand in" busy={busy} onConfirm={submit} onClose={() => setConfirmSubmit(false)}>
        <p>{t("{n} words.", { n: words })}{under ? <b className="text-warn"> {t("That's below the {n}-word minimum — you can still hand in.", { n: cfg.min_words })}</b> : ""}</p>
        <p className="text-sm text-muted mt-1">{t("You can't edit it after handing in.")}</p>
      </Confirm>
      <Modal open={!!conflictState} onClose={() => {}} title="Your essay changed somewhere else" footer={<><button className="btn btn-soft" onClick={() => resolve("server")}>{t("Use the saved version")}</button><button className="btn btn-primary" onClick={() => resolve("mine")}>{t("Keep what's on this screen")}</button></>}>
        <p>{t("It looks like this essay was edited in another tab or device. Choose which version to keep — the other will be replaced.")}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 text-sm">
          <div className="card-flat p-2"><b>{t("Saved version")}</b><div className="text-muted">{t("{n} words", { n: conflictState?.word_count ?? 0 })} · {relTime(conflictState?.last_saved_at)}</div></div>
          <div className="pxc border-2 border-primary bg-primary-soft p-2"><b>{t("This screen")}</b><div className="text-muted">{t("{n} words", { n: words })}</div></div>
        </div>
      </Modal>
    </div>
  );
}

function Toolbar({ editor, disabled }: { editor: Editor | null; disabled: boolean }) { const t = useT();
  if (!editor) return null;
  const B = ({ on, active, label, children }: { on: () => void; active?: boolean; label: string; children: React.ReactNode }) =>
    <button type="button" aria-label={label} title={label} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={on} className={`grid h-9 min-w-9 place-items-center pxc border-2 px-2 text-sm font-semibold transition-transform active:translate-y-px ${active ? "border-primary bg-primary-soft text-primary-ink" : "border-edge bg-surface hover:bg-sunken"} disabled:opacity-50`}>{children}</button>;
  const c = () => editor.chain().focus();
  return (
    <div data-tour="write-tools" className="mb-2 flex flex-wrap gap-1 card-flat p-1.5" role="toolbar" aria-label={t("Formatting")}>
      <B label="Bold" on={() => c().toggleBold().run()} active={editor.isActive("bold")}>B</B>
      <B label="Italic" on={() => c().toggleItalic().run()} active={editor.isActive("italic")}><i>I</i></B>
      <B label="Underline" on={() => c().toggleUnderline().run()} active={editor.isActive("underline")}><u>U</u></B>
      <B label="Highlight" on={() => c().toggleHighlight().run()} active={editor.isActive("highlight")}><mark>H</mark></B>
      <B label="Heading" on={() => c().toggleHeading({ level: 2 }).run()} active={editor.isActive("heading", { level: 2 })}>H2</B>
      <B label="Bulleted list" on={() => c().toggleBulletList().run()} active={editor.isActive("bulletList")}>•</B>
      <B label="Numbered list" on={() => c().toggleOrderedList().run()} active={editor.isActive("orderedList")}>1.</B>
      <B label="Quote" on={() => c().toggleBlockquote().run()} active={editor.isActive("blockquote")}><span className="font-display font-extrabold text-lg leading-none">“</span></B>
      <B label="Undo" on={() => c().undo().run()}><Icon name="back" size={14} /></B>
      <B label="Redo" on={() => c().redo().run()}><Icon name="arrow" size={14} /></B>
    </div>
  );
}

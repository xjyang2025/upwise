// Bulk question tools for the activity editor: import from pasted text or a CSV (no AI needed),
// and copy or move selected questions into another activity.
import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Chip, Field, Icon, Modal, Tabs, useToast } from "../../components/ui";

const MAX_ITEMS = 60;
const QUIZ = ["practice", "mcq", "truefalse", "fill", "short"];
const PAIRS = ["flashcards", "matching", "crossword", "wordsearch"];
export const canImport = (type: string) => QUIZ.includes(type) || PAIRS.includes(type);

const KIND_LABEL: Record<string, string> = { mcq: "Multiple choice", truefalse: "True or false", fill: "Fill in the blank", short: "Short answer" };
const TEXT_EXAMPLE = `1. What is the capital of France?
a) Berlin
b) Paris *
c) Madrid
d) Rome
Explanation: Paris has been the capital for centuries.

2. Which of these are prime numbers?
a) 2
b) 4
c) 7
Answer: A, C

3. The Sun is a star.
Answer: True

4. Water boils at ___ °C at sea level.
Answer: 100 | one hundred

5. Name the process plants use to make food.
Answer: photosynthesis`;
const PAIR_EXAMPLE: Record<string, string> = {
  flashcards: "Osmosis | Water moving through a membrane\nDiffusion | Particles spreading from high to low concentration",
  matching: "Osmosis | Water moving through a membrane\nDiffusion | Particles spreading from high to low concentration",
  crossword: "CHLOROPHYLL | The green pigment in leaves\nSTOMATA | Tiny pores on the underside of a leaf",
  wordsearch: "chlorophyll | The green pigment in leaves\nstomata",
};
const CSV_TEMPLATE: Record<string, string> = {
  quiz: `question,a,b,c,d,answer,explanation,type
What is the capital of France?,Berlin,Paris,Madrid,Rome,B,Paris has been the capital for centuries.,
Which of these are prime numbers?,2,4,7,,"A, C",,
The Sun is a star.,,,,,True,,
Water boils at ___ °C at sea level.,,,,,100 | one hundred,,
Name the process plants use to make food.,,,,,photosynthesis,,short
`,
  flashcards: "front,back\nOsmosis,Water moving through a membrane\n",
  matching: "term,definition\nOsmosis,Water moving through a membrane\n",
  crossword: "answer,clue\nCHLOROPHYLL,The green pigment in leaves\n",
  wordsearch: "word,clue\nchlorophyll,The green pigment in leaves\n",
};

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Short one-line summary of an imported item for the preview list. */
function summary(type: string, it: any): string {
  if (it.prompt) return it.prompt;
  if (it.statement) return it.statement;
  if (it.text) return it.text;
  if (it.front) return `${it.front} → ${it.back}`;
  if (it.left) return `${it.left} → ${it.right}`;
  if (type === "crossword") return `${it.answer}: ${it.clue}`;
  return it.word ?? "";
}
function answerOf(it: any): string {
  if (it.options) return it.correct.map((c: string) => `${c.toUpperCase()}) ${it.options.find((o: any) => o.id === c)?.text ?? ""}`).join(", ");
  if (typeof it.answer === "boolean") return it.answer ? "True" : "False";
  if (it.answers) return it.answers.join(" | ");
  if (typeof it.answer === "string" && it.prompt) return [it.answer, ...(it.alternatives ?? [])].join(" | ");
  return "";
}

export function ImportQuestionsModal({ open, onClose, x, current, onImport }: { open: boolean; onClose: () => void; x: any; current: number; onImport: (items: any[]) => void }) {
  const pairs = PAIRS.includes(x.type);
  const [mode, setMode] = useState<"text" | "csv">("text");
  const [text, setText] = useState(""); const [file, setFile] = useState("");
  const [res, setRes] = useState<any>(null); const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null); const t = useToast();
  const reset = () => { setText(""); setFile(""); setRes(null); if (fileRef.current) fileRef.current.value = ""; };
  const close = () => { reset(); onClose(); };
  const check = async (body: string, format: "auto" | "csv") => {
    if (!body.trim()) { setRes(null); return; }
    setBusy(true);
    try { setRes(await api.post(`/activities/${x.id}/import/preview`, { text: body, format })); } catch (e) { t.err(e); } finally { setBusy(false); }
  };
  const readFile = async (f?: File) => {
    if (!f) return;
    if (f.size > 2_000_000) { t.err(new Error("That file is too big. Keep it under 2 MB.")); return; }
    if (/\.xlsx?$/i.test(f.name)) { t.err(new Error("Save the spreadsheet as CSV first (File → Save as → CSV), or copy the cells and paste them in the Paste text tab.")); return; }
    const body = await f.text(); setFile(f.name); setText(body); check(body, /\.(csv|tsv)$/i.test(f.name) ? "csv" : "auto");
  };
  const room = MAX_ITEMS - current;
  const items: any[] = res?.items ?? [];
  const tooMany = items.length > room;
  return (
    <Modal open={open} onClose={close} wide title="Import questions"
      footer={<><button className="btn btn-ghost" onClick={close}>Cancel</button>
        {mode === "text" && <button className="btn btn-soft" disabled={!text.trim() || busy} onClick={() => check(text, "auto")}>{busy ? "Checking…" : "Check"}</button>}
        <button className="btn btn-primary" disabled={!items.length || tooMany || busy} onClick={() => { onImport(items); t.ok(`Added ${items.length} question${items.length === 1 ? "" : "s"}. Check them, then save.`); close(); }}>
          {items.length ? `Add ${items.length} question${items.length === 1 ? "" : "s"}` : "Add questions"}</button></>}>
      <div className="space-y-3">
        <p className="text-sm text-muted">Bring in a whole list at once. This doesn't use AI: the questions are read exactly as you wrote them. They're added to the editor below, so you can check them before you save.</p>
        <Tabs tabs={[["text", "Paste text"], ["csv", "Upload CSV"]]} value={mode} onChange={(v) => { setMode(v); reset(); }} />
        {mode === "text" ? (<>
          <Field label={pairs ? "One per line: term | meaning" : "Questions"} hint={pairs ? "You can also paste two columns copied from a spreadsheet." : "Leave a blank line between questions. You can also paste cells copied from a spreadsheet, with a header row."}>
            <textarea className="input min-h-[220px] font-mono text-sm" value={text} placeholder={pairs ? PAIR_EXAMPLE[x.type] : TEXT_EXAMPLE} onChange={(e) => { setText(e.target.value); setRes(null); }} />
          </Field>
          {!pairs && <details className="pxc bg-sunken p-3 text-sm">
            <summary className="cursor-pointer font-semibold">How to write the questions</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Start each question on a new line. Numbers like “1.” are optional. Leave a blank line between questions.</li>
              <li><b>Multiple choice:</b> put options on their own lines as <code>a)</code> <code>b)</code> <code>c)</code>…, and mark the right one with <code>*</code>, or add <code>Answer: B</code>. For more than one right answer, write <code>Answer: A, C</code>.</li>
              <li><b>True or false:</b> no options, and <code>Answer: True</code> or <code>Answer: False</code>.</li>
              <li><b>Fill in the blank:</b> write <code>___</code> where the gap goes, then <code>Answer: word</code>. Separate other accepted answers with <code>|</code>.</li>
              <li><b>Short answer:</b> anything else with <code>Answer: …</code>. Add more accepted answers with <code>|</code> or an <code>Also accept:</code> line.</li>
              <li><code>Explanation: …</code> is shown to students after they answer. <code>Type: short</code> forces a kind if Upwise guesses wrong.</li>
              <li>Answers are not case-sensitive, and extra spaces are ignored.</li>
            </ul>
            <button className="btn btn-ghost btn-sm mt-2" onClick={() => { setText(TEXT_EXAMPLE); setRes(null); }}>Use this example</button>
          </details>}
        </>) : (
          <div className="space-y-2">
            <Field label="CSV file" hint={pairs ? "Two columns with a header row, e.g. term, definition." : "A header row with question, a, b, c, d, answer and (optional) explanation and type. Excel and Google Sheets can both save as CSV."}>
              <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" className="input" onChange={(e) => readFile(e.target.files?.[0])} />
            </Field>
            <button className="btn btn-ghost btn-sm" onClick={() => download(`upwise-${pairs ? x.type : "questions"}-template.csv`, CSV_TEMPLATE[pairs ? x.type : "quiz"])}><Icon name="download" size={14} /> Download a CSV template</button>
            {file && <p className="text-xs text-muted">Read from {file}.</p>}
          </div>
        )}
        {res && (
          <div className="space-y-2">
            <p className="font-semibold">{items.length ? `${items.length} question${items.length === 1 ? "" : "s"} ready to add` : "No questions could be read"}{res.errors.length ? `, ${res.errors.length} need${res.errors.length === 1 ? "s" : ""} fixing` : ""}.</p>
            {tooMany && <p className="pxc bg-warn-soft p-2 text-sm font-semibold">An activity holds up to {MAX_ITEMS} questions and this one has {current}, so only {Math.max(0, room)} more fit. Remove some, or split them into two activities.</p>}
            {res.errors.length > 0 && <div className="pxc bg-danger-soft p-2 text-sm"><p className="font-semibold">Not added. Fix these and check again:</p><ul className="mt-1 list-disc pl-5">{res.errors.map((e: any, i: number) => <li key={i}>{e.at ? <b>{e.at}</b> : null} {e.message}</li>)}</ul></div>}
            {items.length > 0 && <ol className="max-h-64 space-y-1 overflow-auto pxc border-2 border-edge p-2 text-sm">{items.map((it, i) => (
              <li key={it.id} className="flex flex-wrap items-baseline gap-2"><span className="w-6 text-muted">{i + 1}.</span>{it.kind && <Chip>{KIND_LABEL[it.kind] ?? it.kind}</Chip>}<span className="min-w-0 flex-1 truncate">{summary(x.type, it)}</span>{answerOf(it) && <span className="text-xs text-success">✓ {answerOf(it)}</span>}</li>))}</ol>}
          </div>
        )}
      </div>
    </Modal>
  );
}

export function TransferModal({ open, onClose, x, selected, locked, onDone }: { open: boolean; onClose: () => void; x: any; selected: string[]; locked: boolean; onDone: (r: { mode: string }) => void }) {
  const list = useQuery({ queryKey: ["t-activities"], queryFn: () => api.get("/activities"), enabled: open });
  const [mode, setMode] = useState<"copy" | "move">("copy");
  const [target, setTarget] = useState(""); const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false); const [done, setDone] = useState<any>(null);
  const t = useToast(); const qc = useQueryClient();
  const kinds = new Set(x.content.items.filter((i: any) => selected.includes(i.id)).map((i: any) => (x.type === "practice" ? i.kind : x.type)));
  // Where these questions can go: same type, or a Mini practice test when they're all quiz questions.
  const fits = (y: any) => y.id !== x.id && !["generating", "failed", "archived"].includes(y.status) && (y.type === x.type || (y.type === "practice" && [...kinds].every((k) => QUIZ.includes(k as string))) || (x.type === "practice" && kinds.size === 1 && y.type === [...kinds][0]));
  const options = (list.data ?? []).filter(fits);
  const close = () => { setDone(null); setTarget(""); setTitle(""); setMode("copy"); onClose(); };
  const go = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/activities/${x.id}/items/transfer`, { item_ids: selected, mode, ...(target ? { target_id: target } : { title: title || undefined }) });
      qc.invalidateQueries({ queryKey: ["t-activities"] }); qc.invalidateQueries({ queryKey: ["t-activity", r.target_id] });
      setDone(r); onDone({ mode });
      if (r.dropped?.length) t.ok(`${r.dropped.length} word(s) couldn't fit the grid: ${r.dropped.join(", ")}`);
    } catch (e) { t.err(e); } finally { setBusy(false); }
  };
  if (done) return (
    <Modal open={open} onClose={close} title={mode === "move" ? "Questions moved" : "Questions copied"} footer={<><button className="btn btn-ghost" onClick={close}>Stay here</button><Link className="btn btn-primary" to={`/teach/activities/${done.target_id}`} onClick={close}>Open {done.created ? "the new activity" : "it"}</Link></>}>
      <p>{done.count} question{done.count === 1 ? " was" : "s were"} {mode === "move" ? "moved" : "copied"} {done.created ? "into a new draft activity" : "to the end of that activity"}. Open it to check and save.</p>
    </Modal>
  );
  return (
    <Modal open={open} onClose={close} title={`Copy or move ${selected.length} question${selected.length === 1 ? "" : "s"}`}
      footer={<><button className="btn btn-ghost" onClick={close}>Cancel</button><button className="btn btn-primary" disabled={busy || !selected.length} onClick={go}>{busy ? "Working…" : mode === "move" ? "Move" : "Copy"}</button></>}>
      <div className="space-y-3">
        <Field label="Copy or move">
          <div className="flex flex-col gap-1">
            <label className="flex items-center gap-2"><input type="radio" name="xfer-mode" checked={mode === "copy"} onChange={() => setMode("copy")} /> Copy: keep them here too</label>
            <label className={`flex items-center gap-2 ${locked ? "text-muted" : ""}`}><input type="radio" name="xfer-mode" disabled={locked} checked={mode === "move"} onChange={() => setMode("move")} /> Move: take them out of this activity{locked ? " (not possible once students have played it)" : ""}</label>
          </div>
        </Field>
        <Field label="To" hint="Questions are added at the end, with their answers and explanations.">
          <select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">A new draft activity</option>
            {options.map((y: any) => <option key={y.id} value={y.id} disabled={y.players > 0}>{y.title} · {y.label} · {y.course_name}{y.players > 0 ? " (played, locked)" : ""}</option>)}
          </select>
        </Field>
        {!target && <Field label="New activity title (optional)"><input className="input" value={title} placeholder={`${x.title} (selected questions)`} onChange={(e) => setTitle(e.target.value)} /></Field>}
        <p className="text-xs text-muted">To combine activities, open each one, select its questions and copy them into the same activity.</p>
      </div>
    </Modal>
  );
}

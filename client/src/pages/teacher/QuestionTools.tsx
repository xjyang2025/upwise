// Bulk question tools for the activity editor: import from pasted text or a CSV (no AI needed),
// and copy or move selected questions into another activity.
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Chip, Field, Icon, Modal, Tabs, useToast } from "../../components/ui";
import { tr, useT } from "../../lib/i18n";

const MAX_ITEMS = 60;
const QUIZ = ["practice", "mcq", "truefalse", "fill", "short", "open"];
const PAIRS = ["flashcards", "matching", "crossword", "wordsearch"];
export const canImport = (type: string) => QUIZ.includes(type) || PAIRS.includes(type);

const HELP = [
  "Start each question on a new line. Numbers like “1.” are optional. Leave a blank line between questions.",
  "**Multiple choice:** put options on their own lines as `a)` `b)` `c)`…, and mark the right one with `*`, or add `Answer: B`. For more than one right answer, write `Answer: A, C`.",
  "**True or false:** no options, and `Answer: True` or `Answer: False`.",
  "**Fill in the blank:** write `___` where the gap goes, then `Answer: word`. Separate other accepted answers with `|`.",
  "**Short answer:** anything else with `Answer: …`. Add more accepted answers with `|` or an `Also accept:` line.",
  "**Open question:** write `Type: open` under the question. Students answer in their own words and you read it. An `Answer:` is optional and shown as a good answer.",
  "`Explanation: …` is shown to students after they answer. `Type: short` forces a kind if Upwise guesses wrong.",
  "Answers are not case-sensitive, and extra spaces are ignored.",
];
const DONE: Record<string, string> = {
  "copy-new-1": "{n} question was copied into a new draft activity. Open it to check and save.", "copy-new-2": "{n} questions were copied into a new draft activity. Open it to check and save.",
  "copy-end-1": "{n} question was copied to the end of that activity. Open it to check and save.", "copy-end-2": "{n} questions were copied to the end of that activity. Open it to check and save.",
  "move-new-1": "{n} question was moved into a new draft activity. Open it to check and save.", "move-new-2": "{n} questions were moved into a new draft activity. Open it to check and save.",
  "move-end-1": "{n} question was moved to the end of that activity. Open it to check and save.", "move-end-2": "{n} questions were moved to the end of that activity. Open it to check and save.",
};
const KIND_LABEL: Record<string, string> = { mcq: "Multiple choice", truefalse: "True or false", fill: "Fill in the blank", short: "Short answer", open: "Open question" };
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

/** Help text with `code` and **bold** marked inline, so each tip is one translatable sentence. */
const Tip = ({ s }: { s: string }) => <>{s.split(/(`[^`]+`|\*\*[^*]+\*\*)/).map((p, i) => p.startsWith("`") ? <code key={i}>{p.slice(1, -1)}</code> : p.startsWith("**") ? <b key={i}>{p.slice(2, -2)}</b> : p)}</>;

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
  if (typeof it.answer === "boolean") return tr(it.answer ? "True" : "False");
  if (it.answers) return it.answers.join(" | ");
  if (typeof it.answer === "string" && it.prompt) return [it.answer, ...(it.alternatives ?? [])].join(" | ");
  return "";
}

export function ImportQuestionsModal({ open, onClose, x, current, onImport }: { open: boolean; onClose: () => void; x: any; current: number; onImport: (items: any[]) => void }) {
  const pairs = PAIRS.includes(x.type);
  const [mode, setMode] = useState<"text" | "csv">("text");
  const [text, setText] = useState(""); const [file, setFile] = useState("");
  const [res, setRes] = useState<any>(null); const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null); const toast = useToast(); const t = useT();
  const reset = () => { setText(""); setFile(""); setRes(null); if (fileRef.current) fileRef.current.value = ""; };
  const close = () => { reset(); onClose(); };
  const check = async (body: string, format: "auto" | "csv") => {
    if (!body.trim()) { setRes(null); return; }
    setBusy(true);
    try { setRes(await api.post(`/activities/${x.id}/import/preview`, { text: body, format })); } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const readFile = async (f?: File) => {
    if (!f) return;
    if (f.size > 2_000_000) { toast.err(new Error(t("That file is too big. Keep it under 2 MB."))); return; }
    if (/\.xlsx?$/i.test(f.name)) { toast.err(new Error(t("Save the spreadsheet as CSV first (File → Save as → CSV), or copy the cells and paste them in the Paste text tab."))); return; }
    const body = await f.text(); setFile(f.name); setText(body); check(body, /\.(csv|tsv)$/i.test(f.name) ? "csv" : "auto");
  };
  const room = MAX_ITEMS - current;
  const items: any[] = res?.items ?? [];
  const tooMany = items.length > room;
  return (
    <Modal open={open} onClose={close} wide title="Import questions"
      footer={<><button className="btn btn-ghost" onClick={close}>{t("Cancel")}</button>
        {mode === "text" && <button className="btn btn-soft" disabled={!text.trim() || busy} onClick={() => check(text, "auto")}>{busy ? t("Checking…") : t("Check")}</button>}
        <button className="btn btn-primary" disabled={!items.length || tooMany || busy} onClick={() => { onImport(items); toast.ok(t(items.length === 1 ? "Added {n} question. Check it, then save." : "Added {n} questions. Check them, then save.", { n: items.length })); close(); }}>
          {items.length ? t(items.length === 1 ? "Add {n} question" : "Add {n} questions", { n: items.length }) : t("Add questions")}</button></>}>
      <div className="space-y-3">
        <p className="text-sm text-muted">{t("Bring in a whole list at once. This doesn't use AI: the questions are read exactly as you wrote them. They're added to the editor below, so you can check them before you save.")}</p>
        <Tabs tabs={[["text", "Paste text"], ["csv", "Upload CSV"]]} value={mode} onChange={(v) => { setMode(v); reset(); }} />
        {mode === "text" ? (<>
          <Field label={pairs ? "One per line: term | meaning" : "Questions"} hint={pairs ? "You can also paste two columns copied from a spreadsheet." : "Leave a blank line between questions. You can also paste cells copied from a spreadsheet, with a header row."}>
            <textarea className="input min-h-[13.75rem] font-mono text-sm" value={text} placeholder={pairs ? PAIR_EXAMPLE[x.type] : TEXT_EXAMPLE} onChange={(e) => { setText(e.target.value); setRes(null); }} />
          </Field>
          {!pairs && <details className="pxc bg-sunken p-3 text-sm">
            <summary className="cursor-pointer font-semibold">{t("How to write the questions")}</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {HELP.map((h) => <li key={h}><Tip s={t(h)} /></li>)}
            </ul>
            <button className="btn btn-ghost btn-sm mt-2" onClick={() => { setText(TEXT_EXAMPLE); setRes(null); }}>{t("Use this example")}</button>
          </details>}
        </>) : (
          <div className="space-y-2">
            <Field label="CSV file" hint={pairs ? "Two columns with a header row, e.g. term, definition." : "A header row with question, a, b, c, d, answer and (optional) explanation and type. Excel and Google Sheets can both save as CSV."}>
              <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" className="input" onChange={(e) => readFile(e.target.files?.[0])} />
            </Field>
            <button className="btn btn-ghost btn-sm" onClick={() => download(`upwise-${pairs ? x.type : "questions"}-template.csv`, CSV_TEMPLATE[pairs ? x.type : "quiz"])}><Icon name="download" size={14} /> {t("Download a CSV template")}</button>
            {file && <p className="text-xs text-muted">{t("Read from {file}.", { file })}</p>}
          </div>
        )}
        {res && (
          <div className="space-y-2">
            <p className="font-semibold">{items.length ? t(items.length === 1 ? "{n} question ready to add." : "{n} questions ready to add.", { n: items.length }) : t("No questions could be read.")}{res.errors.length ? ` ${t(res.errors.length === 1 ? "{n} needs fixing." : "{n} need fixing.", { n: res.errors.length })}` : ""}</p>
            {tooMany && <p className="pxc bg-warn-soft p-2 text-sm font-semibold">{t("An activity holds up to {max} questions and this one has {n}, so only {room} more fit. Remove some, or split them into two activities.", { max: MAX_ITEMS, n: current, room: Math.max(0, room) })}</p>}
            {res.errors.length > 0 && <div className="pxc bg-danger-soft p-2 text-sm"><p className="font-semibold">{t("Not added. Fix these and check again:")}</p><ul className="mt-1 list-disc pl-5">{res.errors.map((e: any, i: number) => <li key={i}>{e.at ? <b>{e.at}</b> : null} {e.message}</li>)}</ul></div>}
            {items.length > 0 && <ol className="max-h-64 space-y-1 overflow-auto pxc border border-edge p-2 text-sm">{items.map((it, i) => (
              <li key={it.id} className="flex flex-wrap items-baseline gap-2"><span className="w-6 text-muted">{i + 1}.</span>{it.kind && <Chip>{t(KIND_LABEL[it.kind] ?? it.kind)}</Chip>}<span className="min-w-0 flex-1 truncate">{summary(x.type, it)}</span>{answerOf(it) && <span className="text-xs text-success">✓ {answerOf(it)}</span>}</li>))}</ol>}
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
  const toast = useToast(); const t = useT(); const qc = useQueryClient();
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
      if (r.dropped?.length) toast.ok(t("{n} word(s) couldn't fit the grid: {list}", { n: r.dropped.length, list: r.dropped.join(", ") }));
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  if (done) return (
    <Modal open={open} onClose={close} title={mode === "move" ? "Questions moved" : "Questions copied"} footer={<><button className="btn btn-ghost" onClick={close}>{t("Stay here")}</button><Link className="btn btn-primary" to={`/teach/activities/${done.target_id}`} onClick={close}>{t(done.created ? "Open the new activity" : "Open it")}</Link></>}>
      <p>{t(DONE[`${mode}-${done.created ? "new" : "end"}-${done.count === 1 ? 1 : 2}`], { n: done.count })}</p>
    </Modal>
  );
  return (
    <Modal open={open} onClose={close} title={t(selected.length === 1 ? "Copy or move {n} question" : "Copy or move {n} questions", { n: selected.length })}
      footer={<><button className="btn btn-ghost" onClick={close}>{t("Cancel")}</button><button className="btn btn-primary" disabled={busy || !selected.length} onClick={go}>{busy ? t("Working…") : mode === "move" ? t("Move") : t("Copy")}</button></>}>
      <div className="space-y-3">
        <Field label="Copy or move">
          <div className="flex flex-col gap-1">
            <label className="flex items-center gap-2"><input type="radio" name="xfer-mode" checked={mode === "copy"} onChange={() => setMode("copy")} /> {t("Copy: keep them here too")}</label>
            <label className={`flex items-center gap-2 ${locked ? "text-muted" : ""}`}><input type="radio" name="xfer-mode" disabled={locked} checked={mode === "move"} onChange={() => setMode("move")} /> {t("Move: take them out of this activity")}{locked ? ` ${t("(not possible once students have played it)")}` : ""}</label>
          </div>
        </Field>
        <Field label="Add them to" hint="Questions are added at the end, with their answers and explanations.">
          <select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">{t("A new draft activity")}</option>
            {options.map((y: any) => <option key={y.id} value={y.id} disabled={y.players > 0}>{y.title} · {t(y.label)} · {y.course_name}{y.players > 0 ? ` ${t("(played, locked)")}` : ""}</option>)}
          </select>
        </Field>
        {!target && <Field label="New activity title (optional)"><input className="input" value={title} placeholder={t("{title} (selected questions)", { title: x.title })} onChange={(e) => setTitle(e.target.value)} /></Field>}
        <p className="text-xs text-muted">{t("To combine activities, open each one, select its questions and copy them into the same activity.")}</p>
      </div>
    </Modal>
  );
}

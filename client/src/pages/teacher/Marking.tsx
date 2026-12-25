// Hybrid marking: the engine suggests, the teacher decides. Uncertain answers are never finalised automatically,
// and nothing reaches the student until the teacher releases it.
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDateTime, fmtDuration, relTime } from "../../lib/format";
import { Chip, Field, Icon, Modal, Notice, PageHeader, PxDots, Query, Section, StatusChip, useToast } from "../../components/ui";
import { FilePreview } from "../common/MaterialView";
import { useT } from "../../lib/i18n";

const VERDICT: Record<string, [string, string]> = { correct: ["Correct", "success"], incorrect: ["Incorrect", "danger"], partial: ["Partly right", "warn"], blank: ["Blank", "muted"], uncertain: ["Unsure — check", "warn"], subjective: ["Needs your judgement", "lilac"], manual: ["Teacher marks", "lilac"], unreadable: ["Couldn't read", "warn"] };

export default function Marking() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ["submission", id], queryFn: () => api.get(`/submissions/${id}`), refetchInterval: (qq) => ((qq.state.data as any)?.status === "processing" ? 3000 : false) });
  return <Query q={q}>{(s: any) => <MarkingView s={s} />}</Query>;
}

function MarkingView({ s }: { s: any }) { const t = useT();
  const qc = useQueryClient(); const toast = useToast(); const nav = useNavigate();
  const refresh = () => { qc.invalidateQueries({ queryKey: ["submission", s.id] }); qc.invalidateQueries({ queryKey: ["t-assignment", s.assignment.id] }); qc.invalidateQueries({ queryKey: ["teach-dashboard"] }); };
  const released = s.status === "released";
  const [reasonFor, setReasonFor] = useState<null | ((r: string) => void)>(null);
  const withReason = (fn: (r?: string) => Promise<void>) => released ? setReasonFor(() => (r: string) => fn(r)) : fn();
  const pending = s.results.filter((r: any) => r.final_marks === null).length;
  const idx = s.navigation.findIndex((n: any) => n.id === s.id);
  const prev = s.navigation[idx - 1], next = s.navigation[idx + 1];
  const nextToMark = s.navigation.slice(idx + 1).concat(s.navigation.slice(0, idx)).find((n: any) => ["needs_review", "submitted"].includes(n.status));
  const [ret, setRet] = useState(false); const [mail, setMail] = useState(false);
  const release = async () => { try { await api.post(`/submissions/${s.id}/release`); toast.ok(t("Released to {name}.", { name: s.student.name })); refresh(); if (nextToMark) nav(`/teach/submissions/${nextToMark.id}`); } catch (e) { toast.err(e); } };
  const acceptAll = async () => { try { const r = await api.post(`/submissions/${s.id}/accept-suggested`); toast.ok(t("Kept {n} sure auto-marks.", { n: r.accepted })); refresh(); } catch (e) { toast.err(e); } };
  const isQuestions = s.results.length > 0;
  const hand = (s.parts ?? []).filter((p: any) => p.type !== "questions"), waiting = hand.filter((p: any) => p.score === null).length; // mixed homework: parts the tutor marks one by one
  // Essays: the essay on the left, the score and comments beside it, so marking needs no scrolling past the essay.
  const essayMode = !!s.text_html && !s.file;
  const [quote, setQuote] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <PageHeader icon="pencil" tone="sage" back={`/teach/assignments/${s.assignment.id}/marking`} title={<span>{s.student.name} <span className="text-muted font-semibold">· {s.assignment.title}</span></span>}
        sub={<span className="flex flex-wrap items-center gap-2"><StatusChip s={s.status} />{t("Handed in {when}", { when: fmtDateTime(s.submitted_at) })}{s.is_late ? <Chip tone="warn">{t("Late")}{s.assignment.late_penalty_pct ? ` ${t("(−{n}% on release)", { n: s.assignment.late_penalty_pct })}` : ""}</Chip> : null}{s.auto_submitted ? <Chip tone="info">{t(s.submit_reason)}</Chip> : null}{s.time_taken_sec && s.assignment.kind !== "essay" ? <Chip><Icon name="clock" size={12} />{t("Took {time}", { time: fmtDuration(s.time_taken_sec) })}</Chip> : null}{s.attempts.length > 1 && <Chip>{t("Attempt {n} of {total}", { n: s.attempt, total: s.attempts.length })}</Chip>}</span>}
        actions={<>
          <button className="btn btn-ghost btn-sm" disabled={!prev} onClick={() => nav(`/teach/submissions/${prev.id}`)}>‹ {prev?.name.split(" ")[0] ?? ""}</button>
          <button className="btn btn-ghost btn-sm" disabled={!next} onClick={() => nav(`/teach/submissions/${next.id}`)}>{next?.name.split(" ")[0] ?? ""} ›</button>
        </>} />
      {s.status === "processing" && <div className="card flex items-center gap-3 bg-lilac-soft p-3 font-semibold"><PxDots className="bg-plum" /> {t("Reading and marking… this updates by itself.")}</div>}
      {s.auto_submitted && s.submit_reason === "Time ran out" && s.status !== "processing" && <TimeUpNote s={s} />}
      {s.extraction_note && <div className="card bg-info-soft p-3 text-sm">{s.extraction_note}</div>}
      <div className={`grid gap-4 ${s.file ? "xl:grid-cols-2" : essayMode ? "lg:grid-cols-[minmax(0,1.4fr)_minmax(21rem,1fr)]" : ""}`}>
        {s.file && <Section title="Student's file" icon="file" tone="sky" className="xl:sticky xl:top-20 xl:self-start"><div className="max-h-[calc(100dvh-10rem)] overflow-auto"><FilePreview fileId={s.file.id} /></div></Section>}
        {essayMode && <EssayPanel s={s} onQuote={setQuote} active={active} onPick={setActive} />}
        <div className={`space-y-4 ${essayMode ? "side-pane lg:pr-1" : ""}`}>
          {isQuestions && (
            <Section icon="check" tone="sky" title={t("Answers · {a}/{b}", { a: s.totals?.s ?? 0, b: s.totals?.m ?? s.max_score })} action={pending > 0 && <button className="btn btn-soft btn-sm" onClick={acceptAll} title={t("Keeps the marks the checker is sure about. Answers it's unsure of still wait for you.")}>{t("Accept the sure auto-marks")}</button>}>
              {pending > 0 ? <p className="mb-3 pxc bg-warn-soft p-2 text-sm font-semibold">{t(pending > 1 ? "{n} answers need your decision before release." : "{n} answer needs your decision before release.", { n: pending })}</p> : <p className="mb-3 pxc bg-success-soft p-2 text-sm font-semibold">{t("All answers have a mark.")}</p>}
              <ul className="space-y-3">{s.results.map((r: any) => <AnswerRow key={r.id} r={r} released={released} withReason={withReason} onSaved={refresh} />)}</ul>
            </Section>
          )}
          {s.text_html && !essayMode && <EssayPanel s={s} onQuote={setQuote} active={active} onPick={setActive} />}
          {s.parts ? <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr))]">{hand.map((p: any) => <GradePanel key={`${s.id}-${p.type}`} s={s} part={p} released={released} withReason={withReason} onSaved={refresh} />)}</div> : !isQuestions && <GradePanel s={s} released={released} withReason={withReason} onSaved={refresh} />}
          {s.text_html && <CommentsPanel s={s} quote={quote} setQuote={setQuote} active={active} onPick={setActive} onSaved={refresh} />}
          <FeedbackPanel s={s} onSaved={refresh} />
          <Section>
            <div className="flex flex-wrap items-center gap-2">
              {!released ? <button className="btn btn-success" disabled={pending > 0 || waiting > 0 || s.score === null && !isQuestions && !s.parts || s.status === "processing"} onClick={release}><Icon name="rocket" size={14} /> {t("Send marks to student")}</button> : <Chip tone="success">{t("Released {when}", { when: relTime(s.released_at) })}</Chip>}
              {!released && <button className="btn btn-soft" onClick={() => setRet(true)}>{t("Return for revision")}</button>}
              {(() => { const why = !s.email_configured ? t("Email isn't set up on this server yet, so nothing would be sent. An administrator adds the SMTP settings (see Admin › Audit & system).") : !s.student.has_guardian_email ? t("No guardian email for {name}. Add one under People.", { name: s.student.name }) : "";
                return <button className="btn btn-ghost" disabled={!!why} title={why || undefined} aria-describedby={why ? "guardian-why" : undefined} onClick={() => setMail(true)}>{t("Email guardian")}</button>; })()}
              {!released && s.file && <button className="btn btn-ghost" onClick={async () => { try { await api.post(`/submissions/${s.id}/reprocess`); toast.ok("Reading the file again."); refresh(); } catch (e) { toast.err(e); } }}>{t("Re-read file")}</button>}
              {nextToMark && <Link className="btn btn-ghost ml-auto" to={`/teach/submissions/${nextToMark.id}`}>{t("Next to mark:")} {nextToMark.name} ›</Link>}
            </div>
            {(pending > 0 || waiting > 0) && !released && <p className="mt-2 text-xs text-muted">{t(waiting > 0 ? "You can send the marks once every part has a mark." : "You can send the marks once every answer has a mark.")}</p>}
            {(!s.email_configured || !s.student.has_guardian_email) && <p id="guardian-why" className="mt-2 text-xs text-muted">{!s.email_configured ? t("Email guardian is off: email isn't set up on this server yet, so nothing would be sent. An administrator adds the SMTP settings (see Admin › Audit & system).") : t("Email guardian is off: there's no guardian email for {name}. Add one under People.", { name: s.student.name })}</p>}
          </Section>
          {s.history.length > 0 && <Section title="Change history" icon="archive" tone="lilac"><ul className="space-y-1 text-sm">{s.history.map((h: any) => <li key={h.id}>{fmtDateTime(h.created_at)} · {h.by_name}: {h.item_id ? "answer" : "score"} {h.old_value ?? "—"} → <b>{h.new_value}</b>{h.reason ? ` — “${h.reason}”` : ""}</li>)}</ul></Section>}
        </div>
      </div>
      <ReasonModal open={!!reasonFor} onClose={() => setReasonFor(null)} onGo={(r) => { reasonFor?.(r); setReasonFor(null); }} />
      <ReturnModal open={ret} onClose={() => setRet(false)} id={s.id} onDone={refresh} />
      <GuardianModal open={mail} onClose={() => setMail(false)} s={s} />
    </div>
  );
}

/** Work handed in by the clock may have gaps. Say which, so a blank doesn't look like a fault. */
function TimeUpNote({ s }: { s: any }) { const t = useT();
  const has = (k: string) => s.assignment.kind === k || s.parts?.some((p: any) => p.type === k);
  const blanks = s.file && !s.parts ? 0 : s.results.filter((r: any) => !String(r.student_answer ?? "").trim()).length; // an uploaded file isn't checked for blanks
  const gaps = [
    blanks > 0 && t(blanks === 1 ? "{n} question is blank" : "{n} questions are blank", { n: blanks }),
    has("essay") && !String(s.text_html ?? "").replace(/<[^>]*>|&nbsp;/g, "").trim() && t("nothing was written"),
    has("file") && !s.file && t("no file was added"),
    s.parts?.some((p: any) => p.type === "activity" && !p.auto) && t("the activity wasn't finished"),
  ].filter(Boolean);
  return <Notice tone="info" icon="clock" title="Time ran out, so this was handed in as it was.">{gaps.length ? t("Left undone: {list}.", { list: gaps.join(t(", ")) }) : t("Nothing was left blank.")}</Notice>;
}

function AnswerRow({ r, released, withReason, onSaved }: { r: any; released: boolean; withReason: (fn: (reason?: string) => Promise<void>) => void; onSaved: () => void }) { const t = useT();
  const [marks, setMarks] = useState<string>(r.final_marks ?? "");
  const [fb, setFb] = useState(r.feedback ?? "");
  const [open, setOpen] = useState(r.final_marks === null);
  const toast = useToast();
  useEffect(() => { setMarks(r.final_marks ?? ""); setFb(r.feedback ?? ""); }, [r.final_marks, r.feedback]);
  const save = (m: number, feedback = fb) => withReason(async (reason) => {
    try { await api.patch(`/answer-results/${r.id}`, { marks: m, feedback: feedback || null, reason }); onSaved(); setOpen(false); } catch (e) { toast.err(e); }
  });
  const [vLabel, vTone] = VERDICT[r.suggested] ?? [r.suggested, "muted"];
  const opts = r.options_json ? JSON.parse(r.options_json) : null;
  const decided = r.final_marks !== null;
  return (
    <li className={`pxc border-2 p-3 ${!decided ? "border-warn bg-warn-soft/40" : r.final_result === "correct" ? "border-success/50" : r.final_result === "partial" ? "border-warn/50" : "border-danger/40"}`}>
      <div className="flex flex-wrap items-start gap-2">
        <span className="grid h-7 min-w-[1.75rem] place-items-center bg-primary-soft px-1 text-sm font-semibold">{r.label}</span>
        <div className="min-w-0 flex-1">
          {r.prompt && <p className="text-sm text-muted">{r.prompt}</p>}
          <p className="mt-0.5"><span className="text-xs font-semibold text-muted">{t("Student:")} </span><span className="font-mono font-semibold">{r.student_answer ?? <i className="font-sans text-muted">{t("blank")}</i>}</span>
            {r.source !== "typed" && <span className="ml-2 text-xs text-muted">({r.source === "ocr" ? t("read from handwriting") : r.source}{r.read_confidence != null ? `, ${Math.round(r.read_confidence * 100)}% sure` : ""}{r.source_page ? `, page ${r.source_page}` : ""})</span>}</p>
          <p className="text-sm"><span className="text-xs font-semibold text-muted">{t("Key:")} </span><span className="font-mono">{opts && r.expected ? `${r.expected}. ${opts.find((o: any) => o.id === r.expected)?.text ?? ""}` : r.expected ?? (r.rubric ? "—" : "")}{r.unit ? ` ${r.unit}` : ""}</span>{r.alternatives?.length > 0 && <span className="text-xs text-muted"> {t("· also:")} {r.alternatives.join(", ")}</span>}</p>
          {r.rubric && <p className="text-xs text-muted">{t("Guidance:")} {r.rubric}</p>}
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs"><Chip tone={vTone}>{t("Engine:")} {t(vLabel)}{r.suggested_marks !== null ? ` · ${r.suggested_marks}/${r.max}` : ""}</Chip>{r.confidence != null && <span className="text-muted">{t("{n}% confident", { n: Math.round(r.confidence * 100) })}</span>}<span className="text-muted">{r.reason}</span></div>
          {r.ai && <div className="mt-2 pxc border-2 border-lilac bg-lilac-soft p-2 text-sm"><b>{t("AI suggestion:")} {r.ai.marks}/{r.max}</b> <span className="text-xs text-muted">{t("({provider}, {n}% confident — a suggestion only)", { provider: r.ai.provider, n: Math.round(r.ai.confidence * 100) })}</span><p>{r.ai.reasoning}</p>{r.ai.feedback && <p className="text-xs">{t("Suggested feedback:")} “{r.ai.feedback}” <button className="link" onClick={() => setFb(r.ai.feedback)}>{t("Use")}</button></p>}</div>}
          {r.coverage && <div className="mt-2 flex flex-wrap gap-1 text-xs"><span className="text-muted">{t("Key ideas mentioned:")}</span>{r.coverage.map((c: any) => <span key={c.keyword} className={`pxc px-1.5 ${c.present ? "bg-success-soft text-success" : "bg-sunken text-faint line-through"}`}>{c.keyword}</span>)}</div>}
          {decided && !open && <p className="mt-1 text-xs text-muted">{t("Final:")} <b className="text-ink">{r.final_marks}/{r.max}</b>{r.reviewer ? ` · ${t("set by {name}", { name: r.reviewer })}` : t(" · auto-marked (confident)")}{r.feedback ? ` · “${r.feedback}”` : ""} <button className="link" onClick={() => setOpen(true)}>{t("Change")}</button></p>}
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="num text-lg">{decided ? r.final_marks : "?"}/{r.max}</span>
        </div>
      </div>
      {open && (
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-edge/60 pt-2">
          <button className="btn btn-success btn-sm" onClick={() => save(r.max)}><Icon name="check" size={12} />{t("Full ({n})", { n: r.max })}</button>
          <button className="btn btn-danger btn-sm" onClick={() => save(0)}><Icon name="close" size={11} />{t("Zero")}</button>
          {r.suggested_marks !== null && <button className="btn btn-soft btn-sm" onClick={() => save(r.suggested_marks)}>{t("Use engine ({n})", { n: r.suggested_marks })}</button>}
          {r.ai && <button className="btn btn-soft btn-sm" onClick={() => save(r.ai.marks, fb || r.ai.feedback)}>{t("Use AI ({n})", { n: r.ai.marks })}</button>}
          <input className="input h-8 w-20" type="number" min={0} max={r.max} step={0.5} value={marks} onChange={(e) => setMarks(e.target.value)} aria-label={`Marks for question ${r.label}`} />
          <input className="input h-8 min-w-[10rem] flex-1" placeholder={t("Feedback for the student (optional)")} value={fb} onChange={(e) => setFb(e.target.value)} />
          <button className="btn btn-primary btn-sm" disabled={marks === "" || Number(marks) > r.max || Number(marks) < 0} onClick={() => save(Number(marks))}>{t("Save")}</button>
          {decided && <button className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>{t("Cancel")}</button>}
        </div>
      )}
    </li>
  );
}

/** Comments in the order they appear in the essay; general comments (no quote) come last. */
function inEssayOrder(comments: any[], text: string) {
  const at = (c: any) => { if (!c.quote) return Infinity; const i = text.indexOf(c.quote); return i < 0 ? Infinity - 1 : i; };
  return [...comments].sort((a, b) => at(a) - at(b) || String(a.created_at).localeCompare(String(b.created_at)));
}

/** Wrap the first occurrence of `quote` in a <mark>, even when it spans several text nodes (bold, line breaks…). */
function highlight(root: HTMLElement, quote: string, id: string) {
  const nodes: Text[] = []; const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) nodes.push(n as Text);
  const full = nodes.map((n) => n.data).join("");
  const start = full.indexOf(quote);
  if (start < 0) return false;
  const end = start + quote.length;
  let pos = 0;
  for (const n of nodes) {
    const a = pos, b = pos + n.data.length; pos = b;
    if (b <= start || a >= end) continue;
    const from = Math.max(0, start - a), to = Math.min(n.data.length, end - a);
    const part = n.splitText(from); part.splitText(to - from);
    const m = document.createElement("mark");
    m.className = "essay-mark"; m.dataset.comment = id; m.tabIndex = -1;
    part.parentNode!.insertBefore(m, part); m.appendChild(part);
  }
  return true;
}

function EssayPanel({ s, onQuote, active, onPick }: { s: any; onQuote: (q: string) => void; active: string | null; onPick: (id: string | null) => void }) { const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const e = s.assignment.essay ?? {};
  // Render the essay, then highlight every commented passage.
  useEffect(() => {
    const el = ref.current; if (!el) return;
    el.innerHTML = s.text_html;
    for (const c of s.comments) if (c.quote) highlight(el, c.quote, c.id);
  }, [s.text_html, s.comments]);
  useEffect(() => {
    ref.current?.querySelectorAll<HTMLElement>("mark.essay-mark").forEach((m) => m.classList.toggle("is-active", m.dataset.comment === active));
  }, [active, s.comments]);
  const onUp = () => { const sel = window.getSelection(); const txt = sel?.toString().trim(); if (txt && ref.current?.contains(sel!.anchorNode)) onQuote(txt.slice(0, 900)); };
  const onClick = (ev: React.MouseEvent) => { const m = (ev.target as HTMLElement).closest<HTMLElement>("mark.essay-mark"); if (m) { onPick(m.dataset.comment!); document.getElementById(`comment-${m.dataset.comment}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }); } };
  return (
    <Section title="Essay" icon="pencil" tone="peach" action={<span className="text-xs font-semibold text-muted tabular-nums">{t("{n} words", { n: s.word_count })}{e.min_words && s.word_count < e.min_words ? ` ${t("(below {n} minimum)", { n: e.min_words })}` : ""}{s.time_taken_sec && s.assignment.kind === "essay" ? ` · ${t("{time} writing", { time: fmtDuration(s.time_taken_sec) })}` : ""}</span>}>
      <p className="mb-2 text-xs text-muted">{t("Select text to leave a comment on it. Commented text is highlighted; click a highlight to find its comment.")}</p>
      <div ref={ref} onMouseUp={onUp} onClick={onClick} className="prose-essay pxc border border-edge p-4" />
    </Section>
  );
}

function CommentsPanel({ s, quote, setQuote, active, onPick, onSaved }: { s: any; quote: string | null; setQuote: (q: string | null) => void; active: string | null; onPick: (id: string | null) => void; onSaved: () => void }) { const t = useT();
  const [body, setBody] = useState(""); const toast = useToast();
  const add = async () => { try { await api.post(`/submissions/${s.id}/comments`, { quote: quote || null, body }); setQuote(null); setBody(""); onSaved(); } catch (e) { toast.err(e); } };
  const del = async (cid: string) => { try { await api.del(`/submissions/${s.id}/comments/${cid}`); onSaved(); } catch (e) { toast.err(e); } };
  const plain = String(s.text_html ?? "").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const list = inEssayOrder(s.comments, plain);
  const go = (id: string) => { onPick(id); const m = document.querySelector<HTMLElement>(`mark.essay-mark[data-comment="${id}"]`); m?.scrollIntoView({ behavior: "smooth", block: "center" }); };
  return (
    <Section title={s.comments.length ? `${t("Comments")} (${s.comments.length})` : "Comments"} icon="note" tone="primary">
      {quote !== null ? (
        <div className="mb-3 pxc border-2 border-primary p-2">
          {quote ? <q className="block text-sm italic text-muted">{quote}</q> : <p className="text-xs text-muted">{t("A general comment on the whole essay.")}</p>}
          <textarea className="input mt-1 min-h-[4.5rem]" autoFocus value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("Your comment")} aria-label={t("Your comment")} />
          <div className="mt-1 flex gap-2"><button className="btn btn-primary btn-sm" disabled={!body.trim()} onClick={add}>{t("Add comment")}</button><button className="btn btn-ghost btn-sm" onClick={() => { setQuote(null); setBody(""); }}>{t("Cancel")}</button></div>
        </div>
      ) : <p className="mb-2 text-xs text-muted">{t("Select words in the essay to comment on them.")}</p>}
      {list.length > 0 && <ol className="space-y-2">{list.map((c: any) => (
        <li key={c.id} id={`comment-${c.id}`} className={`pxc border-l-4 p-2 text-sm ${active === c.id ? "border-warn bg-warn-soft" : "border-primary bg-primary-soft"}`}>
          {c.quote && <button type="button" className="block w-full text-left italic text-muted hover:underline" onClick={() => go(c.id)} title={t("Show in the essay")}>“{c.quote.length > 140 ? c.quote.slice(0, 138) + "…" : c.quote}”</button>}
          <b>{c.author}:</b> {c.body} <button className="link ml-2 text-xs text-danger" onClick={() => del(c.id)}>{t("Delete")}</button>
        </li>))}</ol>}
      {quote === null && <button className="btn btn-soft btn-sm mt-3" onClick={() => setQuote("")}>{t("Add a general comment")}</button>}
    </Section>
  );
}

const PART: Record<string, [string, string]> = { essay: ["Writing", "pencil"], file: ["File upload", "upload"], activity: ["Activity", "puzzle"] };
/** The mark for the whole work, or with `part` for one part of a mixed homework. */
function GradePanel({ s, part, released, withReason, onSaved }: { s: any; part?: any; released: boolean; withReason: (fn: (reason?: string) => Promise<void>) => void; onSaved: () => void }) { const t = useT();
  const [scores, setScores] = useState<Record<string, number>>(s.rubric_scores ?? {});
  const [score, setScore] = useState<string>((part ? part.score : s.score) ?? "");
  const rubric = !part || part.type === "essay" ? s.rubric : null, max = part?.max ?? s.max_score;
  const toast = useToast();
  const ai = !part || part.type === "essay" ? s.ai_suggestion : null;
  const total = rubric ? rubric.reduce((a: number, c: any) => a + (Number(scores[c.id]) || 0), 0) : Number(score);
  const save = () => withReason(async (reason) => {
    try { await api.patch(`/submissions/${s.id}/grade`, rubric ? { rubric_scores: Object.fromEntries(rubric.map((c: any) => [c.id, Number(scores[c.id]) || 0])), reason } : part ? { part_scores: { [part.type]: Number(score) }, reason } : { score: Number(score), reason }); toast.ok("Mark saved."); onSaved(); }
    catch (e) { toast.err(e); }
  });
  return (
    <Section icon={part ? PART[part.type][1] : "badge"} tone="butter" title={`${part ? `${t(PART[part.type][0])} · ` : ""}${rubric ? t("Mark · {a}/{b}", { a: total, b: rubric.reduce((a: number, c: any) => a + c.max, 0) }) : t("Mark · out of {n}", { n: max })}`} action={part && (part.score === null ? <Chip tone="warn">{t("Needs a mark")}</Chip> : <Chip tone="success"><Icon name="check" size={12} />{part.score}/{part.max}</Chip>)}>
      {part?.auto && <p className="mb-3 text-sm text-muted">{t("The activity gave {a} out of {b}. Change it only if you disagree.", { a: part.auto.score, b: part.auto.max })}{part.auto.review ? ` ${t("It has typed answers for you to check.")}` : ""}</p>}
      {ai && <div className="mb-3 pxc border-2 border-lilac bg-lilac-soft p-3 text-sm"><b>{t("AI suggestion")}</b> <span className="text-xs text-muted">{t("({provider} — suggestions only; you decide)", { provider: ai.provider })}</span>{ai.strengths?.length > 0 && <p className="mt-1"><b>{t("Strengths:")}</b> {ai.strengths.join("; ")}</p>}{ai.next_steps?.length > 0 && <p><b>{t("Next steps:")}</b> {ai.next_steps.join("; ")}</p>}</div>}
      {rubric ? (
        <table className="tbl"><thead><tr><th>{t("Criterion")}</th><th className="w-28">{t("Score")}</th></tr></thead><tbody>
          {rubric.map((c: any) => { const sug = ai?.criteria?.find((x: any) => x.id === c.id); return (
            <tr key={c.id}><td><b>{c.label}</b> <span className="text-xs text-muted">/ {c.max}</span><div className="text-xs text-muted">{c.description}</div>{sug && <div className="mt-1 text-xs text-lilac">AI: {sug.score} — {sug.reasoning} <button className="link" onClick={() => setScores({ ...scores, [c.id]: Math.min(c.max, sug.score) })}>{t("Use")}</button></div>}</td>
              <td><input className="input" type="number" min={0} max={c.max} step={0.5} value={scores[c.id] ?? ""} onChange={(e) => setScores({ ...scores, [c.id]: e.target.value === "" ? (undefined as any) : Number(e.target.value) })} aria-label={c.label} /></td></tr>); })}
        </tbody></table>
      ) : <Field label={t("Score (out of {n})", { n: max })}><input className="input w-32" type="number" min={0} max={max} step={0.5} value={score} onChange={(e) => setScore(e.target.value)} /></Field>}
      <button className="btn btn-primary mt-3" disabled={rubric ? rubric.some((c: any) => scores[c.id] === undefined || scores[c.id] > c.max) : score === "" || Number(score) > max} onClick={save}>{released ? t("Update mark") : t("Save mark")}</button>
    </Section>
  );
}

function FeedbackPanel({ s, onSaved }: { s: any; onSaved: () => void }) { const t = useT();
  const [fb, setFb] = useState(s.feedback ?? ""); const [saved, setSaved] = useState(true);
  const toast = useToast();
  useEffect(() => { setFb(s.feedback ?? ""); setSaved(true); }, [s.id]);
  const save = async () => { try { await api.patch(`/submissions/${s.id}/feedback`, { feedback: fb }); setSaved(true); onSaved(); } catch (e) { toast.err(e); } };
  return (
    <Section title="Overall feedback" icon="mail" tone="pink" action={<span className="text-xs text-muted">{saved ? t("Saved") : t("Not saved")}</span>}>
      <textarea className="input min-h-[6.25rem]" value={fb} onChange={(e) => { setFb(e.target.value); setSaved(false); }} onBlur={() => !saved && save()} placeholder={t("What went well, and one thing to work on…")} />
      {s.ai_suggestion?.overall_feedback && <p className="mt-2 text-xs text-muted">{t("AI draft:")} “{s.ai_suggestion.overall_feedback}” <button className="link" onClick={() => { setFb(s.ai_suggestion.overall_feedback); setSaved(false); }}>{t("Use as a starting point")}</button></p>}
    </Section>
  );
}

function ReasonModal({ open, onClose, onGo }: { open: boolean; onClose: () => void; onGo: (r: string) => void }) { const t = useT();
  const [r, setR] = useState("");
  return <Modal open={open} onClose={onClose} title="Change a released mark?" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={r.trim().length < 3} onClick={() => { onGo(r); setR(""); }}>{t("Change mark")}</button></>}><p className="mb-2 text-sm">{t("The student has already seen this mark. Your reason is kept in the change history, and you'll need to release it again.")}</p><Field label="Reason"><input className="input" value={r} onChange={(e) => setR(e.target.value)} /></Field></Modal>;
}
function ReturnModal({ open, onClose, id, onDone }: { open: boolean; onClose: () => void; id: string; onDone: () => void }) { const t = useT();
  const [m, setM] = useState(""); const toast = useToast();
  const go = async () => { try { await api.post(`/submissions/${id}/return`, { message: m }); toast.ok("Returned — the student can hand in again."); onDone(); onClose(); } catch (e) { toast.err(e); } };
  return <Modal open={open} onClose={onClose} title="Return for revision" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={m.trim().length < 3} onClick={go}>{t("Return")}</button></>}><Field label="What should they fix?"><textarea className="input min-h-[6.25rem]" value={m} onChange={(e) => setM(e.target.value)} /></Field></Modal>;
}
function GuardianModal({ open, onClose, s }: { open: boolean; onClose: () => void; s: any }) { const t = useT();
  const [m, setM] = useState(""); const toast = useToast();
  const go = async () => { try { const r = await api.post(`/submissions/${s.id}/email-guardian`, { message: m }); toast.ok(r.status === "sent" ? "Email sent." : "Logged. Email isn't configured, so it wasn't sent — see Admin › System."); onClose(); } catch (e) { toast.err(e); } };
  return <Modal open={open} onClose={onClose} title={t("Email {name}'s guardian", { name: s.student.name })} footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={m.trim().length < 5} onClick={go}>{t("Send")}</button></>}><Field label="Message"><textarea className="input min-h-[8.75rem]" value={m} onChange={(e) => setM(e.target.value)} /></Field></Modal>;
}

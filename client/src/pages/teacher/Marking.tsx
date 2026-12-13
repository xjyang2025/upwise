// Hybrid marking: the engine suggests, the teacher decides. Uncertain answers are never finalised automatically,
// and nothing reaches the student until the teacher releases it.
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDateTime, fmtDuration, relTime } from "../../lib/format";
import { Chip, Field, Icon, Modal, PageHeader, PxDots, Query, Section, StatusChip, useToast } from "../../components/ui";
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
  const release = async () => { try { await api.post(`/submissions/${s.id}/release`); toast.ok(`Released to ${s.student.name}.`); refresh(); if (nextToMark) nav(`/teach/submissions/${nextToMark.id}`); } catch (e) { toast.err(e); } };
  const acceptAll = async () => { try { const r = await api.post(`/submissions/${s.id}/accept-suggested`); toast.ok(`Kept ${r.accepted} sure auto-mark${r.accepted === 1 ? "" : "s"}.`); refresh(); } catch (e) { toast.err(e); } };
  const isQuestions = s.results.length > 0;
  return (
    <div className="space-y-4">
      <PageHeader icon="pencil" tone="sage" back={`/teach/assignments/${s.assignment.id}/marking`} title={<span>{s.student.name} <span className="text-muted font-semibold">· {s.assignment.title}</span></span>}
        sub={<span className="flex flex-wrap items-center gap-2"><StatusChip s={s.status} />{t("Handed in {when}", { when: fmtDateTime(s.submitted_at) })}{s.is_late ? <Chip tone="warn">{t("Late")}{s.assignment.late_penalty_pct ? ` ${t("(−{n}% on release)", { n: s.assignment.late_penalty_pct })}` : ""}</Chip> : null}{s.auto_submitted ? <Chip tone="info">{s.submit_reason}</Chip> : null}{s.attempts.length > 1 && <Chip>{t("Attempt {n} of {total}", { n: s.attempt, total: s.attempts.length })}</Chip>}</span>}
        actions={<>
          <button className="btn btn-ghost btn-sm" disabled={!prev} onClick={() => nav(`/teach/submissions/${prev.id}`)}>‹ {prev?.name.split(" ")[0] ?? ""}</button>
          <button className="btn btn-ghost btn-sm" disabled={!next} onClick={() => nav(`/teach/submissions/${next.id}`)}>{next?.name.split(" ")[0] ?? ""} ›</button>
        </>} />
      {s.status === "processing" && <div className="card flex items-center gap-3 bg-lilac-soft p-3 font-semibold"><PxDots className="bg-plum" /> {t("Reading and marking… this updates by itself.")}</div>}
      {s.extraction_note && <div className="card bg-info-soft p-3 text-sm">{s.extraction_note}</div>}
      <div className={`grid gap-4 ${s.file ? "xl:grid-cols-2" : ""}`}>
        {s.file && <Section title="Student's file" icon="file" tone="sky" className="xl:sticky xl:top-2 xl:self-start"><div className="max-h-[80vh] overflow-auto"><FilePreview fileId={s.file.id} /></div></Section>}
        <div className="space-y-4">
          {isQuestions && (
            <Section title={`Answers · ${s.totals?.s ?? 0}/${s.totals?.m ?? s.max_score}`} action={pending > 0 && <button className="btn btn-soft btn-sm" onClick={acceptAll} title={t("Keeps the marks the checker is sure about. Answers it's unsure of still wait for you.")}>{t("Accept the sure auto-marks")}</button>}>
              {pending > 0 ? <p className="mb-3 pxc bg-warn-soft p-2 text-sm font-semibold">{t(pending > 1 ? "{n} answers need your decision before release." : "{n} answer needs your decision before release.", { n: pending })}</p> : <p className="mb-3 pxc bg-success-soft p-2 text-sm font-semibold">{t("All answers have a mark.")}</p>}
              <ul className="space-y-3">{s.results.map((r: any) => <AnswerRow key={r.id} r={r} released={released} withReason={withReason} onSaved={refresh} />)}</ul>
            </Section>
          )}
          {s.text_html && <EssayPanel s={s} onSaved={refresh} />}
          {!isQuestions && <GradePanel s={s} released={released} withReason={withReason} onSaved={refresh} />}
          <FeedbackPanel s={s} onSaved={refresh} />
          <Section>
            <div className="flex flex-wrap items-center gap-2">
              {!released ? <button className="btn btn-success" disabled={pending > 0 || s.score === null && !isQuestions || s.status === "processing"} onClick={release}><Icon name="rocket" size={14} /> {t("Send marks to student")}</button> : <Chip tone="success">{t("Released {when}", { when: relTime(s.released_at) })}</Chip>}
              {!released && <button className="btn btn-soft" onClick={() => setRet(true)}>{t("Return for revision")}</button>}
              <button className="btn btn-ghost" onClick={() => setMail(true)}>{t("Email guardian")}</button>
              {!released && s.file && <button className="btn btn-ghost" onClick={async () => { try { await api.post(`/submissions/${s.id}/reprocess`); toast.ok("Reading the file again."); refresh(); } catch (e) { toast.err(e); } }}>{t("Re-read file")}</button>}
              {nextToMark && <Link className="btn btn-ghost ml-auto" to={`/teach/submissions/${nextToMark.id}`}>{t("Next to mark:")} {nextToMark.name} ›</Link>}
            </div>
            {pending > 0 && !released && <p className="mt-2 text-xs text-muted">{t("You can send the marks once every answer has a mark.")}</p>}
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
          <span className="pixel text-lg">{decided ? r.final_marks : "?"}/{r.max}</span>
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

function EssayPanel({ s, onSaved }: { s: any; onSaved: () => void }) { const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [quote, setQuote] = useState<string | null>(null); const [body, setBody] = useState("");
  const toast = useToast();
  const onUp = () => { const sel = window.getSelection()?.toString().trim(); if (sel && ref.current?.contains(window.getSelection()!.anchorNode)) setQuote(sel.slice(0, 900)); };
  const add = async () => { try { await api.post(`/submissions/${s.id}/comments`, { quote, body }); setQuote(null); setBody(""); onSaved(); } catch (e) { toast.err(e); } };
  const del = async (cid: string) => { try { await api.del(`/submissions/${s.id}/comments/${cid}`); onSaved(); } catch (e) { toast.err(e); } };
  const e = s.assignment.essay ?? {};
  return (
    <Section title="Essay" icon="pencil" tone="peach" action={<span className="text-xs font-semibold text-muted">{t("{n} words", { n: s.word_count })}{e.min_words && s.word_count < e.min_words ? ` ${t("(below {n} minimum)", { n: e.min_words })}` : ""}{s.time_taken_sec ? ` · ${t("{time} writing", { time: fmtDuration(s.time_taken_sec) })}` : ""}{s.writing?.extension_sec ? ` · ${t("+{n} min extension", { n: Math.round(s.writing.extension_sec / 60) })}` : ""}</span>}>
      <p className="mb-2 text-xs text-muted">{t("Select text to leave a comment on it.")}</p>
      <div ref={ref} onMouseUp={onUp} className="prose-essay pxc border-2 border-edge p-4" dangerouslySetInnerHTML={{ __html: s.text_html }} />
      {quote !== null && <div className="mt-3 pxc border-2 border-primary p-2"><q className="block text-sm italic text-muted">{quote}</q><div className="mt-1 flex gap-2"><input className="input" autoFocus value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("Your comment")} /><button className="btn btn-primary btn-sm" disabled={!body.trim()} onClick={add}>{t("Add")}</button><button className="btn btn-ghost btn-sm" onClick={() => setQuote(null)}>{t("Cancel")}</button></div></div>}
      {s.comments.length > 0 && <ul className="mt-3 space-y-2">{s.comments.map((c: any) => <li key={c.id} className="pxc border-l-4 border-primary bg-primary-soft p-2 text-sm">{c.quote && <q className="block italic text-muted">{c.quote}</q>}<b>{c.author}:</b> {c.body} <button className="link ml-2 text-xs text-danger" onClick={() => del(c.id)}>{t("Delete")}</button></li>)}</ul>}
      <button className="btn btn-soft btn-sm mt-3" onClick={() => setQuote("")}>{t("Add a general comment")}</button>
    </Section>
  );
}

function GradePanel({ s, released, withReason, onSaved }: { s: any; released: boolean; withReason: (fn: (reason?: string) => Promise<void>) => void; onSaved: () => void }) { const t = useT();
  const [scores, setScores] = useState<Record<string, number>>(s.rubric_scores ?? {});
  const [score, setScore] = useState<string>(s.score ?? "");
  const toast = useToast();
  const ai = s.ai_suggestion;
  const total = s.rubric ? s.rubric.reduce((a: number, c: any) => a + (Number(scores[c.id]) || 0), 0) : Number(score);
  const save = () => withReason(async (reason) => {
    try { await api.patch(`/submissions/${s.id}/grade`, s.rubric ? { rubric_scores: Object.fromEntries(s.rubric.map((c: any) => [c.id, Number(scores[c.id]) || 0])), reason } : { score: Number(score), reason }); toast.ok("Mark saved."); onSaved(); }
    catch (e) { toast.err(e); }
  });
  return (
    <Section title={`Mark · ${s.rubric ? `${total}/${s.rubric.reduce((a: number, c: any) => a + c.max, 0)}` : `out of ${s.max_score}`}`}>
      {ai && <div className="mb-3 pxc border-2 border-lilac bg-lilac-soft p-3 text-sm"><b>{t("AI suggestion")}</b> <span className="text-xs text-muted">{t("({provider} — suggestions only; you decide)", { provider: ai.provider })}</span>{ai.strengths?.length > 0 && <p className="mt-1"><b>{t("Strengths:")}</b> {ai.strengths.join("; ")}</p>}{ai.next_steps?.length > 0 && <p><b>{t("Next steps:")}</b> {ai.next_steps.join("; ")}</p>}</div>}
      {s.rubric ? (
        <table className="tbl"><thead><tr><th>{t("Criterion")}</th><th className="w-28">{t("Score")}</th></tr></thead><tbody>
          {s.rubric.map((c: any) => { const sug = ai?.criteria?.find((x: any) => x.id === c.id); return (
            <tr key={c.id}><td><b>{c.label}</b> <span className="text-xs text-muted">/ {c.max}</span><div className="text-xs text-muted">{c.description}</div>{sug && <div className="mt-1 text-xs text-lilac">AI: {sug.score} — {sug.reasoning} <button className="link" onClick={() => setScores({ ...scores, [c.id]: Math.min(c.max, sug.score) })}>{t("Use")}</button></div>}</td>
              <td><input className="input" type="number" min={0} max={c.max} step={0.5} value={scores[c.id] ?? ""} onChange={(e) => setScores({ ...scores, [c.id]: e.target.value === "" ? (undefined as any) : Number(e.target.value) })} aria-label={c.label} /></td></tr>); })}
        </tbody></table>
      ) : <Field label={`Score (out of ${s.max_score})`}><input className="input w-32" type="number" min={0} max={s.max_score} step={0.5} value={score} onChange={(e) => setScore(e.target.value)} /></Field>}
      <button className="btn btn-primary mt-3" disabled={s.rubric ? s.rubric.some((c: any) => scores[c.id] === undefined || scores[c.id] > c.max) : score === "" || Number(score) > s.max_score} onClick={save}>{released ? t("Update mark") : t("Save mark")}</button>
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
  return <Modal open={open} onClose={onClose} title={`Email ${s.student.name}'s guardian`} footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={m.trim().length < 5} onClick={go}>{t("Send")}</button></>}><Field label="Message"><textarea className="input min-h-[8.75rem]" value={m} onChange={(e) => setM(e.target.value)} /></Field></Modal>;
}

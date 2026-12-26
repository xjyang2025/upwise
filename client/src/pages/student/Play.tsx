// Plays every activity type. Answers are only ever checked by the server; the view never contains answers.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDuration } from "../../lib/format";
import { Chip, Confirm, ErrorBox, Icon, Notice, PageHeader, ProgressBar, RichText, Spinner, useToast } from "../../components/ui";
import { Cover, praise, Sticker } from "../../components/Scenery";
import { Stars } from "../../components/QuestMap";
import { useT } from "../../lib/i18n";
import { VideoStage } from "./VideoStage";
import { Countdown, TypedOnly, useSaver } from "../../lib/work";

type Ans = Record<string, any>;
interface Session { attempt_id: string; started_at: string; view: any; type: string; title: string; settings: { timeLimitMin: number | null }; instructions?: string | null; saved?: Ans | null; homework?: boolean; watched?: { seconds: number; done: boolean } | null }
const HOW: Record<string, string> = {
  mcq: "Choose the best answer.", truefalse: "Decide whether each statement is true or false.", fill: "Fill in each blank. Capitals and extra spaces don't matter.", short: "Type a short answer. Capitals and extra spaces don't matter.",
  flashcards: "Flip each card, then say whether you knew it.", matching: "Tap a term, then tap its match.", ordering: "Put the steps in the right order.",
  categorise: "Drag each card into the right group (or tap a card, then a group).", crossword: "Fill in the grid using the clues.", wordsearch: "Find the words: tap the first letter, then the last.", practice: "Answer every question, then finish to see your score.",
};

/** `preview`: a teacher trying the activity exactly as a student sees it. Answers are checked by the server but nothing is saved. */
export default function Play({ preview = false }: { preview?: boolean }) {
  const { id } = useParams();
  // Opened from a homework: its clock runs here too, and finishing leads back to it.
  const hwId = useSearchParams()[0].get("assignment"), nav = useNavigate();
  const hw = useQuery({ queryKey: ["assignment", hwId], queryFn: () => api.get(`/assignments/${hwId}`), enabled: !!hwId && !preview });
  const [locked, setLocked] = useState(false); const t = useT();
  const [s, setS] = useState<Session | null>(null); const [err, setErr] = useState<unknown>(null);
  const [key, setKey] = useState(0);
  // The activity's notes and levels come first, so students read them before the clock starts. A teacher's preview goes straight in.
  const [intro, setIntro] = useState<any>(preview ? null : undefined); const [shut, setShut] = useState<any>(null);
  useEffect(() => { if (preview) return; setIntro(undefined); setShut(null); api.get(`/activities/${id}`).then((x) => x.map_locked ? setShut(x) : setIntro(x.instructions || (x.sections?.length > 1 && x.passPct != null) ? x : null), () => setIntro(null)); }, [id, preview]);
  const wait = !!hwId && !preview && (hw.isLoading || !!hw.data?.needs_start);
  useEffect(() => { if (intro !== null || wait) return; setS(null); api.post(`/activities/${id}/${preview ? "preview/" : ""}start`).then(setS, setErr); }, [id, key, intro, preview, wait]);
  if (!s && hw.data?.needs_start) return <div className="mx-auto max-w-2xl"><Notice tone="info" icon="clock" title="This homework is timed" action={<Link className="btn btn-primary btn-sm" to={`/homework/${hwId}`}>{t("Back to the homework")}</Link>}>{t("Open the homework and press Start first.")}</Notice></div>;
  if (err) return <ErrorBox error={err} />;
  if (shut) return <div className="mx-auto max-w-2xl space-y-4"><PageHeader back="/activities" title={shut.title} /><Notice tone="info" icon="lock" title="This game is still locked" action={<Link className="btn btn-primary btn-sm" to="/activities"><Icon name="map" size={14} /> {t("Open the map")}</Link>}>{t("Earn a star on the stop before it and it opens on your quest map.")}</Notice></div>;
  if (intro) return <Intro x={intro} go={() => setIntro(null)} />;
  if (!s) return <Spinner label="Getting the activity ready…" />;
  return <>
    {hw.data?.work && <div className="mx-auto mb-3 max-w-4xl"><Countdown assignmentId={hwId!} work={hw.data.work} onLock={setLocked} onOver={() => nav(`/homework/${hwId}`)} /></div>}
    <TypedOnly on={!!s.homework}><fieldset disabled={locked} className="contents"><Player key={s.attempt_id} id={id!} s={s} preview={preview} hwId={hwId} timed={!!hw.data?.work} again={() => setKey((k) => k + 1)} /></fieldset></TypedOnly>
  </>;
}

function Intro({ x, go }: { x: any; go: () => void }) { const t = useT();
  const open = x.attempts?.some((a: any) => !a.finished_at);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader back="/activities" title={x.title} sub={`${t(x.label)} · ${t(x.count === 1 ? "{n} question" : "{n} questions", { n: x.count })}${x.settings?.timeLimitMin ? ` · ${t("{n} min", { n: x.settings.timeLimitMin })}` : ""}`} icon="puzzle" tone="lilac" />
      {x.instructions && <div className="px-card p-4 sm:p-6"><div className="eyebrow mb-2">{t("Before you start")}</div><RichText text={x.instructions} className="leading-relaxed" /></div>}
      {x.sections?.length > 0 && <div className="px-card p-4 sm:p-6">
        <div className="eyebrow mb-2">{t("Levels")}</div>
        <ol className="space-y-1.5">{x.sections.map((sec: any, i: number) => <li key={sec.id} className="flex items-center gap-2"><span className="grid h-6 min-w-6 place-items-center bg-peach-soft num text-sm pxc">{i + 1}</span><span className="font-semibold">{sec.title}</span>{sec.difficulty && <Chip>{t(sec.difficulty)}</Chip>}<span className="text-sm text-muted">{t(sec.count === 1 ? "{n} question" : "{n} questions", { n: sec.count })}</span>{x.passPct != null && i > 0 && <Icon name="lock" size={13} />}</li>)}</ol>
        {x.passPct != null && <p className="mt-2 text-sm text-muted">{t("Score at least {pct}% on a level to open the next one.", { pct: x.passPct })}</p>}
      </div>}
      <div className="flex justify-end"><button className="btn btn-primary" onClick={go}><Icon name="play" size={14} /> {open ? t("Carry on") : t("Start")}</button></div>
    </div>
  );
}

const LIST_TYPES = new Set(["mcq", "truefalse", "fill", "short", "practice"]);
function Instructions({ text }: { text?: string | null }) {
  const t = useT();
  if (!text) return null;
  return <details className="mb-4 card-flat p-3"><summary className="cursor-pointer font-semibold"><Icon name="note" size={14} /> {t("Instructions")}</summary><div className="mt-2"><RichText text={text} className="text-sm leading-relaxed" /></div></details>;
}

function Player({ id, s, again, preview, hwId, timed }: { id: string; s: Session; again: () => void; preview: boolean; hwId?: string | null; timed?: boolean }) { const t = useT();
  const base = `/activities/${id}/${preview ? "preview/" : ""}`;
  const [answers, setAnswers] = useState<Ans>(() => s.saved ?? {});
  const [view, setView] = useState<any>(s.view);
  const [levelMsg, setLevelMsg] = useState<Record<string, { pct: number; passed: boolean }>>({});
  // After "Check this level": which answers were right or wrong (wrong ones with a hint). Cleared for an answer once it changes.
  const [levelFb, setLevelFb] = useState<Record<string, any>>({});
  const tries = useRef<Record<string, number>>({}); // preview only: the server keeps the count for real attempts
  const gated = view.passPct != null && view.sections?.length > 1;
  const [feedback, setFeedback] = useState<Record<string, any>>({});
  const [result, setResult] = useState<any>(null);
  const [confirm, setConfirm] = useState(false); const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const toast = useToast(); const qc = useQueryClient();
  const start = useRef(Date.now());
  useEffect(() => { const h = window.setInterval(() => setElapsed(Math.round((Date.now() - start.current) / 1000)), 1000); return () => window.clearInterval(h); }, []);
  const saver = useSaver(answers, async () => { await api.put(`/activities/${id}/progress`, { attempt_id: s.attempt_id, answers }); }, preview || !s.homework || !!result);
  const set = (k: string, v: any) => { saver.touch(); setAnswers((a) => ({ ...a, [k]: v })); setLevelFb((f) => { if (!(k in f)) return f; const { [k]: _gone, ...rest } = f; return rest; }); };
  const check = async (itemId: string, answer: any) => {
    try { const r = await api.post(`${base}check`, { attempt_id: s.attempt_id, item_id: itemId, answer }); setFeedback((f) => ({ ...f, [itemId]: r })); return true; }
    catch (e) { toast.err(e); return false; }
  };
  const total = s.type === "matching" ? view.left.length : view.total ?? view.items.length;
  const done = s.type === "matching" ? Object.keys(answers.pairs ?? {}).length : s.type === "wordsearch" ? Object.keys(answers.found ?? {}).length
    : view.items.filter((i: any) => answers[i.id] !== undefined && answers[i.id] !== "" && !(Array.isArray(answers[i.id]) && answers[i.id].every((x: any) => !x))).length;
  const finish = async () => {
    setBusy(true); saver.done();
    try {
      const difficult = s.type === "flashcards" ? Object.entries(answers).filter(([, v]) => v === "again").map(([k]) => k) : undefined;
      const r = await api.post(`${base}finish`, { attempt_id: s.attempt_id, answers, difficult, ...(preview ? { started_at: new Date(start.current).toISOString(), passed: view.sections?.filter((x: any) => x.passed).map((x: any) => x.id) ?? [] } : {}) });
      setResult(r); setConfirm(false); window.scrollTo(0, 0);
      if (!preview) ["activities", "quest-maps", "dashboard", "me", "mistakes", "pet", "assignments", ...(hwId ? ["assignment"] : [])].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const checkLevel = async (sectionId: string) => {
    setBusy(true);
    try {
      const mine = view.items.filter((i: any) => i.section === sectionId).map((i: any) => i.id);
      const r = await api.post(`${base}section`, { attempt_id: s.attempt_id, section_id: sectionId, ...(preview ? { passed: view.sections.filter((x: any) => x.passed).map((x: any) => x.id), tries: tries.current } : {}), answers: Object.fromEntries(mine.filter((k: string) => answers[k] !== undefined).map((k: string) => [k, answers[k]])) });
      setLevelMsg((m) => ({ ...m, [sectionId]: { pct: r.pct, passed: r.passed } })); setView(r.view);
      if (r.tries) tries.current = r.tries;
      if (!r.passed) setLevelFb((f) => ({ ...f, ...Object.fromEntries((r.items ?? []).map((x: any) => [x.id, { ...x, level: true }])) }));
      else setLevelFb((f) => Object.fromEntries(Object.entries(f).filter(([k]) => !mine.includes(k))));
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const showAnswers = async () => {
    setBusy(true);
    try {
      setResult({ ...result, ...await (preview ? api.post(`${base}finish`, { attempt_id: s.attempt_id, answers, started_at: new Date(start.current).toISOString(), passed: view.sections?.filter((x: any) => x.passed).map((x: any) => x.id) ?? [], show: true }) : api.post(`/activities/${id}/answers`, { attempt_id: s.attempt_id })), time_spent_sec: result.time_spent_sec });
      if (!preview) ["mistakes", "dashboard"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  if (result) return <Result s={s} r={result} show={showAnswers} busy={busy} again={again} preview={preview} id={id} hwId={hwId} />;
  const fb = gated ? levelFb : s.type === "practice" ? {} : feedback;
  const instant = !gated && s.type !== "practice";
  const item = (it: any, i: number) => {
    const kind = s.type === "practice" ? it.kind : s.type;
    const c = instant ? () => check(it.id, answers[it.id]) : undefined;
    return kind === "mcq" ? <Mcq key={it.id} n={i + 1} it={it} v={answers[it.id]} set={(v) => set(it.id, v)} fb={fb[it.id]} check={c} />
      : kind === "truefalse" ? <TrueFalse key={it.id} n={i + 1} it={it} v={answers[it.id]} set={(v) => { set(it.id, v); if (instant) check(it.id, v); }} fb={fb[it.id]} />
      : kind === "fill" ? <Fill key={it.id} n={i + 1} it={it} v={answers[it.id]} set={(v) => set(it.id, v)} fb={fb[it.id]} check={c} />
      : kind === "open" ? <Open key={it.id} n={i + 1} prompt={it.prompt} v={answers[it.id]} set={(v) => set(it.id, v)} fb={fb[it.id]} />
      : <Short key={it.id} n={i + 1} prompt={it.prompt ?? it.front} v={answers[it.id]} set={(v) => set(it.id, v)} fb={fb[it.id]} check={c} />;
  };
  const levels = LIST_TYPES.has(s.type) && view.sections?.length > 0;
  let n = 0;
  const watch = view.video ? <VideoStage video={view.video} watched={s.watched ?? null} onWatched={(seconds, done) => { if (!preview) api.put(`/activities/${id}/watched`, { url: view.video.url, seconds, done }).catch(() => {}); }} notes={s.instructions} items={view.items} answers={answers} feedback={feedback} busy={busy} onFinish={finish}
    check={async (qid, a) => { const ok = await check(qid, a); if (ok) set(qid, a); return ok; }}
    render={(it, i, p) => { const q = { n: i + 1, v: p.v, fb: p.fb ?? (it.id in answers ? { saved: true } : undefined), set: p.set, check: () => p.check() };
      return it.kind === "mcq" ? <Mcq key={it.id} it={it} {...q} /> : it.kind === "truefalse" ? <TrueFalse key={it.id} it={it} n={q.n} v={q.v} fb={q.fb} set={(v) => { p.set(v); p.check(v); }} />
        : it.kind === "fill" ? <Fill key={it.id} it={it} {...q} /> : it.kind === "open" ? <Open key={it.id} prompt={it.prompt} {...q} /> : <Short key={it.id} prompt={it.prompt} {...q} />; }} /> : null;
  return (
    <div className={`mx-auto ${watch ? "max-w-6xl" : "max-w-4xl"}`} data-tour="play-stage">
      {preview && <PreviewBanner id={id} />}
      <PageHeader back={preview ? `/teach/activities/${id}` : hwId ? `/homework/${hwId}` : "/activities"} title={s.title} sub={gated ? `${t(HOW[s.type])} ${t("Score {pct}% on a level to open the next one.", { pct: view.passPct })}` : watch ? "Watch, and answer when it pauses." : HOW[s.type]} icon="puzzle" tone="lilac" actions={!timed && <span className="hud bg-sky-soft" aria-label={`Time ${fmtDuration(elapsed)}`}><Icon name="clock" size={15} />{fmtDuration(elapsed)}</span>} />
      {!watch && <Instructions text={s.instructions} />}
      <div className="mb-4 flex items-center gap-3"><div className="flex-1"><ProgressBar value={done} max={Math.max(1, total)} tone="sage" label="Progress" /></div><span className="num text-lg text-muted">{done}/{total}</span></div>
      {watch ?? (levels ? <div className="space-y-4">{view.sections.map((sec: any) => {
        const its = view.items.filter((i: any) => i.section === sec.id);
        const msg = levelMsg[sec.id];
        if (sec.locked) { n += sec.count; return <div key={sec.id} className="px-card flex items-center gap-3 p-4 text-muted"><Icon name="lock" size={16} /><span className="font-semibold">{sec.title}</span>{sec.difficulty && <Chip>{t(sec.difficulty)}</Chip>}<span className="text-sm">{t(sec.count === 1 ? "{n} question" : "{n} questions", { n: sec.count })} · {t("opens when you pass the level before")}</span></div>; }
        return (
          <section key={sec.id} className="px-card p-4 sm:p-6" aria-label={sec.title}>
            <div className="mb-4 flex flex-wrap items-center gap-2"><h2 className="h3">{sec.title}</h2>{sec.difficulty && <Chip>{t(sec.difficulty)}</Chip>}{sec.passed && <Chip tone="success">{t("Passed")}</Chip>}</div>
            {its.map((it: any) => item(it, n++))}
            {gated && !sec.passed && view.sections[view.sections.length - 1].id !== sec.id && <div className="flex flex-wrap items-center gap-3">
              <button className="btn btn-soft" disabled={busy || !its.some((i: any) => answers[i.id] !== undefined)} onClick={() => checkLevel(sec.id)}><Icon name="check" size={14} /> {t("Check this level")}</button>
              {msg && !msg.passed && <span role="status" className="text-sm font-semibold text-danger-ink">{t("You scored {pct}%. You need {need}% to open the next level. Fix the answers marked below and check again.", { pct: msg.pct, need: view.passPct })}</span>}
            </div>}
            {msg?.passed && <p role="status" className="text-sm font-semibold text-success-ink">{t("You scored {pct}%. Next level open!", { pct: msg.pct })}</p>}
          </section>);
      })}</div> : <div className="px-card p-4 sm:p-6">
        {s.type === "mcq" && view.items.map((it: any, i: number) => <Mcq key={it.id} n={i + 1} it={it} v={answers[it.id]} set={(v) => set(it.id, v)} fb={fb[it.id]} check={() => check(it.id, answers[it.id])} />)}
        {s.type === "truefalse" && view.items.map((it: any, i: number) => <TrueFalse key={it.id} n={i + 1} it={it} v={answers[it.id]} set={(v) => { set(it.id, v); check(it.id, v); }} fb={fb[it.id]} />)}
        {s.type === "fill" && <><WordBank words={view.wordBank} />{view.items.map((it: any, i: number) => <Fill key={it.id} n={i + 1} it={it} v={answers[it.id]} set={(v) => set(it.id, v)} fb={fb[it.id]} check={() => check(it.id, answers[it.id])} />)}</>}
        {s.type === "short" && view.items.map((it: any, i: number) => <Short key={it.id} n={i + 1} prompt={it.prompt} v={answers[it.id]} set={(v) => set(it.id, v)} fb={fb[it.id]} check={() => check(it.id, answers[it.id])} />)}
        {s.type === "practice" && view.items.map((it: any, i: number) => (
          it.kind === "mcq" ? <Mcq key={it.id} n={i + 1} it={it} v={answers[it.id]} set={(v) => set(it.id, v)} />
          : it.kind === "truefalse" ? <TrueFalse key={it.id} n={i + 1} it={it} v={answers[it.id]} set={(v) => set(it.id, v)} />
          : it.kind === "fill" ? <Fill key={it.id} n={i + 1} it={it} v={answers[it.id]} set={(v) => set(it.id, v)} />
          : it.kind === "open" ? <Open key={it.id} n={i + 1} prompt={it.prompt} v={answers[it.id]} set={(v) => set(it.id, v)} />
          : <Short key={it.id} n={i + 1} prompt={it.prompt ?? it.front} v={answers[it.id]} set={(v) => set(it.id, v)} />))}
        {s.type === "flashcards" && <Flashcards items={s.view.items} answers={answers} set={set} onDone={() => setConfirm(true)} />}
        {s.type === "matching" && <Matching left={s.view.left} right={s.view.right} pairs={answers.pairs ?? {}} set={(p) => set("pairs", p)} />}
        {s.type === "ordering" && s.view.items.map((it: any) => <Ordering key={it.id} it={it} v={answers[it.id]} set={(v) => set(it.id, v)} />)}
        {s.type === "categorise" && s.view.items.map((it: any) => <Categorise key={it.id} it={it} v={answers[it.id] ?? {}} set={(v) => set(it.id, v)} />)}
        {s.type === "crossword" && <Crossword view={s.view} answers={answers} set={set} />}
        {s.type === "wordsearch" && <WordSearch view={s.view} found={answers.found ?? {}} set={(f) => set("found", f)} />}
      </div>)}
      <div className="mt-4 flex justify-end"><button className={`btn ${watch ? "btn-soft" : "btn-primary"}`} onClick={() => setConfirm(true)} disabled={busy || done === 0}>{t("Finish")}</button></div>
      <Confirm open={confirm} title="Finish and see your score?" confirmLabel="Finish" busy={busy} onConfirm={finish} onClose={() => setConfirm(false)}>
        {done < total ? <p>{t("You've answered {n} of {total}. Unanswered ones count as wrong.", { n: done, total })}</p> : <p>{t("All done — nice work!")}</p>}
      </Confirm>
    </div>
  );
}

const Q = ({ n, children }: { n: number; children: React.ReactNode }) => <div className="mb-3 flex gap-2.5 font-medium leading-snug"><span className="grid h-7 min-w-7 shrink-0 place-items-center bg-primary-soft num text-sm text-primary-ink pxc" style={{ border: "2px solid rgb(var(--primary) / .5)" }}>{n}</span><span className="pt-0.5">{children}</span></div>;
function Feedback({ fb }: { fb?: any }) { const t = useT();
  if (!fb || fb.saved) return null; // saved: answered before the page was reopened
  if (fb.open) return fb.review ? <div className="mt-2 pxc p-2 text-sm anim-pop bg-info-soft" role="status">{t("Saved. Your teacher will read it.")}</div> : fb.level ? <div className="mt-2 pxc p-2 text-sm anim-pop bg-info-soft" role="status">{t("Not answered yet.")}</div> : null;
  if (fb.uncounted) return <div className="mt-2 pxc p-2 text-sm anim-pop bg-info-soft" role="status"><b>{t("This one doesn't count.")}</b> {t("Only a teacher could judge that answer, so you get another question.")}</div>;
  const tone = fb.review ? "bg-info-soft" : fb.correct ? "bg-success-soft" : "bg-danger-soft";
  return (
    <div className={`mt-2 pxc p-2 text-sm anim-pop ${tone}`} role="status">
      <b>{fb.review ? t("Your teacher will check this one.") : fb.correct ? (fb.spelling ? t("Correct, but check the spelling:") : t("Correct!")) : fb.score > 0 || fb.partly ? t("Partly right.") : t("Not quite.")}</b>
      {fb.correct && fb.spelling && <b> {fb.spelling}</b>}
      {!fb.correct && !fb.review && fb.hint && <span> {t("Hint:")} {t(fb.hint, fb.hint_vars)}</span>}
      {fb.level && fb.explanation && <div className="mt-1"><b>{t("Explanation:")}</b> {fb.explanation}</div>}
      {!fb.correct && fb.spelling && !fb.level && <div>{t("Check the spelling:")} <b>{fb.spelling}</b></div>}
      {!fb.correct && !fb.review && fb.expected !== undefined && <span> {t("Answer:")} <b>{Array.isArray(fb.expected) ? fb.expected.join(", ") : String(fb.expected === true ? "True" : fb.expected === false ? "False" : fb.expected)}</b></span>}
      {fb.feedback && !fb.review && !fb.level && <div className="text-muted">{fb.feedback}</div>}
    </div>
  );
}
export function Mcq({ n, it, v, set, fb, check }: { n: number; it: any; v?: string[]; set: (v: string[]) => void; fb?: any; check?: () => void }) { const t = useT();
  const sel = v ?? [];
  const toggle = (o: string) => set(it.multi ? (sel.includes(o) ? sel.filter((x) => x !== o) : [...sel, o]) : [o]);
  return (
    <div className="mb-6">
      <Q n={n}>{it.prompt}{it.multi && <span className="ml-2 text-xs font-semibold text-muted">{it.choose ? t("(choose {n})", { n: it.choose }) : t("(choose all that apply)")}</span>}</Q>
      <div className="grid gap-2 sm:grid-cols-2">{it.options.map((o: any) => (
        <button type="button" key={o.id} disabled={!!fb && !fb.level} onClick={() => toggle(o.id)} aria-pressed={sel.includes(o.id)} className={`pxc border-2 p-3 text-left text-sm font-semibold transition ${sel.includes(o.id) ? "border-primary bg-primary-soft" : "border-edge hover:bg-sunken"}`}>{o.text}</button>))}</div>
      {check && !fb && sel.length > 0 && <button className="btn btn-soft btn-sm mt-2" onClick={check}>{t("Check")}</button>}
      <Feedback fb={fb} />
    </div>
  );
}
export function TrueFalse({ n, it, v, set, fb }: { n: number; it: any; v?: boolean; set: (v: boolean) => void; fb?: any }) { const t = useT();
  return (
    <div className="mb-6"><Q n={n}>{it.statement}</Q>
      <div className="flex gap-2">{[true, false].map((b) => <button key={String(b)} disabled={!!fb && !fb.level} className={`btn ${v === b ? "btn-primary" : "btn-soft"}`} onClick={() => set(b)}>{b ? t("True") : t("False")}</button>)}</div>
      <Feedback fb={fb} /></div>
  );
}
function WordBank({ words }: { words?: string[] | null }) { const t = useT();
  if (!words?.length) return null;
  return <div className="mb-4 card-flat p-3"><div className="eyebrow mb-1.5">{t("Word bank")}</div><div className="flex flex-wrap gap-1.5">{words.map((w) => <span key={w} className="chip bg-surface border border-edge">{w}</span>)}</div></div>;
}
export function Fill({ n, it, v, set, fb, check }: { n: number; it: any; v?: string[]; set: (v: string[]) => void; fb?: any; check?: () => void }) { const t = useT();
  const parts = String(it.text).split("___");
  const vals = v ?? Array(it.blanks).fill("");
  return (
    <div className="mb-6"><Q n={n}><span className="leading-9">{parts.map((p, k) => <React.Fragment key={k}>{p}{k < parts.length - 1 && <input aria-label={`Blank ${k + 1}`} disabled={!!fb && !fb.level} className="mx-1 inline-block w-36 pxc border border-edge bg-surface px-2 py-0.5 font-semibold" value={vals[k] ?? ""} onChange={(e) => { const c = [...vals]; c[k] = e.target.value; set(c); }} />}</React.Fragment>)}
        {parts.length === 1 && <input aria-label={t("Answer")} disabled={!!fb && !fb.level} className="input mt-2" value={vals[0] ?? ""} onChange={(e) => set([e.target.value])} />}</span></Q>
      {check && !fb && vals.some((x) => x) && <button className="btn btn-soft btn-sm" onClick={check}>{t("Check")}</button>}
      <Feedback fb={fb} /></div>
  );
}
export function Short({ n, prompt, v, set, fb, check }: { n: number; prompt: string; v?: string; set: (v: string) => void; fb?: any; check?: () => void }) { const t = useT();
  return (
    <div className="mb-6"><Q n={n}>{prompt}</Q>
      <div className="flex gap-2"><input className="input" disabled={!!fb && !fb.level} value={v ?? ""} onChange={(e) => set(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && check && v) check(); }} />{check && !fb && v && <button className="btn btn-soft" onClick={check}>{t("Check")}</button>}</div>
      <Feedback fb={fb} /></div>
  );
}

/** An open question: the student writes in their own words and the teacher reads it. */
export function Open({ n, prompt, v, set, fb, check }: { n: number; prompt: string; v?: string; set: (v: string) => void; fb?: any; check?: () => void }) { const t = useT();
  return (
    <div className="mb-6"><Q n={n}><span className="whitespace-pre-line">{prompt}</span></Q>
      <textarea className="input min-h-[7rem]" maxLength={5000} aria-label={t("Your answer to question {n}", { n })} placeholder={t("Write in your own words.")} disabled={!!fb && !fb.level} value={v ?? ""} onChange={(e) => set(e.target.value)} />
      <p className="mt-1 text-xs text-muted">{t("Your teacher reads this one. There's no automatic mark.")}</p>
      {check && !fb && !!v?.trim() && <button className="btn btn-soft btn-sm mt-2" onClick={check}>{t("Save my answer")}</button>}
      <Feedback fb={fb} /></div>
  );
}

function Flashcards({ items, answers, set, onDone }: { items: any[]; answers: Ans; set: (k: string, v: any) => void; onDone: () => void }) { const t = useT();
  const queue = items.filter((i) => answers[i.id] === undefined);
  const [flip, setFlip] = useState(false);
  const cur = queue[0];
  if (!cur) return <div className="py-10 text-center"><p className="h2">{t("All cards reviewed!")}</p><p className="text-muted">{t("{n} to practise again — they'll go into your mistake notebook.", { n: Object.values(answers).filter((v) => v === "again").length })}</p><button className="btn btn-primary mt-4" onClick={onDone}>{t("Finish")}</button></div>;
  const mark = (v: "known" | "again") => { set(cur.id, v); setFlip(false); };
  return (
    <div className="flex flex-col items-center">
      <button onClick={() => setFlip(!flip)} className="flashcard relative h-64 w-full max-w-md [perspective:1000px]" aria-label={t(flip ? "Show front" : "Flip card")}>
        <div className={`relative h-full w-full transition-transform duration-500 [transform-style:preserve-3d] ${flip ? "[transform:rotateY(180deg)]" : ""}`}>
          <div className="absolute inset-0 grid place-items-center pxc2 border border-edge bg-lilac-soft p-6 text-2xl font-semibold [backface-visibility:hidden]" style={{ borderBottomWidth: 5 }}><span className="absolute left-3 top-3 eyebrow">{t("Front")}</span><span className="absolute bottom-3 right-3 text-lilac-ink opacity-60"><Icon name="replay" size={16} /></span>{cur.front}</div>
          <div className="absolute inset-0 grid place-items-center pxc2 border border-edge bg-surface p-6 text-xl font-medium [backface-visibility:hidden] [transform:rotateY(180deg)]" style={{ borderBottomWidth: 5 }}><span className="absolute left-3 top-3 eyebrow">{t("Back")}</span>{cur.back}</div>
        </div>
      </button>
      <p className="mt-3 text-sm text-muted">{t("{n} of {total} · tap the card to flip", { n: items.length - queue.length + 1, total: items.length })}</p>
      <div className="mt-4 flex gap-3"><button className="btn btn-soft" disabled={!flip} onClick={() => mark("again")}><Icon name="replay" size={14} />{t("Still learning")}</button><button className="btn btn-success" disabled={!flip} onClick={() => mark("known")}><Icon name="check" size={14} />{t("Got it")}</button></div>
    </div>
  );
}

const PAIR_COLOURS = ["bg-primary-soft border-primary", "bg-success-soft border-success", "bg-warn-soft border-warn", "bg-info-soft border-info", "bg-lilac-soft border-lilac", "bg-danger-soft border-danger"];
function Matching({ left, right, pairs, set }: { left: any[]; right: any[]; pairs: Record<string, string>; set: (p: Record<string, string>) => void }) { const t = useT();
  const [sel, setSel] = useState<string | null>(null);
  const colourOf = (lid: string) => PAIR_COLOURS[left.findIndex((l) => l.id === lid) % PAIR_COLOURS.length];
  const rightOwner = (rid: string) => Object.entries(pairs).find(([, r]) => r === rid)?.[0];
  const pickRight = (rid: string) => {
    if (!sel) { const o = rightOwner(rid); if (o) { const p = { ...pairs }; delete p[o]; set(p); } return; }
    const p = { ...pairs }; const o = rightOwner(rid); if (o) delete p[o]; p[sel] = rid; set(p); setSel(null);
  };
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-6">
      <div className="space-y-2">{left.map((l) => <button key={l.id} onClick={() => setSel(sel === l.id ? null : l.id)} className={`w-full pxc border-2 p-3 text-left text-sm font-semibold ${pairs[l.id] ? colourOf(l.id) : "border-edge"} ${sel === l.id ? "is-sel" : ""}`}>{l.text}</button>)}</div>
      <div className="space-y-2">{right.map((r) => { const o = rightOwner(r.id); return <button key={r.id} onClick={() => pickRight(r.id)} className={`w-full pxc border-2 p-3 text-left text-sm ${o ? colourOf(o) : "border-edge"} ${sel && !o ? "hover:bg-sunken" : ""}`}>{r.text}</button>; })}</div>
      <p className="col-span-2 text-xs text-muted">{t("Tap a matched answer again to undo it.")}</p>
    </div>
  );
}

function Ordering({ it, v, set }: { it: any; v?: string[]; set: (v: string[]) => void }) { const t = useT();
  const order: string[] = v ?? it.steps.map((s: any) => s.id);
  useEffect(() => { if (!v) set(order); }, []);
  const text = (sid: string) => it.steps.find((s: any) => s.id === sid)?.text;
  const [drag, setDrag] = useState<number | null>(null);
  const move = (from: number, to: number) => { if (to < 0 || to >= order.length) return; const c = [...order]; const [x] = c.splice(from, 1); c.splice(to, 0, x); set(c); };
  return (
    <div className="mb-6"><h3 className="mb-2 font-semibold">{it.prompt}</h3>
      <ol className="space-y-2">{order.map((sid, i) => (
        <li key={sid} draggable onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag !== null) move(drag, i); setDrag(null); }}
          className="flex cursor-grab items-center gap-2 pxc border border-edge bg-surface p-2 active:cursor-grabbing">
          <span className="grid h-7 w-7 shrink-0 place-items-center bg-primary-soft num text-sm text-primary-ink pxc">{i + 1}</span>
          <span className="flex-1 text-sm">{text(sid)}</span>
          <button className="btn btn-ghost btn-sm btn-icon" aria-label={t("Move up")} disabled={i === 0} onClick={() => move(i, i - 1)}><span className="inline-flex -rotate-90"><Icon name="arrow" size={13} /></span></button>
          <button className="btn btn-ghost btn-sm btn-icon" aria-label={t("Move down")} disabled={i === order.length - 1} onClick={() => move(i, i + 1)}><span className="inline-flex rotate-90"><Icon name="arrow" size={13} /></span></button>
        </li>))}</ol>
    </div>
  );
}

function Categorise({ it, v, set }: { it: any; v: Record<string, string>; set: (v: Record<string, string>) => void }) { const t = useT();
  const [sel, setSel] = useState<string | null>(null);
  const place = (card: string, cat: string | null) => { const c = { ...v }; if (cat) c[card] = cat; else delete c[card]; set(c); setSel(null); };
  const loose = it.cards.filter((c: string) => !v[c]);
  const Card = ({ c }: { c: string }) => <button draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", c)} onClick={() => setSel(sel === c ? null : c)} className={`chip cursor-grab border-2 bg-surface px-3 py-1.5 text-sm ${sel === c ? "border-primary is-sel" : "border-edge"}`}>{c}</button>;
  return (
    <div className="mb-6"><h3 className="mb-2 font-semibold">{it.prompt}</h3>
      <div className="mb-3 flex min-h-[3rem] flex-wrap gap-2 pxc bg-sunken p-2" onDragOver={(e) => e.preventDefault()} onDrop={(e) => place(e.dataTransfer.getData("text/plain"), null)} onClick={(e) => { if (sel && e.target === e.currentTarget) place(sel, null); }}>
        {loose.length ? loose.map((c: string) => <Card key={c} c={c} />) : <span className="text-sm text-muted">{t("All cards placed.")}</span>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">{it.categories.map((cat: string) => (
        <div key={cat} onDragOver={(e) => e.preventDefault()} onDrop={(e) => place(e.dataTransfer.getData("text/plain"), cat)} onClick={() => sel && place(sel, cat)}
          className={`min-h-[6.875rem] pxc border-2 border-dashed p-2 ${sel ? "border-primary bg-primary-soft/40 cursor-pointer" : "border-edge"}`}>
          <div className="mb-2 font-semibold">{cat}</div>
          <div className="flex flex-wrap gap-2">{Object.entries(v).filter(([, c]) => c === cat).map(([card]) => <Card key={card} c={card} />)}</div>
        </div>))}</div>
    </div>
  );
}

function Crossword({ view, answers, set }: { view: any; answers: Ans; set: (k: string, v: any) => void }) {
  const cells = useMemo(() => {
    const m = new Map<string, { entries: { id: string; k: number }[]; number?: number }>();
    for (const e of view.items) for (let k = 0; k < e.length; k++) {
      const key = e.dir === "across" ? `${e.row},${e.col + k}` : `${e.row + k},${e.col}`;
      const c = m.get(key) ?? { entries: [] }; c.entries.push({ id: e.id, k }); if (k === 0) c.number = e.number; m.set(key, c);
    }
    return m;
  }, [view]);
  const [active, setActive] = useState<string>(view.items[0]?.id);
  const refs = useRef<Record<string, HTMLInputElement | null>>({});
  const entry = (id: string) => view.items.find((e: any) => e.id === id);
  const letter = (key: string) => { const c = cells.get(key)!; const { id, k } = c.entries[0]; return (answers[id] ?? "")[k] && (answers[id] ?? "")[k] !== " " ? answers[id][k] : ""; };
  const write = (key: string, ch: string) => {
    for (const { id, k } of cells.get(key)!.entries) { const e = entry(id); const cur = (answers[id] ?? "").padEnd(e.length, " ").split(""); cur[k] = ch || " "; set(id, cur.join("").replace(/\s+$/, "")); }
  };
  const next = (key: string, d: number) => {
    const e = entry(cells.get(key)!.entries.find((x) => x.id === active)?.id ?? cells.get(key)!.entries[0].id);
    const k = cells.get(key)!.entries.find((x) => x.id === e.id)!.k + d;
    if (k < 0 || k >= e.length) return;
    const nk = e.dir === "across" ? `${e.row},${e.col + k}` : `${e.row + k},${e.col}`;
    refs.current[nk]?.focus();
  };
  const act = entry(active);
  const inActive = (key: string) => cells.get(key)?.entries.some((x) => x.id === active);
  return (
    <div className="grid gap-5 lg:grid-cols-[auto_1fr]">
      <div className="overflow-x-auto"><div className="inline-grid gap-px pxc border border-edge bg-plum p-px" style={{ gridTemplateColumns: `repeat(${view.cols}, minmax(26px, 34px))` }}>
        {Array.from({ length: view.rows * view.cols }, (_, i) => {
          const key = `${Math.floor(i / view.cols)},${i % view.cols}`; const c = cells.get(key);
          if (!c) return <div key={key} className="aspect-square bg-plum" />;
          return (
            <div key={key} className={`relative aspect-square ${inActive(key) ? "bg-primary-soft" : "bg-surface"}`}>
              {c.number && <span className="absolute left-0.5 top-0 text-[0.5625rem] font-semibold leading-none">{c.number}</span>}
              <input ref={(el) => { refs.current[key] = el; }} aria-label={`Row ${Math.floor(i / view.cols) + 1} column ${(i % view.cols) + 1}`} maxLength={1} value={letter(key)}
                onFocus={() => { if (!c.entries.some((x) => x.id === active)) setActive(c.entries[0].id); }}
                onClick={() => { if (c.entries.length > 1 && c.entries.some((x) => x.id === active)) setActive(c.entries.find((x) => x.id !== active)!.id); }}
                onKeyDown={(e) => { if (e.key === "Backspace" && !letter(key)) { e.preventDefault(); next(key, -1); } }}
                onChange={(e) => { const ch = e.target.value.slice(-1).toUpperCase().normalize("NFD").replace(/[^A-Z]/g, "").slice(0, 1); write(key, ch); if (ch) next(key, 1); }}
                className="h-full w-full bg-transparent text-center text-base font-semibold uppercase outline-none focus:bg-butter/50" />
            </div>
          );
        })}
      </div></div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
        {act && <div className="pxc bg-primary-soft p-2 text-sm font-semibold lg:hidden">{act.number} {act.dir}: {act.clue}</div>}
        {(["across", "down"] as const).map((d) => (
          <div key={d}><h3 className="mb-1 font-semibold capitalize">{d}</h3><ul className="space-y-1 text-sm">{view.items.filter((e: any) => e.dir === d).map((e: any) => (
            <li key={e.id}><button onClick={() => { setActive(e.id); refs.current[d === "across" ? `${e.row},${e.col}` : `${e.row},${e.col}`]?.focus(); }} className={`w-full pxc p-1 text-left ${active === e.id ? "bg-primary-soft font-semibold" : "hover:bg-sunken"}`}><b>{e.number}.</b> {e.clue} <span className="text-muted">({e.length})</span>{(answers[e.id] ?? "").replace(/\s/g, "").length === e.length && <span className="ml-1 inline-flex text-success-ink"><Icon name="check" size={11} label="Filled" /></span>}</button></li>))}</ul></div>
        ))}
      </div>
    </div>
  );
}

function WordSearch({ view, found, set }: { view: any; found: Record<string, [number, number][]>; set: (f: Record<string, [number, number][]>) => void }) {
  const [startCell, setStart] = useState<[number, number] | null>(null);
  const [miss, setMiss] = useState(false);
  const grid: string[][] = view.grid.map((r: any) => (Array.isArray(r) ? r : String(r).split("")));
  const foundCells = new Set(Object.values(found).flat().map(([r, c]) => `${r},${c}`));
  const pick = (r: number, c: number) => {
    if (!startCell) { setStart([r, c]); return; }
    const [r0, c0] = startCell; setStart(null);
    const dr = Math.sign(r - r0), dc = Math.sign(c - c0), len = Math.max(Math.abs(r - r0), Math.abs(c - c0)) + 1;
    if (!(r0 === r || c0 === c || Math.abs(r - r0) === Math.abs(c - c0)) || len < 2) return;
    const path: [number, number][] = Array.from({ length: len }, (_, k) => [r0 + dr * k, c0 + dc * k]);
    const word = path.map(([a, b]) => grid[a][b]).join("").toUpperCase();
    const hit = view.items.find((w: any) => !found[w.word] && [word, [...word].reverse().join("")].includes(String(w.word).toUpperCase().replace(/[^A-Z]/g, "")));
    if (hit) set({ ...found, [hit.word]: word === String(hit.word).toUpperCase().replace(/[^A-Z]/g, "") ? path : [...path].reverse() });
    else { setMiss(true); window.setTimeout(() => setMiss(false), 600); }
  };
  return (
    <div className="grid gap-5 lg:grid-cols-[auto_1fr]">
      <div className={`inline-grid gap-0.5 self-start pxc border border-edge bg-surface p-1 ${miss ? "anim-shake" : ""}`} style={{ gridTemplateColumns: `repeat(${grid[0]?.length ?? 0}, minmax(24px, 32px))` }}>
        {grid.flatMap((row, r) => row.map((ch, c) => (
          <button key={`${r},${c}`} onClick={() => pick(r, c)} aria-label={`${ch}, row ${r + 1} column ${c + 1}`}
            className={`aspect-square pxc text-sm font-semibold uppercase ${foundCells.has(`${r},${c}`) ? "bg-success-soft text-success" : startCell && startCell[0] === r && startCell[1] === c ? "bg-primary text-primary-on" : "hover:bg-sunken"}`}>{ch}</button>)))}
      </div>
      <ul className="grid content-start gap-1.5 sm:grid-cols-2 lg:grid-cols-1">{view.items.map((w: any) => (
        <li key={w.id} className={`pxc border-2 p-2 text-sm ${found[w.word] ? "border-success bg-success-soft" : "border-edge"}`}><b className={found[w.word] ? "line-through" : ""}>{w.word}</b>{w.clue && <span className="block text-xs text-muted">{w.clue}</span>}</li>))}</ul>
    </div>
  );
}

const PreviewBanner = ({ id }: { id: string }) => { const t = useT(), from = useSearchParams()[0].get("map"); return (
  <div className="mb-4 flex flex-wrap items-center gap-2 pxc border-2 border-info bg-info-soft p-3 text-sm" role="note">
    <Icon name="eye" size={16} /><span className="flex-1"><b>{t("Student preview.")}</b> {t("This is exactly what students see. Answers are checked, but nothing is saved and no rewards are given.")}</span>
    {from && <Link className="btn btn-soft btn-sm" to={`/teach/quest-map/preview?${from}`}><Icon name="map" size={14} />{t("Back to the map")}</Link>}
    <Link className="btn btn-soft btn-sm" to={`/teach/activities/${id}`}>{t("Back to editing")}</Link>
  </div>); };

const PRACTISED = "You saw the answers today, so this one was practice. You can earn more stars from tomorrow.";
function Result({ s, r, show, busy, again, preview, id, hwId }: { s: Session; r: any; show: () => void; busy: boolean; again: () => void; preview?: boolean; id?: string; hwId?: string | null }) { const t = useT();
  const p = r.max ? Math.round((r.score / r.max) * 100) : null, unscored = s.type === "flashcards" || p === null;
  const a = r.answers, shut = a && !a.open;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {preview && id && <PreviewBanner id={id} />}
      <div className="px-card relative overflow-hidden text-center">
        <Cover className="!rounded-none !border-0 h-24"><span /></Cover>
        <div className="px-6 pb-7">
        <div className="relative -mt-14 mb-2 flex justify-center"><Sticker name={praise(unscored ? null : p)} size={100} tilt={-4} className="pop-in" /></div>
        <p className="relative num text-5xl">{unscored ? t("Done!") : `${p}%`}</p>
        <p className="relative mt-1 font-semibold">{s.type === "flashcards" ? `${r.results.filter((x: any) => x.correct).length} of ${r.results.length} cards known` : unscored ? fmtDuration(r.time_spent_sec) : `${r.score} / ${r.max} · ${fmtDuration(r.time_spent_sec)}`}</p>
        {r.rewards?.length > 0 && <div className="relative mt-3 flex flex-wrap justify-center gap-2">{r.rewards.map((x: string) => <span key={x} className="chip bg-butter-soft text-butter-ink pop-in"><Icon name="star" size={11} />{t(x)}</span>)}</div>}
        {r.quest && !hwId && <div className="relative mt-3"><Stars n={r.quest.stars} size={30} className="justify-center" /><p className="mt-1 text-sm">{r.practice ? t(PRACTISED) : r.quest.next ? r.quest.next.boss ? <b>{t("The boss level is now open.")}</b> : <b>{t("{title} is now open.", { title: r.quest.next.title })}</b>
          : !r.quest.stars ? t("Score {pct}% to earn a star and open the next stop.", { pct: r.quest.pass_pct }) : r.quest.stars === 3 ? t("Full stars!") : r.quest.stars === 1 ? t("Score {pct}% for 2 stars.", { pct: r.quest.two_pct }) : t("Get every question right for 3 stars.")}</p></div>}
        {r.practice && (!r.quest || hwId) && <p className="relative mt-2 text-sm">{t(PRACTISED)}</p>}
        {r.already && <p className="relative mt-2 text-sm text-muted">{t("This attempt was already finished.")}</p>}
        {r.locked_count > 0 && <p className="relative mt-2 text-sm">{t(r.locked_count === 1 ? "{n} question in levels you haven't opened yet counted as unanswered. Play again to reach them." : "{n} questions in levels you haven't opened yet counted as unanswered. Play again to reach them.", { n: r.locked_count })}</p>}
        <div className="relative mt-5 flex flex-wrap justify-center gap-2">{hwId ? <Link className="btn btn-primary" to={`/homework/${hwId}`}><Icon name="back" size={14} /> {t("Back to the homework")}</Link> : <button className={`btn ${r.quest ? "btn-soft" : "btn-primary"}`} onClick={again}><Icon name="replay" size={14} /> {t("Play again")}</button>}{preview ? <Link className="btn btn-soft" to={`/teach/activities/${id}`}>{t("Back to editing")}</Link> : <>{r.quest && !hwId ? <Link className="btn btn-primary" to="/activities" state={{ won: r.quest.id, walk: r.quest.first }}><Icon name="map" size={14} /> {t("Back to the map")}</Link> : <Link className="btn btn-soft" to="/activities">{t("More activities")}</Link>}{r.results.some((x: any) => !x.correct && !x.review) && <Link className="btn btn-soft" to="/mistakes">{t("Mistake notebook")}</Link>}</>}</div>
        </div>
      </div>
      {shut && <div className="px-card flex flex-wrap items-center gap-3 p-4 sm:p-5">
        <p className="min-w-[14rem] flex-1 text-sm">{a.can ? <><b>{t("Want another go first?")}</b> {t("Play again to earn more stars. If you open the answers now, you can earn more stars from tomorrow.")}</>
          : a.why === "homework" ? <><b>{t("You can still do this homework again.")}</b> {t("The answers open after your last try.")}</>
          : <><b>{t("Have another go.")}</b> {t(a.tries_left === 1 ? "The answers open when you score {pct}%, or after 1 more try." : "The answers open when you score {pct}%, or after {n} more tries.", { pct: a.pass_pct, n: a.tries_left })}</>}</p>
        {a.can && <button className="btn btn-soft" disabled={busy} onClick={show}><Icon name="eye" size={14} /> {t("See the answers")}</button>}
      </div>}
      {s.type !== "flashcards" && (
        <ul className="space-y-2">{r.results.map((x: any, i: number) => (
          <li key={x.id} className={`card border-l-4 p-3 text-sm ${x.open ? "border-info" : x.review ? "border-info" : x.correct ? "border-success" : x.score > 0 ? "border-warn" : "border-danger"}`}>
            <div className="font-semibold">{i + 1}. {x.question ?? ""}</div>
            <div className="flex flex-wrap items-center gap-1.5">{x.open ? <>{t(x.review ? "Your teacher will read this one." : "Not answered.")}{x.expected && <> {t("A good answer:")} <b>{x.expected}</b></>}</> : x.review ? t("Your teacher will check this.") : x.correct ? <span className="inline-flex items-center gap-1 text-success-ink"><Icon name="check" size={12} />{t("Correct")}</span> : <><span className="inline-flex items-center gap-1 text-danger-ink"><Icon name="close" size={11} />{t("Not quite.")}</span> {x.expected !== undefined && <>{t("Answer:")} <b>{Array.isArray(x.expected) ? x.expected.map((e: any) => typeof e === "object" ? `${e.name}: ${e.members.join(", ")}` : e).join(s.type === "ordering" ? " → " : ", ") : String(x.expected)}</b></>}{x.hint && <span>{t("Hint:")} {t(x.hint, x.hint_vars)}</span>}</>}</div>
            {x.spelling && <div>{x.correct ? t("Correct, but check the spelling:") : t("Check the spelling:")} <b>{x.spelling}</b></div>}
            {x.feedback && !x.review && <div className="text-muted">{x.feedback}</div>}
          </li>))}</ul>
      )}
    </div>
  );
}

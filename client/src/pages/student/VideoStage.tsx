// A video activity: the video pauses at each question's moment and waits for the answer. Questions without a moment
// (and any the video never reached) come after it.
import { useEffect, useRef, useState } from "react";
import { Icon, RichText } from "../../components/ui";
import { VideoPlayer, type VideoHandle } from "../../components/VideoPlayer";
import { useT } from "../../lib/i18n";
import { videoOf } from "../../lib/video";

export function VideoStage({ video, watched, onWatched, notes, items, answers, feedback, check, render, busy, onFinish }: {
  video: { url: string; title: string }; /** How far the student got before; done once they reached the end. Null in a tutor's preview. */ watched: { seconds: number; done: boolean } | null; onWatched: (seconds: number, done: boolean) => void; /** The tutor's instructions, often a list of new words: open the whole time. */ notes?: string | null; items: any[]; answers: Record<string, any>; feedback: Record<string, any>;
  check: (id: string, answer: any) => Promise<boolean>; busy: boolean; onFinish: () => void;
  render: (it: any, n: number, p: { v: any; set: (v: any) => void; check: (v?: any) => void; fb: any }) => React.ReactNode;
}) { const t = useT();
  const player = useRef<VideoHandle>(null), card = useRef<HTMLDivElement>(null);
  const pausable = !!videoOf(video.url)?.pause;
  const [open, setOpen] = useState<string | null>(null); const [ended, setEnded] = useState(false); const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<Record<string, any>>({});
  const answered = (it: any) => it.id in answers;
  const timed = pausable ? items.filter((i) => i.at !== null && i.at !== undefined) : [];
  const next = timed.find((i) => !answered(i));
  const cur = items.find((i) => i.id === open) ?? (ended ? items.find((i) => !answered(i)) : undefined);
  const all = items.every(answered);
  useEffect(() => { if (open && window.innerWidth < 1024) card.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [open]);
  const onTime = (s: number) => {
    if (!next || ended || s < next.at - 0.05) return;
    save(); player.current?.pause(); if (s > next.at + 1) player.current?.seek(next.at); // skipping ahead stops at the first unanswered question
    if (open !== next.id) { if (document.fullscreenElement) void document.exitFullscreen(); setOpen(next.id); }
  };
  // Until the video has been watched to the end once, the student can't jump past the furthest point they reached.
  const [first] = useState(() => (watched && !watched.done ? { seconds: Math.max(watched.seconds, timed.filter(answered).at(-1)?.at ?? 0) } : null));
  const far = useRef({ now: first?.seconds ?? 0, sent: first?.seconds ?? 0 });
  const save = () => { if (first && far.current.now > far.current.sent) { far.current.sent = far.current.now; onWatched(far.current.now, false); } };
  const saveLater = useRef(save); saveLater.current = save;
  useEffect(() => () => saveLater.current(), []);
  const onReached = (s: number) => { far.current.now = s; if (s - far.current.sent >= 5) save(); };
  const resume = () => {
    const last = timed.filter(answered).at(-1)?.at ?? 0;
    return first && !(next && next.at <= first.seconds) ? first.seconds : last;
  };
  const go = () => {
    // The next question can wait at the very same moment.
    const same = cur && !ended ? timed.find((i) => !answered(i) && i.at === cur.at) : undefined;
    setOpen(same?.id ?? null); if (!same && !ended) player.current?.play();
  };
  const again = () => { const before = timed.filter((i) => i.at < cur.at).at(-1); setOpen(null); player.current?.seek(before?.at ?? 0); player.current?.play(); };
  const done = cur && answered(cur), fb = cur && feedback[cur.id];
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="min-w-0 lg:sticky lg:top-[calc(4.5rem+var(--bar,0rem))]"><VideoPlayer ref={player} url={video.url} title={video.title} marks={timed.map((i) => ({ at: i.at, done: answered(i) }))} first={first} onReached={onReached} onTime={onTime} onFail={setFailed} onEnd={() => { if (first) onWatched(far.current.now, true); setEnded(true); setOpen(null); }}
        onReady={() => { const at = resume(); if (at) player.current?.seek(at); }} />
        {!watched && pausable && <p className="mt-2 text-sm text-muted">{t("The first time, students can't skip ahead. You can, in this preview.")}</p>}</div>
      {/* While watching, the notes come first. A question takes the top place and the notes stay under it. */}
      <div className="flex min-w-0 flex-col gap-4">
      {notes && <section aria-label={t("Instructions")} className={`card-flat p-4 ${cur ? "order-2" : ""}`}><h2 className="mb-1.5 flex items-center gap-1.5 font-semibold"><Icon name="note" size={14} /> {t("Instructions")}</h2><RichText text={notes} className="text-sm leading-relaxed" /></section>}
      <div ref={card} className="px-card p-4 sm:p-5" style={{ scrollMarginBottom: 90 }}>
        {cur ? <>
          {render(cur, items.indexOf(cur), { v: done ? answers[cur.id] : draft[cur.id], fb, set: (v) => setDraft((d) => ({ ...d, [cur.id]: v })),
            check: (v) => { const id = cur.id; void check(id, v === undefined ? draft[id] : v).then((ok) => { if (ok) setOpen(id); }); } })}
          {done && <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" autoFocus onClick={go}>{t(ended ? "Next" : "Carry on")} <Icon name="arrow" size={14} /></button>
            {!ended && cur.at !== null && fb && !fb.correct && !fb.review && <button className="btn btn-soft" onClick={again}><Icon name="replay" size={14} /> {t("Watch that part again")}</button>}
          </div>}
        </> : ended && all ? <div className="text-center"><p className="h3 mb-3">{t("That's every question")}</p><button className="btn btn-primary" disabled={busy} onClick={onFinish}>{t("See my score")}</button></div>
          : <div className="space-y-3">
            <p className="font-semibold">{t(next ? "Questions appear here when the video pauses." : all ? "Every question is answered. You can watch to the end." : "Questions appear here after the video.")}</p>
            {next && <p className="text-sm text-muted">{t("Gold dots on the bar show where.")}</p>}
            {(!pausable || failed) && <button className="btn btn-soft" onClick={() => setEnded(true)}>{t(failed ? "Answer without the video" : all ? "I've watched it" : "I've watched it. Show the questions")}</button>}
          </div>}
      </div>
      </div>
    </div>
  );
}

// Working on homework: saving as the student types, the countdown for timed homework, and answer boxes that only take typing.
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { useT } from "./i18n";
import { Icon, useToast } from "../components/ui";

/** Saves still to be sent. The countdown sends them all when it reaches zero. */
const pending = new Set<() => Promise<void>>();
export const saveEverything = async () => { await Promise.allSettled([...pending].map((f) => f())); };

/**
 * Calls `save` shortly after typing stops, and at least every five seconds while it goes on, so little is lost if the
 * page is closed. One save at a time, in order; a failed one is tried again. Also saves on leaving the page.
 */
export function useSaver(value: unknown, save: () => Promise<void>, off = false) {
  const [saved, setSaved] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const dirty = useRef(false), since = useRef(0), busy = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef(save); latest.current = save;
  const flush = useCallback(() => (busy.current = busy.current.then(async () => {
    if (!dirty.current) return;
    dirty.current = false; since.current = 0;
    try { await latest.current(); setSaved(new Date().toISOString()); setFailed(false); }
    catch { dirty.current = true; setFailed(true); }
  })), []);
  /** Call when the student changes something. */
  const touch = useCallback(() => { if (!dirty.current) since.current = Date.now(); dirty.current = true; }, []);
  /** Call when the work is being handed in: there is nothing left to save. */
  const done = useCallback(() => { dirty.current = false; }, []);
  useEffect(() => {
    if (off || !dirty.current) return;
    const h = window.setTimeout(flush, Math.max(0, Math.min(1200, 5000 - (Date.now() - (since.current || Date.now())))));
    return () => window.clearTimeout(h);
  }, [value, off, flush]);
  useEffect(() => {
    if (off) return;
    const again = window.setInterval(() => { if (dirty.current && Date.now() - since.current > 10_000) void flush(); }, 10_000);
    const hide = () => { if (document.visibilityState === "hidden") void flush(); };
    const online = () => void flush();
    pending.add(flush); document.addEventListener("visibilitychange", hide); window.addEventListener("online", online);
    return () => { window.clearInterval(again); pending.delete(flush); document.removeEventListener("visibilitychange", hide); window.removeEventListener("online", online); void flush(); };
  }, [off, flush]);
  return { saved, failed, touch, flush, done, isDirty: () => dirty.current };
}

const clock = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`; };

export interface Work { id: string; remaining_ms: number; extension_sec: number; time_limit_sec: number; deadline_at: string }
/** Time left, by the server's clock. At zero it locks the page, sends the last save and has the server hand the work in. */
export function Countdown({ assignmentId, work, onLock, onOver }: { assignmentId: string; work: Work; onLock: (locked: boolean) => void; onOver: () => void }) {
  const t = useT(); const toast = useToast(); const qc = useQueryClient();
  const [w, setW] = useState(work);
  const anchor = useRef({ at: performance.now(), left: work.remaining_ms }); // not the device's own clock, which may be wrong or changed
  const [, tick] = useState(0);
  const adopt = useCallback((x: Work) => { anchor.current = { at: performance.now(), left: x.remaining_ms }; setW(x); }, []);
  useEffect(() => { adopt(work); }, [work, adopt]);
  const left = anchor.current.left - (performance.now() - anchor.current.at);
  const over = left <= 0;
  const cb = useRef({ onLock, onOver }); cb.current = { onLock, onOver };
  const finished = useRef(false);
  const ask = useCallback(async (done: boolean) => {
    if (finished.current) return;
    try {
      const r = await api.get(`/assignments/${assignmentId}/work${done ? "?done=1" : ""}`);
      if (r.work) { adopt(r.work); if (r.work.remaining_ms > 0) cb.current.onLock(false); return; }
      finished.current = true;
      for (const k of ["assignment", "assignments", "dashboard", "me"]) void qc.invalidateQueries({ queryKey: [k] });
      if (done) toast.info("Time's up. Your work was handed in.");
      cb.current.onOver();
    } catch { /* offline: the server hands in the last save by itself, and this page asks again */ }
  }, [assignmentId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const h = window.setInterval(() => tick((n) => n + 1), 500); return () => window.clearInterval(h); }, []);
  useEffect(() => { const h = window.setInterval(() => void ask(false), 30_000); // picks up extra time from the tutor
    const back = () => { if (document.visibilityState === "visible") void ask(false); }; // the device may have slept
    document.addEventListener("visibilitychange", back);
    return () => { window.clearInterval(h); document.removeEventListener("visibilitychange", back); }; }, [ask]);
  useEffect(() => {
    if (!over) return;
    cb.current.onLock(true);
    const go = async () => { await saveEverything(); await ask(true); };
    void go();
    const h = window.setInterval(go, 5000);
    return () => window.clearInterval(h);
  }, [over, ask]);
  const tone = left < 60_000 ? "bg-danger-soft text-danger-ink" : left < 5 * 60_000 ? "bg-warn-soft text-warn-ink" : "bg-sky-soft text-sky-ink";
  const minute = Math.ceil(left / 60_000);
  return (
    <div className={`sticky top-16 z-20 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl px-4 py-2 shadow-soft ${tone}`} data-testid="countdown">
      <Icon name="clock" size={16} />
      <span className="text-sm font-semibold">{over ? t("Time's up. Handing in your work…") : t("Time left")}</span>
      {!over && <span className="num text-xl tabular-nums" role="timer">{clock(left)}</span>}
      {w.extension_sec > 0 && <span className="text-xs font-semibold">{t("Your teacher added {n} extra minutes", { n: Math.round(w.extension_sec / 60) })}</span>}
      {!over && <span className="ml-auto text-xs max-sm:hidden">{t("Your work saves as you go and is handed in when the time ends.")}</span>}
      <span className="sr-only" role="status">{[10, 5, 1].includes(minute) ? t("{n} min left", { n: minute }) : ""}</span>
    </div>
  );
}

const editable = (el: EventTarget | null) => el instanceof Element && !!el.closest("input:not([type=file]):not([type=radio]):not([type=checkbox]), textarea, [contenteditable=true]");
/** Longer than anyone types in one go. Phone keyboards can insert the clipboard as if it had been typed. */
const LONG = 60;
/** Answer boxes inside take typing only: no copy, cut, paste or dropped text. Typing with an input method (pinyin, handwriting) works as usual. */
export function TypedOnly({ children, on = true, className }: { children: React.ReactNode; on?: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null); const toast = useToast();
  const say = useRef(() => {}); const last = useRef(0);
  say.current = () => { if (Date.now() - last.current > 2500) { last.current = Date.now(); toast.info("Copy and paste are off here. Please type your answer yourself."); } };
  useEffect(() => {
    const el = ref.current; if (!el || !on) return;
    const stop = (e: Event) => { if (!editable(e.target)) return; e.preventDefault(); e.stopPropagation(); say.current(); };
    const input = (e: Event) => {
      const i = e as InputEvent;
      if (/^insertFrom(Paste|PasteAsQuotation|Drop|Yank)$/.test(i.inputType) || (i.inputType === "insertText" && !i.isComposing && (i.data?.length ?? 0) > LONG)) stop(e);
    };
    const kinds = ["copy", "cut", "paste", "drop"];
    // Capture, so this runs before the essay editor's own paste handling.
    for (const k of kinds) el.addEventListener(k, stop, true);
    el.addEventListener("beforeinput", input, true);
    return () => { for (const k of kinds) el.removeEventListener(k, stop, true); el.removeEventListener("beforeinput", input, true); };
  }, [on]);
  return <div ref={ref} className={className}>{children}</div>;
}

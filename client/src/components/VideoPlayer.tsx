// Plays a tutor's video inside Upwise with one control bar, whichever site it comes from. YouTube is driven by the
// messages its own iframe API sends (so none of its script runs in our page), Vimeo by its player library, and video
// files by the browser. Bilibili and Google Drive can't be driven from outside, so they show their own controls.
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { useT } from "../lib/i18n";
import { videoOf, type VideoLink } from "../lib/video";
import { Icon } from "./ui";

export interface VideoHandle { play: () => void; pause: () => void; seek: (s: number) => void; time: () => number; duration: () => number }
interface Events { ready: (duration: number) => void; time: (t: number, duration: number) => void; playing: (on: boolean) => void; end: () => void; fail: () => void }
interface Driver { play: () => void; pause: () => void; seek: (s: number) => void; speed: (r: number) => void; stop: () => void }

export const clock = (s: number) => { const n = Math.max(0, Math.floor(s || 0)), h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60, p = (x: number) => String(x).padStart(2, "0"); return h ? `${h}:${p(m)}:${p(n % 60)}` : `${m}:${p(n % 60)}`; };
/** "1:05", "1:02:03" or plain seconds. Null when it isn't a time. */
export function readClock(v: string): number | null {
  const parts = v.trim().split(/[:：]/);
  if (!v.trim() || parts.length > 3 || parts.some((x) => !/^\d{1,5}$/.test(x)) || parts.slice(1).some((x) => Number(x) > 59)) return null;
  return parts.reduce((n, x) => n * 60 + Number(x), 0);
}
// iPhones can't put a page element on the full screen, so there each site keeps its own controls.
const canFull = () => typeof document !== "undefined" && !!document.fullscreenEnabled;
const FRAME = { allow: "autoplay; encrypted-media; fullscreen; picture-in-picture", referrerPolicy: "strict-origin-when-cross-origin" as const }; // YouTube refuses to play for pages that hide where they are

function frameSrc(v: VideoLink): string {
  const own = canFull() ? 0 : 1;
  if (v.site === "YouTube") return `${v.embed}?enablejsapi=1&playsinline=1&rel=0&disablekb=1&controls=${own}&origin=${encodeURIComponent(location.origin)}`;
  if (v.site === "Vimeo") return `${v.embed}${v.embed.includes("?") ? "&" : "?"}playsinline=1&dnt=1&controls=${own}`;
  return v.embed;
}

function youtube(frame: HTMLIFrameElement, on: Events): Driver {
  const origin = new URL(frame.src).origin, id = `yt${Math.random().toString(36).slice(2)}`;
  let heard = false, ready = false, dur = 0, state = -1;
  const post = (m: object) => frame.contentWindow?.postMessage(JSON.stringify({ ...m, id, channel: "widget" }), origin);
  const cmd = (func: string, ...args: unknown[]) => post({ event: "command", func, args });
  const hear = (e: MessageEvent) => {
    if (e.source !== frame.contentWindow || e.origin !== origin) return;
    let m: any; try { m = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch { return; }
    if (!heard) { heard = true; for (const ev of ["onStateChange", "onError"]) cmd("addEventListener", ev); }
    if (m.event === "onError") return on.fail();
    const info = m.event === "onStateChange" ? { playerState: m.info } : typeof m.info === "object" && m.info ? m.info : {};
    if (info.duration) dur = info.duration;
    if (!ready && (m.event === "onReady" || dur)) { ready = true; on.ready(dur); }
    if (typeof info.currentTime === "number") on.time(info.currentTime, dur);
    if (typeof info.playerState === "number" && info.playerState !== state) { state = info.playerState; if (state !== 3) on.playing(state === 1); if (state === 0) on.end(); }
  };
  window.addEventListener("message", hear);
  const hello = window.setInterval(() => (heard ? window.clearInterval(hello) : post({ event: "listening" })), 300);
  return { play: () => cmd("playVideo"), pause: () => cmd("pauseVideo"), seek: (s) => cmd("seekTo", s, true), speed: (r) => cmd("setPlaybackRate", r), stop: () => { window.clearInterval(hello); window.removeEventListener("message", hear); } };
}

function vimeo(frame: HTMLIFrameElement, on: Events): Driver {
  let p: any = null, gone = false;
  const go = (f: (p: any) => Promise<unknown>) => { if (p) f(p).catch(() => {}); };
  import("@vimeo/player").then(({ default: Player }) => {
    if (gone) return;
    p = new Player(frame);
    p.ready().then(() => p.getDuration()).then((d: number) => on.ready(d)).catch(() => on.fail());
    p.on("timeupdate", (e: any) => on.time(e.seconds, e.duration)); p.on("seeked", (e: any) => on.time(e.seconds, e.duration));
    p.on("play", () => on.playing(true)); p.on("pause", () => on.playing(false)); p.on("ended", () => { on.playing(false); on.end(); });
  }, () => on.fail());
  return { play: () => go((x) => x.play()), pause: () => go((x) => x.pause()), seek: (s) => go((x) => x.setCurrentTime(s)), speed: (r) => go((x) => x.setPlaybackRate(r)), stop: () => { gone = true; if (p) ["timeupdate", "seeked", "play", "pause", "ended"].forEach((e) => p.off(e)); } };
}

function file(v: HTMLVideoElement, on: Events): Driver {
  const hs: [string, () => void][] = [["loadedmetadata", () => on.ready(v.duration)], ["timeupdate", () => on.time(v.currentTime, v.duration)], ["seeked", () => on.time(v.currentTime, v.duration)], ["play", () => on.playing(true)], ["pause", () => on.playing(false)], ["ended", () => on.end()], ["error", () => on.fail()]];
  for (const [e, f] of hs) v.addEventListener(e, f);
  if (v.readyState >= 1) on.ready(v.duration);
  if (v.error) on.fail();
  return { play: () => void v.play().catch(() => {}), pause: () => v.pause(), seek: (s) => { v.currentTime = s; }, speed: (r) => { v.playbackRate = r; }, stop: () => { v.pause(); for (const [e, f] of hs) v.removeEventListener(e, f); } };
}

const AGAIN = 15; // seconds

interface Props { url: string; title?: string; /** Set on a first watch: how many seconds were watched before. They can go back, but not past the furthest point. */ first?: { seconds: number } | null; /** The furthest point watched, while it moves on. */ onReached?: (s: number) => void; /** Where questions wait: gold until answered. */ marks?: { at: number; done?: boolean }[]; onTime?: (t: number) => void; onReady?: () => void; onEnd?: () => void; onFail?: (failed: boolean) => void }

export const VideoPlayer = forwardRef<VideoHandle, Props>(function VideoPlayer({ url, title, first, marks = [], ...cb }, ref) { const t = useT();
  const v = useMemo(() => videoOf(url), [url]);
  const src = useMemo(() => (v && v.site !== "Video file" ? frameSrc(v) : ""), [v]);
  const media = useRef<any>(null), wrap = useRef<HTMLDivElement>(null), driver = useRef<Driver | null>(null);
  const on = useRef(cb); on.current = cb;
  const [now, setNow] = useState(0); const [dur, setDur] = useState(0); const [playing, setPlaying] = useState(false); const [failed, setFailed] = useState(false); const [speed, setSpeed] = useState("1");
  const live = useRef({ now: 0, dur: 0 });
  const until = useRef<number | null>(null); // "Hear it again" pressed while paused: stop where it was paused
  const reached = useRef<number | null>(first ? first.seconds : null); // null: they may go anywhere
  const clockAt = useRef({ at: 0, on: false, back: 0 }); const raw = useRef(0); const [held, setHeld] = useState(false);
  /** Whether playing alone could have got to this second. Anything further was a jump, also with the site's own controls. */
  const fair = (s: number) => {
    if (reached.current === null) return true;
    const gone = clockAt.current.on ? (performance.now() - clockAt.current.at) / 1000 * 2 : 0;
    return s <= reached.current + 1.5 + Math.min(gone, document.hidden ? 180 : 6);
  };
  const hold = () => {
    const to = reached.current!, c = clockAt.current; setHeld(true); setNow(to); live.current.now = to;
    if (c.back) return; // already on the way back; asked again below if the player didn't listen
    driver.current?.seek(to); c.back = window.setTimeout(() => { c.back = 0; if (!fair(raw.current)) hold(); }, 400);
  };
  const fail = (f: boolean) => { setFailed(f); on.current.onFail?.(f); };
  useEffect(() => {
    until.current = null; setNow(0); setDur(0); setPlaying(false); setFailed(false); setSpeed("1"); live.current = { now: 0, dur: 0 };
    if (!v?.pause || !media.current) return;
    // A site that is blocked where the student is never answers at all.
    const slow = window.setTimeout(() => fail(true), 15_000);
    const events: Events = {
      ready: (d) => { window.clearTimeout(slow); fail(false); live.current.dur = d; setDur(d); on.current.onReady?.(); },
      time: (s, d) => { if (d) { live.current.dur = d; setDur(d); }
        raw.current = s; if (!fair(s)) return hold();
        clockAt.current.at = performance.now();
        if (reached.current !== null && s > reached.current) { reached.current = s; on.current.onReached?.(s); }
        live.current = { now: s, dur: d || live.current.dur }; setNow(s);
        if (until.current !== null && s >= until.current - 0.05) { until.current = null; driver.current?.pause(); }
        on.current.onTime?.(s); },
      playing: (p) => { clockAt.current.on = p; clockAt.current.at = performance.now(); setPlaying(p); },
      end: () => { clockAt.current.on = false; setPlaying(false); raw.current = live.current.dur; if (!fair(raw.current)) return hold(); reached.current = null; setHeld(false); on.current.onEnd?.(); }, fail: () => { window.clearTimeout(slow); fail(true); },
    };
    driver.current = (v.site === "YouTube" ? youtube : v.site === "Vimeo" ? vimeo : file)(media.current, events);
    return () => { window.clearTimeout(slow); window.clearTimeout(clockAt.current.back); driver.current?.stop(); driver.current = null; };
  }, [v]);
  const play = () => { until.current = null; driver.current?.play(); }, pause = () => { until.current = null; driver.current?.pause(); }, seek = (s: number) => { until.current = null; driver.current?.seek(s); };
  const hearAgain = () => { const s = live.current.now, back = Math.max(0, s - AGAIN); seek(back); until.current = playing ? null : s; live.current.now = back; setNow(back); driver.current?.play(); };
  useImperativeHandle(ref, () => ({ play, pause, seek, time: () => live.current.now, duration: () => live.current.dur }), []);
  if (!v) return <p className="rounded-xl bg-danger-soft p-3 text-sm font-semibold text-danger-ink">{t("That video can't play inside Upwise. Use a YouTube, Vimeo, Bilibili or Google Drive link, or an https link to an .mp4 file.")}</p>;
  const full = () => {
    if (document.fullscreenElement) return void document.exitFullscreen();
    if (canFull()) void wrap.current?.requestFullscreen().catch(() => {}); else media.current?.webkitEnterFullscreen?.();
  };
  const name = title || t("Video");
  return (
    <div>
      <div ref={wrap} className="vid">
        {v.site === "Video file" ? <video key={v.embed} ref={media} src={v.embed} playsInline preload="metadata" aria-label={name} onClick={() => (playing ? pause() : play())} />
          : <iframe key={src} ref={media} src={src} title={name} {...FRAME} allowFullScreen />}
        {v.pause && <div className="vid-bar">
          <button type="button" aria-label={t(playing ? "Pause video" : "Play video")} disabled={!dur} onClick={() => (playing ? pause() : play())}><Icon name={playing ? "vpause" : "play"} size={19} /></button>
          <div className="vid-track">
            <input type="range" min={0} max={dur || 1} step={0.5} value={Math.min(now, dur || 1)} disabled={!dur} aria-label={t("Position in the video")} aria-valuetext={clock(now)} style={{ ["--p" as any]: `${dur ? (now / dur) * 100 : 0}%` }} onChange={(e) => { const to = Number(e.target.value), s = reached.current === null ? to : Math.min(to, reached.current); setHeld(s < to); setNow(s); seek(s); }} />
            {dur > 0 && marks.filter((m) => m.at <= dur).map((m, i) => <i key={i} className={m.done ? "done" : ""} style={{ left: `calc(8px + (100% - 16px) * ${m.at / dur})` }} aria-hidden="true" />)}
          </div>
          <span className="num shrink-0 px-1 text-sm">{clock(now)} / {clock(dur)}</span>
          <select className="max-sm:!hidden" aria-label={t("Speed")} value={speed} onChange={(e) => { setSpeed(e.target.value); driver.current?.speed(Number(e.target.value)); }}>{["0.75", "1", "1.25", "1.5"].map((s) => <option key={s} value={s}>{s}×</option>)}</select>
          <button type="button" aria-label={t("Full screen")} onClick={full}><Icon name="full" size={17} /></button>
        </div>}
      </div>
      {failed && <p role="alert" className="mt-2 rounded-xl bg-warn-soft p-3 text-sm font-semibold text-warn-ink">{t("The video isn't loading here.")}</p>}
      {v.pause && reached.current !== null && <p role="status" className={`mt-2 text-sm ${held ? "rounded-xl bg-info-soft p-3 font-semibold text-info-ink" : "text-muted"}`}>{t("First time watching: you can go back, but you can't skip ahead.")}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
      {v.pause && <button type="button" className="btn btn-soft btn-sm" disabled={!dur || now < 0.5} onClick={hearAgain}><Icon name="replay" size={14} /> {t("Hear it again")} <span className="font-normal text-muted">{t("last {n} seconds", { n: AGAIN })}</span></button>}
      <a className="link inline-flex items-center gap-1 text-sm" href={url} target="_blank" rel="noopener noreferrer">{t(v.site === "Video file" ? "Open the video in a new tab" : "Open in {site}", { site: v.site })}</a></div>
    </div>
  );
});

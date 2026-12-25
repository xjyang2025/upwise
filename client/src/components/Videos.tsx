// The videos that belong to a lesson: the list people watch, and the rows a tutor edits.
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../lib/api";
import { useT } from "../lib/i18n";
import { videoOf } from "../lib/video";
import { Icon, Modal, Section, useToast } from "./ui";
import { VideoPlayer } from "./VideoPlayer";

export type VideoRow = { title: string; url: string };
const MAX_VIDEOS = 10;
const nameOf = (v: VideoRow) => v.title || videoOf(v.url)?.site || v.url;

/** Whether a readable link really plays: its site is asked, and a video file is tried in this browser. */
export function useVideoPlays(url: string): "checking" | "yes" | "no" | "unknown" {
  const link = url.trim(), v = videoOf(link);
  const [settled, setSettled] = useState(link);
  useEffect(() => { const h = window.setTimeout(() => setSettled(link), 400); return () => window.clearTimeout(h); }, [link]);
  const q = useQuery({
    queryKey: ["video-check", settled], enabled: !!v && settled === link, staleTime: 5 * 60_000, retry: false,
    queryFn: () => (v!.site === "Video file" ? tryFile(v!.embed) : api.get(`/video-check${qs({ url: settled })}`).then((r: any) => r.plays as "yes" | "no" | "unknown")),
  });
  return settled !== link || q.isPending ? "checking" : q.data ?? "unknown";
}
const tryFile = (src: string) => new Promise<"yes" | "no" | "unknown">((done) => {
  const el = document.createElement("video"); el.preload = "metadata"; el.muted = true;
  const end = (r: "yes" | "no" | "unknown") => { window.clearTimeout(slow); el.onloadedmetadata = el.onerror = null; el.removeAttribute("src"); el.load(); done(r); };
  const slow = window.setTimeout(() => end("unknown"), 10_000);
  el.onloadedmetadata = () => end("yes"); el.onerror = () => end("no"); el.src = src;
});
const WHY: Record<string, string> = {
  YouTube: "Its owner may have switched off playing on other sites, or it is private or removed.",
  Vimeo: "It may be private, removed, or limited to certain sites.",
  Bilibili: "It may be private, still in review, or removed.",
  "Google Drive": "Share it in Drive as “Anyone with the link”, or students can't watch it.",
  "Video file": "The file didn't open. Check the link, or that its site lets other sites play it.",
};
/** Said wherever a video turns out not to play. */
export function VideoWontPlay({ site, saved }: { site: string; saved?: boolean }) { const t = useT();
  const box = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (!saved) box.current?.scrollIntoView({ block: "nearest" }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <p ref={box} role="alert" className="mt-2 flex gap-2 rounded-xl bg-warn-soft p-3 text-sm text-warn-ink"><Icon name="alert" size={16} className="mt-0.5 shrink-0" /><span><b>{t("This video probably won't play in Upwise.")}</b> {t(WHY[site])} {t(saved ? "Press play to check, or change the video." : "Choose another video, or press play after saving to check.")}</span></p>;
}

/** Under a saved video: only speaks up when it won't play. */
export function VideoTrouble({ url }: { url: string }) { const plays = useVideoPlays(url), v = videoOf(url);
  return v && plays === "no" ? <VideoWontPlay site={v.site} saved /> : null;
}

/** What a pasted link will do, said under its box. */
export function VideoLinkNote({ url, questions }: { url: string; questions?: boolean }) { const t = useT();
  const v = videoOf(url), plays = useVideoPlays(url);
  if (!url.trim()) return null;
  if (!v) return <p className="mt-1 text-sm font-semibold text-danger-ink">{t(/^https?:\/\/b23\.tv\//i.test(url.trim()) ? "Open this short Bilibili link, then copy the full address from the browser." : "That video can't play inside Upwise. Use a YouTube, Vimeo, Bilibili or Google Drive link, or an https link to an .mp4 file.")}</p>;
  const site = v.site === "Video file" ? t("Video file") : v.site;
  if (plays === "no") return <VideoWontPlay site={v.site} />;
  return <p className="mt-1 text-sm" role="status"><b className={plays === "yes" ? "text-success-ink" : "text-muted"}>{t(plays === "yes" ? "{site}: plays inside Upwise." : plays === "checking" ? "{site}: checking that it plays…" : "{site}: Upwise couldn't check this one. Press play after saving to be sure.", { site })}</b>
    {v.site === "Google Drive" && <span className="text-muted"> {t("Share it in Drive as “Anyone with the link”, or students can't watch it.")}</span>}
    {questions && !v.pause && <span className="text-muted"> {t("Upwise can't pause this site's videos, so questions come after the video.")}</span>}</p>;
}

/** Buttons that open the video underneath. `open`: show the first one straight away. */
export function VideoList({ videos, open = false }: { videos: VideoRow[]; open?: boolean }) { const t = useT();
  const [on, setOn] = useState<number | null>(open ? 0 : null);
  const cur = on === null ? null : videos[on];
  return <div className="space-y-2">
    {cur && <VideoPlayer key={`${on}-${cur.url}`} url={cur.url} title={nameOf(cur)} />}
    {(videos.length > 1 || !cur || !open || cur.title) && <ul className="space-y-2">{videos.map((v, i) => <li key={i}>
      <button type="button" className={`btn w-full !justify-start text-left ${on === i ? "bg-primary-soft text-primary-ink" : "btn-soft"}`} aria-pressed={on === i} onClick={() => setOn(on === i && !open ? null : i)}><Icon name="play" size={14} /><span className="min-w-0 truncate">{nameOf(v)}</span></button></li>)}</ul>}
    <span className="sr-only" aria-live="polite">{cur ? t("Showing {name}", { name: nameOf(cur) }) : ""}</span>
  </div>;
}

/** The Videos card on a lesson's page. */
export function VideosCard({ l }: { l: any }) { const t = useT();
  const [edit, setEdit] = useState(false);
  return <Section icon="video" tone="sky" title="Videos" action={l.can_manage && <button className="btn btn-soft btn-sm" onClick={() => setEdit(true)}><Icon name={l.videos.length ? "edit" : "plus"} size={12} />{t(l.videos.length ? "Edit videos" : "Add video")}</button>}>
    {l.videos.length ? <VideoList key={JSON.stringify(l.videos)} videos={l.videos} open /> : <p className="text-sm text-muted">{t("No videos attached yet.")}</p>}
    {edit && <VideosModal l={l} onClose={() => setEdit(false)} />}
  </Section>;
}

function VideosModal({ l, onClose }: { l: any; onClose: () => void }) { const t = useT();
  const toast = useToast(); const qc = useQueryClient(); const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<VideoRow[]>(l.videos.length ? l.videos : [{ title: "", url: "" }]);
  const set = (i: number, p: Partial<VideoRow>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const used = rows.map((r) => ({ title: r.title.trim(), url: r.url.trim() })).filter((r) => r.title || r.url);
  const save = async () => { setBusy(true); try {
    await api.patch(`/lessons/${l.id}`, { videos: used });
    toast.ok("Videos saved."); for (const k of ["lesson", "lessons"]) qc.invalidateQueries({ queryKey: [k] }); onClose();
  } catch (e) { toast.err(e); } finally { setBusy(false); } };
  return <Modal open onClose={onClose} title="Videos for this lesson" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={busy || used.some((r) => !videoOf(r.url))} onClick={save}>{t("Save")}</button></>}>
    <p className="mb-2 text-sm text-muted">{t("YouTube, Vimeo, Bilibili, Google Drive or an .mp4 link. Students watch them on the lesson, inside Upwise.")}</p>
    <ul className="space-y-2">{rows.map((r, i) => <li key={i} className="rounded-xl bg-sunken p-2.5"><div className="flex items-start gap-2">
      <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <input className="input" aria-label={t("Name of video {n} (optional)", { n: i + 1 })} placeholder={t("Name (optional)")} maxLength={120} value={r.title} onChange={(e) => set(i, { title: e.target.value })} />
        <input className="input" type="url" inputMode="url" aria-label={t("Link to video {n}", { n: i + 1 })} placeholder={t("https://")} maxLength={2000} value={r.url} onChange={(e) => set(i, { url: e.target.value })} />
      </div>
      <button type="button" className="btn btn-ghost btn-sm shrink-0" aria-label={t("Remove video {n}", { n: i + 1 })} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Icon name="close" size={14} /></button></div>
      <VideoLinkNote url={r.url} />
      {!r.url.trim() && r.title.trim() && <p className="mt-1 text-sm font-semibold text-danger-ink">{t("Add the link, or remove this row.")}</p>}</li>)}</ul>
    {rows.length < MAX_VIDEOS && <button type="button" className="btn btn-soft btn-sm mt-2" onClick={() => setRows([...rows, { title: "", url: "" }])}><Icon name="plus" size={13} />{t("Add video")}</button>}
  </Modal>;
}

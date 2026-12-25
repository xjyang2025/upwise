// A video activity is a mini practice test with a video: content.video = { url, title }.
// Each question may carry `at`, the second where the video pauses for it. Without one it is asked after the video.
import { videoOf } from "../../lib/video.js";

export const VIDEO_LINK_PROBLEM = "That video can't play inside Upwise. Use a YouTube, Vimeo, Bilibili or Google Drive link, or an https link to an .mp4 file.";
export interface ActivityVideo { url: string; title: string }
const MAX_AT = 12 * 3600;

export const videoOn = (type: string, content: any): ActivityVideo | null => (type === "practice" && typeof content?.video?.url === "string" ? content.video : null);

/** Check and tidy the video and pause times the tutor saved, and put the questions in the order they are asked. Throws a readable message on bad input. */
export function normaliseVideo(type: string, content: any): any {
  const { video: raw, ...rest } = content;
  if (type !== "practice" || raw === undefined || raw === null) return { ...rest, items: content.items.map(({ at: _at, ...i }: any) => i) };
  const url = String(raw.url ?? "").trim(), link = url.length <= 2000 ? videoOf(url) : null;
  if (!link) throw new Error(VIDEO_LINK_PROBLEM);
  const items = content.items.map(({ at, ...i }: any) => {
    const s = Math.floor(Number(at));
    return link.pause && at !== null && at !== undefined && at !== "" && s >= 0 && s <= MAX_AT ? { ...i, at: s } : i;
  });
  items.sort((a: any, b: any) => (a.at ?? Infinity) === (b.at ?? Infinity) ? 0 : (a.at ?? Infinity) - (b.at ?? Infinity)); // stable
  // The video sets the order, so levels don't apply.
  const { sections: _s, passPct: _p, ...plain } = rest;
  return { ...plain, video: { url, title: String(raw.title ?? "").trim().slice(0, 120) }, items: items.map(({ section: _x, ...i }: any) => i) };
}

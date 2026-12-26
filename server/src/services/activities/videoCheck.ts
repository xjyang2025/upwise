// Asks the site a video link comes from whether it will play on other sites, so a tutor hears about a blocked, private
// or removed video while pasting it. Only the fixed addresses below are ever called, with an id read by videoOf.
import { videoOf } from "../../lib/video.js";

/** yes: the site says it plays. no: the site refuses it. unknown: nobody could say, so nothing is claimed. */
export type VideoPlays = "yes" | "no" | "unknown";
type Get = (url: string, init: RequestInit) => Promise<Response>;

const ask = (get: Get, url: string) => get(url, { redirect: "manual", signal: AbortSignal.timeout(6000), headers: { accept: "application/json, text/html" } });
const refused = (r: Response, codes: number[]): VideoPlays => (r.ok ? "yes" : codes.includes(r.status) ? "no" : "unknown");

export async function videoPlays(link: string, get: Get = fetch): Promise<VideoPlays> {
  const v = videoOf(link);
  if (!v) return "no";
  const embed = new URL(v.embed), id = embed.pathname.split("/").pop()!;
  try {
    if (v.site === "YouTube") return refused(await ask(get, `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`), [400, 401, 403, 404]);
    if (v.site === "Vimeo") { const h = embed.searchParams.get("h"); 
      const r = await ask(get, `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(`https://vimeo.com/${id}${h ? `/${h}` : ""}`)}`), plays = refused(r, [403, 404]);
      return plays === "yes" && !((await r.json()) as any)?.title ? "unknown" : plays; // a video limited to certain sites answers with its details left out
    }
    if (v.site === "Bilibili") {
      const r = await ask(get, `https://api.bilibili.com/x/web-interface/view?bvid=${embed.searchParams.get("bvid")}`);
      const code = r.ok ? ((await r.json()) as any)?.code : null;
      return code === 0 ? "yes" : [-404, 62002, 62004, 62012].includes(code) ? "no" : "unknown"; // not found, hidden, in review, only its owner; anything else is about the request
    }
    if (v.site === "Google Drive") {
      const r = await ask(get, v.embed), to = r.headers.get("location") ?? "";
      // A file that isn't shared sends visitors to sign in.
      return r.ok ? "yes" : r.status === 404 || /^https:\/\/accounts\.google\.com\//.test(to) ? "no" : "unknown";
    }
  } catch { /* offline, slow or blocked */ }
  return "unknown"; // video files are tried by the tutor's own browser
}

// Which links play inside Upwise, and how. server/src/lib/video.ts is a copy of this file (the two apps build
// separately); tests/videos.test.ts fails if they drift apart.

/** `pause`: Upwise can stop this site's video for a question. Bilibili and Google Drive don't let another site do that. */
export interface VideoLink { site: "YouTube" | "Vimeo" | "Bilibili" | "Google Drive" | "Video file"; embed: string; pause: boolean }

const on = (host: string, site: string) => host === site || host.endsWith(`.${site}`);

/** Reads a link, or null when it isn't a video that can play inside Upwise. Embeds are built from the id alone, never from the pasted address. */
export function videoOf(link: string): VideoLink | null {
  let u: URL;
  try { u = new URL(link.trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  const host = u.hostname.toLowerCase(), path = u.pathname;
  if (on(host, "youtube.com") || on(host, "youtube-nocookie.com") || host === "youtu.be") {
    const id = host === "youtu.be" ? path.slice(1).split("/")[0] : path === "/watch" ? u.searchParams.get("v") ?? "" : /^\/(?:embed|shorts|live)\/([^/]+)/.exec(path)?.[1] ?? "";
    return /^[\w-]{11}$/.test(id) ? { site: "YouTube", embed: `https://www.youtube-nocookie.com/embed/${id}`, pause: true } : null;
  }
  if (on(host, "vimeo.com")) {
    const m = /\/(\d{5,})(?:\/([0-9a-f]{6,}))?\/?$/.exec(path), key = m?.[2] ?? u.searchParams.get("h");
    return m ? { site: "Vimeo", embed: `https://player.vimeo.com/video/${m[1]}${key && /^[0-9a-f]+$/.test(key) ? `?h=${key}` : ""}`, pause: true } : null;
  }
  if (on(host, "bilibili.com")) {
    const id = /\/video\/(BV[0-9A-Za-z]{10})/.exec(path)?.[1] ?? (host === "player.bilibili.com" ? /^BV[0-9A-Za-z]{10}$/.exec(u.searchParams.get("bvid") ?? "")?.[0] : undefined);
    const part = Number(u.searchParams.get("p")) || 1;
    return id ? { site: "Bilibili", embed: `https://player.bilibili.com/player.html?bvid=${id}&p=${Math.max(1, Math.floor(part))}&autoplay=0&danmaku=0`, pause: false } : null;
  }
  if (host === "drive.google.com") {
    const id = /\/file\/d\/([\w-]{20,})/.exec(path)?.[1] ?? (/^\/(open|uc)$/.test(path) ? u.searchParams.get("id") : null);
    return id && /^[\w-]{20,}$/.test(id) ? { site: "Google Drive", embed: `https://drive.google.com/file/d/${id}/preview`, pause: false } : null;
  }
  // Upwise is served over https, where browsers refuse http media.
  if (u.protocol === "https:" && /\.(mp4|m4v|webm)$/i.test(path)) return { site: "Video file", embed: u.href, pause: true };
  return null;
}

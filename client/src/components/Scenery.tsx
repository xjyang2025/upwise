// Covers built from the supplied plants and pet furniture, and small desk still-lifes for empty states (drawn as SVG).
import React from "react";
import { ROOM } from "../lib/pet-art";

/** Room pieces keep the pixel size of a pet that is 7rem wide. */
const CELL = 7 / 28.3;
/** A wide, calm banner: things stand on its floor at the right, words go on the left. */
export function Cover({ things = [], children, className = "", tour }: { things?: string[]; children: React.ReactNode; className?: string; tour?: string }) {
  return (
    <section className={`cover ${className}`} data-tour={tour}>
      <div className="cover-things max-lg:hidden" style={{ right: "1.5rem" }} aria-hidden="true">{things.map((k) => <img key={k} src={`/art/room/${k}.webp`} alt="" style={{ height: `${ROOM[`room/${k}`][1] * CELL * 0.8}rem` }} />)}</div>
      {children}
    </section>
  );
}

const STICKERS = { owl: [32, 33], catnap: [38, 30], peek: [36, 29], mail: [34, 26], tea: [30, 33], planner: [33, 34], search: [35, 36], trophy: [33, 33], rosette: [30, 36], star: [32, 31], pencil: [33, 35], books: [33, 35], chat: [37, 32], clipboard: [29, 36], plane: [35, 30], friends: [42, 22], sprout: [25, 33], coins: [35, 31], puzzle: [33, 28], sun: [32, 33] } as const;
export type StickerName = keyof typeof STICKERS;
/** One of Upwise's own stickers: pixel art with a white die-cut edge. `px` is how big one art pixel is, so a set always matches. */
export function Sticker({ name, px = 3, tilt = 0, className = "" }: { name: StickerName; px?: number; tilt?: number; className?: string }) {
  const [w, h] = STICKERS[name];
  return <img src={`/art/sticker/${name}.webp`} alt="" width={w * px} height={h * px} style={{ imageRendering: "pixelated", width: w * px, height: h * px, ...(tilt ? { transform: `rotate(${tilt}deg)` } : {}) }} className={`shrink-0 select-none ${className}`} draggable={false} />;
}
const FOR_ICON: Record<string, StickerName> = {
  check: "catnap", calendar: "planner", clock: "planner", mail: "mail", inbox: "mail", bell: "mail", puzzle: "puzzle", target: "puzzle", trophy: "trophy", search: "search", users: "friends", school: "friends",
  pin: "peek", chat: "chat", flag: "planner", star: "star", sparkle: "star", coin: "coins", note: "clipboard", file: "books", chart: "sprout", book: "books",
};
/** The sticker for an empty or finished state, chosen by the page's icon. */
export const Spot = ({ icon, name, px = 4 }: { icon?: string; name?: StickerName; px?: number }) => <Sticker name={name ?? FOR_ICON[icon ?? ""] ?? "owl"} px={px} />;
/** Which sticker goes with a mark. Low marks get the sprout: still growing, never a sad face. */
export const praise = (pct: number | null): StickerName => pct === null ? "star" : pct >= 90 ? "trophy" : pct >= 75 ? "rosette" : pct >= 50 ? "star" : "sprout";

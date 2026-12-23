// Covers built from the supplied plants and pet furniture, and the stickers.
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

const STICKERS = { pen: ["sticker/pen", 110, 112], book: ["sticker/book", 128, 106], coffee: ["sticker/coffee", 84, 145], sleepy: ["sticker/sleepy", 114, 114], clock: ["sticker/clock", 119, 100], checklist: ["sticker/checklist", 89, 110], bulb: ["sticker/bulb", 104, 112], hundred: ["sticker/hundred", 112, 106], papers: ["sticker/papers", 116, 122], badge: ["sticker/badge", 128, 136], hourglass: ["sticker/hourglass", 144, 142], bubble: ["sticker/bubble", 149, 146], monstera: ["sticker/monstera", 184, 291], catpot: ["sticker/catpot", 100, 135], violet: ["sticker/violet", 117, 135], cactus: ["sticker/cactus", 90, 139], daisies: ["sticker/daisies", 95, 140], bluebells: ["sticker/bluebells", 119, 145], happy: ["sticker/happy", 99, 99],
  wave: ["wave/patch", 454, 256], waves: ["wave/ginger", 454, 258] } as const;
export type StickerName = keyof typeof STICKERS;
/** A sticker cut from the image sheets the owner supplied (docs/PET_ART.md). `size` is its longer side, in pixels. */
export function Sticker({ name, size = 96, tilt = 0, className = "" }: { name: StickerName; size?: number; tilt?: number; className?: string }) {
  const [file, w, h] = STICKERS[name], k = size / Math.max(w, h);
  return <img src={`/art/${file}.webp`} alt="" width={Math.round(w * k)} height={Math.round(h * k)} style={{ width: w * k, height: h * k, ...(tilt ? { transform: `rotate(${tilt}deg)` } : {}) }} className={`shrink-0 select-none ${className}`} draggable={false} />;
}
/** A small paper label with real text on it, so it can be read in either language. */
export const PaperLabel = ({ children, className = "" }: { children: React.ReactNode; className?: string }) =>
  <span className={`inline-flex min-h-[3rem] whitespace-nowrap items-center pl-6 pr-[3.75rem] text-sm font-bold text-[#3b3a33] ${className}`} style={{ background: `url(/art/sticker/label.webp) center / 100% 100% no-repeat` }}>{children}</span>;
// Only where a supplied picture suits the page. Anything else is left without one.
const FOR_ICON: Record<string, StickerName> = {
  check: "wave", users: "waves", school: "waves", calendar: "clock", clock: "clock", flag: "clock", mail: "bubble", inbox: "bubble", chat: "bubble", puzzle: "bulb", target: "bulb", sparkle: "bulb", trophy: "badge", star: "badge",
  note: "checklist", file: "papers", book: "book", chart: "violet", leaf: "monstera",
};
/** The sticker for an empty or finished state, chosen by the page's icon. No icon gives the plant pot. */
export const Spot = ({ icon, name, size = 120 }: { icon?: string; name?: StickerName; size?: number }) => { const n = name ?? (icon ? FOR_ICON[icon] : "catpot"); return n ? <Sticker name={n} size={size} className="mb-2" /> : null; };
/** Which sticker goes with a mark. Low marks get a growing plant, never a sad face. */
export const praise = (pct: number | null): StickerName => pct === 100 ? "hundred" : pct === null || pct >= 75 ? "badge" : pct >= 50 ? "happy" : "violet";

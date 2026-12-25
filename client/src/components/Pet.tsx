// The pet, its room and every pet item, from the pixel pictures in public/art (see docs/PET_ART.md).
import React, { useEffect, useRef } from "react";
import { ART, PETS, ROOM } from "../lib/pet-art";
import { Icon } from "./ui";

export const ANIMATIONS = ["idle", "walking", "running", "sitting", "sleeping", "waking", "happy", "sad", "crying", "eating", "drinking", "playing", "petted", "dancing", "surprised", "tired", "celebrating", "hungry", "ill"] as const;
export type PetAnim = (typeof ANIMATIONS)[number];

/** Server events / moods → animation. */
export const EVENT_ANIM: Record<string, PetAnim> = {
  eating: "eating", drinking: "drinking", playing: "playing", petted: "petted", sleeping: "sleeping", waking: "waking", dancing: "dancing", celebrate: "celebrating",
  happy: "happy", comfort: "sad", pet: "petted", play: "playing",
};
export const MOOD_ANIM: Record<string, PetAnim> = { sleeping: "sleeping", tired: "tired", hungry: "hungry", lonely: "sad", cheerful: "happy", content: "idle", poorly: "ill" };

export const artUrl = (key: string) => `/art/${key}.webp`;
export const Art = ({ k, className = "", style }: { k: string; className?: string; style?: React.CSSProperties }) => <img src={artUrl(k)} alt="" draggable={false} className={className} style={style} />;

export interface PetLook { breed: string; hat?: string | null; accessory?: string | null }
/** Pets adopted before these pictures keep going under the closest look until their owner picks one. */
const OLD_LOOK: Record<string, string> = { dog_beagle: "dog_golden", dog_shiba: "dog_corgi", dog_husky: "dog_collie" };
const lookOf = (b: string) => (PETS[b] ? b : OLD_LOOK[b] ?? (b.startsWith("cat") ? "cat_tabby" : "dog_golden"));

/** What can be worn: picture, width, and where its middle sits on the pet. */
const WEAR: Record<string, (p: (typeof PETS)[string]) => { art: string; w: number; x: number; y: number }> = {
  hat_cap: (p) => ({ art: "wear/cap", w: 92, x: p.x - 4, y: p.top - 2 }),
  acc_bell: (p) => ({ art: "wear/bell_collar", w: 88, x: p.x, y: p.neck + 14 }),
  acc_tag: (p) => ({ art: "wear/tag_collar", w: 92, x: p.x, y: p.neck + 12 }),
  acc_bow: (p) => ({ art: "wear/bow", w: 66, x: p.x, y: p.neck + 12 }),
  acc_star: (p) => ({ art: "home/rosette", w: 46, x: p.x + 34, y: p.neck + 34 }),
  acc_satin: (p) => ({ art: "wear/satin_bow", w: 76, x: p.x, y: p.neck + 16 }),
  acc_heart: (p) => ({ art: "wear/heart_button", w: 42, x: p.x, y: p.neck + 19 }),
  acc_flower: (p) => ({ art: "wear/daisy", w: 42, x: p.x + 40, y: p.top + 14 }),
};
/** The face for each moment. Everything else keeps the open eyes and blinks. */
const FACE: Partial<Record<PetAnim, string>> = { sleeping: "eyes", tired: "eyes", petted: "happy", happy: "happy", celebrating: "happy", dancing: "happy", eating: "happy", sad: "sad", crying: "sad", hungry: "sad", ill: "ill" };
const GLUM: PetAnim[] = ["sleeping", "tired", "sad", "crying", "hungry", "ill"];
/** One room pixel is one pixel of a cat: a pet picture is this many of them wide. */
const PET_PX = 28.3;
const Prop = ({ k, className = "", style }: { k: string; className?: string; style?: React.CSSProperties }) => <Art k={k} className={`absolute max-w-none ${className}`} style={{ width: `${(ROOM[k][0] / PET_PX) * 100}%`, ...style }} />;
const FULL = "absolute inset-0 h-full w-full";

export function PetSprite({ look, anim = "idle", size = 160, label, flip }: { look: PetLook; anim?: PetAnim; size?: number | string; label?: string; flip?: boolean }) {
  const code = lookOf(look.breed), at = PETS[code], q = (v: number) => `${(v / 256) * 100}%`;
  return (
    <span className={`pet pet-${anim} ${code.startsWith("dog") ? "is-dog" : ""}`} style={{ width: size }} data-anim={anim} data-look={code} role={label ? "img" : undefined} aria-label={label}>
      <i className="pet-shadow" />
      <span className={`absolute inset-0 ${flip ? "pet-flip" : ""}`}>
        <span className="pet-move">
          <Art k={`pet/${code}`} className={FULL} />
          {code.startsWith("dog") && GLUM.includes(anim) && MOUTHS.has(code) && <Art k={`pet/${code}-mouth`} className={FULL} />}
          {FACE[anim] && FACE[anim] !== "eyes" ? <Art k={`pet/${code}-${FACE[anim]}`} className={FULL} /> : <Art k={`pet/${code}-eyes`} className={`${FULL} ${FACE[anim] ? "" : "pet-blink"}`} />}
          {[look.accessory, look.hat].map((c) => { const w = c ? WEAR[c]?.(at) : null; if (!w) return null; const [aw, ah] = ART[w.art]; const h = (w.w * ah) / aw; return <Art key={c} k={w.art} className="absolute max-w-none" style={{ width: q(w.w), left: q(w.x - w.w / 2), top: q(w.y - h / 2) }} />; })}
        </span>
      </span>
      {anim === "crying" && <><i className="fx-tear" style={{ left: q(at.x - 34), top: q(at.eye + 12) }} /><i className="fx-tear b" style={{ left: q(at.x + 28), top: q(at.eye + 12) }} /></>}
      {anim === "sleeping" && <span className="fx-zzz" aria-hidden="true"><b>z</b><b>z</b><b>z</b></span>}
      {anim === "surprised" && <span className="fx-bang" aria-hidden="true">!</span>}
      {anim === "petted" && <span className="fx-hearts" aria-hidden="true">{[0, 1, 2].map((i) => <i key={i}><Icon name="heart" size={16} /></i>)}</span>}
      {anim === "eating" && <Prop k="care/dish" className="bottom-0 left-1/2 -translate-x-1/2" />}
      {anim === "drinking" && <Prop k="care/water_dish" className="bottom-0 left-1/2 -translate-x-1/2" />}
      {anim === "playing" && <Prop k="room/ball" className="fx-ball bottom-0 left-0" />}
      {anim === "hungry" && <Prop k="care/bubble_food" className="fx-bubble" style={{ right: "-34%", top: "2%" }} />}
      {anim === "ill" && <><Prop k="care/thermometer" style={{ left: q(at.x + 2), top: q(at.eye + 18) }} /><Prop k="care/drop" className="fx-sweat" style={{ left: q(at.x + 44), top: q(at.top + 4) }} /></>}
      {anim === "celebrating" && <span className="fx-confetti pointer-events-none absolute inset-0 overflow-hidden">
        {[["8%", "#f4c440", "0s"], ["24%", "#ee8f9f", ".3s"], ["46%", "#8fc9ae", ".6s"], ["66%", "#8f95ec", ".15s"], ["84%", "#ffc2a1", ".45s"]].map(([l, c, d], i) => <i key={i} style={{ left: l, background: c, animationDelay: d }} />)}
      </span>}
    </span>
  );
}
const MOUTHS = new Set(["dog_corgi", "dog_golden", "dog_dalmatian"]);

// ───────────────────────── the room: one flat wall and floor, 192 × 112 room pixels
export type RoomItem = { code: string; name?: string; effect?: Record<string, any> };
const W = 192, H = 112, FLOOR = 57;
/** Middle x and bottom y of each spot, and how far forward it stands. Things on the wall and the ceiling hang from `top`. */
const SPOT: Record<string, { x: number; y?: number; top?: number; z: number }> = {
  window: { x: 118, y: 51, z: 1 }, wall: { x: 80, y: 34, z: 1 }, hang: { x: 90, top: 4, z: 2 }, storage: { x: 41, y: 68, z: 2 }, side: { x: 84, y: 74, z: 3 }, plant: { x: 12, y: 74, z: 3 }, tower: { x: 171, y: 76, z: 3 },
  rug: { x: 52, y: 109, z: 1 }, bed: { x: 118, y: 82, z: 4 }, table: { x: 52, y: 104, z: 5 }, bowls: { x: 151, y: 92, z: 5 }, corner: { x: 177, y: 109, z: 7 }, trail: { x: 149, top: 0, z: 4 }, toys: { x: 149, y: 109, z: 7 },
};
const FIT: Record<string, { x?: number; y?: number }> = { "room/floor_lamp": { x: 145, y: 72 }, "room/gallery": { y: 41 }, "room/walk_hooks": { y: 38 }, "room/wall_shelf": { y: 30 }, "room/beanbag": { y: 72 }, "room/ball": { x: 170 } };
/** Beds the pet sits inside are drawn over its feet; it lies on a cushion and in front of anything else. */
const IN_BED = ["room/bed_box", "room/bed_basket"], ON_BED = ["room/bed_cream", "room/bed_blue"];
const GLOW: Record<string, [number, number, number]> = { "room/floor_lamp": [145, 26, 22], "room/lamp_table": [84, 40, 20], "room/fireplace": [41, 57, 26], "room/fairy_lights": [90, 12, 60], "room/paper_lantern": [149, 16, 24] };
const pc = (v: number, of: number) => `${(v / of) * 100}%`;
export type PetPlace = "floor" | "bowl" | "bed";
/** A room to show where nobody is signed in: spot → picture. */
export const SHOW_ROOM = { walls: "wall_cream", boards: "floor_oak", window: "window", wall: "gallery", storage: "bookcase", side: "armchair_sage", plant: "plant_monstera", table: "tea_table", rug: "rug_cream", bed: "bed_cream", tower: "post_teal", bowls: "bowl_food", corner: "toy_basket", trail: "trail_pearls", toys: "toys_mix" };
export const showItems = (r: Record<string, string>) => new Map<string, RoomItem>(Object.values(r).map((k) => [k, { code: k, effect: { art: `room/${k}` } }]));

/**
 * The pet's room. On a phone it is wider than the screen and scrolls sideways, following the pet or the chosen spot.
 * In edit mode every piece is a button that selects its spot.
 */
export function RoomStage({ layout, items, night = false, pet, place = "floor", edit, selected, onPick, className = "", label, fit, highlight }: {
  layout: Record<string, string | null | undefined>; items: Map<string, RoomItem>; night?: boolean; pet?: React.ReactNode; place?: PetPlace;
  edit?: boolean; selected?: string | null; onPick?: (slot: string) => void; className?: string; label?: string; fit?: boolean; /** Makes the piece in this spot stand out. */ highlight?: string;
}) {
  const art = (slot: string, fallback?: string) => (layout[slot] ? (items.get(layout[slot]!)?.effect?.art as string | undefined) : undefined) ?? fallback;
  const placed = Object.entries(SPOT).flatMap(([slot, sp]) => {
    const k = art(slot); if (!k) return [];
    const size = ROOM[k] ?? (ART[k] ? [ART[k][0] * 0.13, ART[k][1] * 0.13] : null); if (!size) return [];
    const [w, h] = size, f = FIT[k] ?? {}, x = f.x ?? sp.x, y = sp.top !== undefined ? sp.top + h : f.y ?? sp.y!;
    return [{ slot, k, name: items.get(layout[slot]!)?.name ?? slot, left: Math.max(0, x - w / 2), top: y - h, w, h, z: sp.z }];
  });
  const bed = art("bed"), at = place === "bowl" ? { x: 131, y: 98, z: 6 } : place === "bed" && bed ? (IN_BED.includes(bed) ? { x: 118, y: 76, z: 3 } : ON_BED.includes(bed) ? { x: 118, y: 79, z: 5 } : { x: 118, y: 92, z: 5 }) : { x: 119, y: 107, z: 6 };
  const box = useRef<HTMLDivElement>(null), seen = useRef(false), focus = edit && selected ? SPOT[selected]?.x ?? at.x : at.x;
  useEffect(() => { const el = box.current; if (el && el.scrollWidth > el.clientWidth + 4) el.scrollTo({ left: (focus / W) * el.scrollWidth - el.clientWidth / 2, behavior: seen.current ? "smooth" : "auto" }); seen.current = true; }, [focus]);
  return (
    <div ref={box} className={`home-stage ${fit ? "is-fit" : ""} ${night ? "is-night" : ""} ${className}`} role={edit ? "group" : "img"} aria-label={label}>
      <div className="home-room">
        <Art k={art("walls", "room/wall_cream")!} className="home-shell absolute left-0 top-0 w-full max-w-none" style={{ height: pc(FLOOR, H) }} />
        <Art k={art("boards", "room/floor_oak")!} className="home-shell absolute left-0 w-full max-w-none" style={{ top: pc(FLOOR, H), height: pc(H - FLOOR, H) }} />
        <span className="home-sky absolute" style={{ left: pc(104, W), top: pc(22, H), width: pc(28, W), height: pc(24, H) }} aria-hidden="true"><i /><i /></span>
        {!night && <Art k="room/sunlight" className="home-sun absolute max-w-none" style={{ left: pc(97, W), top: pc(FLOOR + 1, H), width: pc(60, W), height: pc(50, H) }} />}
        {placed.map((p) => {
          const style: React.CSSProperties = { left: pc(p.left, W), top: pc(p.top, H), width: pc(p.w, W), height: pc(p.h, H), zIndex: p.z };
          const inner = <Art k={p.k} className="block h-full w-full" />;
          if (!edit) return <span key={p.slot} className={`home-piece absolute at-${p.slot} ${highlight === p.slot ? "is-shown" : ""}`} style={style}>{inner}</span>;
          return <button key={p.slot} type="button" onClick={() => onPick?.(p.slot)} aria-label={p.name} title={p.name} aria-pressed={selected === p.slot} className={`home-piece is-edit absolute ${selected === p.slot ? "is-on" : ""}`} style={style}>{inner}</button>;
        })}
        {pet && <div className="home-pet absolute" style={{ left: pc(at.x - PET_PX / 2, W), width: pc(PET_PX, W), bottom: pc(H - at.y, H), zIndex: at.z }}>{pet}</div>}
        {night && placed.map((p) => GLOW[p.k] && <i key={p.k} className="home-glow" aria-hidden="true" style={{ left: pc(GLOW[p.k][0] - GLOW[p.k][2], W), top: pc(GLOW[p.k][1] - GLOW[p.k][2], H), width: pc(GLOW[p.k][2] * 2, W), height: pc(GLOW[p.k][2] * 2, H) }} />)}
      </div>
    </div>
  );
}

/** Wallpaper and floors fill their thumbnail instead of floating in it. */
export const isSurface = (art: string) => /room\/(wall_(?!clock|shelf)|floor_(?!lamp))/.test(art);
/** Thumbnail for any shop/inventory item. */
export function ItemThumb({ item, size = 56 }: { item: { code: string; category?: string; effect?: Record<string, any> }; size?: number; species?: string }) {
  const art = item.effect?.art ?? (PETS[item.code] ? `pet/${item.code}` : null);
  if (art && isSurface(art)) return <img src={artUrl(art)} alt="" className="rounded-md object-cover object-left" style={{ width: size, height: size * 0.8 }} draggable={false} />;
  if (art) return <img src={artUrl(art)} alt="" className="object-contain" style={{ width: size, height: size }} draggable={false} />;
  return <span className="grid place-items-center text-primary-ink" style={{ width: size, height: size }}><Icon name={item.code === "streak_shield" ? "shield" : "sparkle"} size={Math.round(size * 0.6)} /></span>;
}

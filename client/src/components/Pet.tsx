// The pet, its two-room home and every pet item, drawn from the supplied pictures in public/art (see docs/PET_ART.md).
import React from "react";
import { ART, PETS } from "../lib/pet-art";
import { Icon } from "./ui";

export const ANIMATIONS = ["idle", "walking", "running", "sitting", "sleeping", "waking", "happy", "sad", "crying", "eating", "drinking", "playing", "petted", "dancing", "surprised", "tired", "celebrating"] as const;
export type PetAnim = (typeof ANIMATIONS)[number];

/** Server events / moods → animation. */
export const EVENT_ANIM: Record<string, PetAnim> = {
  eating: "eating", drinking: "drinking", playing: "playing", petted: "petted", sleeping: "sleeping", waking: "waking", dancing: "dancing", celebrate: "celebrating",
  happy: "happy", comfort: "sad", pet: "petted", play: "playing",
};
export const MOOD_ANIM: Record<string, PetAnim> = { sleeping: "sleeping", tired: "tired", hungry: "sad", lonely: "sad", cheerful: "happy", content: "idle", poorly: "tired" };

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
  acc_flower: (p) => ({ art: "wear/daisy", w: 42, x: p.x + 40, y: p.top + 14 }),
};
const SHUT: PetAnim[] = ["sleeping", "tired", "petted"], GLUM: PetAnim[] = ["sleeping", "tired", "sad", "crying"];
const FULL = "absolute inset-0 h-full w-full";

export function PetSprite({ look, anim = "idle", size = 160, label, flip }: { look: PetLook; anim?: PetAnim; size?: number | string; label?: string; flip?: boolean }) {
  const code = lookOf(look.breed), at = PETS[code], q = (v: number) => `${(v / 256) * 100}%`;
  return (
    <span className={`pet pet-${anim}`} style={{ width: size }} data-anim={anim} data-look={code} role={label ? "img" : undefined} aria-label={label}>
      <i className="pet-shadow" />
      <span className={`absolute inset-0 ${flip ? "pet-flip" : ""}`}>
        <span className="pet-move">
          <Art k={`pet/${code}`} className={FULL} />
          {code.startsWith("dog") && GLUM.includes(anim) && MOUTHS.has(code) && <Art k={`pet/${code}-mouth`} className={FULL} />}
          <Art k={`pet/${code}-eyes`} className={`${FULL} ${SHUT.includes(anim) ? "" : "pet-blink"}`} />
          {[look.accessory, look.hat].map((c) => { const w = c ? WEAR[c]?.(at) : null; if (!w) return null; const [aw, ah] = ART[w.art]; const h = (w.w * ah) / aw; return <Art key={c} k={w.art} className="absolute max-w-none" style={{ width: q(w.w), left: q(w.x - w.w / 2), top: q(w.y - h / 2) }} />; })}
        </span>
      </span>
      {anim === "crying" && <><i className="fx-tear" style={{ left: q(at.x - 34), top: q(at.eye + 12) }} /><i className="fx-tear b" style={{ left: q(at.x + 28), top: q(at.eye + 12) }} /></>}
      {anim === "sleeping" && <span className="fx-zzz" aria-hidden="true"><b>z</b><b>z</b><b>z</b></span>}
      {anim === "surprised" && <span className="fx-bang" aria-hidden="true">!</span>}
      {anim === "petted" && <span className="fx-hearts" aria-hidden="true">{[0, 1, 2].map((i) => <i key={i}><Icon name="heart" size={16} /></i>)}</span>}
      {anim === "eating" && <Art k="care/bowl" className="absolute bottom-0 left-1/2 w-[46%] -translate-x-1/2" />}
      {anim === "drinking" && <Art k="care/water" className="absolute bottom-0 right-0 w-[24%]" />}
      {anim === "playing" && <Art k="toy/ball" className="fx-ball absolute bottom-0 left-0 w-[24%]" />}
      {anim === "celebrating" && <span className="fx-confetti pointer-events-none absolute inset-0 overflow-hidden">
        {[["8%", "#f4c440", "0s"], ["24%", "#ee8f9f", ".3s"], ["46%", "#8fc9ae", ".6s"], ["66%", "#8f95ec", ".15s"], ["84%", "#ffc2a1", ".45s"]].map(([l, c, d], i) => <i key={i} style={{ left: l, background: c, animationDelay: d }} />)}
      </span>}
    </span>
  );
}
const MOUTHS = new Set(["dog_corgi", "dog_golden", "dog_dalmatian"]);

// ───────────────────────── the home: a bedroom and a kitchen side by side
export type RoomItem = { code: string; name?: string; effect?: Record<string, any> };
const W = 760, H = 462, KX = 385;
type Spot = { room: "bedroom" | "kitchen"; x: number; y: number; z: number; s: number };
/** Middle x and bottom y of each spot inside its own room, how far forward it stands, and its scale. */
const SPOT: Record<string, Spot> = {
  wall: { room: "bedroom", x: 60, y: 172, z: 2, s: 0.78 }, shelf: { room: "bedroom", x: 133, y: 128, z: 2, s: 0.72 },
  bedside: { room: "bedroom", x: 168, y: 244, z: 3, s: 0.58 }, bed: { room: "bedroom", x: 112, y: 326, z: 4, s: 0.76 }, storage: { room: "bedroom", x: 262, y: 292, z: 3, s: 0.64 },
  plant: { room: "bedroom", x: 334, y: 318, z: 4, s: 0.66 }, seat: { room: "bedroom", x: 290, y: 362, z: 6, s: 0.62 }, rug: { room: "bedroom", x: 196, y: 408, z: 1, s: 0.62 }, floor: { room: "bedroom", x: 118, y: 384, z: 6, s: 0.5 },
  fridge: { room: "kitchen", x: 222, y: 268, z: 3, s: 0.56 }, sink: { room: "kitchen", x: 281, y: 298, z: 4, s: 0.55 }, cooker: { room: "kitchen", x: 330, y: 330, z: 5, s: 0.52 },
  cabinet: { room: "kitchen", x: 128, y: 296, z: 3, s: 0.52 }, rack: { room: "kitchen", x: 128, y: 186, z: 2, s: 0.52 }, kwall: { room: "kitchen", x: 58, y: 206, z: 2, s: 0.7 }, hanging: { room: "kitchen", x: 322, y: 168, z: 6, s: 0.72 },
  table: { room: "kitchen", x: 116, y: 382, z: 6, s: 0.5 }, tabletop: { room: "kitchen", x: 116, y: 292, z: 7, s: 0.42 }, mat: { room: "kitchen", x: 246, y: 398, z: 1, s: 0.6 },
};
export const roomOf = (slot: string): "bedroom" | "kitchen" => SPOT[slot]?.room ?? "kitchen";
/** Pieces drawn for one wall that stand against the other, or that need their own size. */
const FIT: Record<string, { flip?: boolean; s?: number; x?: number; y?: number }> = {
  home_dresser: { flip: true }, home_wardrobe: { flip: true, s: 0.68, x: 240, y: 292 }, home_vanity: { flip: true, s: 0.62, x: 250, y: 300 }, home_armchair: { flip: true, s: 0.64 },
  home_frame_leaf: { s: 0.8 }, home_tray: { s: 0.7 }, plant_monstera: { s: 0.42 }, plant_fern: { s: 0.44 }, plant_aloe: { s: 0.46 }, plant_spider: { s: 0.42 }, plant_fig: { s: 0.36 },
  home_basket: { s: 0.72 }, home_planter: { s: 0.6 }, pet_carrier: { s: 0.36 }, pet_post: { s: 0.4 }, pet_swing: { s: 0.42 }, pet_cave: { s: 0.4 }, pet_house: { s: 0.4 }, pet_tree: { s: 0.44 }, pet_tower: { s: 0.44 },
  collect_medal: { s: 0.56 }, rose_fridge: { flip: true, s: 0.6 }, rose_sink: { flip: true }, rose_cooker: { flip: true, s: 0.62 }, rose_mat: { flip: true },
  oak_counter: { flip: true }, oak_cupboard: { flip: true, s: 0.6 }, rose_cupboard: { s: 0.68 }, rose_counter: { s: 0.6 }, oak_rack: { flip: true }, rose_rack: { s: 0.56 },
  plant_pothos: { s: 0.36, y: 150 }, plant_ivy: { s: 0.36, y: 150 }, collect_globe: { s: 0.44, y: 130 },
  plant_orchid: { s: 0.36 }, plant_cactus: { s: 0.38 }, plant_pilea: { s: 0.36 }, collect_trophy: { s: 0.34 }, collect_star_lamp: { s: 0.4 }, oak_mug: { s: 0.5 }, rose_mug: { s: 0.5 },
};
const PET_AT = { bedroom: { x: 200, y: 418 }, kitchen: { x: 244, y: 402 } };
const pc = (v: number, of: number) => `${(v / of) * 100}%`;

/**
 * The pet's home. Both rooms show side by side; on a phone it shows one at a time (`view`).
 * In edit mode every piece is a button that selects its spot.
 */
export function RoomStage({ layout, items, night = false, pet, petRoom = "bedroom", view = petRoom, edit, selected, onPick, className = "", label }: {
  layout: Record<string, string | null | undefined>; items: Map<string, RoomItem>; night?: boolean; pet?: React.ReactNode; petRoom?: "bedroom" | "kitchen"; view?: "bedroom" | "kitchen";
  edit?: boolean; selected?: string | null; onPick?: (slot: string) => void; className?: string; label?: string;
}) {
  const kitchen = layout.kitchen === "kitchen_rose" ? "rose/kitchen" : "oak/kitchen";
  const placed = Object.entries(SPOT).flatMap(([slot, sp]) => {
    const code = layout[slot], it = code ? items.get(code) : undefined, art = it?.effect?.art as string | undefined;
    if (!code || !art || !ART[art]) return [];
    const f = FIT[code] ?? {}, s = f.s ?? sp.s, [w, h] = [ART[art][0] * s, ART[art][1] * s], x = (f.x ?? sp.x) + (sp.room === "kitchen" ? KX : 0);
    const y = slot === "tabletop" && !layout.table ? 386 : f.y ?? sp.y;
    return [{ slot, art, flip: f.flip, name: it?.name ?? code, left: x - w / 2, top: y - h, w, h, z: sp.z }];
  });
  const at = PET_AT[petRoom], px = at.x + (petRoom === "kitchen" ? KX : 0);
  return (
    <div className={`home-stage ${night ? "is-night" : ""} ${className}`} role={edit ? "group" : "img"} aria-label={label}>
      <div className={`home-rooms view-${view}`}>
        <Art k="home/bedroom" className="home-shell absolute" style={{ left: 0, top: pc(2, H), width: pc(375, W) }} />
        <Art k={kitchen} className="home-shell absolute" style={{ left: pc(KX, W), top: pc(2, H), width: pc(375, W), height: pc(457, H) }} />
        {placed.map((p) => {
          const style: React.CSSProperties = { left: pc(p.left, W), top: pc(p.top, H), width: pc(p.w, W), height: pc(p.h, H), zIndex: p.z };
          const inner = <Art k={p.art} className="block h-full w-full" style={p.flip ? { transform: "scaleX(-1)" } : undefined} />;
          if (!edit) return <span key={p.slot} className="home-piece absolute" style={style}>{inner}</span>;
          return <button key={p.slot} type="button" onClick={() => onPick?.(p.slot)} aria-label={p.name} title={p.name} aria-pressed={selected === p.slot} className={`home-piece is-edit absolute ${selected === p.slot ? "is-on" : ""}`} style={style}>{inner}</button>;
        })}
        {pet && <div className="home-pet absolute" style={{ left: pc(px - 62, W), width: pc(124, W), bottom: pc(H - at.y, H), zIndex: 8 }}>{pet}</div>}
        {night && <div className="home-glow" aria-hidden="true" />}
      </div>
    </div>
  );
}

/** Thumbnail for any shop/inventory item. */
export function ItemThumb({ item, size = 56 }: { item: { code: string; category?: string; effect?: Record<string, any> }; size?: number; species?: string }) {
  const art = item.effect?.art ?? (PETS[item.code] ? `pet/${item.code}` : null);
  if (art) return <img src={artUrl(art)} alt="" className="object-contain" style={{ width: size, height: size }} draggable={false} />;
  return <span className="grid place-items-center text-primary-ink" style={{ width: size, height: size }}><Icon name={item.code === "streak_shield" ? "shield" : "sparkle"} size={Math.round(size * 0.6)} /></span>;
}

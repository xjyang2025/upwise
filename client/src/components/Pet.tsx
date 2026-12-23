// The pixel pet: prototype renderer + 17 animation states layered with CSS motion and pixel effects.
import React from "react";
import { renderPet } from "../pixel/pet.js";
import { renderRoom, renderItemIcon, renderDecorThumb, wallpaperSwatch, flooringSwatch } from "../pixel/kit.js";
import { Icon, Svg } from "./ui";
import { stageBase, decorSprite, ART_SIZE, ANCHOR, PET_ANCHOR, STAGE_W, STAGE_H } from "../pixel/stage.js";

export const ANIMATIONS = ["idle", "walking", "running", "sitting", "sleeping", "waking", "happy", "sad", "crying", "eating", "drinking", "playing", "petted", "dancing", "surprised", "tired", "celebrating"] as const;
export type PetAnim = (typeof ANIMATIONS)[number];

// anim → [renderer action, expression, stage class]
const MAP: Record<PetAnim, [string, string | undefined, string]> = {
  idle: ["idle", undefined, ""], walking: ["idle", "content", "stage-walk"], running: ["play", "excited", "stage-run"], sitting: ["idle", "content", "stage-sit"],
  sleeping: ["sleep", "sleepy", ""], waking: ["idle", "surprised", "stage-wake"], happy: ["wave", "happy", "stage-happy"], sad: ["idle", "sad", ""], crying: ["idle", "sad", ""],
  eating: ["eat", "eating", ""], drinking: ["eat", "eating", ""], playing: ["play", "excited", ""], petted: ["pat", "love", ""], dancing: ["dance", "happy", ""],
  surprised: ["idle", "surprised", "stage-surprised"], tired: ["sleep", "sleepy", "stage-tired"], celebrating: ["cheer", "excited", "stage-celebrate"],
};
/** Server events / moods → animation. */
export const EVENT_ANIM: Record<string, PetAnim> = {
  eating: "eating", drinking: "drinking", playing: "playing", petted: "petted", sleeping: "sleeping", waking: "waking", dancing: "dancing", celebrate: "celebrating",
  happy: "happy", comfort: "sad", pet: "petted", play: "playing",
};
export const MOOD_ANIM: Record<string, PetAnim> = { sleeping: "sleeping", tired: "tired", hungry: "sad", lonely: "sad", cheerful: "happy", content: "idle", poorly: "tired" };

export interface PetLook { breed: string; outfit?: string | null; hat?: string | null; accessory?: string | null }

export function PetSprite({ look, anim = "idle", size = 160, label, flip }: { look: PetLook; anim?: PetAnim; size?: number; label?: string; flip?: boolean }) {
  const [action, expression, stage] = MAP[anim] ?? MAP.idle;
  const svg = renderPet({ skin: look.breed, outfit: look.outfit ?? undefined, hat: look.hat ?? undefined, accessory: look.accessory ?? undefined }, { action, expression, size, label });
  const u = size / 40;
  return (
    <span className={`relative inline-block ${stage}`} style={{ width: size, height: size }} data-anim={anim}>
      <span className={`block ${flip ? "stage-flip" : ""}`}><Svg html={svg} className="block" /></span>
      {anim === "crying" && <>
        <i className="fx-tear absolute rounded-sm bg-info" style={{ left: 14.5 * u, top: 20 * u, width: u, height: 2 * u }} />
        <i className="fx-tear b absolute rounded-sm bg-info" style={{ left: 24.5 * u, top: 20 * u, width: u, height: 2 * u }} />
      </>}
      {anim === "surprised" && <span className="fx-bang absolute pixel font-semibold text-danger" style={{ right: 2 * u, top: 0, fontSize: 8 * u }}>!</span>}
      {(anim === "eating" || anim === "drinking") && <Bowl water={anim === "drinking"} u={u} />}
      {anim === "playing" && <span className="absolute anim-pop" style={{ left: 30 * u, top: 30 * u }}><Svg html={renderItemIcon("toy_ball", Math.round(8 * u)) ?? ""} /></span>}
      {anim === "celebrating" && <span className="fx-confetti pointer-events-none absolute inset-0 overflow-hidden">
        {[["8%", "#f4c440", "0s"], ["24%", "#ee8f9f", ".3s"], ["46%", "#8fc9ae", ".6s"], ["66%", "#8f95ec", ".15s"], ["84%", "#ffc2a1", ".45s"]].map(([l, c, d], i) => <i key={i} style={{ left: l, background: c, animationDelay: d }} />)}
      </span>}
    </span>
  );
}
const Bowl = ({ water, u }: { water: boolean; u: number }) => (
  <svg className="absolute" style={{ left: 27 * u, top: 32 * u }} width={11 * u} height={6 * u} viewBox="0 0 11 6" shapeRendering="crispEdges" aria-hidden="true">
    <rect x="1" y="0" width="9" height="2" fill={water ? "#a9dcf3" : "#e3b48a"} /><rect x="0" y="2" width="11" height="3" fill={water ? "#9c86dc" : "#e8a3b5"} /><rect x="1" y="5" width="9" height="1" fill="#3b2c40" />
  </svg>
);

export function Room({ layout, night, children, className = "" }: { layout: Record<string, string>; night?: boolean; children?: React.ReactNode; className?: string }) {
  return (
    <div className={`px-card relative overflow-hidden !p-0 ${className}`} style={{ aspectRatio: "4 / 3" }}>
      <Svg html={renderRoom(layout, night)} className="absolute inset-0 block" />
      <div className="absolute inset-x-0 bottom-[6%] flex justify-center">{children}</div>
    </div>
  );
}

export type RoomItem = { code: string; name?: string; effect?: Record<string, any> };
type Placed = { slot: string; code: string; name: string; left: number; top: number; w: number; h: number; z: number; art?: string; svg?: string };

/** Work out where every piece of furniture goes in the 256×144 room. */
function placeAll(layout: Record<string, string | null | undefined>, items: Map<string, RoomItem>, night: boolean): Placed[] {
  const out: Placed[] = [];
  let desk: Placed | null = null;
  const order = ["rug", "window", "wall", "shelf", "furniture", "desk", "lamp", "plant", "seat", "floor", "tabletop"];
  for (const slot of order) {
    const code = layout[slot];
    if (!code) continue;
    const it = items.get(code);
    const eff = it?.effect ?? {};
    const name = it?.name ?? code;
    const [ax, ab, z] = ANCHOR[slot as keyof typeof ANCHOR] ?? [128, 130, 5];
    let p: Placed | null = null;
    if (eff.art) {
      const slug = String(eff.art).split("/")[1];
      const [nw, nh] = ART_SIZE[slug as keyof typeof ART_SIZE] ?? [32, 32];
      const sc = slot === "tabletop" ? 0.6 : 1; // desk-top pieces are drawn larger than life
      const w = nw * sc, h = nh * sc;
      let left = ax - w / 2, top = ab - h;
      if (eff.hang && slot === "lamp") { left = 128 - w / 2; top = 2; }
      else if (eff.hang) { left = 4; top = 0; }
      if (slot === "tabletop") {
        if (desk) { left = desk.left + desk.w * 0.38 - w / 2; top = desk.top + (items.get(layout.desk ?? "")?.effect?.top ?? 10) - h; }
        else { left = 100 - w / 2; top = 140 - h; }
      }
      p = { slot, code, name, left, top, w, h, z, art: `/art/${eff.art}.png` };
    } else {
      const sp = decorSprite(code, night);
      if (!sp) continue;
      let left = ax - sp.w / 2, top = ab - sp.h;
      if (slot === "lamp") { left = 128 - sp.w / 2; top = 0; }
      if (slot === "tabletop") { left = desk ? desk.left + desk.w * 0.38 - sp.w / 2 : 100 - sp.w / 2; top = desk ? desk.top + 10 - sp.h : 140 - sp.h; }
      p = { slot, code, name, left, top, w: sp.w, h: sp.h, z, svg: sp.svg };
    }
    if (slot === "desk") desk = p;
    out.push(p);
  }
  return out;
}

const pc = (v: number, of: number) => `${(v / of) * 100}%`;
/**
 * The pet's room: wallpaper, floor, furniture and the pet. Scales to its container (16:9) and stays crisp.
 * In edit mode every piece is a button that selects its spot.
 */
export function RoomStage({ layout, items, night = false, pet, edit, selected, onPick, className = "", label }: {
  layout: Record<string, string | null | undefined>; items: Map<string, RoomItem>; night?: boolean; pet?: React.ReactNode;
  edit?: boolean; selected?: string | null; onPick?: (slot: string) => void; className?: string; label?: string;
}) {
  const placed = React.useMemo(() => placeAll(layout, items, night), [layout, items, night]);
  const lampOn = night && !!layout.lamp;
  return (
    <div className={`relative w-full overflow-hidden ${className}`} style={{ aspectRatio: `${STAGE_W} / ${STAGE_H}` }} role="img" aria-label={label}>
      <Svg html={stageBase(night, layout.wallpaper ?? undefined, layout.flooring ?? undefined)} className="absolute inset-0 block" />
      {!night && <div className="pointer-events-none absolute" style={{ left: pc(30, STAGE_W), top: pc(70, STAGE_H), width: pc(90, STAGE_W), height: pc(74, STAGE_H), background: "linear-gradient(160deg, rgb(255 246 216 / .45), transparent 70%)", clipPath: "polygon(0 0, 40% 0, 100% 100%, 45% 100%)" }} />}
      {placed.map((p) => {
        const style: React.CSSProperties = { left: pc(p.left, STAGE_W), top: pc(p.top, STAGE_H), width: pc(p.w, STAGE_W), height: pc(p.h, STAGE_H), zIndex: p.z };
        const inner = p.art ? <img src={p.art} alt="" draggable={false} className="block h-full w-full" style={{ imageRendering: "pixelated" }} /> : <Svg html={p.svg!} className="block h-full w-full [&>svg]:h-full [&>svg]:w-full" />;
        if (!edit) return <span key={p.slot} className="absolute" style={style}>{inner}</span>;
        return (
          <button key={p.slot} type="button" onClick={() => onPick?.(p.slot)} aria-label={`${p.name}: change ${p.slot}`} title={p.name} aria-pressed={selected === p.slot}
            className={`absolute rounded-[3px] transition hover:-translate-y-[2px] focus-visible:outline-none ${selected === p.slot ? "outline outline-2 outline-offset-2 outline-butter" : "hover:outline hover:outline-2 hover:outline-offset-1 hover:outline-white/80"}`} style={style}>{inner}</button>
        );
      })}
      {pet && <div className="absolute flex justify-center" style={{ left: pc(PET_ANCHOR[0] - 30, STAGE_W), width: pc(60, STAGE_W), bottom: pc(STAGE_H - PET_ANCHOR[1], STAGE_H), zIndex: PET_ANCHOR[2] }}>{pet}</div>}
      {night && <div className="pointer-events-none absolute inset-0 z-[9]" style={{ background: lampOn ? "radial-gradient(circle at 42% 70%, rgb(255 214 140 / .22), transparent 32%), rgb(35 26 51 / .38)" : "rgb(35 26 51 / .42)" }} />}
    </div>
  );
}

/** Thumbnail for any shop/inventory item. */
export function ItemThumb({ item, size = 56, species }: { item: { code: string; category: string; effect?: Record<string, any> }; size?: number; species?: string }) {
  const c = item.code;
  const art = item.effect?.art ?? item.effect?.icon;
  if (art) return <img src={`/art/${art}.png`} alt="" width={size} height={size} className="object-contain" style={{ width: size, height: size, imageRendering: "pixelated" }} draggable={false} />;
  if (item.category === "breed") return <Svg html={renderPet({ skin: c }, { size, animate: false, shadow: false })} />;
  if (item.category === "outfit" || item.category === "hat" || item.category === "accessory" || c.startsWith("seasonal_sweater") || c === "seasonal_santa" || c === "seasonal_pumpkin") {
    const base = species === "dog" ? "dog_beagle" : species === "rabbit" ? "rabbit_snow" : "cat_tabby";
    const slot = item.category === "seasonal" ? (c.includes("sweater") ? "outfit" : "hat") : item.category;
    return <Svg html={renderPet({ skin: base, [slot]: c }, { size, animate: false, shadow: false })} />;
  }
  if (item.category === "wallpaper") return <Svg html={wallpaperSwatch(c, size)} />;
  if (item.category === "flooring") return <Svg html={flooringSwatch(c, size)} />;
  const icon = renderItemIcon(c, size);
  if (icon) return <Svg html={icon} />;
  const thumb = renderDecorThumb(c);
  if (thumb) return <Svg html={thumb} className="block" style={{ width: size, height: size }} />;
  return <span className="grid place-items-center text-lilac-ink" style={{ width: size, height: size }}><Icon name="sparkle" size={Math.round(size * 0.6)} /></span>;
}

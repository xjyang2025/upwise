// The pixel pet: prototype renderer + 17 animation states layered with CSS motion and pixel effects.
import React from "react";
import { renderPet } from "../pixel/pet.js";
import { renderRoom, renderItemIcon, renderDecorThumb, wallpaperSwatch, flooringSwatch } from "../pixel/kit.js";
import { Icon, Svg } from "./ui";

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
export const MOOD_ANIM: Record<string, PetAnim> = { sleeping: "sleeping", tired: "tired", hungry: "sad", lonely: "sad", cheerful: "happy", content: "idle" };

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

/** Thumbnail for any shop/inventory item. */
export function ItemThumb({ item, size = 56, species }: { item: { code: string; category: string }; size?: number; species?: string }) {
  const c = item.code;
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

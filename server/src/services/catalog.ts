import raw from "./catalog.json" with { type: "json" };
import { getSettings } from "../lib/settings.js";

export interface Item { code: string; category: string; price: number | null; rarity: string; level: number; effect: Record<string, any>; name: string; earned?: string }
export const CATALOG = raw as Item[];
export const SPECIES = ["cat", "dog", "rabbit"] as const;
export type Species = (typeof SPECIES)[number];
export const BREEDS: Record<Species, string[]> = {
  cat: ["cat_tabby", "cat_tuxedo", "cat_calico", "cat_siamese", "cat_grey"],
  dog: ["dog_beagle", "dog_shiba", "dog_golden", "dog_dalmatian", "dog_husky"],
  rabbit: ["rabbit_snow", "rabbit_chocolate", "rabbit_dutch", "rabbit_cinnamon", "rabbit_lilac"],
};
export const PERSONALITIES = ["cheerful", "curious", "calm", "playful", "brave"] as const;
export const ROOM_SLOTS = ["window", "wall", "lamp", "plant", "furniture", "rug", "floor", "wallpaper", "flooring"] as const;
export const DEFAULT_ROOM: Record<string, string> = { window: "decor_window", wall: "decor_frame_heart", lamp: "decor_lamp_mobile", plant: "decor_plant", furniture: "decor_cabinet", rug: "decor_rug", floor: "decor_sign_meow", wallpaper: "wall_lavender", flooring: "floor_wood" };
export const FREE_DEFAULTS = Object.values(DEFAULT_ROOM);

export function item(code: string): Item | undefined { return CATALOG.find((i) => i.code === code); }
/** Effective catalogue with admin overrides (prices, disabled items). */
export async function catalog(): Promise<(Item & { available: boolean })[]> {
  const s = (await getSettings()).shop;
  return CATALOG.map((i) => ({ ...i, price: i.price === null ? null : s.priceOverrides[i.code] ?? i.price, available: i.price !== null && !s.disabled.includes(i.code) }));
}
export const speciesOf = (breed: string) => breed.split("_")[0] as Species;
export const wearSlot = (i: Item): "outfit" | "hat" | "accessory" | null =>
  i.category === "outfit" || i.category === "hat" || i.category === "accessory" ? (i.category as any) : i.effect?.wear ?? null;
export const roomSlot = (i: Item): string | null => i.effect?.slot ?? null;

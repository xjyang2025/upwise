import raw from "./catalog.json" with { type: "json" };
import { getSettings } from "../lib/settings.js";

export interface Item { code: string; category: string; price: number | null; rarity: string; level: number; effect: Record<string, any>; name: string; earned?: string }
export const CATALOG = raw as Item[];
export const SPECIES = ["cat", "dog"] as const;
export type Species = (typeof SPECIES)[number];
/** The ten pets, from the supplied pictures. Any of them can be adopted. */
export const BREEDS: Record<Species, string[]> = {
  cat: ["cat_tabby", "cat_tuxedo", "cat_calico", "cat_siamese", "cat_grey"],
  dog: ["dog_golden", "dog_corgi", "dog_dalmatian", "dog_collie", "dog_frenchie"],
};
export const PERSONALITIES = ["cheerful", "curious", "calm", "playful", "brave"] as const;
/** Spots in the pet's home: a bedroom and a kitchen, side by side. `kitchen` is the kitchen itself, which is never empty. */
export const ROOM_SLOTS = ["bed", "bedside", "storage", "seat", "rug", "wall", "shelf", "plant", "floor", "kitchen", "fridge", "cooker", "sink", "cabinet", "table", "tabletop", "mat", "rack", "kwall", "hanging"] as const;
/** A new pet's home (free). */
export const DEFAULT_ROOM: Record<string, string> = {
  bed: "home_bed", bedside: "home_nightstand", storage: "home_dresser", seat: "home_ottoman", rug: "home_rug", wall: "home_print_light", shelf: "home_shelf", plant: "home_rubber_plant",
  kitchen: "kitchen_oak", fridge: "oak_fridge", cooker: "oak_cooker", sink: "oak_sink", table: "oak_table", tabletop: "oak_mug", mat: "oak_mat", kwall: "oak_frame",
};
export const FREE_DEFAULTS = [...new Set(Object.values(DEFAULT_ROOM))];

export function item(code: string): Item | undefined { return CATALOG.find((i) => i.code === code); }
/** Effective catalogue with admin overrides (prices, disabled items). */
export async function catalog(): Promise<(Item & { available: boolean })[]> {
  const s = (await getSettings()).shop;
  return CATALOG.map((i) => ({ ...i, price: i.price === null ? null : s.priceOverrides[i.code] ?? i.price, available: i.price !== null && !s.disabled.includes(i.code) }));
}
/** Pets adopted before the ten pictures may have a look (or be an animal) that no longer exists. Their owner picks a new one, free. */
export const needsNewLook = (breed: string) => !Object.values(BREEDS).some((b) => b.includes(breed));
export const speciesOf = (breed: string) => breed.split("_")[0] as Species;
export const wearSlot = (i: Item): "outfit" | "hat" | "accessory" | null =>
  i.category === "outfit" || i.category === "hat" || i.category === "accessory" ? (i.category as any) : i.effect?.wear ?? null;
export const roomSlot = (i: Item): string | null => i.effect?.slot ?? null;

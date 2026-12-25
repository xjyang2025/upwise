import raw from "./catalog.json" with { type: "json" };
import { getSettings } from "../lib/settings.js";

export interface Item { code: string; category: string; price: number | null; rarity: string; level: number; effect: Record<string, any>; name: string; earned?: string;
  /** Only for cats, or only for dogs. Everything else suits both. */ for?: Species;
  /** No longer sold. Students who own one keep it and can still use it. */ retired?: boolean }
export const CATALOG = raw as Item[];
export const SPECIES = ["cat", "dog"] as const;
export type Species = (typeof SPECIES)[number];
/** The ten pets, from the supplied pictures. Any of them can be adopted. */
export const BREEDS: Record<Species, string[]> = {
  cat: ["cat_tabby", "cat_tuxedo", "cat_calico", "cat_siamese", "cat_grey"],
  dog: ["dog_golden", "dog_corgi", "dog_dalmatian", "dog_collie", "dog_frenchie"],
};
export const PERSONALITIES = ["cheerful", "curious", "calm", "playful", "brave"] as const;
/** Spots in the pet's room. `FIXED_SLOTS` always hold something: a room needs a wall, a floor and a window. */
export const ROOM_SLOTS = ["walls", "boards", "window", "wall", "hang", "storage", "side", "plant", "table", "rug", "bed", "tower", "bowls", "corner", "trail", "toys"] as const;
export const FIXED_SLOTS = ["walls", "boards", "window"];
/** A new pet's room (free). Cats and dogs share one room; a few pieces in the shop are only for one of them (`for`). */
export const DEFAULT_ROOM: Record<string, string> = {
  walls: "flat_wall_cream",
  boards: "flat_floor_oak",
  window: "flat_window",
  wall: "flat_gallery",
  storage: "flat_bookcase",
  side: "flat_armchair_sage",
  plant: "flat_plant_monstera",
  table: "flat_tea_table",
  rug: "flat_rug_cream",
  bed: "flat_bed_cream",
  tower: "flat_post_teal",
  bowls: "flat_bowl_food",
  corner: "flat_toy_basket",
  trail: "flat_trail_pearls",
  toys: "flat_toys_mix",
};
export const FREE_DEFAULTS = [...new Set(Object.values(DEFAULT_ROOM))];

export function item(code: string): Item | undefined { return CATALOG.find((i) => i.code === code); }
/** Priced, and not taken out of the shop for good. Free starter pieces are given to every pet, never sold. */
export const isSold = (i: Item) => !!i.price && !i.retired;
/** Cat things are for cats and dog things are for dogs. */
export const suits = (i: Item, species: string) => !i.for || i.for === species;
/** Effective catalogue with admin overrides (prices, disabled items). */
export async function catalog(): Promise<(Item & { available: boolean })[]> {
  const s = (await getSettings()).shop;
  return CATALOG.map((i) => ({ ...i, price: i.price === null ? null : s.priceOverrides[i.code] ?? i.price, available: isSold(i) && !s.disabled.includes(i.code) }));
}
/** Pets adopted before the ten pictures may have a look (or be an animal) that no longer exists. Their owner picks a new one of the same animal, free. */
export const needsNewLook = (breed: string) => !Object.values(BREEDS).some((b) => b.includes(breed));
export const speciesOf = (breed: string) => breed.split("_")[0] as Species;
export const wearSlot = (i: Item): "outfit" | "hat" | "accessory" | null =>
  i.category === "outfit" || i.category === "hat" || i.category === "accessory" ? (i.category as any) : i.effect?.wear ?? null;
export const roomSlot = (i: Item): string | null => i.effect?.slot ?? null;

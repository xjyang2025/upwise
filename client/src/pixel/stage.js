// The pet room stage: a wide 256×144 pixel room (wall, wainscot, floorboards) that furniture is placed into.
// Furniture from the art library is drawn as PNG sprites; the classic code-drawn decor is cropped out of the
// 160×120 kit room into standalone sprites so both kinds can share one room.
import { DECOR, PX, WALLPAPERS, FLOORINGS } from "./kit.js";

export const STAGE_W = 256, STAGE_H = 144, FLOOR_Y = 97;

/** Wall, wainscot and floorboards for the wide room. */
export function stageBase(night, wallpaper, flooring) {
  const wp = WALLPAPERS[wallpaper] ?? ["#e9e1f6"], fl = FLOORINGS[flooring] ?? [PX.woodL, PX.wood];
  let s = `<rect width="256" height="${FLOOR_Y}" fill="${wp[0]}"/>`;
  s += Array.from({ length: 32 }, (_, i) => `<rect x="${i * 8 + 4}" y="0" width="3" height="78" fill="#fff" opacity="${night ? ".06" : ".26"}"/>`).join("");
  s += `<rect y="78" width="256" height="16" fill="${PX.cream}"/><rect y="78" width="256" height="1" fill="${PX.ink}"/><rect y="79" width="256" height="1" fill="#fff"/>`;
  s += Array.from({ length: 16 }, (_, i) => `<rect x="${i * 16 + 2}" y="82" width="12" height="9" fill="none" stroke="${PX.creamD}" stroke-width="1"/>`).join("");
  s += `<rect y="94" width="256" height="2" fill="${PX.woodD}"/><rect y="96" width="256" height="1" fill="${PX.ink}"/>`;
  s += `<rect y="${FLOOR_Y}" width="256" height="${STAGE_H - FLOOR_Y}" fill="${fl[0]}"/>`;
  s += [97, 106, 115, 124, 133].map((y, r) => `<rect y="${y + 8}" width="256" height="1" fill="${fl[1]}"/>` + Array.from({ length: 7 }, (_, i) => `<rect x="${(i * 41 + r * 23) % 256}" y="${y}" width="1" height="8" fill="${fl[1]}"/>`).join("")).join("");
  s += Array.from({ length: 9 }, (_, i) => `<rect x="${(i * 29 + 7) % 256}" y="${100 + (i * 7) % 40}" width="3" height="1" fill="#fff" opacity=".35"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 144" preserveAspectRatio="none" shape-rendering="crispEdges" class="lq-room" aria-hidden="true">${s}</svg>`;
}

const boxCache = new Map();
/** A classic decor piece as its own sprite: { svg, w, h } cropped to the pixels it draws. */
export function decorSprite(code, night) {
  const draw = DECOR[code];
  if (!draw) return null;
  const body = draw(!!night);
  let box = boxCache.get(code);
  if (!box) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const m of body.matchAll(/<rect x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)) {
      const [x, y, w, h] = m.slice(1).map(Number);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h);
    }
    if (x0 > x1) return null;
    box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    boxCache.set(code, box);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.x} ${box.y} ${box.w} ${box.h}" preserveAspectRatio="none" shape-rendering="crispEdges" class="lq-room" aria-hidden="true">${body}</svg>`;
  return { svg, w: box.w, h: box.h, top: box.y };
}

/** Native pixel sizes of the art-library pieces (for layout before the image loads). */
export const ART_SIZE = {
  alarm_clock: [24, 24], arched_mirror: [32, 48], arched_window: [48, 64], armchair: [40, 40], autumn_wreath: [40, 40], blossom_vase: [32, 40],
  book_shelf_wall: [40, 24], book_stack: [24, 24], cactus: [24, 32], candle: [24, 24], cork_board: [40, 32], cosy_bed: [56, 40], cube_storage: [56, 40],
  desk_chair: [32, 40], dresser: [40, 40], fairy_lights_wall: [72, 20], festive_tree: [40, 56], fireplace: [56, 48], floor_lamp: [24, 56], globe: [24, 32],
  hanging_pothos: [32, 48], loveseat: [56, 36], monstera: [40, 48], mug: [24, 24], plant_shelf_wall: [40, 24], round_rug: [56, 16], round_window: [48, 48],
  shuttered_window: [64, 48], side_table: [32, 32], snow_globe: [24, 24], striped_runner: [72, 16], study_desk: [56, 40], table_lamp: [24, 32],
  tall_bookshelf: [40, 56], toy_basket: [32, 24], tv_stand: [56, 40], wall_clock: [24, 32], wardrobe: [40, 56], window: [56, 56], wooden_chair: [24, 36],
};

/** Where each spot sits: [centre x, bottom y, stacking order]. */
export const ANCHOR = {
  window: [64, 70, 2], wall: [134, 58, 2], shelf: [200, 50, 2], furniture: [222, 126, 3], desk: [64, 126, 4], lamp: [106, 128, 4],
  plant: [20, 130, 6], tabletop: [72, 0, 5], seat: [168, 134, 6], rug: [134, 142, 1], floor: [42, 143, 8],
};
export const PET_ANCHOR = [134, 140, 7];

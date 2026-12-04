// @ts-nocheck
// Upwise pixel kit (owl mascot "Sage", logo, room v2, item icons) — ported from the Upwise prototype.
// Extended with wallpapers, floorings and earned collectibles.
const WALLPAPERS = { wall_lavender: ["#e9e1f6"], wall_mint: ["#d3efe2"], wall_peach: ["#ffe1d0"], wall_night: ["#3a3770"], wall_sakura: ["#fbdde6"] };
const FLOORINGS = { floor_wood: ["#f1cfac", "#e3b48a"], floor_tiles: ["#eef0f6", "#cfd3e4"], floor_grass: ["#cfe8b8", "#a9d08f"], floor_cloud: ["#f4f1ff", "#d9d2f5"] };
/* ===================== Upwise pixel kit =====================
   Small sprites drawn on a grid, outlined in ink and lit from the top left, in the
   cosy pastel pixel style of the references. Used by the pet room, shop, logo and sign-in. */
const PX = {
  ink: "#3b2c40", inkS: "#6e5a70", white: "#ffffff", cream: "#fff8ee", creamD: "#f1e2cf",
  pink: "#f7c3cc", pinkD: "#e79aa8", pinkL: "#fde3e7", rose: "#ee8f9f",
  mint: "#bfe5d3", mintD: "#8fc9ae", sage: "#9fcca9", sageD: "#73a983", leaf: "#7dbb83", leafD: "#5a9867",
  lilac: "#cbbcf3", lilacD: "#a996e3", peri: "#9c86dc", periD: "#7862bf", periL: "#cfc2f5",
  butter: "#ffe08a", butterD: "#f2bf4f", peach: "#ffc2a1", peachD: "#f39d79", sky: "#a9dcf3", skyD: "#7cc1e4",
  wood: "#e3b48a", woodD: "#c58e64", woodL: "#f1cfac", night: "#2f2d63", nightD: "#24224f", gold: "#f4c440",
};
function spr(w, h) { return { w, h, g: Array.from({ length: h }, () => Array(w).fill(null)) }; }
function sP(s, x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < s.w && y < s.h) s.g[y][x] = c; }
function sR(s, x, y, w, h, c) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) sP(s, i, j, c); }
function sE(s, cx, cy, rx, ry, c) { for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx); x++) { const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry; if (dx * dx + dy * dy <= 1) sP(s, x, y, c); } }
function sA(s, ox, oy, art, pal) { art.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== "." && ch !== " ") sP(s, ox + i, oy + j, pal[ch] ?? ch); })); }
/** A lit box: light top edge, shaded right and bottom edges. */
function sB(s, x, y, w, h, base, dark, light) { sR(s, x, y, w, h, base); if (dark) { sR(s, x, y + h - 1, w, 1, dark); sR(s, x + w - 1, y, 1, h, dark); } if (light) { sR(s, x, y, w - 1, 1, light); sR(s, x, y, 1, h - 1, light); } }
/** A 2-pixel shine in the top-left corner of a shape. */
const sH = (s, x, y) => { sP(s, x, y, PX.white); sP(s, x + 1, y, PX.white); sP(s, x, y + 1, PX.white); };
/** Adds a 1-pixel ink outline (the sprite grows by 1 on every side). */
function sOut(s, ink) {
  const o = spr(s.w + 2, s.h + 2), has = (a, b) => a >= 0 && b >= 0 && a < s.w && b < s.h && !!s.g[b][a];
  for (let y = -1; y <= s.h; y++) for (let x = -1; x <= s.w; x++) {
    if (has(x, y)) o.g[y + 1][x + 1] = s.g[y][x];
    else if (has(x - 1, y) || has(x + 1, y) || has(x, y - 1) || has(x, y + 1)) o.g[y + 1][x + 1] = ink || PX.ink;
  }
  return o;
}
/** Sprite to SVG rects (runs of one colour merged). */
function sSvg(s, ox = 0, oy = 0, cls) {
  let r = "";
  for (let y = 0; y < s.h; y++) { let x = 0; while (x < s.w) { const c = s.g[y][x]; if (!c) { x++; continue; } let e = x + 1; while (e < s.w && s.g[y][e] === c) e++; r += `<rect x="${x + ox}" y="${y + oy}" width="${e - x}" height="1" ${c.includes("var(") ? `style="fill:${c}"` : `fill="${c}"`}/>`; x = e; } }
  return cls ? `<g class="${cls}">${r}</g>` : r;
}
/** Draw with fn on a w×h sprite, outline it, and place it so the drawing's (0,0) lands on (x,y). */
const pxItem = (x, y, w, h, fn, cls) => { const s = spr(w, h); fn(s); return sSvg(sOut(s), x - 1, y - 1, cls); };
const flat = (x, y, w, h, fn, cls) => { const s = spr(w, h); fn(s); return sSvg(s, x, y, cls); };
const pxSvg = (vb, body, attrs) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" shape-rendering="crispEdges" ${attrs || 'aria-hidden="true"'}>${body}</svg>`;

// ---------- tiny 3×5 pixel font (capitals, digits, a few signs)
const FONT3 = { A: "010101111101101", B: "110101110101110", C: "011100100100011", D: "110101101101110", E: "111100110100111", F: "111100110100100", G: "011100101101011", H: "101101111101101", I: "111010010010111", K: "101101110101101", L: "100100100100111", M: "101111111101101", N: "110101101101101", O: "010101101101010", P: "110101110100100", R: "110101110101101", S: "011100010001110", T: "111010010010010", U: "101101101101111", V: "101101101101010", W: "101101111111101", Y: "101101010010010", " ": "000000000000000", "!": "010010010000010", "0": "111101101101111", "1": "010110010010111", "2": "110001010100111", "3": "110001010001110", "4": "101101111001001", "5": "111100110001110", "6": "011100111101111", "7": "111001010010010", "8": "111101111101111", "9": "111101111001110", "%": "101001010100101", "'": "010010000000000", ":": "000010000010000", "+": "000010111010000", ".": "000000000000010" };
function sText(s, x, y, txt, c) { let cx = x; for (const ch of String(txt).toUpperCase()) { const f = FONT3[ch] || FONT3[" "]; for (let k = 0; k < 15; k++) if (f[k] === "1") sP(s, cx + (k % 3), y + Math.floor(k / 3), c); cx += 4; } }
const textW = (t) => String(t).length * 4 - 1;

// ---------- Sage, the Upwise owl (mascot and logo). 20 × 22: big head, white face mask, slim body.
const OWL_W = 20, OWL_H = 22, OWL_EYE = [[2, 1], [14, 1]], OWL_EY = 6; // eye ring x, pupil offset inside it; eye row
const OWL_HALF = [
  "oo........", "obo.......", "obbooooooo", "obbbbbbbbb", "obwwwwbbbb", "owwwwwwbbb", "owwwwwwwbb", "owwwwwwwwb",
  "owwwwwwwwb", "owwwwwwwba", "obwwwwwwba", "obbwwwwbbb", ".obbbbbbbb", ".obdcccccc", ".obddccccc", ".obddcmmcc",
  ".obddccccc", "..obdccmmc", "..obdccccc", "...obbcccc", "....oooooo", ".....aa...",
];
const OWL_PAL = { o: PX.ink, b: PX.peri, d: PX.periD, w: "#ffffff", c: PX.cream, m: PX.lilac, a: PX.peachD };
function owlBase() {
  const s = spr(OWL_W, OWL_H);
  OWL_HALF.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== ".") { const c = OWL_PAL[ch]; s.g[y][x] = c; s.g[y][OWL_W - 1 - x] = c; } }));
  sP(s, 6, 3, PX.periL); sP(s, 7, 3, PX.periL); sP(s, 13, 3, PX.periL); // shine on the head
  for (const x of [2, 16]) { sP(s, x, 10, PX.pink); sP(s, x + 1, 10, PX.pink); } // blush
  return s;
}
function owlRings(s, oy) { const y0 = OWL_EY + (oy || 0); for (const [x0] of OWL_EYE) { sR(s, x0 + 1, y0, 2, 1, PX.gold); sR(s, x0, y0 + 1, 4, 2, PX.gold); sR(s, x0 + 1, y0 + 3, 2, 1, PX.gold); } }
function owlEyes(s, pose, look, oy) {
  const dx = Math.max(-1, Math.min(1, look?.[0] || 0)), dy = Math.max(-1, Math.min(1, look?.[1] || 0)), y0 = OWL_EY + (oy || 0);
  for (const [x0, base] of OWL_EYE) {
    if (pose === "blink" || pose === "sleep") { sR(s, x0, y0 + 2, 4, 1, PX.ink); continue; }
    if (pose === "happy") { sP(s, x0, y0 + 2, PX.ink); sR(s, x0 + 1, y0 + 1, 2, 1, PX.ink); sP(s, x0 + 3, y0 + 2, PX.ink); continue; }
    sR(s, x0 + 1, y0, 2, 1, PX.gold); sR(s, x0, y0 + 1, 4, 2, PX.gold); sR(s, x0 + 1, y0 + 3, 2, 1, PX.gold);
    const px0 = x0 + base + dx, py0 = y0 + 1 + Math.max(0, dy);
    sR(s, px0, py0, 2, 2, PX.ink); sP(s, px0, py0, "#ffffff");
    if (pose === "sad") { sR(s, x0, y0 - 1, 4, 1, PX.periD); sP(s, x0 < 10 ? x0 + 3 : x0, y0, PX.periD); }
  }
}
function owlSprite(pose, look) {
  const s = owlBase(); owlEyes(s, pose, look);
  if (pose === "cover" || pose === "peek") {
    const rows = [[2, 4], [1, 6], [1, 7], [1, 7], [2, 5]];
    const wing = (right, from) => rows.forEach(([x, w], j) => { if (j < from) return; for (let i = 0; i < w; i++) { const xx = right ? OWL_W - 1 - (x + i) : x + i, edge = i === 0 || i === w - 1 || j === from || j === rows.length - 1; sP(s, xx, OWL_EY - 1 + j, edge ? PX.ink : j === from + 1 && i < 3 ? PX.peri : PX.periD); } });
    wing(false, 0); wing(true, pose === "peek" ? 3 : 0);
  }
  return s;
}
const owlSvgG = (pose, look, ox, oy, cls) => sSvg(owlSprite(pose, look), ox || 0, oy || 0, cls);

/** The logo mark: Sage with a gold idea-star by one ear, outlined like a sticker. */
function logoMarkSvg(size, label, dark) {
  const s = spr(26, 25), o = owlSprite("idle", [0, -1]);
  for (let y = 0; y < OWL_H; y++) for (let x = 0; x < OWL_W; x++) if (o.g[y][x]) s.g[y + 3][x + 1] = o.g[y][x];
  sA(s, 19, 0, ["...o...", "..ogo..", ".ogggo.", "oggwggo", ".ogggo.", "..ogo..", "...o..."], { o: PX.ink, g: PX.gold, w: "#fff6c8" });
  const out = sOut(s, dark ? "#2a2850" : "#ffffff");
  return pxSvg("0 0 28 27", sSvg(out), `width="${size}" height="${size}" class="shrink-0" ${label ? `role="img" aria-label="Upwise"` : 'aria-hidden="true"'}`);
}
/** A pixel star (used for the i-dot of the wordmark and as an accent). */
const pxStar = (size) => pxSvg("0 0 7 7", sSvg((() => { const s = spr(7, 7); sA(s, 0, 0, ["...o...", "..ogo..", ".ogggo.", "oggwggo", ".ogggo.", "..ogo..", "...o..."], { o: PX.ink, g: PX.gold, w: "#fff6c8" }); return s; })()), `width="${size}" height="${size}" aria-hidden="true"`);

// ===================== the pet's room (160 × 120), redrawn in detailed pixel art =====================
/** Tricks unlocked by bond level (overrides the shared pet module): wave, then a nap on cue. */
const TRICKS = [{ action: "wave", level: 2 }, { action: "sleep", level: 4 }];
const DECOR = {};
const sky2 = (n) => (n ? [PX.night, PX.nightD] : [PX.sky, "#c9ebf8"]);
function paneSky(s, x, y, w, h, n) {
  const [a, b] = sky2(n); sR(s, x, y, w, h, a); sR(s, x, y + Math.floor(h * 0.55), w, h - Math.floor(h * 0.55), n ? PX.nightD : b);
  if (n) { for (let k = 0; k < Math.floor(w * h / 60) + 2; k++) sP(s, x + ((k * 7) % w), y + ((k * 5) % Math.floor(h * 0.6)), k % 3 ? "#fffbe0" : PX.butter); for (let i = 0; i < w; i += 5) { const bh = 3 + ((i * 7) % 6); sR(s, x + i, y + h - bh, 4, bh, "#3d3a78"); if (bh > 4) sP(s, x + i + 1, y + h - bh + 2, PX.butter); } }
  else { sR(s, x + 2, y + 3, 6, 2, PX.white); sR(s, x + 3, y + 2, 3, 1, PX.white); sR(s, x + w - 10, y + 7, 7, 2, PX.white); sR(s, x + w - 8, y + 6, 3, 1, PX.white); for (let i = 0; i < w; i += 6) sR(s, x + i, y + h - 3 - ((i * 3) % 3), 5, 3 + ((i * 3) % 3), PX.leaf); }
}
DECOR.decor_window = (n) => pxItem(14, 12, 46, 52, (s) => {
  sB(s, 0, 0, 46, 48, PX.cream, PX.creamD, PX.white); paneSky(s, 3, 3, 19, 42, n); paneSky(s, 24, 3, 19, 42, n);
  if (!n) { sP(s, 4, 4, PX.white); sP(s, 5, 5, PX.white); sP(s, 25, 4, PX.white); sP(s, 26, 5, PX.white); } else { sE(s, 35, 10, 3, 3, "#fff3c4"); sE(s, 36.4, 9, 2.6, 2.6, PX.night); }
  sB(s, -1, 47, 48, 4, PX.wood, PX.woodD, PX.woodL); sB(s, 6, 41, 6, 6, PX.peach, PX.peachD); sR(s, 7, 37, 1, 4, PX.leafD); sR(s, 9, 36, 2, 5, PX.leaf); sR(s, 5, 38, 2, 2, PX.leaf);
});
DECOR.decor_window_curtains = (n) => DECOR.decor_window(n) + pxItem(9, 8, 56, 56, (s) => {
  sR(s, 0, 0, 56, 2, PX.woodD); sP(s, 0, 0, PX.wood); sP(s, 55, 0, PX.wood);
  for (const x0 of [0, 45]) { sB(s, x0 + 1, 2, 10, 52, PX.pink, PX.pinkD, PX.pinkL); for (const f of [3, 6]) sR(s, x0 + 1 + f, 3, 1, 50, PX.pinkD); sR(s, x0 + 1, 30, 10, 2, PX.rose); }
});
DECOR.decor_window_round = (n) => pxItem(13, 12, 48, 48, (s) => {
  sE(s, 24, 24, 24, 24, PX.cream); sE(s, 24, 24, 21, 21, PX.creamD); const t = spr(42, 42); paneSky(t, 0, 0, 42, 42, n); if (n) { sE(t, 28, 10, 3, 3, "#fff3c4"); sE(t, 29.4, 9, 2.6, 2.6, PX.night); }
  for (let y = 0; y < 42; y++) for (let x = 0; x < 42; x++) { const dx = x + 0.5 - 21, dy = y + 0.5 - 21; if (dx * dx + dy * dy <= 19.5 * 19.5) s.g[y + 3][x + 3] = t.g[y][x]; }
  sR(s, 23, 4, 2, 40, PX.cream); sR(s, 4, 23, 40, 2, PX.cream); sP(s, 9, 12, PX.white); sP(s, 10, 11, PX.white); sP(s, 11, 10, PX.white);
});
// wall
DECOR.decor_frame_heart = () => pxItem(70, 18, 22, 22, (s) => {
  sB(s, 0, 0, 22, 22, PX.wood, PX.woodD, PX.woodL); sR(s, 3, 3, 16, 16, PX.pinkL);
  sA(s, 5, 6, [".rr..rr.", "rhrrrrrr", "rrrrrrrr", "rrrrrrrr", ".rrrrrr.", "..rrrr..", "...rr..."], { r: PX.rose, h: PX.white }); sR(s, 11, 13, 1, 1, PX.pinkD);
});
DECOR.decor_poster_planet = () => pxItem(68, 14, 26, 32, (s) => {
  sR(s, 0, 0, 26, 32, PX.night); for (const [x, y] of [[3, 4], [20, 6], [6, 25], [22, 26], [14, 3], [4, 15]]) sP(s, x, y, "#fffbe0");
  sE(s, 13, 16, 7, 7, PX.peach); sR(s, 9, 13, 5, 2, PX.peachD); sR(s, 12, 19, 6, 1, PX.peachD); sP(s, 9, 11, PX.white); sR(s, 2, 16, 22, 2, PX.butter); sR(s, 6, 15, 2, 1, PX.butter); sR(s, 18, 18, 2, 1, PX.butter);
  sR(s, 10, -1, 6, 3, "#f4e6a8");
});
DECOR.decor_clock = () => pxItem(70, 16, 22, 22, (s) => {
  sB(s, 0, 0, 22, 22, PX.pink, PX.pinkD, PX.pinkL); sR(s, 3, 3, 16, 16, PX.cream); sR(s, 3, 3, 16, 1, PX.white);
  for (const [x, y] of [[10, 4], [17, 10], [10, 17], [4, 10]]) sR(s, x, y, 2, 1, PX.pinkD); sR(s, 10, 6, 2, 5, PX.ink); sR(s, 10, 10, 5, 2, PX.ink); sP(s, 11, 11, PX.rose);
});
DECOR.decor_garland = () => flat(64, 9, 40, 1, (s) => sR(s, 0, 0, 40, 1, PX.inkS)) + [0, 1, 2, 3, 4].map((i) => pxItem(66 + i * 7.6, 10, 6, 7, (s) => { sA(s, 0, 0, ["cccccc", "cccccc", ".cccc.", ".cccc.", "..cc..", "..cc.."], { c: [PX.peach, PX.sky, PX.butter, PX.mint, PX.lilac][i] }); sP(s, 1, 0, PX.white); })).join("");
DECOR.seasonal_wreath = () => pxItem(70, 16, 22, 24, (s) => {
  sE(s, 11, 13, 11, 11, PX.leafD); sE(s, 11, 13, 6, 6, null); for (let a = 0; a < 12; a++) { const x = 11 + Math.cos(a / 12 * 6.28) * 8.5, y = 13 + Math.sin(a / 12 * 6.28) * 8.5; sP(s, x, y, a % 3 ? PX.leaf : PX.rose); }
  sA(s, 7, 0, ["rr...rr", "rrr.rrr", ".rrrrr.", "..rrr..", ".r...r."], { r: PX.rose });
});
// lamps / ceiling
DECOR.decor_lamp_mobile = (n) => flat(100, 0, 1, 16, (s) => sR(s, 0, 0, 1, 16, PX.inkS)) + pxItem(90, 16, 22, 2, (s) => sR(s, 0, 0, 22, 2, PX.wood)) +
  [[92, PX.mint, 3], [100, PX.butter, 6], [108, PX.lilac, 3]].map(([x, c, l]) => flat(x + 1, 18, 1, l, (s) => sR(s, 0, 0, 1, l, PX.inkS)) + pxItem(x - 1, 18 + l, 5, 6, (s) => { sA(s, 0, 0, ["..c..", ".cwc.", "ccccc", ".ccc.", "..c.."], { c, w: PX.white }); sP(s, 2, 5, c); }, n ? "room-twinkle" : "")).join("");
DECOR.decor_lamp_pendant = (n) => (n ? `<ellipse cx="104" cy="26" rx="22" ry="16" fill="${PX.butter}" opacity=".22" class="room-twinkle"/>` : "") + flat(103, 0, 1, 12, (s) => sR(s, 0, 0, 1, 12, PX.inkS)) +
  pxItem(95, 12, 18, 10, (s) => { sA(s, 0, 0, ["......bbbbbb......", "....bbbbbbbbbb....", "...bbbbbbbbbbbb...", "..bbbbbbbbbbbbbb..", ".bbbbbbbbbbbbbbbb.", "bbbbbbbbbbbbbbbbbb", "dddddddddddddddddd"], { b: PX.mint, d: PX.mintD }); sR(s, 4, 3, 3, 1, PX.white); sR(s, 7, 7, 4, 2, n ? "#fff3b0" : PX.butter); });
DECOR.decor_fairy_lights = (n) => `<path d="M62 5 Q85 13 108 6 T156 6" fill="none" stroke="${PX.inkS}" stroke-width=".6"/>` + Array.from({ length: 10 }, (_, i) => { const x = 64 + i * 9.4, y = 6 + Math.round(Math.sin((i / 9) * Math.PI * 2) * 2 + 3); return (n ? `<circle cx="${x + 1.5}" cy="${y + 3}" r="4" fill="${[PX.butter, PX.sky, PX.pink, PX.mint][i % 4]}" opacity=".35" class="room-twinkle"/>` : "") + pxItem(x, y, 3, 4, (s) => { sR(s, 0, 1, 3, 3, [PX.butter, PX.sky, PX.pink, PX.mint][i % 4]); sP(s, 1, 0, PX.inkS); sP(s, 0, 1, PX.white); }, n ? "room-twinkle" : ""); }).join("");
DECOR.seasonal_lanterns = (n) => [96, 113].map((x) => (n ? `<circle cx="${x + 5}" cy="20" r="11" fill="${PX.butter}" opacity=".25" class="room-twinkle"/>` : "") + flat(x + 4, 0, 1, 10, (s) => sR(s, 0, 0, 1, 10, PX.inkS)) + pxItem(x, 10, 10, 15, (s) => { sR(s, 2, 0, 6, 1, PX.butterD); sB(s, 0, 1, 10, 12, PX.rose, "#d4707f", PX.pink); for (const f of [3, 6]) sR(s, f, 2, 1, 10, "#d4707f"); sR(s, 2, 13, 6, 1, PX.butterD); sR(s, 4, 14, 2, 1, PX.butter); })).join("");
// plants (left)
DECOR.decor_plant = () => pxItem(6, 68, 24, 42, (s) => {
  sA(s, 0, 0, [
    "........ll......ll......", ".......llll....lldl.....", "......lldll...llldll....", ".....llldlll.lllldl.....", "......lldlll.llldl..ll..", ".ll....lldlllllll..lldl.",
    "lldll...lllldll...llldll", ".llldl....lldl...lllldl.", "..lllldl..lldl.lllldl...", "....llllllldllllll......", "......llllldllll........", "...ll...lldl...ll.......",
    "..llll..lldl..llll......", ".lldlll.lldl.llldl......", "..llllllldllllll........", "....lllllldlll..........", ".........dd.............", ".........dd............."],
  { l: PX.leaf, d: PX.leafD });
  sB(s, 3, 18, 18, 4, PX.peach, PX.peachD, "#ffd9c4"); sB(s, 5, 22, 14, 14, PX.peach, PX.peachD); sR(s, 5, 26, 14, 2, PX.cream); sR(s, 7, 36, 10, 2, PX.peachD); sH(s, 6, 23);
});
DECOR.decor_cactus = () => pxItem(8, 70, 20, 40, (s) => {
  sA(s, 0, 0, ["........pp..........", ".......pppp.........", "........pp..........", ".......gggg.........", "......gggggg........", "......gwgggg........", "......gggggg....gg..", "......ggggwg...gggg.",
    ".gg...gggggg...gwgg.", "gggg..gggggg...gggg.", "gwgg..ggwggg...gggg.", "gggg..gggggg..ggggg.", "ggggggggggggggggggg.", ".gggggggggwggggggg..", "......gggggg........", "......ggwggg........", "......gggggg........", "......gggggg........", "......gggggg........", "......gggggg........"],
  { p: PX.rose, g: PX.leaf, w: PX.cream });
  for (let y = 4; y < 20; y++) sP(s, 11, y, PX.leafD); sB(s, 1, 20, 18, 4, PX.wood, PX.woodD, PX.woodL); sB(s, 3, 24, 14, 14, PX.wood, PX.woodD); sR(s, 5, 28, 10, 1, PX.woodD); sH(s, 4, 25);
});
DECOR.decor_sunflower = () => pxItem(4, 62, 28, 48, (s) => {
  for (let a = 0; a < 10; a++) { const x = 14 + Math.cos(a / 10 * 6.28) * 8, y = 11 + Math.sin(a / 10 * 6.28) * 8; sE(s, x, y, 4, 4, a % 2 ? PX.cream : PX.white); }
  sE(s, 14, 11, 5.5, 5.5, PX.butter); sE(s, 14, 11, 3.5, 3.5, PX.butterD); sP(s, 12, 8, PX.white); sR(s, 13, 17, 2, 18, PX.leafD); sE(s, 8, 26, 5, 2.5, PX.leaf); sE(s, 20, 23, 5, 2.5, PX.leaf);
  sB(s, 5, 34, 18, 4, PX.sky, PX.skyD, "#d6f0fb"); sB(s, 7, 38, 14, 10, PX.sky, PX.skyD); sH(s, 8, 39);
});
DECOR.seasonal_pumpkins = () => pxItem(4, 92, 30, 20, (s) => {
  sE(s, 9, 12, 9, 7, PX.peachD); for (const x of [5, 9, 13]) sR(s, x, 7, 1, 11, "#e07f57"); sR(s, 8, 3, 2, 3, PX.leafD); sE(s, 11, 5, 2, 1, PX.leaf); sH(s, 3, 9);
  sE(s, 23, 15, 6, 5, PX.butterD); sR(s, 21, 11, 1, 8, "#e0a63b"); sR(s, 25, 11, 1, 8, "#e0a63b"); sR(s, 23, 8, 1, 3, PX.leafD);
});
DECOR.seasonal_tree = (n) => pxItem(6, 66, 26, 46, (s) => {
  sA(s, 0, 0, [".........yy...........", "........yyyy..........", ".........yy...........", ".........gg...........", "........gggg..........", ".......gggggg.........", "......gggrgggg........", ".....gggggggbgg.......", "......gggggggg........", ".....gggyggggggg......",
    "....gggggggggrggg.....", "...ggbggggggggggg.....", "....ggggggggggg.......", "...ggggggrggggggg.....", "..gggggggggggbggggg...", ".gggyggggggggggggggg..", "..ggggggggggggggggg...", ".ggggggrgggggyggggggg.", "gggggggggggggggggggggg"],
  { y: PX.butter, g: PX.leafD, r: PX.rose, b: PX.sky });
  sR(s, 9, 19, 4, 5, PX.woodD); sB(s, 4, 24, 14, 10, PX.rose, "#d4707f", PX.pink); sR(s, 10, 24, 2, 10, PX.butter);
}, n ? "room-twinkle" : "");
// furniture (right)
DECOR.decor_cabinet = () => pxItem(106, 40, 48, 56, (s) => {
  sR(s, 6, 2, 3, 8, PX.mint); sR(s, 9, 0, 3, 10, PX.pink); sR(s, 12, 3, 3, 7, PX.lilac); sR(s, 15, 1, 3, 9, PX.butter); sP(s, 9, 1, PX.white);
  sB(s, 30, 4, 8, 6, PX.cream, PX.creamD, PX.white); sR(s, 32, 6, 2, 2, PX.rose); sE(s, 42, 7, 3, 3, PX.leaf); sR(s, 41, 7, 3, 3, PX.peach);
  sB(s, 0, 10, 48, 3, PX.mintD, "#79b597", PX.mint);
  sB(s, 2, 13, 44, 41, PX.mint, PX.mintD, "#dcf3e8"); for (const y of [16, 28, 40]) { sB(s, 5, y, 38, 10, "#d4efe2", PX.mintD, PX.white); sR(s, 21, y + 4, 6, 2, PX.mintD); }
  sR(s, 4, 54, 3, 2, PX.mintD); sR(s, 41, 54, 3, 2, PX.mintD);
});
DECOR.decor_bed = () => pxItem(104, 52, 52, 42, (s) => {
  sB(s, 0, 0, 5, 42, PX.wood, PX.woodD, PX.woodL); sB(s, 47, 14, 5, 28, PX.wood, PX.woodD, PX.woodL);
  sB(s, 5, 14, 42, 16, PX.cream, PX.creamD, PX.white); sB(s, 6, 8, 14, 8, PX.white, PX.creamD); sR(s, 8, 10, 3, 1, PX.pinkL);
  sB(s, 14, 12, 33, 18, PX.pink, PX.pinkD, PX.pinkL); for (let x = 18; x < 46; x += 6) for (let y = 15; y < 28; y += 6) { sP(s, x, y, PX.white); sP(s, x + 3, y + 3, PX.rose); }
  sB(s, 5, 30, 42, 6, PX.wood, PX.woodD, PX.woodL); sR(s, 6, 36, 3, 6, PX.woodD); sR(s, 43, 36, 3, 6, PX.woodD);
});
DECOR.decor_sofa = () => pxItem(104, 58, 52, 36, (s) => {
  sB(s, 4, 0, 44, 18, PX.cream, PX.creamD, PX.white); sR(s, 25, 2, 1, 15, PX.creamD);
  sB(s, 0, 10, 8, 20, PX.cream, PX.creamD, PX.white); sB(s, 44, 10, 8, 20, PX.cream, PX.creamD, PX.white);
  sB(s, 8, 18, 36, 10, "#fdf0dd", PX.creamD, PX.white); sR(s, 25, 18, 1, 10, PX.creamD);
  sB(s, 10, 8, 11, 10, PX.butter, PX.butterD, "#fff1bf"); sR(s, 14, 12, 3, 2, PX.butterD); sB(s, 31, 8, 11, 10, PX.pink, PX.pinkD, PX.pinkL); sR(s, 35, 12, 3, 2, PX.pinkD);
  sB(s, 2, 28, 48, 4, PX.creamD, "#dcc6ad"); sR(s, 4, 32, 3, 4, PX.woodD); sR(s, 45, 32, 3, 4, PX.woodD);
});
DECOR.decor_bookshelf = () => pxItem(112, 36, 40, 58, (s) => {
  sB(s, 0, 0, 40, 58, PX.wood, PX.woodD, PX.woodL);
  const cols = [PX.sky, PX.pink, PX.butter, PX.mint, PX.lilac, PX.peach, PX.rose, PX.periL];
  [3, 18, 33].forEach((y, r) => { sR(s, 3, y, 34, 13, PX.woodD); let x = 4; for (let k = 0; x < 34; k++) { const w = 2 + ((k + r) % 3 === 0 ? 2 : 1), h = 9 + ((k * 3 + r) % 4), c = cols[(k + r * 3) % cols.length]; if (k === 4 && r === 1) { sB(s, x, y + 13 - 8, 7, 8, PX.peach, PX.peachD); sE(s, x + 3, y + 3, 3, 3, PX.leaf); x += 8; continue; } sB(s, x, y + 13 - h, w, h, c, null, PX.white); sR(s, x, y + 13 - h + 2, w, 1, PX.ink); x += w + 1; } });
  sB(s, 3, 48, 34, 8, "#d8a57c", PX.woodD); sR(s, 18, 51, 4, 2, PX.woodL);
});
// rugs (under the pet)
DECOR.decor_rug = () => pxItem(42, 98, 76, 16, (s) => { sR(s, 0, 0, 76, 16, PX.periL); for (let x = 3; x < 74; x += 8) sR(s, x, 1, 4, 14, PX.lilac); sR(s, 0, 0, 76, 1, "#dfe1fb"); for (const x of [-1, 76]) for (let y = 1; y < 16; y += 2) sP(s, x, y, PX.cream); });
DECOR.decor_rug_round = () => pxItem(42, 96, 76, 18, (s) => { sE(s, 38, 9, 38, 9, PX.mint); sE(s, 38, 9, 30, 7, "#dcf3e8"); sE(s, 38, 9, 20, 4.5, PX.mint); sE(s, 38, 9, 10, 2, PX.pinkL); });
DECOR.decor_rug_star = () => pxItem(42, 98, 76, 16, (s) => {
  sR(s, 0, 0, 76, 16, PX.butter); sR(s, 2, 2, 72, 12, "#fff1bf"); for (let x = 2; x < 74; x += 4) { sP(s, x, 0, PX.cream); sP(s, x, 15, PX.cream); }
  for (const cx of [14, 38, 62]) sA(s, cx - 3, 4, ["...s...", "..sss..", "sssssss", ".sssss.", ".ss.ss."], { s: PX.butterD });
});
// floor items (front right)
DECOR.decor_sign_meow = () => pxItem(122, 98, 32, 14, (s) => { sB(s, 0, 0, 32, 14, PX.peach, PX.peachD, "#ffd9c4"); sR(s, 2, 2, 28, 10, "#ffdcc8"); sText(s, 6, 4, "HELLO", PX.ink); for (let x = 0; x < 32; x += 3) sP(s, x, 13, PX.cream); });
DECOR.decor_cushion = () => pxItem(122, 96, 30, 16, (s) => { sE(s, 15, 9, 15, 7, PX.pink); sE(s, 15, 7, 13, 5, PX.pinkL); sR(s, 14, 4, 3, 1, PX.pinkD); sR(s, 15, 3, 1, 3, PX.pinkD); sR(s, 6, 10, 18, 1, PX.pinkD); sH(s, 6, 5); });
DECOR.decor_toybox = () => pxItem(122, 88, 32, 24, (s) => {
  sE(s, 9, 5, 4, 4, PX.rose); sP(s, 8, 3, PX.white); sR(s, 16, 0, 6, 8, PX.sky); sR(s, 17, 2, 4, 1, PX.white); sR(s, 24, 3, 5, 5, PX.mint);
  sB(s, 0, 7, 32, 17, PX.butter, PX.butterD, "#fff1bf"); sR(s, 0, 7, 32, 3, PX.butterD); sB(s, 11, 14, 10, 5, PX.cream, PX.creamD); sA(s, 14, 15, ["r.r", ".r."], { r: PX.rose });
});
DECOR.seasonal_snowman = () => pxItem(126, 82, 24, 30, (s) => {
  sE(s, 12, 22, 10, 8, PX.white); sE(s, 12, 11, 7, 6.5, PX.white); sR(s, 6, 0, 12, 5, PX.ink); sR(s, 3, 5, 18, 2, PX.ink); sR(s, 6, 3, 12, 1, PX.rose);
  sP(s, 9, 10, PX.ink); sP(s, 15, 10, PX.ink); sR(s, 12, 12, 3, 1, PX.peachD); sR(s, 5, 16, 14, 2, PX.rose); sR(s, 15, 18, 2, 4, PX.rose); sP(s, 12, 21, PX.ink); sP(s, 12, 25, PX.ink);
  sR(s, 4, 19, 1, 1, "#e6ecf7"); sR(s, 6, 25, 12, 1, "#e6ecf7");
});

const ROOM_DEFAULT = { window: "decor_window", wall: "decor_frame_heart", lamp: "decor_lamp_mobile", plant: "decor_plant", furniture: "decor_cabinet", rug: "decor_rug", floor: "decor_sign_meow" };
/** Wall, wainscot and floorboards. The wall colour follows the theme. */
function roomBase(night, wp, fl) {
  let s = `<rect width="160" height="84" fill="${wp ? wp[0] : '#e9e1f6'}"/>` + Array.from({ length: 20 }, (_, i) => `<rect x="${i * 8 + 4}" y="0" width="3" height="66" fill="#ffffff" opacity="${night ? ".07" : ".28"}"/>`).join("");
  s += `<rect y="66" width="160" height="16" fill="${PX.cream}"/><rect y="66" width="160" height="1" fill="${PX.ink}"/><rect y="67" width="160" height="1" fill="${PX.white}"/>` + Array.from({ length: 10 }, (_, i) => `<rect x="${i * 16 + 2}" y="70" width="12" height="9" fill="none" stroke="${PX.creamD}" stroke-width="1"/>`).join("");
  s += `<rect y="82" width="160" height="2" fill="${PX.woodD}"/><rect y="84" width="160" height="1" fill="${PX.ink}"/>`;
  s += `<rect y="85" width="160" height="35" fill="${fl ? fl[0] : PX.woodL}"/>` + [85, 93, 101, 109, 117].map((y, r) => `<rect y="${y + 7}" width="160" height="1" fill="${fl ? fl[1] : PX.wood}"/>` + Array.from({ length: 5 }, (_, i) => `<rect x="${((i * 37 + r * 19) % 160)}" y="${y}" width="1" height="7" fill="${fl ? fl[1] : PX.wood}"/>`).join("")).join("");
  s += Array.from({ length: 6 }, (_, i) => `<rect x="${(i * 29 + 7) % 160}" y="${88 + (i * 7) % 28}" width="3" height="1" fill="#fbe6cf"/>`).join("");
  if (!night) s += `<polygon points="20,64 60,64 112,120 52,120" fill="#fff6d8" opacity=".38"/>`;
  return s;
}
let roomSeqPx = 0;
function renderRoom(room, night = false) {
  const r = { ...ROOM_DEFAULT }; for (const k of Object.keys(ROOM_DEFAULT)) { const v = room?.[k]; if (typeof v === "string" && DECOR[v]) r[k] = v; }
  let s = roomBase(night, WALLPAPERS[room?.wallpaper], FLOORINGS[room?.flooring]);
  for (const k of ["window", "wall", "furniture", "plant", "rug", "floor", "lamp"]) s += DECOR[r[k]](night);
  if (night) s += `<rect width="160" height="120" fill="#231a33" opacity=".32"/>`;
  roomSeqPx++;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120" preserveAspectRatio="xMidYMid slice" shape-rendering="crispEdges" class="lq-room${night ? " is-night" : ""}" aria-hidden="true">${s}</svg>`;
}
const THUMB_BOX_PX = { window: "6 4 62 62", wall: "60 6 42 42", lamp: "84 0 44 34", plant: "0 60 38 54", furniture: "100 34 60 64", rug: "38 86 84 32", floor: "116 80 44 36" };
const decorSlot = (code) => /window/.test(code) ? "window" : /frame|poster|clock|garland|wreath/.test(code) ? "wall" : /lamp|lights|lantern/.test(code) ? "lamp" : /plant|cactus|sunflower|pumpkins|tree/.test(code) ? "plant" : /rug/.test(code) ? "rug" : /sign|cushion|toybox|snowman/.test(code) ? "floor" : "furniture";
function renderDecorThumb(code, size = 92) {
  const draw = DECOR[code]; if (!draw) return null; const slot = decorSlot(code);
  const bg = ["rug", "floor"].includes(slot) ? `<rect x="-10" y="-10" width="180" height="140" fill="${PX.woodL}"/>` : `<rect x="-10" y="-10" width="180" height="140" style="fill:rgb(var(--primary-soft))"/>` + (slot === "plant" || slot === "furniture" ? `<rect y="84" width="160" height="40" fill="${PX.woodL}"/><rect y="84" width="160" height="1" fill="${PX.ink}"/>` : "");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${THUMB_BOX_PX[slot]}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges" aria-hidden="true">${draw(false)}</svg>`;
}

// ---------- small pixel icons for the shop and pet room
const pxIcon = (art, pal, size, cls) => { const s = spr(Math.max(...art.map((r) => r.length)), art.length); sA(s, 0, 0, art, pal); return pxSvg(`0 0 ${s.w} ${s.h}`, sSvg(s), `width="${size}" height="${size}" class="${cls || "shrink-0"}" aria-hidden="true"`); };
const pxCoin = (size) => pxIcon(["..oooo..", ".oyyyyo.", "oywyyyyo", "oyyddyyo", "oyyddyyo", "oyyyyydo", ".oyyyddo", "..oooo.."], { o: PX.ink, y: PX.butter, w: "#fff", d: PX.butterD }, size || 14);
const pxHeart = (size, c) => pxIcon([".oo.oo.", "ohhohho", "ohwhhho", "ohhhhho", ".ohhho.", "..oho..", "...o..."], { o: PX.ink, h: c || PX.rose, w: "#fff" }, size || 14);
const pxGem = (size, c) => pxIcon(["..ooo..", ".ogwgo.", "ogwgggo", "ogggggo", ".ogggo.", "..ogo..", "...o..."], { o: PX.ink, g: c, w: "#fff" }, size || 12);
const pxLock = (size) => pxIcon(["..ooo..", ".o...o.", ".o...o.", "ooooooo", "obbbbbo", "obbobbo", "obbobbo", "ooooooo"], { o: PX.ink, b: PX.butter }, size || 12);
const pxBolt = (size) => pxIcon(["...oo", "..oyo", ".oyo.", "oyyyo", ".oyo.", "oyo..", "oo..."], { o: PX.ink, y: PX.butter }, size || 14);
const pxFish = (size) => pxIcon([".ooooo..o", "obbbbbooo", "obwbbbbbo", "obbbbbooo", ".ooooo..o"], { o: PX.ink, b: PX.sky, w: "#fff" }, size || 14);
const RARITY_C = { common: PX.mint, rare: PX.sky, epic: PX.lilac, legendary: PX.gold };
/** The shop front: striped awning, sign, Sage behind the counter. Fills its box. */
function shopBanner(night) {
  const W2 = 240, H2 = 64;
  let s = `<rect x="-200" y="-40" width="${W2 + 400}" height="${H2 + 80}" style="fill:rgb(var(--primary-soft))"/>` + Array.from({ length: 70 }, (_, i) => `<rect x="${i * 8 - 200}" y="-40" width="3" height="200" fill="#fff" opacity="${night ? ".07" : ".28"}"/>`).join("");
  // awning across the whole width
  s += pxItem(-200, 0, W2 + 400, 13, (q) => { for (let x = 0; x < q.w; x++) { const st = Math.floor(x / 10) % 2; for (let y = 0; y < 10; y++) sP(q, x, y, st ? PX.cream : PX.rose); const r = x % 10; if (r > 1 && r < 9) for (let y = 10; y < 13 - (r === 2 || r === 8 ? 1 : 0); y++) sP(q, x, y, st ? PX.cream : PX.rose); } sR(q, 0, 0, q.w, 1, "#fff"); });
  // shelves left and right with goods
  const shelf = (x0) => pxItem(x0, 22, 58, 3, (q) => sB(q, 0, 0, 58, 3, PX.wood, PX.woodD, PX.woodL)) + pxItem(x0, 44, 58, 3, (q) => sB(q, 0, 0, 58, 3, PX.wood, PX.woodD, PX.woodL));
  s += shelf(-158) + shelf(8) + shelf(174) + shelf(340);
  const goods = [[12, 14, (q) => { sE(q, 3, 4, 3, 3, PX.rose); sP(q, 2, 2, "#fff"); }, 7, 8], [22, 13, (q) => sB(q, 0, 0, 6, 9, PX.sky, PX.skyD, "#fff"), 6, 9], [31, 15, (q) => { sB(q, 0, 2, 8, 5, PX.butter, PX.butterD, "#fff"); sR(q, 2, 0, 4, 2, PX.leaf); }, 8, 7], [43, 12, (q) => { sB(q, 0, 0, 5, 10, PX.lilac, PX.lilacD, "#fff"); sR(q, 1, 3, 3, 1, PX.ink); }, 5, 10], [52, 14, (q) => { sE(q, 4, 4, 4, 4, PX.mint); sR(q, 3, 3, 2, 2, PX.leafD); }, 8, 8],
    [14, 35, (q) => { sB(q, 0, 0, 9, 9, PX.peach, PX.peachD, "#fff"); sR(q, 0, 3, 9, 2, PX.rose); sR(q, 4, 0, 2, 9, PX.rose); }, 9, 9], [28, 37, (q) => { sE(q, 4, 3, 4, 3, PX.pink); sP(q, 2, 2, "#fff"); }, 8, 7], [41, 36, (q) => { sB(q, 0, 0, 12, 8, PX.cream, PX.creamD, "#fff"); sR(q, 2, 2, 8, 1, PX.rose); sR(q, 2, 4, 6, 1, PX.sky); }, 12, 8]];
  for (const off of [-166, 0, 166, 332]) for (const [x, y, f, w, h] of goods) s += pxItem(x + off, y, w, h, f);
  // sign
  s += pxItem(82, 15, 76, 15, (q) => { sB(q, 0, 0, 76, 15, PX.cream, PX.creamD, "#fff"); sText(q, 38 - Math.floor(textW("SAGE'S SHOP") / 2), 5, "SAGE'S SHOP", PX.ink); sP(q, 8, -3, PX.inkS); sP(q, 67, -3, PX.inkS); sP(q, 8, -2, PX.inkS); sP(q, 67, -2, PX.inkS); sP(q, 8, -1, PX.inkS); sP(q, 67, -1, PX.inkS); for (const x of [3, 72]) sP(q, x, 7, PX.rose); });
  // Sage behind the counter
  s += `<g class="sc-owl">${owlSvgG("happy", null, 110, 32)}</g>`;
  s += pxItem(84, 52, 72, 14, (q) => { sB(q, 0, 0, 72, 4, PX.wood, PX.woodD, PX.woodL); sB(q, 2, 4, 68, 10, PX.woodL, PX.wood, "#fff"); for (let x = 8; x < 66; x += 12) sR(q, x, 6, 6, 6, PX.wood); });
  s += pxItem(140, 45, 10, 7, (q) => { sE(q, 5, 4, 5, 3, PX.butter); sE(q, 5, 3, 3, 2, "#fff1bf"); }) + pxItem(91, 46, 7, 6, (q) => { sB(q, 0, 0, 7, 6, PX.pinkL, PX.pinkD); sR(q, 3, 0, 1, 6, PX.rose); });
  if (night) s += `<rect x="-200" y="-40" width="640" height="160" fill="#1d1b45" opacity=".3"/>`;
  return `<svg viewBox="0 0 ${W2} ${H2}" data-core="0 0 ${W2} ${H2}" preserveAspectRatio="xMidYMax slice" shape-rendering="crispEdges" class="h-full w-full" aria-hidden="true">${s}</svg>`;
}
/** Widen (or heighten) a pixel scene's viewBox to fill its box without cropping the core area. */
function pxFit(root) {
  for (const svg of (root || document).querySelectorAll("svg[data-core]")) {
    const [x, y, w, h] = svg.dataset.core.split(" ").map(Number), r = svg.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const a = r.width / r.height;
    if (a >= w / h) { const vw = h * a; svg.setAttribute("viewBox", `${x + w / 2 - vw / 2} ${y} ${vw} ${h}`); } else { const vh = w / a; svg.setAttribute("viewBox", `${x} ${y + h - vh} ${w} ${vh}`); }
  }
}

// ---------- treats and toys as cute outlined stickers (dot eyes, blush), drawn on a 16×16 grid
const FACE = (s, x, y, gap) => { sP(s, x, y, PX.ink); sP(s, x + (gap || 4), y, PX.ink); sP(s, x - 1, y + 1, PX.pink); sP(s, x + (gap || 4) + 1, y + 1, PX.pink); sP(s, x + Math.floor((gap || 4) / 2), y + 1, PX.ink); };
const TREATS = {
  food_carrot: (s) => { sA(s, 5, 0, ["..g.g.", ".ggggg", "..ggg."], { g: PX.leaf }); sA(s, 3, 3, [".oooooooo.", "oooooooooo", "oooooooooo", ".oooooooo.", ".oooooooo.", "..oooooo..", "..oooooo..", "...oooo...", "...oooo...", "....oo...."], { o: PX.peachD }); sP(s, 4, 4, "#ffd3bd"); sP(s, 5, 4, "#ffd3bd"); FACE(s, 6, 6, 3); sR(s, 5, 10, 2, 1, "#e07f57"); sR(s, 9, 9, 2, 1, "#e07f57"); },
  food_fish: (s) => { sA(s, 0, 4, ["...bbbbbbb.....", "..bbbbbbbbb..bb", ".bbbbbbbbbbbbbb", "bbbbbbbbbbbbbb.", ".bbbbbbbbbbbbbb", "..bbbbbbbbb..bb", "...bbbbbbb....."], { b: PX.sky }); sR(s, 3, 8, 8, 2, "#d6f0fb"); sP(s, 3, 6, PX.ink); sP(s, 2, 7, PX.pink); sR(s, 7, 5, 1, 4, PX.skyD); sP(s, 4, 5, "#fff"); },
  food_cookie: (s) => { sE(s, 7.5, 7.5, 7, 7, PX.wood); sE(s, 7.5, 7, 6, 5.5, "#eec49a"); for (const [x, y] of [[4, 4], [10, 5], [3, 9], [11, 10], [7, 12]]) sP(s, x, y, "#7a4b35"); FACE(s, 5, 7, 4); sR(s, 4, 3, 2, 1, "#fff"); },
  food_onigiri: (s) => { sA(s, 1, 1, [".....wwww.....", "....wwwwww....", "...wwwwwwww...", "..wwwwwwwwww..", ".wwwwwwwwwwww.", "wwwwwwwwwwwwww", "wwwwwwwwwwwwww", "wwwwwwwwwwwwww", "wwwnnnnnnnnwww", "wwwnnnnnnnnwww", ".wwnnnnnnnnww."], { w: "#fffdf8", n: "#3f5f4a" }); FACE(s, 6, 6, 3); sP(s, 5, 3, "#e6ecf7"); },
  food_berries: (s) => { sA(s, 6, 0, ["...g", "..g.", ".g..", "g...", "g..."], { g: PX.leafD }); sR(s, 9, 0, 3, 2, PX.leaf); sE(s, 4.5, 9.5, 4, 4, PX.rose); sE(s, 11, 9.5, 4, 4, PX.rose); sP(s, 3, 7, "#fff"); sP(s, 9, 7, "#fff"); FACE(s, 3, 10, 2); FACE(s, 10, 10, 2); },
  food_cake: (s) => { sR(s, 7, 0, 2, 2, PX.rose); sP(s, 7, 0, "#fff"); sA(s, 1, 2, ["..pppppppppp..", ".pppppppppppp.", "pppwppwppwpppp", "cccccccccccccc", "cccccccccccccc", "pppppppppppppp", "cccccccccccccc", "cccccccccccccc", "cccccccccccccc"], { p: PX.pink, w: "#fff", c: "#fff3df" }); FACE(s, 5, 9, 4); sR(s, 0, 11, 16, 2, null); sB(s, 0, 11, 16, 2, PX.lilac, PX.lilacD); },
  toy_ball: (s) => { sE(s, 7.5, 7.5, 7, 7, PX.peri); sR(s, 1, 6, 14, 3, PX.butter); sE(s, 5, 4, 2, 1.5, "#c9ccf7"); FACE(s, 5, 10, 4); },
  toy_yarn: (s) => { sE(s, 7, 7.5, 6.5, 6.5, PX.lilac); for (let i = 0; i < 4; i++) { sR(s, 3 + i, 3 + i * 2, 6, 1, PX.lilacD); } sR(s, 12, 13, 3, 1, PX.lilacD); sP(s, 15, 14, PX.lilacD); FACE(s, 4, 9, 4); sP(s, 4, 3, "#fff"); },
  toy_feather: (s) => { sA(s, 3, 0, [".........ff", "........fff", ".......ffff", "......ffff.", ".....ffff..", "....ffff...", "...ffff....", "..fff......", ".s.........", "s.........."], { f: PX.mint, s: PX.ink }); for (let i = 0; i < 6; i++) sP(s, 12 - i, 1 + i, PX.mintD); sR(s, 0, 10, 2, 1, PX.ink); sR(s, 0, 11, 1, 3, PX.ink); sE(s, 3, 13, 2, 2, PX.rose); },
  toy_plush: (s) => { sE(s, 3, 3, 2.5, 2.5, PX.wood); sE(s, 12, 3, 2.5, 2.5, PX.wood); sE(s, 7.5, 8, 7, 6.5, PX.wood); sE(s, 7.5, 10, 3, 2, PX.woodL); sP(s, 3, 3, PX.pink); sP(s, 12, 3, PX.pink); sP(s, 5, 7, PX.ink); sP(s, 10, 7, PX.ink); sP(s, 7, 9, PX.ink); sP(s, 8, 9, PX.ink); sP(s, 3, 9, PX.pink); sP(s, 12, 9, PX.pink); sR(s, 6, 14, 4, 1, PX.sky); },
  toy_kite: (s) => { sA(s, 2, 0, ["....k....", "...kkk...", "..kkkkk..", ".kkkkkkk.", "kkkkkkkkk", ".kkkkkkk.", "..kkkkk..", "...kkk...", "....k...."], { k: PX.sky }); sR(s, 6, 0, 1, 9, PX.skyD); sR(s, 2, 4, 9, 1, PX.skyD); sP(s, 4, 3, PX.ink); sP(s, 8, 3, PX.ink); sP(s, 3, 5, PX.pink); sP(s, 9, 5, PX.pink); sA(s, 6, 9, ["s....", ".s.r.", "..s..", ".r.s.", "....s"], { s: PX.ink, r: PX.rose }); },
  streak_shield: (s) => { sA(s, 1, 0, ["..bbbbbbbbbb..", ".bbbbbbbbbbbb.", "bbbbbbbbbbbbbb", "bbbbbbbbbbbbbb", "bbbbbbbbbbbbbb", "bbbbbbbbbbbbbb", ".bbbbbbbbbbbb.", ".bbbbbbbbbbbb.", "..bbbbbbbbbb..", "...bbbbbbbb...", "....bbbbbb....", ".....bbbb....."], { b: PX.peri }); sA(s, 6, 2, ["..f.", ".ff.", "ffff", "ffff", ".ff."], { f: PX.peachD }); sP(s, 7, 3, PX.butter); FACE(s, 5, 8, 4); sR(s, 2, 1, 3, 1, "#c9ccf7"); },
};
function renderItemIcon(code, size = 48) {
  const draw = TREATS[code]; if (!draw) return null;
  const s = spr(16, 16); draw(s);
  return pxSvg("0 0 18 18", sSvg(sOut(s)), `width="${size}" height="${size}" aria-hidden="true"`);
}

/* ===================== Upwise prototype — core: helpers, sample data, LMS rules ===================== */

// Earned collectibles (unlocked by achievements, never sold).
DECOR.collect_trophy = () => pxItem(126, 92, 22, 20, (s) => { sA(s, 2, 0, ["gggggggggggggggg", "gggggggggggggggg", ".gggggwggggggg..", "..gggggggggggg..", "...gggggggggg...", ".....gggggg.....", "......gggg......", ".......gg.......", ".......gg.......", ".....dddddd.....", "....dddddddd...."], { g: PX.gold, w: "#fff6c8", d: PX.woodD }); });
DECOR.collect_medal = () => pxItem(72, 14, 18, 26, (s) => { sR(s, 4, 0, 4, 10, PX.peri); sR(s, 10, 0, 4, 10, PX.rose); sE(s, 9, 17, 7, 7, PX.gold); sE(s, 9, 17, 4, 4, PX.butter); sP(s, 9, 17, PX.ink); });
DECOR.collect_star_lamp = (n) => (n ? `<circle cx="104" cy="24" r="16" fill="${PX.butter}" opacity=".3" class="room-twinkle"/>` : "") + flat(103, 0, 1, 12, (s) => sR(s, 0, 0, 1, 12, PX.inkS)) + pxItem(96, 12, 16, 16, (s) => { sA(s, 0, 0, ["......gg......", ".....gggg.....", "....gggggg....", "gggggggggggggg", ".gggggwggggggg", "..gggggggggg..", "...gggggggg...", "..gggg..gggg..", ".ggg......ggg.", "gg..........gg"], { g: PX.gold, w: "#fff6c8" }); });
DECOR.collect_globe = () => pxItem(8, 82, 22, 30, (s) => { sE(s, 10, 9, 9, 9, PX.sky); sR(s, 5, 5, 5, 3, PX.leaf); sR(s, 12, 9, 6, 4, PX.leaf); sR(s, 7, 13, 3, 2, PX.leaf); sR(s, 9, 19, 2, 5, PX.woodD); sR(s, 4, 24, 12, 3, PX.wood); });
const decorSlot2 = (code) => code.startsWith("collect_") ? ({ collect_trophy: "floor", collect_medal: "wall", collect_star_lamp: "lamp", collect_globe: "plant" })[code] : decorSlot(code);
function wallpaperSwatch(code, size = 48) { const c = (WALLPAPERS[code] ?? ["#dfe1fb"])[0]; return pxSvg("0 0 10 10", `<rect width="10" height="10" fill="${c}"/>` + [1, 4, 7].map((x) => `<rect x="${x}" y="0" width="1" height="10" fill="#fff" opacity=".35"/>`).join("") + `<rect x="0" y="0" width="10" height="10" fill="none" stroke="${PX.ink}" stroke-width=".6"/>`, `width="${size}" height="${size}" aria-hidden="true"`); }
function flooringSwatch(code, size = 48) { const c = FLOORINGS[code] ?? ["#f1cfac", "#e3b48a"]; return pxSvg("0 0 10 10", `<rect width="10" height="10" fill="${c[0]}"/>` + [2, 5, 8].map((y) => `<rect x="0" y="${y}" width="10" height="1" fill="${c[1]}"/>`).join("") + `<rect x="0" y="0" width="10" height="10" fill="none" stroke="${PX.ink}" stroke-width=".6"/>`, `width="${size}" height="${size}" aria-hidden="true"`); }
export { PX, renderRoom, renderDecorThumb, renderItemIcon, logoMarkSvg, owlSvgG, owlSprite, sSvg, pxSvg, pxStar, pxCoin, pxHeart, pxGem, pxLock, pxBolt, pxFish, RARITY_C, shopBanner, pxFit, DECOR, decorSlot2 as decorSlot, wallpaperSwatch, flooringSwatch, WALLPAPERS, FLOORINGS, ROOM_DEFAULT };

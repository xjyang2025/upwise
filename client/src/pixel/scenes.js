// @ts-nocheck
/**
 * Upwise scene illustrations: original pixel art drawn in code for this project.
 * Wide banners (garden, classroom, library, study) for page headers, and small vignettes for empty states.
 * Every scene has a day and a night palette. Output is trusted SVG markup (no user content).
 */
const R = (x, y, w, h, c, extra = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"${extra}/>`;
const INK = "#3b2c40";
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
/** A stepped (pixel) ellipse as rects, one per row. */
function blob(cx, cy, rx, ry, c) {
  let s = "";
  for (let y = Math.floor(cy - ry); y < Math.ceil(cy + ry); y++) {
    const dy = (y + 0.5 - cy) / ry; if (Math.abs(dy) > 1) continue;
    const half = Math.round(rx * Math.sqrt(1 - dy * dy));
    if (half > 0) s += R(cx - half, y, half * 2, 1, c);
  }
  return s;
}
const cloud = (x, y, c) => R(x + 3, y, 8, 2, c) + R(x + 1, y + 2, 14, 2, c) + R(x, y + 4, 18, 2, c) + R(x + 12, y + 1, 6, 3, c);
const star = (x, y, c) => R(x, y - 1, 1, 3, c) + R(x - 1, y, 3, 1, c);
const flower = (x, y, petal, center = "#f6d878") => R(x, y, 1, 3, "#5f9a68") + R(x - 1, y - 2, 3, 1, petal) + R(x, y - 3, 1, 3, petal) + R(x, y - 2, 1, 1, center);

const PAL = {
  day: { sky: ["#d7ecf8", "#e2f1f9", "#ecf6fb"], hillB: "#b9d8b9", hillF: "#9cc79e", grass: "#8fbf8f", grassD: "#73a879", fence: "#fff6e6", fenceD: "#e2cfb3",
    wall: "#f7ead8", wallD: "#ecdac2", trim: "#d9b48c", trimD: "#b98d66", floor: "#e7c49c", floorD: "#d3a97c", board: "#4f6f5c", boardD: "#3e5a4a", chalk: "#eef5ec", glass: "#cfe8f7" },
  night: { sky: ["#2b2142", "#33284d", "#3b2f57"], hillB: "#3d4a52", hillF: "#34423f", grass: "#3b5444", grassD: "#2f4638", fence: "#6b5d78", fenceD: "#544863",
    wall: "#3d3150", wallD: "#352a46", trim: "#6e5560", trimD: "#58434d", floor: "#56424f", floorD: "#4a3844", board: "#2f4639", boardD: "#263a2f", chalk: "#c9d6c6", glass: "#3a3361" },
};

function garden(n, w = 240, h = 72) {
  const p = n ? PAL.night : PAL.day, r = rng(7);
  let s = R(0, 0, w, h, p.sky[0]) + R(0, 18, w, 12, p.sky[1]) + R(0, 30, w, 14, p.sky[2]);
  if (n) { for (let i = 0; i < 18; i++) s += star(Math.floor(r() * w), 3 + Math.floor(r() * 30), i % 3 ? "#e9ddff" : "#f6d878"); s += blob(w - 34, 13, 7, 7, "#f7eecb") + blob(w - 31, 11, 6, 6, p.sky[0]); }
  else { s += blob(w - 34, 13, 7, 7, "#fbe39a") + blob(w - 34, 13, 5, 5, "#fff2bf"); s += cloud(22, 8, "#ffffff") + cloud(118, 14, "#ffffff") + cloud(176, 5, "#f6fbff"); }
  for (let i = 0; i < 5; i++) s += blob(i * 60 + 20, h - 14, 40, 18, p.hillB);
  for (let i = 0; i < 6; i++) s += blob(i * 48 + 4, h - 6, 30, 14, p.hillF);
  // fence
  for (let x = 4; x < w; x += 14) s += R(x, h - 26, 4, 14, p.fence) + R(x, h - 26, 4, 1, INK) + R(x - 1, h - 25, 1, 13, INK) + R(x + 4, h - 25, 1, 13, INK) + R(x + 1, h - 22, 2, 1, p.fenceD);
  s += R(0, h - 21, w, 2, p.fence) + R(0, h - 22, w, 1, INK) + R(0, h - 19, w, 1, p.fenceD);
  s += R(0, h - 12, w, 12, p.grass) + R(0, h - 12, w, 1, p.grassD);
  for (let i = 0; i < 40; i++) s += R(Math.floor(r() * w), h - 11 + Math.floor(r() * 10), 2, 1, p.grassD);
  const petals = n ? ["#c7a6e8", "#e8a3b5", "#9fc7e8"] : ["#e8a3b5", "#b9a6e8", "#f5b68c", "#f6d878"];
  for (let i = 0; i < 16; i++) s += flower(6 + Math.floor(r() * (w - 12)), h - 5 - Math.floor(r() * 4), petals[i % petals.length]);
  return s;
}

function classroom(n, w = 240, h = 72) {
  const p = n ? PAL.night : PAL.day;
  let s = R(0, 0, w, h, p.wall) + R(0, h - 22, w, 1, INK) + R(0, h - 21, w, 9, p.wallD) + R(0, h - 12, w, h, p.floor) + R(0, h - 12, w, 1, INK);
  for (let x = 0; x < w; x += 16) s += R(x, h - 12, 1, 12, p.floorD);
  for (let x = 6; x < w; x += 12) s += R(x, 0, 2, h - 22, p.wallD);
  // chalkboard
  const bx = 70, by = 10, bw = 96, bh = 34;
  s += R(bx - 3, by - 3, bw + 6, bh + 6, INK) + R(bx - 2, by - 2, bw + 4, bh + 4, p.trim) + R(bx, by, bw, bh, p.board) + R(bx, by + bh - 3, bw, 3, p.boardD);
  s += R(bx - 4, by + bh + 2, bw + 8, 3, p.trimD) + R(bx + 10, by + bh, 6, 2, "#ffffff") + R(bx + 20, by + bh, 4, 2, "#f6c6d2");
  // chalk: "A+" and a little graph and squiggles
  const c = p.chalk;
  s += R(bx + 8, by + 8, 1, 9, c) + R(bx + 12, by + 8, 1, 9, c) + R(bx + 9, by + 7, 3, 1, c) + R(bx + 9, by + 12, 3, 1, c);
  s += R(bx + 15, by + 11, 5, 1, c) + R(bx + 17, by + 9, 1, 5, c);
  s += R(bx + 28, by + 9, 24, 1, c) + R(bx + 28, by + 14, 18, 1, c) + R(bx + 28, by + 19, 22, 1, c) + R(bx + 8, by + 24, 40, 1, c);
  s += R(bx + 60, by + 6, 1, 22, c) + R(bx + 60, by + 27, 28, 1, c);
  [[63, 24], [67, 21], [71, 22], [75, 17], [79, 14], [83, 9]].forEach(([x, y]) => (s += R(bx + x, by + y, 2, 2, "#f6d878")));
  // clock
  s += blob(40, 18, 8, 8, INK) + blob(40, 18, 7, 7, "#fffaf0") + R(40, 13, 1, 6, INK) + R(40, 18, 4, 1, INK);
  // window right
  const wx = 190, wy = 8;
  s += R(wx - 2, wy - 2, 38, 34, INK) + R(wx - 1, wy - 1, 36, 32, p.trim) + R(wx + 1, wy + 1, 32, 28, p.glass) + R(wx + 16, wy + 1, 2, 28, p.trim) + R(wx + 1, wy + 14, 32, 2, p.trim);
  s += n ? star(wx + 8, wy + 6, "#f6d878") + star(wx + 26, wy + 20, "#e9ddff") : cloud(wx + 2, wy + 4, "#ffffff");
  s += R(wx - 4, wy + 30, 42, 3, p.trimD);
  // pot plant on sill
  s += R(wx + 4, wy + 24, 6, 6, "#f5b68c") + R(wx + 4, wy + 24, 6, 1, INK) + blob(wx + 7, wy + 20, 4, 4, "#8fbf8f");
  // desks
  for (const dx of [12, 176]) s += R(dx, h - 26, 44, 4, p.trim) + R(dx, h - 26, 44, 1, INK) + R(dx + 2, h - 22, 3, 10, p.trimD) + R(dx + 39, h - 22, 3, 10, p.trimD);
  // books & apple on desk
  s += R(18, h - 32, 4, 6, "#b9a6e8") + R(22, h - 33, 4, 7, "#e8a3b5") + R(26, h - 31, 4, 5, "#9fc7e8") + R(18, h - 33, 12, 1, INK);
  s += blob(186, h - 29, 3, 3, "#d9636c") + R(186, h - 33, 1, 2, "#5f9a68");
  // globe on desk
  s += blob(200, h - 31, 4, 4, "#9fc7e8") + R(198, h - 32, 3, 2, "#8fbf8f") + R(199, h - 27, 3, 1, INK);
  return s;
}

function library(n, w = 240, h = 72) {
  const p = n ? PAL.night : PAL.day, r = rng(23);
  let s = R(0, 0, w, h, p.wallD) + R(0, h - 8, w, 8, p.floor) + R(0, h - 8, w, 1, INK);
  const spines = n ? ["#7d6aa8", "#8f5f74", "#4f7a6a", "#5d7496", "#a57a52", "#6e5a86"] : ["#b9a6e8", "#e8a3b5", "#9fc79f", "#9fc7e8", "#f5b68c", "#f6d878", "#c9b3a0"];
  const shelf = (x0, x1) => {
    let t = R(x0 - 2, 2, x1 - x0 + 4, h - 10, p.trimD) + R(x0 - 2, 2, x1 - x0 + 4, 1, INK);
    for (let y = 6; y < h - 12; y += 16) {
      let x = x0;
      while (x < x1 - 3) {
        const bw = 3 + Math.floor(r() * 3), bh = 9 + Math.floor(r() * 5), c = spines[Math.floor(r() * spines.length)];
        if (r() < 0.08) { x += 4; continue; }
        t += R(x, y + 14 - bh, bw, bh, c) + R(x, y + 14 - bh, bw, 1, INK) + R(x + 1, y + 16 - bh, 1, 2, "#ffffff", ' opacity=".5"');
        x += bw + 1;
      }
      t += R(x0 - 2, y + 14, x1 - x0 + 4, 2, p.trim) + R(x0 - 2, y + 16, x1 - x0 + 4, 1, INK);
    }
    return t;
  };
  s += shelf(4, 84) + shelf(156, 236);
  // arched window in the middle
  const cx = 120;
  s += blob(cx, 22, 22, 18, INK) + R(cx - 22, 22, 44, 30, INK) + blob(cx, 22, 20, 16, p.glass) + R(cx - 20, 22, 40, 29, p.glass);
  s += R(cx - 1, 6, 2, 46, INK) + R(cx - 20, 28, 40, 2, INK);
  s += n ? star(cx - 10, 14, "#f6d878") + star(cx + 9, 20, "#e9ddff") + blob(cx + 10, 40, 4, 4, "#f7eecb") : cloud(cx - 14, 12, "#ffffff") + cloud(cx + 2, 34, "#ffffff");
  // reading chair + lamp
  s += R(96, h - 22, 22, 14, "#b9a6e8") + R(96, h - 22, 22, 1, INK) + R(94, h - 26, 4, 18, "#9a84dc") + R(116, h - 26, 4, 18, "#9a84dc") + R(98, h - 14, 18, 2, "#9a84dc");
  s += R(134, h - 36, 2, 28, INK) + R(128, h - 42, 14, 6, n ? "#f6d878" : "#f5b68c") + R(128, h - 42, 14, 1, INK);
  if (n) s += `<polygon points="128,${h - 36} 142,${h - 36} 152,${h - 8} 118,${h - 8}" fill="#f6d878" opacity=".16"/>`;
  s += R(140, h - 14, 10, 6, "#e8a3b5") + R(141, h - 16, 8, 2, "#b9a6e8") + R(140, h - 14, 10, 1, INK);
  return s;
}

function study(n, w = 240, h = 72) {
  const p = n ? PAL.night : PAL.day;
  let s = R(0, 0, w, h, p.wall) + R(0, h - 16, w, 16, p.floor) + R(0, h - 16, w, 1, INK);
  for (let x = 4; x < w; x += 10) s += R(x, 0, 3, h - 16, p.wallD);
  // pinned notes and string lights
  for (let i = 0; i < 12; i++) s += R(8 + i * 20, 6 + (i % 2) * 2, 1, 1, INK) + R(7 + i * 20, 7 + (i % 2) * 2, 3, 3, ["#f6d878", "#e8a3b5", "#b9a6e8", "#9fc7e8"][i % 4]);
  s += R(0, 5, w, 1, p.trimD);
  [[20, 20, "#fff1b8"], [44, 24, "#f9d8e0"], [196, 18, "#e1d8f7"], [218, 26, "#dcefd9"]].forEach(([x, y, c]) => (s += R(x, y, 16, 14, c) + R(x, y, 16, 1, INK) + R(x + 3, y + 5, 10, 1, "#b9a68f") + R(x + 3, y + 8, 7, 1, "#b9a68f") + R(x + 7, y - 1, 2, 2, "#d9636c")));
  // desk
  s += R(70, h - 30, 100, 5, p.trim) + R(70, h - 30, 100, 1, INK) + R(74, h - 25, 4, 9, p.trimD) + R(162, h - 25, 4, 9, p.trimD);
  s += R(80, h - 40, 26, 10, "#fffaf0") + R(80, h - 40, 26, 1, INK) + R(92, h - 40, 1, 10, "#d8c8b3");
  s += R(84, h - 37, 6, 1, "#b9a68f") + R(95, h - 37, 8, 1, "#b9a68f") + R(84, h - 34, 5, 1, "#b9a68f");
  s += R(120, h - 42, 4, 12, "#b9a6e8") + R(124, h - 44, 4, 14, "#e8a3b5") + R(128, h - 40, 4, 10, "#9fc79f") + R(120, h - 44, 12, 1, INK);
  s += R(146, h - 36, 6, 6, "#f5b68c") + R(146, h - 36, 6, 1, INK) + R(152, h - 34, 2, 3, "#f5b68c");
  s += R(160, h - 52, 2, 22, INK) + R(152, h - 56, 14, 6, n ? "#f6d878" : "#9fc7e8") + R(152, h - 56, 14, 1, INK);
  if (n) s += `<polygon points="152,${h - 50} 166,${h - 50} 176,${h - 30} 140,${h - 30}" fill="#f6d878" opacity=".18"/>`;
  return s;
}

/** Stepped (staircase) hill silhouette: a run of flat-topped blocks rising and falling in whole-pixel steps. */
function steps(w, base, heights, stepW, c) {
  let s = "", x = 0, i = 0;
  while (x < w) { const hh = heights[i % heights.length]; s += R(x, base - hh, stepW, hh, c); x += stepW; i++; }
  return s;
}
const tree = (x, y, leaf, leafD, leafL) => R(x - 2, y + 10, 4, 12, "#6b4a3a") + R(x - 2, y + 10, 1, 12, "#4e3428") + blob(x, y + 4, 11, 10, leafD) + blob(x - 1, y + 2, 10, 9, leaf) + blob(x - 4, y - 1, 4, 3, leafL);
function cottage(x, y, n) {
  const wall = n ? "#8a6a8a" : "#c9a27a", wallD = n ? "#6e5470" : "#a9825c", roof = n ? "#a0456a" : "#d4576f", roofD = n ? "#7c3352" : "#a93f56", lit = "#ffd77a";
  let s = R(x, y + 10, 40, 20, wall) + R(x, y + 10, 40, 1, INK) + R(x - 1, y + 10, 1, 20, INK) + R(x + 40, y + 10, 1, 20, INK);
  for (let yy = y + 13; yy < y + 30; yy += 4) s += R(x, yy, 40, 1, wallD);
  for (let i = 0; i < 12; i++) s += R(x - 4 + i, y + 10 - i, 48 - i * 2, 1, i % 3 ? roof : roofD);
  s += R(x - 5, y + 10, 50, 2, roofD) + R(x - 5, y + 12, 50, 1, INK) + R(x + 30, y - 4, 5, 9, "#7d6f86") + R(x + 30, y - 5, 5, 1, INK);
  s += R(x + 6, y + 17, 9, 8, INK) + R(x + 7, y + 18, 7, 6, lit) + R(x + 10, y + 18, 1, 6, INK) + R(x + 7, y + 20, 7, 1, INK);
  s += R(x + 24, y + 16, 9, 14, INK) + R(x + 25, y + 17, 7, 13, n ? "#5b3a58" : "#7a4f3a") + R(x + 30, y + 23, 1, 1, lit);
  if (n) s += `<rect x="${x + 4}" y="${y + 15}" width="13" height="12" fill="${lit}" opacity=".18"/>`;
  return s;
}
/** Dusk valley: banded sky, stars and moon, stepped purple hills, a cottage, a round tree, fence and flowers. */
function dusk(n, w = 240, h = 80, noSky = false) {
  const r = rng(11);
  const sky = n ? ["#120f2e", "#18143a", "#1e1946", "#251e53", "#2c2360", "#34296b", "#3c2e73"] : ["#262260", "#2f2a72", "#3b3282", "#4c3b8e", "#62469a", "#7d52a2", "#9c5ea8", "#bc6dab", "#d784b0"];
  const band = Math.ceil((h - 20) / sky.length);
  let s = noSky ? "" : sky.map((c, i) => R(0, i * band, w, band, c)).join("") + R(0, sky.length * band, w, h, sky[sky.length - 1]);
  if (!noSky) for (let i = 0; i < 34; i++) { const x = Math.floor(r() * w), y = 2 + Math.floor(r() * (h * 0.45)); s += i % 4 === 0 ? star(x, y, i % 8 ? "#f6ecff" : "#ffe7a6") : R(x, y, 1, 1, i % 3 ? "#e8dcff" : "#ffffff"); }
  if (!noSky) s += blob(w - 40, 14, 7, 7, "#fff3c8") + blob(w - 37, 12, 6, 6, sky[1]);
  const backC = n ? "#2a2459" : "#8a5ea6", midC = n ? "#221f4c" : "#5d4a98", frontC = n ? "#2b3d4a" : "#4f7a6a";
  s += steps(w, h - 20, [10, 14, 18, 22, 18, 14, 10, 8, 12, 16, 20, 16, 12], 10, backC);
  s += steps(w, h - 18, [4, 8, 12, 8, 6, 10, 14, 10, 6, 4], 12, midC);
  s += cottage(28, h - 44, n);
  s += tree(w - 70, h - 46, n ? "#3f6a5c" : "#6aa26e", n ? "#2f5248" : "#4f875a", n ? "#4f7d6c" : "#8cc48a");
  s += tree(96, h - 40, n ? "#3a6156" : "#5f9967", n ? "#2a4a40" : "#477c51", n ? "#477565" : "#82bb80");
  s += R(0, h - 18, w, 18, frontC) + R(0, h - 18, w, 2, n ? "#355162" : "#6b9c78");
  const fence = n ? "#8b82b0" : "#f7efe0", fenceD = n ? "#6c6494" : "#d9c8ae";
  for (let x = 2; x < w; x += 12) s += R(x, h - 24, 3, 10, fence) + R(x, h - 24, 3, 1, INK) + R(x - 1, h - 23, 1, 9, INK) + R(x + 3, h - 23, 1, 9, INK);
  s += R(0, h - 20, w, 2, fence) + R(0, h - 21, w, 1, INK) + R(0, h - 18, w, 1, fenceD);
  s += R(0, h - 10, w, 10, n ? "#2e4a3e" : "#5e9a64") + R(0, h - 10, w, 1, n ? "#3b5d4c" : "#79b67a");
  for (let i = 0; i < 46; i++) s += R(Math.floor(r() * w), h - 9 + Math.floor(r() * 8), 2, 1, n ? "#264034" : "#4c8653");
  const petals = ["#f3a6c0", "#c9b2ff", "#ffd77a", "#9fd0ff"];
  for (let i = 0; i < 18; i++) s += flower(4 + Math.floor(r() * (w - 8)), h - 3 - Math.floor(r() * 4), petals[i % 4]);
  return s;
}
/** Cosy night room: wallpaper, a big window on a starry sky, curtains, fairy lights, sofa, lamp glow, plant and rug. */
function room(n, w = 160, h = 100) {
  const r = rng(5);
  const wall = n ? "#3d3478" : "#b9aceb", wallD = n ? "#352d6a" : "#a99ade", trim = n ? "#2a2356" : "#7c6cc4", floor = n ? "#4a3a6a" : "#c79a7c", floorD = n ? "#3e3060" : "#b0846a";
  let s = R(0, 0, w, h, wall);
  for (let x = 4; x < w; x += 10) s += R(x, 0, 2, h - 24, wallD);
  s += R(0, h - 24, w, 24, floor) + R(0, h - 24, w, 1, INK) + R(0, h - 26, w, 2, trim);
  for (let x = 0; x < w; x += 20) s += R(x, h - 23, 1, 23, floorD);
  // window
  const wx = 42, wy = 10, ww = 76, wh = 48;
  s += R(wx - 3, wy - 3, ww + 6, wh + 6, INK) + R(wx - 2, wy - 2, ww + 4, wh + 4, n ? "#5b4d9a" : "#f4eefc");
  const skyC = ["#1a1748", "#211d58", "#2b2468", "#352b74", "#41317e"];
  skyC.forEach((c, i) => (s += R(wx, wy + i * (wh / 5), ww, wh / 5, c)));
  for (let i = 0; i < 16; i++) s += R(wx + 2 + Math.floor(r() * (ww - 4)), wy + 2 + Math.floor(r() * (wh - 16)), 1, 1, i % 3 ? "#efe6ff" : "#ffe7a6");
  s += star(wx + 14, wy + 9, "#fff6d6") + star(wx + 58, wy + 22, "#efe6ff");
  s += blob(wx + 52, wy + 12, 6, 6, "#fff3c8") + blob(wx + 55, wy + 10, 5, 5, skyC[0]);
  s += steps(ww, wy + wh, [6, 9, 12, 9, 7, 10, 13, 10, 7], 9, "#2c2760").replace(/x="(\d+)"/g, (m, x) => `x="${+x + wx}"`);
  s += R(wx + ww / 2 - 1, wy, 2, wh, n ? "#5b4d9a" : "#f4eefc") + R(wx, wy + wh / 2 - 1, ww, 2, n ? "#5b4d9a" : "#f4eefc");
  s += R(wx - 6, wy + wh + 2, ww + 12, 4, trim) + R(wx - 6, wy + wh + 2, ww + 12, 1, INK);
  // curtains
  const cur = n ? "#8f6fc4" : "#e6a3c3", curD = n ? "#7458aa" : "#cc86aa";
  for (const cx of [wx - 12, wx + ww + 2]) { s += R(cx, 4, 10, wh + 6, cur); for (let y = 6; y < wh + 8; y += 6) s += R(cx + 2, y, 2, 4, curD) + R(cx + 6, y + 2, 2, 4, curD); s += R(cx, 4, 10, 1, INK); }
  s += R(wx - 16, 3, ww + 32, 2, INK);
  // fairy lights
  for (let i = 0; i < 14; i++) { const lx = 6 + i * 11, ly = 2 + (i % 2) * 2; s += R(lx, ly + 2, 2, 2, ["#ffd77a", "#f3a6c0", "#9fd0ff", "#c9b2ff"][i % 4]); }
  // plant on sill
  s += R(wx + 4, wy + wh - 4, 8, 6, "#e7a27a") + R(wx + 4, wy + wh - 4, 8, 1, INK) + blob(wx + 8, wy + wh - 8, 6, 5, "#6aa26e") + blob(wx + 6, wy + wh - 10, 3, 3, "#8cc48a");
  // lamp + glow
  s += `<g opacity="${n ? 0.16 : 0.12}">${blob(20, h - 50, 18, 18, "#ffd77a")}</g>` + R(19, h - 46, 2, 20, INK) + R(12, h - 56, 16, 9, "#ffe7a6") + R(12, h - 56, 16, 1, INK) + R(12, h - 48, 16, 1, "#e8c26a") + R(14, h - 27, 12, 2, INK);
  // sofa
  const sofa = n ? "#6e5cc0" : "#8a78d8", sofaD = n ? "#5747a3" : "#6f5ec0", sofaL = n ? "#8676d6" : "#a797ea";
  const sx = 34, sy = h - 40;
  s += R(sx, sy, 92, 18, sofa) + R(sx, sy, 92, 1, INK) + R(sx + 2, sy + 2, 88, 2, sofaL) + R(sx - 6, sy + 8, 10, 18, sofaD) + R(sx + 88, sy + 8, 10, 18, sofaD) + R(sx - 6, sy + 8, 10, 1, INK) + R(sx + 88, sy + 8, 10, 1, INK);
  s += R(sx + 2, sy + 16, 88, 10, sofaD) + R(sx + 2, sy + 16, 88, 1, INK) + R(sx + 2, sy + 26, 88, 1, INK) + R(sx + 4, sy + 27, 3, 3, INK) + R(sx + 85, sy + 27, 3, 3, INK);
  s += R(sx + 8, sy + 6, 14, 11, "#f3a6c0") + R(sx + 8, sy + 6, 14, 1, INK) + R(sx + 70, sy + 6, 14, 11, "#ffd77a") + R(sx + 70, sy + 6, 14, 1, INK);
  // rug
  s += R(30, h - 8, 100, 5, n ? "#8a5a8f" : "#f0c4d6") + R(34, h - 7, 92, 1, n ? "#a274a6" : "#fbe0ea") + R(34, h - 5, 92, 1, n ? "#a274a6" : "#fbe0ea");
  // shelf with books
  s += R(130, 30, 26, 2, trim) + R(132, 22, 4, 8, "#9fd0ff") + R(136, 20, 4, 10, "#f3a6c0") + R(140, 23, 4, 7, "#ffd77a") + R(146, 24, 6, 6, "#e7a27a");
  return s;
}

/** The dusk landscape without its sky, for laying over a CSS dusk gradient. */
const hills = (n, w, h) => dusk(n, w, h, true);
const SCENES = { garden, classroom, library, study, dusk, room, hills };
/** A full-width banner. `fit="slice"` crops to fill the box. */
function sceneSvg(kind, night = false, w = 240, h = 72) {
  const f = SCENES[kind] || garden;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMax slice" shape-rendering="crispEdges" class="lq-room" aria-hidden="true">${f(night, w, h)}</svg>`;
}

/** Small props drawn under/around a pet in empty states. */
function propSvg(kind, night = false) {
  let s = "";
  if (kind === "cushion") s = R(2, 10, 36, 6, "#b9a6e8") + R(2, 10, 36, 1, INK) + R(0, 12, 2, 4, INK) + R(38, 12, 2, 4, INK) + R(2, 16, 36, 1, INK) + R(6, 12, 8, 1, "#e1d8f7");
  else if (kind === "books") s = R(4, 4, 32, 5, "#e8a3b5") + R(6, 9, 30, 5, "#9fc7e8") + R(2, 14, 34, 5, "#b9a6e8") + [4, 9, 14].map((y) => R(2, y, 36, 1, INK)).join("") + R(2, 19, 36, 1, INK);
  else if (kind === "basket") s = R(2, 6, 36, 12, "#d9b48c") + R(2, 6, 36, 1, INK) + R(2, 18, 36, 1, INK) + [8, 12, 16].map((y) => R(4, y, 32, 1, "#b98d66")).join("") + R(0, 4, 40, 3, "#f5b68c") + R(0, 4, 40, 1, INK);
  void night;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20" shape-rendering="crispEdges" aria-hidden="true">${s}</svg>`;
}

export { sceneSvg, propSvg };

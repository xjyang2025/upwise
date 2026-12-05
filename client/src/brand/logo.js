// Upwise logo: three pastel pixel sparkles (from the artwork supplied by the centre).
// Drawn as SVG pixels so it stays crisp at every size; also used to render the app icons.

const ART = [
  "..................o........",
  ".................opo.......",
  ".................owo.......",
  ".................owo.......",
  "................opcco......",
  "................owcpoo.....",
  "..............oowwppcoo....",
  "...........ooommwwwppccooo.",
  "..........ocwpmmppwpcccwwpo",
  "....o......ooopppppcccpooo.",
  "...opo........oopmmccooo...",
  "...oco..........ommco......",
  ".oowccoo........occpo......",
  "owpppmmwo.....o..oco.......",
  ".oocmmoo.....opo.omo.......",
  "...omo.......owo.owo.......",
  "...oco.......owo..o........",
  "....o.......opcco..........",
  "............owcpoo.........",
  "..........oowwppcoo........",
  ".......ooommwwwppccooo.....",
  ".......ocommwwwppcccco.....",
  ".......ooopppppcccpooo.....",
  ".......oooppppmcccpooo.....",
  "..........oopmmccooo.......",
  "............ommco..........",
  "............occpo..........",
  ".............oco...........",
  ".............omo...........",
  ".............owo...........",
  "..............o............",
];
const COL = { o: "#9293e5", c: "#b3f6ff", p: "#f6dcff", m: "#cffeda", w: "#ffffff" };
const AW = ART[0].length, AH = ART.length, S = Math.max(AW, AH);

/** <rect>s for the artwork, merged into horizontal runs, centred in an S×S box. */
function pixels(ox = (S - AW) / 2, oy = (S - AH) / 2) {
  let out = "";
  ART.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      const ch = row[x];
      if (ch === ".") { x++; continue; }
      let n = 1; while (row[x + n] === ch) n++;
      out += `<rect x="${x + ox}" y="${y + oy}" width="${n}" height="1" fill="${COL[ch]}"/>`;
      x += n;
    }
  });
  return out;
}

/** Mark for the interface. */
export function logoMarkSvg(size = 36, label = true) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${size}" height="${size}" shape-rendering="crispEdges" ${label ? 'role="img" aria-label="Upwise"' : 'aria-hidden="true"'}>${pixels()}</svg>`;
}

/** App icon on a soft lavender tile. `maskable` fills the whole square (the platform crops it). */
export function appIconSvg(px, maskable = false) {
  const pad = maskable ? 0.3 : 0.16, box = S / (1 - 2 * pad), o = (box - S) / 2;
  const bg = maskable
    ? `<rect width="${box}" height="${box}" fill="#f4f1ff"/>`
    : `<rect x="${box * 0.04}" y="${box * 0.04}" width="${box * 0.92}" height="${box * 0.92}" rx="${box * 0.22}" fill="#f4f1ff" stroke="#e3defb" stroke-width="${box * 0.012}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box} ${box}" width="${px}" height="${px}"><g>${bg}</g><g shape-rendering="crispEdges">${pixels(o + (S - AW) / 2, o + (S - AH) / 2)}</g></svg>`;
}

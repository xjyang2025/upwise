// The coin: an 8 × 8 pixel picture.
const ROWS = ["..oooo..", ".oyyyyo.", "oywyyyyo", "oyyddyyo", "oyyddyyo", "oyyyyydo", ".oyyyddo", "..oooo.."], FILL = { o: "#3b2c40", y: "#ffe08a", w: "#fff", d: "#f2bf4f" };
const BODY = ROWS.flatMap((r, y) => [...r].map((c, x) => (FILL[c] ? `<rect x="${x}" y="${y}" width="1" height="1" fill="${FILL[c]}"/>` : ""))).join("");
export const pxCoin = (size = 14) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges" width="${size}" height="${size}" class="shrink-0" aria-hidden="true">${BODY}</svg>`;

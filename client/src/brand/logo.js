// Upwise logo: a cute sticker — a chubby "up" arrow with a little face, on a candy-coloured
// squircle with a white sticker edge and a soft drop shadow. Plain SVG; also used to render the app icons.

const ARROW = "M32 13 L48 31 L40 31 L40 48 Q40 51 37 51 L27 51 Q24 51 24 48 L24 31 L16 31 Z";

/** The face sits on the arrow's stem. */
const face = `
  <circle cx="28.5" cy="38" r="1.9" fill="#2b2350"/><circle cx="35.5" cy="38" r="1.9" fill="#2b2350"/>
  <circle cx="29.1" cy="37.4" r=".6" fill="#fff"/><circle cx="36.1" cy="37.4" r=".6" fill="#fff"/>
  <ellipse cx="25.9" cy="41.4" rx="1.8" ry="1.1" fill="#ff8fb8" opacity=".85"/><ellipse cx="38.1" cy="41.4" rx="1.8" ry="1.1" fill="#ff8fb8" opacity=".85"/>
  <path d="M30 41.2 Q32 43.4 34 41.2" fill="none" stroke="#2b2350" stroke-width="1.5" stroke-linecap="round"/>`;

const grad = (id) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b7cf6"/><stop offset=".55" stop-color="#b48cf2"/><stop offset="1" stop-color="#ff9cc7"/></linearGradient>`;

/** Inner artwork (64 × 64 box). `sticker` adds the white edge, tilt and shadow. */
function art(id, sticker) {
  const body = `
    <rect x="6" y="6" width="52" height="52" rx="17" fill="url(#${id})"/>
    <path d="M14 15 Q16 9 23 8" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="3" stroke-linecap="round"/>
    <circle cx="49" cy="15" r="2.2" fill="#fff" opacity=".9"/><circle cx="53.5" cy="21" r="1.2" fill="#fff" opacity=".75"/>
    <path d="${ARROW}" fill="#fff" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>
    ${face}`;
  if (!sticker) return body;
  return `<g transform="rotate(-6 32 32)">
    <rect x="3" y="6" width="58" height="58" rx="20" fill="#2b2350" opacity=".18"/>
    <rect x="2.5" y="2.5" width="59" height="59" rx="20" fill="#fff"/>
    ${body}
  </g>`;
}

let n = 0;
/** Sticker mark for the interface. */
export function logoMarkSvg(size = 36, label = true) {
  const id = `upg${n++}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 66" width="${size}" height="${Math.round(size * 66 / 64)}" ${label ? 'role="img" aria-label="Upwise"' : 'aria-hidden="true"'}><defs>${grad(id)}</defs>${art(id, true)}</svg>`;
}

/** App icon: `maskable` fills the whole square (the platform crops it). */
export function appIconSvg(px, maskable = false) {
  if (maskable) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${px}" height="${px}"><defs>${grad("m")}</defs><rect width="64" height="64" fill="url(#m)"/><g transform="translate(9.6 9.6) scale(.7)"><path d="${ARROW}" fill="#fff" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>${face}</g></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${px}" height="${px}"><defs>${grad("a")}</defs>${art("a", true).replace('rotate(-6 32 32)', 'rotate(-6 32 32) translate(0 -1)')}</svg>`;
}

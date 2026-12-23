// Upwise logo: the U is an owl. Its two arms are the ear tufts and it looks out over the curve.
// Plain shapes with no thin lines, so it still reads at 16 px. Also used to render the app icons (scripts/icons.mjs).

const owl = (body, face) =>
  `<path d="M12 15q20 9 40 0v20a20 20 0 0 1-40 0Z" fill="${face}"/>` +
  `<path d="M6 4.500c5 .8 10 3.300 13.500 7.500V34.500a12.500 12.500 0 0 0 25 0V12C48 7.800 53 5.300 58 4.500v30a26 26 0 0 1-52 0Z" fill="${body}"/>` +
  `<g class="owl-eyes"><circle cx="23.600" cy="26" r="9" fill="#edc36f"/><circle cx="40.400" cy="26" r="9" fill="#edc36f"/><circle cx="25.200" cy="26" r="4.700" fill="#26364a"/><circle cx="38.800" cy="26" r="4.700" fill="#26364a"/><circle cx="26.800" cy="24.300" r="1.500" fill="#fff"/><circle cx="40.400" cy="24.300" r="1.500" fill="#fff"/></g>` +
  `<path d="M27.800 33.500h8.400L32 40.500Z" fill="#dd8f72"/>`;

/** Mark for the interface. The blue follows the theme (`--logo`), so it stays clear at night. */
export function logoMarkSvg(size = 36, label = true) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 2 56 60" width="${size}" height="${size}" ${label ? 'role="img" aria-label="Upwise"' : 'aria-hidden="true"'}>${owl("var(--logo, #4d6c8c)", "#fbf6ec")}</svg>`;
}

/** App icon: the owl in cream on a slate blue tile. `maskable` fills the whole square (the platform crops it). */
export function appIconSvg(px, maskable = false) {
  const k = maskable ? 0.66 : 0.78, o = (64 - 64 * k) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${px}" height="${px}"><rect width="64" height="64" ${maskable ? "" : 'rx="15"'} fill="#4d6c8c"/><g transform="translate(${o} ${o - 0.4}) scale(${k})">${owl("#fffaf0", "#3f5b78")}</g></svg>`;
}

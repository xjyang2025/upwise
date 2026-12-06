/** Upwise design tokens ("Cosy Study" pixel identity). Colours are RGB CSS variables so night mode and alpha both work. */
const c = (v) => `rgb(var(--${v}) / <alpha-value>)`;
const tone = (v) => ({ DEFAULT: c(v), soft: c(`${v}-soft`), ink: c(`${v}-ink`) });
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx,js}"],
  darkMode: ["class", ".night"],
  safelist: [
    { pattern: /^bg-(primary|success|warn|danger|info|lilac|coin|streak|pink|sage|sky|peach|butter)(-soft)?$/ },
    { pattern: /^text-(primary|success|warn|danger|info|lilac|pink|sage|sky|peach|butter)-ink$/ },
  ],
  corePlugins: { container: false },
  theme: {
    extend: {
      colors: {
        canvas: c("canvas"), surface: c("surface"), sunken: c("sunken"), line: c("line"), edge: c("edge"), "edge-strong": c("edge-strong"),
        ink: c("ink"), muted: c("muted"), faint: c("faint"), plum: c("plum"),
        primary: tone("primary"), lilac: tone("lilac"), success: tone("success"), warn: tone("warn"), danger: tone("danger"), info: tone("info"),
        pink: tone("pink"), sage: tone("sage"), sky: tone("sky"), peach: tone("peach"), butter: tone("butter"),
        coin: { DEFAULT: c("coin"), soft: c("butter-soft") }, streak: c("streak"), cream: c("cream"), mint: c("sage"),
      },
      // Desktop windows tall enough for fit-to-screen pages. Shorter windows scroll the page instead of squeezing panels.
      screens: { tall: { raw: "(min-width: 1024px) and (min-height: 500px)" }, short: { raw: "(min-width: 1024px) and (max-height: 819px)" }, squat: { raw: "(min-width: 1024px) and (max-height: 699px)" } },
      fontFamily: {
        display: ['"Fredoka Variable"', "Fredoka", "ui-rounded", "system-ui", "sans-serif"],
        sans: ['"Lexend Variable"', "Lexend", "ui-sans-serif", "system-ui", "sans-serif"],
        pixel: ['"Pixelify Sans"', "ui-monospace", "monospace"],
      },
      borderRadius: { px: "2px", card: "20px" },
      boxShadow: { px: "inset 0 -3px 0 rgb(var(--plum) / .25)", pxsm: "inset 0 -2px 0 rgb(var(--plum) / .2)", soft: "0 10px 30px -18px rgb(var(--plum) / .45)" },
    },
  },
};

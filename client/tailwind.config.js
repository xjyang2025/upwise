/** Upwise design tokens ("Study Grove"). Colours are RGB CSS variables so night mode and alpha both work. */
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
        primary: { ...tone("primary"), on: c("on-primary") }, lilac: tone("lilac"), success: tone("success"), warn: tone("warn"), danger: tone("danger"), info: tone("info"),
        pink: tone("pink"), sage: tone("sage"), sky: tone("sky"), peach: tone("peach"), butter: tone("butter"),
        coin: { DEFAULT: c("coin"), soft: c("butter-soft") }, streak: c("streak"), grove: { DEFAULT: c("grove"), 2: c("grove-2"), ink: c("grove-ink"), muted: c("grove-muted") }, cream: c("cream"), mint: c("sage"),
      },
      fontFamily: {
        display: ['"Nunito Variable"', "Nunito", "ui-rounded", '"PingFang SC"', '"Microsoft YaHei"', "system-ui", "sans-serif"],
        sans: ['"Atkinson Hyperlegible Next Variable"', '"Atkinson Hyperlegible"', "ui-sans-serif", '"PingFang SC"', '"Microsoft YaHei"', "system-ui", "sans-serif"],
      },
      borderRadius: { px: "2px", card: "20px" },
      boxShadow: { soft: "var(--shadow-card)", pop: "var(--shadow-pop)" },
    },
  },
};

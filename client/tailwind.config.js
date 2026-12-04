/** Upwise design tokens (from the prototype): colours are CSS variables so night mode can swap them. */
const c = (v) => `rgb(var(--${v}) / <alpha-value>)`;
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx,js}"],
  darkMode: ["class", ".night"],
  safelist: ["bg-primary", "bg-success", "bg-warn", "bg-danger", "bg-info", "bg-lilac", "bg-coin", "bg-streak", "bg-primary-soft", "bg-success-soft", "bg-warn-soft", "bg-danger-soft", "bg-info-soft", "bg-lilac-soft"],
  theme: {
    extend: {
      colors: {
        canvas: c("canvas"), surface: c("surface"), sunken: c("sunken"), edge: c("edge"), ink: c("ink"), muted: c("muted"), faint: c("faint"),
        primary: { DEFAULT: c("primary"), soft: c("primary-soft"), ink: c("primary-ink") },
        lilac: { DEFAULT: c("lilac"), soft: c("lilac-soft") }, success: { DEFAULT: c("success"), soft: c("success-soft") },
        warn: { DEFAULT: c("warn"), soft: c("warn-soft") }, danger: { DEFAULT: c("danger"), soft: c("danger-soft") },
        info: { DEFAULT: c("info"), soft: c("info-soft") }, coin: c("coin"), streak: c("streak"), plum: c("plum"),
        cream: c("cream"), pink: c("pink"), peach: c("peach"), butter: c("butter"), mint: c("mint"),
      },
      fontFamily: { sans: ["Nunito", "ui-rounded", "system-ui", "sans-serif"], pixel: ["Silkscreen", "ui-monospace", "monospace"] },
      borderRadius: { px: "4px", card: "14px" },
      boxShadow: { px: "0 3px 0 0 rgb(var(--plum) / 0.9)", pxsm: "0 2px 0 0 rgb(var(--plum) / 0.9)", soft: "0 8px 24px -12px rgb(var(--ink) / 0.25)" },
    },
  },
};

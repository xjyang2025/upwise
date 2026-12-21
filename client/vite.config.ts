import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { cpSync } from "node:fs";

/** PDF.js needs these at runtime: Chinese/Japanese character maps, standard fonts and image decoders. */
const pdfAssets = (): Plugin => ({
  name: "pdfjs-assets", apply: "build",
  closeBundle() { for (const d of ["cmaps", "standard_fonts", "wasm"]) cpSync(`node_modules/pdfjs-dist/${d}`, `dist/pdfjs/${d}`, { recursive: true }); },
});

export default defineConfig({
  plugins: [react(), pdfAssets()],
  server: { port: 5173, proxy: { "/api": { target: "http://localhost:4000", changeOrigin: true } } },
  // Bootstrap 5 still uses Sass @import; hide its deprecation notices (they are about Bootstrap, not this app).
  css: { preprocessorOptions: { scss: { api: "modern-compiler", quietDeps: true, silenceDeprecations: ["import", "if-function", "global-builtin", "color-functions", "legacy-js-api"] } } },
  build: { outDir: "dist", sourcemap: false, chunkSizeWarningLimit: 1500 },
});

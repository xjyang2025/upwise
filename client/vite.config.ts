import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { "/api": { target: "http://localhost:4000", changeOrigin: true } } },
  // Bootstrap 5 still uses Sass @import; hide its deprecation notices (they are about Bootstrap, not this app).
  css: { preprocessorOptions: { scss: { api: "modern-compiler", quietDeps: true, silenceDeprecations: ["import", "if-function", "global-builtin", "color-functions", "legacy-js-api"] } } },
  build: { outDir: "dist", sourcemap: false, chunkSizeWarningLimit: 1500 },
});

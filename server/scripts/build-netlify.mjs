// Compiles the server (src/netlify.ts and everything it imports) into one ES module, dist/netlify.mjs, for the
// Netlify Functions in ../netlify/functions. npm packages are not bundled: Netlify ships them as they are.
import { build } from "esbuild";
import fs from "node:fs";

// The SQL migrations are embedded so the functions need no files from src/ at run time.
const dir = new URL("../src/db/migrations/", import.meta.url);
const migrations = Object.fromEntries(fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => [f, fs.readFileSync(new URL(f, dir), "utf8")]));

await build({
  entryPoints: ["src/netlify.ts"],
  outfile: "dist/netlify.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  packages: "external",
  define: { __UPWISE_MIGRATIONS__: JSON.stringify(migrations) },
  logLevel: "info",
});

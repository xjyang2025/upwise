// Renders the app icons from client/src/brand/logo.js. Needs Playwright (installed for the browser tests): node scripts/icons.mjs
import fs from "node:fs";
import { createRequire } from "node:module";
import { appIconSvg } from "../client/src/brand/logo.js";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? "playwright");
const out = new URL("../client/public/", import.meta.url).pathname;
fs.writeFileSync(`${out}favicon.svg`, appIconSvg(64));
const browser = await chromium.launch();
for (const [name, px, maskable] of [["icon-32", 32], ["icon-180", 180, true], ["icon-192", 192], ["icon-512", 512], ["maskable-192", 192, true], ["maskable-512", 512, true]]) {
  const page = await browser.newPage({ viewport: { width: px, height: px } });
  await page.setContent(`<body style="margin:0">${appIconSvg(px, maskable)}`);
  await page.screenshot({ path: `${out}icons/${name}.png`, omitBackground: true });
  await page.close();
}
await browser.close();

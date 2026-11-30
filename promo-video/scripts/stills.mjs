// Renders a handful of frames to out/stills/ with one bundle and one browser: node scripts/stills.mjs 30 180 400
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import { mkdirSync } from "node:fs";
import path from "node:path";

const frames = process.argv.slice(2).map(Number);
const root = path.resolve(import.meta.dirname, "..");
mkdirSync(path.join(root, "out/stills"), { recursive: true });
const serveUrl = await bundle({ entryPoint: path.join(root, "src/index.ts"), publicDir: path.join(root, "public") });
const browser = await openBrowser("chrome");
const composition = await selectComposition({ serveUrl, id: "BreezePromo", puppeteerInstance: browser });
for (const frame of frames) {
  const output = path.join(root, `out/stills/f${String(frame).padStart(4, "0")}.png`);
  await renderStill({ serveUrl, composition, frame, output, puppeteerInstance: browser, scale: 0.5 });
  console.log(output);
}
await browser.close({ silent: true });

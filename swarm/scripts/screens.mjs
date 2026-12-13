// Takes the demo page at 390 and 1280 px (PNG) and fails if the page scrolls sideways. Playwright comes from the environment, not from this package.
// Usage: node scripts/screens.mjs <outDir>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const out = process.argv[2] ?? "screens-out";
const page = new URL("../demo/index.html", import.meta.url).href;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
let bad = 0;
for (const w of [390, 1280]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const errors = [];
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  p.on("pageerror", (e) => errors.push(String(e)));
  await ctx.route("**/*", (r) => (r.request().url().startsWith("file:") ? r.continue() : (errors.push(`blocked ${r.request().url()}`), r.abort())));
  await p.goto(page);
  const sw = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  if (sw[0] > sw[1]) { console.error(`${w}px: sideways scroll ${sw[0]} > ${sw[1]}`); bad++; }
  if (errors.length) { console.error(`${w}px: ${errors.join("; ")}`); bad++; }
  await p.screenshot({ path: join(out, `demo-${w}.png`), fullPage: true });
  console.log(`${w}px ok: scrollWidth ${sw[0]}`);
  await ctx.close();
}
await browser.close();
process.exit(bad ? 1 : 0);

// Builds the demo page: made-up sample entries -> log -> verify -> November 2026 packet (America/Toronto) -> demo/index.html.
// `--check` writes nothing and exits 1 if the committed page differs. Uses only src/index.js.
import { readFileSync, writeFileSync } from "node:fs";
import { append, emptyLog, verify, monthlyPacket, renderHtml } from "../src/index.js";

const here = (f) => new URL(f, import.meta.url);

/** Builds the sample log from demo/sample-inputs.json. */
export function sampleLog() {
  const { project, entries } = JSON.parse(readFileSync(here("sample-inputs.json"), "utf8"));
  return entries.reduce((log, { at, ...input }) => append(log, input, at), emptyLog(project));
}
/** The demo page as a string. */
export function demoHtml() {
  const log = sampleLog();
  const v = verify(log);
  if (!v.ok) throw new Error(`sample log does not verify: ${JSON.stringify(v)}`);
  return renderHtml(monthlyPacket(log, "2026-11", "America/Toronto"));
}

if (import.meta.url === new URL(process.argv[1], "file:").href) {
  const html = demoHtml();
  if (process.argv.includes("--check")) {
    let current = null;
    try { current = readFileSync(here("index.html"), "utf8"); } catch { /* missing page counts as different */ }
    if (current !== html) { console.error("demo/index.html is out of date: run npm run demo"); process.exit(1); }
    console.log("demo/index.html is up to date");
  } else { writeFileSync(here("index.html"), html); console.log("wrote demo/index.html"); }
}

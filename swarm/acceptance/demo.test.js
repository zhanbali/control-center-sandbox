import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const BUILD = new URL("../demo/build.mjs", import.meta.url).pathname;
const PAGE = new URL("../demo/index.html", import.meta.url).pathname;

test("the committed demo page matches the code (--check exits 0)", () => {
  const r = spawnSync(process.execPath, [BUILD, "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
});
test("the demo page shows the seeded gap and the carried-over uncertainty", () => {
  const html = readFileSync(PAGE, "utf8");
  assert.ok(html.includes("No result recorded yet"));
  assert.ok(html.includes("No. 10 has no result yet."));
  assert.ok(html.includes("Recorded earlier"));
  assert.ok(html.includes("Can replanning stay under 50 ms"));
  assert.ok(html.includes("p95 &lt; 50 ms"));
  assert.ok(!html.includes("p95 < 50"));
  assert.ok(html.includes("Fuse encoder &amp; motor-current readings"));
  assert.ok(!/<script|href=|src=/.test(html));
});

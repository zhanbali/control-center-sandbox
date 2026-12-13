import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as lib from "../src/index.js";
import { unc, build } from "./helpers.js";

const BIN = new URL("../bin/sred-log.mjs", import.meta.url).pathname;
const run = (...args) => spawnSync(process.execPath, [BIN, ...args], { encoding: "utf8" });
const dir = () => mkdtempSync(join(tmpdir(), "sred-"));
const fresh = () => { const f = join(dir(), "a.log"); assert.equal(run("init", "--log", f, "--project", "Proj").status, 0); return f; };
const add = (f, ...more) => run("add", "--log", f, "--author", "Ann", "--detail", "Detail text", ...more);

test("init, three adds, verify exit 0; add prints the seq", () => {
  const f = fresh();
  const a = run("add", "--log", f, "--kind", "uncertainty", "--author", "Ann", "--title", "Q", "--detail", "D");
  assert.equal(a.status, 0, a.stderr); assert.equal(a.stdout.trim(), "1");
  assert.equal(run("add", "--log", f, "--kind", "experiment", "--author", "Ann", "--title", "E", "--detail", "D", "--about", "1", "--ref", "r1", "--ref", "r2").stdout.trim(), "2");
  assert.equal(run("add", "--log", f, "--kind", "result", "--author", "Ann", "--detail", "D", "--about", "2", "--outcome", "failed").stdout.trim(), "3");
  const v = run("verify", "--log", f);
  assert.equal(v.status, 0, v.stderr); assert.equal(v.stdout.trim(), "ok 3");
  const log = lib.parse(readFileSync(f, "utf8"));
  assert.deepEqual(log.entries[1].refs, ["r1", "r2"]); assert.equal(log.entries[2].outcome, "failed");
});
test("init refuses an existing file", () => {
  const f = fresh(); const before = readFileSync(f, "utf8");
  assert.equal(run("init", "--log", f, "--project", "X").status, 2);
  assert.equal(readFileSync(f, "utf8"), before);
});
test("add stamps the real time and only adds bytes", () => {
  const f = fresh(); add(f, "--kind", "uncertainty", "--title", "Q");
  const before = readFileSync(f, "utf8"); const t0 = Date.now();
  const r = add(f, "--kind", "uncertainty", "--title", "Q2"); const t1 = Date.now();
  assert.equal(r.status, 0, r.stderr);
  const after = readFileSync(f, "utf8");
  assert.ok(after.startsWith(before)); assert.ok(after.length > before.length);
  const at = Date.parse(lib.parse(after).entries[1].at);
  assert.ok(at >= t0 && at <= t1, `${at} between ${t0} and ${t1}`);
  const unknown = run("add", "--log", f, "--kind", "uncertainty", "--author", "A", "--title", "T", "--detail", "D", "--at", "2020-01-01T00:00:00.000Z");
  assert.equal(unknown.status, 2); assert.equal(readFileSync(f, "utf8"), after);
});
test("a hand-edited file: verify 1, add 1 and file unchanged, export 1 and nothing written", () => {
  const f = fresh(); add(f, "--kind", "uncertainty", "--title", "Q");
  writeFileSync(f, readFileSync(f, "utf8").replace("Detail text", "Detail tExt"));
  const edited = readFileSync(f, "utf8");
  const v = run("verify", "--log", f); assert.equal(v.status, 1); assert.match(v.stderr, /broken at 1/);
  assert.equal(add(f, "--kind", "uncertainty", "--title", "Q2").status, 1);
  assert.equal(readFileSync(f, "utf8"), edited);
  const out = join(dir(), "o.html");
  assert.equal(run("export", "--log", f, "--month", "2026-12", "--tz", "UTC", "--format", "html", "--out", out).status, 1);
  assert.equal(existsSync(out), false);
});
test("a file cut mid-line: verify 1, add 1, nothing repaired", () => {
  const f = fresh(); add(f, "--kind", "uncertainty", "--title", "Q");
  const cut = readFileSync(f, "utf8").slice(0, -15); writeFileSync(f, cut);
  assert.equal(run("verify", "--log", f).status, 1);
  assert.equal(add(f, "--kind", "uncertainty", "--title", "Q2").status, 1);
  assert.equal(readFileSync(f, "utf8"), cut);
  assert.equal(run("verify", "--log", join(dir(), "missing.log")).status, 1);
});
test("clock earlier than the last entry: add exits 2 and changes nothing", () => {
  const f = join(dir(), "f.log");
  writeFileSync(f, lib.serialize(build(lib, [[unc(), "2099-01-01T00:00:00.000Z"]], "Proj")));
  const before = readFileSync(f, "utf8");
  assert.equal(add(f, "--kind", "uncertainty", "--title", "Q").status, 2);
  assert.equal(readFileSync(f, "utf8"), before);
});
test("usage and validation errors exit 2 and leave the file alone", () => {
  const f = fresh(); const before = readFileSync(f, "utf8");
  for (const args of [
    ["add", "--log", f, "--kind", "note", "--author", "A", "--detail", "D"],
    ["add", "--log", f, "--kind", "uncertainty", "--author", "A", "--detail", "D"],
    ["add", "--log", f, "--kind", "experiment", "--author", "A", "--title", "T", "--detail", "D", "--about", "1"],
    ["add", "--log", f, "--kind", "uncertainty", "--author", "A", "--title", "T"],
    ["add", "--kind", "uncertainty", "--author", "A", "--title", "T", "--detail", "D"],
    ["export", "--log", f, "--month", "2026-13", "--tz", "UTC", "--format", "html"],
    ["export", "--log", f, "--month", "2026-11", "--tz", "Not/AZone", "--format", "html"],
    ["export", "--log", f, "--month", "2026-11", "--tz", "UTC", "--format", "pdf"],
    ["frobnicate"], [],
  ]) { const r = run(...args); assert.equal(r.status, 2, args.join(" ")); assert.ok(r.stderr.length > 0); }
  assert.equal(readFileSync(f, "utf8"), before);
});
test("export json equals monthlyPacket; html equals renderHtml of it; --out writes the file", () => {
  const f = join(dir(), "e.log");
  writeFileSync(f, lib.serialize(build(lib, [[unc({ title: "Q <b>" }), "2026-11-02T10:00:00.000Z"]], "Proj")));
  const j = run("export", "--log", f, "--month", "2026-11", "--tz", "America/Toronto", "--format", "json");
  assert.equal(j.status, 0, j.stderr);
  const packet = lib.monthlyPacket(lib.parse(readFileSync(f, "utf8")), "2026-11", "America/Toronto");
  assert.deepEqual(JSON.parse(j.stdout), packet);
  const out = join(dir(), "o.html");
  const h = run("export", "--log", f, "--month", "2026-11", "--tz", "America/Toronto", "--format", "html", "--out", out);
  assert.equal(h.status, 0, h.stderr);
  assert.equal(readFileSync(out, "utf8"), lib.renderHtml(packet));
  assert.equal(run("export", "--log", f, "--month", "2026-11", "--tz", "America/Toronto", "--format", "html").stdout, lib.renderHtml(packet));
});

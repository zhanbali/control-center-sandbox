// Hand-made mutants (stand-in for Stryker): each change is applied to a COPY of swarm/ outside the repository, the hidden
// acceptance tests are run, and the mutant must make them fail ("killed"). Usage: node scripts/mutants.mjs
import { cpSync, rmSync, readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = new URL("../..", import.meta.url).pathname; // repository root (the tests read ../../src/streak.js)
const M = [
  ["verify always ok", "src/log.js", "export function verify(log) {", "export function verify(log) {\n  if (true) return { ok: true, count: Array.isArray(log?.entries) ? log.entries.length : 0 };"],
  ["hash leaves out detail", "src/log.js", "e.kind, e.author, e.title ?? null, e.detail,", "e.kind, e.author, e.title ?? null,"],
  ["hash leaves out at", "src/log.js", "e.seq, e.at, e.prev,", "e.seq, e.prev,"],
  ["hash leaves out the project", "src/log.js", "'sred-log/1', project,", "'sred-log/1',"],
  ["verify has no order check", "src/log.js", "(before && Date.parse(e.at) < Date.parse(before.at))", "false"],
  ["no control-character cleaning", "src/entry.js", /const STRIP = .*\n/, "const STRIP = /(?!)/g;\n"],
  ["cut instead of refuse (detail)", "src/entry.js", "if (n > max) throw new RangeError(`${name} must be at most ${max} characters`);\n  return out;", "if (n > max) return [...out].slice(0, max).join('');\n  return out;"],
  ["title limit 121", "src/entry.js", "title: 120", "title: 121"],
  ["inconclusive dropped", "src/entry.js", "const OUTCOMES = ['worked', 'failed', 'inconclusive'];", "const OUTCOMES = ['worked', 'failed'];"],
  ["UTC month instead of the zone's", "src/packet.js", /(function makeFormatter[\s\S]*?)timeZone,/, "$1timeZone: 'UTC',"],
  ["packet includes entries after the cutoff", "src/packet.js", "if (local.key > monthKey) continue;", ""],
  ["gaps only count in-month children", "src/packet.js", "const all = idx.children.get(rec.entry.seq) || [];\n  if (all.length === 0) gaps.push({ seq: rec.entry.seq, gap: 'no-result' });", "const all = idx.children.get(rec.entry.seq) || [];\n  if (all.filter((r) => r.inMonth).length === 0) gaps.push({ seq: rec.entry.seq, gap: 'no-result' });"],
  ["apostrophe not escaped", "src/render.js", "text.replace(/[&<>\"']/g,", "text.replace(/[&<>\"]/g,"],
  ["ampersand escaped last", "src/render.js", "return text.replace(/[&<>\"']/g, (c) => ESCAPES[c]);", "return text.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\"/g, '&quot;').replace(/'/g, '&#39;').replace(/&/g, '&amp;');"],
  ["add without verify", "bin/sred-log.mjs", "const { log, count } = loadVerified(file);\n  const next", "const log = parse(fs.readFileSync(file, 'utf8')); const count = log.entries.length;\n  const next"],
  ["export of a broken log exits 0", "bin/sred-log.mjs", "const { log } = loadVerified(file);\n  const packet", "const log = parse(fs.readFileSync(file, 'utf8'));\n  const packet"],
  ["parse accepts a missing final newline", "src/log.js", "if (!text.endsWith('\\n')) throw new SyntaxError('missing final newline');\n  const lines = text.slice(0, -1).split('\\n');", "const lines = (text.endsWith('\\n') ? text.slice(0, -1) : text).split('\\n');"],
  ["result may point at an uncertainty", "src/log.js", /function linkAllowed\(kind, targetKind\) \{/, "function linkAllowed(kind, targetKind) {\n  if (kind === 'result' && targetKind === 'uncertainty') return true;"],
];

const work = mkdtempSync(join(tmpdir(), "mut-"));
const results = [];
for (const [name, file, find, rep] of M) {
  rmSync(join(work, "r"), { recursive: true, force: true });
  cpSync(ROOT + "src", join(work, "r/src"), { recursive: true });
  cpSync(ROOT + "swarm", join(work, "r/swarm"), { recursive: true, filter: (s) => !s.includes("node_modules") });
  const p = join(work, "r/swarm", file);
  const before = readFileSync(p, "utf8");
  const after = before.replace(find, rep);
  if (after === before) { results.push([name, "NOT APPLIED"]); continue; }
  writeFileSync(p, after);
  const r = spawnSync(process.execPath, ["--test", "acceptance/"], { cwd: join(work, "r/swarm"), encoding: "utf8", timeout: 120000 });
  results.push([name, r.status === 0 ? "SURVIVED" : "killed"]);
}
rmSync(work, { recursive: true, force: true });
for (const [n, s] of results) console.log(`${s.padEnd(11)} ${n}`);
console.log(`killed ${results.filter((r) => r[1] === "killed").length} of ${results.length}`);

import test from "node:test";
import assert from "node:assert/strict";
import * as lib from "../src/log.js";
import { unc, exp, res, cor, build, three } from "./helpers.js";

const A = "2026-11-02T10:00:00.000Z", B = "2026-11-03T10:00:00.000Z", C = "2026-11-04T10:00:00.000Z";
const HEX = /^[0-9a-f]{64}$/;

test("emptyLog and append return new logs; stored entry shape", () => {
  const e = lib.emptyLog("  Proj \n");
  assert.deepEqual(e, { project: "Proj", entries: [] });
  const l1 = lib.append(e, unc(), A);
  assert.equal(e.entries.length, 0);
  assert.equal(l1.entries.length, 1);
  const s = l1.entries[0];
  assert.equal(s.seq, 1); assert.equal(s.at, A); assert.equal(s.prev, "0".repeat(64)); assert.match(s.hash, HEX);
  assert.equal(s.kind, "uncertainty"); assert.deepEqual(s.refs, []);
  const l2 = lib.append(l1, exp(1), B);
  assert.equal(l2.entries[1].prev, s.hash);
  assert.equal(l1.entries.length, 1);
  assert.throws(() => lib.emptyLog(""), RangeError);
  assert.throws(() => lib.emptyLog("p".repeat(121)), RangeError);
  assert.throws(() => lib.emptyLog(5), TypeError);
});
test("link table: every allowed and refused pair", () => {
  const base = build(lib, [[unc(), A], [exp(1), A], [res(2), A], [cor(3), A]]);
  assert.deepEqual(lib.verify(base), { ok: true, count: 4 });
  const mk = { experiment: exp, result: res, correction: cor };
  const allowed = { experiment: [1], result: [2], correction: [1, 2, 3] };
  for (const kind of ["experiment", "result", "correction"]) for (let about = 1; about <= 4; about++) {
    const fn = () => lib.append(base, mk[kind](about), B);
    if (allowed[kind].includes(about)) assert.doesNotThrow(fn, `${kind}->${about}`);
    else assert.throws(fn, RangeError, `${kind}->${about}`);
  }
  assert.throws(() => lib.append(base, exp(5), B), RangeError, "forward link");
  assert.throws(() => lib.append(base, exp(99), B), RangeError);
  assert.throws(() => lib.append(lib.emptyLog("P"), exp(1), B), RangeError);
});
test("at: equal accepted, earlier refused, non-ISO refused", () => {
  const l = lib.append(lib.emptyLog("P"), unc(), B);
  assert.doesNotThrow(() => lib.append(l, unc(), B));
  assert.throws(() => lib.append(l, unc(), A), RangeError);
  for (const bad of ["2026-11-03", "2026-11-03T10:00:00Z", "2026-11-03T10:00:00.000+00:00", "nope", ""]) assert.throws(() => lib.append(l, unc(), bad), RangeError, bad);
  assert.throws(() => lib.append(l, unc(), 12345), TypeError);
  assert.throws(() => lib.append(l, unc(), new Date()), TypeError);
});
test("serialize/parse round trip, JSON Lines shape, appends only add bytes", () => {
  const l = three(lib);
  const text = lib.serialize(l);
  assert.deepEqual(lib.parse(text), l);
  const lines = text.split("\n");
  assert.equal(lines.pop(), "");
  assert.equal(lines.length, 4);
  assert.deepEqual(JSON.parse(lines[0]), { sredLog: 1, project: "Proj" });
  assert.ok(text.endsWith("\n"));
  const longer = lib.serialize(lib.append(l, cor(3), C));
  assert.ok(longer.startsWith(text));
  assert.ok(longer.length > text.length);
  assert.equal(lib.serialize(lib.emptyLog("P")), '{"sredLog":1,"project":"P"}\n');
});
test("parse refuses bad text", () => {
  const text = lib.serialize(three(lib));
  assert.throws(() => lib.parse(text.slice(0, -1)), SyntaxError);
  assert.throws(() => lib.parse(text.slice(0, text.length - 20)), SyntaxError);
  assert.throws(() => lib.parse(""), SyntaxError);
  assert.throws(() => lib.parse(text + "\n"), SyntaxError);
  assert.throws(() => lib.parse(text.replace("\n", "\n{oops\n")), SyntaxError);
  assert.throws(() => lib.parse('{"sredLog":2,"project":"P"}\n'), RangeError);
  assert.throws(() => lib.parse('{"sredLog":1}\n'), RangeError);
  assert.throws(() => lib.parse('{"sredLog":1,"project":"P","x":1}\n'), RangeError);
  assert.throws(() => lib.parse('[1]\n'), RangeError);
  assert.throws(() => lib.parse(5), TypeError);
});
test("verify: ok on good logs, including empty", () => {
  assert.deepEqual(lib.verify(lib.emptyLog("P")), { ok: true, count: 0 });
  assert.deepEqual(lib.verify(three(lib)), { ok: true, count: 3 });
});
test("every single-character change to a serialized 3-entry log is caught", () => {
  const text = lib.serialize(three(lib));
  const undetected = [];
  for (let i = 0; i < text.length; i++) {
    const swap = text[i] === "~" ? "!" : "~";
    const t = text.slice(0, i) + swap + text.slice(i + 1);
    let caught = false;
    try { caught = lib.verify(lib.parse(t)).ok === false; } catch { caught = true; }
    if (!caught) undetected.push(i);
  }
  assert.deepEqual(undetected, [], `undetected positions: ${undetected.slice(0, 10)}`);
});
test("tampering is caught with the right seq and reason", () => {
  const l = three(lib);
  const edit = structuredClone(l); edit.entries[1].detail = "Changed";
  assert.deepEqual(lib.verify(edit), { ok: false, seq: 2, reason: "hash" });
  const renamed = { ...structuredClone(l), project: "Other" };
  assert.deepEqual(lib.verify(renamed), { ok: false, seq: 1, reason: "hash" });
  const removed = structuredClone(l); removed.entries.splice(1, 1);
  const rv = lib.verify(removed); assert.equal(rv.ok, false); assert.equal(rv.seq, 2); assert.equal(rv.reason, "shape");
  const swapped = structuredClone(l); [swapped.entries[1], swapped.entries[2]] = [swapped.entries[2], swapped.entries[1]];
  const sv = lib.verify(swapped); assert.equal(sv.ok, false); assert.equal(sv.seq, 2); assert.equal(sv.reason, "shape");
  const at = structuredClone(l); at.entries[1].at = "2026-11-03T10:00:00.001Z";
  assert.equal(lib.verify(at).seq, 2);
  const back = structuredClone(l); back.entries[2].at = "2026-11-01T10:00:00.000Z";
  assert.deepEqual(lib.verify(back), { ok: false, seq: 3, reason: "order" });
  const prev = structuredClone(l); prev.entries[2].prev = "f".repeat(64);
  assert.deepEqual(lib.verify(prev), { ok: false, seq: 3, reason: "hash" });
  const link = structuredClone(l); link.entries[2].about = 1;
  assert.deepEqual(lib.verify(link), { ok: false, seq: 3, reason: "link" });
  const extra = structuredClone(l); extra.entries[0].note = "x";
  assert.deepEqual(lib.verify(extra), { ok: false, seq: 1, reason: "shape" });
  const upper = structuredClone(l); upper.entries[0].hash = upper.entries[0].hash.toUpperCase();
  assert.deepEqual(lib.verify(upper), { ok: false, seq: 1, reason: "shape" });
});
test("each stored field is covered by the hash", () => {
  const l = build(lib, [[unc({ refs: ["r1"] }), A], [exp(1, { refs: ["r2"] }), B], [res(2, { outcome: "failed", refs: ["r3"] }), C]]);
  assert.equal(lib.verify(l).ok, true);
  const muts = [[0, "author", "Bob"], [0, "title", "Other"], [0, "detail", "Other"], [0, "refs", ["r9"]], [0, "refs", []], [1, "refs", ["r2", "r2"]], [2, "outcome", "worked"], [2, "outcome", "inconclusive"]];
  for (const [i, f, v] of muts) {
    const x = structuredClone(l); x.entries[i][f] = v;
    const r = lib.verify(x);
    assert.equal(r.ok, false, `${i}.${f}`);
    assert.equal(r.seq, i + 1, `${i}.${f}`);
  }
});
test("verify never throws", () => {
  for (const junk of [null, undefined, 5, "x", [], {}, { project: 1, entries: [] }, { project: "P" }, { project: "P", entries: "x" }, { project: "P", entries: [null] }, { project: "P", entries: [5] }, { project: "P", entries: [{}] }, { project: "P", entries: [[]] }]) {
    let v; assert.doesNotThrow(() => { v = lib.verify(junk); });
    assert.equal(v.ok, false);
    assert.equal(v.reason, "shape");
  }
});
test("removing the newest entry is NOT caught (the stated limit)", () => {
  const l = three(lib); l.entries.pop();
  assert.deepEqual(lib.verify(l), { ok: true, count: 2 });
});

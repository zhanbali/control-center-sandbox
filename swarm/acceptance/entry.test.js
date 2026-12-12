import test from "node:test";
import assert from "node:assert/strict";
import { cleanEntry } from "../src/entry.js";
import { unc, exp, res, cor } from "./helpers.js";

test("each kind is accepted and comes back with refs as an array", () => {
  for (const e of [unc(), exp(1), res(2), cor(3)]) {
    const c = cleanEntry(e);
    assert.deepEqual(c, { ...e, refs: [] });
  }
});
test("every outcome value is accepted, others refused", () => {
  for (const outcome of ["worked", "failed", "inconclusive"]) assert.equal(cleanEntry(res(2, { outcome })).outcome, outcome);
  assert.throws(() => cleanEntry(res(2, { outcome: "maybe" })), RangeError);
  assert.throws(() => cleanEntry(res(2, { outcome: 1 })), TypeError);
});
test("each required field missing is a RangeError", () => {
  const cases = { uncertainty: ["author", "title", "detail"], experiment: ["author", "title", "detail", "about"], result: ["author", "detail", "about", "outcome"], correction: ["author", "detail", "about"] };
  const make = { uncertainty: unc, experiment: exp, result: res, correction: cor };
  for (const [kind, fields] of Object.entries(cases)) for (const f of fields) {
    const x = make[kind](); delete x[f];
    assert.throws(() => cleanEntry(x), RangeError, `${kind} without ${f}`);
  }
});
test("unknown kind and unknown or misplaced keys are RangeError", () => {
  assert.throws(() => cleanEntry({ ...unc(), kind: "note" }), RangeError);
  assert.throws(() => cleanEntry({ ...unc(), extra: 1 }), RangeError);
  assert.throws(() => cleanEntry({ ...unc(), about: 1 }), RangeError);
  assert.throws(() => cleanEntry({ ...res(2), title: "x" }), RangeError);
  assert.throws(() => cleanEntry({ ...exp(1), outcome: "worked" }), RangeError);
  assert.throws(() => cleanEntry({ ...cor(3), title: "x" }), RangeError);
});
test("wrong types are TypeError, bad values RangeError", () => {
  for (const bad of [null, undefined, 5, "x", [], true]) assert.throws(() => cleanEntry(bad), TypeError);
  assert.throws(() => cleanEntry({ ...unc(), kind: 3 }), TypeError);
  assert.throws(() => cleanEntry({ ...unc(), author: 3 }), TypeError);
  assert.throws(() => cleanEntry({ ...unc(), detail: null }), TypeError);
  assert.throws(() => cleanEntry(exp("1")), TypeError);
  for (const a of [0, -1, 1.5, 2 ** 53]) assert.throws(() => cleanEntry(exp(a)), RangeError, String(a));
  assert.throws(() => cleanEntry(unc({ refs: "a" })), TypeError);
  assert.throws(() => cleanEntry(unc({ refs: [1] })), TypeError);
});
test("limits: exactly at the limit accepted, one over refused and never cut", () => {
  const ok = (f, n, kind = unc) => cleanEntry(kind({ [f]: "a".repeat(n) }))[f].length;
  assert.equal(ok("author", 80), 80); assert.equal(ok("title", 120), 120); assert.equal(ok("detail", 2000), 2000);
  assert.throws(() => cleanEntry(unc({ author: "a".repeat(81) })), RangeError);
  assert.throws(() => cleanEntry(unc({ title: "a".repeat(121) })), RangeError);
  assert.throws(() => cleanEntry(unc({ detail: "a".repeat(2001) })), RangeError);
  assert.throws(() => cleanEntry(unc({ author: "" })), RangeError);
  assert.throws(() => cleanEntry(unc({ title: "   " })), RangeError);
  assert.equal(cleanEntry(unc({ refs: ["r".repeat(200)] })).refs[0].length, 200);
  assert.throws(() => cleanEntry(unc({ refs: ["r".repeat(201)] })), RangeError);
  assert.throws(() => cleanEntry(unc({ refs: [""] })), RangeError);
  assert.equal(cleanEntry(unc({ refs: Array(10).fill("r") })).refs.length, 10);
  assert.throws(() => cleanEntry(unc({ refs: Array(11).fill("r") })), RangeError);
});
test("limits count code points, and cleaning happens before the limit", () => {
  assert.equal(Array.from(cleanEntry(unc({ title: "😀".repeat(120) })).title).length, 120);
  assert.throws(() => cleanEntry(unc({ title: "😀".repeat(121) })), RangeError);
  assert.equal(cleanEntry(unc({ title: "a".repeat(120) + "\u0000‮  " })).title.length, 120);
});
test("control and bidi characters are removed; newlines only stay in detail", () => {
  const c = cleanEntry(unc({ author: "A\u0000n\u0007n‮a⁦\u009F\u007F", title: "T\ni\ttle​".replace("​", ""), detail: "l1\r\nl2\rl3\u0001\n\tl4" }));
  assert.equal(c.author, "Anna");
  assert.equal(c.title, "Title");
  assert.equal(c.detail, "l1\nl2\nl3\nl4");
  assert.equal(cleanEntry(unc({ refs: ["a\nb‪c"] })).refs[0], "abc");
});
test("NFC and trim", () => {
  assert.equal(cleanEntry(unc({ author: "  José " })).author, "José");
  assert.equal(cleanEntry(unc({ detail: "\n\n x \n\n" })).detail, "x");
});
test("idempotent and input not mutated", () => {
  const input = unc({ detail: " a\r\nb\u0000 ", refs: [" r "] });
  const copy = structuredClone(input);
  const c = cleanEntry(input);
  assert.deepEqual(input, copy);
  assert.deepEqual(cleanEntry(c), c);
  assert.notEqual(c, input);
  c.refs.push("z"); assert.deepEqual(input, copy);
});

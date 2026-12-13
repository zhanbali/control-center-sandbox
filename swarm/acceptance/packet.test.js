import test from "node:test";
import assert from "node:assert/strict";
import * as lib from "../src/log.js";
import { monthlyPacket } from "../src/packet.js";
import { unc, exp, res, cor, build, localDate } from "./helpers.js";

const ZONES = ["America/Toronto", "America/St_Johns", "UTC"];
const firstMinute = (zone, ym) => { // walks minutes from 15 hours before the month's UTC start until localDate says the month began
  let t = Date.parse(`${ym}-01T00:00:00Z`) - 15 * 3600000;
  while (localDate(new Date(t), zone) < `${ym}-01`) t += 60000;
  return t;
};
const packetFor = (zone, at, month) => monthlyPacket(build(lib, [[unc(), at]]), month, zone);

test("month edges follow the zone, found by walking minutes with localDate", () => {
  for (const zone of ZONES) for (const ym of ["2026-11", "2026-03"]) {
    const start = firstMinute(zone, ym);
    const before = new Date(start - 1).toISOString(), at = new Date(start).toISOString();
    const prev = ym === "2026-11" ? "2026-10" : "2026-02";
    assert.equal(packetFor(zone, at, ym).counts.uncertainty, 1, `${zone} ${at} in ${ym}`);
    assert.equal(packetFor(zone, before, ym).counts.uncertainty, 0, `${zone} ${before} not in ${ym}`);
    assert.equal(packetFor(zone, before, prev).counts.uncertainty, 1, `${zone} ${before} in ${prev}`);
  }
});
test("the same log lands in different months in different zones", () => {
  const log = build(lib, [[unc(), "2026-12-01T03:30:00.000Z"]]);
  assert.equal(monthlyPacket(log, "2026-11", "America/Toronto").counts.uncertainty, 1);
  assert.equal(monthlyPacket(log, "2026-12", "UTC").counts.uncertainty, 1);
  assert.equal(monthlyPacket(log, "2026-12", "America/Toronto").counts.uncertainty, 0);
  assert.equal(monthlyPacket(log, "2026-11", "UTC").counts.uncertainty, 0);
  const p = monthlyPacket(log, "2026-11", "America/Toronto");
  assert.equal(p.uncertainties[0].localDate, "2026-11-30");
  assert.equal(p.timeZone, "America/Toronto"); assert.equal(p.month, "2026-11"); assert.equal(p.project, "Proj");
});
const story = () => build(lib, [
  [unc({ title: "U1" }), "2026-10-20T15:00:00.000Z"],            // 1 Oct
  [exp(1, { title: "E2" }), "2026-10-21T15:00:00.000Z"],         // 2 Oct
  [res(2, { outcome: "failed", detail: "R3" }), "2026-10-22T15:00:00.000Z"], // 3 Oct
  [unc({ title: "U4" }), "2026-11-05T15:00:00.000Z"],            // 4 Nov
  [exp(4, { title: "E5" }), "2026-11-06T15:00:00.000Z"],         // 5 Nov
  [exp(1, { title: "E6" }), "2026-11-07T15:00:00.000Z"],         // 6 Nov: new experiment under an October uncertainty
  [cor(3, { detail: "C7" }), "2026-11-08T15:00:00.000Z"],        // 7 Nov: correction of an October result
  [res(5, { detail: "R8" }), "2026-12-02T15:00:00.000Z"],        // 8 Dec: fills a November gap later
  [unc({ title: "U9" }), "2026-12-03T15:00:00.000Z"],            // 9 Dec
]);
test("shown rule: self, correction or descendant in the month; counts are in-month only", () => {
  const p = monthlyPacket(story(), "2026-11", "UTC");
  assert.deepEqual(p.counts, { uncertainty: 1, experiment: 2, result: 0, correction: 1 });
  assert.deepEqual(p.uncertainties.map((u) => u.seq), [1, 4]);
  const u1 = p.uncertainties[0];
  assert.equal(u1.inMonth, false); assert.equal(u1.title, "U1");
  assert.deepEqual(u1.experiments.map((e) => e.seq), [2, 6]);
  const e2 = u1.experiments[0];
  assert.equal(e2.inMonth, false);
  assert.deepEqual(e2.results.map((r) => r.seq), [3]);
  assert.equal(e2.results[0].inMonth, false);
  assert.equal(e2.results[0].outcome, "failed");
  assert.deepEqual(e2.results[0].corrections.map((c) => [c.seq, c.inMonth, c.detail]), [[7, true, "C7"]]);
  assert.equal(u1.experiments[1].inMonth, true);
  assert.equal(p.uncertainties[1].inMonth, true);
  assert.deepEqual(p.uncertainties[1].experiments.map((e) => e.seq), [5]);
});
test("shown only through a descendant, and unshown nodes are left out", () => {
  const p = monthlyPacket(story(), "2026-10", "UTC");
  assert.deepEqual(p.uncertainties.map((u) => u.seq), [1]);
  assert.deepEqual(p.uncertainties[0].experiments.map((e) => e.seq), [2]);
  // a November correction on an October experiment shows the chain above it; its October result is not shown
  const q = build(lib, [[unc(), "2026-10-01T12:00:00.000Z"], [exp(1), "2026-10-02T12:00:00.000Z"], [res(2), "2026-10-03T12:00:00.000Z"], [unc({ title: "Other" }), "2026-10-04T12:00:00.000Z"], [cor(2), "2026-11-02T12:00:00.000Z"]]);
  const pn = monthlyPacket(q, "2026-11", "UTC");
  assert.deepEqual(pn.uncertainties.map((u) => u.seq), [1]);
  assert.deepEqual(pn.uncertainties[0].experiments[0].corrections.map((c) => c.seq), [5]);
  assert.deepEqual(pn.uncertainties[0].experiments[0].results.map((r) => r.seq), []); // result 3 not in month, nothing under it
});
test("gaps: both kinds, filled later still shown, gone once filled inside the cutoff", () => {
  const p = monthlyPacket(story(), "2026-11", "UTC");
  assert.deepEqual(p.gaps, [{ seq: 5, gap: "no-result" }, { seq: 6, gap: "no-result" }]);
  const dec = monthlyPacket(story(), "2026-12", "UTC");
  assert.deepEqual(dec.uncertainties.map((u) => u.seq), [4, 9]); // experiment 6 has nothing in December, so it is not shown and not a gap
  assert.deepEqual(dec.gaps, [{ seq: 9, gap: "no-experiment" }]);
  assert.ok(!dec.gaps.some((g) => g.seq === 5));
});
test("a gap filled after the cutoff still shows; later entries never change an earlier packet", () => {
  const log = story();
  const nov = monthlyPacket(log, "2026-11", "UTC");
  assert.ok(nov.gaps.some((g) => g.seq === 5 && g.gap === "no-result"));
  const more = lib.append(lib.append(log, res(6), "2027-01-03T10:00:00.000Z"), unc(), "2027-02-03T10:00:00.000Z");
  assert.deepEqual(monthlyPacket(more, "2026-11", "UTC"), nov);
  assert.deepEqual(monthlyPacket(log, "2026-11", "UTC"), nov);
  const none = build(lib, [[unc(), "2026-11-02T10:00:00.000Z"]]);
  assert.deepEqual(monthlyPacket(none, "2026-11", "UTC").gaps, [{ seq: 1, gap: "no-experiment" }]);
});
test("chain, empty month, refs and corrections of every shown node", () => {
  const p = monthlyPacket(story(), "2026-11", "UTC");
  const log = story();
  assert.deepEqual(p.chain, { count: 7, lastSeq: 7, lastHash: log.entries[6].hash });
  const empty = monthlyPacket(story(), "2026-09", "UTC");
  assert.deepEqual(empty.counts, { uncertainty: 0, experiment: 0, result: 0, correction: 0 });
  assert.deepEqual(empty.uncertainties, []); assert.deepEqual(empty.gaps, []);
  assert.deepEqual(empty.chain, { count: 0, lastSeq: 0, lastHash: null });
  const p3 = monthlyPacket(build(lib, [[unc({ refs: ["a", "b"] }), "2026-11-02T10:00:00.000Z"]]), "2026-11", "UTC");
  assert.deepEqual(p3.uncertainties[0].refs, ["a", "b"]);
  assert.equal(p3.uncertainties[0].at, "2026-11-02T10:00:00.000Z");
  assert.deepEqual(p3.uncertainties[0].corrections, []);
  assert.equal(monthlyPacket(lib.emptyLog("P"), "2026-11", "UTC").chain.lastHash, null);
});
test("pure: the log is not changed, the same call gives the same packet", () => {
  const log = story(); const copy = structuredClone(log);
  const a = monthlyPacket(log, "2026-11", "America/Toronto");
  assert.deepEqual(log, copy);
  assert.deepEqual(monthlyPacket(log, "2026-11", "America/Toronto"), a);
});
test("bad month and bad zone", () => {
  const log = story();
  for (const m of ["2026-13", "2026-00", "2026-1", "26-11", "2026-11-01", " 2026-11", ""]) assert.throws(() => monthlyPacket(log, m, "UTC"), RangeError, m);
  assert.throws(() => monthlyPacket(log, 202611, "UTC"), TypeError);
  assert.throws(() => monthlyPacket(log, "2026-11", "Not/AZone"), RangeError);
  assert.throws(() => monthlyPacket(log, "2026-11", ""), RangeError);
  assert.throws(() => monthlyPacket(log, "2026-11"), TypeError);
  assert.throws(() => monthlyPacket(log, "2026-11", 5), TypeError);
});

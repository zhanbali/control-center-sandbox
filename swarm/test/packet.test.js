import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthlyPacket } from '../src/packet.js';

const Z = '0'.repeat(64);
const h = (n) => n.toString(16).padStart(64, 'a');

function mk(seq, at, kind, rest = {}) {
  return { kind, author: 'Ann', detail: `d${seq}`, refs: [], ...rest, seq, at, prev: seq === 1 ? Z : h(seq - 1), hash: h(seq) };
}
const U = (seq, at, extra) => mk(seq, at, 'uncertainty', { title: `t${seq}`, ...extra });
const E = (seq, at, about, extra) => mk(seq, at, 'experiment', { title: `t${seq}`, about, ...extra });
const R = (seq, at, about, outcome = 'worked', extra) => mk(seq, at, 'result', { about, outcome, ...extra });
const C = (seq, at, about, extra) => mk(seq, at, 'correction', { about, ...extra });
const log = (entries) => ({ project: 'Proj', entries });
const TZ = 'America/Toronto';

test('argument types and values', () => {
  const l = log([]);
  assert.throws(() => monthlyPacket(l, 202611, TZ), TypeError);
  assert.throws(() => monthlyPacket(l, '2026-11', undefined), TypeError);
  assert.throws(() => monthlyPacket(l, '2026-11', 5), TypeError);
  for (const m of ['2026-13', '2026-00', '2026-1', '26-11', '2026-11-01', ' 2026-11', '']) {
    assert.throws(() => monthlyPacket(l, m, TZ), RangeError, m);
  }
  for (const z of ['Nowhere/Land', '', '+05:00', '-0400', 'EST5EDT/x']) {
    assert.throws(() => monthlyPacket(l, '2026-11', z), RangeError, z);
  }
  assert.throws(() => monthlyPacket(null, '2026-11', TZ), TypeError);
  assert.throws(() => monthlyPacket({ project: 'p' }, '2026-11', TZ), TypeError);
});

test('empty log gives an empty packet', () => {
  assert.deepEqual(monthlyPacket(log([]), '2026-11', 'UTC'), {
    project: 'Proj', month: '2026-11', timeZone: 'UTC',
    counts: { uncertainty: 0, experiment: 0, result: 0, correction: 0 },
    uncertainties: [], gaps: [], chain: { count: 0, lastSeq: 0, lastHash: null },
  });
});

test('full tree shape, key order and values', () => {
  const l = log([
    U(1, '2026-11-02T15:00:00.000Z', { refs: ['r1'] }),
    E(2, '2026-11-03T15:00:00.000Z', 1),
    R(3, '2026-11-04T15:00:00.000Z', 2, 'failed'),
    C(4, '2026-11-05T15:00:00.000Z', 3),
  ]);
  const p = monthlyPacket(l, '2026-11', TZ);
  assert.deepEqual(Object.keys(p), ['project', 'month', 'timeZone', 'counts', 'uncertainties', 'gaps', 'chain']);
  assert.deepEqual(p.counts, { uncertainty: 1, experiment: 1, result: 1, correction: 1 });
  const u = p.uncertainties[0];
  assert.deepEqual(Object.keys(u), ['seq', 'at', 'localDate', 'inMonth', 'author', 'title', 'detail', 'refs', 'corrections', 'experiments']);
  assert.deepEqual(u.refs, ['r1']);
  const e = u.experiments[0];
  assert.deepEqual(Object.keys(e), ['seq', 'at', 'localDate', 'inMonth', 'author', 'title', 'detail', 'refs', 'corrections', 'results']);
  const r = e.results[0];
  assert.deepEqual(Object.keys(r), ['seq', 'at', 'localDate', 'inMonth', 'author', 'detail', 'refs', 'outcome', 'corrections']);
  assert.equal(r.outcome, 'failed');
  assert.deepEqual(Object.keys(r.corrections[0]), ['seq', 'at', 'localDate', 'inMonth', 'author', 'detail', 'refs']);
  assert.equal(r.corrections[0].localDate, '2026-11-05');
  assert.deepEqual(p.gaps, []);
  assert.deepEqual(p.chain, { count: 4, lastSeq: 4, lastHash: h(4) });
});

test('month edges follow the zone, not UTC', () => {
  const l = log([
    U(1, '2026-11-01T03:59:59.000Z'), // 23:59:59 on 31 Oct (EDT, UTC-4)
    U(2, '2026-11-01T04:00:00.000Z'), // 00:00:00 on 1 Nov
    U(3, '2026-12-01T04:30:00.000Z'), // 23:30 on 30 Nov (EST, UTC-5)
    U(4, '2026-12-01T05:00:00.000Z'), // 00:00 on 1 Dec: after the cutoff
  ]);
  const nov = monthlyPacket(l, '2026-11', TZ);
  assert.deepEqual(nov.uncertainties.map((u) => [u.seq, u.localDate, u.inMonth]), [
    [2, '2026-11-01', true],
    [3, '2026-11-30', true],
  ]);
  assert.equal(nov.counts.uncertainty, 2);
  assert.deepEqual(nov.chain, { count: 3, lastSeq: 3, lastHash: h(3) });
  const oct = monthlyPacket(l, '2026-10', TZ);
  assert.deepEqual(oct.uncertainties.map((u) => u.seq), [1]);
  assert.equal(oct.uncertainties[0].localDate, '2026-10-31');
  assert.equal(monthlyPacket(l, '2026-12', TZ).uncertainties.map((u) => u.seq).join(), '4');
});

test('same instants fall in different months in other zones', () => {
  const l = log([U(1, '2026-11-30T23:30:00.000Z')]);
  assert.equal(monthlyPacket(l, '2026-11', 'UTC').counts.uncertainty, 1);
  assert.equal(monthlyPacket(l, '2026-12', 'Pacific/Auckland').counts.uncertainty, 1);
  assert.equal(monthlyPacket(l, '2026-11', 'Pacific/Auckland').counts.uncertainty, 0);
  assert.equal(monthlyPacket(l, '2026-11', 'Pacific/Auckland').chain.count, 0);
  assert.equal(monthlyPacket(l, '2026-11', 'Pacific/Pago_Pago').counts.uncertainty, 1);
});

test('daylight saving: offset changes are handled by the zone rules', () => {
  // Toronto DST ends 2026-11-01 06:00Z. 2026-11-01T04:30Z is 00:30 EDT on Nov 1.
  const l = log([U(1, '2026-11-01T03:30:00.000Z'), U(2, '2026-11-01T04:30:00.000Z')]);
  const p = monthlyPacket(l, '2026-11', TZ);
  assert.deepEqual(p.uncertainties.map((u) => [u.seq, u.localDate]), [[2, '2026-11-01']]);
  // March: DST starts 2026-03-08 07:00Z
  const m = log([U(1, '2026-03-01T04:59:00.000Z'), U(2, '2026-03-01T05:00:00.000Z')]);
  assert.deepEqual(monthlyPacket(m, '2026-03', TZ).uncertainties.map((u) => u.seq), [2]);
});

test('machine zone is never used', () => {
  const l = log([U(1, '2026-12-01T04:30:00.000Z')]);
  const saved = process.env.TZ;
  try {
    for (const tz of ['Asia/Tokyo', 'America/Los_Angeles']) {
      process.env.TZ = tz;
      assert.equal(monthlyPacket(l, '2026-11', TZ).counts.uncertainty, 1);
      assert.equal(monthlyPacket(l, '2026-12', 'UTC').counts.uncertainty, 1);
    }
  } finally {
    if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved;
  }
});

test('cutoff: later entries do not exist for the packet', () => {
  const base = [
    U(1, '2026-10-05T15:00:00.000Z'),
    E(2, '2026-10-06T15:00:00.000Z', 1),
    C(3, '2026-10-07T15:00:00.000Z', 1),
  ];
  const later = [...base, R(4, '2026-11-05T15:00:00.000Z', 2), E(5, '2026-11-06T15:00:00.000Z', 1), C(6, '2026-11-07T15:00:00.000Z', 2)];
  const a = monthlyPacket(log(base), '2026-10', TZ);
  const b = monthlyPacket(log(later), '2026-10', TZ);
  assert.deepEqual(b, a);
  assert.deepEqual(a.gaps, [{ seq: 2, gap: 'no-result' }]);
  assert.equal(b.chain.count, 3);
});

test('shown-node rule: descendants and corrections make ancestors shown', () => {
  const l = log([
    U(1, '2026-09-01T15:00:00.000Z'),
    E(2, '2026-09-02T15:00:00.000Z', 1),
    R(3, '2026-09-03T15:00:00.000Z', 2),
    U(4, '2026-09-04T15:00:00.000Z'), // untouched in November
    E(5, '2026-09-05T15:00:00.000Z', 4),
    U(6, '2026-09-06T15:00:00.000Z'), // only a correction in November
    E(7, '2026-09-07T15:00:00.000Z', 1), // sibling, untouched
    C(8, '2026-11-02T15:00:00.000Z', 3), // correction of a result in Nov
    C(9, '2026-11-03T15:00:00.000Z', 6),
  ]);
  const p = monthlyPacket(l, '2026-11', TZ);
  assert.deepEqual(p.uncertainties.map((u) => u.seq), [1, 6]);
  const u1 = p.uncertainties[0];
  assert.equal(u1.inMonth, false);
  assert.deepEqual(u1.experiments.map((e) => e.seq), [2]);
  assert.equal(u1.experiments[0].inMonth, false);
  assert.deepEqual(u1.experiments[0].results.map((r) => [r.seq, r.inMonth]), [[3, false]]);
  assert.deepEqual(u1.experiments[0].results[0].corrections.map((c) => [c.seq, c.inMonth]), [[8, true]]);
  assert.deepEqual(p.uncertainties[1].corrections.map((c) => c.seq), [9]);
  assert.deepEqual(p.counts, { uncertainty: 0, experiment: 0, result: 0, correction: 2 });
});

test('a node in the month is shown even when children are not; shown children need not be in month', () => {
  const l = log([
    U(1, '2026-11-01T15:00:00.000Z'),
    E(2, '2026-10-02T15:00:00.000Z', 1), // earlier month (odd but allowed), not in month
  ]);
  const p = monthlyPacket(l, '2026-11', TZ);
  assert.deepEqual(p.uncertainties.map((u) => u.seq), [1]);
  assert.deepEqual(p.uncertainties[0].experiments, []);
  // experiment 2 exists, so no no-experiment gap
  assert.deepEqual(p.gaps, []);
});

test('all corrections up to cutoff are listed with their own inMonth', () => {
  const l = log([
    U(1, '2026-10-01T15:00:00.000Z'),
    C(2, '2026-10-02T15:00:00.000Z', 1),
    C(3, '2026-11-02T15:00:00.000Z', 1),
    C(4, '2026-12-02T15:00:00.000Z', 1),
  ]);
  const p = monthlyPacket(l, '2026-11', TZ);
  assert.deepEqual(p.uncertainties[0].corrections.map((c) => [c.seq, c.inMonth]), [[2, false], [3, true]]);
  assert.equal(monthlyPacket(l, '2026-10', TZ).uncertainties[0].corrections.length, 1);
});

test('gaps: facts about shown nodes only, ordered by seq', () => {
  const l = log([
    U(1, '2026-11-01T15:00:00.000Z'), // no experiment
    U(2, '2026-11-02T15:00:00.000Z'),
    E(3, '2026-11-03T15:00:00.000Z', 2), // no result
    E(4, '2026-11-04T15:00:00.000Z', 2),
    R(5, '2026-11-05T15:00:00.000Z', 4, 'inconclusive'),
    U(6, '2026-10-02T15:00:00.000Z'), // not shown, no experiment: no gap
  ].sort((a, b) => a.seq - b.seq));
  const p = monthlyPacket(l, '2026-11', TZ);
  assert.deepEqual(p.gaps, [
    { seq: 1, gap: 'no-experiment' },
    { seq: 3, gap: 'no-result' },
  ]);
});

test('a later-month result closes a gap only once it is within the cutoff', () => {
  const entries = [U(1, '2026-10-01T15:00:00.000Z'), E(2, '2026-10-02T15:00:00.000Z', 1), R(3, '2026-11-02T15:00:00.000Z', 2)];
  assert.deepEqual(monthlyPacket(log(entries), '2026-10', TZ).gaps, [{ seq: 2, gap: 'no-result' }]);
  assert.deepEqual(monthlyPacket(log(entries), '2026-11', TZ).gaps, []);
});

test('gap ignores an unshown sibling experiment (any experiment up to cutoff counts)', () => {
  const l = log([U(1, '2026-10-01T15:00:00.000Z'), E(2, '2026-10-02T15:00:00.000Z', 1), C(3, '2026-11-02T15:00:00.000Z', 1)]);
  const p = monthlyPacket(l, '2026-11', TZ);
  assert.deepEqual(p.uncertainties[0].experiments, []);
  assert.deepEqual(p.gaps, []);
});

test('chain describes entries up to the cutoff', () => {
  const l = log([U(1, '2026-09-01T15:00:00.000Z'), U(2, '2026-10-01T15:00:00.000Z'), U(3, '2026-11-01T15:00:00.000Z')]);
  assert.deepEqual(monthlyPacket(l, '2026-10', TZ).chain, { count: 2, lastSeq: 2, lastHash: h(2) });
  assert.deepEqual(monthlyPacket(l, '2026-08', TZ).chain, { count: 0, lastSeq: 0, lastHash: null });
  assert.deepEqual(monthlyPacket(l, '2030-01', TZ).chain, { count: 3, lastSeq: 3, lastHash: h(3) });
});

test('a month with entries only before it: nothing shown, but chain counted', () => {
  const l = log([U(1, '2026-09-01T15:00:00.000Z')]);
  const p = monthlyPacket(l, '2026-11', TZ);
  assert.deepEqual(p.uncertainties, []);
  assert.deepEqual(p.gaps, []);
  assert.equal(p.chain.count, 1);
});

test('ordering by seq at every level', () => {
  const l = log([
    U(1, '2026-11-01T15:00:00.000Z'),
    U(2, '2026-11-01T16:00:00.000Z'),
    E(3, '2026-11-02T15:00:00.000Z', 2),
    E(4, '2026-11-02T16:00:00.000Z', 1),
    E(5, '2026-11-02T17:00:00.000Z', 1),
    R(6, '2026-11-03T15:00:00.000Z', 5),
    R(7, '2026-11-03T16:00:00.000Z', 5),
    C(8, '2026-11-04T15:00:00.000Z', 1),
    C(9, '2026-11-04T16:00:00.000Z', 1),
  ]);
  const p = monthlyPacket(l, '2026-11', TZ);
  assert.deepEqual(p.uncertainties.map((u) => u.seq), [1, 2]);
  assert.deepEqual(p.uncertainties[0].experiments.map((e) => e.seq), [4, 5]);
  assert.deepEqual(p.uncertainties[0].experiments[1].results.map((r) => r.seq), [6, 7]);
  assert.deepEqual(p.uncertainties[0].corrections.map((c) => c.seq), [8, 9]);
  assert.deepEqual(p.gaps, [{ seq: 3, gap: 'no-result' }, { seq: 4, gap: 'no-result' }]);
});

test('input is not mutated and result shares no references', () => {
  const l = log([U(1, '2026-11-01T15:00:00.000Z', { refs: ['x'] })]);
  const copy = structuredClone(l);
  const p = monthlyPacket(l, '2026-11', TZ);
  assert.deepEqual(l, copy);
  p.uncertainties[0].refs.push('y');
  assert.deepEqual(l, copy);
  assert.deepEqual(monthlyPacket(l, '2026-11', TZ), monthlyPacket(copy, '2026-11', TZ));
});

test('corrections with detail newlines and unicode pass through untouched', () => {
  const l = log([U(1, '2026-11-01T15:00:00.000Z', { detail: 'a\nb <i> é' })]);
  assert.equal(monthlyPacket(l, '2026-11', TZ).uncertainties[0].detail, 'a\nb <i> é');
});

test('year and month key work across years', () => {
  const l = log([U(1, '2025-12-31T23:00:00.000Z'), U(2, '2026-01-01T12:00:00.000Z')]);
  assert.deepEqual(monthlyPacket(l, '2025-12', TZ).uncertainties.map((u) => u.seq), [1]);
  assert.deepEqual(monthlyPacket(l, '2026-01', TZ).uncertainties.map((u) => u.seq), [2]);
  assert.equal(monthlyPacket(l, '2026-01', TZ).uncertainties[0].localDate, '2026-01-01');
});

test('unreadable entry time is a RangeError', () => {
  assert.throws(() => monthlyPacket(log([{ ...U(1, 'nonsense') }]), '2026-11', TZ), RangeError);
});

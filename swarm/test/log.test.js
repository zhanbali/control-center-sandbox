import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { emptyLog, append, verify, serialize, parse } from '../src/log.js';

const T0 = '2026-11-01T10:00:00.000Z';
const T1 = '2026-11-02T10:00:00.000Z';
const U = { kind: 'uncertainty', author: 'Ana', title: 'T', detail: 'D' };
const E = { kind: 'experiment', author: 'Ana', title: 'T', detail: 'D', about: 1 };
const R = { kind: 'result', author: 'Ana', detail: 'D', about: 2, outcome: 'worked' };
const C = { kind: 'correction', author: 'Ana', detail: 'D', about: 1 };
const ZERO = '0'.repeat(64);

function build() {
  let l = emptyLog('Proj');
  l = append(l, U, T0);
  l = append(l, E, T0);
  l = append(l, R, T1);
  l = append(l, C, T1);
  return l;
}
const clone = (x) => structuredClone(x);
const fail = (seq, reason) => ({ ok: false, seq, reason });

test('emptyLog cleans the project like a title', () => {
  assert.deepEqual(emptyLog('  P\nq\u0000 '), { project: 'Pq', entries: [] });
  assert.equal(emptyLog('é').project, 'é');
  assert.equal(emptyLog('x'.repeat(120)).project.length, 120);
  assert.throws(() => emptyLog('x'.repeat(121)), RangeError);
  assert.throws(() => emptyLog(' '), RangeError);
  assert.throws(() => emptyLog(''), RangeError);
  for (const bad of [1, null, undefined, {}, ['a']]) assert.throws(() => emptyLog(bad), TypeError);
});

test('append builds a chain; stored entry has seq, at, prev, hash', () => {
  const l = build();
  assert.equal(l.entries.length, 4);
  l.entries.forEach((e, i) => {
    assert.equal(e.seq, i + 1);
    assert.match(e.hash, /^[0-9a-f]{64}$/);
    assert.equal(e.prev, i === 0 ? ZERO : l.entries[i - 1].hash);
  });
  assert.equal(l.entries[0].at, T0);
  assert.deepEqual(l.entries[0].refs, []);
  assert.deepEqual(verify(l), { ok: true, count: 4 });
  assert.deepEqual(verify(emptyLog('P')), { ok: true, count: 0 });
});

test('append does not touch the old log or the input', () => {
  const l0 = emptyLog('P');
  const l1 = append(l0, U, T0);
  assert.equal(l0.entries.length, 0);
  assert.notEqual(l1, l0);
  const snap = clone(l1);
  const input = { ...E, refs: ['a'] };
  const inSnap = clone(input);
  const l2 = append(l1, input, T0);
  assert.deepEqual(l1, snap);
  assert.deepEqual(input, inSnap);
  assert.equal(l2.entries[0], l1.entries[0]);
});

test('append: cleaning is applied; bad input propagates TypeError/RangeError', () => {
  const l = append(emptyLog('P'), { ...U, title: ' hi\n ' }, T0);
  assert.equal(l.entries[0].title, 'hi');
  assert.throws(() => append(emptyLog('P'), null, T0), TypeError);
  assert.throws(() => append(emptyLog('P'), { ...U, title: '' }, T0), RangeError);
  assert.throws(() => append(null, U, T0), TypeError);
});

test('append: at must be a string (TypeError) and canonical (RangeError)', () => {
  const l = emptyLog('P');
  for (const bad of [undefined, null, 5, new Date(T0), {}]) assert.throws(() => append(l, U, bad), TypeError);
  for (const bad of ['', 'nope', '2026-11-01', '2026-11-01T10:00:00Z', '2026-11-01T10:00:00.000+00:00',
    '2026-11-01T10:00:00.0Z', '2026-02-30T10:00:00.000Z', ' 2026-11-01T10:00:00.000Z']) {
    assert.throws(() => append(l, U, bad), RangeError, bad);
  }
});

test('append: at not earlier than the last entry; equal allowed', () => {
  const l = append(emptyLog('P'), U, T1);
  assert.equal(append(l, E, T1).entries.length, 2);
  assert.throws(() => append(l, E, T0), RangeError);
  assert.throws(() => append(l, E, '2026-11-02T09:59:59.999Z'), RangeError);
  assert.equal(append(l, E, '2026-11-02T10:00:00.001Z').entries.length, 2);
});

test('append: about must name an existing entry of the right kind', () => {
  const l0 = emptyLog('P');
  assert.throws(() => append(l0, { ...E, about: 1 }, T0), RangeError);
  assert.throws(() => append(l0, { ...C, about: 1 }, T0), RangeError);
  const l = build();
  // experiment -> uncertainty only
  assert.throws(() => append(l, { ...E, about: 2 }, T1), RangeError);
  assert.throws(() => append(l, { ...E, about: 3 }, T1), RangeError);
  assert.throws(() => append(l, { ...E, about: 4 }, T1), RangeError);
  assert.throws(() => append(l, { ...E, about: 5 }, T1), RangeError);
  assert.equal(append(l, { ...E, about: 1 }, T1).entries.length, 5);
  // result -> experiment only
  assert.throws(() => append(l, { ...R, about: 1 }, T1), RangeError);
  assert.throws(() => append(l, { ...R, about: 3 }, T1), RangeError);
  assert.throws(() => append(l, { ...R, about: 4 }, T1), RangeError);
  assert.throws(() => append(l, { ...R, about: 5 }, T1), RangeError);
  assert.equal(append(l, { ...R, about: 2 }, T1).entries.length, 5);
  // correction -> anything but a correction
  for (const a of [1, 2, 3]) assert.equal(append(l, { ...C, about: a }, T1).entries.length, 5);
  assert.throws(() => append(l, { ...C, about: 4 }, T1), RangeError);
  assert.throws(() => append(l, { ...C, about: 5 }, T1), RangeError);
});

test('hash covers every field, the project, seq, at and prev', () => {
  const l = build();
  assert.deepEqual(verify(l), { ok: true, count: 4 });
  const edits = [
    ['kind', 'correction'], ['author', 'Bo'], ['title', 'X'], ['detail', 'X'], ['about', 3],
    ['outcome', 'failed'], ['refs', ['x']], ['at', '2026-11-01T10:00:00.001Z'], ['prev', '1'.repeat(64)],
  ];
  for (let i = 0; i < 4; i++) {
    for (const [k, v] of edits) {
      if (!Object.hasOwn(l.entries[i], k) || l.entries[i][k] === v) continue;
      const bad = clone(l);
      bad.entries[i][k] = v;
      const res = verify(bad);
      assert.equal(res.ok, false, `entry ${i + 1} ${k}`);
      assert.equal(res.seq, i + 1, `entry ${i + 1} ${k}`);
    }
    const bad = clone(l);
    bad.entries[i].hash = bad.entries[i].hash.replace(/./, (c) => (c === '0' ? '1' : '0'));
    assert.deepEqual(verify(bad), fail(i + 1, 'hash'));
  }
  const renamed = clone(l);
  renamed.project = 'Other';
  assert.deepEqual(verify(renamed), fail(1, 'hash'));
  // equal logs under different project names have different hashes
  const a = append(emptyLog('A'), U, T0).entries[0].hash;
  const b = append(emptyLog('B'), U, T0).entries[0].hash;
  assert.notEqual(a, b);
  // encoding is unambiguous: moving text between neighbouring fields changes the hash
  const x = append(emptyLog('P'), { ...U, title: 'ab', detail: 'c' }, T0).entries[0].hash;
  const y = append(emptyLog('P'), { ...U, title: 'a', detail: 'bc' }, T0).entries[0].hash;
  assert.notEqual(x, y);
  const r1 = append(emptyLog('P'), { ...U, refs: ['a', 'b'] }, T0).entries[0].hash;
  const r2 = append(emptyLog('P'), { ...U, refs: ['a,b'] }, T0).entries[0].hash;
  assert.notEqual(r1, r2);
});

test('hash is a deterministic sha256 hex', () => {
  const a = build();
  const b = build();
  assert.deepEqual(a, b);
  const h = a.entries[0].hash;
  assert.equal(h.length, 64);
  assert.notEqual(h, createHash('sha256').update('').digest('hex'));
});

test('verify: tampering in the middle reports that entry; later entries also break but first wins', () => {
  const l = build();
  const bad = clone(l);
  bad.entries[1].detail = 'changed';
  assert.deepEqual(verify(bad), fail(2, 'hash'));
});

test('verify: shape failures', () => {
  const l = build();
  const cases = {
    extraKey: (e) => { e.extra = 1; },
    missingKey: (e) => { delete e.detail; },
    missingRefs: (e) => { delete e.refs; },
    wrongKindKey: (e) => { e.outcome = 'worked'; },
    seqWrong: (e) => { e.seq = 9; },
    seqString: (e) => { e.seq = '1'; },
    atNumber: (e) => { e.at = 5; },
    authorNumber: (e) => { e.author = 5; },
    detailNull: (e) => { e.detail = null; },
    refsNotArray: (e) => { e.refs = 'x'; },
    refsItem: (e) => { e.refs = [1]; },
    hashUpper: (e) => { e.hash = e.hash.toUpperCase().replace(/[0-9]/g, 'A'); },
    hashShort: (e) => { e.hash = e.hash.slice(1); },
    hashType: (e) => { e.hash = 7; },
    prevShort: (e) => { e.prev = 'abc'; },
    prevType: (e) => { e.prev = null; },
    unknownKind: (e) => { e.kind = 'nope'; },
    kindType: (e) => { e.kind = 1; },
    protoKind: (e) => { e.kind = 'constructor'; },
  };
  for (const [name, mutate] of Object.entries(cases)) {
    const bad = clone(l);
    mutate(bad.entries[0]);
    assert.deepEqual(verify(bad), fail(1, 'shape'), name);
  }
  const bad = clone(l);
  bad.entries[2].outcome = 5;
  assert.deepEqual(verify(bad), fail(3, 'shape'));
  const noAbout = clone(l);
  delete noAbout.entries[1].about;
  assert.deepEqual(verify(noAbout), fail(2, 'shape'));
  const aboutStr = clone(l);
  aboutStr.entries[1].about = '1';
  assert.deepEqual(verify(aboutStr), fail(2, 'shape'));
  const extraOnUncertainty = clone(l);
  extraOnUncertainty.entries[0].about = 1;
  assert.deepEqual(verify(extraOnUncertainty), fail(1, 'shape'));
  for (const junk of [null, 5, 'x', [], undefined]) {
    const j = clone(l);
    j.entries[3] = junk;
    assert.deepEqual(verify(j), fail(4, 'shape'));
  }
  const sparse = clone(l);
  delete sparse.entries[1];
  assert.deepEqual(verify(sparse), fail(2, 'shape'));
});

test('verify: header failures are seq 0 shape', () => {
  for (const bad of [null, undefined, 5, 'x', [], true, {}, { project: 'P' }, { entries: [] },
    { project: 5, entries: [] }, { project: 'P', entries: {} }, { project: 'P', entries: null },
    { project: null, entries: [] }, () => 1, new Map()]) {
    assert.deepEqual(verify(bad), fail(0, 'shape'));
  }
});

test('verify: order failures', () => {
  const l = build();
  const bad1 = clone(l);
  bad1.entries[1].at = '2026-11-01T09:59:59.999Z';
  assert.deepEqual(verify(bad1), fail(2, 'order'));
  for (const at of ['2026-11-02', '2026-11-02T10:00:00Z', 'garbage', '', '2026-11-01T10:00:00.000+00:00']) {
    const bad = clone(l);
    bad.entries[2].at = at;
    assert.deepEqual(verify(bad), fail(3, 'order'), at);
  }
  const first = clone(l);
  first.entries[0].at = 'not a date';
  assert.deepEqual(verify(first), fail(1, 'order'));
});

test('verify: link failures', () => {
  const l = build();
  const mutations = [
    [1, 2], [1, 0], [1, 1.5], [1, 99], [1, -1], [1, NaN], [1, 3],   // experiment about must be an earlier uncertainty
    [2, 1], [2, 3], [2, 4],                                            // result about must be an earlier experiment
    [3, 4], [3, 5],                                                    // correction about must be earlier, not a correction
  ];
  for (const [i, about] of mutations) {
    const bad = clone(l);
    bad.entries[i].about = about;
    assert.deepEqual(verify(bad), fail(i + 1, 'link'), `entry ${i + 1} about ${about}`);
  }
});

test('verify: order of checks is shape, order, link, hash', () => {
  const l = build();
  const bad = clone(l);
  bad.entries[1].at = '2026-10-01T00:00:00.000Z'; // order break
  bad.entries[1].about = 2;                       // link break
  bad.entries[1].detail = 'x';                    // hash break
  assert.deepEqual(verify(bad), fail(2, 'order'));
  const bad2 = clone(l);
  bad2.entries[1].about = 2;
  bad2.entries[1].detail = 'x';
  assert.deepEqual(verify(bad2), fail(2, 'link'));
  const bad3 = clone(l);
  bad3.entries[1].at = '2026-10-01T00:00:00.000Z';
  bad3.entries[1].seq = 5;
  assert.deepEqual(verify(bad3), fail(2, 'shape'));
});

test('verify: reports the first failing entry by position', () => {
  const l = build();
  const bad = clone(l);
  bad.entries[3].detail = 'x';
  bad.entries[2].detail = 'x';
  assert.deepEqual(verify(bad), fail(3, 'hash'));
  const bad2 = clone(l);
  bad2.entries[3].seq = 7;       // shape at 4
  bad2.entries[1].detail = 'x';  // hash at 2
  assert.deepEqual(verify(bad2), fail(2, 'hash'));
});

test('verify: prev must equal the previous hash; first prev is 64 zeros', () => {
  const l = build();
  const bad = clone(l);
  bad.entries[0].prev = '1'.repeat(64);
  assert.deepEqual(verify(bad), fail(1, 'hash'));
  const swapped = clone(l);
  [swapped.entries[1], swapped.entries[2]] = [swapped.entries[2], swapped.entries[1]];
  assert.equal(verify(swapped).ok, false);
});

test('verify: changing an earlier entry is detected; dropping a middle entry is detected', () => {
  const l = build();
  const dropped = clone(l);
  dropped.entries.splice(1, 1);
  assert.equal(verify(dropped).ok, false);
});

test('verify: removing the newest entries is not detected (stated limit)', () => {
  const l = build();
  const cut = { project: l.project, entries: l.entries.slice(0, 2) };
  assert.deepEqual(verify(cut), { ok: true, count: 2 });
});

test('verify never throws on junk', () => {
  const evil = {
    get project() { throw new Error('boom'); },
    entries: [],
  };
  const evilEntry = { project: 'P', entries: [new Proxy({}, { ownKeys() { throw new Error('boom'); }, getPrototypeOf() { return Object.prototype; } })] };
  const cyclic = { project: 'P', entries: [] };
  cyclic.entries.push(cyclic);
  const lots = [undefined, null, 0, NaN, '', 'x', Symbol('s'), 1n, [], [[]], {}, () => 1, new Date(), /x/,
    evil, evilEntry, cyclic, new Proxy({}, { get() { throw new Error('boom'); } }),
    { project: 'P', entries: [{}] }, { project: 'P', entries: [null] }, { project: 'P', entries: [1, 2, 3] },
    { project: 'P', entries: new Array(5) }, { project: 'P', entries: [{ kind: 'uncertainty' }] },
    { project: 'P', entries: [Object.create(null)] }, Object.create(null)];
  for (const j of lots) {
    let res;
    assert.doesNotThrow(() => { res = verify(j); });
    assert.equal(res.ok, false);
    assert.equal(typeof res.seq, 'number');
    assert.equal(typeof res.reason, 'string');
  }
  assert.deepEqual(verify(evilEntry), fail(1, 'shape'));
});

test('serialize: header, one line per entry, every line ends in newline', () => {
  const l = build();
  const s = serialize(l);
  assert.ok(s.endsWith('\n'));
  const lines = s.split('\n');
  assert.equal(lines.length, 6);
  assert.equal(lines[5], '');
  assert.equal(lines[0], '{"sredLog":1,"project":"Proj"}');
  assert.deepEqual(JSON.parse(lines[1]), l.entries[0]);
  assert.equal(serialize(emptyLog('P')), '{"sredLog":1,"project":"P"}\n');
});

test('serialize: key order is fixed regardless of object key order', () => {
  const l = build();
  const reordered = clone(l);
  reordered.entries = reordered.entries.map((e) => Object.fromEntries(Object.entries(e).reverse()));
  assert.equal(serialize(reordered), serialize(l));
  assert.deepEqual(Object.keys(JSON.parse(serialize(l).split('\n')[3])),
    ['kind', 'author', 'detail', 'about', 'outcome', 'refs', 'seq', 'at', 'prev', 'hash']);
});

test('serialize: an earlier serialisation is a byte prefix of a later one', () => {
  let l = emptyLog('P');
  let prev = serialize(l);
  for (const [inp, at] of [[U, T0], [E, T0], [R, T1], [C, T1]]) {
    l = append(l, inp, at);
    const next = serialize(l);
    assert.ok(next.startsWith(prev));
    assert.ok(next.length > prev.length);
    prev = next;
  }
});

test('serialize: handles unusual text safely (one line per entry)', () => {
  const l = append(emptyLog('P '), { ...U, detail: 'a\nb c\u{1F600}', refs: ['\\n"'] }, T0);
  const s = serialize(l);
  assert.equal(s.split('\n').length, 3);
  assert.deepEqual(parse(s), l);
});

test('serialize: bad argument is a TypeError', () => {
  for (const bad of [null, undefined, 1, 'x', [], {}, { project: 1, entries: [] }, { project: 'P' }]) {
    assert.throws(() => serialize(bad), TypeError);
  }
});

test('parse: round trip and verification still passes', () => {
  const l = build();
  const back = parse(serialize(l));
  assert.deepEqual(back, l);
  assert.deepEqual(verify(back), { ok: true, count: 4 });
  assert.equal(serialize(back), serialize(l));
  assert.deepEqual(parse(serialize(emptyLog('P'))), { project: 'P', entries: [] });
});

test('parse: text not a string is a TypeError', () => {
  for (const bad of [null, undefined, 5, {}, [], Buffer.from('x')]) assert.throws(() => parse(bad), TypeError);
});

test('parse: SyntaxError for empty text, missing final newline, blank line, bad JSON', () => {
  const head = '{"sredLog":1,"project":"P"}';
  assert.throws(() => parse(''), SyntaxError);
  assert.throws(() => parse(head), SyntaxError);
  assert.throws(() => parse(`${head}\n{"a":1}`), SyntaxError);
  assert.throws(() => parse('\n'), SyntaxError);
  assert.throws(() => parse(`${head}\n\n`), SyntaxError);
  assert.throws(() => parse(`${head}\n\n{"a":1}\n`), SyntaxError);
  assert.throws(() => parse(`${head}\n   \n`), SyntaxError);
  assert.throws(() => parse(`${head}\n{nope\n`), SyntaxError);
  assert.throws(() => parse('not json\n'), SyntaxError);
  assert.throws(() => parse(`${head}\n{"a":1}\n\n`), SyntaxError);
});

test('parse: header must be exactly {sredLog:1, project:string}', () => {
  for (const h of ['{"sredLog":2,"project":"P"}', '{"sredLog":"1","project":"P"}', '{"project":"P"}',
    '{"sredLog":1}', '{"sredLog":1,"project":5}', '{"sredLog":1,"project":"P","x":1}', '[]', 'null', '5', '"x"',
    '{"sredLog":1,"project":null}', '{"sredLog":1,"sredLog2":1}']) {
    assert.throws(() => parse(`${h}\n`), RangeError, h);
  }
  assert.deepEqual(parse('{"project":"P","sredLog":1}\n'), { project: 'P', entries: [] });
});

test('parse does not verify: entry lines may be any JSON value', () => {
  const r = parse('{"sredLog":1,"project":"P"}\n5\nnull\n"x"\n[1]\n{"a":1}\n');
  assert.deepEqual(r.entries, [5, null, 'x', [1], { a: 1 }]);
  assert.deepEqual(verify(r), fail(1, 'shape'));
});

test('parse: __proto__ keys in entries stay plain data', () => {
  const r = parse('{"sredLog":1,"project":"P"}\n{"__proto__":{"x":1}}\n');
  assert.equal(({}).x, undefined);
  assert.equal(verify(r).ok, false);
});

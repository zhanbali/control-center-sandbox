import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanEntry } from '../src/entry.js';

const U = { kind: 'uncertainty', author: 'Ana', title: 'T', detail: 'D' };
const E = { kind: 'experiment', author: 'Ana', title: 'T', detail: 'D', about: 1 };
const R = { kind: 'result', author: 'Ana', detail: 'D', about: 2, outcome: 'worked' };
const C = { kind: 'correction', author: 'Ana', detail: 'D', about: 1 };
const with_ = (base, patch) => ({ ...base, ...patch });

test('valid entries of each kind; refs default to []', () => {
  assert.deepEqual(cleanEntry(U), { ...U, refs: [] });
  assert.deepEqual(cleanEntry(E), { ...E, refs: [] });
  assert.deepEqual(cleanEntry(R), { ...R, refs: [] });
  assert.deepEqual(cleanEntry(C), { ...C, refs: [] });
  assert.deepEqual(cleanEntry(with_(U, { refs: ['a', 'b'] })).refs, ['a', 'b']);
});

test('returns a new object and never mutates input', () => {
  const input = with_(U, { title: '  x  ', refs: [' r '] });
  const frozen = structuredClone(input);
  const out = cleanEntry(input);
  assert.deepEqual(input, frozen);
  assert.notEqual(out, input);
  assert.notEqual(out.refs, input.refs);
  assert.equal(out.title, 'x');
  assert.deepEqual(out.refs, ['r']);
});

test('input that is not a plain object is a TypeError', () => {
  for (const bad of [null, undefined, [], 5, 'x', true, new Date(), new Map(), () => 1]) {
    assert.throws(() => cleanEntry(bad), TypeError);
  }
  assert.doesNotThrow(() => cleanEntry(Object.assign(Object.create(null), U)));
});

test('kind: missing RangeError, not a string TypeError, unknown RangeError', () => {
  assert.throws(() => cleanEntry({ author: 'a', detail: 'd' }), RangeError);
  for (const k of [1, null, {}, []]) assert.throws(() => cleanEntry(with_(U, { kind: k })), TypeError);
  for (const k of ['', 'Result', 'toString', '__proto__', 'constructor']) {
    assert.throws(() => cleanEntry(with_(U, { kind: k })), RangeError);
  }
});

test('keys not allowed for the kind are a RangeError', () => {
  assert.throws(() => cleanEntry(with_(U, { about: 1 })), RangeError);
  assert.throws(() => cleanEntry(with_(U, { outcome: 'worked' })), RangeError);
  assert.throws(() => cleanEntry(with_(E, { outcome: 'worked' })), RangeError);
  assert.throws(() => cleanEntry(with_(R, { title: 't' })), RangeError);
  assert.throws(() => cleanEntry(with_(C, { title: 't' })), RangeError);
  assert.throws(() => cleanEntry(with_(C, { outcome: 'worked' })), RangeError);
  assert.throws(() => cleanEntry(with_(U, { extra: 1 })), RangeError);
  assert.throws(() => cleanEntry(with_(U, { seq: 1 })), RangeError);
  assert.throws(() => cleanEntry(with_(U, { extra: undefined })), RangeError);
});

test('missing required field is a RangeError; wrong type is a TypeError', () => {
  const bases = [U, E, R, C];
  for (const base of bases) {
    for (const key of Object.keys(base)) {
      if (key === 'kind') continue;
      const missing = { ...base };
      delete missing[key];
      assert.throws(() => cleanEntry(missing), RangeError, `${base.kind}.${key} missing`);
      assert.throws(() => cleanEntry(with_(base, { [key]: undefined })), RangeError);
    }
  }
  for (const k of ['author', 'title', 'detail']) {
    for (const bad of [1, null, {}, [], true]) assert.throws(() => cleanEntry(with_(U, { [k]: bad })), TypeError);
  }
});

test('outcome: three values; other string RangeError; non-string TypeError', () => {
  for (const o of ['worked', 'failed', 'inconclusive']) assert.equal(cleanEntry(with_(R, { outcome: o })).outcome, o);
  for (const o of ['Worked', 'ok', '']) assert.throws(() => cleanEntry(with_(R, { outcome: o })), RangeError);
  for (const o of [1, null, true, {}]) assert.throws(() => cleanEntry(with_(R, { outcome: o })), TypeError);
});

test('about: positive safe integer; other numbers RangeError; non-number TypeError', () => {
  assert.equal(cleanEntry(with_(E, { about: Number.MAX_SAFE_INTEGER })).about, Number.MAX_SAFE_INTEGER);
  for (const a of [0, -1, 1.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1, 2 ** 60]) {
    assert.throws(() => cleanEntry(with_(E, { about: a })), RangeError, String(a));
  }
  for (const a of ['1', null, true, {}, [1], 1n]) assert.throws(() => cleanEntry(with_(E, { about: a })), TypeError);
});

test('refs: array of strings, max 10', () => {
  assert.deepEqual(cleanEntry(with_(U, { refs: [] })).refs, []);
  const ten = Array.from({ length: 10 }, (_, i) => `r${i}`);
  assert.equal(cleanEntry(with_(U, { refs: ten })).refs.length, 10);
  assert.throws(() => cleanEntry(with_(U, { refs: [...ten, 'x'] })), RangeError);
  for (const bad of ['a', null, {}, 1]) assert.throws(() => cleanEntry(with_(U, { refs: bad })), TypeError);
  for (const bad of [1, null, {}, ['a']]) assert.throws(() => cleanEntry(with_(U, { refs: [bad] })), TypeError);
  assert.throws(() => cleanEntry(with_(U, { refs: [''] })), RangeError);
  assert.throws(() => cleanEntry(with_(U, { refs: ['  '] })), RangeError);
  assert.equal(cleanEntry(with_(U, { refs: ['x'.repeat(200)] })).refs[0].length, 200);
  assert.throws(() => cleanEntry(with_(U, { refs: ['x'.repeat(201)] })), RangeError);
});

test('cleaning: NFC', () => {
  assert.equal(cleanEntry(with_(U, { title: 'é' })).title, 'é');
  assert.equal(cleanEntry(with_(U, { detail: 'é' })).detail, 'é');
  assert.equal(cleanEntry(with_(U, { refs: ['é'] })).refs[0], 'é');
});

test('cleaning: line endings in detail become \\n, single-line fields lose them', () => {
  assert.equal(cleanEntry(with_(U, { detail: 'a\r\nb\rc\nd' })).detail, 'a\nb\nc\nd');
  assert.equal(cleanEntry(with_(U, { detail: 'a\r\n\r\nb' })).detail, 'a\n\nb');
  assert.equal(cleanEntry(with_(U, { title: 'a\r\nb\rc\nd' })).title, 'abcd');
  assert.equal(cleanEntry(with_(U, { author: 'a\nb' })).author, 'ab');
  assert.equal(cleanEntry(with_(U, { refs: ['a\nb'] })).refs[0], 'ab');
});

test('cleaning: controls removed, \\n kept only in detail', () => {
  assert.equal(cleanEntry(with_(U, { detail: 'a\u0000b\u0001c\u0008d\u000be\u001ff' })).detail, 'abcdef');
  assert.equal(cleanEntry(with_(U, { detail: 'a\tb' })).detail, 'ab');
  assert.equal(cleanEntry(with_(U, { detail: 'a\u007fb\u0080c\u009fd' })).detail, 'abcd');
  assert.equal(cleanEntry(with_(U, { detail: 'a‪b‮c⁦d⁩e' })).detail, 'abcde');
  assert.equal(cleanEntry(with_(U, { title: 'a‮b\u0007c' })).title, 'abc');
  assert.equal(cleanEntry(with_(U, { detail: 'a\nb' })).detail, 'a\nb');
  // neighbours of the removed ranges stay
  assert.equal(cleanEntry(with_(U, { detail: 'a ¡  ⁥⁪b' })).detail, 'a ¡  ⁥⁪b'.trim());
});

test('cleaning: trim (String.prototype.trim) on every field', () => {
  assert.equal(cleanEntry(with_(U, { detail: ' \n\t x \n ' })).detail, 'x');
  assert.equal(cleanEntry(with_(U, { title: '  x　' })).title, 'x');
  assert.equal(cleanEntry(with_(U, { author: ' x ' })).author, 'x');
  assert.equal(cleanEntry(with_(U, { refs: [' x '] })).refs[0], 'x');
});

test('lengths count code points; empty or too long is RangeError; never cut', () => {
  const lim = { author: 80, title: 120, detail: 2000 };
  for (const [k, n] of Object.entries(lim)) {
    assert.equal([...cleanEntry(with_(U, { [k]: 'x'.repeat(n) }))[k]].length, n);
    assert.throws(() => cleanEntry(with_(U, { [k]: 'x'.repeat(n + 1) })), RangeError);
    assert.throws(() => cleanEntry(with_(U, { [k]: '' })), RangeError);
    assert.throws(() => cleanEntry(with_(U, { [k]: ' \u0000 ' })), RangeError);
    // astral characters: 2 UTF-16 units, 1 code point
    const astral = '\u{1F600}'.repeat(n);
    assert.equal(cleanEntry(with_(U, { [k]: astral }))[k], astral);
    assert.throws(() => cleanEntry(with_(U, { [k]: astral + '\u{1F600}' })), RangeError);
  }
  // length is measured after cleaning
  assert.equal(cleanEntry(with_(U, { title: ` ${'x'.repeat(120)}\u0000 ` })).title.length, 120);
  assert.equal(cleanEntry(with_(U, { detail: 'x'.repeat(2000) + '\r\n  ' })).detail.length, 2000);
  assert.equal(cleanEntry(with_(U, { detail: 'a\r\nb'.repeat(1) })).detail.length, 3);
  // \r\n counts as one character after conversion
  assert.equal([...cleanEntry(with_(U, { detail: 'x\r\n'.repeat(999) + 'y' })).detail].length, 1999);
});

test('idempotent, including a control between composing characters', () => {
  const samples = [
    with_(U, { title: 'e\u0001́', detail: 'e\u0001́ \r\n x', refs: ['a\u0000́ '] }),
    with_(U, { author: ' ​ x‮ ', detail: '\u0001 e\u0001́\n\n y \n' }),
    R,
  ];
  for (const s of samples) {
    const once = cleanEntry(s);
    assert.deepEqual(cleanEntry(once), once);
  }
});

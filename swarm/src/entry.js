// Entry cleaning for the SR&ED evidence log (contract section 1).

/**
 * The allowed keys of each entry kind, in the fixed order used for output.
 * Frozen; shared with log.js so the key sets have one home.
 * @type {Readonly<Record<string, readonly string[]>>}
 */
export const KIND_KEYS = Object.freeze({
  uncertainty: Object.freeze(['kind', 'author', 'title', 'detail', 'refs']),
  experiment: Object.freeze(['kind', 'author', 'title', 'detail', 'about', 'refs']),
  result: Object.freeze(['kind', 'author', 'detail', 'about', 'outcome', 'refs']),
  correction: Object.freeze(['kind', 'author', 'detail', 'about', 'refs']),
});

const OUTCOMES = ['worked', 'failed', 'inconclusive'];
const LIMITS = { author: 80, title: 120, detail: 2000, ref: 200 };
const MAX_REFS = 10;

// C0 except \n, C1 (with DEL), bidi controls.
const STRIP = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F‪-‮⁦-⁩]/g;

/**
 * True for a plain object (prototype Object.prototype or null).
 * @param {unknown} v
 * @returns {boolean}
 */
export function isPlainObject(v) {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}

/**
 * One cleaning pass: NFC, line endings, strip controls, (single line), trim.
 * @param {string} s
 * @param {boolean} multiline keep "\n" (detail only)
 * @returns {string}
 */
function pass(s, multiline) {
  let t = s.normalize('NFC').replace(/\r\n?/g, '\n').replace(STRIP, '');
  if (!multiline) t = t.replace(/\n/g, '');
  return t.trim();
}

/**
 * Clean one string as the contract says. The pass is repeated until it no
 * longer changes the text, so cleaning is idempotent even when removing a
 * control character lets two characters compose.
 * @param {string} s
 * @param {boolean} multiline
 * @returns {string}
 */
function cleanString(s, multiline) {
  let cur = s;
  for (;;) {
    const next = pass(cur, multiline);
    if (next === cur) return cur;
    cur = next;
  }
}

/**
 * Clean a required text field and check its length in code points.
 * @param {string} name field name, for messages
 * @param {unknown} value
 * @param {number} max
 * @param {boolean} multiline
 * @returns {string}
 */
function cleanText(name, value, max, multiline) {
  if (value === undefined) throw new RangeError(`${name} is required`);
  if (typeof value !== 'string') throw new TypeError(`${name} must be a string`);
  const out = cleanString(value, multiline);
  const n = [...out].length;
  if (n < 1) throw new RangeError(`${name} must not be empty`);
  if (n > max) throw new RangeError(`${name} must be at most ${max} characters`);
  return out;
}

/**
 * Check the `about` field.
 * @param {unknown} v
 * @returns {number}
 */
function cleanAbout(v) {
  if (v === undefined) throw new RangeError('about is required');
  if (typeof v !== 'number') throw new TypeError('about must be a number');
  if (!Number.isSafeInteger(v) || v < 1) {
    throw new RangeError('about must be a positive safe integer');
  }
  return v;
}

/**
 * Check the `outcome` field.
 * @param {unknown} v
 * @returns {string}
 */
function cleanOutcome(v) {
  if (v === undefined) throw new RangeError('outcome is required');
  if (typeof v !== 'string') throw new TypeError('outcome must be a string');
  if (!OUTCOMES.includes(v)) throw new RangeError('outcome must be worked, failed or inconclusive');
  return v;
}

/**
 * Clean the optional `refs` array.
 * @param {unknown} v
 * @returns {string[]}
 */
function cleanRefs(v) {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw new TypeError('refs must be an array');
  if (v.length > MAX_REFS) throw new RangeError(`refs must have at most ${MAX_REFS} items`);
  const out = [];
  for (let i = 0; i < v.length; i++) out.push(cleanText('ref', v[i], LIMITS.ref, false));
  return out;
}

/**
 * Check `kind` and return its key list.
 * @param {unknown} kind
 * @returns {readonly string[]}
 */
function keysFor(kind) {
  if (kind === undefined) throw new RangeError('kind is required');
  if (typeof kind !== 'string') throw new TypeError('kind must be a string');
  if (!Object.hasOwn(KIND_KEYS, kind)) throw new RangeError('unknown kind');
  return KIND_KEYS[kind];
}

/**
 * Return a new, cleaned entry for one of the four kinds
 * (uncertainty, experiment, result, correction). Never cuts text; never
 * mutates `input`. Wrong types throw TypeError, bad values RangeError.
 * @param {unknown} input
 * @returns {object} a new entry with `refs` always present
 */
export function cleanEntry(input) {
  if (!isPlainObject(input)) throw new TypeError('entry must be a plain object');
  const keys = keysFor(input.kind);
  for (const k of Object.keys(input)) {
    if (!keys.includes(k)) throw new RangeError(`key not allowed for ${input.kind}: ${k}`);
  }
  const out = { kind: input.kind };
  for (const k of keys) {
    if (k === 'kind') continue;
    if (k === 'author') out.author = cleanText('author', input.author, LIMITS.author, false);
    else if (k === 'title') out.title = cleanText('title', input.title, LIMITS.title, false);
    else if (k === 'detail') out.detail = cleanText('detail', input.detail, LIMITS.detail, true);
    else if (k === 'about') out.about = cleanAbout(input.about);
    else if (k === 'outcome') out.outcome = cleanOutcome(input.outcome);
    else out.refs = cleanRefs(input.refs);
  }
  return out;
}

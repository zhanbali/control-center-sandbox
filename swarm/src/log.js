// The hash-chained evidence log (contract section 2).
import { createHash } from 'node:crypto';
import { cleanEntry, isPlainObject, KIND_KEYS } from './entry.js';

const ZERO = '0'.repeat(64);
const HEX64 = /^[0-9a-f]{64}$/;
const STORED_TAIL = ['seq', 'at', 'prev', 'hash'];
const KEY_ORDER = ['kind', 'author', 'title', 'detail', 'about', 'outcome', 'refs', ...STORED_TAIL];

/**
 * Whether an entry of `kind` may be about a target of `targetKind`.
 * @param {string} kind
 * @param {string} targetKind
 * @returns {boolean}
 */
function linkAllowed(kind, targetKind) {
  if (kind === 'experiment') return targetKind === 'uncertainty';
  if (kind === 'result') return targetKind === 'experiment';
  if (kind === 'correction') return targetKind !== 'correction';
  return false;
}

/**
 * True when `at` is a string equal to its own canonical ISO form.
 * @param {unknown} at
 * @returns {boolean}
 */
function isCanonicalAt(at) {
  if (typeof at !== 'string') return false;
  const t = Date.parse(at);
  return Number.isFinite(t) && new Date(t).toISOString() === at;
}

/**
 * Hash of an entry: sha256 over a JSON array of fixed-order fields. The
 * array covers the project, seq, at, prev and every entry field; fields a
 * kind does not have are null (a real value is never null).
 * @param {string} project
 * @param {object} e an entry with seq, at, prev (hash is ignored)
 * @returns {string} 64 lowercase hex characters
 */
function hashEntry(project, e) {
  const fields = [
    'sred-log/1', project, e.seq, e.at, e.prev,
    e.kind, e.author, e.title ?? null, e.detail, e.about ?? null, e.outcome ?? null, e.refs,
  ];
  return createHash('sha256').update(JSON.stringify(fields), 'utf8').digest('hex');
}

/**
 * Put the known keys of an entry in the fixed order (others follow).
 * @param {unknown} e
 * @returns {unknown}
 */
function ordered(e) {
  if (!isPlainObject(e)) return e;
  const out = {};
  for (const k of KEY_ORDER) if (Object.hasOwn(e, k)) out[k] = e[k];
  for (const k of Object.keys(e)) if (!Object.hasOwn(out, k)) out[k] = e[k];
  return out;
}

/**
 * Create an empty log. The project name is cleaned like a title.
 * @param {string} project
 * @returns {{project: string, entries: object[]}}
 */
export function emptyLog(project) {
  if (typeof project !== 'string') throw new TypeError('project must be a string');
  let title;
  try {
    title = cleanEntry({ kind: 'uncertainty', author: 'x', title: project, detail: 'x' }).title;
  } catch (err) {
    const msg = String(err.message).replace(/^title/, 'project');
    throw new err.constructor(msg);
  }
  return { project: title, entries: [] };
}

/**
 * Check that a value can be appended to, and return its last entry (or null).
 * @param {unknown} log
 * @returns {object|null}
 */
function lastOf(log) {
  if (!isPlainObject(log) || typeof log.project !== 'string' || !Array.isArray(log.entries)) {
    throw new TypeError('log must be { project: string, entries: array }');
  }
  const last = log.entries[log.entries.length - 1];
  if (last === undefined) return null;
  if (!isPlainObject(last) || !isCanonicalAt(last.at) || !HEX64.test(last.hash)) {
    throw new RangeError('last entry of the log is malformed');
  }
  return last;
}

/**
 * Return a new log with one more entry. The old log is untouched.
 * @param {{project: string, entries: object[]}} log
 * @param {unknown} input the entry to clean and add
 * @param {string} at canonical ISO time (`new Date(at).toISOString()`), not earlier than the last entry
 * @returns {{project: string, entries: object[]}}
 */
export function append(log, input, at) {
  const last = lastOf(log);
  if (typeof at !== 'string') throw new TypeError('at must be a string');
  const clean = cleanEntry(input);
  if (!isCanonicalAt(at)) throw new RangeError('at must be a canonical ISO time');
  if (last && Date.parse(at) < Date.parse(last.at)) throw new RangeError('at is earlier than the last entry');
  const count = log.entries.length;
  if (Object.hasOwn(clean, 'about')) {
    const target = clean.about <= count ? log.entries[clean.about - 1] : undefined;
    if (!target || !linkAllowed(clean.kind, target.kind)) {
      throw new RangeError('about must name an earlier entry of the right kind');
    }
  }
  const stored = { ...clean, seq: count + 1, at, prev: last ? last.hash : ZERO };
  stored.hash = hashEntry(log.project, stored);
  return { project: log.project, entries: [...log.entries, ordered(stored)] };
}

/**
 * Shape check of one stored entry.
 * @param {unknown} e
 * @param {number} seq expected seq
 * @returns {boolean}
 */
function shapeOk(e, seq) {
  if (!isPlainObject(e) || typeof e.kind !== 'string' || !Object.hasOwn(KIND_KEYS, e.kind)) return false;
  const expected = [...KIND_KEYS[e.kind], ...STORED_TAIL];
  const keys = Object.keys(e);
  if (keys.length !== expected.length || !keys.every((k) => expected.includes(k))) return false;
  for (const k of ['author', 'title', 'detail', 'outcome']) {
    if (expected.includes(k) && typeof e[k] !== 'string') return false;
  }
  if (expected.includes('about') && typeof e.about !== 'number') return false;
  if (!Array.isArray(e.refs) || !e.refs.every((r) => typeof r === 'string')) return false;
  return e.seq === seq && typeof e.at === 'string' && HEX64.test(e.prev) && HEX64.test(e.hash);
}

/**
 * Name the first failing check of entry `i`, or null.
 * @param {string} project
 * @param {unknown[]} entries
 * @param {number} i zero-based position
 * @returns {string|null} "shape", "order", "link", "hash" or null
 */
function checkEntry(project, entries, i) {
  const e = entries[i];
  const before = i > 0 ? entries[i - 1] : null;
  if (!shapeOk(e, i + 1)) return 'shape';
  if (!isCanonicalAt(e.at) || (before && Date.parse(e.at) < Date.parse(before.at))) return 'order';
  if (Object.hasOwn(e, 'about')) {
    const target = e.about >= 1 && e.about < e.seq ? entries[e.about - 1] : undefined;
    if (!target || !linkAllowed(e.kind, target.kind)) return 'link';
  }
  if (e.prev !== (before ? before.hash : ZERO)) return 'hash';
  return hashEntry(project, e) === e.hash ? null : 'hash';
}

/**
 * Verify a log. Never throws. Reports the first failing entry by position.
 * Removing the newest entries is not detected (a chain cannot see it).
 * @param {unknown} log
 * @returns {{ok: true, count: number} | {ok: false, seq: number, reason: string}}
 */
export function verify(log) {
  try {
    if (!isPlainObject(log) || typeof log.project !== 'string' || !Array.isArray(log.entries)) {
      return { ok: false, seq: 0, reason: 'shape' };
    }
    const { project, entries } = log;
    for (let i = 0; i < entries.length; i++) {
      let reason;
      try {
        reason = checkEntry(project, entries, i);
      } catch {
        reason = 'shape';
      }
      if (reason) return { ok: false, seq: i + 1, reason };
    }
    return { ok: true, count: entries.length };
  } catch {
    return { ok: false, seq: 0, reason: 'shape' };
  }
}

/**
 * Serialise a log as JSON Lines: a header line, then one line per entry,
 * each ending in "\n". An earlier serialisation is always a prefix of a later one.
 * @param {{project: string, entries: object[]}} log
 * @returns {string}
 */
export function serialize(log) {
  if (!isPlainObject(log) || typeof log.project !== 'string' || !Array.isArray(log.entries)) {
    throw new TypeError('log must be { project: string, entries: array }');
  }
  let out = `${JSON.stringify({ sredLog: 1, project: log.project })}\n`;
  for (const e of log.entries) out += `${JSON.stringify(ordered(e))}\n`;
  return out;
}

/**
 * Parse JSON Lines text into a log. Does not verify; entry lines may be any JSON value.
 * @param {string} text
 * @returns {{project: string, entries: unknown[]}}
 */
export function parse(text) {
  if (typeof text !== 'string') throw new TypeError('text must be a string');
  if (text === '') throw new SyntaxError('empty log');
  if (!text.endsWith('\n')) throw new SyntaxError('missing final newline');
  const lines = text.slice(0, -1).split('\n');
  const values = lines.map((line, i) => {
    if (line === '') throw new SyntaxError(`blank line ${i + 1}`);
    return JSON.parse(line);
  });
  const head = values[0];
  if (!isPlainObject(head)) throw new RangeError('bad header');
  const keys = Object.keys(head);
  if (keys.length !== 2 || !keys.includes('sredLog') || !keys.includes('project')
    || head.sredLog !== 1 || typeof head.project !== 'string') {
    throw new RangeError('bad header');
  }
  return { project: head.project, entries: values.slice(1) };
}

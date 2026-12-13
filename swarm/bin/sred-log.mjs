#!/usr/bin/env node
// SR&ED evidence log command line. See CONTRACTS.md section 6.
// Exit codes: 0 ok, 1 integrity/unreadable/unparsable file, 2 usage or validation.
import { parseArgs } from 'node:util';
import fs from 'node:fs';
import {
  emptyLog, append, verify, serialize, parse, monthlyPacket, renderHtml,
} from '../src/index.js';

const USAGE = 'usage: sred-log <init|add|verify|export> --log FILE [flags]';

/** An error that maps to an exit code and a one-line message. */
class CliError extends Error {
  /**
   * @param {number} code exit code
   * @param {string} message one-line message
   */
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const LOG = { log: { type: 'string' } };
/** Flags allowed for each command. */
const OPTIONS = {
  init: { ...LOG, project: { type: 'string' } },
  add: {
    ...LOG,
    kind: { type: 'string' },
    author: { type: 'string' },
    title: { type: 'string' },
    detail: { type: 'string' },
    about: { type: 'string' },
    outcome: { type: 'string' },
    ref: { type: 'string', multiple: true },
  },
  verify: { ...LOG },
  export: {
    ...LOG,
    month: { type: 'string' },
    tz: { type: 'string' },
    format: { type: 'string' },
    out: { type: 'string' },
  },
};

/**
 * Collapse an error message to one plain line.
 * @param {unknown} err
 * @returns {string}
 */
function oneLine(err) {
  const text = err instanceof Error ? err.message : String(err);
  return text.replace(/\s+/g, ' ').trim() || 'error';
}

/**
 * Parse the flags of one command; any problem is a usage error (2).
 * @param {string} command
 * @param {string[]} argv arguments after the command
 * @returns {Record<string, any>}
 */
function readFlags(command, argv) {
  try {
    return parseArgs({
      args: argv, options: OPTIONS[command], strict: true, allowPositionals: false,
    }).values;
  } catch (err) {
    throw new CliError(2, oneLine(err));
  }
}

/**
 * Return a required string flag or fail with a usage error.
 * @param {Record<string, any>} values
 * @param {string} name
 * @returns {string}
 */
function need(values, name) {
  if (typeof values[name] !== 'string') throw new CliError(2, `missing --${name}`);
  return values[name];
}

/**
 * Read, parse and verify a log file. Any failure is exit 1.
 * @param {string} file
 * @returns {{ text: string, log: any, count: number }}
 */
function loadVerified(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    throw new CliError(1, `cannot read ${file}: ${err.code || oneLine(err)}`);
  }
  let log;
  try {
    log = parse(text);
  } catch (err) {
    throw new CliError(1, `cannot parse ${file}: ${oneLine(err)}`);
  }
  const result = verify(log);
  if (!result.ok) throw new CliError(1, `broken at ${result.seq}: ${result.reason}`);
  return { text, log, count: result.count };
}

/**
 * Turn a TypeError or RangeError from the library into a validation error (2).
 * @param {() => T} fn
 * @returns {T}
 * @template T
 */
function validating(fn) {
  try {
    return fn();
  } catch (err) {
    if (err instanceof TypeError || err instanceof RangeError) throw new CliError(2, oneLine(err));
    throw err;
  }
}

/**
 * Build the entry input from the flags of `add`; only given flags are included.
 * @param {Record<string, any>} v
 * @returns {Record<string, unknown>}
 */
function entryFromFlags(v) {
  const input = { kind: need(v, 'kind'), author: need(v, 'author'), detail: need(v, 'detail') };
  if (v.title !== undefined) input.title = v.title;
  if (v.outcome !== undefined) input.outcome = v.outcome;
  if (v.about !== undefined) {
    if (!/^[0-9]{1,15}$/.test(v.about)) throw new CliError(2, '--about must be a whole number');
    input.about = Number(v.about);
  }
  if (v.ref !== undefined) input.refs = v.ref;
  return input;
}

/**
 * `init`: create a log file holding the header only.
 * @param {string[]} argv
 * @returns {string} stdout text
 */
function cmdInit(argv) {
  const v = readFlags('init', argv);
  const file = need(v, 'log');
  const log = validating(() => emptyLog(need(v, 'project')));
  try {
    fs.writeFileSync(file, serialize(log), { flag: 'wx' });
  } catch (err) {
    if (err.code === 'EEXIST') throw new CliError(2, `${file} already exists`);
    throw new CliError(2, `cannot write ${file}: ${err.code || oneLine(err)}`);
  }
  return '';
}

/** How long `add` waits for another `add` on the same log before giving up (ms). */
const LOCK_WAIT_MS = 30000;

/**
 * True when a process with this id exists (a signal 0 sends nothing).
 * @param {number} pid
 * @returns {boolean}
 */
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

/**
 * Run `fn` while holding an exclusive lock on the log, so two `add` runs cannot both build on the same last entry.
 * The lock is a file next to the real log (every path or symlink to it shares it; a log with several hard links is refused); it holds the owner's process id, and a
 * lock whose owner has died is taken over. Waits up to LOCK_WAIT_MS, then fails with exit 1.
 * @param {string} file the log path as given
 * @param {() => T} fn
 * @returns {T}
 * @template T
 */
function withLock(file, fn) {
  let real;
  try {
    real = fs.realpathSync(file);
  } catch (err) {
    throw new CliError(1, `cannot read ${file}: ${err.code || oneLine(err)}`);
  }
  // A hardlink is a second name for the same file but would get its own lock file, so two adds could both build on one entry.
  if (fs.statSync(real).nlink > 1) throw new CliError(1, `${file} has more than one hard link: use one name for the log (a symlink is fine)`);
  const lock = `${real}.lock`;
  const deadline = Date.now() + LOCK_WAIT_MS;
  let fd;
  for (;;) {
    try {
      fd = fs.openSync(lock, 'wx');
      fs.writeSync(fd, `${process.pid}\n`);
      break;
    } catch (err) {
      if (fd !== undefined) { fs.closeSync(fd); fs.rmSync(lock, { force: true }); }
      if (err.code !== 'EEXIST') throw new CliError(1, `cannot lock ${file}: ${err.code || oneLine(err)}`);
    }
    let owner = NaN;
    try { owner = Number.parseInt(fs.readFileSync(lock, 'utf8'), 10); } catch { /* released meanwhile */ }
    if (Number.isInteger(owner) && !alive(owner)) fs.rmSync(lock, { force: true });
    if (Date.now() > deadline) throw new CliError(1, `${file} is busy: another add holds ${lock}`);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
  }
  try {
    return fn();
  } finally {
    fs.closeSync(fd);
    fs.rmSync(lock, { force: true });
  }
}

/**
 * `add`: under the log's lock, verify the whole file, then append only the new line.
 * @param {string[]} argv
 * @returns {string} stdout text
 */
function cmdAdd(argv) {
  const v = readFlags('add', argv);
  const file = need(v, 'log');
  const input = entryFromFlags(v);
  return withLock(file, () => {
    const { log, count } = loadVerified(file);
    const next = validating(() => append(log, input, new Date().toISOString()));
    const lines = serialize(next).split('\n');
    const newLine = `${lines[lines.length - 2]}\n`;
    try {
      fs.appendFileSync(file, newLine);
    } catch (err) {
      throw new CliError(1, `cannot write ${file}: ${err.code || oneLine(err)}`);
    }
    return `${count + 1}\n`;
  });
}

/**
 * `verify`: print `ok <count>` or fail with exit 1.
 * @param {string[]} argv
 * @returns {string} stdout text
 */
function cmdVerify(argv) {
  const v = readFlags('verify', argv);
  return `ok ${loadVerified(need(v, 'log')).count}\n`;
}

/**
 * Fail (exit 2) when `out` is the same file as the log: same path, relative spelling, symlink or hardlink.
 * Compares device and inode, so every spelling of one file is caught; a missing `out` cannot alias.
 * @param {string} log
 * @param {string} out
 */
function refuseAlias(log, out) {
  let a;
  let b;
  try {
    a = fs.statSync(log);
    b = fs.statSync(out);
  } catch {
    return;
  }
  if (a.dev === b.dev && a.ino === b.ino) {
    throw new CliError(2, `--out ${out} is the evidence log itself; choose another file`);
  }
}

/**
 * `export`: verify, then write the packet as html or json.
 * @param {string[]} argv
 * @returns {string} stdout text (empty when --out is used)
 */
function cmdExport(argv) {
  const v = readFlags('export', argv);
  const file = need(v, 'log');
  const month = need(v, 'month');
  const tz = need(v, 'tz');
  const format = need(v, 'format');
  if (format !== 'html' && format !== 'json') throw new CliError(2, '--format must be html or json');
  const { log } = loadVerified(file);
  const packet = validating(() => monthlyPacket(log, month, tz));
  const body = format === 'html'
    ? validating(() => renderHtml(packet))
    : JSON.stringify(packet, null, 2);
  if (v.out === undefined) return body;
  refuseAlias(file, v.out);
  try {
    fs.writeFileSync(v.out, body);
  } catch (err) {
    throw new CliError(2, `cannot write ${v.out}: ${err.code || oneLine(err)}`);
  }
  return '';
}

const COMMANDS = { init: cmdInit, add: cmdAdd, verify: cmdVerify, export: cmdExport };

/**
 * Run the command line and return the exit code.
 * @param {string[]} argv arguments without node and script
 * @returns {number}
 */
function main(argv) {
  try {
    const command = argv[0];
    if (!Object.hasOwn(COMMANDS, command ?? '')) {
      throw new CliError(2, command === undefined ? USAGE : `unknown command ${command}. ${USAGE}`);
    }
    process.stdout.write(COMMANDS[command](argv.slice(1)));
    return 0;
  } catch (err) {
    process.stderr.write(`${oneLine(err)}\n`);
    return err instanceof CliError ? err.code : 1;
  }
}

process.exitCode = main(process.argv.slice(2));

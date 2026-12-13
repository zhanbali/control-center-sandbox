import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/sred-log.mjs', import.meta.url));

/** Run the CLI in a fresh temp folder; returns the result plus helpers. */
function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sred-cli-'));
  const file = path.join(dir, 'log.jsonl');
  const run = (...args) => spawnSync(process.execPath, [BIN, ...args], { cwd: dir, encoding: 'utf8' });
  return { dir, file, run };
}

/** Make a log with one uncertainty, one experiment, one result. */
function seeded() {
  const t = setup();
  assert.equal(t.run('init', '--log', t.file, '--project', 'Demo').status, 0);
  t.run('add', '--log', t.file, '--kind', 'uncertainty', '--author', 'Ana', '--title', 'U', '--detail', 'd1');
  t.run('add', '--log', t.file, '--kind', 'experiment', '--author', 'Ana', '--title', 'E', '--detail', 'd2', '--about', '1');
  t.run('add', '--log', t.file, '--kind', 'result', '--author', 'Ana', '--detail', 'd3', '--about', '2', '--outcome', 'worked');
  return t;
}

const oneLine = (s) => /^[^\n]+\n$/.test(s);

test('init creates a header-only file and refuses to overwrite', () => {
  const { file, run } = setup();
  const r = run('init', '--log', file, '--project', 'Demo');
  assert.equal(r.status, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), '{"sredLog":1,"project":"Demo"}\n');
  const again = run('init', '--log', file, '--project', 'Other');
  assert.equal(again.status, 2);
  assert.ok(oneLine(again.stderr));
  assert.equal(fs.readFileSync(file, 'utf8'), '{"sredLog":1,"project":"Demo"}\n');
});

test('init needs --project and rejects an empty one', () => {
  const { file, run } = setup();
  assert.equal(run('init', '--log', file).status, 2);
  assert.equal(run('init', '--log', file, '--project', '   ').status, 2);
  assert.equal(fs.existsSync(file), false);
});

test('add prints the new seq and appends only one line', () => {
  const { file, run } = setup();
  run('init', '--log', file, '--project', 'Demo');
  const r1 = run('add', '--log', file, '--kind', 'uncertainty', '--author', 'Ana', '--title', 'T', '--detail', 'D', '--ref', 'a', '--ref', 'b');
  assert.equal(r1.status, 0);
  assert.equal(r1.stdout, '1\n');
  const before = fs.readFileSync(file, 'utf8');
  const r2 = run('add', '--log', file, '--kind', 'experiment', '--author', 'Ana', '--title', 'T2', '--detail', 'D2', '--about', '1');
  assert.equal(r2.stdout, '2\n');
  const after = fs.readFileSync(file, 'utf8');
  assert.ok(after.startsWith(before));
  const added = after.slice(before.length);
  assert.equal(added.split('\n').length, 2);
  const e = JSON.parse(added);
  assert.equal(e.seq, 2);
  assert.equal(e.about, 1);
  assert.deepEqual(JSON.parse(before.split('\n')[1]).refs, ['a', 'b']);
  assert.equal(new Date(e.at).toISOString(), e.at);
  assert.equal(run('verify', '--log', file).stdout, 'ok 2\n');
});

test('add validation failures exit 2 and leave the file untouched', () => {
  const { file, run } = seeded();
  const before = fs.readFileSync(file);
  const bad = [
    ['--kind', 'nonsense', '--author', 'A', '--detail', 'D'],
    ['--kind', 'uncertainty', '--author', 'A', '--detail', 'D'],
    ['--kind', 'uncertainty', '--author', 'A', '--title', 'T', '--detail', 'D', '--about', '1'],
    ['--kind', 'result', '--author', 'A', '--detail', 'D', '--about', '2', '--outcome', 'great'],
    ['--kind', 'result', '--author', 'A', '--detail', 'D', '--about', '1', '--outcome', 'worked'],
    ['--kind', 'experiment', '--author', 'A', '--title', 'T', '--detail', 'D', '--about', '99'],
    ['--kind', 'experiment', '--author', 'A', '--title', 'T', '--detail', 'D', '--about', 'x'],
    ['--kind', 'experiment', '--author', 'A', '--title', 'T', '--detail', 'D', '--about', '0'],
    ['--kind', 'uncertainty', '--author', 'A', '--title', 'T', '--detail', ''],
    ['--kind', 'uncertainty', '--author', 'A', '--title', 'T', '--detail', 'x'.repeat(2001)],
    ['--kind', 'correction', '--author', 'A', '--detail', 'D', '--about', '1', '--bogus', '1'],
    ['--author', 'A', '--detail', 'D'],
  ];
  for (const args of bad) {
    const r = run('add', '--log', file, ...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.equal(r.stdout, '');
    assert.ok(oneLine(r.stderr), `one-line error for ${args.join(' ')}`);
  }
  assert.deepEqual(fs.readFileSync(file), before);
});

test('add refuses when the clock is earlier than the last entry', () => {
  const { file, run } = seeded();
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  // Rewrite the last entry with a far-future time and a correct hash via the stub-independent route:
  // simplest is to build a fresh log through the library with a future time.
  return import('../src/index.js').then(({ parse, append, serialize }) => {
    const log = parse(lines.slice(0, 2).join('\n') + '\n');
    const future = append(log, { kind: 'correction', author: 'A', detail: 'later', about: 1 }, '2999-01-01T00:00:00.000Z');
    fs.writeFileSync(file, serialize(future));
    const before = fs.readFileSync(file);
    const r = run('add', '--log', file, '--kind', 'correction', '--author', 'A', '--detail', 'now', '--about', '1');
    assert.equal(r.status, 2);
    assert.ok(oneLine(r.stderr));
    assert.deepEqual(fs.readFileSync(file), before);
  });
});

test('add on a tampered file exits 1 and does not touch it', () => {
  const { file, run } = seeded();
  const text = fs.readFileSync(file, 'utf8').replace('"d1"', '"changed"');
  fs.writeFileSync(file, text);
  const r = run('add', '--log', file, '--kind', 'correction', '--author', 'A', '--detail', 'x', '--about', '1');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^broken at 1: hash\n$/);
  assert.equal(fs.readFileSync(file, 'utf8'), text);
});

test('verify: ok, tamper, unparsable, missing and truncated-line files', () => {
  const { file, dir, run } = seeded();
  const ok = run('verify', '--log', file);
  assert.equal(ok.status, 0);
  assert.equal(ok.stdout, 'ok 3\n');
  const good = fs.readFileSync(file, 'utf8');

  fs.writeFileSync(file, good.replace('"d2"', '"zz"'));
  const broken = run('verify', '--log', file);
  assert.equal(broken.status, 1);
  assert.equal(broken.stdout, '');
  assert.match(broken.stderr, /^broken at 2: hash\n$/);

  fs.writeFileSync(file, good.slice(0, -1));
  assert.equal(run('verify', '--log', file).status, 1);
  fs.writeFileSync(file, good + 'not json\n');
  assert.equal(run('verify', '--log', file).status, 1);
  fs.writeFileSync(file, '');
  assert.equal(run('verify', '--log', file).status, 1);
  const missing = run('verify', '--log', path.join(dir, 'nope.jsonl'));
  assert.equal(missing.status, 1);
  assert.ok(oneLine(missing.stderr));
});

test('verify with a removed middle entry reports the break', () => {
  const { file, run } = seeded();
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  fs.writeFileSync(file, [lines[0], lines[1], lines[3], ''].join('\n'));
  const r = run('verify', '--log', file);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^broken at 2: /);
});

test('export json to stdout and to --out', () => {
  const { file, dir, run } = seeded();
  const r = run('export', '--log', file, '--month', '2026-12', '--tz', 'America/Toronto', '--format', 'json');
  assert.equal(r.status, 0);
  const packet = JSON.parse(r.stdout);
  assert.equal(packet.project, 'Demo');
  const out = path.join(dir, 'p.json');
  const r2 = run('export', '--log', file, '--month', '2026-12', '--tz', 'America/Toronto', '--format', 'json', '--out', out);
  assert.equal(r2.status, 0);
  assert.equal(r2.stdout, '');
  assert.equal(fs.readFileSync(out, 'utf8'), r.stdout);
});

test('export html writes a document', () => {
  const { file, dir, run } = seeded();
  const out = path.join(dir, 'p.html');
  const r = run('export', '--log', file, '--month', '2026-12', '--tz', 'UTC', '--format', 'html', '--out', out);
  assert.equal(r.status, 0);
  assert.match(fs.readFileSync(out, 'utf8'), /^<!doctype html>/);
  const std = run('export', '--log', file, '--month', '2026-12', '--tz', 'UTC', '--format', 'html');
  assert.equal(std.stdout, fs.readFileSync(out, 'utf8'));
});

test('export: bad month, zone, format and missing flags exit 2 and write nothing', () => {
  const { file, dir, run } = seeded();
  const out = path.join(dir, 'x.out');
  const base = ['export', '--log', file, '--out', out];
  const cases = [
    ['--month', '2026-13', '--tz', 'UTC', '--format', 'json'],
    ['--month', 'nov', '--tz', 'UTC', '--format', 'json'],
    ['--month', '2026-11', '--tz', 'Mars/Base', '--format', 'json'],
    ['--month', '2026-11', '--tz', 'UTC', '--format', 'pdf'],
    ['--month', '2026-11', '--tz', 'UTC'],
    ['--month', '2026-11', '--format', 'json'],
    ['--tz', 'UTC', '--format', 'json'],
  ];
  for (const c of cases) {
    const r = run(...base, ...c);
    assert.equal(r.status, 2, c.join(' '));
    assert.ok(oneLine(r.stderr));
  }
  assert.equal(fs.existsSync(out), false);
});

test('export on a broken file exits 1 and writes nothing', () => {
  const { file, dir, run } = seeded();
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('"d3"', '"q"'));
  const out = path.join(dir, 'x.out');
  const r = run('export', '--log', file, '--month', '2026-12', '--tz', 'UTC', '--format', 'json', '--out', out);
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
  assert.equal(fs.existsSync(out), false);
});

test('unknown command, no command, unknown flag, missing --log, stray argument: exit 2', () => {
  const { file, run } = seeded();
  for (const args of [
    [], ['frobnicate'], ['--help'], ['verify'], ['verify', '--log', file, '--kind', 'x'],
    ['verify', '--nope'], ['verify', '--log', file, 'extra'], ['init', '--log'], ['toString'],
  ]) {
    const r = run(...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.equal(r.stdout, '');
    assert.ok(oneLine(r.stderr), args.join(' '));
  }
});

test('no flag can set the time of an entry', () => {
  const { file, run } = seeded();
  const r = run('add', '--log', file, '--kind', 'correction', '--author', 'A', '--detail', 'x', '--about', '1', '--at', '2020-01-01T00:00:00.000Z');
  assert.equal(r.status, 2);
});

// Finding (PR #28, P1): `export --out` must never overwrite the evidence log, however the path is spelled.
for (const how of ['same path', 'relative path with ./', 'symlink', 'hardlink', 'symlink to a symlink']) {
  test(`export refuses --out that aliases the log (${how}) and leaves the log verifiable`, () => {
    const { dir, file, run } = seeded();
    const before = fs.readFileSync(file);
    let out = file;
    if (how === 'relative path with ./') out = path.join('.', '..', path.basename(dir), 'log.jsonl');
    if (how === 'symlink') { out = path.join(dir, 'link.json'); fs.symlinkSync(file, out); }
    if (how === 'hardlink') { out = path.join(dir, 'hard.json'); fs.linkSync(file, out); }
    if (how === 'symlink to a symlink') {
      fs.symlinkSync(file, path.join(dir, 'l1'));
      out = path.join(dir, 'l2');
      fs.symlinkSync(path.join(dir, 'l1'), out);
    }
    for (const format of ['json', 'html']) {
      const r = run('export', '--log', file, '--month', '2026-12', '--tz', 'UTC', '--format', format, '--out', out);
      assert.notEqual(r.status, 0, `${format}: must fail`);
      assert.ok(oneLine(r.stderr), `${format}: one-line error`);
      assert.deepEqual(fs.readFileSync(file), before, `${format}: log bytes unchanged`);
      assert.match(run('verify', '--log', file).stdout, /^ok 3\n$/);
    }
  });
}

test('export --out to a different file still writes the packet and leaves the log alone', () => {
  const { dir, file, run } = seeded();
  const before = fs.readFileSync(file);
  const out = path.join(dir, 'packet.json');
  const r = run('export', '--log', file, '--month', new Date().toISOString().slice(0, 7), '--tz', 'UTC', '--format', 'json', '--out', out);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(JSON.parse(fs.readFileSync(out, 'utf8')));
  assert.deepEqual(fs.readFileSync(file), before);
});

// Finding (PR #28, P1): two `add` processes on one log must not both build on the same last entry.
/** Run the CLI without blocking, so several runs overlap. Resolves { status, stdout, stderr }. */
function runAsync(cwd, args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [BIN, ...args], { cwd });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

/** A valid log of `n` uncertainties written straight to disk, so verifying it takes long enough for runs to overlap. */
async function bigLog(n) {
  const { emptyLog, append, serialize } = await import('../src/index.js');
  let log = emptyLog('Demo');
  const start = Date.parse('2020-01-01T00:00:00.000Z');
  for (let i = 0; i < n; i++) {
    log = append(log, { kind: 'uncertainty', author: 'Ana', title: `U${i}`, detail: 'd' }, new Date(start + i * 1000).toISOString());
  }
  const t = setup();
  fs.writeFileSync(t.file, serialize(log));
  return t;
}

for (const how of ['one path', 'a path and a symlink to it']) {
  test(`concurrent adds on one log (${how}) all succeed, each gets its own seq, and the log still verifies`, async () => {
    const N = 6;
    const base = 2000;
    const { dir, file } = await bigLog(base);
    const link = path.join(dir, 'alias.jsonl');
    fs.symlinkSync(file, link);
    const runs = [];
    for (let i = 0; i < N; i++) {
      const target = how === 'one path' || i % 2 === 0 ? file : link;
      runs.push(runAsync(dir, ['add', '--log', target, '--kind', 'uncertainty', '--author', `W${i}`, '--title', `T${i}`, '--detail', 'x']));
    }
    const results = await Promise.all(runs);
    for (const r of results) assert.equal(r.status, 0, `an add failed: ${r.stderr}`);
    const seqs = results.map((r) => Number(r.stdout.trim())).sort((a, b) => a - b);
    assert.deepEqual(seqs, Array.from({ length: N }, (_, i) => base + 1 + i), 'each add prints its own seq');
    const v = runAsync(dir, ['verify', '--log', file]);
    const verified = await v;
    assert.equal(verified.status, 0, `log must verify: ${verified.stderr}`);
    assert.equal(verified.stdout, `ok ${base + N}\n`);
    assert.equal(fs.readdirSync(dir).filter((f) => f.endsWith('.lock')).length, 0, 'no lock is left behind');
  });
}

// Finding (PR #28, P1): two names for one file (a hardlink) must not give two separate locks.
test('concurrent adds through a hardlink never corrupt the log: each add either lands on its own seq or is refused', async () => {
  const N = 6;
  const base = 3000;
  const { dir, file } = await bigLog(base);
  const link = path.join(dir, 'hard.jsonl');
  fs.linkSync(file, link);
  const results = await Promise.all(Array.from({ length: N }, (_, i) =>
    runAsync(dir, ['add', '--log', i % 2 === 0 ? file : link, '--kind', 'uncertainty', '--author', `W${i}`, '--title', `T${i}`, '--detail', 'x'])));
  const landed = results.filter((r) => r.status === 0);
  for (const r of results.filter((x) => x.status !== 0)) assert.equal(r.status, 1, `a refused add exits 1: ${r.stderr}`);
  const seqs = landed.map((r) => Number(r.stdout.trim())).sort((a, b) => a - b);
  assert.deepEqual(seqs, Array.from({ length: landed.length }, (_, i) => base + 1 + i), 'each add that succeeded printed its own seq');
  const verified = await runAsync(dir, ['verify', '--log', file]);
  assert.equal(verified.status, 0, `log must verify: ${verified.stderr}`);
  assert.equal(verified.stdout, `ok ${base + landed.length}\n`, 'the log holds exactly the adds that reported success');
  assert.equal(fs.readdirSync(dir).filter((f) => f.endsWith('.lock')).length, 0, 'no lock is left behind');
});

test('a failed add (validation) releases the log for the next add', async () => {
  const { dir, file } = await bigLog(5);
  const bad = await runAsync(dir, ['add', '--log', file, '--kind', 'nope', '--author', 'A', '--detail', 'x']);
  assert.equal(bad.status, 2);
  const good = await runAsync(dir, ['add', '--log', file, '--kind', 'uncertainty', '--author', 'A', '--title', 'T', '--detail', 'x']);
  assert.equal(good.status, 0);
  assert.equal(good.stdout, '6\n');
});

test('an add waits while a live process holds the log, then goes ahead when it is released', async () => {
  const { dir, file } = await bigLog(3);
  const lock = `${fs.realpathSync(file)}.lock`;
  fs.writeFileSync(lock, `${process.pid}\n`); // this test process is alive and holds the log
  const before = fs.readFileSync(file);
  const pending = runAsync(dir, ['add', '--log', file, '--kind', 'uncertainty', '--author', 'A', '--title', 'T', '--detail', 'x']);
  await new Promise((r) => setTimeout(r, 400));
  assert.deepEqual(fs.readFileSync(file), before, 'nothing is written while the log is held');
  fs.rmSync(lock);
  const r = await pending;
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '4\n');
});

test('a lock left by a process that has died does not block the log for ever', async () => {
  const { dir, file } = await bigLog(3);
  const dead = spawnSync(process.execPath, ['-e', '0']).pid; // a process id that has finished
  fs.writeFileSync(`${fs.realpathSync(file)}.lock`, `${dead}\n`);
  const r = await runAsync(dir, ['add', '--log', file, '--kind', 'uncertainty', '--author', 'A', '--title', 'T', '--detail', 'x']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '4\n');
});

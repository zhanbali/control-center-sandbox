import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderHtml, esc, formatDate, monthName, utcTime } from '../src/render.js';

const NOTICE =
  'This is a record of work, kept as it happened. It gives no opinion on whether the work is eligible for any tax credit, and it files nothing. Changing or removing an earlier entry is detected; removing the newest entries is not, unless an earlier packet was kept.';
const HASH = 'a'.repeat(64);

function node(seq, at, extra = {}) {
  return { seq, at, localDate: at.slice(0, 10), inMonth: true, author: 'Ann', detail: `detail ${seq}`, refs: [], ...extra };
}

/** A packet covering all outcomes, a correction, an earlier node and both gaps. */
function samplePacket() {
  return {
    project: 'Route planner',
    month: '2026-11',
    timeZone: 'America/Toronto',
    counts: { uncertainty: 2, experiment: 3, result: 2, correction: 1 },
    uncertainties: [
      {
        ...node(1, '2026-10-28T14:05:00.000Z', { title: 'Q one', inMonth: false, refs: ['notes/a.md'] }),
        corrections: [],
        experiments: [
          {
            ...node(2, '2026-11-03T18:40:00.000Z', { title: 'Exp A' }),
            corrections: [],
            results: [
              { ...node(3, '2026-11-17T22:48:00.000Z', { outcome: 'failed', refs: ['r1', 'r2'] }),
                corrections: [node(4, '2026-11-24T15:20:00.000Z', { inMonth: false, refs: ['c1'] })] },
            ],
          },
          {
            ...node(5, '2026-11-18T10:00:00.000Z', { title: 'Exp B' }),
            corrections: [],
            results: [{ ...node(6, '2026-11-19T10:00:00.000Z', { outcome: 'inconclusive' }), corrections: [] }],
          },
          { ...node(7, '2026-11-26T21:02:00.000Z', { title: 'Exp C' }), corrections: [], results: [] },
        ],
      },
      { ...node(8, '2026-11-12T13:00:00.000Z', { title: 'Q two' }), corrections: [], experiments: [] },
    ],
    gaps: [
      { seq: 7, gap: 'no-result' },
      { seq: 8, gap: 'no-experiment' },
    ],
    chain: { count: 8, lastSeq: 8, lastHash: HASH },
  };
}

function emptyPacket() {
  return {
    project: 'Empty', month: '2026-12', timeZone: 'UTC',
    counts: { uncertainty: 0, experiment: 0, result: 0, correction: 0 },
    uncertainties: [], gaps: [], chain: { count: 0, lastSeq: 0, lastHash: null },
  };
}

function mainOf(html) {
  return html.slice(html.indexOf('<main>'), html.indexOf('</main>'));
}
function asideOf(html) {
  return html.slice(html.indexOf('<aside'), html.indexOf('</aside>'));
}
const count = (s, sub) => s.split(sub).length - 1;

test('esc escapes each character exactly once', () => {
  assert.equal(esc(`&<>"'`), '&amp;&lt;&gt;&quot;&#39;');
  assert.equal(esc('&lt;'), '&amp;lt;');
  assert.equal(esc(null), '');
});

test('document shell, notice and forbidden constructs', () => {
  const html = renderHtml(samplePacket());
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(html.includes('<html lang="en-CA">'));
  assert.ok(html.includes('name="viewport"'));
  assert.equal(count(html, '<style>'), 1);
  assert.ok(html.includes('@media print'));
  for (const bad of ['<script', '<link', '<img', 'href=', 'src=', 'url(', '@import']) {
    assert.ok(!html.includes(bad), bad);
  }
  assert.equal(count(html, NOTICE), 1);
  assert.ok(html.includes(`<p class="notice">${NOTICE}</p>`));
  assert.equal(/eligib|qualif|guarantee|approved|refund/i.test(html.replace(NOTICE, '')), false);
});

test('shows project, month, zone, counts, entries, chain', () => {
  const html = renderHtml(samplePacket());
  assert.ok(html.includes('<h1 class="proj">Route planner</h1>'));
  assert.ok(html.includes('<title>Route planner: November 2026</title>'));
  assert.ok(html.includes('<b>November 2026</b>Dates in America/Toronto, times in UTC'));
  assert.ok(html.includes('<dt>2</dt><dd>uncertainties</dd><dt>3</dt><dd>experiments</dd><dt>2</dt><dd>results</dd><dt>1</dt><dd>correction</dd>'));
  assert.ok(html.includes('Uncertainty · No. 1 · Wed 28 Oct · 14:05 UTC · Ann'));
  assert.ok(html.includes('Experiment · No. 2 · Tue 3 Nov · 18:40 UTC · Ann'));
  assert.ok(html.includes('No. 3 · Tue 17 Nov · 22:48 UTC · Ann'));
  assert.ok(html.includes('Correction · No. 4 · Tue 24 Nov · 15:20 UTC · Ann'));
  assert.ok(html.includes('8 entries; newest No. 8'));
  assert.ok(html.includes(`<p class="hash">${HASH}</p>`));
  assert.ok(html.includes('<span class="ref">r1</span> <span class="sep">·</span> <span class="ref">r2</span>'));
});

test('outcomes: shape plus word, main shows only occurring words, legend in aside', () => {
  const html = renderHtml(samplePacket());
  const main = mainOf(html);
  assert.ok(main.includes('<span class="mk mk-failed" aria-hidden="true"></span>Failed'));
  assert.ok(main.includes('<span class="mk mk-inconclusive" aria-hidden="true"></span>Inconclusive'));
  assert.ok(!main.includes('Worked'));
  assert.ok(!main.includes('mk-worked'));
  const aside = asideOf(html);
  for (const w of ['Worked', 'Failed', 'Inconclusive']) assert.ok(aside.includes(w));
  assert.ok(aside.includes('class="legend"'));

  const p = samplePacket();
  p.uncertainties[0].experiments[0].results[0].outcome = 'worked';
  const worked = renderHtml(p);
  assert.ok(mainOf(worked).includes('<span class="mk mk-worked" aria-hidden="true"></span>Worked'));
  assert.ok(!mainOf(worked).includes('>Failed'));
});

test('Recorded earlier tag exactly where inMonth is false', () => {
  const html = renderHtml(samplePacket());
  // uncertainty 1 and correction 4
  assert.equal(count(html, 'Recorded earlier'), 2);
  assert.ok(html.includes('<span class="tag">Recorded earlier · October</span>'));
  const p = samplePacket();
  p.uncertainties[0].inMonth = true;
  p.uncertainties[0].experiments[0].inMonth = false;
  p.uncertainties[0].experiments[0].results[0].inMonth = false;
  const h2 = renderHtml(p);
  assert.equal(count(h2, 'Recorded earlier'), 3);
  const p3 = samplePacket();
  p3.uncertainties[0].corrections = [];
  p3.uncertainties[0].experiments[0].results[0].corrections = [];
  p3.uncertainties[0].inMonth = true;
  assert.equal(count(renderHtml(p3), 'Recorded earlier'), 0);
});

test('tag for an earlier-year uncertainty names the year', () => {
  const p = samplePacket();
  p.uncertainties[0].localDate = '2025-12-31';
  assert.ok(renderHtml(p).includes('Recorded earlier · December 2025'));
});

test('gaps: both kinds in the main column and the Still open list', () => {
  const html = renderHtml(samplePacket());
  const main = mainOf(html);
  assert.equal(count(main, 'No result recorded yet'), 1);
  assert.equal(count(main, 'No experiment recorded yet'), 1);
  const aside = asideOf(html);
  assert.ok(aside.includes('Still open'));
  assert.ok(aside.includes('<p>No. 7 has no result yet.</p>'));
  assert.ok(aside.includes('<p>No. 8 has no experiment yet.</p>'));
  // gap text sits under the right node
  const exp7 = main.slice(main.indexOf('Exp C'));
  assert.ok(exp7.indexOf('No result recorded yet') > 0);
  const p = samplePacket();
  p.gaps = [];
  const none = renderHtml(p);
  assert.ok(!none.includes('recorded yet'));
  assert.ok(!none.includes('has no result yet'));
});

test('empty month renders a full page with the plain line', () => {
  const html = renderHtml(emptyPacket());
  assert.ok(html.includes('Nothing recorded this month.'));
  assert.ok(html.includes('<h1 class="proj">Empty</h1>'));
  assert.ok(html.includes('December 2026'));
  assert.ok(html.includes('0 entries'));
  assert.ok(html.includes(NOTICE));
  assert.ok(html.endsWith('</html>\n'));
  assert.ok(!samplePacket() || !renderHtml(samplePacket()).includes('Nothing recorded this month.'));
});

test('hostile text is escaped in every field', () => {
  const evil = `<script>alert("x")</script><img onerror=y> &lt; & <a h="z"> <link> @imp`;
  const escaped = esc(evil);
  const p = samplePacket();
  p.project = evil;
  p.timeZone = evil;
  p.chain.lastHash = evil;
  const u = p.uncertainties[0];
  const e = u.experiments[0];
  const r = e.results[0];
  const c = r.corrections[0];
  const fill = (n, fields) => { for (const f of fields) n[f] = evil; n.refs = [evil, evil]; };
  fill(u, ['author', 'title', 'detail']);
  fill(e, ['author', 'title', 'detail']);
  fill(r, ['author', 'detail']);
  fill(c, ['author', 'detail']);
  u.corrections = [{ ...c }];
  e.corrections = [{ ...c }];
  p.uncertainties[1].title = evil;
  const html = renderHtml(p);
  for (const bad of ['<script', '<img', 'href=', 'src=', 'url(', '@import', '<link']) {
    assert.ok(!html.includes(bad), bad);
  }
  assert.ok(!html.includes('alert("x")'));
  
  assert.ok(html.includes(escaped));
  // each user string is escaped once: no double escaping of the entities we produced
  assert.ok(!html.includes('&amp;amp;'));
  assert.ok(!html.includes('&amp;lt;script'));
  assert.ok(html.includes('&amp;lt;')); // the user's own "&lt;" text shown literally
  // project in title and heading, zone in the month line
  assert.ok(html.includes(`<h1 class="proj">${escaped}</h1>`));
  assert.ok(html.includes(`<title>${escaped}: November 2026</title>`));
  assert.ok(html.includes(`times in UTC`) && html.includes(`Dates in ${escaped}`));
  assert.ok(html.includes(`<p class="hash">${escaped}</p>`));
});

test('hostile outcome, date, at, month and gap values stay inert', () => {
  const evil = '<b onclick="x">';
  const p = samplePacket();
  const r = p.uncertainties[0].experiments[0].results[0];
  r.outcome = evil;
  r.localDate = evil;
  r.at = evil;
  p.month = evil;
  p.uncertainties[0].localDate = evil;
  p.gaps = [{ seq: evil, gap: 'no-result' }];
  const html = renderHtml(p);
  assert.ok(!html.includes(evil));
  assert.ok(!html.includes('<b onclick'));
  assert.ok(html.includes('&lt;b onclick=&quot;x&quot;&gt;'));
});

test('newlines in detail are kept and shown pre-wrap', () => {
  const p = samplePacket();
  p.uncertainties[0].detail = 'line one\nline two';
  const html = renderHtml(p);
  assert.ok(html.includes('line one\nline two'));
  assert.ok(html.includes('.detail{white-space:pre-wrap'));
});

test('dates use fixed English names, independent of locale and zone', () => {
  assert.equal(formatDate('2026-11-17'), 'Tue 17 Nov');
  assert.equal(formatDate('2026-02-29'), '2026-02-29'); // not a real date: shown as text
  assert.equal(formatDate('2024-02-29'), 'Thu 29 Feb');
  assert.equal(formatDate('2026-01-01'), 'Thu 1 Jan');
  assert.equal(monthName('2026-11'), 'November 2026');
  assert.equal(monthName('2026-12-05', false), 'December');
  assert.equal(monthName('2026-13'), '2026-13');
  assert.equal(utcTime('2026-11-17T22:48:03.123Z'), '22:48 UTC');
  assert.equal(utcTime('junk'), '');
  const saved = process.env.TZ;
  try {
    process.env.TZ = 'Pacific/Kiritimati';
    const a = renderHtml(samplePacket());
    process.env.TZ = 'America/Los_Angeles';
    const b = renderHtml(samplePacket());
    assert.equal(a, b);
    assert.ok(a.includes('Wed 28 Oct'));
  } finally {
    if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved;
  }
});

test('output is deterministic and the packet is not mutated', () => {
  const p = samplePacket();
  const before = JSON.stringify(p);
  const a = renderHtml(p);
  const b = renderHtml(p);
  assert.equal(a, b);
  assert.equal(JSON.stringify(p), before);
  assert.equal(renderHtml(JSON.parse(before)), a);
});

test('singular and plural count labels', () => {
  const p = emptyPacket();
  p.counts = { uncertainty: 1, experiment: 0, result: 1, correction: 5 };
  const html = renderHtml(p);
  assert.ok(html.includes('<dt>1</dt><dd>uncertainty</dd><dt>0</dt><dd>experiments</dd><dt>1</dt><dd>result</dd><dt>5</dt><dd>corrections</dd>'));
});

test('markup is balanced for the main tags', () => {
  const html = renderHtml(samplePacket());
  for (const t of ['section', 'ul', 'li', 'div', 'p', 'aside', 'main', 'dl']) {
    assert.equal(count(html, `<${t}`) - count(html, `<${t}`) + count(html, `</${t}>`), count(html.replace(new RegExp(`<${t}(?=[\\s>])`, 'g'), `<${t}`), `</${t}>`));
    const opens = (html.match(new RegExp(`<${t}[\\s>]`, 'g')) ?? []).length;
    assert.equal(opens, count(html, `</${t}>`), t);
  }
});

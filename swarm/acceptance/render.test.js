import test from "node:test";
import assert from "node:assert/strict";
import { renderHtml } from "../src/render.js";

const NOTICE = "This is a record of work, kept as it happened. It gives no opinion on whether the work is eligible for any tax credit, and it files nothing. Changing or removing an earlier entry is detected; removing the newest entries is not, unless an earlier packet was kept.";
const HOSTILE = `<script>alert(1)</script>"><img src=x onerror=1>'&amp;`;
const ESC = `&lt;script&gt;alert(1)&lt;/script&gt;&quot;&gt;&lt;img src=x onerror=1&gt;&#39;&amp;amp;`;
const mk = (f) => `S${f}${HOSTILE}E${f}`;
const node = (seq, extra = {}) => ({ seq, at: `2026-11-0${seq}T10:30:00.000Z`, localDate: `2026-11-0${seq}`, inMonth: true, author: "Ann", detail: "Plain detail.", refs: [], corrections: [], ...extra });
const sample = () => ({
  project: "Proj", month: "2026-11", timeZone: "America/Toronto",
  counts: { uncertainty: 1, experiment: 2, result: 1, correction: 1 },
  uncertainties: [node(1, { inMonth: false, title: "Question one", experiments: [
    node(2, { title: "Exp A", results: [node(3, { outcome: "worked", detail: "Line one\nLine two", refs: ["notes/a.md", "https://example.invalid/x"], corrections: [node(4, { detail: "Fixed figure." })] })] }),
    node(5, { title: "Exp B", results: [] })] })],
  gaps: [{ seq: 5, gap: "no-result" }],
  chain: { count: 5, lastSeq: 5, lastHash: "a".repeat(64) },
});
const hostile = () => {
  const p = sample(); const u = p.uncertainties[0], e = u.experiments[0], r = e.results[0], c = r.corrections[0];
  p.project = mk("project");
  Object.assign(u, { author: mk("uauthor"), title: mk("utitle"), detail: mk("udetail"), refs: [mk("uref")] });
  Object.assign(e, { author: mk("eauthor"), title: mk("etitle"), detail: mk("edetail"), refs: [mk("eref")] });
  Object.assign(r, { author: mk("rauthor"), detail: mk("rdetail"), refs: [mk("rref")] });
  Object.assign(c, { author: mk("cauthor"), detail: mk("cdetail"), refs: [mk("cref")] });
  return p;
};

test("every user string is escaped exactly once, none appears raw", () => {
  const html = renderHtml(hostile());
  for (const f of ["project", "uauthor", "utitle", "udetail", "uref", "eauthor", "etitle", "edetail", "eref", "rauthor", "rdetail", "rref", "cauthor", "cdetail", "cref"]) {
    const found = [...html.matchAll(new RegExp(`S${f}([\\s\\S]*?)E${f}`, "g"))].map((m) => m[1]);
    assert.ok(found.length >= 1, `${f} is shown`);
    for (const x of found) assert.equal(x, ESC, f);
  }
  assert.ok(!html.includes("<script"), "no raw script");
  assert.ok(!html.includes("<img"), "no raw img");
});
test("plain sample: no script, link, source, url, import", () => {
  const html = renderHtml(sample());
  for (const bad of ["<script", "<link", "<img", "href=", "src=", "url(", "@import", "<iframe"]) assert.ok(!html.toLowerCase().includes(bad), bad);
  assert.ok(html.includes("https://example.invalid/x"), "a typed URL stays as plain text");
  assert.ok(html.startsWith("<!doctype html>") || html.toLowerCase().startsWith("<!doctype html>"));
  assert.match(html, /<html[^>]*lang="en-CA"/);
  assert.match(html, /<meta[^>]*name="viewport"/);
  assert.equal((html.match(/<style/g) || []).length, 1);
  assert.match(html, /pre-wrap/);
  assert.match(html, /@media print/);
});
test("shows the facts", () => {
  const html = renderHtml(sample());
  const text = html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  for (const s of ["Proj", "2026", "America/Toronto", "Question one", "Exp A", "Exp B", "Ann", "Plain detail.", "Fixed figure.", "notes/a.md", "No. 1", "No. 3", "No. 4", "No. 5", "Tue 3 Nov", "10:30 UTC", "Worked", "Recorded earlier", "No result recorded yet", "No. 5 has no result yet.", "a".repeat(64)]) assert.ok(text.includes(s), s);
  assert.ok(html.includes("Line one\nLine two"), "newlines in detail are kept");
});
test("each outcome has its word in the main column; the other words are absent there", () => {
  for (const [o, word] of [["worked", "Worked"], ["failed", "Failed"], ["inconclusive", "Inconclusive"]]) {
    const p = sample(); p.uncertainties[0].experiments[0].results[0].outcome = o;
    const html = renderHtml(p).replace(/<style[\s\S]*?<\/style>/g, "").replace(/<aside[\s\S]*?<\/aside>/, ""); // the side column may list all three words as a legend
    assert.ok(html.includes(word), o);
    for (const other of ["Worked", "Failed", "Inconclusive"].filter((w) => w !== word)) assert.ok(!html.includes(other), `${o} page shows ${other}`);
  }
});
test("gap text for both kinds; not shown when there is no gap", () => {
  const p = sample(); p.gaps = [{ seq: 1, gap: "no-experiment" }, { seq: 5, gap: "no-result" }]; p.uncertainties[0].experiments = [];
  const html = renderHtml(p);
  assert.ok(html.includes("No experiment recorded yet")); assert.ok(html.includes("No. 1 has no experiment yet."));
  const q = sample(); q.gaps = []; q.uncertainties[0].experiments[1].results = [node(6, { outcome: "failed" })];
  const h2 = renderHtml(q);
  assert.ok(!h2.includes("recorded yet")); assert.ok(!h2.includes("has no result yet"));
});
test("notice is exact and the rest has no opinion words", () => {
  const html = renderHtml(sample());
  assert.ok(html.includes(NOTICE));
  const rest = html.split(NOTICE).join("").replace(/<style[\s\S]*?<\/style>/g, "");
  assert.doesNotMatch(rest, /eligib|qualif|guarantee|approved|refund/i);
});
test("deterministic, input not changed, empty month renders", () => {
  const p = sample(); const copy = structuredClone(p);
  assert.equal(renderHtml(p), renderHtml(p)); assert.deepEqual(p, copy);
  const empty = { project: "Proj", month: "2026-09", timeZone: "UTC", counts: { uncertainty: 0, experiment: 0, result: 0, correction: 0 }, uncertainties: [], gaps: [], chain: { count: 0, lastSeq: 0, lastHash: null } };
  const html = renderHtml(empty);
  assert.ok(html.includes("Nothing recorded this month.")); assert.ok(html.includes(NOTICE)); assert.ok(html.includes("</html>"));
});

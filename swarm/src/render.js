/**
 * Renders the monthly packet (CONTRACTS.md section 3) as one HTML document
 * (CONTRACTS.md section 4, DESIGN.md direction B "Thread"). Pure, no imports.
 * @module render
 */

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const OUTCOMES = {
  worked: 'Worked',
  failed: 'Failed',
  inconclusive: 'Inconclusive',
};

const NOTICE =
  'This is a record of work, kept as it happened. It gives no opinion on whether the work is eligible for any tax credit, and it files nothing. Changing or removing an earlier entry is detected; removing the newest entries is not, unless an earlier packet was kept.';

const CSS = `*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0}
.detail{white-space:pre-wrap;overflow-wrap:anywhere}
.ref,.hash{overflow-wrap:anywhere}
.num{font-variant-numeric:tabular-nums}
.mk{display:inline-block;width:.72em;height:.72em;border-radius:50%;vertical-align:-.02em;margin-right:.35em;border:2px solid currentColor}
.mk-worked{background:currentColor}
.mk-failed{background:transparent}
.mk-inconclusive{background:linear-gradient(90deg,currentColor 50%,transparent 50%)}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}

:root{--bg:#f1f4f0;--step:#e3e9e2;--ink:#14221c;--mid:#4d5f56;--green:#2d5e4d;--green-2:#9db8ab;--accent:#b5600c;
--sans:Carlito,"Avenir Next","Segoe UI",sans-serif;--mono:ui-monospace,"JetBrains Mono",Menlo,Consolas,monospace}
body{background:var(--bg);color:var(--ink);font:16px/1.55 var(--sans)}
.wrap{max-width:1200px;margin:0 auto;padding:40px 48px 64px;display:grid;grid-template-columns:280px minmax(0,1fr);gap:56px}
aside{font-size:15px}
.kicker{font:600 12px/1.3 var(--sans);letter-spacing:.1em;text-transform:uppercase;color:var(--mid);margin:0}
.proj{font-size:24px;line-height:1.25;font-weight:600;margin:8px 0 4px}
.firm{color:var(--mid);margin:0}
.month{font-size:15px;margin:18px 0 0;color:var(--mid)}.month b{display:block;color:var(--ink);font-size:20px}
dl.counts{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:22px 0 0;padding:16px;background:var(--step);border-radius:10px}
dl.counts dt{font:700 18px/1.3 var(--mono);text-align:right}dl.counts dd{margin:0;line-height:1.7}
.side-h{font:600 12px/1.3 var(--sans);letter-spacing:.1em;text-transform:uppercase;color:var(--mid);margin:26px 0 6px}
.side p{margin:0}.side .side-h{margin:26px 0 6px}.hash{font:12px/1.5 var(--mono);color:var(--mid);margin-top:4px!important}
.legend{list-style:none;margin:0;padding:0;line-height:1.9}.legend .mk{color:var(--green)}
.thread{margin:0 0 48px}
.q-meta{font:13px/1.4 var(--mono);color:var(--mid);margin:0 0 6px}
.q{font-size:26px;line-height:1.25;font-weight:600;margin:0 0 8px;max-width:30ch;text-wrap:balance}
.q-detail{margin:0;max-width:64ch}
.branch{list-style:none;margin:18px 0 0 10px;padding:0 0 0 0;position:relative}
.branch>li{position:relative;padding:0 0 22px 34px}
.branch>li::before{content:"";position:absolute;left:0;top:0;bottom:0;width:2px;background:var(--green-2)}
.branch>li:last-child::before{bottom:auto;height:14px}
.branch>li::after{content:"";position:absolute;left:0;top:13px;width:24px;height:2px;background:var(--green-2)}
.exp-t{font-weight:600;font-size:18px;margin:0 0 2px}
.meta{font:13px/1.4 var(--mono);color:var(--mid);margin:0 0 4px}
.e-detail{margin:0;max-width:62ch}
.res{margin:12px 0 0;padding:12px 16px;background:#fff;border-radius:10px;max-width:66ch}
.res .oc{font-weight:600;color:var(--green);margin:0 0 2px}
.res .detail{margin:0}
.refs{margin:6px 0 0;font:13px/1.5 var(--mono);color:var(--mid)}.refs .lab{font-weight:700;margin-right:4px}
.corr{margin:10px 0 0;padding-top:10px;border-top:1px dashed var(--green-2)}
.corr b{font-weight:600}
.openend{margin:12px 0 0;display:flex;align-items:center;gap:10px;color:var(--accent);font-weight:600}
.openend .ring{width:16px;height:16px;border:2px dashed var(--accent);border-radius:50%}
.earlier{color:var(--mid)}
.tag{display:inline-block;font:600 11px/1 var(--sans);letter-spacing:.06em;text-transform:uppercase;padding:5px 8px;border-radius:999px;background:var(--step);color:var(--mid);margin-left:6px;vertical-align:2px}
.notice{grid-column:1/-1;margin:0;padding:18px 0 0;font-size:14px;color:var(--mid);max-width:76ch;border-top:1px solid var(--green-2)}
@media (max-width:820px){
 .wrap{grid-template-columns:1fr;gap:28px;padding:24px 16px 48px}
 .q{font-size:22px}
 .branch{margin-left:4px}.branch>li{padding-left:26px}.branch>li::after{width:16px}
 dl.counts{grid-template-columns:auto 1fr auto 1fr}
 .side-legend{display:none}
}
@media print{body{background:#fff}.wrap{display:block;padding:0}.res{background:#f4f4f4}.thread{break-inside:avoid-page}}`;

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/**
 * Escapes text for HTML, each special character exactly once.
 * @param {unknown} value Any value; null and undefined become the empty string.
 * @returns {string} Escaped text.
 */
export function esc(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

/**
 * Formats a local date such as "2026-11-17" as "Tue 17 Nov" with fixed English
 * names, computed with Date.UTC (never the machine's locale or zone).
 * @param {unknown} localDate A "YYYY-MM-DD" string.
 * @returns {string} Plain text (not escaped); the input as text if it is not a real date.
 */
export function formatDate(localDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(localDate));
  if (!m) return String(localDate ?? '');
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) {
    return String(localDate);
  }
  return `${WEEKDAYS[t.getUTCDay()]} ${d} ${MONTHS_SHORT[mo - 1]}`;
}

/**
 * Names a month such as "2026-11" as "November 2026" (or "November" when
 * withYear is false).
 * @param {unknown} ym A "YYYY-MM" string (a date "YYYY-MM-DD" also works).
 * @param {boolean} withYear Whether to append the year.
 * @returns {string} Plain text (not escaped); the input as text if it is not a month.
 */
export function monthName(ym, withYear = true) {
  const m = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(String(ym));
  const mo = m ? Number(m[2]) : 0;
  if (mo < 1 || mo > 12) return String(ym ?? '');
  return withYear ? `${MONTHS_LONG[mo - 1]} ${m[1]}` : MONTHS_LONG[mo - 1];
}

/**
 * Takes the UTC "HH:MM" from an ISO "at" string.
 * @param {unknown} at ISO timestamp such as "2026-11-17T22:48:03.000Z".
 * @returns {string} "22:48 UTC", or "" if the string has no time.
 */
export function utcTime(at) {
  const m = /^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})/.exec(String(at));
  return m ? `${m[1]} UTC` : '';
}

/**
 * Builds the "No. 7 · Tue 17 Nov · 22:48 UTC · Author" line text (escaped).
 * @param {string} label Leading word such as "Experiment"; may be empty.
 * @param {object} node Packet node.
 * @returns {string} Escaped text.
 */
export function metaText(label, node) {
  const parts = [];
  if (label) parts.push(label);
  parts.push(`No. ${node.seq}`, formatDate(node.localDate));
  const time = utcTime(node.at);
  if (time) parts.push(time);
  parts.push(node.author);
  return parts.map(esc).join(' · ');
}

/**
 * The "Recorded earlier" tag for a node that is not in the month.
 * @param {object} node Packet node.
 * @param {string} [suffix] Optional plain text after the words, e.g. a month.
 * @returns {string} HTML, or "" when the node is in the month.
 */
export function earlierTag(node, suffix = '') {
  if (node.inMonth !== false) return '';
  return `<span class="tag">Recorded earlier${suffix ? ` · ${esc(suffix)}` : ''}</span>`;
}

/**
 * The "Refs" paragraph; empty when there are no refs.
 * @param {unknown} refs Array of strings.
 * @returns {string} HTML.
 */
export function refsHtml(refs) {
  if (!Array.isArray(refs) || refs.length === 0) return '';
  const items = refs.map((r) => `<span class="ref">${esc(r)}</span>`).join(' <span class="sep">·</span> ');
  return `<p class="refs"><span class="lab">Refs</span> ${items}</p>`;
}

/**
 * The dashed amber "still open" line.
 * @param {string} text Fixed text.
 * @returns {string} HTML.
 */
function openEnd(text) {
  return `<p class="openend"><span class="ring" aria-hidden="true"></span>${esc(text)}</p>`;
}

/**
 * Corrections that sit inside the entry they correct.
 * @param {unknown} corrections Array of correction nodes.
 * @returns {string} HTML.
 */
export function correctionsHtml(corrections) {
  if (!Array.isArray(corrections)) return '';
  return corrections
    .map(
      (c) =>
        `<div class="corr"><p class="meta num">${metaText('Correction', c)}${earlierTag(c)}</p>` +
        `<p class="detail">${esc(c.detail)}</p>${refsHtml(c.refs)}</div>`,
    )
    .join('');
}

/**
 * One result box: shape plus word, meta line, detail, refs, corrections.
 * @param {object} r Result node.
 * @returns {string} HTML.
 */
export function resultHtml(r) {
  const word = Object.hasOwn(OUTCOMES, r.outcome) ? OUTCOMES[r.outcome] : null;
  const mark = word ? `<span class="mk mk-${r.outcome}" aria-hidden="true"></span>` : '';
  return (
    `<div class="res"><p class="oc">${mark}${esc(word ?? r.outcome)}</p>` +
    `<p class="meta num">${metaText('', r)}${earlierTag(r)}</p>` +
    `<p class="detail">${esc(r.detail)}</p>${refsHtml(r.refs)}${correctionsHtml(r.corrections)}</div>`
  );
}

/**
 * One experiment as a list item on the branch.
 * @param {object} e Experiment node.
 * @param {Set<number>} noResult Seq numbers of experiments with no result.
 * @returns {string} HTML.
 */
export function experimentHtml(e, noResult) {
  const results = (e.results ?? []).map(resultHtml).join('');
  const open = noResult.has(e.seq) ? openEnd('No result recorded yet') : '';
  return (
    `<li><p class="exp-t">${esc(e.title)}${earlierTag(e)}</p>` +
    `<p class="meta num">${metaText('Experiment', e)}</p>` +
    `<p class="e-detail detail">${esc(e.detail)}</p>${refsHtml(e.refs)}` +
    `${correctionsHtml(e.corrections)}${results}${open}</li>`
  );
}

/**
 * One uncertainty as a question section with its branch of experiments.
 * @param {object} u Uncertainty node.
 * @param {Set<number>} noExperiment Seq numbers of uncertainties with no experiment.
 * @param {Set<number>} noResult Seq numbers of experiments with no result.
 * @param {string} month Packet month "YYYY-MM".
 * @returns {string} HTML.
 */
export function uncertaintyHtml(u, noExperiment, noResult, month) {
  const sameYear = String(u.localDate).slice(0, 4) === String(month).slice(0, 4);
  const tag = earlierTag(u, monthName(u.localDate, !sameYear));
  const exps = u.experiments ?? [];
  const branch = exps.length
    ? `<ul class="branch">${exps.map((e) => experimentHtml(e, noResult)).join('')}</ul>`
    : '';
  const open = noExperiment.has(u.seq) ? openEnd('No experiment recorded yet') : '';
  return (
    `<section class="thread"><p class="q-meta num">${metaText('Uncertainty', u)}${tag}</p>` +
    `<h2 class="q">${esc(u.title)}</h2><p class="q-detail detail">${esc(u.detail)}</p>` +
    `${refsHtml(u.refs)}${correctionsHtml(u.corrections)}${open}${branch}</section>`
  );
}

/**
 * The four counts as a definition list.
 * @param {object} counts Packet counts.
 * @returns {string} HTML.
 */
export function countsHtml(counts) {
  const c = counts ?? {};
  const rows = [
    ['uncertainty', 'uncertainties', c.uncertainty],
    ['experiment', 'experiments', c.experiment],
    ['result', 'results', c.result],
    ['correction', 'corrections', c.correction],
  ];
  const body = rows
    .map(([one, many, n]) => `<dt>${esc(n ?? 0)}</dt><dd>${one === many || n === 1 ? one : many}</dd>`)
    .join('');
  return `<dl class="counts num">${body}</dl>`;
}

/**
 * The "Still open" lines for the side column.
 * @param {unknown} gaps Packet gaps.
 * @returns {string} HTML.
 */
export function openListHtml(gaps) {
  const list = Array.isArray(gaps) ? gaps : [];
  const lines = list
    .map((g) => {
      if (g.gap === 'no-result') return `<p>No. ${esc(g.seq)} has no result yet.</p>`;
      if (g.gap === 'no-experiment') return `<p>No. ${esc(g.seq)} has no experiment yet.</p>`;
      return '';
    })
    .join('');
  return `<p class="side-h">Still open</p>${lines || '<p>Nothing is open.</p>'}`;
}

/**
 * The chain fingerprint block for the side column.
 * @param {object} chain Packet chain.
 * @returns {string} HTML.
 */
export function chainHtml(chain) {
  const c = chain ?? {};
  const n = c.count ?? 0;
  const head = '<p class="side-h">Chain</p>';
  if (!n) return `${head}<p class="num">0 entries</p>`;
  const line = `${esc(n)} ${n === 1 ? 'entry' : 'entries'}; newest No. ${esc(c.lastSeq)}`;
  return `${head}<p class="num">${line}</p><p class="hash">${esc(c.lastHash)}</p>`;
}

const LEGEND =
  '<div class="side-legend"><p class="side-h">Results</p>' +
  '<ul class="legend"><li><span class="mk mk-worked" aria-hidden="true"></span>Worked</li>' +
  '<li><span class="mk mk-failed" aria-hidden="true"></span>Failed</li>' +
  '<li><span class="mk mk-inconclusive" aria-hidden="true"></span>Inconclusive</li></ul></div>';

/**
 * Renders a monthly packet as one complete HTML document.
 * Same packet gives the same string; nothing reads the clock, locale or zone.
 * @param {object} packet The object returned by monthlyPacket (CONTRACTS.md section 3).
 * @returns {string} The HTML document.
 */
export function renderHtml(packet) {
  const p = packet ?? {};
  const gaps = Array.isArray(p.gaps) ? p.gaps : [];
  const noExperiment = new Set(gaps.filter((g) => g.gap === 'no-experiment').map((g) => g.seq));
  const noResult = new Set(gaps.filter((g) => g.gap === 'no-result').map((g) => g.seq));
  const threads = (p.uncertainties ?? []).map((u) => uncertaintyHtml(u, noExperiment, noResult, p.month));
  const main = threads.length
    ? threads.join('\n')
    : '<p class="q-detail">Nothing recorded this month.</p>';
  const month = monthName(p.month);
  return `<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.project)}: ${esc(month)}</title>
<style>
${CSS}
</style>
</head>
<body>
<div class="wrap">
<aside class="side">
<p class="kicker">Evidence log · monthly packet</p>
<h1 class="proj">${esc(p.project)}</h1>
<p class="month"><b>${esc(month)}</b>Dates in ${esc(p.timeZone)}, times in UTC</p>
${countsHtml(p.counts)}
${openListHtml(gaps)}
${LEGEND}
${chainHtml(p.chain)}
</aside>
<main>
${main}
</main>
<p class="notice">${NOTICE}</p>
</div>
</body>
</html>
`;
}

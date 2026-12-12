const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const OFFSET_RE = /^[+-]/;

/**
 * Build a date formatter for a zone, never using the machine's zone.
 * @param {string} timeZone IANA zone name.
 * @returns {Intl.DateTimeFormat}
 */
function makeFormatter(timeZone) {
  if (OFFSET_RE.test(timeZone)) {
    throw new RangeError(`Invalid time zone: ${timeZone}`);
  }
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

/**
 * Local calendar parts of an ISO instant in the formatter's zone.
 * @param {Intl.DateTimeFormat} formatter
 * @param {string} at ISO timestamp.
 * @returns {{ year: number, month: number, localDate: string, key: number }}
 */
function localParts(formatter, at) {
  if (typeof at !== 'string') throw new RangeError('Entry "at" must be a string');
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) throw new RangeError(`Bad entry time: ${at}`);
  const found = {};
  for (const part of formatter.formatToParts(date)) found[part.type] = part.value;
  const year = Number(found.year);
  const month = Number(found.month);
  const yearText = String(year).padStart(4, '0');
  return {
    year,
    month,
    localDate: `${yearText}-${found.month}-${found.day}`,
    key: year * 100 + month,
  };
}

/**
 * Copy the fields every packet entry shares.
 * @param {object} entry Stored entry.
 * @param {{ localDate: string }} local Local parts.
 * @param {boolean} inMonth Whether the entry is in the packet month.
 * @returns {object}
 */
function base(entry, local, inMonth) {
  return {
    seq: entry.seq,
    at: entry.at,
    localDate: local.localDate,
    inMonth,
    author: entry.author,
    ...(entry.kind === 'uncertainty' || entry.kind === 'experiment' ? { title: entry.title } : {}),
    detail: entry.detail,
    refs: Array.isArray(entry.refs) ? [...entry.refs] : [],
  };
}

/**
 * Add an entry to a list kept in a map under a key.
 * @param {Map<number, object[]>} map
 * @param {number} key
 * @param {object} item
 */
function push(map, key, item) {
  const list = map.get(key);
  if (list) list.push(item);
  else map.set(key, [item]);
}

/**
 * Prepare in-cutoff entries with their local info.
 * @param {object[]} entries
 * @param {Intl.DateTimeFormat} formatter
 * @param {number} monthKey
 * @returns {object[]} Records of { entry, local, inMonth }.
 */
function prepare(entries, formatter, monthKey) {
  const records = [];
  for (const entry of entries) {
    if (entry === null || typeof entry !== 'object') continue;
    const local = localParts(formatter, entry.at);
    if (local.key > monthKey) continue;
    records.push({ entry, local, inMonth: local.key === monthKey });
  }
  return records.sort((a, b) => a.entry.seq - b.entry.seq);
}

/**
 * Group records by kind and attach children by `about`.
 * @param {object[]} records
 * @returns {{ bySeq: Map<number, object>, children: Map<number, object[]>, corrections: Map<number, object[]> }}
 */
function index(records) {
  const bySeq = new Map();
  for (const rec of records) bySeq.set(rec.entry.seq, rec);
  const children = new Map();
  const corrections = new Map();
  for (const rec of records) {
    const { kind, about, seq } = rec.entry;
    const parent = bySeq.get(about);
    if (!parent || !(about < seq)) continue;
    if (kind === 'correction' && parent.entry.kind !== 'correction') push(corrections, about, rec);
    else if (kind === 'experiment' && parent.entry.kind === 'uncertainty') push(children, about, rec);
    else if (kind === 'result' && parent.entry.kind === 'experiment') push(children, about, rec);
  }
  return { bySeq, children, corrections };
}

/**
 * Count in-month entries by kind.
 * @param {object[]} records
 * @returns {{ uncertainty: number, experiment: number, result: number, correction: number }}
 */
function countKinds(records) {
  const counts = { uncertainty: 0, experiment: 0, result: 0, correction: 0 };
  for (const rec of records) {
    if (rec.inMonth && Object.hasOwn(counts, rec.entry.kind)) counts[rec.entry.kind] += 1;
  }
  return counts;
}

/**
 * Build the corrections list of a node (all up to cutoff).
 * @param {object} rec
 * @param {Map<number, object[]>} corrections
 * @returns {object[]}
 */
function correctionList(rec, corrections) {
  return (corrections.get(rec.entry.seq) || []).map((c) => base(c.entry, c.local, c.inMonth));
}

/**
 * Whether a node, a correction of it or a descendant is in the month.
 * @param {object} rec
 * @param {{ children: Map<number, object[]>, corrections: Map<number, object[]> }} idx
 * @returns {boolean}
 */
function isShown(rec, idx) {
  if (rec.inMonth) return true;
  if ((idx.corrections.get(rec.entry.seq) || []).some((c) => c.inMonth)) return true;
  return (idx.children.get(rec.entry.seq) || []).some((child) => isShown(child, idx));
}

/**
 * Build a shown result node.
 * @param {object} rec
 * @param {object} idx
 * @returns {object}
 */
function buildResult(rec, idx) {
  return { ...base(rec.entry, rec.local, rec.inMonth), outcome: rec.entry.outcome, corrections: correctionList(rec, idx.corrections) };
}

/**
 * Build a shown experiment node and record its gap.
 * @param {object} rec
 * @param {object} idx
 * @param {object[]} gaps Gap list to extend.
 * @returns {object}
 */
function buildExperiment(rec, idx, gaps) {
  const all = idx.children.get(rec.entry.seq) || [];
  if (all.length === 0) gaps.push({ seq: rec.entry.seq, gap: 'no-result' });
  return {
    ...base(rec.entry, rec.local, rec.inMonth),
    corrections: correctionList(rec, idx.corrections),
    results: all.filter((r) => isShown(r, idx)).map((r) => buildResult(r, idx)),
  };
}

/**
 * Build a shown uncertainty node and record gaps beneath it.
 * @param {object} rec
 * @param {object} idx
 * @param {object[]} gaps Gap list to extend.
 * @returns {object}
 */
function buildUncertainty(rec, idx, gaps) {
  const all = idx.children.get(rec.entry.seq) || [];
  if (all.length === 0) gaps.push({ seq: rec.entry.seq, gap: 'no-experiment' });
  return {
    ...base(rec.entry, rec.local, rec.inMonth),
    corrections: correctionList(rec, idx.corrections),
    experiments: all.filter((e) => isShown(e, idx)).map((e) => buildExperiment(e, idx, gaps)),
  };
}

/**
 * Describe the chain up to the cutoff.
 * @param {object[]} records
 * @returns {{ count: number, lastSeq: number, lastHash: string|null }}
 */
function chainInfo(records) {
  if (records.length === 0) return { count: 0, lastSeq: 0, lastHash: null };
  const last = records[records.length - 1].entry;
  return { count: records.length, lastSeq: last.seq, lastHash: last.hash };
}

/**
 * Validate the month and zone arguments and return the month key and formatter.
 * @param {unknown} month
 * @param {unknown} timeZone
 * @returns {{ monthKey: number, formatter: Intl.DateTimeFormat }}
 */
function checkArgs(month, timeZone) {
  if (typeof month !== 'string') throw new TypeError('month must be a string');
  if (typeof timeZone !== 'string') throw new TypeError('timeZone must be a string');
  const match = MONTH_RE.exec(month);
  if (!match) throw new RangeError(`month must be YYYY-MM: ${month}`);
  const formatter = makeFormatter(timeZone);
  return { monthKey: Number(match[1]) * 100 + Number(match[2]), formatter };
}

/**
 * Build the monthly evidence packet for a log. Pure; does not verify the log.
 * Entries whose local month (in `timeZone`) is after `month` are ignored.
 * A node is shown if it, one of its corrections or any descendant is in the month.
 * @param {{ project: string, entries: object[] }} log A stored log (section 2 shape).
 * @param {string} month Month as `YYYY-MM`.
 * @param {string} timeZone IANA time zone name, for example `America/Toronto`.
 * @returns {{ project: string, month: string, timeZone: string, counts: object,
 *   uncertainties: object[], gaps: {seq: number, gap: string}[],
 *   chain: {count: number, lastSeq: number, lastHash: string|null} }}
 * @throws {TypeError} For a wrong type of any argument.
 * @throws {RangeError} For a bad month, an invalid zone or an unreadable entry time.
 */
export function monthlyPacket(log, month, timeZone) {
  const { monthKey, formatter } = checkArgs(month, timeZone);
  if (log === null || typeof log !== 'object' || Array.isArray(log)) throw new TypeError('log must be an object');
  if (!Array.isArray(log.entries)) throw new TypeError('log.entries must be an array');
  const records = prepare(log.entries, formatter, monthKey);
  const idx = index(records);
  const gaps = [];
  const uncertainties = records
    .filter((rec) => rec.entry.kind === 'uncertainty' && isShown(rec, idx))
    .map((rec) => buildUncertainty(rec, idx, gaps));
  gaps.sort((a, b) => a.seq - b.seq);
  return {
    project: log.project,
    month,
    timeZone,
    counts: countKinds(records),
    uncertainties,
    gaps,
    chain: chainInfo(records),
  };
}

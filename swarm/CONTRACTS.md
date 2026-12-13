# Contract v1

**What this is for:** the interface every part of the SR&ED evidence log must meet. Builders work from this file only.
**Last made true:** 12 Dec 2026.

Common rules: ESM, Node 20+, only `node:` built-ins, JSDoc on every export, all functions pure except `bin/sred-log.mjs`.
A wrong type throws `TypeError`; a right type with a bad value (including a missing required field) throws `RangeError`.
Nothing reads the clock except `bin add`. Inputs are never mutated; results are new objects.

## 1. `src/entry.js`: `cleanEntry(input)`
Returns a new, cleaned entry. `input` not a plain object (null, array, number...) is a `TypeError`.

Allowed keys per `kind` (any other key, or an unknown `kind` string, is a `RangeError`; `kind` not a string is a `TypeError`):

| kind | keys (all required except `refs`) | `about` must point to (checked in `log.js`) |
|---|---|---|
| `uncertainty` | kind, author, title, detail, refs? | (no `about`) |
| `experiment` | kind, author, title, detail, about, refs? | an uncertainty |
| `result` | kind, author, detail, about, outcome, refs? | an experiment |
| `correction` | kind, author, detail, about, refs? | any entry that is not a correction |

- `outcome` is `"worked"`, `"failed"` or `"inconclusive"` (anything else: `RangeError`; not a string: `TypeError`).
- `about` is a number that is a positive safe integer (not a number: `TypeError`; other number: `RangeError`).
- `refs`: optional array of strings, at most 10, always present in the result (default `[]`). Not an array or a non-string item: `TypeError`; more than 10: `RangeError`.
- Every string (author, title, detail, each ref) is cleaned in this order: NFC normalise; `\r\n` and `\r` become `\n`; remove C0 controls (U+0000-001F) except `\n`, remove C1 controls (U+007F-009F) and bidi controls (U+202A-202E, U+2066-2069); in every field except `detail` also remove `\n`; trim (`String.prototype.trim`).
- Length after cleaning, counted in Unicode code points: author 1-80, title 1-120, detail 1-2000, each ref 1-200. Empty or longer is a `RangeError`. **Never cut text.**
- A missing required field (`undefined`) is a `RangeError`; a required string that is not a string is a `TypeError`.
- Idempotent: `cleanEntry(cleanEntry(x))` deep-equals `cleanEntry(x)`.

## 2. `src/log.js`
A log is `{ project: string, entries: StoredEntry[] }`. A stored entry is the cleaned entry plus `seq` (1-based; its position in `entries`), `at` (ISO string), `prev` (hash of the previous entry; 64 zeros for entry 1) and `hash` (64 lowercase hex).

- `emptyLog(project)`: `{ project, entries: [] }`. `project` is cleaned like a title (single line, 1-120 code points).
- `append(log, input, at)`: returns a new log with one more entry; the old log is untouched. Calls `cleanEntry`. `at` not a string: `TypeError`; `at` must equal `new Date(at).toISOString()` and not be earlier than the last entry's `at` (equal is allowed), else `RangeError`. `about` must name an existing entry (`seq` at most the current count) of the kind allowed by the table in section 1, else `RangeError`. Use `node:crypto` sha256. The hash recipe is yours, but it must cover the project name and every other field of the entry (including `prev`, `seq`, `at`).
- `verify(log)`: never throws, whatever it is given. Returns `{ ok: true, count }` or `{ ok: false, seq, reason }`. Walk the entries in order; for each entry check, in this order: `shape` (exact key set for its kind plus seq, at, prev, hash; right types; `seq` equals position; `hash` and `prev` are 64 lowercase hex; project is a string; `entries` is an array), `order` (`at` is canonical ISO and not earlier than the previous entry), `link` (`about` names an earlier entry of the right kind), `hash` (`prev` equals the previous entry's hash, 64 zeros for entry 1, and `hash` equals the recomputed hash). Report the first failure: `seq` is its position (1-based). A log that is not an object, or has a bad header or `entries`, is `{ ok:false, seq:0, reason:"shape" }`.
- `serialize(log)`: JSON Lines. Line 1 is `{"sredLog":1,"project":<string>}`, then one line per entry (`JSON.stringify` of the stored entry, same key order every time). Every line, the last too, ends with `\n`. Serialising a log after an append starts with exactly the bytes of the earlier serialisation.
- `parse(text)`: `text` not a string: `TypeError`. Empty text, a missing final newline, a blank line or a line that is not valid JSON: `SyntaxError`. A header that is not exactly `{sredLog:1, project:string}`: `RangeError`. Returns `{ project, entries }`. It does **not** verify; entry lines may be any JSON value.
- Removing the newest entries of a log is **not** detected by `verify` (a chain cannot see it). That is the stated limit.

## 3. `src/packet.js`: `monthlyPacket(log, month, timeZone)`
Pure, imports nothing, does not verify. `month` is a string `YYYY-MM` with month 01-12 (non-string: `TypeError`, other: `RangeError`). `timeZone` is a required IANA zone name (non-string: `TypeError`; not a valid zone: `RangeError`); the machine's own zone is never used. An entry's month and `localDate` come from its `at` in that zone (`Intl.DateTimeFormat`, 4-digit year, calendar `gregory`).

- **Cutoff:** entries whose local month is after `month` do not exist for the packet.
- A node (uncertainty, experiment or result) is **shown** if it, one of its corrections, or any of its descendants (experiments, results and their corrections) is in the month. A node that is not shown is left out.
- Returns:
```
{ project, month, timeZone,
  counts: { uncertainty, experiment, result, correction },   // entries in the month only
  uncertainties: [ { seq, at, localDate, inMonth, author, title, detail, refs,
      corrections: [ { seq, at, localDate, inMonth, author, detail, refs } ],
      experiments: [ { seq, at, localDate, inMonth, author, title, detail, refs, corrections: [...],
          results: [ { seq, at, localDate, inMonth, author, detail, refs, outcome, corrections: [...] } ] } ] } ],
  gaps: [ { seq, gap: "no-experiment" | "no-result" } ],
  chain: { count, lastSeq, lastHash } }
```
- Every shown node lists **all** its corrections up to the cutoff (each with its own `inMonth`). `inMonth` is whether that entry itself is in the month. Everything is ordered by `seq`.
- `gaps`: for every shown uncertainty with no experiment up to the cutoff, `no-experiment`; for every shown experiment with no result up to the cutoff, `no-result`; ordered by `seq`. Gaps are facts, not judgements.
- `chain`: `count` is the number of entries up to the cutoff, `lastSeq` the `seq` of the last of them, `lastHash` its hash; an empty chain is `{ count: 0, lastSeq: 0, lastHash: null }`.
- Entries appended later never change the packet of an earlier month.

## 4. `src/render.js`: `renderHtml(packet)`
Pure, imports nothing; same packet gives the same string. Input is the packet above. Output is one complete HTML document (`<!doctype html>`, `lang="en-CA"`, viewport meta, one inline `<style>`, print styles):

- No `<script`, no `<link`, no `<img`, no `href=`, no `src=`, no `url(`, no `@import`. A URL typed into a ref is plain text.
- Every user string (project, author, title, detail, refs) is HTML-escaped: `&` `&amp;`, `<` `&lt;`, `>` `&gt;`, `"` `&quot;`, `'` `&#39;`, each exactly once. Newlines in `detail` are kept as they are and shown with `white-space: pre-wrap`.
- Shows: project, month, time zone, the four counts, every shown entry with its number ("No. 7"), local date written as in the design (`Tue 3 Nov`: English weekday, day, short month, no year), UTC time (`16:12 UTC`), author, outcome as a shape plus a word, refs; the tag `Recorded earlier` on every shown node with `inMonth` false; for each gap the text `No result recorded yet` (under the experiment) or `No experiment recorded yet` (under the uncertainty); a "Still open" list in the side column (an `<aside>` element, which may also hold a legend of the three outcome words; the main column must show only the words of outcomes that occur) with one line per gap, `No. N has no result yet.` or `No. N has no experiment yet.`; the chain line (count, newest number, last hash).
- Visual design: `DESIGN.md` (direction B, "Thread"). No sideways scroll at 390 px.
- Outside the fixed notice below, the page must not contain the words `eligib`, `qualif`, `guarantee`, `approved`, `refund`.
- The fixed notice, exactly: `This is a record of work, kept as it happened. It gives no opinion on whether the work is eligible for any tax credit, and it files nothing. Changing or removing an earlier entry is detected; removing the newest entries is not, unless an earlier packet was kept.`
- An empty month still renders a full page with a plain "Nothing recorded this month." line.

## 5. `src/index.js` (the lead writes it)
Re-exports `cleanEntry`, `emptyLog`, `append`, `verify`, `serialize`, `parse`, `monthlyPacket`, `renderHtml`.

## 6. `bin/sred-log.mjs`
Run as `node bin/sred-log.mjs <command> [flags]`. Uses `node:util` `parseArgs`, `node:fs`, and `../src/index.js`. Exit 0 ok; 1 integrity failure (the file does not parse or verify); 2 usage or validation error. Errors are plain text on stderr, one line.
- `init --log F --project P`: creates the file with the header only; refuses (2) if the file exists.
- `add --log F --kind K --author A [--title T] --detail D [--about N] [--outcome O] [--ref R]...`: reads and verifies the file first (1 on failure, file untouched); stamps `new Date().toISOString()` (no flag sets the time); appends **only** the new line (`fs.appendFileSync`); prints the new `seq` and a newline to stdout. A time earlier than the last entry, or any validation failure: 2, file untouched.
- `verify --log F`: prints `ok <count>` and exits 0, or `broken at <seq>: <reason>` on stderr and exits 1 (a parse failure also exits 1).
- `export --log F --month M --tz Z --format html|json [--out FILE]`: verifies first (1 on failure, nothing written); writes to `--out` or stdout; `json` is the packet as `JSON.stringify(packet, null, 2)`. Bad month, zone or format: 2.

## 7. Demo
`demo/build.mjs` (lead) builds the log from `demo/sample-inputs.json` with made-up data, verifies it and writes the November 2026 `America/Toronto` packet to `demo/index.html`; `--check` exits 1 if the committed page differs.

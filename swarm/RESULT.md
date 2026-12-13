# Result: SR&ED evidence-log burst

**What this is for:** what the one-session burst achieved, what it did not, and the audit that shows the method was followed.
**Last made true:** 12 Dec 2026.

**Outcome: ACHIEVED inside the cap** (one build session, no extension). Hidden acceptance tests pass; demo page and pictures exist. Throwaway, sandbox only, made-up data.

## Numbers (observed)
| Step | Command | Result |
|---|---|---|
| Freeze (contracts + hidden tests, no code) | `npm --prefix swarm test` | 7 test files, 0 pass, 7 fail (as required) |
| First run after the builders' files were copied in unchanged | same | 143 tests (47 hidden + 96 the builders wrote), 142 pass, **1 fail** (a hidden test, see below) |
| After contract change 1 | same | **143 of 143 pass**; the hidden part alone, 47 of 47 |
| Root suite (untouched) | `npm test` | 101 of 101 pass (unchanged) |
| Demo page current | `node swarm/demo/build.mjs --check` | exit 0 |
| Mutants (18 hand-made, `node swarm/scripts/mutants.mjs`) | hidden tests on a copy outside the repository | **18 of 18 killed**, none survived |
| Pictures | `node swarm/scripts/screens.mjs DIR` | 390 px and 1280 px, no sideways scroll, no console error, no outside request |

Fix rounds used: 0 of 2. Contract changes: 1 of 2 (`swarm: contract change 1`): the hidden render test wanted the local date as ISO (`2026-11-03`), the contract and the picked design say `Tue 3 Nov`; the test was wrong, the builder was right. Builders' output was integrated unchanged.

## Audit (each with its command)
- Freeze commit is an ancestor of the first `src/` commit: `git merge-base --is-ancestor bd7dd60 47cd7fb` -> yes.
- Contract/acceptance commits after the freeze: `git log bd7dd60..HEAD --oneline -- swarm/CONTRACTS.md swarm/acceptance | wc -l` -> 1 (at most 2).
- No builder looked at the hidden tests: the four builder transcripts hold no tool call touching `/home/user`, the repository or `acceptance` (0 of 25 calls). "Hidden" means not in the builder's brief or folder; it is not a sandbox, and the builders could in principle have read the checkout.
- Builder files equal the committed ones: `cmp` of the five delivered files (`entry.js`, `log.js`, `packet.js`, `render.js`, `sred-log.mjs`) against `swarm/` -> identical. The lead wrote only `src/index.js`, `demo/`, `scripts/`, the contract, hidden tests and docs.
- Sessions: 1 (this one) plus 4 helper agents (Sonnet class, one per part). Cost line: in the control-plane report.

## Mutants survived
None. Caveat: a mutant counts as killed when the hidden suite fails, which includes a crash, not only a clean assertion.

## What was not done, and why
- `npm run check`, web tests, build, `deno check`: this repository has none of them (only `npm test`); equivalents are the two test commands above.
- No Stryker (a dependency; its own side task). No eligibility opinion, no T661 text, no filing, no hours or costs, no outside time-stamping: removing the newest entries is not detected and the page says so.
- The log has one writer; two writers at once break the chain and `verify` shows where.
- Root `npm test` and CI do not run `swarm/` tests (outside the allowed paths): run `npm --prefix swarm test`.

## Study: how Thmic Control does this today, and where ours is better
See the plan (`origin/claude/cc-510-plan`, section 1). Control runs tests-first as locked, not hidden, tests and builds in one session; it has no parallel builders inside one task. This burst adds frozen contracts, tests kept out of the builders' folders, parallel builders and a counted stop rule. Control is already better on: the judge is never the author, weakened tests are detected on merge, one budget per task, the 90% weekly guard.

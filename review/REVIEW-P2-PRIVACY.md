# P038 FIX-P2-PRIVACY — Independent Review (P2-R1-02)

- Reviewer branch: `review-p2-privacy`, fresh worktree
  `/home/hatch/workspace/projects/P038-tokenroute-review-p2-privacy`
- Builder branch: `fix-p2-privacy`, tip `5d142f9c239035b0f76bccd6e8b8a6d9c6a26c27`
  (code commit `3fc8ae0`, metadata commit `5d142f9`); base `main` `c85bcd2`
- Review date: 2026-12-03 (GMT evening); Node v24.22.1, npm 10.9.4
- R1 item under review: **P2-R1-02** — privacy scan roots excluded `review/`
  (417 files scanned, 5 `review/` files unscanned at R1)
- **Verdict: PASS — merge-ready. No P0 / P1 / P2 items. No changes required.**

The reviewer edited no builder code. Nothing under `src/`, `tests/`,
`scripts/`, or the builder's files was modified; the only files created in
this worktree are this report and `handoffs/REVIEW-P2-PRIVACY/`.
The user's real HOME, real Gemini profile, Keychain, and real tokens were
never read. No FULL_CLI_E2E is claimed. WINDOWS_NOT_TESTED.

## 1. Diff scope — verified from disk

`git diff c85bcd2..5d142f9 --stat` shows only the two intended files plus
the builder's handoff package (22 files total):

- `scripts/verify-privacy.ts` (+2/−1)
- `docs/SECURITY_BOUNDARY.md` (+1/−1)
- `handoffs/FIX-P2-PRIVACY/` (19 files: handoff, task-card, commands,
  exit-codes, test-summary, input/output commit, changed-files, logs)

Code diff (`c85bcd2..3fc8ae0`), read in full, is exactly:

- `scripts/verify-privacy.ts`: header comment root list gains `` `review/` ``;
  `"review"` added to `SCAN_ROOTS` (after `"docs"`). No change to scan
  semantics, the (a)–(d) checks, the secret-pattern table, exclusions
  (`node_modules/`, `dist/`, `.git/`, `.tokenroute/tmp/`, the two gate
  scripts themselves), binary skipping, or any other logic. The full
  script was read after checkout; nothing else differs.
- `docs/SECURITY_BOUNDARY.md` §4: the same root list gains `` `review/` ``
  (line 83), matching the script. No other wording changed.

`git diff c85bcd2..5d142f9 --stat -- release/` is empty: **release/ is
untouched**. No other changed file exists. Diff scope is clean.

## 2. Independent re-runs (all personally executed in this worktree)

| Command | Exit | Result |
| --- | --- | --- |
| `npm ci` | 0 | deps installed (fresh worktree had no `node_modules`) |
| `npm run typecheck` | 0 | `tsc --noEmit` clean |
| `npm run verify:privacy` (first run, before vitest) | 1 | (a/b) **0 hits in 594 files (28,210 lines)**, template 45; (d) FAIL — no run report under `.tokenroute/runs/` (fresh worktree; fail-closed by design, see §3) |
| `TOKENROUTE_GEMINI_CLI_SRC=/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy npm test` | 0 | **312/312 passed, 9 files, 0 failed** |
| `npm run verify:privacy` (after vitest) | 0 | (a/b) **0 hits in 603 files (28,552 lines)**, template 46; (d) PASS, latest report `run-20261203-212557-2775e3`, `tokenPlaintextPersisted=false`; checks a, b, c, d all PASS |
| Pre-fix control gate (same file set, `c85bcd2` script; §4) | 0 | 596 files, 27,485 lines, template 45, 0 hits |
| `npm run verify:privacy` (final, after this report + handoff package written) | 0 | (a/b) **0 hits in 611 files (28,824 lines)**, template 52; (d) PASS; checks a, b, c, d all PASS |
| `npm run verify:privacy` (final re-run, complete package incl. `handoff.md`) | 0 | (a/b) **0 hits in 616 files (28,930 lines)**, template 53; (d) PASS; checks a, b, c, d all PASS |

Logs: `handoffs/REVIEW-P2-PRIVACY/logs/00-npm-ci`,
`01-typecheck`, `02-privacy` (first run), `03-vitest`,
`04-privacy-after-vitest`, `05-privacy-prefix-control`,
`06-privacy-final`, `07-privacy-final`.

Not run (out of scope for this fix, as for the builder): E2E, build,
`verify:offline`. None of these is claimed.

## 3. The first-run exit 1 is not a defect

The first `verify:privacy` run in the fresh worktree exited 1 on check (d)
only: "no run report found under `.tokenroute/runs/` — run the suite
first (fail-closed)". That is the gate's documented fail-closed behaviour
(the builder's own T008 negative test covers exactly this case), and the
fresh checkout contains no run reports (`.tokenroute/runs/` is not
committed). After the vitest run created reports, the same command exited
0 with 0 hits. Nothing in the builder's change causes or hides this.

## 4. Proof that `review/` IS scanned (controlled experiment)

Instead of trusting the file-count arithmetic, the reviewer ran the
**pre-fix gate script** (`git show c85bcd2:scripts/verify-privacy.ts`)
against an otherwise identical copy of this worktree (scratch copy under
`~/workspace/tmp-p2-prefix`, deleted afterwards; `node_modules` symlinked,
nothing else changed):

- Pre-fix script, same file set: **596 files, 27,485 lines, template 45**,
  0 hits, exit 0. Its root line reads
  `evidence, handoffs, docs, src, tests, scripts, .tokenroute/runs`
  (no `review`).
- Post-fix script, same file set: **603 files, 28,552 lines, template 46**,
  0 hits, exit 0. Its root line reads
  `evidence, handoffs, docs, review, src, tests, scripts, .tokenroute/runs`.

Delta is exactly **+7 files** — the 7 files under `review/` (all `.md`,
all text). Line delta +1,067 reconciles exactly: the 7 `review/` files
total 1,078 split-lines (`wc -l` 1,071 + 7 trailing-newline splits),
minus 11 lines of self-read skew on the `04-privacy-after-vitest.log`
file (run 04 read its own log mid-write, ~8 lines; the control run read
the completed 19-line file). Template delta is exactly **+1**: the
occurrence at `review/REVIEW_PACK_01.md:137`
(`tr_fake_<scenarioId>_<digest>` format string). That occurrence inside
a `review/` file is itself direct evidence the file was read by the gate.

Reconciliation vs the builder's numbers (581 post-fix / 596 final):
the absolute counts differ because the file sets differ (builder's
worktree held run reports this fresh checkout does not; this worktree
holds the reviewer's own logs and handoff package). What must hold —
and does hold — is the same-set delta (+7 files, +1 template occurrence
in `review/`) and 0 hits in every run. The builder's pre-fix baseline
of 570 was not re-run on the builder's exact historical file set (those
transient logs have since been superseded); the controlled same-set
experiment above is the stronger proof and it passes exactly.

## 5. The `tr_fake_` caveat — confirmed, with the sample checked

The builder honestly reported that a literal `grep tr_fake_` is NOT 0.
The reviewer re-checked independently over the scan set
(`evidence/ handoffs/ docs/ review/ src/ tests/ scripts/ .tokenroute/runs/`
+ top-level `README.md SECURITY.md THIRD_PARTY_NOTICES.md PROGRESS.md`):

- **Concrete-value shape `tr_fake_<id>_<16 hex>`:
  `grep -rE 'tr_fake_[A-Za-z0-9-]+_[0-9a-f]{16}'` → 0 hits.**
  The gate's check (a) (20 recomputed values, in-memory) also reports
  0 hits in every run above. These two independent methods agree.
- **Prefix `tr_fake_TR-` → 4 lines**, all the ellipsis pattern document
  `` `tr_fake_TR-…` `` with no digest value: `handoffs/T003/handoff.md:24`,
  `handoffs/T003/task-card.md:24` (the builder's 2), plus 2 self-references
  in the builder's own package (`handoffs/FIX-P2-PRIVACY/commands.txt:11`,
  `handoff.md:19`) quoting that check. No digest value in any of them.
- **Literal `tr_fake_` → 80 lines in this worktree** (builder reported 67
  in theirs). Every one of the 80 lines was read by the reviewer and
  classified; **none is a concrete token value**:
  - 29 lines: gate (c) log lines quoting the template string
    (`verify:privacy: (c) template string "tr_fake_<scenarioId>_<digest>" …`)
    in `evidence/test-logs/` and `handoffs/*/logs/` (incl. 2 lines from
    this review's own logs).
  - 38 lines: template-string documentation, grep commands / patterns,
    and verdict references in docs, handoffs, and `review/` (5 of them
    in `review/`: `RE-REVIEW.md:58`, `REVIEW-T005.md:48`,
    `REVIEW_PACK_01.md:137`, `REVIEW_PACK_02.md:81`,
    `REVIEW_PACK_03.md:81`) — all quoting the shape
    `tr_fake_<scenarioId>_<digest>` or a grep pattern, never a digest.
  - 13 lines: code — the generator template literal
    `tr_fake_${scenarioId}_${digest}` and shape regex in
    `src/fixtures/fake-token.ts:5,13,39,55,72,76`, the shape mention in
    `src/fixtures/scenarios.ts:5`, the same template literal plus two
    `not.toContain("tr_fake_")` assertions in `tests/e2e/ui.spec.ts:33,274,281`,
    and the template-string constant + comments in
    `scripts/verify-privacy.ts:39,42,74` (excluded from the scan by design).
  - The 80 vs 67 difference is the builder's handoff package's own
    self-referencing lines (13: `commands.txt` 3, `handoff.md` 6,
    `task-card.md` 1, package logs 3), which postdate the builder's count
    point, plus this review's 2 log lines, within a ±2 line count-timing
    boundary the reviewer could not attribute to a specific file. The
    substance — 0 concrete values, every line classified — is unaffected.
- **`release/`**: concrete-value grep 0, literal `tr_fake_` grep 0.
  The release package contains no token mention at all, and `release/`
  is undiffed vs base (§1).

- **Final re-check after this report and the full handoff package were
  written:** the literal count is now 112 lines (+32 vs the 80 classified
  above — all 32 in the reviewer's own files: 16 in this report, 2 in
  `task-card.md`, 5 in `commands.txt`, 4 in `handoff.md`, 2 in
  `exit-codes.txt`, 3 in the new gate logs `05`/`06`/`07`; each quotes a
  grep pattern, the template string, or a (c) log line). Concrete-value
  grep re-run: **0**. `release/` re-run: 0 concrete, 0 literal.

**No line is a real token value. No P0.**

## 6. Builder claims — check table

| Builder claim | Reviewer verification |
| --- | --- |
| Code change = header comment + `"review"` in `SCAN_ROOTS` only | Confirmed by full diff read (§1) |
| Scan semantics / patterns / exclusions unchanged | Confirmed — diff touches no other line of the script; full script read |
| `docs/SECURITY_BOUNDARY.md` §4 root list synced | Confirmed, line 83 |
| `release/` untouched | Confirmed — empty diff vs base; 0/0 greps (§5) |
| Post-fix 581 files, 0 hits; final 596 files, 0 hits | Absolute counts differ by file set (expected); same-set experiment proves the +7 / +1-template delta exactly (§4); 0 hits in all reviewer runs |
| Template 38 → 40, +1 from `review/REVIEW_PACK_01.md:137` | Same-set experiment: 45 → 46, the +1 is that same line (§4) |
| `typecheck` exit 0; vitest 312/312 | Confirmed by own re-runs (§2) |
| `tr_fake_` honest口径 (67 lines, 0 concrete) | Confirmed in substance: 80 lines here, all classified, 0 concrete (§5) |
| E2E / build / `verify:offline` not run; no FULL_CLI_E2E claim | Agreed; reviewer likewise did not run them |

## 7. Notes (not defects, no action required)

- The builder's handoff package self-references the `tr_fake_` check
  (13 lines), which is why a future literal grep count will keep growing
  as more handoffs quote the check. That is documentation, not leakage;
  the concrete-value grep and gate check (a) remain the operative
  plaintext tests.
- The absolute scanned-file count will keep drifting with handoff/log
  files present (594 → 603 → 611 across this review's own runs). Future
  reconciliations should use the same-set pre/post delta, as in §4, not
  an absolute number.

## Verdict

**PASS — merge-ready.** P2-R1-02 is fixed: `review/` is now in the
`verify:privacy` scan roots, proven by a controlled same-file-set
pre/post experiment (+7 files, +1 template occurrence at
`review/REVIEW_PACK_01.md:137`), with 0 secret hits in every run,
typecheck clean, and vitest 312/312. The `tr_fake_` caveat is confirmed
as stated — literal mentions exist, none is a concrete token value,
and `release/` contains no token mention at all.

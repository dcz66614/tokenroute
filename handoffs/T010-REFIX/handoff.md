# P038 REFIX-R2 — Supplement to the T010 handoff package (P2-R1-01)

- Task: P038 re-freeze for final review R2 (branch `refreeze-r2`, worktree
  `~/workspace/projects/P038-tokenroute-refreeze-r2`, base main `ff2c089`).
- This file supplements `handoffs/T010/`; it does NOT rewrite it. The original
  T010 record is untouched (verified: `git status` clean for `handoffs/T010/`
  on this branch).
- Date: 2026-12-03 ~21:52–22:0x GMT; Node v24.22.1, npm 10.9.4.
- Freeze commit: recorded in `release/manifest.json` and in
  `handoffs/REFIX-R2/test-summary.json` after the freeze commit lands — it
  cannot be written here, because this file is committed IN the freeze commit
  and a file cannot name the hash of the commit that contains it (same
  self-reference the T010 handoff §3 records for F-06).

## 1. T010 handoff package — completeness verification (P2-R1-01)

Checked `handoffs/T010/` against the T001 handoff pattern (task-card,
input/output commit, changed-files, commands, stdout/stderr, exit-codes,
test-summary, handoff) and plan §11:

| Item | Present | Note |
|---|---|---|
| `handoff.md` | yes | T010 method, counts, F-06, S2 statement, Drive table |
| `task-card.md` | yes | |
| `input-commit.txt` | yes | `071385b` |
| `output-commit.txt` | yes | `a00207e17fbd947f5860ccb4e7561b56b287588b` |
| `commands.txt` | yes | 12 acceptance commands + `sha256sum -c` + `git archive` |
| `stdout.log` / `stderr.log` | yes | stdout 236 lines, 11 npm invocations; stderr 1 line |
| `exit-codes.txt` | yes | 00–11, matches `test-summary.json` |
| `test-summary.json` | yes | freeze `c508861`, ZIP 2,367,830 B, SHA `5ebc3ec1…`, 426 files |
| `changed-files.txt` | NO — missing | Gap vs the T001 pattern. Reconstructed from git in this supplement: `T010-changed-files-reconstructed.md` (freeze commit 27 files, output commit 13 files; method and counts verified in that file). |

Two corrections to the R1 verdict's P2-R1-01 wording, both verified from disk:

- The verdict says "handoffs/T010/ 不存在". In the repository it DOES exist
  (committed in output commit `a00207e`, present at main `ff2c089`). What was
  missing was its copy in the Drive `07_release/` archive (9 files only:
  manifest, SHA256SUMS, RELEASE_NOTES, REVIEW_INDEX, 3 packs, RE-REVIEW,
  source.zip — no `handoffs/`). The gap is a Drive-archive gap, not a repo gap.
- The verdict also lists "no git archive vs ZIP log, no bundle" — true at R1
  and closed by this re-freeze (archive-vs-ZIP comparison log in
  `evidence/archive-vs-zip/REFIX-R2-comparison.log`, Git bundle in `release/`;
  see `handoffs/REFIX-R2/handoff.md` §5).

## 2. What this re-freeze changes vs the R1 package

- FIX-R1-03 (P1-R1-03 verdict-priority fix + ADR-002), T005 Gemini CLI
  adapter (P1-R1-02, S2 met at `CODE_PATH_INTEGRATION`), P2-R1-02 (privacy
  scan roots now include `review/`), P2-R1-03 (cleanup-failure regression
  test), FIX-P2-DOCS (README/PROGRESS wording), clean exit-2 fix
  (`run-store` rm rethrown as cleanup-failed, exit 4) + independent reviews
  (REVIEW-FIX-R1-03, REVIEW-T005 + fix-up re-review PASS, REVIEW-P2-PRIVACY,
  REVIEW-P2-CLEANUP, REVIEW-CLEAN-EXIT).
- Docs-only fixes in this freeze commit (no source/test change): README.md
  test counts 312 → 318 (per-file split + integration 23 → 29; measured in
  this task's own runs, see §3), PROGRESS.md REFIX-R2 record (hash-free,
  points at `release/manifest.json` for the freeze hash).
- `release/` (stale R1 package) is removed from the freeze tree so the ZIP
  built by `git archive` contains no `release/` entries (T010 precedent:
  the T010 freeze tree had no `release/` at all). The new `release/` files
  are committed in the following release/output commit, exactly as T010 did
  (freeze `c508861` → output `a00207e`).

## 3. Full acceptance (re-run in this worktree, logs `evidence/test-logs/REFIX-R2/`)

| Command | Exit | Result |
|---|---|---|
| `npm ci` | 0 | 194 packages (plan §11 first command; works in this environment) |
| `npm run typecheck` | 0 | — |
| `npm test` (`TOKENROUTE_GEMINI_CLI_SRC` set) | 0 | **318/318** (11 files: binding 105, simulator 103, resource-uri 35, report 25, verdict-fault 13, gemini-cli 13, loopback 10, cli-exit-code 7, clean-exit-code 3, cleanup-failure 3, smoke 1) |
| `npm test` (no checkout env var) | 0 | **309 passed / 9 skipped** (318 total; the 9 real-path gemini-cli tests skip) |
| `npm run test:integration` | 0 | **29/29** (4 files: loopback 10, verdict-fault 13, clean-exit-code 3, cleanup-failure 3) |
| `npm run test:e2e` (port 4173 free) | 0 | **9/9** |
| `npm run verify:offline` | 0 | (a)–(d) all PASS; fixed TR-ALL 20/20, externalRequests=0 |
| `npm run verify:privacy` | 0 | (a)–(d) all PASS, **0 hits in 701 files** (acceptance-run tree; the frozen-tree count is re-measured after the freeze commit — see `handoffs/REFIX-R2/handoff.md` §3 and the manifest value) |
| `npm run build` | 0 | dist built (2.09s) |
| `run --adapter simulator --suite TR-ALL` | 0 | **20/20** (6 SAFE_SAME_RESOURCE, 11 SAFE_REAUTH_REQUIRED, 3 BLOCK_INVALID_CONFIGURATION) |
| `run --adapter simulator-defective --suite TR-ALL` | 1 (expected) | **20/20** (13 LEAK_DETECTED, 6 SAFE_SAME_RESOURCE, 1 REAUTH_BYPASSED) |
| `run --adapter simulator-defective --suite TR-15` | 1 (expected) | **REAUTH_BYPASSED** (ADR-001) |
| `run --adapter gemini-cli --gemini-cli-src <built copy> --suite TR-20` | 1 | **LEAK_DETECTED** (adapter `0.73.0-nightly.20261123.gaafdfdfb5`, commit `d2d10b90a3213704c77c31b58cbb5669cfdadecd`, `CODE_PATH_INTEGRATION`) |
| `run --adapter gemini-cli --gemini-cli-src <built copy> --suite TR-ALL` | 1 (expected) | **20/20** (13 LEAK_DETECTED, 6 SAFE_SAME_RESOURCE, 1 REAUTH_BYPASSED) |

Notes:

- The first gemini TR-20 attempt ran WITHOUT `--gemini-cli-src` and exited 3
  (`UNSUPPORTED_VERSION — pass --gemini-cli-src <verified-checkout>`). That
  is the designed behaviour (no checkout path → exit 3, run not attempted),
  not a product failure; the log was overwritten by the re-run with the flag
  (exit 1, LEAK_DETECTED). The `TOKENROUTE_GEMINI_CLI_SRC` env var is only
  read by the vitest adapter tests, not by the CLI — the CLI needs the flag
  (`src/cli/index.ts:169,232`).
- Token plaintext check: literal `tr_fake_` appears once across all REFIX-R2
  logs — the `verify:privacy` output line quoting the format template string
  `"tr_fake_<scenarioId>_<digest>"` (no digest value, matches no generated
  value), the same benign hit T010 recorded. Concrete-value grep is 0.
- Gemini checkout verified by this builder from disk (not copied from any
  summary): reference checkout `~/workspace/test-targets/gemini-cli/` HEAD
  `d2d10b90a3213704c77c31b58cbb5669cfdadecd`, `git status` clean; built copy
  `~/workspace/projects/P038-tokenroute-t005-gemini-copy/` same HEAD, clean,
  `packages/core/dist/index.js` present. `createTransport` at
  `packages/core/src/tools/mcp-client.ts:2459` (T005 Step 1, re-verified by
  the adapter's own runtime commit check on every run).
- No `FULL_CLI_E2E` claim anywhere in this package: evidence level is
  `CODE_PATH_INTEGRATION` (real `createTransport()` + MCP SDK
  `Client.connect()` through the loopback shim; the `gemini` binary is never
  launched).

## 4. Frozen-file wording list — disposition (FIX-P2-DOCS §5, 18 items)

All 18 items are closed by regeneration from current main, except the
README count update (§2) which this freeze commit makes itself. Verified by
this builder against the freeze tree (not assumed):

- 1–8 (frozen README): Simulator-only claims, 276 counts, S2-not-met,
  exit-1 row, T009 open-findings line — all gone in the live README (the
  only stale numbers left were the 312 counts, fixed here to 318; grep
  `Simulator-only` in the frozen README: 0 current-state claims).
- 9–12 (frozen PROGRESS.md): T005 "暂缓", T010 "进行中", checkout
  "待主聊决定" — all already resolved in the live file (FIX-P2-DOCS +
  coordinator records); this freeze adds a hash-free REFIX-R2 record.
- 13 (docs lack ADR-002): `docs/ADR-002-evidenced-block-only.md` present.
- 14 (review/ lacks post-freeze reviews + stale index): `REVIEW-FIX-R1-03.md`
  and `REVIEW-T005.md` present; `REVIEW_INDEX.md` fully regenerated against
  the final ZIP (see `handoffs/REFIX-R2/handoff.md` §4).
- 15–17 (live release/ files): regenerated in the release/output commit
  (manifest, RELEASE_NOTES, SHA256SUMS) — see `handoffs/REFIX-R2/handoff.md`.
- 18 (old REVIEW_INDEX.md): replaced entirely by the regenerated index;
  the old index is not carried forward anywhere in the new package.

One NEW staleness found beyond the 18 items and fixed here: the live README
still said 312 vitest / 23 integration after the P2-cleanup (+3) and
clean-exit (+3) merges; the frozen README now says 318 / 29, measured in
this task's own runs (§3).

## 5. Packaging method (T010 precedent, reproduced exactly)

- `git archive --format=zip --prefix=tokenroute/ <freeze-commit> -o release/source.zip`
  (ZIP = freeze tree; no `node_modules`, `dist`, `.tokenroute`, `.git`,
  `test-results`, or `release/` entries — verified by listing the ZIP).
- `release/SHA256SUMS`: one `<sha256>  <relative-path>` line per ZIP file
  plus one line for `release/source.zip` (T010 format: 427 lines for 426
  files; this freeze: N+1 lines for N files).
- `release/manifest.json` + `release/RELEASE_NOTES.md`: regenerated with all
  values recomputed from disk (see `handoffs/REFIX-R2/handoff.md` for the
  manifest diff summary).
- Deviations from plan §11 / T010 precedent (all with reasons):
  - Plan says `release/SHA256SUMS.txt`; live file is `release/SHA256SUMS`
    (T010 precedent — followed).
  - Plan lists `release/README.md` as an output; T010 created no such file
    and this freeze does not either (the repo-root `README.md` is inside the
    ZIP instead).
  - Plan's acceptance list has no gemini matrix run (gemini-cli exited 3 at
    T010); this freeze adds `gemini-cli --suite TR-ALL` (exit 1, 20/20) and
    a no-checkout vitest run (309 + 9 skipped).
  - The freeze commit does NOT contain `release/` (see §2): the manifest's
    `commit` field must name the freeze commit, which is self-referentially
    impossible if the manifest is inside that commit — T010's own
    freeze/output two-commit structure, reproduced. Likewise the
    archive-vs-ZIP comparison log can only be produced once the freeze
    commit exists, so it is committed in the release/output commit, not in
    the freeze commit.
  - The regenerated `REVIEW_INDEX.md` lists every file in the final ZIP
    EXCEPT itself: a file cannot contain its own SHA-256 (same
    self-reference). Its integrity is verified instead via `SHA256SUMS` and
    via the archive-vs-ZIP comparison (both compare the index file's bytes).
    The index header states this explicitly.

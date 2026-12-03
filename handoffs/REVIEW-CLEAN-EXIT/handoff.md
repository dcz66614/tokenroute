# Handoff — P038 REVIEW-CLEAN-EXIT (independent review of FIX-CLEAN-EXIT)

- **Review branch:** `review-clean-exit`, worktree
  `/home/hatch/workspace/projects/P038-tokenroute-review-clean-exit`
- **Reviewed:** `fix-clean-exit` output commit `bb3436b` (code
  `66fb049` + metadata `bb3436b`), base main `168d072`
- **Review commits:** report `434a15a`; metadata commit (this
  package) to follow on the same branch
- **Verdict: PASS — merge-ready, no findings.** Do NOT merge from
  this branch (coordinator merges `fix-clean-exit` into main).

## 1. What was reviewed

The `clean` exit-code fix: `src/reports/run-store.ts` (+28/−3)
catches the `rm` throw at both call sites (`deleteRunDirectory`,
`sweepTempProfiles`) and rethrows in the cleanup-failed shape the
existing `cmdClean` mapping turns into exit 4; new regression test
`tests/integration/clean-exit-code.test.ts` (3 tests). Full review
report: `review/REVIEW-CLEAN-EXIT.md`.

## 2. Scope verified from disk

`git diff 168d072 bb3436b --name-only` = only `run-store.ts`, the
new test file, and the `handoffs/FIX-CLEAN-EXIT/` package.
`cmdClean`, the local server, the `run` path, verdict logic, and
`release/` are untouched (`git diff … -- src/cli/index.ts
src/local-server/index.ts release/` empty). The run-store diff was
read in full: two `try/catch` wraps + one docstring sentence,
minimal and correct.

## 3. Reviewer re-runs (all in the review worktree, Node v24.22.1)

- `npm run typecheck`: exit 0 (log 01)
- New file in isolation: **3/3**, exit 0 (log 02)
- Full vitest with
  `TOKENROUTE_GEMINI_CLI_SRC=/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy`:
  **318/318, 11 files**, exit 0 (log 05)
- `npm run verify:privacy`: **PASS, 0 hits in 670 files** (log 06)
- Run-path subset (`cleanup-failure` 3 + `cli-exit-code` 7):
  **10/10** (log 07)

## 4. Fail/pass proof (reviewer-executed)

- Fixed `run-store.ts` SHA before revert:
  `c758b6c4b58f6a88c3153f6bad4dbeec9b10ac89d2bab9bdf1e9ee678f704a55`
  (identical to the builder's claimed SHA).
- Reverted only that file to base; new file fails **2 failed /
  1 passed, exit 1** (log 03): test 1 `expected 2 to be 4` (real
  CLI exited 2 on unfixed code), test 3 raw EBUSY not matching
  `/cleanup failed/`; control passes.
- Restored byte-identical (SHA matches before/after); re-ran
  **3/3 green** (log 03b).

## 5. Live CLI + live /api/clean (reviewer-executed)

- Real CLI `clean --run latest` on a bind-mounted leftover marked
  profile: **exit 4** with `run-store: temp profile cleanup
  failed, directory still exists: … (rm failed: EBUSY: …)`;
  profile + `credential.json` + marker all survive; run dir gone.
  Unmounted control clean: **exit 0**. No leaked mounts, no
  leftover probe dirs (log 04, probe script
  `review-clean-probe.sh`).
- POST /api/clean against the real local server with a mounted
  profile: **500, stage `"report"`**, error carrying the
  cleanup-failed message; unmounted control: **200** (log 08,
  script `review-apiclean-check.mts`). The builder's claim that
  the fix repairs the server classification "for free" is
  confirmed live — no server code changed, same `cleanRun`,
  same two-phrase sniffing.

## 6. Ruling on the open question

`clean` deletes the run directory before the sweep, so a sweep
failure exits 4 with the run already gone. **Not a blocker**:
the non-atomic order pre-existed the fix (base `cleanRun`
already deletes first), the fix neither introduces nor worsens
it, the safety-critical profile survives, and atomicity is a
separate behaviour change. Recommended R2-draft wording is in
the review report (§7): disclose it as a known issue, atomicity
(sweep-first or restore) as a future change.

## 7. Observations (non-blocking)

1. No dedicated test covers POST /api/clean's 500/400
   classification (covered indirectly via shared `cleanRun` +
   CLI test, plus this review's live check). A server-side test
   could be added later; not required for this merge.
2. The rethrown message asserts "directory still exists" without
   re-checking after a throwing `rm`; accurate in every realistic
   failure mode and the exit-4 classification would hold anyway.

## 8. For the coordinator

Merge `fix-clean-exit` (`bb3436b`) into main. No conflicts
expected. No docs update needed (README §11 already states exit
4 covers "unsafe cleanup"). Carry the §6 wording into the R2
draft as a disclosed known issue.

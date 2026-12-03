# Handoff — P038 FIX-P2-CLEANUP (R1 P2-R1-03)

- **Branch:** `fix-p2-cleanup`, worktree
  `/home/hatch/workspace/projects/P038-tokenroute-fix-p2-cleanup`
- **Input commit:** `c85bcd2538afa52eb8857e02a8398cb2f6efeed7`
- **Output (code) commit:** `f4e0c3b753a27b2cbd077acc5f39f15cdab6f29a`
- **Change:** one new file, `tests/integration/cleanup-failure.test.ts`
  (3 tests, 386 insertions). **Test-only — no production change.**
  `release/` untouched. Do NOT merge (coordinator merges after review).

## 1. Failure handling verified from disk before writing the test

R1 states the code already has failure handling. Verified from disk
(all paths exist at the input commit and are exercised by the new
tests, not just read):

- `src/adapters/simulator/index.ts` — `SimulatorAdapter.clearCredential`
  (line 366): `rm(dir, {recursive: true, force: true})`, then throws
  `"simulator: temp profile cleanup failed (directory still exists)"`
  if the dir remains. `executeScenario` (lines 544-546, `finally`):
  `try { await adapter.clearCredential(profile); cleanupOk =
  profileDirGone(profile.dir); } catch { cleanupOk = false; }`.
- `src/reports/json-report.ts` (~line 136): `tempProfileCleanup`
  is `"failed"` unless every scenario row has `cleanupOk: true`.
- `src/ui/run-status.ts` (~line 51): `deriveRunStatus` returns
  `"INCOMPLETE"` when `tempProfileCleanup === "failed"`.
- `src/cli/index.ts` (lines 338, 363) + `src/cli/run-exit-code.ts`
  (lines 30-38): `cmdRun` sets `sawCleanupFailure` from
  `!result.cleanupOk`; `decideRunExitCode` returns 4 when
  `sawCleanupFailure` is true.

## 2. What "the final report is INCOMPLETE" means here

The R1 sentence ties the report and the exit code together ("最终
报告为 INCOMPLETE、CLI exit 4"), so the target is the `run` path
(the `clean` path has no report). "INCOMPLETE" is read as the
RUN-level report status — `deriveRunStatus(report) ===
"INCOMPLETE"`, the codebase's own canonical report-status function
(used by the UI status bar and the E2E "INCOMPLETE report shows
INCOMPLETE status" test) — reached via
`tempProfileCleanup === "failed"`. It is NOT a per-row INCOMPLETE
verdict, and the test pins that distinction explicitly: on a cleanup
failure the TR-01 row stays `SAFE_SAME_RESOURCE`, `matched: true`,
`evidenceComplete: true`, and `summary.incomplete` stays 0.

Why not rewrite the row verdict to INCOMPLETE: the verdict is
decided by the T002 core from the destination capture BEFORE
cleanup runs, and it correctly describes the observed token
routing; a leftover temp profile does not make the routing evidence
incomplete. The codebase deliberately separates the channels —
`ScenarioResult` carries `verdict`/`evidenceComplete` AND
`cleanupOk` apart, and `decideRunExitCode` takes separate
`sawIncomplete` / `sawCleanupFailure` inputs. Rewriting the verdict
post-hoc would be a design change to the frozen verdict/report
model, not minimal wiring — and R1 classified this item as a
test-evidence gap ("而不是已证实的清理绕过漏洞"), not a product
defect. If the reviewer reads "INCOMPLETE" as a row verdict, that
disagreement is visible here and in the test header rather than
buried; the test would need a production change to satisfy that
reading, and none was made.

## 3. How the failure is genuinely simulated + fail-first proof

The profile directory is bind-mounted over
(`mount --bind <empty-dir> <profile-dir>`) before the PRODUCTION
`clearCredential` runs, so the production `rm -rf` really throws
(EBUSY: the directory is a mount point) and the directory really
remains — with the credential file surviving underneath, asserted
in test 1. This is the only genuine deletion failure on this
machine: tests run as root, so `chmod` cannot block deletion, and
`chattr +i` is refused by this filesystem ("Operation not
permitted", verified 2026-12-03). The mount is arranged inside a
`clearCredential` override; the deletion attempt itself is 100%
production code. The marker is planted in the mount source first so
validation passes and the failure really happens in `rm`. The test
asserts `mountApplied === true`, so it fails loudly instead of
passing vacuously if the mount is unavailable (needs mount
privileges — root on this VM).

Fail-first (log 03): with the failing adapter swapped for the plain
recording adapter in the main test, the file fails (1 failed /
2 passed, exit 1, at `mountApplied`); the file was restored
byte-identical (diff-verified) and re-ran green 3/3. The control
test permanently encodes the other direction (no failure → SAFE,
exit 0).

CLI-level scope: a real-subprocess CLI `run` exit 4 is NOT claimed
— it is unachievable by design (adapter allowlist; the CLI creates
the profile internally under a random name). As in FIX-R1-03, the
CLI-level proof is `decideRunExitCode` — the exact function `cmdRun`
calls — fed with the runner's real aggregates.

## 4. NEW FINDING (out of scope, NOT fixed): `tokenroute clean` exits 2, not 4, on a genuine deletion failure

Probe (log 05, manual script, not a repo test): real CLI `run`
(exit 0) → leftover marked profile → bind-mount → real CLI
`clean --run latest` → **exit 2**, stderr
`tokenroute: clean failed: EBUSY: resource busy or locked, rmdir
'.../tr-profile-...'`, profile still on disk.

Mechanism, from disk: `sweepTempProfiles`
(`src/reports/run-store.ts` lines 284-286) and `deleteRunDirectory`
(line 225) call `rm(...)` directly; when `rm` throws (EBUSY), the
error propagates before the post-`rm` existence check that throws
`"... temp profile cleanup failed, directory still exists: ..."`.
`cmdClean` (`src/cli/index.ts` ~line 568) maps to 4 only when the
message contains `"cleanup failed"` or `"still exists"` — an EBUSY
message contains neither, so it falls through to 2. That
contradicts the run-store docstring ("the CLI maps validation
errors to exit 2 and deletion failures to exit 4", `run-store.ts`
line 297) and the CLI help ("4 = ... cleanup failure"). The
`"cleanup failed"` exit-4 branch is nearly unreachable: it only
fires if `rm` returns successfully while the directory remains.

This does NOT affect the R1 item: the `run` path maps ANY
`clearCredential` throw to `cleanupOk: false` → exit 4 (verified
by the new tests). Fixing the `clean` mapping (e.g. catching `rm`
errors in run-store and rethrowing as cleanup-failed, or inverting
`cmdClean`'s mapping) is a CLI behaviour change for the
coordinator to dispatch separately; it was deliberately left out
of this test-only fix.

## 5. Verification (all in the worktree; logs in `logs/`)

- Baseline at input commit (throwaway worktree, log 00): full
  vitest 312/312, exit 0.
- Post-commit: typecheck 0 (log 01); new file in isolation 3/3
  (log 02); full vitest **315/315**, 10 files, exit 0 (log 04),
  with `TOKENROUTE_GEMINI_CLI_SRC=/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy`.
- Fail-first mutation 1 failed / 2 passed, exit 1 (log 03).
- No leftover profiles (`.tokenroute/tmp/` empty) and no leaked
  bind mounts after the full suite. Never claimed FULL_CLI_E2E.
  Real HOME / Gemini profile / Keychain / real tokens never
  touched (only synthetic fake tokens + loopback + temp dirs).

## 6. For the coordinator / reviewer

- Merge order: this branch is based on `c85bcd2` (main at dispatch);
  main has since moved to `4e0d5a6` (coordinator record only,
  PROGRESS.md). Rebase/merge conflict risk: none expected — one new
  test file, no other file touched.
- Open question: confirm the §2 reading of "INCOMPLETE" (run-level
  report status, not row verdict). If R2 requires a row INCOMPLETE
  verdict on cleanup failure, that is a production design change
  (runner rewrites verdict + evidenceComplete after cleanup) and
  needs a new dispatch, not a test tweak.
- Suggested follow-up dispatch: the §4 `clean` exit-2 finding
  (minimal fix in `cmdClean` mapping or run-store error
  rethrow + a `clean`-path regression test reusing the bind-mount
  technique from this file).

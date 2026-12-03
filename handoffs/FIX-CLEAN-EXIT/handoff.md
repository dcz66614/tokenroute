# Handoff — P038 FIX-CLEAN-EXIT (`clean` exit-code misclassification)

- **Branch:** `fix-clean-exit`, worktree
  `/home/hatch/workspace/projects/P038-tokenroute-fix-clean-exit`
- **Input commit:** `168d072` (main — all R1 P1s + P2s merged, pending R2)
- **Output (code) commit:** `66fb049ce96601a17a84df7f83cdc8c78a4f0a22`
- **Change:** production fix in `src/reports/run-store.ts` (+28/−3)
  plus one new test file `tests/integration/clean-exit-code.test.ts`
  (3 tests). `release/` untouched; `src/cli/index.ts` untouched.
  Do NOT merge (coordinator merges after review).

## 1. Root cause + file:line evidence

Finding (REVIEW-P2-CLEANUP §5, confirmed three ways there): a
genuine temp-profile deletion failure during `tokenroute clean`
exited **2** (bad arguments) instead of **4** (cleanup failure).

Mechanism, from disk at the input commit:

- `sweepTempProfiles` (`src/reports/run-store.ts:284-286`) called
  `rm(dir, {recursive: true, force: true})` directly. When `rm`
  throws — EBUSY on a mount point — the error propagated *before*
  the post-`rm` existence check that throws `"... temp profile
  cleanup failed, directory still exists: ..."` (`:287-289`).
- `cmdClean` (`src/cli/index.ts:568-574`) maps to 4 only when the
  message contains `"cleanup failed"` or `"still exists"`; a raw
  EBUSY message contains neither, so it fell through to 2. The
  exit-4 branch was nearly unreachable: it only fired if `rm`
  returned successfully while the directory remained.
- This contradicted the run-store docstring ("the CLI maps
  validation errors to exit 2 and deletion failures to exit 4",
  `run-store.ts:297`), PROJECT_BOOK §11 ("4 = ... 临时目录无法安
  全清理"), and the CLI help ("4 = ... cleanup failure").
- `deleteRunDirectory` (`run-store.ts:225`) had the identical hole
  for the run directory itself: bare `rm`, same post-`rm` check,
  same `cmdClean` mapping. The local server's POST /api/clean
  (`src/local-server/index.ts:499-505`) sniffs the same two
  phrases (→ 500, else 400), so it misclassified EBUSY as 400 too.

## 2. What changed

`src/reports/run-store.ts` only — both `rm` call sites now catch
the throw and rethrow it in the cleanup-failed shape the existing
mappings already recognise (no change to `cmdClean`, no change to
any exit-code function, no change to verdict/report logic):

- `deleteRunDirectory`: on `rm` throw →
  ``run-store: cleanup failed, run directory still exists: ${runId} (rm failed: ${detail})``
- `sweepTempProfiles`: on `rm` throw →
  ``run-store: temp profile cleanup failed, directory still exists: ${dir} (rm failed: ${detail})``
  where `${detail}` is the original `rm` message (e.g. EBUSY), so
  the failure stays diagnosable instead of being swallowed.
- Module docstring bullet updated to state that a throwing
  deletion is rethrown in the same cleanup-failed shape.

Why fix in run-store rather than inverting `cmdClean`'s mapping:
the error is self-describing at its source, `cmdClean`'s
validation→2 mapping is untouched (a validation error still
exits 2), and the same fix repairs the local-server /api/clean
500/400 classification for free. The fix follows the reviewer's
own recommended approach ("catch `rm` errors in run-store and
rethrow as cleanup-failed").

## 3. Exit-code table effect

| `clean` outcome | Before | After |
|---|---|---|
| Success | 0 | 0 (unchanged) |
| Validation/refusal (bad id, outside temp root, no marker, no run recorded) | 2 | 2 (unchanged) |
| Genuine temp-profile deletion failure (`rm` throws) | **2** | **4** |
| Genuine run-directory deletion failure (`rm` throws) | **2** | **4** |
| Deletion returns but directory remains | 4 | 4 (unchanged) |

`run` path: unchanged (see §5). Exit 1 and 3: untouched — no
code on those paths was modified.

## 4. Regression test

New file `tests/integration/clean-exit-code.test.ts` (3 tests),
reusing the bind-mount technique from
`tests/integration/cleanup-failure.test.ts` (chmod cannot block
deletion as root, chattr +i is refused by this filesystem — both
already verified unusable, not retried) and the real-CLI-subprocess
`runCli` pattern from `tests/unit/report.test.ts`. Unlike the
`run` path, the `clean` path CAN be driven end to end through the
real CLI: the profile to delete is a leftover on disk, so it can
be bind-mounted before `clean` runs.

1. **Real CLI `clean --run latest` on a bind-mounted leftover
   marked profile → exit 4.** Setup: real CLI `run --adapter
   simulator --suite TR-01` (exit 0, recorded run) + a leftover
   marked profile with a seeded credential (via
   `createIsolatedProfile` + `seedCredential`, as a crashed run
   would leave). Marker planted in the mount source first (else
   the sweep skips the profile and clean exits 0 — confirmed by
   the P2-CLEANUP reviewer). Asserts exit 4, stderr contains
   `clean failed` / `cleanup failed` / `still exists` / `EBUSY`,
   the run directory was deleted, and after unmount the profile
   dir, `credential.json`, and marker all survive. Asserts
   `isMounted(profileDir)` before invoking clean, so the test
   fails loudly instead of passing vacuously if the mount is
   unavailable.
2. **Control: same setup without a mount → exit 0**, `Cleaned
   run <id>.`, `Temp profiles removed: 1`, run dir and profile
   both gone.
3. **`deleteRunDirectory` on a bind-mounted run directory**
   rejects with `cleanup failed` / `still exists` / `EBUSY`, and
   the run directory survives after unmount. (Covers the second
   fix site.)

## 5. Verification (all in the worktree; logs in `logs/`)

- Live CLI **before** fix (log 00, probe script
  `logs/clean-exit-probe.sh`): real CLI `run` exit 0 → leftover
  marked profile → bind-mount → real CLI `clean --run latest`
  → **exit 2**, stderr `tokenroute: clean failed: EBUSY: resource
  busy or locked, rmdir '.../tr-profile-probe'`, profile +
  credential survive. Bug reproduced on unfixed code.
- Live CLI **after** fix (log 04, same probe): **exit 4**,
  stderr `tokenroute: clean failed: run-store: temp profile
  cleanup failed, directory still exists: ... (rm failed: EBUSY:
  resource busy or locked, rmdir '...')`, profile + credential
  survive.
- `npm run typecheck` exit 0 (log 01).
- New file in isolation **3/3**, exit 0 (log 02).
- Fail/pass proof (log 03): with the production fix temporarily
  reverted (`git checkout -- src/reports/run-store.ts`), the new
  file fails **2 failed / 1 passed**, exit 1 — test 1 fails at
  `expected 2 to be 4`, test 3 fails with the raw EBUSY message
  not matching `/cleanup failed/`; the control still passes.
  The fix was restored byte-identical (SHA-256
  `c758b6c4b58f6a88c3153f6bad4dbeec9b10ac89d2bab9bdf1e9ee678f704a55`
  before and after) and the file re-ran green 3/3.
- Full vitest, with
  `TOKENROUTE_GEMINI_CLI_SRC=/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy`:
  **318/318, 11 files**, exit 0 (log 05). Decomposition:
  315 pre-existing + 3 new (binding 105, simulator 103,
  resource-uri 35, report 25, verdict-fault 13, gemini-cli 13,
  loopback 10, cli-exit-code 7, clean-exit-code 3,
  cleanup-failure 3, smoke 1).
- After every run: `mount | grep tokenroute` empty, no leaked
  bind mounts; `.tokenroute/tmp/` clean. Real HOME, real Gemini
  profile, Keychain, and real tokens never touched (fake tokens +
  loopback only, as in the rest of the suite).

## 6. Run-path-unaffected evidence

- The `run` path is untouched: `git diff 168d072` for the code
  commit touches only `src/reports/run-store.ts` (the `clean`
  helpers) and the new test file. No runner, adapter, verdict,
  report-builder, or exit-code-function code changed.
- `tests/integration/cleanup-failure.test.ts` (the `run`-path
  proof: any `clearCredential` throw → `cleanupOk: false` →
  report INCOMPLETE → exit 4) still passes **3/3** inside the
  full 318 run (log 05).
- `tests/unit/cli-exit-code.test.ts` still passes **7/7**, and
  `tests/unit/report.test.ts` still passes **25/25** (including
  "clean --run latest via the CLI removes the run and exits 0,
  then exits 2"), so the exit-0/2 behaviour on the happy and
  validation paths is unchanged.

## 7. Deliberately NOT changed

- `src/cli/index.ts` (`cmdClean`'s message mapping) — the fix
  makes the error carry the phrases the mapping already looks
  for; inverting the mapping would have reclassified every
  unexpected `clean` error as 4, including future validation
  errors with new messages.
- `src/cli/run-exit-code.ts`, `src/core/verdict.ts`,
  `src/reports/json-report.ts`, `src/ui/run-status.ts`, the
  simulator adapter — no verdict, report, status, or exit-code
  logic touched.
- `release/` and the frozen package — untouched.
- No docs updated: README §11 already states exit 4 covers
  "unsafe cleanup (a directory that could not be verified
  gone)"; this fix makes the code match the documented table
  rather than changing the table. (If the coordinator wants a
  changelog line, that is a docs follow-up, not part of this fix.)
- No other tests touched; no test outside the new file was
  added or modified.

## 8. For the coordinator / reviewer

- Merge order: branch is based on main `168d072`; rebase/merge
  conflict risk: none expected — one production file (two
  `try/catch` wraps + a docstring sentence) and one new test
  file, no other file touched.
- The fail-first proof (log 03) and the live before/after probe
  (logs 00/04) are the two independent confirmations of the fix;
  either alone would suffice, both are recorded.
- Open question for R2 (none from this fix): the `clean` order
  is unchanged — the run directory is deleted before the sweep,
  so a sweep failure exits 4 with the run already gone (test 1
  asserts this). If R2 wants `clean` to be atomic (sweep first,
  or restore the run on sweep failure), that is a separate
  behaviour change, not part of this exit-code fix.

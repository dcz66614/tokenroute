# Independent Review — P038 FIX-CLEAN-EXIT (`clean` exit-code fix)

- **Branch reviewed:** `fix-clean-exit`, output commit `bb3436b`
  (code `66fb049` + metadata `bb3436b`), base main `168d072`
- **Review branch:** `review-clean-exit`, worktree
  `/home/hatch/workspace/projects/P038-tokenroute-review-clean-exit`,
  checked out at `bb3436b`
- **Reviewer:** independent reviewer (never touched the fix; no
  production or test code edited — one temporary revert of
  `src/reports/run-store.ts` only, restored byte-identical, SHA
  verified before/after)
- **Verdict: PASS — merge-ready, no findings.** One non-blocking
  observation (§6) and the ruling on the builder's open question
  (§7) are recorded for the coordinator / R2 draft; neither blocks
  merging.

## 1. Diff scope (verified from disk)

`git diff 168d072 bb3436b --name-only` shows exactly:

- `src/reports/run-store.ts` (+28/−3 in the code commit)
- `tests/integration/clean-exit-code.test.ts` (new, 282 lines, 3 tests)
- `handoffs/FIX-CLEAN-EXIT/` package (handoff.md + 6 logs + probe script)

`git diff 168d072 bb3436b -- src/cli/index.ts src/local-server/index.ts
release/` is empty: **`cmdClean`, the local server, the `run`
path, verdict logic, and `release/` are all untouched.** The only
production change is two `try/catch` wraps plus one docstring
sentence in `run-store.ts`. Scope claim in the builder handoff
confirmed.

## 2. The fix is correct and minimal

Read the `run-store.ts` diff in full (base `57f7703` → `f3f83cb`):

- `deleteRunDirectory` (`run-store.ts:225-237`): `rm` throw is
  caught and rethrown as ``run-store: cleanup failed, run
  directory still exists: ${runId} (rm failed: ${detail})``.
- `sweepTempProfiles` (`run-store.ts:295-308`): same shape,
  ``run-store: temp profile cleanup failed, directory still
  exists: ${dir} (rm failed: ${detail})``.
- The post-`rm` `existsSync` checks are unchanged, so the
  previously reachable exit-4 path (rm returns but the directory
  remains) is untouched.
- `${detail}` is the original `rm` message (e.g. EBUSY), so the
  failure stays diagnosable instead of being swallowed; non-`Error`
  throws are handled via `String(error)`.

Correctness of the classification: `cmdClean`
(`src/cli/index.ts:568-574`, untouched) maps to 4 iff the message
contains `"cleanup failed"` or `"still exists"`. Both rethrown
messages contain **both** phrases, so a throwing `rm` now exits 4
exactly like a returning-but-remaining `rm` already did. Validation
errors keep their existing messages (no such phrases) and still
exit 2 — the validation→2 mapping is not inverted, so no future
validation error can be swept into 4. Fixing in run-store rather
than in `cmdClean` is the right call, and matches the approach
this review line itself recommended (catch `rm` in run-store,
rethrow as cleanup-failed).

Call-graph check (reviewer-ran `grep`): `deleteRunDirectory` and
`sweepTempProfiles` are called only from `cleanRun`
(`run-store.ts:339-340`), which is called only from `cmdClean`
and POST /api/clean. The `run` path cannot be affected by this
change by construction — and the test evidence in §4 confirms it
empirically.

## 3. Local-server POST /api/clean — same fix, safe, verified live

The builder claims the fix also repairs the server's
POST /api/clean 500/400 classification "for free". Verified:

- `src/local-server/index.ts:499-505` (untouched) sniffs the
  **same two phrases** as `cmdClean` (→ 500 + stage `"report"`,
  else 400 + stage `"config-validation"`), over the **same
  `cleanRun`** (reused verbatim). The rethrown message therefore
  flips the server from 400 to 500 with zero server-code change.
- This is not a scope expansion: no server logic changed, no new
  branch, no new behaviour except the classification the fix
  exists to correct. A genuine deletion failure is a server-side
  failure (500), not a client validation error (400) — the old
  400 was the same misclassification as the CLI's old 2.
- **Verified live by the reviewer** (not just by reading): my
  `review-apiclean-check.mts` (log 08) started the real server,
  bind-mounted a leftover marked profile, and POSTed /api/clean:
  **status 500, stage `"report"`, error carrying the
  cleanup-failed message**; unmounted control POST returned
  **200** with the profile listed deleted. Profile + credential
  survived; no mounts leaked.
- Pre-fix server behaviour (400) was not re-proven live; it
  follows by the same mechanism my fail/pass proof establishes
  for the CLI (raw EBUSY message contains neither phrase, so the
  server's identical sniff must return 400). Flagged here as
  inference, not as a separately executed check.
- Observation (non-blocking, §6): no dedicated server test
  covers the /api/clean classification; it is covered indirectly
  (shared `cleanRun` + CLI regression test) and by this review's
  live check.

## 4. Reviewer re-runs (all in the review worktree, Node v24.22.1)

| Check | Result | Log |
|---|---|---|
| `npm run typecheck` | exit 0, no errors | `01-typecheck.log` |
| New file in isolation (`clean-exit-code.test.ts`) | **3/3**, exit 0 | `02-clean-exit-isolated.log` |
| Full vitest, `TOKENROUTE_GEMINI_CLI_SRC=…/P038-tokenroute-t005-gemini-copy` | **318/318, 11 files**, exit 0 | `05-vitest-full.log` |
| `npm run verify:privacy` | **PASS, 0 hits in 670 files**, exit 0 | `06-privacy.log` |
| Run-path subset (`cleanup-failure` + `cli-exit-code`) | **10/10** (3 + 7), exit 0 | `07-run-path-subset.log` |

Full-suite decomposition matches the builder's claim: 315
pre-existing + 3 new (binding 105, simulator 103, resource-uri
35, report 25, verdict-fault 13, gemini-cli 13, loopback 10,
cli-exit-code 7, clean-exit-code 3, cleanup-failure 3, smoke 1).
`report.test.ts` 25/25 includes "clean --run latest via the CLI
removes the run and exits 0, then exits 2", so the happy-path and
validation-path exit behaviour is unchanged.

## 5. Fail/pass proof (reviewer-executed, not re-quoted)

- SHA of fixed `src/reports/run-store.ts` before revert:
  `c758b6c4b58f6a88c3153f6bad4dbeec9b10ac89d2bab9bdf1e9ee678f704a55`
  — identical to the builder's claimed SHA.
- Reverted only that file to base (`git checkout 168d072 --
  src/reports/run-store.ts`; `grep -c "rm failed"` → 0) and ran
  the new file: **2 failed / 1 passed, exit 1** (log 03).
  Test 1 fails at `clean-exit-code.test.ts:208` with
  `AssertionError: expected 2 to be 4` — the real CLI subprocess
  exited 2 on the unfixed code, reproducing the bug end to end.
  Test 3 fails at `:270` with `expected 'EBUSY: resource busy or
  locked, rmdir …' to match /cleanup failed/` — the raw `rm`
  message on the unfixed code. The control test still passes.
- Restored with `git checkout bb3436b -- src/reports/run-store.ts`;
  SHA after restore is byte-identical
  (`c758b6c4…f704a55`, same as before); `git status` clean for
  that file. Re-ran the new file: **3/3 green, exit 0**
  (log `03b-restore-green.log`).
- The tests therefore detect exactly the bug they were written
  for, at both fix sites, and the revert/restore cycle left no
  residue.

## 6. Live CLI evidence (reviewer-executed)

Adapted the builder's probe script to the review worktree
(`review-clean-probe.sh`, log 04):

- Real CLI `run --adapter simulator --suite TR-01`: exit 0.
- Leftover marked profile with seeded credential, bind-mounted:
  real CLI `clean --run latest` → **exit 4**, stderr
  `tokenroute: clean failed: run-store: temp profile cleanup
  failed, directory still exists: …/tr-profile-probe (rm failed:
  EBUSY: resource busy or locked, rmdir '…/tr-profile-probe')`.
- After unmount: profile dir **survives**, `credential.json`
  **survives**, marker **survives**; run dir gone (0 remaining).
- Control in the same probe: fresh run + unmounted clean →
  **exit 0**, `Cleaned run run-20261203-214607-6d69cc.`,
  `Temp profiles removed: 1 (skipped unmarked: 0).`
- `mount | grep tokenroute` empty afterwards; no leftover probe
  dirs; no leaked mounts after any run in this review.

## 7. Ruling on the open question — run deleted before a sweep failure

The builder notes `clean` still deletes the run directory before
the sweep, so a sweep failure exits 4 with the run already gone
(the new test 1 asserts this), and asks whether that blocks the
fix. **Ruling: not a blocker — disclosed known issue for the R2
draft, with atomicity as a separate future change.**

Reasons:

1. The defect under fix is exit-code misclassification (2 vs 4),
   not atomicity. The fix's scope is exactly that
   misclassification, and it is correct and complete within it.
2. The non-atomic order pre-existed the fix: `cleanRun` at base
   `168d072` already called `deleteRunDirectory` before
   `sweepTempProfiles` (`run-store.ts:339-340`). The fix neither
   introduces nor worsens it. The new test makes the pre-existing
   order explicit (asserted, commented) rather than hidden, and
   the `cleanRun` docstring already discloses the partial state
   ("Throws (nothing deleted yet, or only the run dir)").
3. No safety impact: the safety-critical artifact is the
   credential-bearing profile, which survives the failure (proven
   live in §6). What is lost is the local run record the user
   explicitly asked `clean` to delete; the failure is about a
   different artifact (the leftover profile), and exit 4 correctly
   signals the clean did not fully succeed.
4. Making `clean` atomic (sweep-first, or restore-on-failure) is a
   behaviour change with its own design questions — e.g.
   sweep-first changes which artifact remains on failure, and
   restore would need to resurrect a deleted directory — and
   belongs in the R2 draft as a disclosed item, not bolted onto
   an exit-code fix. Recommended R2-draft wording: "`clean` is
   not atomic: on a temp-profile sweep failure it exits 4 with
   the run directory already deleted (test 1 asserts this);
   atomicity (sweep-first or restore) is a separate future
   change."

## 8. Findings

None. No CHANGES REQUIRED items.

## 9. Observations (non-blocking, for the coordinator)

1. No dedicated test covers POST /api/clean's 500/400
   classification; it is covered indirectly via the shared
   `cleanRun` and the CLI regression test, plus this review's
   live check (§3). If the coordinator wants belt-and-braces, a
   server-side test could be added in a future change — not
   required for this merge.
2. The rethrown message asserts "directory still exists" without
   re-checking existence after a throwing `rm`. In every
   realistic failure mode (EBUSY on a mount point, partial
   failure mid-`rm`) the directory does remain, and the tests
   prove it for EBUSY; the classification (exit 4) would be
   correct even in the hypothetical case where the directory
   were gone despite the throw. Not a defect.

## 10. Merge recommendation

**Merge `fix-clean-exit` (`bb3436b`) into main.** Base is
`168d072`, no conflicts expected (one production file, one new
test file, handoff package). No docs update needed: README §11
already states exit 4 covers "unsafe cleanup", and this fix makes
the code match the documented table. Carry §7's wording into the
R2 draft as a disclosed known issue.

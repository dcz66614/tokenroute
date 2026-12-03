# Handoff — P038 REVIEW-P2-CLEANUP (R1 P2-R1-03)

- **Verdict: PASS — merge-ready.**
- **Reviewed branch/commit:** `fix-p2-cleanup` at
  `8ef4cd939a9228d843a76b8d6fa1a604bbb40f02` (code `f4e0c3b` +
  metadata `8ef4cd9`; base main `c85bcd2`).
- **Review branch:** `review-p2-cleanup`, worktree
  `/home/hatch/workspace/projects/P038-tokenroute-review-p2-cleanup`.
- **Review commit:** `65c34097f94a4a4ee702a5b2520f17957ee56e78`
  (`review/REVIEW-P2-CLEANUP.md`); this handoff package is the
  follow-up metadata commit on the same branch. Do NOT merge
  (coordinator merges after review).

## 1. What was verified from disk (not trusted from the handoff)

- **Diff scope:** `git diff c85bcd2..8ef4cd9 --stat` shows only
  `tests/integration/cleanup-failure.test.ts` (+386 lines) and the
  builder's `handoffs/FIX-P2-CLEANUP/` package.
  `git diff c85bcd2..8ef4cd9 -- src/ release/` is empty — no
  production or release change.
- **Independent re-runs in the review worktree:** typecheck exit 0;
  new file in isolation 3/3; full vitest **315/315** (10 files) with
  `TOKENROUTE_GEMINI_CLI_SRC=/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy`;
  fail-first mutation **1 failed / 2 passed, exit 1** (at
  `mountApplied`), file restored byte-identical (SHA-256
  `e60c786348862b3d77aee698b5c7c8523ec996e71c669f3afcc19245b742c268`
  before and after), re-run green 3/3. Logs in `logs/`.
- **Failure simulation is genuine:** bind-mount makes the
  production `rm` throw EBUSY; dir + credential file + marker
  survive (test 1); `mountApplied` guard fails loudly instead of
  passing vacuously; no mocked/stubbed failure.
- **Production paths read from disk:** simulator `clearCredential`
  + `executeScenario` `finally` → `cleanupOk: false`;
  `buildReport` → `tempProfileCleanup: "failed"`; `deriveRunStatus`
  → INCOMPLETE; `cmdRun` → `sawCleanupFailure` →
  `decideRunExitCode` → 4. The test's `exitCodeInputFor` helper
  matches `cmdRun`'s aggregation field-for-field
  (`src/cli/index.ts:338-364`).
- **Hygiene:** `mount | grep tokenroute` empty after every run;
  `.tokenroute/tmp/` empty; real HOME / Gemini profile / Keychain /
  real tokens never touched; FULL_CLI_E2E not claimed.

## 2. Ruling on the INCOMPLETE reading (key question)

**The builder's run-level reading is faithful.** "最终报告为
INCOMPLETE" is the run-level report status
(`deriveRunStatus(report) === "INCOMPLETE"` via
`tempProfileCleanup === "failed"`), not a per-row INCOMPLETE
verdict. Grounds (full reasoning in
`review/REVIEW-P2-CLEANUP.md` §4): R1 says "最终报告", not "行
verdict"; PROJECT_BOOK §13.7 ("清理失败返回 INCOMPLETE，不得报告
PASS") and §11 (exit 4 includes cleanup failure) are run-level;
a row INCOMPLETE verdict would falsify the routing evidence
(`verdict.ts`: INCOMPLETE means request not issued / adapter error
/ evidence incomplete — none holds after a cleanup failure);
the codebase separates the channels (`cleanupOk` vs
`verdict`/`evidenceComplete`; `sawIncomplete` vs
`sawCleanupFailure` in `decideRunExitCode`); and R1 classifies the
item as a test-evidence gap with the handling already present —
a per-row verdict change would be a production design change,
incoherent with that classification. No production change is
demanded. If R2 wants a row INCOMPLETE verdict, that is a new
design decision to dispatch separately.

## 3. The `clean` exit-2 finding: CONFIRMED (real, out of scope, not a blocker)

- **Mechanism (from disk):** `sweepTempProfiles`
  (`src/reports/run-store.ts:284-286`) calls `rm(...)` directly;
  on EBUSY the error propagates before the post-`rm` existence
  check that throws `"... cleanup failed ... still exists ..."`.
  `cmdClean` (`src/cli/index.ts:568`) maps to 4 only on messages
  containing `"cleanup failed"` or `"still exists"`, so EBUSY falls
  through to 2. This contradicts the run-store docstring
  (`run-store.ts:297`) and PROJECT_BOOK §11.
- **Independent live reproduction** (log 05 in this package):
  real CLI `clean --run latest` against a bind-mounted leftover
  marked profile → **exit 2**, stderr `tokenroute: clean failed:
  EBUSY: resource busy or locked, rmdir '.../tr-profile-...'`,
  profile and credential survive; mounts verified empty afterwards.
  (First probe attempt exited 0 because the mount source lacked
  the marker — the sweep skipped it as unmarked — which
  independently confirms why the test re-plants the marker in the
  mount source.)
- **Run path unaffected:** any `clearCredential` throw →
  `cleanupOk: false` → report INCOMPLETE → exit 4, proven by the
  new tests.

## 4. For the coordinator / R2 draft

- **Merge:** this item is PASS and merge-ready (one new test file;
  no rebase risk expected despite main having moved on —
  `4e0d5a6` at dispatch, `2b8ce75` at review time).
- **Disclosed known issue for the R2 draft:** `tokenroute clean`
  exits 2, not 4, on a genuine deletion failure (spec §11 says 4).
  The profile is never wrongly deleted — fail-closed on the data,
  wrong only on the exit code.
- **Recommended follow-up dispatch (P1, separate from this item):**
  fix the `clean` mapping (catch `rm` errors in run-store and
  rethrow as cleanup-failed, or invert `cmdClean`'s mapping) plus
  a `clean`-path regression test reusing the bind-mount technique
  from `tests/integration/cleanup-failure.test.ts`.
- **No P0/P1/P2 items against this change.** Non-blocking notes
  (real-subprocess CLI `run` exit 4 unachievable by design, same
  FIX-R1-03 precedent; baseline not re-run by the reviewer) are in
  `review/REVIEW-P2-CLEANUP.md` §6–§7.

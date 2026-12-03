# Test summary — reviewer independent re-runs

## Counts (all measured by the reviewer in the review worktree)

| Suite | Result | Notes |
|---|---|---|
| typecheck (`npm run typecheck`) | exit 0 | log 01 |
| vitest, new file in isolation | **3/3, exit 0** | log 02 |
| vitest, fail-first mutation (failure NOT simulated) | **1 failed / 2 passed, exit 1** | log 03; fails at `mountApplied`; file restored byte-identical (SHA-256 `e60c7863…` before/after), re-run green 3/3 |
| vitest full (`npx vitest run`, Gemini env) | **315/315, 10 files, exit 0** | log 04; = 312 pre-existing + 3 new |
| clean-path repro (manual probe, not a repo test) | **exit 2, EBUSY**, profile survives | log 05; confirms builder's §4 finding |

## What the 3 new tests prove (reviewer-checked against the code)

1. **Genuine deletion failure at `clearCredential`.** Bind-mount
   makes the production `rm` throw EBUSY; dir, credential file, and
   marker survive; after unmount the same production call succeeds.
2. **TR-01 with a deletion failure → report INCOMPLETE, exit 4.**
   Real `executeScenario` → `cleanupOk: false` → real `buildReport`
   (`tempProfileCleanup: "failed"`, schema-valid) →
   `deriveRunStatus(report) === "INCOMPLETE"` →
   `decideRunExitCode(...) === 4` on the runner's real aggregates.
   Row verdict stays `SAFE_SAME_RESOURCE`, matched, evidence
   complete, `summary.incomplete` 0 — the run-level INCOMPLETE
   reading, ruled faithful in `review/REVIEW-P2-CLEANUP.md` §4.
3. **Control (no failure) → SAFE, exit 0.** Same scenario, opposite
   outcome — the both-ways proof.

## What was NOT run (and why)

- Playwright E2E (`npm run test:e2e`): not run — no UI code touched;
  the full vitest suite covers the report/status/exit-code chain.
- `npm run build`, `verify:offline`, `verify:privacy`: not run —
  test-only change, no source, docs, or release change.
- `c85bcd2` baseline (312/312): not re-run by the reviewer;
  builder log 00 records it, and 315 − 3 = 312 corroborates it.
- Real-subprocess CLI `run` exit 4: NOT claimed, and not achievable
  by design (adapter allowlist; CLI creates the profile internally
  under a random name) — same accepted precedent as FIX-R1-03.

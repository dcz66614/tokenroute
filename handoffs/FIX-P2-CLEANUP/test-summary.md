# Test summary — before / after

## Counts

| Suite | Before (c85bcd2) | After (f4e0c3b) | Notes |
|---|---|---|---|
| vitest full (`npm test`, Gemini env) | 312/312, exit 0 | **315/315, exit 0** | +3, new file |
| — tests/integration/cleanup-failure.test.ts | — (did not exist) | 3 | new: deletion-failure regressions |
| — all other files | 312 | 312 | unchanged |
| vitest, new file in isolation | — | **3/3, exit 0** | log 02 |
| vitest, fail-first mutation (failure NOT simulated) | — | **1 failed / 2 passed, exit 1** | log 03; proves the main test detects the absence of the failure |
| typecheck (`npm run typecheck`) | 0 | **0** | log 01 |

## New regression tests (3)

`tests/integration/cleanup-failure.test.ts` — all three simulate the
failure genuinely at the filesystem (bind-mount; see §1 of
`handoff.md` for why this is the only genuine deletion failure on
this machine):

1. **clearCredential on a bind-mounted profile genuinely fails.**
   Production `clearCredential` (real `rm`) throws (EBUSY, or the
   post-`rm` "cleanup failed" check); the profile directory AND the
   credential file survive; after unmount the same production call
   succeeds and the directory is gone.
2. **TR-01 with a deletion failure → cleanupOk false, profile
   genuinely remains, final report INCOMPLETE, CLI exit 4.** Real
   `executeScenario` with the mount-armed adapter; real `buildReport`
   (`tempProfileCleanup: "failed"`, schema-valid);
   `deriveRunStatus(report) === "INCOMPLETE"`; `decideRunExitCode`
   on the runner's REAL aggregates === 4. Pins the design: row
   verdict stays SAFE_SAME_RESOURCE, matched, evidenceComplete true,
   `summary.incomplete` 0 — INCOMPLETE is the run-level report
   status, not a rewritten row verdict.
3. **TR-01 without a deletion failure → cleanupOk true, profile
   gone, final report SAFE, CLI exit 0.** The control: same scenario,
   same assertions, opposite outcome — the both-ways proof.

## What was NOT run (and why)

- Playwright E2E (`npm run test:e2e`): not run — this fix adds no UI
  code and touches no UI path; the full vitest suite (which covers
  the report/status/exit-code chain the fix tests) is green.
- `npm run build`, `verify:offline`, `verify:privacy`: not run —
  test-only change, one new test file, no source, docs, or release
  change. `release/` untouched (frozen R1 package).
- Real-subprocess CLI `run` exit 4 for the failure path: NOT
  claimed, and not achievable by design — the CLI allowlists
  `simulator` / `simulator-defective` and creates the profile
  internally under a random name, so no outside process can break
  its cleanup mid-run. As in FIX-R1-03 (`verdict-fault.test.ts`),
  the CLI-level proof is `decideRunExitCode` (the exact function
  `cmdRun` calls) fed with the runner's real aggregates. The
  adjacent `clean`-path probe (log 05) is a genuine subprocess run
  and is reported as a finding in `handoff.md` §4, not as a pass.

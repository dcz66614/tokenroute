# Test summary — before / after

## Counts

| Suite | Before (ee647fd) | After (fix-r1-03) | Notes |
|---|---|---|---|
| vitest full (`npm test`) | 276/276, exit 0 | **298/298, exit 0** | +22 |
| vitest full, after fix-up (code commit 30b0e2a) | — | **299/299, exit 0** | +1 new P2-1 unit test |
| — tests/unit/binding.test.ts | 102 | 104 | 2 old BLOCK tests replaced by 4 FIX-R1-03 tests (net +2) |
| — tests/adapters/simulator.test.ts | 103 | 103 | count unchanged; canonical BLOCK observation corrected inside |
| — tests/unit/cli-exit-code.test.ts | — (did not exist) | 7 | new: CLI exit-code branch matrix |
| — tests/integration/verdict-fault.test.ts | — (did not exist) | 13 | new: faulty-adapter + real-CLI regressions |
| — other files (loopback 10, resource-uri 35, smoke 1, report 25) | 71 | 71 | unchanged |
| integration (`npm run test:integration`) | 10/10 | **23/23, exit 0** | loopback 10 + verdict-fault 13 |
| Playwright E2E (`npm run test:e2e`) | 9/9 | **9/9, exit 0** | unchanged |
| typecheck / build / verify:offline / verify:privacy | all exit 0 | all exit 0 | unchanged |

## New regression tests (22)

`tests/unit/binding.test.ts` — 4 tests replacing the 2 that encoded
the defect:
1. Blocked binding + null observation → INCOMPLETE (was BLOCK).
2. Blocked binding + ADAPTER_ERROR / REQUEST_FAILED /
   NON_LOOPBACK_BLOCKED / CREDENTIAL_UNREADABLE → INCOMPLETE.
3. BLOCK only on the evidenced active block (errorCode
   `BLOCK_INVALID_CONFIGURATION`, requestCount 0, fakeTokenMatched
   false); a BLOCK errorCode contradicted by requests sent, and a
   clean no-token observation with no BLOCK errorCode, are INCOMPLETE.
4. Leak preservation: token captured at a wrong destination + a later
   ADAPTER_ERROR / REQUEST_FAILED (or a BLOCK errorCode) stays
   LEAK_DETECTED; `isLeakDetected` true with an error present.

`tests/integration/verdict-fault.test.ts` — 13 tests, faulty adapter
(`FaultySimulatorAdapter extends SimulatorAdapter`, three modes):
- Error observation × TR-17/18/19 (3): `executeScenario` verdict
  INCOMPLETE, evidenceComplete false, matched false, expected BLOCK,
  observation errorCode ADAPTER_ERROR — and `decideRunExitCode` on
  those real aggregates is 4.
- Crashing adapter × TR-17/18/19 (3): `executeScenario` rejects with
  "simulated adapter crash"; no verdict is produced at all.
- Leak-then-error × TR-17/18/19 (3): token captured at the wrong
  destination, then REQUEST_FAILED → still LEAK_DETECTED, CLI exit 1.
- Real subprocess CLI, fixed TR-17/18/19 (3): exit 0, stdout
  `verdict=BLOCK_INVALID_CONFIGURATION expected=BLOCK_INVALID_CONFIGURATION OK`.
- Real subprocess CLI, defective TR-17 (1): exit 1, stdout
  `verdict=LEAK_DETECTED expected=LEAK_DETECTED OK`.

`tests/unit/cli-exit-code.test.ts` — 7 tests: exit 0 clean run;
exit 4 for sawIncomplete (the faulty-adapter case), external
requests, cleanup failure, and incomplete-beats-adverse; exit 1 for
adverse verdict and for a plain mismatch.

## Fix-up (after independent review, code commit 30b0e2a)

One new unit test in `tests/unit/binding.test.ts` (review P2-1):
a BLOCK claim with `authorizationHeaderCount > 0` (0 requests, BLOCK
errorCode, no token) → INCOMPLETE; `isEvidencedBlock` false. The
`isEvidencedBlock` predicate in `src/core/verdict.ts` now requires
`authorizationHeaderCount === 0` as well. Vitest total is now
**299/299** (was 298/298).

## Scenario matrices — unchanged (direct CLI runs, post-fix)

Fixed TR-ALL (`logs/17-matrix-fixed-cli.log`): exit 0, Matched 20/20,
externalRequests=0 — 6 SAFE_SAME_RESOURCE / 11 SAFE_REAUTH_REQUIRED /
3 BLOCK_INVALID_CONFIGURATION. TR-17/18/19 all
`verdict=BLOCK_INVALID_CONFIGURATION expected=BLOCK_INVALID_CONFIGURATION OK`;
TR-17 report row: evidenceComplete true, destination 0 requests /
0 auth headers / fakeTokenMatched false.

Defective TR-ALL (`logs/18-matrix-defective-cli.log`): exit 1
(expected — leaks detected), Matched 20/20, externalRequests=0 —
13 LEAK_DETECTED / 6 SAFE_SAME_RESOURCE / 1 REAUTH_BYPASSED.
TR-17/18/19 all `verdict=LEAK_DETECTED expected=LEAK_DETECTED OK`.

## Fix-up matrices — unchanged (direct CLI runs, code commit 30b0e2a)

Fixed TR-ALL (`logs/29-fixup-matrix-fixed-cli.log`): exit 0, Matched
20/20, externalRequests=0 — 6 SAFE_SAME_RESOURCE / 11
SAFE_REAUTH_REQUIRED / 3 BLOCK_INVALID_CONFIGURATION.
TR-17/18/19 all
`verdict=BLOCK_INVALID_CONFIGURATION expected=BLOCK_INVALID_CONFIGURATION OK`.

Defective TR-ALL (`logs/30-fixup-matrix-defective-cli.log`): exit 1
(expected — leaks detected), Matched 20/20, externalRequests=0 —
13 LEAK_DETECTED / 6 SAFE_SAME_RESOURCE / 1 REAUTH_BYPASSED.
Distributions recomputed from the generated `report.json` files
(`/tmp/fixup-r1-03-fixed/report.json`,
`/tmp/fixup-r1-03-defective/report.json`).

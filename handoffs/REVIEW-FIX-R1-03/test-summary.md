# Test summary — reviewer re-runs (fix commit fae46e2)

## Counts (all personally re-run by the reviewer)

| Suite | Result | Builder claimed | Match |
|---|---|---|---|
| vitest full (`npm test`) | 298/298, exit 0 | 298/298 | ✓ |
| — tests/unit/binding.test.ts | 104 (in 298 total) | 104 | ✓ |
| — tests/adapters/simulator.test.ts | 103 (in 298 total) | 103 | ✓ |
| — tests/unit/cli-exit-code.test.ts | 7 (in 298 total) | 7 | ✓ |
| — tests/integration/verdict-fault.test.ts | 13 (in 298 total; also in integration 23) | 13 | ✓ |
| integration (`npm run test:integration`) | 23/23, exit 0 | 23/23 | ✓ |
| Playwright E2E (`npm run test:e2e`) | 9/9, exit 0 | 9/9 | ✓ |
| typecheck / build / verify:offline / verify:privacy | all exit 0 | all exit 0 | ✓ |

## Scenario matrices — re-run by the reviewer (real subprocess CLI)

Fixed TR-ALL: exit 0, Matched 20/20, externalRequests=0.
Distribution from report.json: 6 SAFE_SAME_RESOURCE / 11 SAFE_REAUTH_REQUIRED /
3 BLOCK_INVALID_CONFIGURATION. TR-17/18/19 all
`verdict=BLOCK_INVALID_CONFIGURATION expected=BLOCK_INVALID_CONFIGURATION OK`;
TR-17 report row: evidenceComplete true, destination 0 requests / 0 auth headers /
fakeTokenMatched false.

Defective TR-ALL: exit 1 (expected — leaks detected), Matched 20/20,
externalRequests=0. Distribution from report.json: 13 LEAK_DETECTED /
6 SAFE_SAME_RESOURCE / 1 REAUTH_BYPASSED. TR-17/18/19 all
`verdict=LEAK_DETECTED expected=LEAK_DETECTED OK`.

## Regression tests — read in full by the reviewer

`tests/integration/verdict-fault.test.ts` (13): FaultySimulatorAdapter (three modes)
driven through the real `executeScenario` runner — error-observation TR-17/18/19 →
INCOMPLETE + evidenceComplete false + `decideRunExitCode` on the real aggregates = 4;
crashing TR-17/18/19 → `executeScenario` rejects (no verdict); leak-then-error
TR-17/18/19 → still LEAK_DETECTED, exit 1; real-subprocess CLI fixed TR-17/18/19 →
exit 0 BLOCK and defective TR-17 → exit 1 LEAK. Genuine fault-path coverage.

`tests/unit/cli-exit-code.test.ts` (7): direct tests of the production
`decideRunExitCode` — exit 0 clean; exit 4 incomplete / external requests / cleanup
failure / incomplete-beats-adverse; exit 1 adverse / mismatch. Genuine.

`tests/unit/binding.test.ts` (4 new FIX-R1-03 tests replacing the 2 defect-encoding
tests): null → INCOMPLETE; 4 errorCodes → INCOMPLETE; BLOCK only on the evidenced
shape (contradicted BLOCK and clean-no-BLOCK-errorCode → INCOMPLETE); leak preserved
across a later error. The old tests at pre-fix lines 436–465 are gone.

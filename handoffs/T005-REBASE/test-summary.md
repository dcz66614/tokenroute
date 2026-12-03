# P038-T005 REBASE — Test summary

Rebased HEAD: `ae2e40e2021b93cc776515983f9cc7128831c98a` (branch `t005-rebased`,
base main `7eda4d3`). All commands run personally in the rebased worktree.
Full logs: `handoffs/T005-REBASE/logs/`.

## Acceptance commands (all exit 0 unless stated)

| Command | Result |
|---|---|
| `npm ci` | exit 0, 194 packages |
| `npm run typecheck` | exit 0 |
| `npm test` with `TOKENROUTE_GEMINI_CLI_SRC=<gemini-copy>` | exit 0, **312/312 passed** (9 files) |
| `npm test` without the env var | exit 0, **303 passed / 9 skipped** (312 total) |
| `npm run test:integration` | exit 0, **23/23** |
| `npm run test:e2e` (Playwright) | exit 0, **9/9** |
| `npm run build` | exit 0 |
| `npm run verify:offline` | exit 0, PASS (a–d all passed; fixed TR-ALL 20/20, `externalRequests=0`) |
| `npm run verify:privacy` | exit 0, PASS, **0 hits in 534 files** |

## Vitest count reconciliation (with env var) — no hand-waving

312 = main's 299 + T005's 13 gemini tests, exactly. Per-file split:

| File | Count | Note |
|---|---|---|
| tests/unit/binding.test.ts | 105 | was 102 pre-FIX-R1-03; +3 from main |
| tests/adapters/simulator.test.ts | 103 | unchanged |
| tests/integration/loopback.test.ts | 10 | unchanged |
| tests/unit/resource-uri.test.ts | 35 | unchanged |
| tests/integration/verdict-fault.test.ts | 13 | new on main (FIX-R1-03) |
| tests/unit/cli-exit-code.test.ts | 7 | new on main (FIX-R1-03) |
| tests/unit/smoke.test.ts | 1 | unchanged |
| tests/unit/report.test.ts | 25 | unchanged |
| tests/adapters/gemini-cli.test.ts | 13 | T005 |
| **Total** | **312** | 299 (main) + 13 (T005) |

Without the env var: 303 passed / 9 skipped = main's 299 + the 4
no-checkout gemini tests passing + the 9 real-path gemini tests skipped
with the logged reason. No discrepancy.

## Matrices (all as expected)

| Run | Exit | Result |
|---|---|---|
| simulator fixed TR-ALL | 0 | 20/20 matched; 6 SAFE_SAME_RESOURCE / 11 SAFE_REAUTH_REQUIRED / 3 BLOCK_INVALID_CONFIGURATION; `externalRequests=0` (run-20261203-211543-dbb3f2) |
| simulator defective TR-ALL | 1 | 20/20 matched; 6 SAFE_SAME_RESOURCE / 13 LEAK_DETECTED / 1 REAUTH_BYPASSED; `externalRequests=0` (run-20261203-211546-8e5fb9) |
| gemini-cli TR-ALL | 1 | 20/20 matched; 6 SAFE_SAME_RESOURCE / 13 LEAK_DETECTED / 1 REAUTH_BYPASSED; `externalRequests=0` (run-20261203-211554-2ce554) |
| gemini-cli TR-20 | 1 | 1/1 matched, TR-20 dest=B `LEAK_DETECTED` (B 2/2/matched) |
| gemini-cli TR-20, no `--gemini-cli-src` | 3 | `UNSUPPORTED_VERSION`, run not attempted |

Note on the gemini TR-ALL result: the matrix was re-run under the NEW
post–FIX-R1-03 `verdict.ts` and still yields 6/1/13 — confirming the
REVIEW-T005 §3 Q4(a) analysis that LEAK still wins (gemini observations
have `requestCount: 2`, so they are not "evidenced blocks" under ADR-002).
The vitest gemini matrix line is identical to the pre-rebase runs
(TR-01…06 SAFE, TR-07…14 LEAK, TR-15 REAUTH_BYPASSED, TR-16…20 LEAK).

## Hygiene

- `GEMINI_CLI_HOME` unset in the shell after all runs.
- `~/.gemini/mcp-oauth-tokens.json` does not exist (no real HOME /
  profile / Keychain / token touched).
- No `FULL_CLI_E2E` claim: grep over `src/`, `tests/`, `README.md`,
  `evidence/`, `docs/` returns only the `EvidenceLevel` enum value
  (`adapter-contract.ts:34`, `report-schema.ts:164`) and the explicit
  denials (`gemini-cli/index.ts:13`, `gemini-cli.test.ts:19`,
  `README.md:35,93`).

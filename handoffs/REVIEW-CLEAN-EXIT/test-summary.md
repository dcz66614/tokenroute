# Test summary — P038 REVIEW-CLEAN-EXIT

All runs executed by the independent reviewer in the review
worktree
`/home/hatch/workspace/projects/P038-tokenroute-review-clean-exit`
at `bb3436b`, Node v24.22.1. Logs in `logs/`.

| # | Command | Result |
|---|---|---|
| 01 | `npm run typecheck` | exit 0, no errors |
| 02 | `npx vitest run tests/integration/clean-exit-code.test.ts` | 3/3 passed, exit 0 |
| 03 | Same as 02 with `src/reports/run-store.ts` temporarily reverted to base `168d072` | 2 failed / 1 passed, exit 1 — test 1 `expected 2 to be 4`, test 3 raw EBUSY not matching `/cleanup failed/`; control passed |
| 03b | Same as 02 after restoring `run-store.ts` byte-identical (SHA `c758b6c4…f704a55` before and after) | 3/3 passed, exit 0 |
| 04 | Live probe `review-clean-probe.sh` (real CLI, bind-mounted profile) | `clean` exit **4** with cleanup-failed/EBUSY message; profile + credential + marker survive; run dir gone; control clean exit **0**; no leaked mounts |
| 05 | `TOKENROUTE_GEMINI_CLI_SRC=/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy npx vitest run` | **318/318, 11 files**, exit 0 |
| 06 | `npm run verify:privacy` | **PASS, 0 hits in 670 files**, exit 0 |
| 07 | `npx vitest run tests/integration/cleanup-failure.test.ts tests/unit/cli-exit-code.test.ts` | **10/10** (3 + 7), exit 0 |
| 08 | Live check `review-apiclean-check.mts` (real local server, POST /api/clean) | mounted profile → **500, stage `"report"`**; control → **200**; no leaked mounts |

Full-suite decomposition (from log 05, reviewer-observed):
binding 105, simulator 103, resource-uri 35, report 25,
verdict-fault 13, gemini-cli 13, loopback 10, cli-exit-code 7,
clean-exit-code 3, cleanup-failure 3, smoke 1 = 318.

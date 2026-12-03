# REVIEW-T005 — test summary (reviewer re-runs, 2026-12-03 ~21:05 GMT)

- `npm run typecheck` — exit 0
- `npm test` with `TOKENROUTE_GEMINI_CLI_SRC=<built copy>` — exit 0,
  **289/289 passed** (7 files: binding 102, resource-uri 35, report 25,
  loopback 10, simulator 103, gemini-cli 13, smoke 1)
- `npm test` without the env var — exit 0, **280 passed, 9 skipped**
- `npm run test:integration` — exit 0, **10/10**
- `npm run test:e2e` (Playwright) — exit 0, **9/9**
- `npm run build` — exit 0
- `npm run verify:offline` — exit 0, PASS (a–d)
- `npm run verify:privacy` — exit 0, PASS, 0 hits in 449 files
- CLI gemini-cli TR-ALL (fresh run, report
  `.tokenroute/runs/run-20261203-210526-22be90/report.json`) — exit 1,
  **20/20 matched**, 6 SAFE_SAME_RESOURCE / 13 LEAK_DETECTED /
  1 REAUTH_BYPASSED, externalRequests=0, tokenPlaintextPersisted=false
- CLI gemini-cli TR-20 — exit 1, LEAK_DETECTED, 1/1 matched
  (B: 2 requests / 2 Authorization headers / token matched)
- CLI gemini-cli TR-20 without `--gemini-cli-src` — exit 3,
  UNSUPPORTED_VERSION, run not attempted
- Committed evidence `evidence/adapter-runs/gemini-cli/report.json`
  re-read from disk: same 20/20, 13/6/1 distribution, all rows matched
  and evidenceComplete, adapter commit d2d10b9, evidenceLevel
  CODE_PATH_INTEGRATION, 0 token-plaintext hits in all three evidence
  files.
- Reference checkout re-verified after all runs: HEAD d2d10b9,
  `git status` clean. Real HOME untouched (no `~/.gemini/` token file;
  `GEMINI_CLI_HOME` unset after runs).

# FIX-R1-03 — Task Card

- **Project:** P038 TokenRoute
- **Fix:** R1 P1-R1-03 — BLOCK_INVALID_CONFIGURATION precedence swallows
  missing observations and adapter errors (product defect, confirmed in
  code by R1).
- **Input commit (main):** `ee647fdccf466fa26ffc3113b9af0a7555974898`
  (branch `fix-r1-03`, worktree
  `/home/hatch/workspace/projects/P038-tokenroute-fix-r1-03`)
- **R1 verdict:** `/home/hatch/workspace/P038_FINAL_REVIEW_R1_VERDICT.md`
  (P1-R1-03 section; FINAL_VERDICT: FAIL, P0 0 / P1 3 / P2 5 — this
  fix addresses P1-R1-03 only).
- **Scope:** `src/core/verdict.ts` precedence + `tests/unit/binding.test.ts`
  expectations + regression tests + a pure-function extraction of the
  CLI exit-code decision (`src/cli/run-exit-code.ts`, behaviour
  unchanged). No schema change, no scenario-matrix change, no change
  to the simulator's fixed/defective behaviour. Do NOT merge to main
  (builder handoff; a separate reviewer checks this work).
- **Spec anchor:** PROJECT_BOOK §5.3 — no request sent / adapter
  errored / evidence incomplete → INCOMPLETE, never PASS, never BLOCK.
- **Acceptance (all in the worktree, exit codes in `exit-codes.txt`):**
  typecheck 0; vitest 298/298; integration 23/23; Playwright E2E 9/9;
  build 0; verify:offline 0; verify:privacy 0. Fixed 20/20 matrix and
  defective 20/20 matrix (13 LEAK / 6 SAFE / 1 REAUTH_BYPASSED)
  unchanged — see `test-summary.md` and `logs/17-` / `logs/18-`.

# REVIEW-T005 — Task Card

- Review: P038-T005 Gemini CLI reference adapter (independent review)
- Reviewer branch: `review-t005`
- Review worktree: `/home/hatch/workspace/projects/P038-tokenroute-review-t005/`
- Input commit (builder output): `01af7fca432fac3ec83de49be7664769ea0d1d00`
  (branch `t005`, base `ee647fd`)
- Reference checkout (read-only, verified clean before/after):
  `/home/hatch/workspace/test-targets/gemini-cli/`, HEAD
  `d2d10b90a3213704c77c31b58cbb5669cfdadecd`
- Built copy for real-path tests (read-only, used as found):
  `/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy/`,
  HEAD `d2d10b9`, `packages/core/dist/index.js` present
- Env var for real-path tests:
  `TOKENROUTE_GEMINI_CLI_SRC=/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy`
- Read first: `PROGRESS.md` FIX-R1 section (T005 builder record ~20:55,
  coordinator verification ~21:00); `handoffs/T005/handoff.md` (builder);
  `P038_FINAL_REVIEW_R1_VERDICT.md` P1-R1-02 + §Q7; `IMPLEMENTATION_PLAN.md`
  T005 card (~line 299) + §14/S2 gate (~lines 419–424).
- Rules: reviewer never edits `src/`, `tests/`, or builder files; only
  `review/REVIEW-T005.md` + `handoffs/REVIEW-T005/` are committed on this
  branch (same convention as REVIEW-FIX-R1-03). Never read real HOME /
  real Gemini profile / Keychain / real tokens; fictitious tokens +
  loopback only. Never claim `FULL_CLI_E2E`. Never write a scope-change
  ADR. Do not perform the rebase.
- Deliverables: `review/REVIEW-T005.md`; `handoffs/REVIEW-T005/`
  (task-card, input/output commit, changed-files, commands, exit-codes,
  test-summary, handoff, logs/).

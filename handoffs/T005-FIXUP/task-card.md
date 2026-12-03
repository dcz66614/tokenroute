# P038-T005 FIX-UP — task card

- Task: Fix the 2 P2s from REVIEW-T005 (`review/REVIEW-T005.md`, branch
  `review-t005`, commit `fba1ce6`, verdict CHANGES REQUIRED, P0 0 / P1 0 / P2 2).
  Nothing else.
- Branch: `t005`, worktree `/home/hatch/workspace/projects/P038-tokenroute-t005/`
- Input commit: `8a82ea32e7c1332721f97c716758b1448d8e6735` (HEAD before fix-up)
- Scope (exactly these two items):
  - P2-1 (concurrency limit undocumented): add ONE sentence to the adapter
    header comment in `src/adapters/gemini-cli/index.ts` AND one line in the
    README Limitations section, both stating the adapter is not safe for
    concurrent in-process use and callers must run sequentially
    (`GEMINI_CLI_HOME` is process-global).
  - P2-2 (test hardcodes builder path): replace every occurrence of the
    builder worktree path in `tests/adapters/gemini-cli.test.ts` (lines ~86,
    ~98, ~123) with a path that is nonexistent by construction (a fresh
    random path under `os.tmpdir()` that is never created). Tests must still
    exercise the missing-checkout path and assert `UNSUPPORTED_VERSION`.
- Forbidden (not touched): `verdict.ts`, `binding.test.ts`, `src/core/`,
  adapter logic, test expectations, README content beyond the one Limitations
  line, `release/` frozen products, the reference checkout
  `/home/hatch/workspace/test-targets/gemini-cli/`, the built copy
  `/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy/`, branch
  `review-t005`. No scope-change ADR. No `FULL_CLI_E2E` claim. No read of the
  user's real HOME, real Gemini profile, Keychain, or real tokens.
- Do NOT merge to main — the coordinator merges after re-review.

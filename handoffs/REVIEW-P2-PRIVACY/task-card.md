# Task card — P038 FIX-P2-PRIVACY independent review (P2-R1-02)

- Reviewer branch: `review-p2-privacy`, fresh worktree
  `/home/hatch/workspace/projects/P038-tokenroute-review-p2-privacy`
- Builder branch: `fix-p2-privacy`, tip
  `5d142f9c239035b0f76bccd6e8b8a6d9c6a26c27`
  (code commit `3fc8ae0`, metadata commit `5d142f9`); base `main` `c85bcd2`
- R1 item: P2-R1-02 — `verify:privacy` scan roots excluded `review/`
  (417 files scanned, 5 `review/` files unscanned at R1)
- Scope: verify from disk that the fix is exactly the header-comment sync
  + `"review"` added to `SCAN_ROOTS` in `scripts/verify-privacy.ts` and the
  `docs/SECURITY_BOUNDARY.md` §4 root-list sync; re-run typecheck,
  `verify:privacy`, and full vitest personally; prove `review/` is scanned
  (controlled pre-fix/post-fix experiment on the same file set); sample the
  literal `tr_fake_` lines and confirm none is a concrete token value;
  confirm `release/` untouched and token-free.
- Constraints: £0/$0, zero real humans; never edit `src/`, `tests/`,
  `scripts/`, or builder files; never read the user's real HOME, real
  Gemini profile, Keychain, or real tokens; logs contain no token plaintext
  (only the template string `tr_fake_<scenarioId>_<digest>`, format
  documentation); numbers all measured; Windows WINDOWS_NOT_TESTED; never
  claim FULL_CLI_E2E.
- Verdict: **PASS — merge-ready** (see `review/REVIEW-P2-PRIVACY.md`).
  No P0 / P1 / P2 items.

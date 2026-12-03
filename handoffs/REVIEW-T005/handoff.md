# REVIEW-T005 — Handoff (reviewer → coordinator)

## Verdict: CHANGES REQUIRED (P0 0 / P1 0 / P2 2)

The T005 adapter is correct and fully verified — every builder claim
I checked held up from disk, and every acceptance number was reproduced
personally (see test-summary). Two small P2 items block merge; both are
minutes of work for the builder. Full report: `review/REVIEW-T005.md`.

## What was verified (personally, not trusted)

- **Source lines in the reference checkout** (read, not copied from the
  handoff): `createTransport` at `mcp-client.ts:2459` ("Visible for
  Testing"); `connectToMcpServer :2004` → `new Client :2012` →
  `createTransport :2073` → `connect :2080`; name-keyed lookup
  `getCredentials(mcpServerName)` at `:2489–2490`; `homedir()` reads
  `GEMINI_CLI_HOME` first (`paths.ts:22–28`); token file
  `<homedir()>/.gemini/mcp-oauth-tokens.json` via `storage.ts:70–72,
  :92–107, :54–58`.
- **Adapter code read in full** (`index.ts`, `shim.ts`, `runner.ts`) +
  tests (`gemini-cli.test.ts`, 362 lines): isolation via
  `withIsolatedGeminiEnv` (save/restore, never touches `HOME`); the
  shim forwards requests verbatim and translates only the `initialize`
  response; the runner derives expectations from frozen `decideVerdict`
  and asserts `matched` per row — the 13-LEAK expectation is a
  falsifiable prediction, not a smuggled pass.
- **Acceptance set re-run** (see exit-codes/test-summary): typecheck 0;
  vitest 289/289 with the checkout, 280 + 9 skipped without;
  integration 10/10; E2E 9/9; build 0; offline PASS; privacy PASS
  (0 hits, 449 files). CLI gemini TR-ALL exit 1, 20/20, 6/13/1,
  externalRequests=0; TR-20 exit 1 LEAK; no-src exit 3
  UNSUPPORTED_VERSION. No `FULL_CLI_E2E` claim anywhere (only the enum
  value and explicit denials). No token plaintext in committed or fresh
  evidence (grep 0).
- **Four adjudications** (one line each in §3 of the report):
  1. CLI-only satisfies plan §14 T005/S2 as written (card + S2 mention
     no UI wiring; UI-disabled/server-400 are honest disclosed limits).
  2. Sequential runner + documented limitation is sufficient — but the
     documentation does not exist (P2-1).
  3. The 13-LEAK expectation is honest (derived, falsifiable, measured).
  4. Rebase: exactly one overlapping file (`src/cli/index.ts`), both
     sides rewrote `cmdRun`'s loop — needs care, not a blind merge;
     post-rebase gemini matrix must be re-run under new `verdict.ts`.

## Findings (blocking, P2 only)

- **P2-1:** Handoff claims the process-global `GEMINI_CLI_HOME`
  concurrency limit is "documented in code comments" — grep across
  `src/adapters/gemini-cli/`, tests, README, `docs/SECURITY_BOUNDARY.md`,
  `handoffs/T005/` finds zero mentions. Fix: one sentence in the
  adapter header comment (`index.ts`) + one line in README Limitations
  (`README.md:93`): not safe for concurrent in-process use; callers
  must run sequentially.
- **P2-2:** No-checkout tests hardcode the builder's worktree path
  (`tests/adapters/gemini-cli.test.ts:84,94,100`,
  `…/P038-tokenroute-t005/.tokenroute/no-such-checkout`). Fix: use a
  path that is nonexistent by construction.

## For the coordinator (merge-time, not builder defects)

- Rebase `t005` onto current main (`7eda4d3`): keep T005's gemini
  branch + `runSuite`, route its exit-code computation through
  `decideRunExitCode` (`src/cli/run-exit-code.ts`, semantics identical
  to the inline ternary). Then re-run the full acceptance set **plus**
  the gemini CLI matrix — this branch still carries pre–FIX-R1-03
  `verdict.ts`, and the matrix must be confirmed under ADR-002
  semantics (analysis says LEAK still wins: gemini observations have
  `requestCount: 2`, so they are not evidenced blocks).
- README exit-1 row still omits `REAUTH_BYPASSED` (`README.md:83`) —
  pre-existing R1 P2 item owned by the P2 batch, not T005.
- Reviewer commit (this branch) covers `review/REVIEW-T005.md` +
  `handoffs/REVIEW-T005/` only, per REVIEW-FIX-R1-03 convention.
  `PROGRESS.md` was not touched by the reviewer.

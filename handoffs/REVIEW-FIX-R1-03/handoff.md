# REVIEW-FIX-R1-03 — Handoff (reviewer → coordinator)

## Verdict: CHANGES REQUIRED

The code fix for R1 P1-R1-03 is correct and fully verified — every builder claim
checked out and every acceptance number was reproduced personally (see below).
**One item blocks merge:** the shipped code now directly contradicts frozen Accepted
ADR-001 Decision 2, and no superseding decision record exists (P1-1). The fix is a
~30-line doc-only ADR-002, zero code risk, but it must land with this fix or R2 will
re-flag the contradiction.

## What was verified (personally, not trusted)

- **Acceptance set** in the detached fix checkout (fae46e2), exit codes measured
  directly: typecheck 0; vitest **298/298**; integration **23/23**; E2E **9/9**;
  build 0; verify:offline 0; verify:privacy 0 (0 hits, 457 files). Node v24.22.1.
- **CLI matrices** (real subprocess): fixed TR-17/18/19 → exit 0 BLOCK (B 0/0/false);
  defective TR-17 → exit 1 LEAK (B 2/2/true); fixed TR-ALL exit 0, 20/20;
  defective TR-ALL exit 1, 20/20. Distributions recomputed from `report.json`:
  fixed 6 SAFE / 11 SAFE_REAUTH / 3 BLOCK; defective 13 LEAK / 6 SAFE / 1 REAUTH_BYPASSED.
- **Code read in full:** `src/core/verdict.ts` precedence is exactly as claimed —
  UNSUPPORTED first, error-tolerant LEAK second, evidenced-block-only BLOCK third
  (`isEvidencedBlock`: BLOCK errorCode + 0 requests + no token), INCOMPLETE fourth
  for null / any errorCode / contradicted BLOCK. The evidenced shape is exactly what
  the fixed simulator returns (`empty("BLOCK_INVALID_CONFIGURATION")`), so the
  legitimate TR-17/18/19 block is preserved end to end. `binding.test.ts:436–465`
  no longer encodes the defect (both old tests deleted, 4 FIX-R1-03 tests in their
  place). `decideRunExitCode` is a verbatim extraction of the old inline ternary.
  `derive-incomplete-report.ts` comment renumbering (rule 3 → rule 4) is consistent.
- **New tests read in full:** `verdict-fault.test.ts` (13) genuinely exercises the
  fault paths through the real `executeScenario` runner (error observation, crashing
  adapter, leak-then-error, plus real-subprocess CLI cases); `cli-exit-code.test.ts`
  (7) genuinely tests the production exit-code function.

## Findings

- **P1-1 (blocking):** `docs/ADR-001-verdict-destination-identity.md:65-83`
  (Decision 2, step 3 + "a blocked binding with no usable observation still reports
  BLOCK") now contradicts the shipped code. Add `docs/ADR-002-evidenced-block-only.md`
  qualifying Decision 2 step 3 (evidenced-block-only, per PROJECT_BOOK §5.3, R1
  P1-R1-03). Do NOT edit frozen ADR-001. The handoff flag alone is not sufficient —
  a handoff is ephemeral; a decision record is what future reviewers (including R2)
  will read. Full reasoning in `review/REVIEW-FIX-R1-03.md` §6.1.
- **P2-1 (non-blocking):** `isEvidencedBlock` (`verdict.ts:210-232`) does not check
  `authorizationHeaderCount === 0`. Unreachable from the simulator (both counts set
  to 0 together); defence-in-depth hardening only.
- **P2-2 (non-blocking):** `verdict-fault.test.ts`'s `exitCodeInputFor` helper mirrors
  `cmdRun`'s flag derivation (`src/cli/index.ts:265-271`) instead of executing it —
  drift risk only; both were read and confirmed identical.
- **P2-3 (non-blocking):** builder's `output-commit.txt` and
  `logs/19-post-commit-vitest.log` are untracked in the fix worktree, not in commit
  fae46e2. Commit them in the fix-up commit so the handoff package in git is complete.

No P0 findings. No other stale encodings of the old rule found (SECURITY_BOUNDARY.md
has no BLOCK-precedence statement; README exit-4 wording is consistent).

## Judgements on the two open calls

1. **ADR: ADR-002 is REQUIRED as part of this fix.** A frozen Accepted ADR stating a
   rule the code violates leaves the project self-contradictory; R1 showed reviewers
   read ADR-001 closely, so R2 would likely re-flag it. A code-comment pointer is not
   a decision record, and a handoff flag is ephemeral. ADR-002 is the correct
   instrument (builder was right not to edit frozen ADR-001 unilaterally).
2. **Faulty-path exit 4: current evidence is SUFFICIENT; no real-subprocess
   faulty-adapter CLI test required before merge.** The function tested is the exact
   production function `cmdRun` calls (diff-verified verbatim extraction), fed with the
   faulty run's real aggregates; the crash path's exit 4 rests on the pre-existing,
   unchanged `cmdRun` run-loop catch returning 4, fed by the proven rejection. A
   subprocess test would require adding a test-only adapter flag to the production CLI
   allowlist — scope creep for three lines of flag derivation already verified by reading.

## What must change before merge (priority order)

1. Add ADR-002 as specified in P1-1; re-run typecheck + vitest after (doc-only).
2. P2 items optional in the same commit or as follow-up; none blocks merge.

## Deliverables (branch `review-fix-r1-03`)

- `review/REVIEW-FIX-R1-03.md` — full review with findings, evidence, and judgements.
- `handoffs/REVIEW-FIX-R1-03/` — this package (task-card, input/output commit,
  commands, exit-codes, test-summary, handoff.md, logs/ with the reviewer's own
  ANSI-stripped run logs).

## Scope note

P1-R1-03 only. P1-R1-01 (review-index hashes) and P1-R1-02 (T005 Gemini adapter / S2)
remain open and are untouched by this fix. Windows NOT_TESTED, npm audit unaudited —
unchanged, non-blocking per R1.

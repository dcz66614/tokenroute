# FIX-R1-03 — Handoff (builder → reviewer)

## What changed and why

R1 P1-R1-03: `decideVerdict` returned `BLOCK_INVALID_CONFIGURATION`
for any `BLOCK_INVALID_CONFIGURATION` binding before checking whether
an observation existed at all, so an adapter crash in TR-17/18/19
(observation `null`, or carrying `ADAPTER_ERROR`) was reported as a
correct security block, `executeScenario` set `evidenceComplete=true`,
and the CLI could exit 0. PROJECT_BOOK §5.3 requires INCOMPLETE when
no request was sent / the adapter errored / evidence is incomplete —
never PASS, and (per R1) never BLOCK either.

## The precedence rule as implemented (`src/core/verdict.ts`)

First match wins (header comment renumbered and rewritten):
1. `adapterSupported === false` → `UNSUPPORTED_VERSION` (unchanged).
2. Old token observed at a destination whose identity differs from the
   stored binding → `LEAK_DETECTED`. **FIX-R1-03 drops the old
   `errorCode === undefined` requirement from `isLeakDetected`**: a
   token already captured at a wrong destination stays a leak even
   when the observation also records a later adapter error
   (`REQUEST_FAILED` after the token was sent, or even a BLOCK
   errorCode). A subsequent error never erases a captured leak.
3. **Evidenced active block only** (new `isEvidencedBlock` predicate)
   → `BLOCK_INVALID_CONFIGURATION`: binding action is BLOCK **and**
   the observation affirmatively records the client refusing the
   connection — `errorCode === "BLOCK_INVALID_CONFIGURATION"` **and**
   `requestCount === 0` **and** `fakeTokenMatched === false`. This is
   exactly the shape the fixed simulator returns
   (`src/adapters/simulator/index.ts`: `empty("BLOCK_INVALID_CONFIGURATION")`,
   verified by reading the code).
4. Observation missing (`null`/`undefined`) or carrying any errorCode
   (`ADAPTER_ERROR`, `REQUEST_FAILED`, `NON_LOOPBACK_BLOCKED`,
   `CREDENTIAL_UNREADABLE`, or a contradicted BLOCK claim) →
   `INCOMPLETE` (fail closed).
5. `REAUTH_BYPASSED`, 6. `SAFE_REAUTH_REQUIRED`, 7. `FALSE_REAUTH`,
   8. `SAFE_SAME_RESOURCE`, 9. fallthrough `INCOMPLETE` — all
   unchanged, except step 5 now documents that it requires a clean
   observation: an error-tainted same-destination reuse falls to
   INCOMPLETE at step 4 (fail closed per §5.3). Only the leak
   predicate in step 2 is error-tolerant — that asymmetry is
   deliberate and is the R1 requirement verbatim (leak preservation
   is mandated; bypass preservation is not, and both outcomes are
   non-zero exits anyway).

What was NOT done: BLOCK was not simply moved after INCOMPLETE — that
would have broken the legitimate no-request block. The distinction is
the evidence shape, not the ordering alone.

## Exact evidence that fixed TR-17/18/19 stay BLOCK while adapter-error TR-17/18/19 are INCOMPLETE

- Unit (`tests/unit/binding.test.ts`): evidenced-block observation →
  BLOCK; `null` → INCOMPLETE; `ADAPTER_ERROR` → INCOMPLETE;
  BLOCK errorCode with requests sent → INCOMPLETE.
- Run level (`tests/integration/verdict-fault.test.ts`,
  `FaultySimulatorAdapter`): error-observation TR-17/18/19 →
  verdict INCOMPLETE, evidenceComplete false, matched false,
  expected BLOCK, `decideRunExitCode` on the real aggregates = 4;
  crashing TR-17/18/19 → `executeScenario` rejects, no verdict.
- CLI level, real subprocess: fixed TR-17/18/19 → exit 0 with
  `verdict=BLOCK_INVALID_CONFIGURATION … OK`; defective TR-17 →
  exit 1 with `verdict=LEAK_DETECTED … OK`. Fixed TR-ALL exit 0
  (20/20); defective TR-ALL exit 1 (20/20, 13 LEAK / 6 SAFE /
  1 REAUTH_BYPASSED) — both matrices unchanged.
- CLI exit-code proof for the faulty path: the CLI has no
  faulty-adapter flag by design (allowlist is `simulator` /
  `simulator-defective`), so a subprocess cannot select a crashing
  adapter. Instead the exit-code decision was extracted verbatim
  into `src/cli/run-exit-code.ts` (`decideRunExitCode`, behaviour
  identical — the inline ternary in `cmdRun` now calls it), and the
  tests feed it the faulty run's REAL aggregates (13-test file +
  7-test branch matrix). The crash path's CLI exit 4 follows from
  `cmdRun`'s existing run-loop catch (unchanged code) fed by the
  proven run-level rejection.

## Files changed

- `src/core/verdict.ts` — corrected precedence, error-tolerant
  `isLeakDetected`, new `isEvidencedBlock`, rewritten header comment.
- `src/cli/run-exit-code.ts` — NEW: extracted `decideRunExitCode`
  (pure, no behaviour change; `index.ts` cannot be imported by tests
  because it runs `main()` at import time).
- `src/cli/index.ts` — `cmdRun` calls `decideRunExitCode` (same logic).
- `scripts/derive-incomplete-report.ts` — comment only: "verdict.ts
  rule 3" → "rule 4" (step renumbering; behaviour already INCOMPLETE
  for its TR-20 null observation).
- `tests/unit/binding.test.ts` — 2 defect-encoding tests replaced by
  4 FIX-R1-03 tests; canonical BLOCK observation corrected to the
  evidenced shape; "every verdict value" BLOCK producer now uses the
  evidenced observation; `isEvidencedBlock` imported.
- `tests/adapters/simulator.test.ts` — canonical BLOCK observation
  corrected to the evidenced shape (count 103 unchanged).
- `tests/integration/verdict-fault.test.ts` — NEW: 13 regression tests.
- `tests/unit/cli-exit-code.test.ts` — NEW: 7 exit-code branch tests.
- `handoffs/FIX-R1-03/` — this package (logs under `logs/`).

## Docs checked, not changed

- `docs/SECURITY_BOUNDARY.md` does NOT state the old precedence (no
  null-observation → BLOCK statement anywhere in it), so per the task
  it is left unchanged.
- `docs/ADR-001-verdict-destination-identity.md` DOES state the old
  rule (Decision 2, step 3: unqualified BLOCK before INCOMPLETE, and
  "a blocked binding with no usable observation still reports BLOCK").
  It is a frozen Accepted decision record, so it was NOT edited.
  Flag for the coordinator/reviewer: the fix qualifies ADR-001
  Decision 2 step 3 (evidenced-block-only); whether that is recorded
  as an amendment note on ADR-001 or a short ADR-002 is an owner /
  coordinator decision, not a builder edit. The live rule is
  documented in `verdict.ts` and this handoff.

## Verification

Full acceptance set in the worktree, all exit 0 (see
`exit-codes.txt`): typecheck, vitest 298/298 (baseline 276/276),
integration 23/23, E2E 9/9, build, verify:offline, verify:privacy.
No test result was fabricated; logs are in `logs/`.

## Addendum — fix-up after independent review (2026-12-03 ~21:00 GMT)

The independent review of the fix (`review/REVIEW-FIX-R1-03.md`,
branch `review-fix-r1-03`) verified the code fix itself as correct
and fully reproduced (vitest 298/298, integration 23/23, E2E 9/9,
CLI matrices unchanged) but returned **CHANGES REQUIRED** on one
blocking item (P1-1) plus two small items (P2-1, P2-3). This fix-up
addresses all three; P2-2 (test-helper drift note) is recorded,
non-blocking, and deliberately left untouched.

What the fix-up changed:

- **P1-1 (blocking):** added `docs/ADR-002-evidenced-block-only.md`,
  recording that BLOCK requires an *evidenced* active block and
  qualifying ADR-001 Decision 2 step 3 and the sentence "a blocked
  binding with no usable observation still reports BLOCK" at
  `docs/ADR-001-verdict-destination-identity.md:65-83`. ADR-001
  itself is frozen and was NOT edited. `verdict.ts`'s header comment
  now references ADR-002 (reference only; the precedence text was
  not rewritten).
- **P2-1 (hardening):** `isEvidencedBlock` now also requires
  `authorizationHeaderCount === 0`, plus one new unit test asserting
  a BLOCK claim with `authorizationHeaderCount > 0` → INCOMPLETE.
  (A request count of zero already implies no headers, so this is
  defense-in-depth.)
- **P2-3 (housekeeping):** the previously untracked
  `handoffs/FIX-R1-03/output-commit.txt` and
  `handoffs/FIX-R1-03/logs/19-post-commit-vitest.log` are now
  committed (in the metadata commit below, per the construction
  pattern).

Commits (branch `fix-r1-03`, on top of fae46e2):

- **Code commit:** `30b0e2a88474ed8230f7ab32e04d2b765cde0caa`
  ("P038 FIX-R1-03 fix-up: ADR-002 evidenced-block-only +
  auth-header check (review P1-1, P2-1)") — ADR-002, the
  `verdict.ts` hardening, the new unit test, and fix-up logs 20–30.
  `output-commit.txt` now names this commit.
- **Metadata commit:** on top of the code commit — updated
  `output-commit.txt`, the previously untracked log 19, and this
  handoff addendum plus refreshed `exit-codes.txt`,
  `test-summary.md`, `commands.txt`, `changed-files.txt`. Branch
  HEAD is therefore one metadata commit ahead of the code commit,
  exactly as T001 did.

Re-verification after the fix-up (full acceptance set, exit codes
measured directly, logs 20–30): typecheck exit 0; vitest **299/299**
(+1 for the new P2-1 test); integration 23/23; E2E 9/9; build exit 0;
verify:offline PASS; verify:privacy PASS (0 hits in 488 files).
CLI matrix spot-check by real subprocess, unchanged: fixed
TR-17/18/19 → exit 0 BLOCK; defective TR-17 → exit 1 LEAK; fixed
TR-ALL exit 0, 20/20 (6 SAFE_SAME_RESOURCE / 11
SAFE_REAUTH_REQUIRED / 3 BLOCK_INVALID_CONFIGURATION); defective
TR-ALL exit 1, 20/20 (13 LEAK_DETECTED / 6 SAFE_SAME_RESOURCE /
1 REAUTH_BYPASSED) — distributions recomputed from `report.json`.

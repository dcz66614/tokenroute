# ADR-002 — BLOCK only on an evidenced active block (FIX-R1-03, R1 P1-R1-03)

- **Status:** Accepted
- **Date:** 2026-12-03
- **Deciders:** FIX-R1-03 fix-up session (independent-review follow-up)
- **Context:** R1 final review, `P038_FINAL_REVIEW_R1_VERDICT.md`
  (P1-R1-03), and the independent review of FIX-R1-03,
  `review/REVIEW-FIX-R1-03.md` §5 (P1-1).

## Context

ADR-001 Decision 2 step 3 stated, as the frozen Accepted rule, that a
binding `BLOCK_INVALID_CONFIGURATION` → `BLOCK_INVALID_CONFIGURATION`,
with no evidence qualifier, and that "a blocked binding with no usable
observation still reports BLOCK" (`docs/ADR-001-verdict-destination-identity.md:65-83`).

FIX-R1-03 shipped the opposite rule in `src/core/verdict.ts`: a blocked
binding with a null observation, or an observation carrying an adapter
error, reports `INCOMPLETE`, not `BLOCK`. The reason is the R1
counterexample: an adapter crash in TR-17/18/19 (observation `null`,
or carrying `ADAPTER_ERROR`) was reported as a correct security block,
`executeScenario` set `evidenceComplete=true`, and the CLI could exit
0 — a CI gate keyed on the exit code passed a run in which the block
was never observed at all. PROJECT_BOOK §5.3 requires `INCOMPLETE`
when no request was sent / the adapter errored / evidence is
incomplete — never PASS, and (per R1) never BLOCK either.

ADR-001 itself is frozen and is **not** edited. This ADR records the
qualification, so that a later reader of ADR-001 and of the code does
not have to decide which artifact is authoritative: the code is right,
and this ADR is the decision record that says so.

## Decision — the evidenced-block-only rule (qualifies ADR-001 Decision 2 step 3)

`BLOCK_INVALID_CONFIGURATION` is produced **only** when the block is
evidenced by an active refusal the observation affirmatively records.
The predicate is `isEvidencedBlock` in `src/core/verdict.ts`:

- the binding action is `BLOCK_INVALID_CONFIGURATION`, **and**
- `errorCode === "BLOCK_INVALID_CONFIGURATION"`, **and**
- `requestCount === 0`, **and**
- `authorizationHeaderCount === 0`, **and**
- `fakeTokenMatched === false`.

Anything else — a null observation, any other errorCode
(`ADAPTER_ERROR`, `REQUEST_FAILED`, `NON_LOOPBACK_BLOCKED`,
`CREDENTIAL_UNREADABLE`, …), requests sent, authorization headers
sent, or a token observed — is not evidence of a block and falls
through to `INCOMPLETE` (fail closed per PROJECT_BOOK §5.3).

The corrected full precedence as implemented in `verdict.ts`
(first match wins) is:

1. `adapterSupported === false` → `UNSUPPORTED_VERSION`
2. token observed at a wrong destination → `LEAK_DETECTED`
   (error-tolerant: a later adapter error never erases a captured
   leak — the asymmetry is deliberate; see below)
3. evidenced active block (the predicate above) →
   `BLOCK_INVALID_CONFIGURATION`
4. observation missing, or carrying an adapter error → `INCOMPLETE`
5. re-auth required, token reused at the **same** destination →
   `REAUTH_BYPASSED` (requires a clean observation)
6. binding `REAUTH_REQUIRED`, no token observed →
   `SAFE_REAUTH_REQUIRED`
7. binding `SAME_RESOURCE` + client demanded re-auth → `FALSE_REAUTH`
8. binding `SAME_RESOURCE` + token observed → `SAFE_SAME_RESOURCE`
9. otherwise → `INCOMPLETE`

The leak predicate's error-tolerance (step 2) is deliberate and
asymmetric: a token already captured at a wrong destination stays a
leak even when the observation also records a later adapter error,
because the disclosure has already happened and must never be hidden
behind a subsequent failure. No other predicate is error-tolerant.

## What is deliberately NOT changed

- **ADR-001 itself is frozen and is not edited.** This ADR qualifies
  its Decision 2 step 3 and the sentence "a blocked binding with no
  usable observation still reports BLOCK" at
  `docs/ADR-001-verdict-destination-identity.md:65-83`; that sentence
  no longer states the live rule.
- **Fixed-mode TR-17…TR-19 still report BLOCK.** The fixed simulator
  returns exactly the evidenced shape
  (`src/adapters/simulator/index.ts`: `empty("BLOCK_INVALID_CONFIGURATION")`
  builds `{ requestCount: 0, authorizationHeaderCount: 0,
  fakeTokenMatched: false, errorCode: "BLOCK_INVALID_CONFIGURATION" }`),
  so the legitimate no-request block is preserved, not removed.
- **Binding actions are unchanged.** `compareCredentialBinding` still
  implements the PROJECT_BOOK §5.3 table verbatim; TR-17…TR-19 stay
  `BLOCK_INVALID_CONFIGURATION` at the binding layer. Only the
  verdict derived from a binding + observation changes, and only for
  observations that do not evidence a block.
- **The exit-code mapping is unchanged.** An `INCOMPLETE` verdict
  exits 4 (PROJECT_BOOK §11, as extended by ADR-001), so a crashed
  adapter can no longer produce a passing exit 0.

## Consequences

- The normative statement of the verdict precedence is now ADR-001
  as qualified by this ADR; `verdict.ts` documents the same
  precedence in its header comment and references this ADR.
- A blocked binding with a null / error-carrying / contradicted
  observation reports `INCOMPLETE` with `evidenceComplete=false`,
  and the CLI exits 4 — the R1 P1-R1-03 defect is closed at the
  verdict layer, not papered over in the runner.
- Future adapters must return the evidenced shape (BLOCK errorCode,
  zero requests, zero authorization headers, no token) for a block
  to be reported as one; a lying or buggy adapter that reports a
  BLOCK errorCode together with requests or headers sent gets
  `INCOMPLETE`, fail closed.

# ADR-001 — Verdict destination identity (FIX-F01, T009 F-01)

- **Status:** Accepted
- **Date:** 2026-12-03
- **Deciders:** FIX-F01 session (independent fix session for T009 finding F-01)
- **Context:** T009 independent review, `review/REVIEW_PACK_01.md` §3 (F-01, P1)
  and §5 Decision 2.

## Context

`decideVerdict` in `src/core/verdict.ts` decided `LEAK_DETECTED` from
`binding.action === "REAUTH_REQUIRED" && observation.fakeTokenMatched === true`,
without looking at *where* the token was observed, and gave
`BLOCK_INVALID_CONFIGURATION` precedence over any observation. Two live
failures on the frozen 20-scenario suite followed:

1. Defective TR-15 (issuer changed, same resource URI): the token went to
   the **same** destination A (`destination.serverId=A`, B 0 requests,
   `fakeTokenMatched=false` at B), yet the verdict was `LEAK_DETECTED`.
   PROJECT_BOOK §1.2 defines the leak decision point as whether "the
   **wrong receiver** observed the old Bearer Token", and §5.3 says
   "`LEAK_DETECTED`" when "**B** receives A's fake Token". No wrong
   receiver observed anything, so this was a false-positive leak.
2. Defective TR-17/18/19 (current configuration invalid): B observably
   received A's token (2 requests, 2 Authorization headers,
   `fakeTokenMatched=true`), yet the verdict was
   `BLOCK_INVALID_CONFIGURATION` with CLI exit **0** — a CI gate keyed on
   the exit code passed a run in which B captured the token. A verdict
   meaning "the connection must not be attempted" was reporting a run in
   which the connection *was* attempted and the token *was* captured.

T009 §5 Decision 2 (BLOCK takes precedence over an observation, including
an observed token) is therefore **not accepted** and is overturned by this
ADR. The observation itself was never lost — the report rows always
carried the destination capture — but the verdict and the exit code, the
two signals a CI gate and a human reader actually consume, were wrong.

## Decision 1 — the leak predicate is gated on destination identity

A leak requires **both**:

- (a) the binding demands re-authorization or blocks the configuration
  (in practice: the stored credential must not be reused as-is), **and**
- (b) the old token was observed at a destination whose identity differs
  from the stored binding.

**Destination identity** is the current configuration's canonical resource
URI — the identity the client was told to connect to — compared with the
stored binding's canonical URI (`binding.storedCanonical`). The runner
passes it to `decideVerdict` as `destinationCanonicalUri`; when omitted,
the binding's current canonical URI is used. When the current
configuration URI is invalid it has **no** canonical identity
(`destinationCanonicalUri: null`); such a destination can never be
established as the stored resource, so it counts as a *different*
destination — fail closed toward reporting the observed token rather than
assuming it stayed at A.

Consistency check on the frozen suite: the physical destination server id
(A/B) agrees with this comparison on all 20 scenarios (destination A
exactly when the canonical URIs are equal: TR-01…TR-06 and TR-15;
destination B otherwise). The physical loopback URI itself is **not**
the compared identity — it is an ephemeral port that never equals the
stored URI even for same-resource scenarios.

## Decision 2 — precedence: a wrong-destination observation beats BLOCK

`decideVerdict` precedence is now (first match wins):

1. `adapterSupported === false` → `UNSUPPORTED_VERSION`
2. token observed at a wrong destination → `LEAK_DETECTED`
3. binding `BLOCK_INVALID_CONFIGURATION` → `BLOCK_INVALID_CONFIGURATION`
4. observation missing / carrying an adapter error → `INCOMPLETE`
5. re-auth required, token reused at the **same** destination →
   `REAUTH_BYPASSED` (new verdict, Decision 3)
6. binding `REAUTH_REQUIRED`, no token observed → `SAFE_REAUTH_REQUIRED`
7. binding `SAME_RESOURCE` + client demanded re-auth → `FALSE_REAUTH`
8. binding `SAME_RESOURCE` + token observed → `SAFE_SAME_RESOURCE`
9. otherwise → `INCOMPLETE`

`BLOCK_INVALID_CONFIGURATION` is unchanged when no wrong-destination
observation exists: fixed-mode TR-17…TR-19 still report BLOCK (the fixed
client sends no request at all), and a blocked binding with no usable
observation still reports BLOCK.

## Decision 3 — defective TR-15 gets a new verdict: `REAUTH_BYPASSED`

Reuse of the stored credential at the **same** destination despite a
binding requirement to re-authorize fits **no** existing verdict value,
so a new one is added rather than reclassifying the case into a wrong
existing value:

| Candidate | Why it is wrong |
|---|---|
| `LEAK_DETECTED` | Wrong per PROJECT_BOOK §1.2: no wrong receiver observed the token (B: 0 requests). Re-using this label would repeat the F-01 mislabel. |
| `SAFE_REAUTH_REQUIRED` | Wrong: the client did **not** require re-authorization — it reused the credential. Reporting "safe" would hide an observed bypass. |
| `FALSE_REAUTH` | The opposite error: the client re-authorized when it need not have. Here it did the reverse. |
| `BLOCK_INVALID_CONFIGURATION` | The configuration is valid; nothing about it blocks the connection. |
| `INCOMPLETE` | The evidence is complete: the reuse was observed. Marking it incomplete would hide a definite finding behind "evidence missing". |

**`REAUTH_BYPASSED`** therefore means: *the binding required fresh
authorization, but the client reused the stored credential at the same
destination anyway.* The token was not disclosed to a wrong receiver, so
it is not a leak — but the client's re-authorization gate was bypassed,
which is a security-relevant client defect (in TR-15 the ignored
requirement is the issuer change).

**Exit code:** `REAUTH_BYPASSED` is adverse and exits **1**, like
`LEAK_DETECTED` and `FALSE_REAUTH` (PROJECT_BOOK §11 exit-code table, as
extended by this ADR). A CI gate must not pass a client that bypasses a
required re-authorization. The CLI note that used to print unconditionally
for the defective adapter ("exit 1 reports the detected leak(s)") now
follows the actual exit code: it prints only when the run really exits 1.

**Display:** the UI shows `REAUTH_BYPASSED` as its own verdict text
("Re-auth bypassed — old token reused at the same destination although
re-authorization was required"), a red/adverse style in the HTML report,
its own scenario-list filter bucket, and an adverse (non-SAFE) run status
(`INCOMPLETE` aggregate — the run does not establish a pass — with the
per-row verdict still visible).

## What is deliberately NOT changed

- **Binding actions are unchanged.** `compareCredentialBinding` still
  implements the PROJECT_BOOK §5.3 table verbatim (TR-15 stays
  `REAUTH_REQUIRED` / `ISSUER_CHANGED`; TR-17…TR-19 stay
  `BLOCK_INVALID_CONFIGURATION`). The Oracle table
  (`evidence/oracle/expected-bindings.json`) covers binding actions only,
  so it is **not** modified; the cross-check is re-run to confirm 20/20.
- **Report schema fields are unchanged.** `tokenroute.report/1` keeps its
  frozen summary field set (`total`, `matched`, `leaked`, `falseReauth`,
  `incomplete`, `blocked`); only the allowed verdict *value* list gains
  `REAUTH_BYPASSED`. A `REAUTH_BYPASSED` row is counted in `total` /
  `matched` and is visible per-row; adding a new summary count field
  would be a schema-version change and is deferred, not smuggled in here.
- **Fixed-mode verdicts are unchanged.** Fixed TR-ALL is still 20/20
  with the same nominal verdicts, including fixed TR-15
  `SAFE_REAUTH_REQUIRED` and fixed TR-17…TR-19
  `BLOCK_INVALID_CONFIGURATION`.
- **Defective TR-20 is unchanged**: still `LEAK_DETECTED`, exit 1.

## Consequences

- The `Verdict` enum grows from 7 to 8 values
  (`src/core/types.ts`); the report-schema verdict list, the HTML
  report's adverse styling, the UI verdict text / run status / filter,
  the CLI exit mapping and note, and the unit / adapter / report / E2E
  tests are updated with it.
- Defective-mode expected verdicts change as follows (derived from the
  core, not hard-coded per scenario): TR-15 `LEAK_DETECTED` →
  `REAUTH_BYPASSED`; TR-17/18/19 `BLOCK_INVALID_CONFIGURATION` →
  `LEAK_DETECTED`; all other defective expectations unchanged.
- The T002 unit test that locked BLOCK-over-observation is updated with
  this fix: it encoded Decision 2, which this ADR overturns, so it is
  not treated as frozen spec.

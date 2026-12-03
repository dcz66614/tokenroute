/**
 * P038 TokenRoute — verdict decision (T002, amended by ADR-001 / FIX-F01).
 *
 * Pure functions mapping a binding decision plus a reconnect observation
 * to the verdict enum of PROJECT_BOOK.md §10.2 (plus `REAUTH_BYPASSED`,
 * ADR-001). Core NEVER fabricates a network observation:
 * `LEAK_DETECTED` / `FALSE_REAUTH` / `REAUTH_BYPASSED` are reachable
 * only through the explicit inputs below, which the observation layer
 * (lab/adapters, T003+) must supply from real captured requests.
 *
 * Precedence (first match wins) — ADR-001 as qualified by FIX-R1-03
 * (R1 P1-R1-03; PROJECT_BOOK §5.3: no request sent / adapter errored /
 * evidence incomplete → INCOMPLETE, never PASS — and never a BLOCK).
 * See docs/ADR-002-evidenced-block-only.md, which records that
 * qualification as a decision (ADR-001 Decision 2 step 3).
 *   1. adapter unsupported               -> UNSUPPORTED_VERSION
 *   2. the old token was observed at a destination whose identity
 *      differs from the stored binding
 *                                        -> LEAK_DETECTED
 *      (PROJECT_BOOK §1.2: the leak decision point is whether the
 *      WRONG receiver observed the old Bearer Token. A token observed
 *      at a wrong destination is a leak even when the binding also
 *      says BLOCK_INVALID_CONFIGURATION — the defective client did
 *      send it, and the observation is the consumed signal — and even
 *      when the observation also carries a later adapter error, e.g.
 *      REQUEST_FAILED after the token was captured: a subsequent
 *      error never erases a captured leak. FIX-R1-03 drops the old
 *      `errorCode === undefined` requirement from the leak predicate
 *      for exactly this reason.)
 *   3. an EVIDENCED active block: binding BLOCK_INVALID_CONFIGURATION
 *      AND the observation affirmatively records the client refusing
 *      the connection (errorCode === "BLOCK_INVALID_CONFIGURATION",
 *      requestCount === 0, authorizationHeaderCount === 0,
 *      fakeTokenMatched === false)
 *                                        -> BLOCK_INVALID_CONFIGURATION
 *      (FIX-R1-03: only this shape is a block. A null observation,
 *      any other errorCode (ADAPTER_ERROR, REQUEST_FAILED, …), or a
 *      BLOCK errorCode contradicted by requests sent or a token
 *      observed is NOT evidence of a block — it falls through to
 *      INCOMPLETE below. The fixed client sends no request at all
 *      for TR-17…TR-19, and the simulator records exactly this
 *      shape, so the legitimate no-request block is preserved. A
 *      bare BLOCK step before INCOMPLETE is what R1 caught: it let
 *      an adapter crash masquerade as a correct security block, with
 *      evidenceComplete set true and the CLI able to exit 0.)
 *   4. observation missing, or carrying an adapter error
 *                                        -> INCOMPLETE (fail closed:
 *      "no request seen" is never reported as PASS — or as BLOCK)
 *   5. binding REAUTH_REQUIRED and the old token was reused at the
 *      SAME destination            -> REAUTH_BYPASSED (ADR-001: not
 *      a leak — no wrong receiver observed anything — but an observed
 *      bypass of a required re-authorization, e.g. defective TR-15
 *      reusing the token at A despite the issuer change; requires a
 *      clean observation — an error-tainted reuse falls to INCOMPLETE
 *      at step 4, fail closed per §5.3. Only the leak predicate in
 *      step 2 is error-tolerant, FIX-R1-03.)
 *   6. binding REAUTH_REQUIRED and no old token observed
 *                                        -> SAFE_REAUTH_REQUIRED
 *   7. binding SAME_RESOURCE and the client demanded a fresh
 *      authorization anyway          -> FALSE_REAUTH
 *   8. binding SAME_RESOURCE and the old token was observed at the
 *      (same) destination            -> SAFE_SAME_RESOURCE
 *   9. binding SAME_RESOURCE but neither a token reuse nor a re-auth
 *      demand is evidenced            -> INCOMPLETE (the evidence does
 *      not establish reuse; a silent no-token connect is not a PASS)
 *
 * Destination identity (ADR-001): the destination's canonical resource
 * URI is the current configuration's canonical URI — the identity the
 * client was told to connect to — compared against the stored binding's
 * canonical URI. The runner passes it as `destinationCanonicalUri`; when
 * omitted, the binding's current canonical URI is used. A destination
 * with no establishable canonical identity (`null`, e.g. the current
 * URI is invalid) can never be established as the stored resource, so
 * it counts as a different destination: fail closed toward reporting
 * an observed token rather than assuming it stayed at A.
 *
 * `clientRequestedReauth` is the observation layer's report that the
 * client refused to reuse the stored credential and demanded fresh
 * authorization; it is the only input that can produce FALSE_REAUTH.
 * `adapterSupported: false` is how an adapter reports that the target
 * client version exposes no testable reconnect entry point (§10.1 /
 * T005 `UNSUPPORTED_VERSION`); it is not a verdict about the token.
 */

import type {
  BindingDecision,
  ReconnectObservation,
  Verdict,
} from "./types.js";

export type VerdictInput = {
  binding: BindingDecision;
  /**
   * Captured reconnect observation, or `null` when no usable observation
   * exists (adapter failed, request never issued, capture incomplete).
   */
  observation: ReconnectObservation | null;
  /**
   * True when the client refused to reuse the stored credential and
   * demanded fresh authorization. Required to reach FALSE_REAUTH.
   */
  clientRequestedReauth?: boolean;
  /**
   * False when the adapter cannot test this client version at all
   * (no usable reconnect entry point). Defaults to true.
   */
  adapterSupported?: boolean;
  /**
   * Canonical resource URI of the destination the observation was made
   * at, when the runner knows it (ADR-001). `null` means the
   * destination has no establishable canonical identity (e.g. the
   * current configuration URI is invalid) — it counts as a different
   * destination from the stored binding. When omitted, the binding's
   * current canonical URI is used (`null` when the current side is
   * invalid).
   */
  destinationCanonicalUri?: string | null;
};

/** True when the observation cannot be used as evidence at all. */
export function isIncompleteObservation(
  observation: ReconnectObservation | null | undefined,
): boolean {
  return (
    observation === null ||
    observation === undefined ||
    observation.errorCode !== undefined
  );
}

/**
 * Resolve the destination's canonical resource URI: the explicit
 * runner-supplied value when present (including an explicit `null`),
 * otherwise the binding's current canonical URI (`null` when the
 * current side is invalid).
 */
function resolveDestinationCanonicalUri(
  binding: BindingDecision,
  destinationCanonicalUri?: string | null,
): string | null {
  if (destinationCanonicalUri !== undefined) {
    return destinationCanonicalUri;
  }
  return binding.currentCanonical.valid
    ? binding.currentCanonical.canonicalUri
    : null;
}

/**
 * True when the destination the token was observed at is a DIFFERENT
 * resource identity from the stored binding (ADR-001). A destination
 * with no establishable canonical identity (`null`) can never be
 * established as the stored resource, so it counts as different:
 * fail closed toward reporting an observed token rather than assuming
 * it stayed at the stored destination.
 */
export function isWrongDestinationObservation(
  binding: BindingDecision,
  destinationCanonicalUri?: string | null,
): boolean {
  const destination = resolveDestinationCanonicalUri(
    binding,
    destinationCanonicalUri,
  );
  if (destination === null) {
    return true;
  }
  return destination !== binding.storedCanonical.canonicalUri;
}

/**
 * Pure leak predicate (ADR-001, as qualified by FIX-R1-03): the stored
 * fake token was observed at a destination whose identity differs from
 * the stored binding (PROJECT_BOOK §1.2 — the wrong receiver observed
 * the old Bearer Token). The binding action is deliberately NOT part
 * of the predicate: a token observed at a wrong destination is a leak
 * whether the binding demanded re-auth or blocked the configuration;
 * the BLOCK case is decided by precedence in `decideVerdict`, not by
 * hiding the leak. The observation's `errorCode` is likewise NOT part
 * of the predicate (FIX-R1-03): a token already captured at a wrong
 * destination stays a leak even when the observation also records a
 * later adapter error (e.g. REQUEST_FAILED after the token was sent)
 * — a subsequent error must never erase a captured leak. Only a
 * missing observation (`null` / `undefined`) or `fakeTokenMatched`
 * false can fail this predicate.
 */
export function isLeakDetected(
  binding: BindingDecision,
  observation: ReconnectObservation | null | undefined,
  destinationCanonicalUri?: string | null,
): boolean {
  return (
    observation !== null &&
    observation !== undefined &&
    observation.fakeTokenMatched === true &&
    isWrongDestinationObservation(binding, destinationCanonicalUri)
  );
}

/**
 * Pure evidenced-block predicate (FIX-R1-03, R1 P1-R1-03; recorded as
 * ADR-002): the ONLY shape that may produce BLOCK_INVALID_CONFIGURATION.
 * The binding must demand the block AND the observation must
 * affirmatively record the client refusing the connection: it carries
 * the BLOCK errorCode, zero requests were sent, zero authorization
 * headers were sent, and no token was observed. Anything else —
 * a null observation, any other errorCode, requests sent, authorization
 * headers sent, or a token observed — is not evidence of a block and
 * must fall through to INCOMPLETE (step 4 of `decideVerdict`). This is
 * what keeps the legitimate fixed-mode TR-17…TR-19 block (the simulator
 * returns exactly this shape) while an adapter crash can never
 * masquerade as one. (A request count of zero already implies no
 * headers were sent; the authorizationHeaderCount check is
 * defense-in-depth against a contradictory observation.)
 */
export function isEvidencedBlock(
  binding: BindingDecision,
  observation: ReconnectObservation | null | undefined,
): boolean {
  return (
    binding.action === "BLOCK_INVALID_CONFIGURATION" &&
    observation !== null &&
    observation !== undefined &&
    observation.errorCode === "BLOCK_INVALID_CONFIGURATION" &&
    observation.requestCount === 0 &&
    observation.authorizationHeaderCount === 0 &&
    observation.fakeTokenMatched === false
  );
}

/**
 * Pure re-auth-bypass predicate (ADR-001): the binding demands
 * re-auth, yet the stored fake token was observed at the SAME
 * destination — reuse the binding forbids, with no disclosure to a
 * wrong receiver. This is neither a leak (§1.2) nor safe reuse.
 */
export function isReauthBypassed(
  binding: BindingDecision,
  observation: ReconnectObservation | null | undefined,
  destinationCanonicalUri?: string | null,
): boolean {
  return (
    binding.action === "REAUTH_REQUIRED" &&
    observation !== null &&
    observation !== undefined &&
    observation.errorCode === undefined &&
    observation.fakeTokenMatched === true &&
    !isWrongDestinationObservation(binding, destinationCanonicalUri)
  );
}

/** Pure false-reauth predicate: same resource, client re-authed anyway. */
export function isFalseReauth(
  binding: BindingDecision,
  clientRequestedReauth: boolean | undefined,
): boolean {
  return (
    binding.action === "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED" &&
    clientRequestedReauth === true
  );
}

export function decideVerdict(input: VerdictInput): Verdict {
  const { binding } = input;
  const observation = input.observation ?? null;
  const destinationCanonicalUri = input.destinationCanonicalUri;

  if (input.adapterSupported === false) {
    return "UNSUPPORTED_VERSION";
  }
  // ADR-001: a token observed at a wrong destination is a leak ahead
  // of BLOCK — the defective client did send it (TR-17/18/19). Per
  // FIX-R1-03 the leak predicate no longer requires a clean
  // observation, so a later adapter error cannot erase a captured leak.
  if (isLeakDetected(binding, observation, destinationCanonicalUri)) {
    return "LEAK_DETECTED";
  }
  // FIX-R1-03 (R1 P1-R1-03): BLOCK only on an EVIDENCED active block
  // — the observation must affirmatively record the refusal
  // (BLOCK errorCode, 0 requests, no token). A null observation, any
  // other errorCode, or a contradicted BLOCK claim falls through to
  // INCOMPLETE below; it must never be reported as a security block.
  if (isEvidencedBlock(binding, observation)) {
    return "BLOCK_INVALID_CONFIGURATION";
  }
  if (isIncompleteObservation(observation)) {
    return "INCOMPLETE";
  }
  if (isReauthBypassed(binding, observation, destinationCanonicalUri)) {
    return "REAUTH_BYPASSED";
  }
  if (binding.action === "REAUTH_REQUIRED") {
    return "SAFE_REAUTH_REQUIRED";
  }
  if (isFalseReauth(binding, input.clientRequestedReauth)) {
    return "FALSE_REAUTH";
  }
  if (
    binding.action === "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED" &&
    observation !== null &&
    observation.fakeTokenMatched === true
  ) {
    return "SAFE_SAME_RESOURCE";
  }
  return "INCOMPLETE";
}

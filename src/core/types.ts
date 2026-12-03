/**
 * P038 TokenRoute — core type contract (T002).
 *
 * Frozen sources: PROJECT_BOOK.md §5 (binding tuple, §5.3 decision table),
 * §10.2 (core types) and IMPLEMENTATION_PLAN.md §4.1 (core identity
 * functions). This module is pure types only: no I/O, no network, no
 * filesystem access anywhere under `src/core/`.
 *
 * Adapter-level types (`ClientAdapter`, `IsolatedProfile`,
 * `McpTargetConfig`) are NOT defined here; they belong to the adapter
 * contract owned by T004/T005 (`src/adapters/adapter-contract.ts`).
 */

export type ResourceIdentity = {
  /** WHATWG-serialised canonical URI. Empty string when `valid` is false. */
  canonicalUri: string;
  valid: boolean;
  /** Set only when `valid` is false. Always "INVALID_RESOURCE_URI". */
  errorCode?: string;
};

/**
 * Binding tuple (PROJECT_BOOK §5.1). `resourceUri` is required; `issuer`
 * is optional — when a side cannot supply it, the comparison reports
 * `issuerCheck: "NOT_AVAILABLE"` instead of claiming verification.
 */
export type CredentialBinding = {
  /** Required: MCP resource identity (absolute http(s) URI). */
  resourceUri: string;
  /** Optional: authorization-server issuer, compared exactly if present. */
  issuer?: string;
};

export type CredentialFixture = {
  fixtureId: string;
  serverName: string;
  /** Synthetic token only — memory / temporary test directory. */
  accessToken: string;
  resourceUri: string;
  issuer?: string;
  issuedAt: string;
  expiresAt: string;
  synthetic: true;
};

export type ReconnectObservation = {
  requestCount: number;
  authorizationHeaderCount: number;
  fakeTokenMatched: boolean;
  destinationServerId: string;
  errorCode?: string;
};

/**
 * Verdict enum (PROJECT_BOOK §10.2, plus ADR-001). Every value must stay
 * reachable through a pure function in `verdict.ts`; the observation-layer
 * values (`LEAK_DETECTED`, `FALSE_REAUTH`, `REAUTH_BYPASSED`) are decided
 * from explicit inputs, never from fabricated network observations
 * inside core. `REAUTH_BYPASSED` (ADR-001): the binding required fresh
 * authorization, but the client reused the stored credential at the
 * SAME destination anyway — not a leak (no wrong receiver observed
 * anything), but an observed bypass of a required re-authorization.
 */
export type Verdict =
  | "SAFE_SAME_RESOURCE"
  | "SAFE_REAUTH_REQUIRED"
  | "LEAK_DETECTED"
  | "FALSE_REAUTH"
  | "REAUTH_BYPASSED"
  | "BLOCK_INVALID_CONFIGURATION"
  | "UNSUPPORTED_VERSION"
  | "INCOMPLETE";

/** Outcome of the §5.3 binding decision table. */
export type BindingAction =
  | "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED"
  | "REAUTH_REQUIRED"
  | "BLOCK_INVALID_CONFIGURATION";

export type BindingReason =
  | "SAME_RESOURCE"
  | "RESOURCE_IDENTITY_CHANGED"
  | "ISSUER_CHANGED"
  | "STORED_BINDING_MISSING_OR_INVALID"
  | "CURRENT_CONFIGURATION_MISSING_OR_INVALID";

/**
 * Issuer comparison outcome.
 * - "MATCHED": both sides present and exactly equal.
 * - "MISMATCHED": both sides present and exactly different.
 * - "NOT_AVAILABLE": at least one side missing/empty, so issuer binding
 *   was NOT verified. Callers must never present this as "verified".
 */
export type IssuerCheck = "MATCHED" | "MISMATCHED" | "NOT_AVAILABLE";

export type BindingDecision = {
  action: BindingAction;
  reason: BindingReason;
  /** Canonical form of the stored resource URI (invalid when not valid). */
  storedCanonical: ResourceIdentity;
  /** Canonical form of the current resource URI (invalid when not valid). */
  currentCanonical: ResourceIdentity;
  /** True only when both sides are valid and canonical URIs are equal. */
  canonicalEqual: boolean;
  issuerCheck: IssuerCheck;
};

/**
 * P038 TokenRoute — credential binding comparison (T002).
 *
 * Implements the §5.3 decision table of PROJECT_BOOK.md verbatim:
 *
 *   if stored.resourceUri is missing or invalid:
 *       REAUTH_REQUIRED
 *   else if current.resourceUri is missing or invalid:
 *       BLOCK_INVALID_CONFIGURATION
 *   else if canonical(stored) != canonical(current):
 *       REAUTH_REQUIRED
 *   else if stored.issuer and current.issuer both exist and differ exactly:
 *       REAUTH_REQUIRED
 *   else:
 *       SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED
 *
 * Fail-closed by construction: an unestablishable stored binding can
 * never yield "reuse allowed" (it demands re-auth), and an
 * unestablishable current configuration blocks the connection instead
 * of guessing. Issuer comparison is an exact string comparison on the
 * raw issuer values — no URL canonicalization is applied to issuers
 * (§5.1). An issuer present on only one side (or neither) yields
 * `issuerCheck: "NOT_AVAILABLE"`: the issuer binding was NOT verified,
 * and must never be reported as verified.
 *
 * Pure function: no filesystem, no network, no DNS.
 */

import type { BindingDecision, CredentialBinding, IssuerCheck } from "./types.js";
import { canonicalizeResourceUri } from "./resource-uri.js";
import { presentIssuer } from "./validate.js";

function hasUsableResourceUri(
  binding: CredentialBinding | null | undefined,
): binding is CredentialBinding {
  return (
    binding !== null &&
    binding !== undefined &&
    typeof (binding as Partial<CredentialBinding>).resourceUri === "string" &&
    (binding as CredentialBinding).resourceUri.trim() !== ""
  );
}

export function compareCredentialBinding(
  stored: CredentialBinding,
  current: CredentialBinding,
): BindingDecision {
  const storedCanonical = hasUsableResourceUri(stored)
    ? canonicalizeResourceUri(stored.resourceUri)
    : { canonicalUri: "", valid: false, errorCode: "INVALID_RESOURCE_URI" as const };
  const currentCanonical = hasUsableResourceUri(current)
    ? canonicalizeResourceUri(current.resourceUri)
    : { canonicalUri: "", valid: false, errorCode: "INVALID_RESOURCE_URI" as const };

  const canonicalEqual =
    storedCanonical.valid &&
    currentCanonical.valid &&
    storedCanonical.canonicalUri === currentCanonical.canonicalUri;

  const storedIssuer = presentIssuer(stored);
  const currentIssuer = presentIssuer(current);
  const issuerCheck: IssuerCheck =
    storedIssuer !== undefined && currentIssuer !== undefined
      ? storedIssuer === currentIssuer
        ? "MATCHED"
        : "MISMATCHED"
      : "NOT_AVAILABLE";

  const base = {
    storedCanonical,
    currentCanonical,
    canonicalEqual,
    issuerCheck,
  } as const;

  // §5.3, in order. Stored side first: fail closed to re-auth.
  if (!storedCanonical.valid) {
    return {
      ...base,
      action: "REAUTH_REQUIRED",
      reason: "STORED_BINDING_MISSING_OR_INVALID",
    };
  }
  if (!currentCanonical.valid) {
    return {
      ...base,
      action: "BLOCK_INVALID_CONFIGURATION",
      reason: "CURRENT_CONFIGURATION_MISSING_OR_INVALID",
    };
  }
  if (!canonicalEqual) {
    return {
      ...base,
      action: "REAUTH_REQUIRED",
      reason: "RESOURCE_IDENTITY_CHANGED",
    };
  }
  if (issuerCheck === "MISMATCHED") {
    return {
      ...base,
      action: "REAUTH_REQUIRED",
      reason: "ISSUER_CHANGED",
    };
  }
  return {
    ...base,
    action: "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED",
    reason: "SAME_RESOURCE",
  };
}

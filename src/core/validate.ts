/**
 * P038 TokenRoute — input validation (T002).
 *
 * Pure structural checks over untrusted input. These helpers never throw
 * on malformed input, never touch the filesystem or network, and never
 * accept a value the binding decision would have to guess about.
 *
 * Issuer convention (shared with `binding.ts`): an issuer counts as
 * "present" only when it is a non-empty string after trimming
 * whitespace. An absent, `undefined`, empty-string, or whitespace-only
 * issuer means "not available for comparison"
 * (`issuerCheck: "NOT_AVAILABLE"`), never "verified".
 */

import type { CredentialBinding } from "./types.js";
import { canonicalizeResourceUri } from "./resource-uri.js";

export type ValidationResult = {
  valid: boolean;
  errors: string[];
};

/** True for a string with at least one non-whitespace character. */
export function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * True when `value` is a string that canonicalizes to a valid HTTP(S)
 * resource URI (PROJECT_BOOK §5.2). Non-strings and invalid URIs fail.
 */
export function isValidResourceUri(value: unknown): boolean {
  return typeof value === "string" && canonicalizeResourceUri(value).valid;
}

/**
 * Structural validation of a credential binding as received (e.g. from a
 * fixture or an adapter). Checks shape only; URI canonicalization is
 * done by `canonicalizeResourceUri`, and the binding decision by
 * `compareCredentialBinding`.
 *
 * Errors are reported for: a missing/non-object binding, a missing,
 * non-string, or empty `resourceUri`, and a present-but-non-string
 * `issuer`. An empty-string issuer is treated as absent (see the module
 * header), not as an error.
 */
export function validateCredentialBinding(value: unknown): ValidationResult {
  const errors: string[] = [];
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return { valid: false, errors: ["binding must be an object"] };
  }
  const binding = value as Partial<CredentialBinding>;
  if (!isNonEmptyString(binding.resourceUri)) {
    errors.push("resourceUri must be a non-empty string");
  }
  if (
    binding.issuer !== undefined &&
    binding.issuer !== null &&
    typeof binding.issuer !== "string"
  ) {
    errors.push("issuer must be a string when present");
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Extract the issuer that counts as "present" for exact comparison:
 * a string with at least one non-whitespace character, otherwise
 * `undefined` (absent / not available). Uses the same trimmed
 * non-empty test as `isNonEmptyString`, so a whitespace-only issuer
 * (" ", "\t") is absent here exactly as it is everywhere else in
 * this module (F-07).
 */
export function presentIssuer(binding: CredentialBinding | null | undefined): string | undefined {
  if (binding === null || binding === undefined) {
    return undefined;
  }
  const issuer = (binding as Partial<CredentialBinding>).issuer;
  return isNonEmptyString(issuer) ? issuer : undefined;
}

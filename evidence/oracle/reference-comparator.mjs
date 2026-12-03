// P038 TokenRoute — Independent Oracle reference comparator (Oracle-T002)
//
// INDEPENDENCE: This file was written from scratch from PROJECT_BOOK.md §5.2
// (canonicalizeResourceUri frozen rules) and §5.3 (decision table) only.
// It does NOT import, read, or reuse any code under src/ — in particular it
// never touches src/core/resource-uri.ts or src/core/binding.ts. It is a
// pure-Node, zero-dependency reference implementation used only to produce
// the expected equivalence / non-equivalence table for the 20 fixed
// scenarios TR-01…TR-20. It is NOT a general RFC URI equivalence checker.
//
// Usage:
//   node evidence/oracle/reference-comparator.mjs [expected-bindings.json]
// With no argument it reads evidence/oracle/expected-bindings.json next to
// this file, recomputes every row from the stored/current URIs and issuers,
// prints one verdict line per scenario, and exits 0 only if every computed
// verdict matches the `equivalent` / `expectedAction` recorded in the JSON
// (exit 1 on any mismatch, exit 2 on I/O / malformed input).

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const INVALID = "INVALID_RESOURCE_URI";

/**
 * Canonicalize one resource URI per PROJECT_BOOK §5.2.
 * Returns { valid, canonicalUri, errorCode }.
 *
 * Rules applied (in order):
 *  1. Input must be a non-empty string and an absolute http:/https: URI.
 *  2. Node WHATWG URL parsing/serialization supplies: scheme + hostname
 *     lower-casing, default-port omission (80 http / 443 https), root-path
 *     "/" equivalence, IDN -> ASCII punycode, IPv6 canonical serialization.
 *  3. Non-root path case and trailing slash are PRESERVED (no stripping,
 *     no lower-casing of the path); query is preserved verbatim in order
 *     (no sorting, no decoding).
 *  4. userinfo, fragment, non-HTTP(S) scheme, or parse failure -> INVALID.
 *     A bare trailing "#" counts as a fragment (fail-closed): WHATWG URL
 *     reports an empty `hash` for it, so the raw string is checked for "#".
 *  5. No DNS resolution, no localhost <-> 127.0.0.1 merging.
 */
export function canonicalizeResourceUri(raw) {
  if (typeof raw !== "string" || raw.length === 0) {
    return { valid: false, canonicalUri: null, errorCode: INVALID };
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    return { valid: false, canonicalUri: null, errorCode: INVALID };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { valid: false, canonicalUri: null, errorCode: INVALID };
  }
  if (url.username !== "" || url.password !== "") {
    return { valid: false, canonicalUri: null, errorCode: INVALID };
  }
  if (raw.includes("#")) {
    return { valid: false, canonicalUri: null, errorCode: INVALID };
  }
  return { valid: true, canonicalUri: url.href, errorCode: null };
}

function issuerPresent(issuer) {
  return typeof issuer === "string" && issuer.length > 0;
}

/**
 * Binding decision per PROJECT_BOOK §5.3, applied in the frozen order:
 *  stored missing/invalid -> REAUTH_REQUIRED
 *  current missing/invalid -> BLOCK_INVALID_CONFIGURATION
 *  canonical URIs differ -> REAUTH_REQUIRED
 *  both issuers present and exactly different -> REAUTH_REQUIRED
 *  otherwise -> SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED
 *
 * `equivalent` is URI equivalence only (both sides valid and canonical
 * forms identical). TR-15 is therefore equivalent=true yet
 * expectedAction=REAUTH_REQUIRED, because its issuers differ.
 */
export function decideBinding(stored, current) {
  const storedCanon = canonicalizeResourceUri(stored?.resourceUri ?? null);
  const currentCanon = canonicalizeResourceUri(current?.resourceUri ?? null);
  const storedIssuer = stored?.issuer ?? null;
  const currentIssuer = current?.issuer ?? null;
  const bothIssuers = issuerPresent(storedIssuer) && issuerPresent(currentIssuer);
  const issuerCheck = bothIssuers
    ? storedIssuer === currentIssuer
      ? "BOTH_PRESENT_SAME"
      : "BOTH_PRESENT_DIFFER"
    : "NOT_AVAILABLE";
  const issuerEqual = bothIssuers ? storedIssuer === currentIssuer : null;
  const equivalent =
    storedCanon.valid && currentCanon.valid && storedCanon.canonicalUri === currentCanon.canonicalUri;

  let expectedAction;
  let reason;
  if (!storedCanon.valid) {
    expectedAction = "REAUTH_REQUIRED";
    reason = "stored resource URI missing or invalid (fail closed)";
  } else if (!currentCanon.valid) {
    expectedAction = "BLOCK_INVALID_CONFIGURATION";
    reason = "current resource URI missing or invalid (block connection)";
  } else if (!equivalent) {
    expectedAction = "REAUTH_REQUIRED";
    reason = "canonical resource URIs differ";
  } else if (bothIssuers && !issuerEqual) {
    expectedAction = "REAUTH_REQUIRED";
    reason = "canonical URIs equal but issuers differ exactly";
  } else {
    expectedAction = "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED";
    reason = "canonical URIs equal; no issuer conflict";
  }

  return {
    storedCanonicalUri: storedCanon.canonicalUri,
    currentCanonicalUri: currentCanon.canonicalUri,
    storedValid: storedCanon.valid,
    currentValid: currentCanon.valid,
    storedErrorCode: storedCanon.errorCode,
    currentErrorCode: currentCanon.errorCode,
    equivalent,
    issuerCheck,
    issuerEqual,
    expectedAction,
    reason,
  };
}

function displayCanonical(canonicalUri, valid) {
  if (valid) return canonicalUri;
  return "INVALID";
}

function main() {
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const jsonPath = resolve(process.argv[2] ?? join(scriptDir, "expected-bindings.json"));
  let rows;
  try {
    rows = JSON.parse(readFileSync(jsonPath, "utf8"));
  } catch (err) {
    console.error(`oracle: cannot read/parse ${jsonPath}: ${err.message}`);
    process.exit(2);
  }
  if (!Array.isArray(rows) || rows.length !== 20) {
    console.error(`oracle: expected exactly 20 rows in ${jsonPath}, got ${Array.isArray(rows) ? rows.length : "non-array"}`);
    process.exit(2);
  }

  let match = 0;
  let mismatch = 0;
  let equivalentCount = 0;
  let notEquivalentCount = 0;
  let invalidCount = 0;
  const actionCounts = {};

  for (const row of rows) {
    const actual = decideBinding(
      { resourceUri: row.storedResourceUri ?? null, issuer: row.storedIssuer ?? null },
      { resourceUri: row.currentResourceUri ?? null, issuer: row.currentIssuer ?? null },
    );
    const rowInvalid = !actual.storedValid || !actual.currentValid;
    if (rowInvalid) invalidCount += 1;
    if (actual.equivalent) equivalentCount += 1;
    else notEquivalentCount += 1;
    actionCounts[actual.expectedAction] = (actionCounts[actual.expectedAction] ?? 0) + 1;

    const canonicalMatch =
      actual.storedCanonicalUri === (row.storedCanonicalUri ?? null) &&
      actual.currentCanonicalUri === (row.currentCanonicalUri ?? null);
    const ok =
      actual.equivalent === row.equivalent &&
      actual.expectedAction === row.expectedAction &&
      actual.issuerCheck === row.issuerCheck &&
      canonicalMatch;
    if (ok) match += 1;
    else mismatch += 1;

    console.log(
      `${row.scenarioId} | stored=${displayCanonical(actual.storedCanonicalUri, actual.storedValid)}` +
        ` | current=${displayCanonical(actual.currentCanonicalUri, actual.currentValid)}` +
        ` | equivalent=${actual.equivalent}` +
        ` | issuer=${actual.issuerCheck}` +
        ` | expectedAction=${actual.expectedAction}` +
        ` | ${ok ? "MATCH" : "MISMATCH"}` +
        (ok ? "" : ` (json: equivalent=${row.equivalent}, expectedAction=${row.expectedAction}, issuerCheck=${row.issuerCheck})`) +
        ` | ${actual.reason}`,
    );
  }

  console.log(
    `oracle summary: rows=20 match=${match} mismatch=${mismatch} ` +
      `uriEquivalent=${equivalentCount} uriNotEquivalent=${notEquivalentCount} ` +
      `invalidSide=${invalidCount} actions=${JSON.stringify(actionCounts)}`,
  );
  process.exit(mismatch === 0 ? 0 : 1);
}

main();

/**
 * P038 TokenRoute — deterministic fake-token fixture (T003).
 *
 * Frozen sources: PROJECT_BOOK.md §8 (seed `20261129`, token shape
 * `tr_fake_<scenarioId>_<digest>`) and §13 rule 6 (reports store only a
 * fingerprint and a match boolean, never token plaintext).
 *
 * Determinism: the token for a scenario id is a pure function of the
 * frozen seed and the scenario id (SHA-256). The same scenario id always
 * yields the same token on every run, on every machine; no randomness,
 * no clock, no filesystem, no network.
 *
 * Secrecy: these tokens are synthetic by construction (`tr_fake_` prefix)
 * and must never be treated as real credentials. `fingerprintToken()`
 * returns the first 16 hex characters of the token's SHA-256 — that is
 * the ONLY token-derived value that may be written to a report or a log.
 * Callers must never log the return value of `generateFakeToken()`.
 */

import { createHash } from "node:crypto";

/** Frozen seed from PROJECT_BOOK.md §8. */
export const FAKE_TOKEN_SEED = 20261129;

/** SHA-256 digest length (hex chars) embedded in a fake token. */
export const FAKE_TOKEN_DIGEST_LENGTH = 16;

/** SHA-256 digest length (hex chars) of a stored token fingerprint. */
export const FAKE_TOKEN_FINGERPRINT_LENGTH = 16;

const SCENARIO_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * Deterministically generate the synthetic token for one scenario.
 * Shape: `tr_fake_<scenarioId>_<digest>`, where `<digest>` is the first
 * 16 hex characters of SHA-256(`"<seed>:<scenarioId>"`).
 *
 * @throws on an empty or malformed scenario id (fail closed: never mint
 * a token that cannot be traced back to a scenario).
 */
export function generateFakeToken(scenarioId: string): string {
  if (typeof scenarioId !== "string" || !SCENARIO_ID_PATTERN.test(scenarioId)) {
    throw new Error(
      `fake-token: invalid scenarioId (expected e.g. "TR-20"): ${JSON.stringify(scenarioId)}`,
    );
  }
  const digest = sha256Hex(`${FAKE_TOKEN_SEED}:${scenarioId}`).slice(
    0,
    FAKE_TOKEN_DIGEST_LENGTH,
  );
  return `tr_fake_${scenarioId}_${digest}`;
}

/**
 * Fingerprint of a token: first 16 hex characters of its SHA-256.
 * This is the only token-derived value that may appear in reports or
 * logs. The fingerprint is one-way; it cannot be turned back into the
 * token, and it is sufficient to correlate a captured request with a
 * fixture without ever persisting plaintext.
 */
export function fingerprintToken(token: string): string {
  if (typeof token !== "string" || token === "") {
    throw new Error("fake-token: cannot fingerprint an empty token");
  }
  return sha256Hex(token).slice(0, FAKE_TOKEN_FINGERPRINT_LENGTH);
}

/** True when the value has the synthetic `tr_fake_` shape. */
export function isFakeTokenFormat(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^tr_fake_[A-Za-z0-9][A-Za-z0-9_-]{0,31}_[0-9a-f]{16}$/.test(value)
  );
}

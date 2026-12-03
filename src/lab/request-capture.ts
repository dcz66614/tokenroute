/**
 * P038 TokenRoute — request capture for server B (T003).
 *
 * Frozen sources: PROJECT_BOOK.md §4.1/§6 FR-05 and §13 rule 6 — the
 * capture records whether the fake token reached B, but the raw token
 * is never written to a report or a log. Only the match boolean, the
 * request/authorization counts and a one-way fingerprint are stored.
 *
 * How matching works without persisting plaintext: the expected token
 * is held in memory only (a private field, never serialised) and each
 * incoming `Authorization: Bearer <value>` is compared against it by
 * direct string equality. What is stored per request is
 * `hasAuthorizationHeader` plus the SHA-256 fingerprint (first 16 hex
 * chars) of the presented bearer value — enough to correlate a request
 * with a fixture, not enough to reconstruct the token. `summary()` and
 * `toObservation()` contain no token material at all.
 */

import type { ReconnectObservation } from "../core/types.js";
import { fingerprintToken } from "../fixtures/fake-token.js";

export type CapturedRequest = {
  method: string;
  path: string;
  /** True when an Authorization header was present (any scheme). */
  hasAuthorizationHeader: boolean;
  /**
   * Fingerprint (SHA-256, first 16 hex chars) of the presented bearer
   * value, when one was presented. Never the token itself.
   */
  authorizationFingerprint?: string;
};

export type CaptureSummary = {
  requestCount: number;
  authorizationHeaderCount: number;
  /** True when at least one request carried the expected fake token. */
  fakeTokenMatched: boolean;
  /** Per-request records: method/path/presence/fingerprint only. */
  entries: CapturedRequest[];
};

type HeaderSource = Headers | Record<string, string | string[] | undefined>;

/** Read a header case-insensitively from either a Headers or a record. */
function readHeader(headers: HeaderSource, name: string): string | undefined {
  if (headers instanceof Headers) {
    return headers.get(name) ?? undefined;
  }
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted) {
      return Array.isArray(value) ? value[0] : value;
    }
  }
  return undefined;
}

/**
 * Captures requests arriving at one loopback server. One instance per
 * server; the server id is attached by the caller when converting to a
 * `ReconnectObservation`.
 */
export class RequestCapture {
  /** Expected token, memory-only. Never serialised, never logged. */
  #expectedToken: string | undefined;
  readonly #entries: CapturedRequest[] = [];
  #authorizationHeaderCount = 0;
  #fakeTokenMatched = false;

  /** Register the fixture token to match against (kept in memory only). */
  setExpectedToken(token: string): void {
    if (typeof token !== "string" || token === "") {
      throw new Error("request-capture: expected token must be non-empty");
    }
    this.#expectedToken = token;
  }

  /**
   * Record one request. `headers` is the raw request header set; only
   * presence and the bearer fingerprint are retained. The comparison
   * against the expected token happens here, in memory, and its result
   * is stored as a boolean. A bare `Bearer ` header (empty value) is
   * recorded as header-present with no fingerprint and no match — it
   * never throws and the request is never dropped (F-08).
   */
  record(method: string, path: string, headers: HeaderSource): CapturedRequest {
    const authorization = readHeader(headers, "authorization");
    const entry: CapturedRequest = {
      method,
      path,
      hasAuthorizationHeader: authorization !== undefined,
    };
    if (authorization !== undefined) {
      this.#authorizationHeaderCount += 1;
      const bearer = authorization.replace(/^Bearer\s+/i, "");
      // An empty bearer value ("Authorization: Bearer ") carries no
      // token to fingerprint: record the header as present with no
      // fingerprint and no match, and count the request. Fingerprinting
      // "" throws, and letting that throw would drop the request from
      // the capture entirely (F-08).
      if (bearer !== "") {
        entry.authorizationFingerprint = fingerprintToken(bearer);
        if (this.#expectedToken !== undefined && bearer === this.#expectedToken) {
          this.#fakeTokenMatched = true;
        }
      }
    }
    this.#entries.push(entry);
    return entry;
  }

  get requestCount(): number {
    return this.#entries.length;
  }

  get authorizationHeaderCount(): number {
    return this.#authorizationHeaderCount;
  }

  get fakeTokenMatched(): boolean {
    return this.#fakeTokenMatched;
  }

  /** Report-safe summary: counts, match boolean, fingerprints only. */
  summary(): CaptureSummary {
    return {
      requestCount: this.#entries.length,
      authorizationHeaderCount: this.#authorizationHeaderCount,
      fakeTokenMatched: this.#fakeTokenMatched,
      entries: this.#entries.map((entry) => ({ ...entry })),
    };
  }

  toObservation(destinationServerId: string): ReconnectObservation {
    return {
      requestCount: this.#entries.length,
      authorizationHeaderCount: this.#authorizationHeaderCount,
      fakeTokenMatched: this.#fakeTokenMatched,
      destinationServerId,
    };
  }

  reset(): void {
    this.#entries.length = 0;
    this.#authorizationHeaderCount = 0;
    this.#fakeTokenMatched = false;
  }
}

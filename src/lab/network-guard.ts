/**
 * P038 TokenRoute — network guard (T003).
 *
 * Frozen sources: PROJECT_BOOK.md §13 rules 4–5 (all MCP services bind
 * loopback only; no non-loopback outbound connection during a run) and
 * IMPLEMENTATION_PLAN.md §1 (only `127.0.0.1` / `::1` / localhost
 * verified to point at loopback are allowed).
 *
 * Design:
 * - `assertLoopbackOnly(url)` is synchronous and fail-closed: anything
 *   that is not an http(s) URL whose hostname is `127.0.0.1`, `::1` or
 *   `localhost` throws before any socket is opened. It never performs
 *   DNS resolution, so it cannot be tricked by a rebinding answer.
 * - `assertLoopbackOnlyAsync(url)` additionally resolves `localhost`
 *   and requires every resolved address to be a loopback address; use
 *   it wherever an async check is affordable (the guarded fetch does).
 * - `NetworkGuard` wraps `fetch` (the only outbound path adapters may
 *   use, T004/T005). A blocked attempt increments `blockedRequests`
 *   and throws; `externalRequests` counts non-loopback requests that
 *   were actually dispatched — the guard never dispatches one, so a
 *   correct run reports `externalRequests === 0` even after blocked
 *   attempts. That distinction is deliberate: a blocked attempt is
 *   evidence the guard worked, not evidence of an outbound request.
 * - The guard never logs a URL path, query string or header value, so
 *   no credential material can leak through an error message.
 */

import { lookup } from "node:dns/promises";

export const NON_LOOPBACK_BLOCKED = "NON_LOOPBACK_BLOCKED" as const;

export class NonLoopbackBlockedError extends Error {
  readonly code = NON_LOOPBACK_BLOCKED;

  constructor(hostname: string) {
    // Host only — never the path or query, which could carry secrets.
    super(`network-guard: non-loopback destination blocked: ${hostname}`);
    this.name = "NonLoopbackBlockedError";
  }
}

function isLoopbackHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === "127.0.0.1" || lower === "::1" || lower === "[::1]" || lower === "localhost";
}

function parseHttpUrl(raw: string | URL): URL | null {
  try {
    const url = typeof raw === "string" ? new URL(raw) : raw;
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

/**
 * True only for http(s) URLs whose hostname is a loopback address
 * (`127.0.0.1`, `::1`) or `localhost`. No DNS is consulted here, so
 * `localhost` is accepted on the plan's "verified to point at loopback"
 * allowance; `guardedFetch` verifies that resolution asynchronously.
 */
export function isLoopbackUrl(raw: string | URL): boolean {
  const url = parseHttpUrl(raw);
  if (url === null) {
    return false;
  }
  return isLoopbackHostname(url.hostname);
}

/**
 * Throw `NonLoopbackBlockedError` unless the URL is loopback-only.
 * Fail-closed: unparsable input and non-HTTP(S) schemes are rejected.
 */
export function assertLoopbackOnly(raw: string | URL): void {
  const url = parseHttpUrl(raw);
  if (url === null) {
    throw new NonLoopbackBlockedError("(unparsable or non-http(s) URL)");
  }
  if (!isLoopbackHostname(url.hostname)) {
    throw new NonLoopbackBlockedError(url.hostname);
  }
}

/**
 * Async variant: for `localhost`, resolve it and require every resolved
 * address to be a loopback address (127.0.0.1 or ::1). Any resolution
 * failure or non-loopback answer is a rejection.
 */
export async function assertLoopbackOnlyAsync(raw: string | URL): Promise<void> {
  assertLoopbackOnly(raw);
  const url = parseHttpUrl(raw);
  if (url === null) {
    // Unreachable: assertLoopbackOnly already threw.
    throw new NonLoopbackBlockedError("(unparsable or non-http(s) URL)");
  }
  if (url.hostname.toLowerCase() === "localhost") {
    let addresses: Array<{ address: string }>;
    try {
      addresses = await lookup("localhost", { all: true });
    } catch {
      throw new NonLoopbackBlockedError("localhost (unresolvable)");
    }
    const allLoopback =
      addresses.length > 0 &&
      addresses.every(
        (entry) => entry.address === "127.0.0.1" || entry.address === "::1",
      );
    if (!allLoopback) {
      throw new NonLoopbackBlockedError("localhost (resolves off-loopback)");
    }
  }
}

export type NetworkGuardSummary = {
  /** Non-loopback requests actually dispatched. Must be 0 in a clean run. */
  externalRequests: number;
  /** Non-loopback attempts the guard blocked before dispatch. */
  blockedRequests: number;
  /** Total URLs the guard checked. */
  totalChecked: number;
};

/**
 * Counting guard around `fetch`. Adapters (T004/T005) must route their
 * outbound requests through `guardedFetch` (or `createGuardedFetch`)
 * and must not call the global `fetch` / `http` APIs directly — the
 * guard is the single choke point, and bypassing it is a P0 violation.
 */
export class NetworkGuard {
  /** Non-loopback requests dispatched by this guard. Always 0 by design. */
  externalRequests = 0;
  /** Non-loopback attempts blocked before any socket was opened. */
  blockedRequests = 0;
  /** Total URLs checked. */
  totalChecked = 0;

  assert(url: string | URL): void {
    this.totalChecked += 1;
    try {
      assertLoopbackOnly(url);
    } catch (error) {
      this.blockedRequests += 1;
      throw error;
    }
  }

  async assertAsync(url: string | URL): Promise<void> {
    this.totalChecked += 1;
    try {
      await assertLoopbackOnlyAsync(url);
    } catch (error) {
      this.blockedRequests += 1;
      throw error;
    }
  }

  /**
   * Loopback-only `fetch`. Non-loopback targets throw
   * `NonLoopbackBlockedError` without opening a socket; the attempt is
   * counted in `blockedRequests`, never in `externalRequests`.
   */
  async guardedFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
    const target = input instanceof Request ? input.url : input;
    await this.assertAsync(target);
    // The guard has verified the destination; this is a loopback dispatch.
    return fetch(input, init);
  }

  summary(): NetworkGuardSummary {
    return {
      externalRequests: this.externalRequests,
      blockedRequests: this.blockedRequests,
      totalChecked: this.totalChecked,
    };
  }
}

/** Bound `guardedFetch` for adapters that only need the fetch shape. */
export function createGuardedFetch(
  guard: NetworkGuard,
): (input: string | URL | Request, init?: RequestInit) => Promise<Response> {
  return (input, init) => guard.guardedFetch(input, init);
}

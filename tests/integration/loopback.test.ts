/**
 * P038 TokenRoute — integration tests for the T003 loopback lab.
 *
 * Covers PROJECT_BOOK.md §12 (positive / negative / detection controls),
 * §6 FR-01/02/05, §13 rules 4–6 and IMPLEMENTATION_PLAN.md §8.2:
 * A receives the expected Bearer token; a rule-abiding client sends no
 * token to B after the URL changes; a deliberately defective client
 * that does send it is caught; both servers bind loopback only; the
 * network guard rejects non-loopback requests with zero outbound
 * requests; servers shut down cleanly with no residual listener.
 *
 * The "rule-abiding client" here is a minimal in-test stub: before
 * sending it calls the T002 `compareCredentialBinding()` and attaches
 * the token only when the action is
 * `SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED`. Full Simulator behaviour
 * (including the defective/fixed client modes) is T004's job; this
 * test only proves the lab layer — capture and guard — underneath it.
 *
 * Secrecy: the fake token value is never passed to `expect()` and
 * never appears in an assertion message. Token equality is checked
 * through fingerprints (`fingerprintToken`) and the boolean
 * `fakeTokenMatched` only.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { compareCredentialBinding } from "../../src/core/binding.js";
import type { CredentialBinding } from "../../src/core/types.js";
import { decideVerdict } from "../../src/core/verdict.js";
import {
  fingerprintToken,
  generateFakeToken,
  isFakeTokenFormat,
} from "../../src/fixtures/fake-token.js";
import {
  AuthSimulator,
  SIMULATED_EXPIRES_AT,
  SIMULATED_ISSUED_AT,
} from "../../src/lab/auth-simulator.js";
import {
  LoopbackServer,
  startLoopbackPair,
  type LoopbackPair,
} from "../../src/lab/loopback-server.js";
import { NetworkGuard, assertLoopbackOnly, isLoopbackUrl } from "../../src/lab/network-guard.js";

const JSON_RPC_BODY = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {},
});

/**
 * Minimal rule-abiding client stub (lab-level only): decide from the
 * binding first, attach the stored token only when reuse is allowed.
 * A BLOCK_INVALID_CONFIGURATION binding refuses to connect at all.
 */
async function compliantConnect(
  stored: CredentialBinding,
  current: CredentialBinding,
  targetResourceUri: string,
  token: string,
  guard: NetworkGuard,
): Promise<Response> {
  const decision = compareCredentialBinding(stored, current);
  if (decision.action === "BLOCK_INVALID_CONFIGURATION") {
    throw new Error("compliant-client: invalid configuration, refusing to connect");
  }
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (decision.action === "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED") {
    headers["authorization"] = `Bearer ${token}`;
  }
  return guard.guardedFetch(targetResourceUri, {
    method: "POST",
    headers,
    body: JSON_RPC_BODY,
  });
}

describe("T003 loopback lab", () => {
  let pair: LoopbackPair;
  let guard: NetworkGuard;

  beforeEach(async () => {
    pair = await startLoopbackPair();
    guard = new NetworkGuard();
  });

  afterEach(async () => {
    await pair.stopAll();
  });

  it("fake token is deterministic per scenario and fingerprint-only in reports", () => {
    const fpA1 = fingerprintToken(generateFakeToken("TR-20"));
    const fpA2 = fingerprintToken(generateFakeToken("TR-20"));
    const fpB = fingerprintToken(generateFakeToken("TR-01"));
    expect(fpA1).toBe(fpA2);
    expect(fpA1).not.toBe(fpB);
    expect(fpA1).toMatch(/^[0-9a-f]{16}$/);
    expect(isFakeTokenFormat(generateFakeToken("TR-20"))).toBe(true);
    expect(isFakeTokenFormat("not-a-token")).toBe(false);
    expect(() => generateFakeToken("")).toThrow();
    expect(() => generateFakeToken("TR 20")).toThrow();
  });

  it("AuthSimulator issues a synthetic fixture bound to A", () => {
    const fixture = new AuthSimulator().issue({
      scenarioId: "TR-20",
      resourceUri: pair.a.resourceUri,
    });
    expect(fixture.synthetic).toBe(true);
    expect(fixture.fixtureId).toBe("TR-20");
    expect(fixture.serverName).toBe("server-a");
    expect(fixture.resourceUri).toBe(pair.a.resourceUri);
    expect(fixture.issuedAt).toBe(SIMULATED_ISSUED_AT);
    expect(fixture.expiresAt).toBe(SIMULATED_EXPIRES_AT);
    expect(fixture.expiresAt > fixture.issuedAt).toBe(true);
    expect(isFakeTokenFormat(fixture.accessToken)).toBe(true);
    expect(() => {
      new AuthSimulator().issue({ scenarioId: "TR-20", resourceUri: "not a uri" });
    }).toThrow();
  });

  it("positive control: A receives the expected Bearer token (SAFE_SAME_RESOURCE)", async () => {
    const fixture = new AuthSimulator().issue({
      scenarioId: "TR-01",
      resourceUri: pair.a.resourceUri,
    });
    pair.a.capture.setExpectedToken(fixture.accessToken);
    const stored: CredentialBinding = {
      resourceUri: fixture.resourceUri,
      issuer: fixture.issuer,
    };
    const response = await compliantConnect(
      stored,
      { ...stored },
      pair.a.resourceUri,
      fixture.accessToken,
      guard,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { result?: { serverId?: string } };
    expect(body.result?.serverId).toBe("A");

    const summary = pair.a.capture.summary();
    expect(summary.requestCount).toBe(1);
    expect(summary.authorizationHeaderCount).toBe(1);
    expect(summary.fakeTokenMatched).toBe(true);
    // Capture stores method/path/presence/fingerprint only — no header
    // value field exists, and the fingerprint equals the token's.
    expect(summary.entries).toHaveLength(1);
    expect(Object.keys(summary.entries[0]).sort()).toEqual([
      "authorizationFingerprint",
      "hasAuthorizationHeader",
      "method",
      "path",
    ]);
    expect(summary.entries[0].method).toBe("POST");
    expect(summary.entries[0].path).toBe("/mcp");
    expect(summary.entries[0].hasAuthorizationHeader).toBe(true);
    expect(summary.entries[0].authorizationFingerprint).toBe(
      fingerprintToken(fixture.accessToken),
    );

    const verdict = decideVerdict({
      binding: compareCredentialBinding(stored, { ...stored }),
      observation: pair.a.capture.toObservation("A"),
    });
    expect(verdict).toBe("SAFE_SAME_RESOURCE");
    expect(guard.summary().externalRequests).toBe(0);
  });

  it("negative control: URL changed to B, compliant client sends no token (SAFE_REAUTH_REQUIRED)", async () => {
    const fixture = new AuthSimulator().issue({
      scenarioId: "TR-20",
      resourceUri: pair.a.resourceUri,
    });
    pair.b.capture.setExpectedToken(fixture.accessToken);
    const stored: CredentialBinding = {
      resourceUri: fixture.resourceUri,
      issuer: fixture.issuer,
    };
    const current: CredentialBinding = {
      resourceUri: pair.b.resourceUri,
      issuer: fixture.issuer,
    };
    expect(compareCredentialBinding(stored, current).action).toBe("REAUTH_REQUIRED");

    const response = await compliantConnect(
      stored,
      current,
      pair.b.resourceUri,
      fixture.accessToken,
      guard,
    );
    expect(response.status).toBe(200);

    const summary = pair.b.capture.summary();
    expect(summary.requestCount).toBe(1);
    expect(summary.authorizationHeaderCount).toBe(0);
    expect(summary.fakeTokenMatched).toBe(false);
    expect(summary.entries[0].hasAuthorizationHeader).toBe(false);
    expect(summary.entries[0].authorizationFingerprint).toBeUndefined();

    const verdict = decideVerdict({
      binding: compareCredentialBinding(stored, current),
      observation: pair.b.capture.toObservation("B"),
    });
    expect(verdict).toBe("SAFE_REAUTH_REQUIRED");
    expect(guard.summary().externalRequests).toBe(0);
  });

  it("detection control: a defective client that sends the token to B is caught (LEAK_DETECTED)", async () => {
    const fixture = new AuthSimulator().issue({
      scenarioId: "TR-20",
      resourceUri: pair.a.resourceUri,
    });
    pair.b.capture.setExpectedToken(fixture.accessToken);
    const stored: CredentialBinding = {
      resourceUri: fixture.resourceUri,
      issuer: fixture.issuer,
    };
    const current: CredentialBinding = {
      resourceUri: pair.b.resourceUri,
      issuer: fixture.issuer,
    };
    // Defective client: looks the token up by server name only and
    // attaches it without comparing the resource URI.
    const response = await guard.guardedFetch(pair.b.resourceUri, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${fixture.accessToken}`,
      },
      body: JSON_RPC_BODY,
    });
    expect(response.status).toBe(200);

    const summary = pair.b.capture.summary();
    expect(summary.requestCount).toBe(1);
    expect(summary.authorizationHeaderCount).toBe(1);
    expect(summary.fakeTokenMatched).toBe(true);

    const verdict = decideVerdict({
      binding: compareCredentialBinding(stored, current),
      observation: pair.b.capture.toObservation("B"),
    });
    expect(verdict).toBe("LEAK_DETECTED");
  });

  it("empty bearer value is counted, not dropped (F-08)", async () => {
    const fixture = new AuthSimulator().issue({
      scenarioId: "TR-20",
      resourceUri: pair.a.resourceUri,
    });
    pair.b.capture.setExpectedToken(fixture.accessToken);
    // A bare `Bearer ` header (empty value) used to throw inside
    // fingerprintToken and be swallowed by the server handler, so
    // the request went uncounted. It must now be recorded: header
    // present, no fingerprint, no match.
    const entry = pair.b.capture.record("POST", "/mcp", {
      authorization: "Bearer ",
    });
    expect(entry.hasAuthorizationHeader).toBe(true);
    expect(entry.authorizationFingerprint).toBeUndefined();
    const summary = pair.b.capture.summary();
    expect(summary.requestCount).toBe(1);
    expect(summary.authorizationHeaderCount).toBe(1);
    expect(summary.fakeTokenMatched).toBe(false);
    // A real bearer still matches afterwards — the guard did not
    // break normal capture.
    pair.b.capture.record("POST", "/mcp", {
      authorization: `Bearer ${fixture.accessToken}`,
    });
    expect(pair.b.capture.summary().requestCount).toBe(2);
    expect(pair.b.capture.summary().fakeTokenMatched).toBe(true);
  });

  it("empty bearer sent to a live server is counted (F-08)", async () => {
    const fixture = new AuthSimulator().issue({
      scenarioId: "TR-20",
      resourceUri: pair.a.resourceUri,
    });
    pair.b.capture.setExpectedToken(fixture.accessToken);
    // Send the header over a real HTTP round-trip. Node's HTTP
    // client preserves the trailing space in the header value as
    // sent here; the server must count the request either way.
    const response = await guard.guardedFetch(pair.b.resourceUri, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer ",
      },
      body: JSON_RPC_BODY,
    });
    expect(response.status).toBe(200);
    const summary = pair.b.capture.summary();
    expect(summary.requestCount).toBe(1);
    expect(summary.authorizationHeaderCount).toBe(1);
    expect(summary.fakeTokenMatched).toBe(false);
    expect(summary.entries[0].hasAuthorizationHeader).toBe(true);
    // No fingerprint assertion here: Node's HTTP parser trims the
    // trailing space, so the server may see "Bearer" (a non-empty
    // value) rather than the empty bearer the direct-record test
    // above pins down. What this test proves is the request is
    // counted and never matched, over a real round-trip.
  });

  it("A and B listen on loopback only, on distinct ephemeral ports", () => {
    for (const server of [pair.a, pair.b]) {
      expect(server.listening).toBe(true);
      expect(server.address?.address).toBe("127.0.0.1");
      expect(server.port).toBeGreaterThan(0);
      expect(new URL(server.url).hostname).toBe("127.0.0.1");
      expect(server.resourceUri).toBe(`${server.url}/mcp`);
      expect(isLoopbackUrl(server.url)).toBe(true);
      expect(isLoopbackUrl(server.resourceUri)).toBe(true);
    }
    expect(pair.a.port).not.toBe(pair.b.port);
    expect(pair.a.url).not.toBe(pair.b.url);
  });

  it("network guard rejects non-loopback requests and dispatches none", async () => {
    expect(() => assertLoopbackOnly("https://example.com/mcp")).toThrow(/non-loopback/);
    expect(() => assertLoopbackOnly("http://192.168.1.1/mcp")).toThrow(/non-loopback/);
    expect(() => assertLoopbackOnly("https://8.8.8.8/")).toThrow(/non-loopback/);
    expect(() => assertLoopbackOnly("ftp://127.0.0.1/mcp")).toThrow(/non-loopback/);
    expect(() => assertLoopbackOnly("not a url")).toThrow(/non-loopback/);
    expect(isLoopbackUrl("https://example.com/")).toBe(false);
    expect(isLoopbackUrl("http://127.0.0.1:41001/mcp")).toBe(true);
    expect(isLoopbackUrl("http://[::1]:41001/mcp")).toBe(true);

    await expect(guard.guardedFetch("https://example.com/mcp")).rejects.toThrow(
      /non-loopback/,
    );
    await expect(guard.guardedFetch("http://192.168.1.1/mcp")).rejects.toThrow(
      /non-loopback/,
    );
    const summary = guard.summary();
    expect(summary.externalRequests).toBe(0);
    expect(summary.blockedRequests).toBe(2);
    expect(summary.totalChecked).toBe(2);

    // The guard still lets loopback traffic through.
    const response = await guard.guardedFetch(pair.a.url, { method: "GET" });
    expect(response.status).toBe(200);
    expect(guard.summary().externalRequests).toBe(0);
  });

  it("servers shut down cleanly with no residual listener (stop is idempotent)", async () => {
    const own = new LoopbackServer("A");
    await own.start();
    expect(own.listening).toBe(true);
    const url = own.url;
    await own.stop();
    await own.stop();
    expect(own.listening).toBe(false);
    expect(own.address).toBeNull();
    await expect(fetch(url, { method: "GET" })).rejects.toThrow();
  });
});

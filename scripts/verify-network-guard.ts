#!/usr/bin/env tsx
/**
 * verify:network-guard — real network-guard check (T003).
 *
 * Starts loopback servers A and B, verifies both listen on 127.0.0.1,
 * proves a loopback round-trip works, then attempts non-loopback
 * requests through the guard and requires them to be rejected with
 * zero requests actually dispatched (`externalRequests === 0`).
 *
 * This is a REAL check, not a placeholder: any failed assertion sets
 * a non-zero exit code (exit 1). T008 will harden it further (privacy
 * / offline gates); it must never be reduced to an unconditional
 * `process.exit(0)`.
 *
 * Exit codes: 0 = guard holds; 1 = any check failed.
 */

import { LoopbackServer, startLoopbackPair } from "../src/lab/loopback-server.js";
import { NetworkGuard } from "../src/lab/network-guard.js";

function fail(message: string): never {
  throw new Error(`verify:network-guard: FAIL: ${message}`);
}

async function main(): Promise<void> {
  const guard = new NetworkGuard();
  const pair = await startLoopbackPair();
  try {
    // 1. Both servers must listen on loopback, on real (ephemeral) ports.
    for (const server of [pair.a, pair.b]) {
      if (!server.listening) {
        fail(`server ${server.serverId} is not listening after start()`);
      }
      if (server.address?.address !== "127.0.0.1") {
        fail(`server ${server.serverId} bound to ${String(server.address?.address)}`);
      }
      if (server.port <= 0) {
        fail(`server ${server.serverId} has no usable port`);
      }
      console.log(
        `verify:network-guard: server ${server.serverId} listening on 127.0.0.1:${server.port}`,
      );
    }
    if (pair.a.port === pair.b.port) {
      fail("servers A and B share a port");
    }

    // 2. A loopback round-trip must succeed through the guard.
    const okA = await guard.guardedFetch(pair.a.url, { method: "GET" });
    if (okA.status !== 200) {
      fail(`GET ${pair.a.serverId} returned HTTP ${okA.status}`);
    }
    const okB = await guard.guardedFetch(pair.b.url, { method: "GET" });
    if (okB.status !== 200) {
      fail(`GET ${pair.b.serverId} returned HTTP ${okB.status}`);
    }
    console.log("verify:network-guard: loopback round-trip A/B: HTTP 200");

    // 3. Non-loopback attempts must be rejected before any dispatch.
    for (const target of ["https://example.com/mcp", "http://192.168.1.1/mcp"]) {
      let blocked = false;
      try {
        await guard.guardedFetch(target, { method: "GET" });
      } catch (error) {
        blocked = error instanceof Error && /non-loopback/.test(error.message);
      }
      if (!blocked) {
        fail(`non-loopback request to ${new URL(target).hostname} was not blocked`);
      }
      console.log(
        `verify:network-guard: non-loopback attempt blocked: ${new URL(target).hostname}`,
      );
    }

    // 4. No non-loopback request may ever have been dispatched.
    const summary = guard.summary();
    if (summary.externalRequests !== 0) {
      fail(`externalRequests=${summary.externalRequests}, expected 0`);
    }
    if (summary.blockedRequests < 2) {
      fail(`blockedRequests=${summary.blockedRequests}, expected >= 2`);
    }
    console.log(
      `verify:network-guard: externalRequests=${summary.externalRequests} blockedRequests=${summary.blockedRequests} totalChecked=${summary.totalChecked}`,
    );

    // 5. Shutdown must leave no residual listener.
    await pair.stopAll();
    if (pair.a.listening || pair.b.listening) {
      fail("server still listening after stopAll()");
    }
    console.log("verify:network-guard: servers stopped, no residual listener");
  } finally {
    await pair.stopAll();
  }
  console.log("verify:network-guard: PASS");
}

main().catch((error: unknown) => {
  // Keep the failure line free of any request detail beyond the hostname.
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

// Referenced so the import stays live if the pair helper changes shape.
void LoopbackServer;

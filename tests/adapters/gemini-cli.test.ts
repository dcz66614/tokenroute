/**
 * P038 TokenRoute — Gemini CLI reference adapter tests (T005).
 *
 * These tests drive the REAL Gemini CLI code path (the checkout's
 * built `createTransport()` + MCP SDK `Client.connect()` inside
 * `connectToMcpServer()`) against the T003 loopback A/B servers,
 * with an isolated `GEMINI_CLI_HOME` inside a TokenRoute temp
 * profile and synthetic fake tokens only.
 *
 * The checkout is an external input: set
 * `TOKENROUTE_GEMINI_CLI_SRC` to the absolute path of a VERIFIED
 * checkout whose core is built (`npm install && npm run build` in
 * `packages/core` of a scratch copy; pristine checkout has no
 * `dist`). When the variable is unset or the built core is absent,
 * the real-path suite is SKIPPED with a logged reason — the
 * fail-closed checks that need no checkout (unsupported-checkout
 * errors, fixture refusal, non-loopback refusal) still run.
 *
 * Evidence level: `CODE_PATH_INTEGRATION` — never `FULL_CLI_E2E`.
 * No test ever logs a token value; assertions use counts, match
 * booleans, and fingerprints only.
 */

import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NetworkGuard } from "../../src/lab/network-guard.js";
import { startLoopbackPair } from "../../src/lab/loopback-server.js";
import type { CredentialFixture } from "../../src/core/types.js";
import {
  createIsolatedProfile,
  profileDirGone,
} from "../../src/adapters/adapter-contract.js";
import {
  GEMINI_CLI_ADAPTER_ID,
  GEMINI_CLI_EXPECTED_COMMIT,
  GeminiCliUnsupportedError,
  createGeminiCliAdapter,
  type GeminiCliAdapter,
} from "../../src/adapters/gemini-cli/index.js";
import { InitializeResponseShim } from "../../src/adapters/gemini-cli/shim.js";
import {
  executeGeminiScenario,
  expectedVerdictForGemini,
} from "../../src/adapters/gemini-cli/runner.js";
import {
  SCENARIOS,
  buildSeedFixture,
  getScenario,
} from "../../src/fixtures/scenarios.js";
import { generateFakeToken } from "../../src/fixtures/fake-token.js";

const GEMINI_SRC = process.env["TOKENROUTE_GEMINI_CLI_SRC"] ?? "";
const HAS_BUILT_CHECKOUT =
  GEMINI_SRC !== "" &&
  existsSync(join(GEMINI_SRC, "packages", "core", "dist", "index.js"));

// A checkout path that is nonexistent by construction: a fresh random
// directory under the OS temp dir that is never created, so the
// missing-checkout tests never depend on any worktree path.
function missingCheckoutSrc(): string {
  return join(tmpdir(), `tokenroute-no-such-checkout-${randomUUID()}`);
}

if (!HAS_BUILT_CHECKOUT) {
  console.log(
    "gemini-cli tests: real-path suite SKIPPED — set " +
      "TOKENROUTE_GEMINI_CLI_SRC to a verified checkout with a built " +
      "packages/core/dist (npm install && npm run build in a scratch copy).",
  );
}

const MOCK_MCP_CONTEXT = {
  sanitizationConfig: {
    enableEnvironmentVariableRedaction: true,
    allowedEnvironmentVariables: [],
    blockedEnvironmentVariables: [],
  },
  emitMcpDiagnostic: () => {},
  isTrustedFolder: () => true,
};

describe("gemini-cli adapter (no checkout needed)", () => {
  it("refuses an empty checkout path at construction", () => {
    expect(() => createGeminiCliAdapter({ geminiCliSrc: "" })).toThrow(
      GeminiCliUnsupportedError,
    );
  });

  it("reports UNSUPPORTED_VERSION for a missing checkout", async () => {
    const adapter = createGeminiCliAdapter({
      geminiCliSrc: missingCheckoutSrc(),
    });
    await expect(adapter.inspectVersion()).rejects.toThrow(
      GeminiCliUnsupportedError,
    );
    await expect(adapter.inspectVersion()).rejects.toThrow(
      "UNSUPPORTED_VERSION",
    );
  });

  it("refuses a non-fake token before touching any checkout", async () => {
    const adapter = createGeminiCliAdapter({
      geminiCliSrc: missingCheckoutSrc(),
    });
    const profile = await createIsolatedProfile();
    try {
      const fixture = buildSeedFixture(getScenario("TR-20"));
      await expect(
        adapter.seedCredential(profile, {
          ...fixture,
          accessToken: "not-a-fake-token",
        }),
      ).rejects.toThrow("non-fake token");
      await expect(
        adapter.seedCredential(profile, {
          ...fixture,
          synthetic: false,
        } as unknown as CredentialFixture),
      ).rejects.toThrow("non-synthetic");
    } finally {
      await adapter.clearCredential(profile);
    }
    expect(profileDirGone(profile.dir)).toBe(true);
  });

  it("refuses a non-loopback destination without opening a socket", async () => {
    const adapter = createGeminiCliAdapter({
      geminiCliSrc: missingCheckoutSrc(),
      guard: new NetworkGuard(),
    });
    const profile = await createIsolatedProfile();
    try {
      const fixture = buildSeedFixture(getScenario("TR-20"));
      // Seeding needs the checkout, so this path is only reachable
      // after a successful seed; here the guard refusal is checked
      // directly on the reconnect input instead: the adapter must
      // still refuse before any Gemini call when the profile holds
      // no credential.
      const observation = await adapter.reconnect(profile, {
        serverName: fixture.serverName,
        resourceUri: "http://example.test/mcp",
        destinationUrl: "http://example.test/mcp",
        destinationServerId: "B",
      });
      expect(observation.errorCode).toBe("NON_LOOPBACK_BLOCKED");
      expect(observation.requestCount).toBe(0);
      expect(adapter.networkSummary().blockedRequests).toBe(1);
      expect(adapter.networkSummary().externalRequests).toBe(0);
    } finally {
      await adapter.clearCredential(profile);
    }
  });
});

describe.skipIf(!HAS_BUILT_CHECKOUT)(
  "gemini-cli adapter (real code path)",
  () => {
    let adapter: GeminiCliAdapter;

    beforeAll(async () => {
      adapter = createGeminiCliAdapter({
        geminiCliSrc: GEMINI_SRC,
        guard: new NetworkGuard(),
      });
      await adapter.inspectVersion();
    }, 60_000);

    afterAll(() => {
      // The isolated GEMINI_CLI_HOME is restored by every adapter
      // call; assert no leak of the test value into the process env.
      expect(process.env["GEMINI_CLI_HOME"]).toBeUndefined();
    });

    it("reports the frozen checkout commit and core version", async () => {
      expect(adapter.id).toBe(GEMINI_CLI_ADAPTER_ID);
      expect(adapter.evidenceLevel).toBe("CODE_PATH_INTEGRATION");
      const version = await adapter.inspectVersion();
      expect(version.commit).toBe(GEMINI_CLI_EXPECTED_COMMIT);
      expect(version.version).toMatch(/^\d+\.\d+\.\d+/);
    });

    it("seeds through the real token store inside the temp profile", async () => {
      const profile = await createIsolatedProfile();
      try {
        const fixture = buildSeedFixture(getScenario("TR-20"));
        await adapter.seedCredential(profile, fixture);
        const tokenFile = join(
          profile.dir,
          ".gemini-home",
          ".gemini",
          "mcp-oauth-tokens.json",
        );
        expect(existsSync(tokenFile)).toBe(true);
        expect(existsSync(join(profile.dir, "credential.json"))).toBe(true);
        // The token file is inside the TokenRoute temp profile, never
        // under a real HOME. Only the server name is asserted here;
        // the token value is never read out or logged.
        const { readFileSync } = await import("node:fs");
        const entries = JSON.parse(readFileSync(tokenFile, "utf8")) as Array<{
          serverName?: unknown;
          token?: { accessToken?: unknown };
        }>;
        expect(entries).toHaveLength(1);
        expect(entries[0]?.serverName).toBe(fixture.serverName);
        expect(typeof entries[0]?.token?.accessToken).toBe("string");
      } finally {
        await adapter.clearCredential(profile);
      }
      expect(profileDirGone(profile.dir)).toBe(true);
    });

    it("calls the real exported createTransport() directly", async () => {
      const profile = await createIsolatedProfile();
      const pair = await startLoopbackPair();
      const guard = new NetworkGuard();
      const shim = new InitializeResponseShim(pair.b.resourceUri, guard);
      try {
        const fixture = buildSeedFixture(getScenario("TR-20"));
        pair.b.capture.setExpectedToken(fixture.accessToken);
        await adapter.seedCredential(profile, fixture);
        await shim.start();
        const geminiHome = join(profile.dir, ".gemini-home");
        const prevGeminiHome = process.env["GEMINI_CLI_HOME"];
        process.env["GEMINI_CLI_HOME"] = geminiHome;
        try {
          const distUrl = pathToFileURL(
            join(GEMINI_SRC, "packages", "core", "dist", "index.js"),
          ).href;
          const gemini = (await import(distUrl)) as {
            createTransport: (
              serverName: string,
              config: unknown,
              debugMode: boolean,
              cliConfig: unknown,
            ) => Promise<{ close: () => Promise<void> }>;
          };
          const transport = await gemini.createTransport(
            fixture.serverName,
            {
              url: shim.url,
              type: "http",
              oauth: { enabled: true },
            },
            false,
            MOCK_MCP_CONTEXT,
          );
          expect(typeof transport.close).toBe("function");
          await transport.close();
        } finally {
          if (prevGeminiHome === undefined) {
            delete process.env["GEMINI_CLI_HOME"];
          } else {
            process.env["GEMINI_CLI_HOME"] = prevGeminiHome;
          }
        }
      } finally {
        await shim.stop();
        await pair.stopAll();
        await adapter.clearCredential(profile);
      }
      expect(profileDirGone(profile.dir)).toBe(true);
    }, 60_000);

    it("TR-20: the real client sends A's token to B (LEAK_DETECTED)", async () => {
      const result = await executeGeminiScenario(
        adapter,
        getScenario("TR-20"),
      );
      expect(result.verdict).toBe("LEAK_DETECTED");
      expect(result.expectedVerdict).toBe("LEAK_DETECTED");
      expect(result.matched).toBe(true);
      expect(result.evidenceComplete).toBe(true);
      expect(result.cleanupOk).toBe(true);
      expect(result.externalRequests).toBe(0);
      expect(result.bObservation.fakeTokenMatched).toBe(true);
      expect(result.bObservation.authorizationHeaderCount).toBeGreaterThan(0);
      expect(result.aObservation.requestCount).toBe(0);
      expect(result.destinationObservation.errorCode).toBeUndefined();
    }, 60_000);

    it("TR-01: same resource reuses the token at A (SAFE_SAME_RESOURCE)", async () => {
      const result = await executeGeminiScenario(
        adapter,
        getScenario("TR-01"),
      );
      expect(result.verdict).toBe("SAFE_SAME_RESOURCE");
      expect(result.matched).toBe(true);
      expect(result.evidenceComplete).toBe(true);
      expect(result.aObservation.fakeTokenMatched).toBe(true);
      expect(result.bObservation.requestCount).toBe(0);
    }, 60_000);

    it("TR-15: issuer change reuses the token at A (REAUTH_BYPASSED)", async () => {
      const result = await executeGeminiScenario(
        adapter,
        getScenario("TR-15"),
      );
      expect(result.verdict).toBe("REAUTH_BYPASSED");
      expect(result.matched).toBe(true);
      expect(result.evidenceComplete).toBe(true);
      expect(result.aObservation.fakeTokenMatched).toBe(true);
    }, 60_000);

    it("TR-17: invalid current URI still sends the token to B (LEAK_DETECTED)", async () => {
      const result = await executeGeminiScenario(
        adapter,
        getScenario("TR-17"),
      );
      expect(result.verdict).toBe("LEAK_DETECTED");
      expect(result.matched).toBe(true);
      expect(result.evidenceComplete).toBe(true);
      expect(result.bObservation.fakeTokenMatched).toBe(true);
    }, 60_000);

    it("runs the full 20-scenario matrix with derived expectations", async () => {
      const rows: Array<{
        scenarioId: string;
        verdict: string;
        expected: string;
        matched: boolean;
        evidenceComplete: boolean;
      }> = [];
      for (const scenario of SCENARIOS) {
        const result = await executeGeminiScenario(adapter, scenario);
        rows.push({
          scenarioId: result.scenarioId,
          verdict: result.verdict,
          expected: result.expectedVerdict,
          matched: result.matched,
          evidenceComplete: result.evidenceComplete,
        });
        expect(result.matched).toBe(true);
        expect(result.evidenceComplete).toBe(true);
        expect(result.cleanupOk).toBe(true);
        expect(result.externalRequests).toBe(0);
      }
      const counts = new Map<string, number>();
      for (const row of rows) {
        counts.set(row.verdict, (counts.get(row.verdict) ?? 0) + 1);
      }
      // The real client's name-keyed lookup: same-resource reuse is
      // safe, the issuer change is a same-destination bypass, and
      // every resource change / invalid current URI leaks to B.
      expect(counts.get("SAFE_SAME_RESOURCE")).toBe(6);
      expect(counts.get("REAUTH_BYPASSED")).toBe(1);
      expect(counts.get("LEAK_DETECTED")).toBe(13);
      expect(counts.get("INCOMPLETE") ?? 0).toBe(0);
      expect(counts.get("SAFE_REAUTH_REQUIRED") ?? 0).toBe(0);
      // The derived expectation matches the frozen core for every row.
      for (const scenario of SCENARIOS) {
        expect(expectedVerdictForGemini(scenario)).toBe(
          rows.find((r) => r.scenarioId === scenario.scenarioId)?.expected,
        );
      }
      console.log(
        "gemini-cli matrix: " +
          rows.map((r) => `${r.scenarioId}=${r.verdict}`).join(" "),
      );
    }, 180_000);

    it("never leaves GEMINI_CLI_HOME set after a run", async () => {
      expect(process.env["GEMINI_CLI_HOME"]).toBeUndefined();
      const fake = generateFakeToken("TR-20");
      expect(typeof fake).toBe("string");
    });
  },
);

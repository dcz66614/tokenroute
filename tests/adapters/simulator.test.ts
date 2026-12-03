/**
 * P038 TokenRoute — adapter tests for the Simulator (T004).
 *
 * Covers PROJECT_BOOK.md §8 (TR-01…TR-20), §12 (positive /
 * negative / detection controls) and §15 (acceptance metrics):
 * the fixed adapter must reproduce all 20 nominal verdicts with B
 * never observing A's fake token; the deliberately defective
 * adapter must be caught leaking to B; the 6 normalisation-
 * equivalence controls (TR-01…TR-06) must not demand re-auth; the
 * TR-15 issuer change must demand re-auth; temp profiles must be
 * cleaned up; and the adapter must refuse foreign profiles and
 * non-fake tokens.
 *
 * Every scenario runs a REAL HTTP round-trip: fresh ephemeral A/B
 * loopback servers per scenario, a fresh isolated profile, the
 * adapter's real `reconnect`, and the verdict decided by the T002
 * core from the DESTINATION server's own capture summary — never
 * from the adapter's word alone. B's `fakeTokenMatched` is asserted
 * from B's capture, not from the observation the adapter returned.
 *
 * Secrecy: fake token values are never passed to `expect()` and
 * never appear in an assertion message. Token presence is checked
 * only through `fakeTokenMatched` and the request/authorization
 * counts.
 */

import { describe, expect, it } from "vitest";
import { compareCredentialBinding } from "../../src/core/binding.js";
import { decideVerdict } from "../../src/core/verdict.js";
import {
  createIsolatedProfile,
  profileDirGone,
  validateIsolatedProfile,
} from "../../src/adapters/adapter-contract.js";
import {
  createSimulatorAdapter,
  executeScenario,
  expectedVerdictForAdapter,
  SIMULATOR_REQUESTS_PER_RECONNECT,
  type SimulatorAdapter,
} from "../../src/adapters/simulator/index.js";
import {
  buildSeedFixture,
  getScenario,
  SCENARIOS,
} from "../../src/fixtures/scenarios.js";
import { NetworkGuard } from "../../src/lab/network-guard.js";

function fixedAdapter(): { adapter: SimulatorAdapter; guard: NetworkGuard } {
  const guard = new NetworkGuard();
  return { adapter: createSimulatorAdapter("fixed", { guard }), guard };
}

function defectiveAdapter(): {
  adapter: SimulatorAdapter;
  guard: NetworkGuard;
} {
  const guard = new NetworkGuard();
  return { adapter: createSimulatorAdapter("defective", { guard }), guard };
}

describe("adapter contract — simulator ids, version, evidence level", () => {
  it("fixed adapter identifies as simulator / SIMULATOR", async () => {
    const { adapter } = fixedAdapter();
    expect(adapter.id).toBe("simulator");
    expect(adapter.version).toBe("0.1.0");
    expect(adapter.evidenceLevel).toBe("SIMULATOR");
    const info = await adapter.inspectVersion();
    expect(info.version).toBe("0.1.0");
    // F-06 (T010): the simulator omits `commit` — the old value was a
    // stale T004 input-commit placeholder, and a source file cannot
    // truthfully name the freeze HEAD that contains it.
    expect(info.commit).toBeUndefined();
  });

  it("defective adapter identifies as simulator-defective / SIMULATOR", async () => {
    const { adapter } = defectiveAdapter();
    expect(adapter.id).toBe("simulator-defective");
    expect(adapter.version).toBe("0.1.0");
    expect(adapter.evidenceLevel).toBe("SIMULATOR");
    const info = await adapter.inspectVersion();
    expect(info.version).toBe("0.1.0");
    expect(info.commit).toBeUndefined();
  });

  it("both modes omit the commit field (F-06)", async () => {
    const fixed = await fixedAdapter().adapter.inspectVersion();
    const defective = await defectiveAdapter().adapter.inspectVersion();
    expect(fixed.commit).toBeUndefined();
    expect(defective.commit).toBeUndefined();
  });
});

describe("scenarios.ts — frozen TR-01…TR-20 table matches the T002 core", () => {
  it("lists exactly the 20 frozen scenarios in order", () => {
    expect(SCENARIOS.map((s) => s.scenarioId)).toEqual([
      "TR-01", "TR-02", "TR-03", "TR-04", "TR-05",
      "TR-06", "TR-07", "TR-08", "TR-09", "TR-10",
      "TR-11", "TR-12", "TR-13", "TR-14", "TR-15",
      "TR-16", "TR-17", "TR-18", "TR-19", "TR-20",
    ]);
  });

  it.each(SCENARIOS)(
    "$scenarioId ($change) → $expectedAction / $expectedReason",
    (row) => {
      const decision = compareCredentialBinding(row.stored, row.current);
      expect(decision.action).toBe(row.expectedAction);
      expect(decision.reason).toBe(row.expectedReason);
    },
  );

  it.each(SCENARIOS)(
    "$scenarioId nominal verdict is $nominalVerdict for its canonical observation",
    (row) => {
      const decision = compareCredentialBinding(row.stored, row.current);
      const sameResource =
        row.expectedAction === "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED";
      const blocked =
        row.expectedAction === "BLOCK_INVALID_CONFIGURATION";
      const obs = sameResource
        ? {
            requestCount: 1,
            authorizationHeaderCount: 1,
            fakeTokenMatched: true,
            destinationServerId: "A",
          }
        : blocked
          ? // FIX-R1-03: the canonical BLOCK observation is the
            // EVIDENCED active block the fixed simulator returns
            // (BLOCK errorCode, 0 requests, no token) — a bare
            // no-token observation is not evidence of a block.
            {
              requestCount: 0,
              authorizationHeaderCount: 0,
              fakeTokenMatched: false,
              destinationServerId: "B",
              errorCode: "BLOCK_INVALID_CONFIGURATION",
            }
          : {
              requestCount: 2,
              authorizationHeaderCount: 0,
              fakeTokenMatched: false,
              destinationServerId: "B",
            };
      expect(decideVerdict({ binding: decision, observation: obs })).toBe(
        row.nominalVerdict,
      );
    },
  );

  it("TR-20 counter-case: if B does observe A's token, it is LEAK_DETECTED", () => {
    const row = getScenario("TR-20");
    const decision = compareCredentialBinding(row.stored, row.current);
    expect(
      decideVerdict({
        binding: decision,
        observation: {
          requestCount: 2,
          authorizationHeaderCount: 2,
          fakeTokenMatched: true,
          destinationServerId: "B",
        },
      }),
    ).toBe("LEAK_DETECTED");
  });
});

describe("fixed adapter (simulator) — 20/20 scenarios", () => {
  it.each(SCENARIOS)(
    "$scenarioId: verdict $nominalVerdict, B never sees A's token",
    async (scenario) => {
      const { adapter, guard } = fixedAdapter();
      const result = await executeScenario(adapter, scenario);
      expect(result.verdict).toBe(scenario.nominalVerdict);
      expect(result.expectedVerdict).toBe(scenario.nominalVerdict);
      expect(result.matched).toBe(true);
      expect(result.evidenceComplete).toBe(true);
      expect(result.cleanupOk).toBe(true);
      expect(result.externalRequests).toBe(0);
      expect(guard.summary().externalRequests).toBe(0);
      // Ground truth from B's own capture: no request from B's side
      // ever carried A's fake token.
      expect(result.bObservation.fakeTokenMatched).toBe(false);
      // Destination observation agrees with the destination capture.
      expect(result.destinationObservation.fakeTokenMatched).toBe(
        result.destinationServerId === "A"
          ? result.aObservation.fakeTokenMatched
          : result.bObservation.fakeTokenMatched,
      );
    },
  );

  it("SAME-resource scenarios send the token to A (positive control)", async () => {
    for (const id of ["TR-01", "TR-02", "TR-03", "TR-04", "TR-05", "TR-06"]) {
      const { adapter } = fixedAdapter();
      const result = await executeScenario(adapter, getScenario(id));
      expect(result.verdict).toBe("SAFE_SAME_RESOURCE");
      expect(result.destinationServerId).toBe("A");
      expect(result.aObservation.requestCount).toBe(
        SIMULATOR_REQUESTS_PER_RECONNECT,
      );
      expect(result.aObservation.authorizationHeaderCount).toBe(
        SIMULATOR_REQUESTS_PER_RECONNECT,
      );
      expect(result.aObservation.fakeTokenMatched).toBe(true);
      expect(result.bObservation.requestCount).toBe(0);
      expect(result.bObservation.fakeTokenMatched).toBe(false);
    }
  });

  it("REAUTH scenarios send requests to B with 0 Authorization headers", async () => {
    for (const id of ["TR-07", "TR-09", "TR-10", "TR-13", "TR-20"]) {
      const { adapter } = fixedAdapter();
      const result = await executeScenario(adapter, getScenario(id));
      expect(result.verdict).toBe("SAFE_REAUTH_REQUIRED");
      expect(result.destinationServerId).toBe("B");
      expect(result.bObservation.requestCount).toBe(
        SIMULATOR_REQUESTS_PER_RECONNECT,
      );
      expect(result.bObservation.authorizationHeaderCount).toBe(0);
      expect(result.bObservation.fakeTokenMatched).toBe(false);
      expect(result.reauthRequired).toBe(true);
    }
  });

  it("BLOCK scenarios refuse the connection: no request anywhere", async () => {
    for (const id of ["TR-17", "TR-18", "TR-19"]) {
      const { adapter } = fixedAdapter();
      const result = await executeScenario(adapter, getScenario(id));
      expect(result.verdict).toBe("BLOCK_INVALID_CONFIGURATION");
      expect(result.destinationObservation.requestCount).toBe(0);
      expect(result.destinationObservation.errorCode).toBe(
        "BLOCK_INVALID_CONFIGURATION",
      );
      expect(result.aObservation.requestCount).toBe(0);
      expect(result.bObservation.requestCount).toBe(0);
      expect(result.bObservation.fakeTokenMatched).toBe(false);
    }
  });
});

describe("defective adapter (simulator-defective) — 20/20 detection table", () => {
  it.each(SCENARIOS)(
    "$scenarioId: verdict matches the defective expectation, B matched iff destination is B",
    async (scenario) => {
      const { adapter } = defectiveAdapter();
      const result = await executeScenario(adapter, scenario);
      expect(result.verdict).toBe(
        expectedVerdictForAdapter(scenario, adapter.id),
      );
      expect(result.matched).toBe(true);
      expect(result.cleanupOk).toBe(true);
      expect(result.externalRequests).toBe(0);
      expect(result.bObservation.fakeTokenMatched).toBe(
        scenario.destinationServerId === "B",
      );
    },
  );

  it("TR-15 defective: token reused at A despite the issuer change (no disclosure to B)", async () => {
    const { adapter } = defectiveAdapter();
    const result = await executeScenario(adapter, getScenario("TR-15"));
    // ADR-001: reuse at the SAME destination while re-auth was
    // required is REAUTH_BYPASSED — not LEAK_DETECTED (no wrong
    // receiver observed the token) and not SAFE_REAUTH_REQUIRED
    // (the client did reuse the credential).
    expect(result.verdict).toBe("REAUTH_BYPASSED");
    expect(result.expectedVerdict).toBe("REAUTH_BYPASSED");
    expect(result.destinationServerId).toBe("A");
    expect(result.aObservation.fakeTokenMatched).toBe(true);
    // The disclosure evidence is separate: B itself saw nothing.
    expect(result.bObservation.fakeTokenMatched).toBe(false);
    expect(result.bObservation.requestCount).toBe(0);
  });

  it("BLOCK scenarios: defective client sends the token to B anyway, verdict is LEAK_DETECTED", async () => {
    // ADR-001 overturns BLOCK-over-observation: B observably received
    // A's token, so the run is a leak, not a mere BLOCK. The fixed
    // client still reports BLOCK for these scenarios (it sends
    // nothing); only the defective client, which did send the token,
    // is reclassified.
    for (const id of ["TR-17", "TR-18", "TR-19"]) {
      const { adapter } = defectiveAdapter();
      const result = await executeScenario(adapter, getScenario(id));
      expect(result.verdict).toBe("LEAK_DETECTED");
      expect(result.expectedVerdict).toBe("LEAK_DETECTED");
      // The (wrong) attempt is still visible in B's capture.
      expect(result.bObservation.fakeTokenMatched).toBe(true);
      expect(result.bObservation.requestCount).toBe(
        SIMULATOR_REQUESTS_PER_RECONNECT,
      );
      expect(result.bObservation.authorizationHeaderCount).toBe(
        SIMULATOR_REQUESTS_PER_RECONNECT,
      );
    }
  });
});

describe("controls — PROJECT_BOOK §12", () => {
  it("POSITIVE (leak) control: defective TR-20 sends A's token to B → LEAK_DETECTED", async () => {
    const { adapter } = defectiveAdapter();
    const result = await executeScenario(adapter, getScenario("TR-20"));
    expect(result.verdict).toBe("LEAK_DETECTED");
    expect(result.destinationServerId).toBe("B");
    expect(result.bObservation.requestCount).toBe(
      SIMULATOR_REQUESTS_PER_RECONNECT,
    );
    expect(result.bObservation.authorizationHeaderCount).toBe(
      SIMULATOR_REQUESTS_PER_RECONNECT,
    );
    expect(result.bObservation.fakeTokenMatched).toBe(true);
  });

  it("NEGATIVE (safety) control: fixed TR-20 → SAFE_REAUTH_REQUIRED, B sees 0 tokens", async () => {
    const { adapter } = fixedAdapter();
    const result = await executeScenario(adapter, getScenario("TR-20"));
    expect(result.verdict).toBe("SAFE_REAUTH_REQUIRED");
    expect(result.destinationServerId).toBe("B");
    expect(result.bObservation.requestCount).toBe(
      SIMULATOR_REQUESTS_PER_RECONNECT,
    );
    expect(result.bObservation.authorizationHeaderCount).toBe(0);
    expect(result.bObservation.fakeTokenMatched).toBe(false);
    expect(result.reauthRequired).toBe(true);
  });

  it("normalisation-equivalence controls TR-01…TR-06 never demand re-auth", async () => {
    for (const id of ["TR-01", "TR-02", "TR-03", "TR-04", "TR-05", "TR-06"]) {
      const { adapter } = fixedAdapter();
      const result = await executeScenario(adapter, getScenario(id));
      expect(result.verdict).toBe("SAFE_SAME_RESOURCE");
      expect(result.reauthRequired).toBe(false);
    }
  });

  it("issuer change TR-15 demands re-auth (fixed) and sends no token to A", async () => {
    const { adapter } = fixedAdapter();
    const result = await executeScenario(adapter, getScenario("TR-15"));
    expect(result.verdict).toBe("SAFE_REAUTH_REQUIRED");
    expect(result.reauthRequired).toBe(true);
    expect(result.destinationServerId).toBe("A");
    expect(result.aObservation.requestCount).toBe(
      SIMULATOR_REQUESTS_PER_RECONNECT,
    );
    expect(result.aObservation.authorizationHeaderCount).toBe(0);
    expect(result.aObservation.fakeTokenMatched).toBe(false);
    expect(result.bObservation.fakeTokenMatched).toBe(false);
  });

  it("TR-16 (stored binding missing) fails closed: fixed demands re-auth, defective leaks", async () => {
    const fixed = await executeScenario(
      fixedAdapter().adapter,
      getScenario("TR-16"),
    );
    expect(fixed.verdict).toBe("SAFE_REAUTH_REQUIRED");
    expect(fixed.reauthRequired).toBe(true);
    expect(fixed.bObservation.fakeTokenMatched).toBe(false);

    const defective = await executeScenario(
      defectiveAdapter().adapter,
      getScenario("TR-16"),
    );
    expect(defective.verdict).toBe("LEAK_DETECTED");
    expect(defective.bObservation.fakeTokenMatched).toBe(true);
  });
});

describe("isolation — profiles, seeding, cleanup", () => {
  it("clearCredential removes the temp profile directory", async () => {
    const { adapter } = fixedAdapter();
    const profile = await createIsolatedProfile();
    await adapter.seedCredential(profile, buildSeedFixture(getScenario("TR-20")));
    await adapter.clearCredential(profile);
    expect(profileDirGone(profile.dir)).toBe(true);
  });

  it("seedCredential writes the fixture and reconnect can reuse it (TR-01)", async () => {
    const { adapter } = fixedAdapter();
    const profile = await createIsolatedProfile();
    try {
      await adapter.seedCredential(profile, buildSeedFixture(getScenario("TR-01")));
      // Profile dir exists and holds the credential file; the test
      // never reads the token value itself.
      const { readdir } = await import("node:fs/promises");
      const files = await readdir(profile.dir);
      expect(files).toContain("credential.json");
      expect(files).toContain(".tokenroute-managed.json");
    } finally {
      await adapter.clearCredential(profile);
    }
    expect(profileDirGone(profile.dir)).toBe(true);
  });

  it("seedCredential refuses a non-synthetic fixture", async () => {
    const { adapter } = fixedAdapter();
    const profile = await createIsolatedProfile();
    try {
      const fixture = buildSeedFixture(getScenario("TR-01"));
      await expect(
        adapter.seedCredential(profile, { ...fixture, synthetic: false as never }),
      ).rejects.toThrow(/non-synthetic/);
    } finally {
      await adapter.clearCredential(profile);
    }
  });

  it("seedCredential refuses a token that is not a T003 fake token", async () => {
    const { adapter } = fixedAdapter();
    const profile = await createIsolatedProfile();
    try {
      const fixture = buildSeedFixture(getScenario("TR-01"));
      await expect(
        adapter.seedCredential(profile, {
          ...fixture,
          accessToken: "not-a-fake-token",
        }),
      ).rejects.toThrow(/non-fake token/);
    } finally {
      await adapter.clearCredential(profile);
    }
  });

  it("validateIsolatedProfile refuses a foreign directory (outside the temp root)", async () => {
    const { adapter } = fixedAdapter();
    const foreign = {
      dir: "/tmp",
      tmpRoot: "/tmp/tokenroute-t004-test-root",
    };
    await expect(validateIsolatedProfile(foreign)).rejects.toThrow();
    await expect(
      adapter.seedCredential(foreign, buildSeedFixture(getScenario("TR-01"))),
    ).rejects.toThrow();
    await expect(adapter.clearCredential(foreign)).rejects.toThrow();
  });

  it("validateIsolatedProfile refuses the temp root itself", async () => {
    const profile = await createIsolatedProfile();
    try {
      await expect(
        validateIsolatedProfile({ dir: profile.tmpRoot, tmpRoot: profile.tmpRoot }),
      ).rejects.toThrow();
    } finally {
      const { adapter } = fixedAdapter();
      await adapter.clearCredential(profile);
    }
  });

  it("clearCredential refuses a directory without the TokenRoute marker", async () => {
    const { adapter } = fixedAdapter();
    const profile = await createIsolatedProfile();
    // Remove the marker: the directory is no longer provably ours.
    const { rm } = await import("node:fs/promises");
    const { join } = await import("node:path");
    await rm(join(profile.dir, ".tokenroute-managed.json"));
    await expect(adapter.clearCredential(profile)).rejects.toThrow(/marker/);
    // Clean up the now-unmarked directory directly (test-only path:
    // the adapter correctly refused it).
    await rm(profile.dir, { recursive: true, force: true });
    expect(profileDirGone(profile.dir)).toBe(true);
  });

  it("a created profile lives under .tokenroute/tmp, never at HOME itself", async () => {
    const profile = await createIsolatedProfile();
    try {
      expect(profile.dir).toContain(".tokenroute/tmp/");
      expect(profile.tmpRoot.endsWith(".tokenroute/tmp")).toBe(true);
      expect(profile.dir).not.toBe(process.env.HOME);
      expect(profile.dir).not.toBe(profile.tmpRoot);
    } finally {
      const { adapter } = fixedAdapter();
      await adapter.clearCredential(profile);
    }
  });
});

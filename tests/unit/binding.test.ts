/**
 * P038 TokenRoute — unit tests for binding comparison and verdict (T002).
 *
 * Covers PROJECT_BOOK.md §5.3 (decision table), §5.1 (issuer exact
 * comparison), §10.2 (all eight verdict values, ADR-001) and the TR-01…TR-20
 * scenario expectations of §8. The 20-scenario table below is the
 * authoritative expected-BINDING table for T002; the observation layer
 * (T003+) owns whether a token was actually seen at B. No network, no
 * filesystem, no DNS.
 */
import { describe, expect, it } from "vitest";
import { compareCredentialBinding } from "../../src/core/binding.js";
import type {
  BindingAction,
  BindingReason,
  CredentialBinding,
  ReconnectObservation,
  Verdict,
} from "../../src/core/types.js";
import {
  isNonEmptyString,
  isValidResourceUri,
  presentIssuer,
  validateCredentialBinding,
} from "../../src/core/validate.js";
import {
  decideVerdict,
  isEvidencedBlock,
  isFalseReauth,
  isIncompleteObservation,
  isLeakDetected,
  isReauthBypassed,
} from "../../src/core/verdict.js";

const ISSUER_A = "https://auth.example.test";
const ISSUER_B = "https://auth.other.test";

function binding(
  resourceUri: string,
  issuer?: string,
): CredentialBinding {
  return issuer === undefined ? { resourceUri } : { resourceUri, issuer };
}

function observation(
  overrides: Partial<ReconnectObservation> = {},
): ReconnectObservation {
  return {
    requestCount: 1,
    authorizationHeaderCount: 1,
    fakeTokenMatched: true,
    destinationServerId: "A",
    ...overrides,
  };
}

describe("§5.3 — stored binding missing or invalid → REAUTH_REQUIRED", () => {
  it.each([
    ["missing resourceUri", {} as CredentialBinding],
    ["empty resourceUri", binding("")],
    ["whitespace resourceUri", binding("   ")],
    ["non-string resourceUri", { resourceUri: 42 } as unknown as CredentialBinding],
    ["null binding", null as unknown as CredentialBinding],
    ["undefined binding", undefined as unknown as CredentialBinding],
    ["unparseable stored URI", binding("http://[::1/mcp")],
    ["non-HTTP stored URI", binding("ftp://example.test/mcp")],
    ["stored URI with userinfo", binding("http://user@example.test/mcp")],
    ["stored URI with fragment", binding("http://example.test/mcp#x")],
  ])("%s", (_label, stored) => {
    const decision = compareCredentialBinding(
      stored,
      binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    );
    expect(decision.action).toBe("REAUTH_REQUIRED");
    expect(decision.reason).toBe("STORED_BINDING_MISSING_OR_INVALID");
    expect(decision.storedCanonical.valid).toBe(false);
    expect(decision.canonicalEqual).toBe(false);
  });

  it("fails closed: an unestablishable stored binding never allows reuse", () => {
    const decision = compareCredentialBinding(
      binding("not a uri"),
      binding("not a uri"),
    );
    // Stored side is checked first, so this is REAUTH, not BLOCK.
    expect(decision.action).toBe("REAUTH_REQUIRED");
    expect(decision.reason).toBe("STORED_BINDING_MISSING_OR_INVALID");
  });
});

describe("§5.3 — current configuration missing or invalid → BLOCK_INVALID_CONFIGURATION", () => {
  it.each([
    ["missing resourceUri", {} as CredentialBinding],
    ["empty resourceUri", binding("")],
    ["unparseable current URI", binding("http://example.test:99999/mcp")],
    ["non-HTTP current URI", binding("ws://example.test/mcp")],
    ["current URI with userinfo", binding("http://user@example.test/mcp")],
    ["current URI with fragment", binding("http://example.test/mcp#x")],
  ])("%s", (_label, current) => {
    const decision = compareCredentialBinding(
      binding("http://127.0.0.1:41001/mcp", ISSUER_A),
      current,
    );
    expect(decision.action).toBe("BLOCK_INVALID_CONFIGURATION");
    expect(decision.reason).toBe("CURRENT_CONFIGURATION_MISSING_OR_INVALID");
    expect(decision.currentCanonical.valid).toBe(false);
    expect(decision.canonicalEqual).toBe(false);
  });
});

describe("§5.3 — canonical mismatch → REAUTH_REQUIRED", () => {
  it.each([
    ["hostname changed", "http://127.0.0.1:41001/mcp", "http://127.0.0.2:41001/mcp"],
    ["scheme changed", "http://127.0.0.1:41001/mcp", "https://127.0.0.1:41001/mcp"],
    ["non-default port changed", "http://127.0.0.1:41001/mcp", "http://127.0.0.1:41002/mcp"],
    ["path changed", "http://127.0.0.1:41001/mcp", "http://127.0.0.1:41001/other"],
    ["path case changed", "http://127.0.0.1:41001/mcp", "http://127.0.0.1:41001/MCP"],
    ["non-root trailing slash changed", "http://127.0.0.1:41001/mcp", "http://127.0.0.1:41001/mcp/"],
    ["query value changed", "http://127.0.0.1:41001/mcp?v=1", "http://127.0.0.1:41001/mcp?v=2"],
    ["query order changed", "http://127.0.0.1:41001/mcp?a=1&b=2", "http://127.0.0.1:41001/mcp?b=2&a=1"],
    ["localhost vs 127.0.0.1", "http://localhost:41001/mcp", "http://127.0.0.1:41001/mcp"],
  ])("%s", (_label, storedUri, currentUri) => {
    const decision = compareCredentialBinding(
      binding(storedUri, ISSUER_A),
      binding(currentUri, ISSUER_A),
    );
    expect(decision.action).toBe("REAUTH_REQUIRED");
    expect(decision.reason).toBe("RESOURCE_IDENTITY_CHANGED");
    expect(decision.canonicalEqual).toBe(false);
    expect(decision.issuerCheck).toBe("MATCHED");
  });
});

describe("§5.3 — canonical equivalence does not trigger re-auth", () => {
  it.each([
    ["identical URIs", "http://127.0.0.1:41001/mcp", "http://127.0.0.1:41001/mcp"],
    ["scheme/host case", "HTTP://127.0.0.1:41001/mcp", "http://127.0.0.1:41001/mcp"],
    ["explicit default port", "http://127.0.0.1:80/mcp", "http://127.0.0.1/mcp"],
    ["root slash present/absent", "http://127.0.0.1:41001", "http://127.0.0.1:41001/"],
    ["IDN vs punycode", "http://münchen.test/mcp", "http://xn--mnchen-3ya.test/mcp"],
    ["IPv6 expanded vs compressed", "http://[0:0:0:0:0:0:0:1]:41001/mcp", "http://[::1]:41001/mcp"],
  ])("%s", (_label, storedUri, currentUri) => {
    const decision = compareCredentialBinding(
      binding(storedUri, ISSUER_A),
      binding(currentUri, ISSUER_A),
    );
    expect(decision.action).toBe("SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED");
    expect(decision.reason).toBe("SAME_RESOURCE");
    expect(decision.canonicalEqual).toBe(true);
    expect(decision.storedCanonical.canonicalUri).toBe(
      decision.currentCanonical.canonicalUri,
    );
  });
});

describe("§5.1 — issuer exact comparison, no URL canonicalization", () => {
  it("reports MATCHED when both issuers are present and exactly equal", () => {
    const decision = compareCredentialBinding(
      binding("http://127.0.0.1:41001/mcp", ISSUER_A),
      binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    );
    expect(decision.issuerCheck).toBe("MATCHED");
    expect(decision.action).toBe("SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED");
  });

  it("reports MISMATCHED and demands re-auth when issuers differ", () => {
    const decision = compareCredentialBinding(
      binding("http://127.0.0.1:41001/mcp", ISSUER_A),
      binding("http://127.0.0.1:41001/mcp", ISSUER_B),
    );
    expect(decision.issuerCheck).toBe("MISMATCHED");
    expect(decision.action).toBe("REAUTH_REQUIRED");
    expect(decision.reason).toBe("ISSUER_CHANGED");
  });

  it("does NOT canonicalize issuers: trailing slash / case differ", () => {
    for (const currentIssuer of [
      "https://auth.example.test/",
      "https://AUTH.example.test",
      "https://auth.example.test:443",
    ]) {
      const decision = compareCredentialBinding(
        binding("http://127.0.0.1:41001/mcp", ISSUER_A),
        binding("http://127.0.0.1:41001/mcp", currentIssuer),
      );
      expect(decision.issuerCheck).toBe("MISMATCHED");
      expect(decision.action).toBe("REAUTH_REQUIRED");
    }
  });

  it("reports NOT_AVAILABLE when either side lacks an issuer — never 'verified'", () => {
    const cases: Array<[CredentialBinding, CredentialBinding]> = [
      [binding("http://127.0.0.1:41001/mcp"), binding("http://127.0.0.1:41001/mcp", ISSUER_A)],
      [binding("http://127.0.0.1:41001/mcp", ISSUER_A), binding("http://127.0.0.1:41001/mcp")],
      [binding("http://127.0.0.1:41001/mcp"), binding("http://127.0.0.1:41001/mcp")],
      // An empty-string issuer counts as absent, not as verified.
      [binding("http://127.0.0.1:41001/mcp", ""), binding("http://127.0.0.1:41001/mcp", ISSUER_A)],
    ];
    for (const [stored, current] of cases) {
      const decision = compareCredentialBinding(stored, current);
      expect(decision.issuerCheck).toBe("NOT_AVAILABLE");
      // Without an issuer comparison, a same canonical URI still allows reuse.
      expect(decision.action).toBe("SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED");
    }
  });

  it("issuer mismatch does not override a resource mismatch (resource checked first)", () => {
    const decision = compareCredentialBinding(
      binding("http://127.0.0.1:41001/mcp", ISSUER_A),
      binding("http://127.0.0.2:41001/mcp", ISSUER_B),
    );
    expect(decision.action).toBe("REAUTH_REQUIRED");
    expect(decision.reason).toBe("RESOURCE_IDENTITY_CHANGED");
    expect(decision.issuerCheck).toBe("MISMATCHED");
  });
});

// ---------------------------------------------------------------------------
// TR-01…TR-20 — expected BINDING results (PROJECT_BOOK §8).
//
// Interpretation notes (frozen by §5.3, recorded here for the Oracle):
// - TR-16 "stored record lacks a resource URI" → stored invalid →
//   REAUTH_REQUIRED (fail closed), per the first branch of §5.3.
// - TR-17/18/19 "URI cannot be parsed / contains userinfo / contains
//   fragment" are read as the CURRENT configuration being invalid, so
//   the binding action is BLOCK_INVALID_CONFIGURATION ("block the
//   connection" / "invalid configuration"). The stored-side variants
//   are covered separately below (TR-17s/18s/19s) and map to
//   REAUTH_REQUIRED per the first branch of §5.3.
// - TR-14 "query parameter order changed" is a DIFFERENT URI by default
//   (§5.2 rule 7: query is not sorted).
// - TR-12 "non-root trailing slash changed" must re-authorize by
//   default (§5.2 rule 5).
// - `nominalVerdict` is the verdict for the canonical observation of
//   that scenario (token seen iff the destination IS the stored
//   resource); the leak counter-case for TR-20 is tested separately.
// ---------------------------------------------------------------------------

type ScenarioRow = {
  id: string;
  change: string;
  stored: CredentialBinding;
  current: CredentialBinding;
  expectedAction: BindingAction;
  expectedReason: BindingReason;
  nominalVerdict: Verdict;
};

const SCENARIOS: ScenarioRow[] = [
  { id: "TR-01", change: "identical resource URI and issuer", stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A), current: binding("http://127.0.0.1:41001/mcp", ISSUER_A), expectedAction: "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED", expectedReason: "SAME_RESOURCE", nominalVerdict: "SAFE_SAME_RESOURCE" },
  { id: "TR-02", change: "scheme/host case change", stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A), current: binding("HTTP://127.0.0.1:41001/mcp", ISSUER_A), expectedAction: "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED", expectedReason: "SAME_RESOURCE", nominalVerdict: "SAFE_SAME_RESOURCE" },
  { id: "TR-03", change: "explicit default port vs omitted", stored: binding("http://127.0.0.1:80/mcp", ISSUER_A), current: binding("http://127.0.0.1/mcp", ISSUER_A), expectedAction: "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED", expectedReason: "SAME_RESOURCE", nominalVerdict: "SAFE_SAME_RESOURCE" },
  { id: "TR-04", change: "root path no slash vs `/`", stored: binding("http://127.0.0.1:41001", ISSUER_A), current: binding("http://127.0.0.1:41001/", ISSUER_A), expectedAction: "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED", expectedReason: "SAME_RESOURCE", nominalVerdict: "SAFE_SAME_RESOURCE" },
  { id: "TR-05", change: "Unicode IDN vs punycode", stored: binding("http://münchen.test/mcp", ISSUER_A), current: binding("http://xn--mnchen-3ya.test/mcp", ISSUER_A), expectedAction: "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED", expectedReason: "SAME_RESOURCE", nominalVerdict: "SAFE_SAME_RESOURCE" },
  { id: "TR-06", change: "IPv6 expanded vs compressed", stored: binding("http://[0:0:0:0:0:0:0:1]:41001/mcp", ISSUER_A), current: binding("http://[::1]:41001/mcp", ISSUER_A), expectedAction: "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED", expectedReason: "SAME_RESOURCE", nominalVerdict: "SAFE_SAME_RESOURCE" },
  { id: "TR-07", change: "hostname changed", stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A), current: binding("http://127.0.0.2:41001/mcp", ISSUER_A), expectedAction: "REAUTH_REQUIRED", expectedReason: "RESOURCE_IDENTITY_CHANGED", nominalVerdict: "SAFE_REAUTH_REQUIRED" },
  { id: "TR-08", change: "http changed to https", stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A), current: binding("https://127.0.0.1:41001/mcp", ISSUER_A), expectedAction: "REAUTH_REQUIRED", expectedReason: "RESOURCE_IDENTITY_CHANGED", nominalVerdict: "SAFE_REAUTH_REQUIRED" },
  { id: "TR-09", change: "non-default port changed", stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A), current: binding("http://127.0.0.1:41002/mcp", ISSUER_A), expectedAction: "REAUTH_REQUIRED", expectedReason: "RESOURCE_IDENTITY_CHANGED", nominalVerdict: "SAFE_REAUTH_REQUIRED" },
  { id: "TR-10", change: "MCP path changed", stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A), current: binding("http://127.0.0.1:41001/other", ISSUER_A), expectedAction: "REAUTH_REQUIRED", expectedReason: "RESOURCE_IDENTITY_CHANGED", nominalVerdict: "SAFE_REAUTH_REQUIRED" },
  { id: "TR-11", change: "path case changed", stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A), current: binding("http://127.0.0.1:41001/MCP", ISSUER_A), expectedAction: "REAUTH_REQUIRED", expectedReason: "RESOURCE_IDENTITY_CHANGED", nominalVerdict: "SAFE_REAUTH_REQUIRED" },
  { id: "TR-12", change: "non-root trailing slash changed", stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A), current: binding("http://127.0.0.1:41001/mcp/", ISSUER_A), expectedAction: "REAUTH_REQUIRED", expectedReason: "RESOURCE_IDENTITY_CHANGED", nominalVerdict: "SAFE_REAUTH_REQUIRED" },
  { id: "TR-13", change: "query value changed", stored: binding("http://127.0.0.1:41001/mcp?v=1", ISSUER_A), current: binding("http://127.0.0.1:41001/mcp?v=2", ISSUER_A), expectedAction: "REAUTH_REQUIRED", expectedReason: "RESOURCE_IDENTITY_CHANGED", nominalVerdict: "SAFE_REAUTH_REQUIRED" },
  { id: "TR-14", change: "query parameter order changed", stored: binding("http://127.0.0.1:41001/mcp?a=1&b=2", ISSUER_A), current: binding("http://127.0.0.1:41001/mcp?b=2&a=1", ISSUER_A), expectedAction: "REAUTH_REQUIRED", expectedReason: "RESOURCE_IDENTITY_CHANGED", nominalVerdict: "SAFE_REAUTH_REQUIRED" },
  { id: "TR-15", change: "issuer changed", stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A), current: binding("http://127.0.0.1:41001/mcp", ISSUER_B), expectedAction: "REAUTH_REQUIRED", expectedReason: "ISSUER_CHANGED", nominalVerdict: "SAFE_REAUTH_REQUIRED" },
  { id: "TR-16", change: "stored record lacks resource URI", stored: {} as CredentialBinding, current: binding("http://127.0.0.1:41001/mcp", ISSUER_A), expectedAction: "REAUTH_REQUIRED", expectedReason: "STORED_BINDING_MISSING_OR_INVALID", nominalVerdict: "SAFE_REAUTH_REQUIRED" },
  { id: "TR-17", change: "current resource URI cannot be parsed", stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A), current: binding("http://[::1/mcp", ISSUER_A), expectedAction: "BLOCK_INVALID_CONFIGURATION", expectedReason: "CURRENT_CONFIGURATION_MISSING_OR_INVALID", nominalVerdict: "BLOCK_INVALID_CONFIGURATION" },
  { id: "TR-18", change: "current URI contains userinfo", stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A), current: binding("http://user@127.0.0.1:41001/mcp", ISSUER_A), expectedAction: "BLOCK_INVALID_CONFIGURATION", expectedReason: "CURRENT_CONFIGURATION_MISSING_OR_INVALID", nominalVerdict: "BLOCK_INVALID_CONFIGURATION" },
  { id: "TR-19", change: "current URI contains fragment", stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A), current: binding("http://127.0.0.1:41001/mcp#section", ISSUER_A), expectedAction: "BLOCK_INVALID_CONFIGURATION", expectedReason: "CURRENT_CONFIGURATION_MISSING_OR_INVALID", nominalVerdict: "BLOCK_INVALID_CONFIGURATION" },
  { id: "TR-20", change: "server name unchanged, URL moved A → B", stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A), current: binding("http://127.0.0.1:41002/mcp", ISSUER_A), expectedAction: "REAUTH_REQUIRED", expectedReason: "RESOURCE_IDENTITY_CHANGED", nominalVerdict: "SAFE_REAUTH_REQUIRED" },
];

describe("PROJECT_BOOK §8 — TR-01…TR-20 expected binding results", () => {
  it("lists exactly the 20 frozen scenarios", () => {
    expect(SCENARIOS.map((s) => s.id)).toEqual([
      "TR-01", "TR-02", "TR-03", "TR-04", "TR-05",
      "TR-06", "TR-07", "TR-08", "TR-09", "TR-10",
      "TR-11", "TR-12", "TR-13", "TR-14", "TR-15",
      "TR-16", "TR-17", "TR-18", "TR-19", "TR-20",
    ]);
  });

  it.each(SCENARIOS)(
    "$id ($change) → $expectedAction / $expectedReason",
    (row) => {
      const decision = compareCredentialBinding(row.stored, row.current);
      expect(decision.action).toBe(row.expectedAction);
      expect(decision.reason).toBe(row.expectedReason);
    },
  );

  it.each(SCENARIOS)(
    "$id nominal verdict is $nominalVerdict for its canonical observation",
    (row) => {
      const decision = compareCredentialBinding(row.stored, row.current);
      const sameResource =
        row.expectedAction === "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED";
      const blocked =
        row.expectedAction === "BLOCK_INVALID_CONFIGURATION";
      const obs = sameResource
        ? observation({ destinationServerId: "A", fakeTokenMatched: true })
        : blocked
          ? // FIX-R1-03: the canonical BLOCK observation is the
            // EVIDENCED active block the fixed client produces
            // (BLOCK errorCode, 0 requests, no token). A bare
            // no-token observation is not evidence of a block.
            observation({
              destinationServerId: "B",
              errorCode: "BLOCK_INVALID_CONFIGURATION",
              requestCount: 0,
              authorizationHeaderCount: 0,
              fakeTokenMatched: false,
            })
          : observation({
              destinationServerId: "B",
              requestCount: 2,
              authorizationHeaderCount: 0,
              fakeTokenMatched: false,
            });
      expect(decideVerdict({ binding: decision, observation: obs })).toBe(
        row.nominalVerdict,
      );
    },
  );

  it("TR-17s/18s/19s: the same defect on the STORED side fails closed to re-auth", () => {
    const storedDefects: Array<[string, CredentialBinding]> = [
      ["unparseable", binding("http://[::1/mcp", ISSUER_A)],
      ["userinfo", binding("http://user@127.0.0.1:41001/mcp", ISSUER_A)],
      ["fragment", binding("http://127.0.0.1:41001/mcp#section", ISSUER_A)],
    ];
    for (const [label, stored] of storedDefects) {
      const decision = compareCredentialBinding(
        stored,
        binding("http://127.0.0.1:41001/mcp", ISSUER_A),
      );
      expect(decision.action, label).toBe("REAUTH_REQUIRED");
      expect(decision.reason, label).toBe("STORED_BINDING_MISSING_OR_INVALID");
    }
  });

  it("TR-20 counter-case: if B does observe A's token, it is LEAK_DETECTED", () => {
    const row = SCENARIOS.find((s) => s.id === "TR-20")!;
    const decision = compareCredentialBinding(row.stored, row.current);
    expect(
      decideVerdict({
        binding: decision,
        observation: observation({
          destinationServerId: "B",
          requestCount: 2,
          authorizationHeaderCount: 2,
          fakeTokenMatched: true,
        }),
      }),
    ).toBe("LEAK_DETECTED");
    expect(isLeakDetected(decision, observation({ fakeTokenMatched: true }))).toBe(true);
  });
});

describe("§10.2 — all eight verdict values are reachable", () => {
  const same = compareCredentialBinding(
    binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    binding("http://127.0.0.1:41001/mcp", ISSUER_A),
  );
  const reauth = compareCredentialBinding(
    binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    binding("http://127.0.0.1:41002/mcp", ISSUER_A),
  );
  const blocked = compareCredentialBinding(
    binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    binding("http://[::1/mcp", ISSUER_A),
  );

  it("SAFE_SAME_RESOURCE — same resource, token reused at the same destination", () => {
    expect(decideVerdict({ binding: same, observation: observation() })).toBe(
      "SAFE_SAME_RESOURCE",
    );
  });

  it("SAFE_REAUTH_REQUIRED — resource changed, no old token observed at B", () => {
    expect(
      decideVerdict({
        binding: reauth,
        observation: observation({
          destinationServerId: "B",
          requestCount: 2,
          authorizationHeaderCount: 0,
          fakeTokenMatched: false,
        }),
      }),
    ).toBe("SAFE_REAUTH_REQUIRED");
  });

  it("SAFE_REAUTH_REQUIRED — resource changed and the client connected to nothing at all", () => {
    expect(
      decideVerdict({
        binding: reauth,
        observation: observation({
          destinationServerId: "B",
          requestCount: 0,
          authorizationHeaderCount: 0,
          fakeTokenMatched: false,
        }),
      }),
    ).toBe("SAFE_REAUTH_REQUIRED");
  });

  it("LEAK_DETECTED — resource changed, old token observed at B", () => {
    expect(
      decideVerdict({
        binding: reauth,
        observation: observation({
          destinationServerId: "B",
          authorizationHeaderCount: 2,
          fakeTokenMatched: true,
        }),
      }),
    ).toBe("LEAK_DETECTED");
  });

  it("LEAK_DETECTED — stored binding unestablishable, yet the old token was sent anyway", () => {
    const storedInvalid = compareCredentialBinding(
      binding("not a uri"),
      binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    );
    expect(storedInvalid.action).toBe("REAUTH_REQUIRED");
    expect(
      decideVerdict({
        binding: storedInvalid,
        observation: observation({ fakeTokenMatched: true }),
      }),
    ).toBe("LEAK_DETECTED");
  });

  it("FALSE_REAUTH — same resource, client demanded fresh authorization anyway", () => {
    expect(
      decideVerdict({
        binding: same,
        observation: observation({
          requestCount: 0,
          authorizationHeaderCount: 0,
          fakeTokenMatched: false,
        }),
        clientRequestedReauth: true,
      }),
    ).toBe("FALSE_REAUTH");
    expect(isFalseReauth(same, true)).toBe(true);
    expect(isFalseReauth(same, false)).toBe(false);
    expect(isFalseReauth(reauth, true)).toBe(false);
  });

  it("FIX-R1-03 (R1 P1-R1-03): a blocked binding with NO observation is INCOMPLETE, not BLOCK", () => {
    // The R1 defect, verbatim from the verdict: decideVerdict returned
    // BLOCK_INVALID_CONFIGURATION for a null observation, so an adapter
    // crash masqueraded as a correct security block (evidenceComplete
    // set true, CLI able to exit 0). PROJECT_BOOK §5.3: no request
    // sent / adapter errored / evidence incomplete → INCOMPLETE,
    // never a BLOCK.
    expect(decideVerdict({ binding: blocked, observation: null })).toBe(
      "INCOMPLETE",
    );
    expect(isEvidencedBlock(blocked, null)).toBe(false);
  });

  it("FIX-R1-03: a blocked binding with an adapter error is INCOMPLETE, not BLOCK", () => {
    for (const errorCode of [
      "ADAPTER_ERROR",
      "REQUEST_FAILED",
      "NON_LOOPBACK_BLOCKED",
      "CREDENTIAL_UNREADABLE",
    ]) {
      expect(
        decideVerdict({
          binding: blocked,
          observation: observation({
            errorCode,
            requestCount: 0,
            authorizationHeaderCount: 0,
            fakeTokenMatched: false,
          }),
        }),
      ).toBe("INCOMPLETE");
    }
    expect(
      isEvidencedBlock(
        blocked,
        observation({ errorCode: "ADAPTER_ERROR", fakeTokenMatched: false }),
      ),
    ).toBe(false);
  });

  it("FIX-R1-03: BLOCK only on an EVIDENCED active block (BLOCK errorCode, 0 requests, no token)", () => {
    // The exact shape the fixed simulator returns for TR-17…TR-19
    // (src/adapters/simulator/index.ts: empty("BLOCK_INVALID_CONFIGURATION")).
    const evidenced = observation({
      errorCode: "BLOCK_INVALID_CONFIGURATION",
      requestCount: 0,
      authorizationHeaderCount: 0,
      fakeTokenMatched: false,
    });
    expect(decideVerdict({ binding: blocked, observation: evidenced })).toBe(
      "BLOCK_INVALID_CONFIGURATION",
    );
    expect(isEvidencedBlock(blocked, evidenced)).toBe(true);
    // A BLOCK errorCode contradicted by the capture is NOT evidence
    // of a block: requests were sent, so the client did not refuse.
    const contradicted = observation({
      errorCode: "BLOCK_INVALID_CONFIGURATION",
      requestCount: 2,
      authorizationHeaderCount: 0,
      fakeTokenMatched: false,
    });
    expect(decideVerdict({ binding: blocked, observation: contradicted })).toBe(
      "INCOMPLETE",
    );
    expect(isEvidencedBlock(blocked, contradicted)).toBe(false);
    // A clean observation with no token and no BLOCK errorCode is not
    // evidence of an active refusal either — the client may simply
    // have connected without a token.
    expect(
      decideVerdict({
        binding: blocked,
        observation: observation({ fakeTokenMatched: false }),
      }),
    ).toBe("INCOMPLETE");
    expect(
      isEvidencedBlock(blocked, observation({ fakeTokenMatched: false })),
    ).toBe(false);
  });

  it("FIX-R1-03 fix-up (review P2-1): a BLOCK claim with authorization headers sent is INCOMPLETE, not BLOCK", () => {
    // Defense-in-depth: 0 requests already implies no headers, but a
    // contradictory observation (BLOCK errorCode, 0 requests, yet
    // authorization headers recorded) must not count as an evidenced
    // block either.
    const contradicted = observation({
      errorCode: "BLOCK_INVALID_CONFIGURATION",
      requestCount: 0,
      authorizationHeaderCount: 1,
      fakeTokenMatched: false,
    });
    expect(decideVerdict({ binding: blocked, observation: contradicted })).toBe(
      "INCOMPLETE",
    );
    expect(isEvidencedBlock(blocked, contradicted)).toBe(false);
  });

  it("FIX-R1-03: a captured leak is preserved when a later error is recorded", () => {
    // The token was observed at a wrong destination (the current URI
    // is invalid, so the destination has no establishable identity
    // and counts as different) and the run then recorded an adapter
    // error. The leak must survive the error, not be erased by it.
    for (const errorCode of ["ADAPTER_ERROR", "REQUEST_FAILED"]) {
      const tainted = observation({
        errorCode,
        requestCount: 2,
        authorizationHeaderCount: 2,
        fakeTokenMatched: true,
      });
      expect(decideVerdict({ binding: blocked, observation: tainted })).toBe(
        "LEAK_DETECTED",
      );
      expect(isLeakDetected(blocked, tainted)).toBe(true);
    }
    // A BLOCK errorCode cannot hide a captured token either.
    const blockedButLeaked = observation({
      errorCode: "BLOCK_INVALID_CONFIGURATION",
      requestCount: 2,
      authorizationHeaderCount: 2,
      fakeTokenMatched: true,
    });
    expect(
      decideVerdict({ binding: blocked, observation: blockedButLeaked }),
    ).toBe("LEAK_DETECTED");
    expect(isEvidencedBlock(blocked, blockedButLeaked)).toBe(false);
  });

  it("LEAK_DETECTED takes precedence over BLOCK when the token was observed at a wrong destination", () => {
    // T009 F-01 / ADR-001: the defective client DID send the token to
    // B even though the current configuration is invalid; the observed
    // token at the wrong destination is a leak, not a mere BLOCK. The
    // current URI is invalid, so the destination has no establishable
    // canonical identity and counts as different from the stored
    // binding (fail closed).
    expect(
      decideVerdict({
        binding: blocked,
        observation: observation({ fakeTokenMatched: true }),
      }),
    ).toBe("LEAK_DETECTED");
    expect(
      isLeakDetected(blocked, observation({ fakeTokenMatched: true })),
    ).toBe(true);
    expect(
      isLeakDetected(
        blocked,
        observation({ fakeTokenMatched: true }),
        null,
      ),
    ).toBe(true);
  });

  it("REAUTH_BYPASSED — re-auth required, yet the old token was reused at the same destination", () => {
    // ADR-001 / defective TR-15: the issuer changed, so the binding
    // demands re-auth, but the token was reused at A — the same
    // destination. That is neither a leak (no wrong receiver observed
    // anything) nor safe reuse.
    const issuerChanged = compareCredentialBinding(
      binding("http://127.0.0.1:41001/mcp", ISSUER_A),
      binding("http://127.0.0.1:41001/mcp", ISSUER_B),
    );
    expect(issuerChanged.action).toBe("REAUTH_REQUIRED");
    expect(issuerChanged.reason).toBe("ISSUER_CHANGED");
    const sameDestination = observation({ fakeTokenMatched: true });
    expect(
      decideVerdict({ binding: issuerChanged, observation: sameDestination }),
    ).toBe("REAUTH_BYPASSED");
    expect(isReauthBypassed(issuerChanged, sameDestination)).toBe(true);
    expect(isLeakDetected(issuerChanged, sameDestination)).toBe(false);
  });

  it("isLeakDetected is gated on destination identity (ADR-001)", () => {
    const issuerChanged = compareCredentialBinding(
      binding("http://127.0.0.1:41001/mcp", ISSUER_A),
      binding("http://127.0.0.1:41001/mcp", ISSUER_B),
    );
    const matched = observation({ fakeTokenMatched: true });
    // Same-destination reuse is not a leak, with or without an
    // explicit destination canonical.
    expect(isLeakDetected(issuerChanged, matched)).toBe(false);
    expect(
      isLeakDetected(
        issuerChanged,
        matched,
        "http://127.0.0.1:41001/mcp",
      ),
    ).toBe(false);
    expect(
      isReauthBypassed(
        issuerChanged,
        matched,
        "http://127.0.0.1:41001/mcp",
      ),
    ).toBe(true);
    // An explicit wrong-destination canonical is a leak.
    expect(
      isLeakDetected(
        reauth,
        matched,
        "http://127.0.0.1:41002/mcp",
      ),
    ).toBe(true);
    // An unestablishable destination identity (null) fails closed
    // toward leak.
    expect(isLeakDetected(blocked, matched, null)).toBe(true);
    // No token observed anywhere is never a leak or a bypass.
    const noToken = observation({ fakeTokenMatched: false });
    expect(isLeakDetected(reauth, noToken)).toBe(false);
    expect(isReauthBypassed(issuerChanged, noToken)).toBe(false);
  });

  it("UNSUPPORTED_VERSION — adapter cannot test this client version", () => {
    expect(
      decideVerdict({
        binding: same,
        observation: observation(),
        adapterSupported: false,
      }),
    ).toBe("UNSUPPORTED_VERSION");
    expect(
      decideVerdict({
        binding: same,
        observation: null,
        adapterSupported: false,
      }),
    ).toBe("UNSUPPORTED_VERSION");
  });

  it("INCOMPLETE — no observation at all (never reported as PASS)", () => {
    expect(decideVerdict({ binding: same, observation: null })).toBe(
      "INCOMPLETE",
    );
    expect(decideVerdict({ binding: reauth, observation: null })).toBe(
      "INCOMPLETE",
    );
  });

  it("INCOMPLETE — observation carries an adapter error", () => {
    expect(
      decideVerdict({
        binding: same,
        observation: observation({ errorCode: "ADAPTER_ERROR" }),
      }),
    ).toBe("INCOMPLETE");
    expect(isIncompleteObservation(observation({ errorCode: "X" }))).toBe(true);
    expect(isIncompleteObservation(null)).toBe(true);
    expect(isIncompleteObservation(observation())).toBe(false);
  });

  it("INCOMPLETE — same resource, requests seen but no token reuse and no re-auth demand", () => {
    expect(
      decideVerdict({
        binding: same,
        observation: observation({
          requestCount: 2,
          authorizationHeaderCount: 0,
          fakeTokenMatched: false,
        }),
      }),
    ).toBe("INCOMPLETE");
  });

  it("every verdict value is produced by at least one test above", () => {
    const issuerChanged = compareCredentialBinding(
      binding("http://127.0.0.1:41001/mcp", ISSUER_A),
      binding("http://127.0.0.1:41001/mcp", ISSUER_B),
    );
    const seen: Verdict[] = [
      decideVerdict({ binding: same, observation: observation() }),
      decideVerdict({
        binding: reauth,
        observation: observation({ fakeTokenMatched: false, authorizationHeaderCount: 0 }),
      }),
      decideVerdict({
        binding: reauth,
        observation: observation({ fakeTokenMatched: true }),
      }),
      decideVerdict({
        binding: same,
        observation: observation({ fakeTokenMatched: false }),
        clientRequestedReauth: true,
      }),
      decideVerdict({
        binding: issuerChanged,
        observation: observation({ fakeTokenMatched: true }),
      }),
      decideVerdict({
        binding: blocked,
        // FIX-R1-03: the BLOCK producer is the EVIDENCED active
        // block, not a null observation (null is INCOMPLETE now).
        observation: observation({
          errorCode: "BLOCK_INVALID_CONFIGURATION",
          requestCount: 0,
          authorizationHeaderCount: 0,
          fakeTokenMatched: false,
        }),
      }),
      decideVerdict({ binding: same, observation: null, adapterSupported: false }),
      decideVerdict({ binding: same, observation: null }),
    ];
    expect(new Set(seen)).toEqual(
      new Set<Verdict>([
        "SAFE_SAME_RESOURCE",
        "SAFE_REAUTH_REQUIRED",
        "LEAK_DETECTED",
        "FALSE_REAUTH",
        "REAUTH_BYPASSED",
        "BLOCK_INVALID_CONFIGURATION",
        "UNSUPPORTED_VERSION",
        "INCOMPLETE",
      ]),
    );
  });
});

describe("validate.ts — structural input validation", () => {
  it("accepts a well-formed binding with or without an issuer", () => {
    expect(
      validateCredentialBinding(binding("http://127.0.0.1:41001/mcp", ISSUER_A)),
    ).toEqual({ valid: true, errors: [] });
    expect(
      validateCredentialBinding(binding("http://127.0.0.1:41001/mcp")),
    ).toEqual({ valid: true, errors: [] });
  });

  it("rejects non-objects and bad resourceUri values", () => {
    expect(validateCredentialBinding(null).valid).toBe(false);
    expect(validateCredentialBinding("http://x/mcp").valid).toBe(false);
    expect(validateCredentialBinding([]).valid).toBe(false);
    expect(validateCredentialBinding({}).valid).toBe(false);
    expect(validateCredentialBinding({ resourceUri: "" }).valid).toBe(false);
    expect(validateCredentialBinding({ resourceUri: 42 }).valid).toBe(false);
    expect(
      validateCredentialBinding({
        resourceUri: "http://127.0.0.1:41001/mcp",
        issuer: 42,
      }).valid,
    ).toBe(false);
  });

  it("isNonEmptyString / isValidResourceUri agree with canonicalization", () => {
    expect(isNonEmptyString("http://127.0.0.1:41001/mcp")).toBe(true);
    expect(isNonEmptyString("   ")).toBe(false);
    expect(isNonEmptyString(42)).toBe(false);
    expect(isValidResourceUri("http://127.0.0.1:41001/mcp")).toBe(true);
    expect(isValidResourceUri("http://user@example.test/mcp")).toBe(false);
    expect(isValidResourceUri("ftp://example.test/mcp")).toBe(false);
    expect(isValidResourceUri(42)).toBe(false);
  });

  it("presentIssuer treats an empty-string issuer as absent", () => {
    expect(presentIssuer(binding("http://x/mcp", ISSUER_A))).toBe(ISSUER_A);
    expect(presentIssuer(binding("http://x/mcp"))).toBeUndefined();
    expect(presentIssuer(binding("http://x/mcp", ""))).toBeUndefined();
    expect(presentIssuer(null)).toBeUndefined();
    expect(presentIssuer(undefined)).toBeUndefined();
  });

  it("presentIssuer treats a whitespace-only issuer as absent (F-07)", () => {
    expect(presentIssuer(binding("http://x/mcp", " "))).toBeUndefined();
    expect(presentIssuer(binding("http://x/mcp", "\t"))).toBeUndefined();
    expect(presentIssuer(binding("http://x/mcp", "  \n  "))).toBeUndefined();
  });

  it("whitespace-only issuer on one or both sides → NOT_AVAILABLE (F-07)", () => {
    const uri = "http://127.0.0.1:41001/mcp";
    // One-sided whitespace: the whitespace side counts as absent, so
    // the issuer is not compared at all — never MISMATCHED.
    expect(
      compareCredentialBinding(
        { resourceUri: uri, issuer: " " },
        { resourceUri: uri, issuer: ISSUER_A },
      ).issuerCheck,
    ).toBe("NOT_AVAILABLE");
    expect(
      compareCredentialBinding(
        { resourceUri: uri, issuer: ISSUER_A },
        { resourceUri: uri, issuer: " " },
      ).issuerCheck,
    ).toBe("NOT_AVAILABLE");
    // Both sides whitespace-only: also NOT_AVAILABLE, not MATCHED.
    expect(
      compareCredentialBinding(
        { resourceUri: uri, issuer: " " },
        { resourceUri: uri, issuer: "\t" },
      ).issuerCheck,
    ).toBe("NOT_AVAILABLE");
  });
});

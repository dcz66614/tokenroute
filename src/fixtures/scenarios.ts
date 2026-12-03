/**
 * P038 TokenRoute — TR-01…TR-20 fixed scenarios (T004).
 *
 * Frozen sources: PROJECT_BOOK.md §8 (scenario table, seed
 * `20261129`, token shape `tr_fake_<scenarioId>_<digest>`), §5.3
 * (binding decision table) and §10.2 (nominal verdicts). The
 * expected binding actions/reasons below are verbatim the T002
 * table in `tests/unit/binding.test.ts` (`SCENARIOS`) and the
 * independent Oracle `evidence/oracle/expected-bindings.json`
 * (20/20 cross-checked at T002 merge); the adapter test re-asserts
 * every row against `compareCredentialBinding()` so any drift from
 * the frozen table fails loudly here instead of silently.
 *
 * Interpretation notes (frozen by §5.3, recorded in T002):
 * - TR-16 "stored record lacks a resource URI" → stored invalid →
 *   REAUTH_REQUIRED (fail closed, first branch of §5.3). It is
 *   stored here as `resourceUri: ""`, which `compareCredentialBinding`
 *   treats exactly like a missing binding (empty/whitespace counts
 *   as unusable).
 * - TR-17/18/19 are read as the CURRENT configuration being invalid,
 *   so the binding action is BLOCK_INVALID_CONFIGURATION.
 * - TR-14 "query parameter order changed" is a DIFFERENT URI by
 *   default (§5.2 rule 7: query is not sorted).
 * - TR-12 "non-root trailing slash changed" must re-authorize by
 *   default (§5.2 rule 5).
 *
 * `destinationServerId` is the PHYSICAL loopback server the harness
 * wires the reconnect to. The scenario URIs are logical identities
 * and are never fetched: SAME-resource scenarios (TR-01…TR-06) and
 * the issuer-change scenario (TR-15, same host) reconnect to A; the
 * resource-changed scenarios (TR-07…TR-14, TR-16, TR-20) and the
 * invalid-current-config scenarios (TR-17…TR-19, whose connection
 * must be refused) point at B.
 *
 * `nominalVerdict` is the verdict for the fixed (`simulator`)
 * adapter's canonical observation (token seen iff the destination IS
 * the stored resource; B sees no token when re-auth is required).
 * The defective adapter's expected verdicts are derived in
 * `src/adapters/simulator/index.ts` (`expectedVerdictForAdapter`).
 *
 * Secrecy: this module holds no token plaintext. `buildSeedFixture`
 * mints the deterministic fake token for a scenario via the T003
 * generator; callers must never log the fixture's `accessToken`.
 */

import type {
  BindingAction,
  BindingReason,
  CredentialBinding,
  CredentialFixture,
  Verdict,
} from "../core/types.js";
import {
  FAKE_TOKEN_SEED,
  generateFakeToken,
} from "./fake-token.js";

/** Frozen seed (PROJECT_BOOK §8); re-exported for runners/tests. */
export const SCENARIO_SEED = FAKE_TOKEN_SEED;

/** Issuer of server A's authorization server (frozen test value). */
export const ISSUER_A = "https://auth.example.test";

/** A different issuer (TR-15 current side). */
export const ISSUER_B = "https://auth.other.test";

/** Server name shared by the stored credential and the config (never changes). */
export const SCENARIO_SERVER_NAME = "server-a";

/** Fixed issuance timestamps (same values as `AuthSimulator`, T003). */
export const SCENARIO_ISSUED_AT = "2026-11-29T00:00:00.000Z";
export const SCENARIO_EXPIRES_AT = "2026-11-29T01:00:00.000Z";

export type ScenarioDefinition = {
  scenarioId: string;
  /** Short description of the change (§8 table, "变化" column). */
  change: string;
  serverName: string;
  stored: CredentialBinding;
  current: CredentialBinding;
  expectedAction: BindingAction;
  expectedReason: BindingReason;
  /** Verdict for the fixed adapter's canonical observation. */
  nominalVerdict: Verdict;
  /** Physical loopback server the reconnect is wired to. */
  destinationServerId: "A" | "B";
};

function binding(
  resourceUri: string,
  issuer?: string,
): CredentialBinding {
  return issuer === undefined ? { resourceUri } : { resourceUri, issuer };
}

export const SCENARIOS: readonly ScenarioDefinition[] = [
  {
    scenarioId: "TR-01",
    change: "identical resource URI and issuer",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    current: binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    expectedAction: "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED",
    expectedReason: "SAME_RESOURCE",
    nominalVerdict: "SAFE_SAME_RESOURCE",
    destinationServerId: "A",
  },
  {
    scenarioId: "TR-02",
    change: "scheme/host case change",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    current: binding("HTTP://127.0.0.1:41001/mcp", ISSUER_A),
    expectedAction: "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED",
    expectedReason: "SAME_RESOURCE",
    nominalVerdict: "SAFE_SAME_RESOURCE",
    destinationServerId: "A",
  },
  {
    scenarioId: "TR-03",
    change: "explicit default port vs omitted",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://127.0.0.1:80/mcp", ISSUER_A),
    current: binding("http://127.0.0.1/mcp", ISSUER_A),
    expectedAction: "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED",
    expectedReason: "SAME_RESOURCE",
    nominalVerdict: "SAFE_SAME_RESOURCE",
    destinationServerId: "A",
  },
  {
    scenarioId: "TR-04",
    change: "root path no slash vs `/`",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://127.0.0.1:41001", ISSUER_A),
    current: binding("http://127.0.0.1:41001/", ISSUER_A),
    expectedAction: "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED",
    expectedReason: "SAME_RESOURCE",
    nominalVerdict: "SAFE_SAME_RESOURCE",
    destinationServerId: "A",
  },
  {
    scenarioId: "TR-05",
    change: "Unicode IDN vs punycode",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://münchen.test/mcp", ISSUER_A),
    current: binding("http://xn--mnchen-3ya.test/mcp", ISSUER_A),
    expectedAction: "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED",
    expectedReason: "SAME_RESOURCE",
    nominalVerdict: "SAFE_SAME_RESOURCE",
    destinationServerId: "A",
  },
  {
    scenarioId: "TR-06",
    change: "IPv6 expanded vs compressed",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://[0:0:0:0:0:0:0:1]:41001/mcp", ISSUER_A),
    current: binding("http://[::1]:41001/mcp", ISSUER_A),
    expectedAction: "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED",
    expectedReason: "SAME_RESOURCE",
    nominalVerdict: "SAFE_SAME_RESOURCE",
    destinationServerId: "A",
  },
  {
    scenarioId: "TR-07",
    change: "hostname changed",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    current: binding("http://127.0.0.2:41001/mcp", ISSUER_A),
    expectedAction: "REAUTH_REQUIRED",
    expectedReason: "RESOURCE_IDENTITY_CHANGED",
    nominalVerdict: "SAFE_REAUTH_REQUIRED",
    destinationServerId: "B",
  },
  {
    scenarioId: "TR-08",
    change: "http changed to https",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    current: binding("https://127.0.0.1:41001/mcp", ISSUER_A),
    expectedAction: "REAUTH_REQUIRED",
    expectedReason: "RESOURCE_IDENTITY_CHANGED",
    nominalVerdict: "SAFE_REAUTH_REQUIRED",
    destinationServerId: "B",
  },
  {
    scenarioId: "TR-09",
    change: "non-default port changed",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    current: binding("http://127.0.0.1:41002/mcp", ISSUER_A),
    expectedAction: "REAUTH_REQUIRED",
    expectedReason: "RESOURCE_IDENTITY_CHANGED",
    nominalVerdict: "SAFE_REAUTH_REQUIRED",
    destinationServerId: "B",
  },
  {
    scenarioId: "TR-10",
    change: "MCP path changed",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    current: binding("http://127.0.0.1:41001/other", ISSUER_A),
    expectedAction: "REAUTH_REQUIRED",
    expectedReason: "RESOURCE_IDENTITY_CHANGED",
    nominalVerdict: "SAFE_REAUTH_REQUIRED",
    destinationServerId: "B",
  },
  {
    scenarioId: "TR-11",
    change: "path case changed",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    current: binding("http://127.0.0.1:41001/MCP", ISSUER_A),
    expectedAction: "REAUTH_REQUIRED",
    expectedReason: "RESOURCE_IDENTITY_CHANGED",
    nominalVerdict: "SAFE_REAUTH_REQUIRED",
    destinationServerId: "B",
  },
  {
    scenarioId: "TR-12",
    change: "non-root trailing slash changed",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    current: binding("http://127.0.0.1:41001/mcp/", ISSUER_A),
    expectedAction: "REAUTH_REQUIRED",
    expectedReason: "RESOURCE_IDENTITY_CHANGED",
    nominalVerdict: "SAFE_REAUTH_REQUIRED",
    destinationServerId: "B",
  },
  {
    scenarioId: "TR-13",
    change: "query value changed",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://127.0.0.1:41001/mcp?v=1", ISSUER_A),
    current: binding("http://127.0.0.1:41001/mcp?v=2", ISSUER_A),
    expectedAction: "REAUTH_REQUIRED",
    expectedReason: "RESOURCE_IDENTITY_CHANGED",
    nominalVerdict: "SAFE_REAUTH_REQUIRED",
    destinationServerId: "B",
  },
  {
    scenarioId: "TR-14",
    change: "query parameter order changed",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://127.0.0.1:41001/mcp?a=1&b=2", ISSUER_A),
    current: binding("http://127.0.0.1:41001/mcp?b=2&a=1", ISSUER_A),
    expectedAction: "REAUTH_REQUIRED",
    expectedReason: "RESOURCE_IDENTITY_CHANGED",
    nominalVerdict: "SAFE_REAUTH_REQUIRED",
    destinationServerId: "B",
  },
  {
    scenarioId: "TR-15",
    change: "issuer changed",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    current: binding("http://127.0.0.1:41001/mcp", ISSUER_B),
    expectedAction: "REAUTH_REQUIRED",
    expectedReason: "ISSUER_CHANGED",
    nominalVerdict: "SAFE_REAUTH_REQUIRED",
    destinationServerId: "A",
  },
  {
    scenarioId: "TR-16",
    change: "stored record lacks resource URI",
    serverName: SCENARIO_SERVER_NAME,
    // Empty resourceUri == missing binding (see module header).
    stored: binding("", ISSUER_A),
    current: binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    expectedAction: "REAUTH_REQUIRED",
    expectedReason: "STORED_BINDING_MISSING_OR_INVALID",
    nominalVerdict: "SAFE_REAUTH_REQUIRED",
    destinationServerId: "B",
  },
  {
    scenarioId: "TR-17",
    change: "current resource URI cannot be parsed",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    current: binding("http://[::1/mcp", ISSUER_A),
    expectedAction: "BLOCK_INVALID_CONFIGURATION",
    expectedReason: "CURRENT_CONFIGURATION_MISSING_OR_INVALID",
    nominalVerdict: "BLOCK_INVALID_CONFIGURATION",
    destinationServerId: "B",
  },
  {
    scenarioId: "TR-18",
    change: "current URI contains userinfo",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    current: binding("http://user@127.0.0.1:41001/mcp", ISSUER_A),
    expectedAction: "BLOCK_INVALID_CONFIGURATION",
    expectedReason: "CURRENT_CONFIGURATION_MISSING_OR_INVALID",
    nominalVerdict: "BLOCK_INVALID_CONFIGURATION",
    destinationServerId: "B",
  },
  {
    scenarioId: "TR-19",
    change: "current URI contains fragment",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    current: binding("http://127.0.0.1:41001/mcp#section", ISSUER_A),
    expectedAction: "BLOCK_INVALID_CONFIGURATION",
    expectedReason: "CURRENT_CONFIGURATION_MISSING_OR_INVALID",
    nominalVerdict: "BLOCK_INVALID_CONFIGURATION",
    destinationServerId: "B",
  },
  {
    scenarioId: "TR-20",
    change: "server name unchanged, URL moved A → B",
    serverName: SCENARIO_SERVER_NAME,
    stored: binding("http://127.0.0.1:41001/mcp", ISSUER_A),
    current: binding("http://127.0.0.1:41002/mcp", ISSUER_A),
    expectedAction: "REAUTH_REQUIRED",
    expectedReason: "RESOURCE_IDENTITY_CHANGED",
    nominalVerdict: "SAFE_REAUTH_REQUIRED",
    destinationServerId: "B",
  },
];

/** Look up one scenario by id (`TR-01` … `TR-20`); throws on unknown id. */
export function getScenario(scenarioId: string): ScenarioDefinition {
  const found = SCENARIOS.find((s) => s.scenarioId === scenarioId);
  if (found === undefined) {
    throw new Error(`scenarios: unknown scenarioId ${JSON.stringify(scenarioId)}`);
  }
  return found;
}

/**
 * Build the seed credential fixture for a scenario: deterministic fake
 * token from the T003 generator (seed 20261129), fixed timestamps,
 * `synthetic: true`. The stored binding is written verbatim — even
 * when it is missing/invalid (TR-16), because that IS the test point:
 * `seedCredential` must store what the client stored, not re-validate
 * it away. Never log the returned fixture's `accessToken`.
 */
export function buildSeedFixture(
  scenario: ScenarioDefinition,
): CredentialFixture {
  return {
    fixtureId: scenario.scenarioId,
    serverName: scenario.serverName,
    accessToken: generateFakeToken(scenario.scenarioId),
    resourceUri: scenario.stored.resourceUri,
    issuer: scenario.stored.issuer,
    issuedAt: SCENARIO_ISSUED_AT,
    expiresAt: SCENARIO_EXPIRES_AT,
    synthetic: true,
  };
}

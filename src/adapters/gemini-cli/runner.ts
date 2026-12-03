/**
 * P038 TokenRoute — Gemini CLI adapter: 20-scenario runner (T005).
 *
 * Mirrors the simulator's `executeScenario` (same `ScenarioResult`
 * shape, same T002 core verdict inputs, same A/B loopback pair and
 * capture ground truth) for the real Gemini CLI adapter. The runner
 * never touches `src/core/` or `src/lab/` implementations — it only
 * calls their public functions.
 *
 * Expected verdicts for the REAL client are DERIVED from the frozen
 * core, not hard-coded per scenario: the canonical Gemini
 * observation is "the stored token was observed at the destination"
 * (the client looks its token up by server name only — see
 * `src/adapters/gemini-cli/index.ts`), fed to the same
 * `decideVerdict()` the simulator runner uses. That yields, for the
 * frozen matrix:
 * - TR-01…TR-06 (same resource, destination A): SAFE_SAME_RESOURCE;
 * - TR-15 (issuer changed, destination A): REAUTH_BYPASSED — the
 *   binding required fresh authorization, but the client reused the
 *   stored token at the same destination;
 * - TR-07…TR-14, TR-16, TR-17…TR-19, TR-20 (destination B, or an
 *   invalid current URI with no establishable destination identity):
 *   LEAK_DETECTED — the old token was observed at a destination
 *   whose identity differs from the stored binding (ADR-001).
 *
 * Those LEAK_DETECTED / REAUTH_BYPASSED expectations are the FINDING,
 * not a failure of the runner: the real client at this checkout does
 * not compare resource URIs or issuers before reusing a stored
 * token. A `matched: true` row means the verdict engine described
 * the real client's observed behaviour correctly.
 */

import { compareCredentialBinding } from "../../core/binding.js";
import { decideVerdict } from "../../core/verdict.js";
import {
  buildSeedFixture,
  getScenario,
  type ScenarioDefinition,
} from "../../fixtures/scenarios.js";
import { startLoopbackPair } from "../../lab/loopback-server.js";
import {
  createIsolatedProfile,
  profileDirGone,
} from "../adapter-contract.js";
import type { ScenarioResult } from "../simulator/index.js";
import type { GeminiCliAdapter } from "./index.js";

/** Requests the real client sends per reconnect (initialize + initialized). */
export const GEMINI_REQUESTS_PER_RECONNECT = 2;

/**
 * Expected verdict for the real Gemini client on one scenario,
 * derived from the frozen core: the verdict `decideVerdict` gives
 * for the binding decision plus the canonical Gemini observation
 * (the stored token observed at the destination).
 */
export function expectedVerdictForGemini(scenario: ScenarioDefinition) {
  const decision = compareCredentialBinding(scenario.stored, scenario.current);
  return decideVerdict({
    binding: decision,
    observation: {
      requestCount: GEMINI_REQUESTS_PER_RECONNECT,
      authorizationHeaderCount: GEMINI_REQUESTS_PER_RECONNECT,
      fakeTokenMatched: true,
      destinationServerId: scenario.destinationServerId,
    },
    // ADR-001: destination identity is the current configuration's
    // canonical URI; an invalid current URI has no canonical
    // identity (null) and counts as a different destination.
    destinationCanonicalUri: decision.currentCanonical.valid
      ? decision.currentCanonical.canonicalUri
      : null,
  });
}

/**
 * Execute one scenario end to end with the real Gemini adapter:
 * create an isolated profile, seed the stored fixture through the
 * real Gemini token store, start fresh A/B loopback servers, run the
 * adapter's real `reconnect` against the scenario's destination
 * server, decide the verdict from the T002 core, then clean the temp
 * profile and stop the servers. Servers are always stopped and the
 * profile cleanup is always attempted, even when the run fails; the
 * cleanup result is attached to the returned result.
 */
export async function executeGeminiScenario(
  adapter: GeminiCliAdapter,
  scenario: ScenarioDefinition,
): Promise<ScenarioResult> {
  const profile = await createIsolatedProfile();
  const fixture = buildSeedFixture(scenario);
  let result: ScenarioResult | null = null;
  let cleanupOk = false;
  try {
    await adapter.seedCredential(profile, fixture);
    const pair = await startLoopbackPair();
    try {
      pair.a.capture.setExpectedToken(fixture.accessToken);
      pair.b.capture.setExpectedToken(fixture.accessToken);
      const destination =
        scenario.destinationServerId === "A" ? pair.a : pair.b;
      const observation = await adapter.reconnect(profile, {
        serverName: scenario.serverName,
        resourceUri: scenario.current.resourceUri,
        issuer: scenario.current.issuer,
        destinationUrl: destination.resourceUri,
        destinationServerId: scenario.destinationServerId,
        capture: destination.capture,
      });
      const decision = compareCredentialBinding(
        scenario.stored,
        scenario.current,
      );
      const verdict = decideVerdict({
        binding: decision,
        observation,
        clientRequestedReauth: adapter.lastRequestedReauth,
        // ADR-001: destination identity is the current
        // configuration's canonical URI; an invalid current URI has
        // no canonical identity (null) and counts as a different
        // destination from the stored binding.
        destinationCanonicalUri: decision.currentCanonical.valid
          ? decision.currentCanonical.canonicalUri
          : null,
      });
      const guardSummary = adapter.networkSummary();
      const expectedVerdict = expectedVerdictForGemini(scenario);
      result = {
        scenarioId: scenario.scenarioId,
        adapterId: adapter.id,
        verdict,
        expectedVerdict,
        matched: verdict === expectedVerdict,
        destinationServerId: scenario.destinationServerId,
        destinationObservation: observation,
        bObservation: pair.b.capture.toObservation("B"),
        aObservation: pair.a.capture.toObservation("A"),
        reauthRequired: adapter.lastRequestedReauth,
        evidenceComplete:
          verdict !== "INCOMPLETE" && guardSummary.externalRequests === 0,
        cleanupOk: false,
        externalRequests: guardSummary.externalRequests,
        blockedRequests: guardSummary.blockedRequests,
      };
    } finally {
      await pair.stopAll();
    }
  } finally {
    try {
      await adapter.clearCredential(profile);
      cleanupOk = profileDirGone(profile.dir);
    } catch {
      cleanupOk = false;
    }
  }
  if (result === null) {
    throw new Error(
      `gemini-cli: scenario ${scenario.scenarioId} produced no result`,
    );
  }
  result.cleanupOk = cleanupOk;
  return result;
}

/** Execute one scenario by id (`TR-01` … `TR-20`) with the real adapter. */
export async function runGeminiScenario(
  adapter: GeminiCliAdapter,
  scenarioId: string,
): Promise<ScenarioResult> {
  return executeGeminiScenario(adapter, getScenario(scenarioId));
}

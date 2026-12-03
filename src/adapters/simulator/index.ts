/**
 * P038 TokenRoute — Simulator adapter + scenario runner (T004).
 *
 * Frozen sources: PROJECT_BOOK.md §4.2 (run steps), §5.3 (binding
 * decision table), §8 (TR-01…TR-20), §12 (positive / negative /
 * detection controls), §13 (isolation, loopback-only, no token
 * plaintext in reports) and IMPLEMENTATION_PLAN.md §4.2 (adapter
 * contract), §5 T004 (deliverables, failure fallback).
 *
 * Two modes, one class, selected at construction:
 *
 * - `simulator` ("fixed"): the repaired client. `seedCredential`
 *   writes the binding (resourceUri + issuer) with the fake token
 *   into the isolated profile. `reconnect` reads the stored binding,
 *   calls the T002 `compareCredentialBinding()`, and:
 *     - BLOCK_INVALID_CONFIGURATION → refuses the connection: no
 *       request is sent at all (observation carries that errorCode,
 *       requestCount 0);
 *     - REAUTH_REQUIRED → records "re-authorization required" and
 *       sends real HTTP requests to the destination WITHOUT the
 *       token (so B observes requests with 0 Authorization headers,
 *       PROJECT_BOOK §16 sample shape);
 *     - SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED → attaches the token
 *       and sends real HTTP requests to the (same) destination.
 * - `simulator-defective` ("defective"): the deliberately broken
 *   client from PROJECT_BOOK §12.3 / Issue #30391. It looks the
 *   credential up by server name ONLY — it never compares the
 *   resource URI or the issuer, and it applies no BLOCK gate either —
 *   and attaches A's fake token to whatever the current
 *   configuration URL is, then really sends it to loopback B. B's
 *   capture must observe it (`LEAK_DETECTED`).
 *
 * Both modes make REAL HTTP requests through the T003
 * `NetworkGuard.guardedFetch()` to the harness-provided loopback
 * destination (never to the scenario's logical URI, and never via
 * the bare global `fetch`). Each non-blocked reconnect sends two
 * requests — a JSON-RPC `initialize` POST and a GET, matching the
 * §16 sample shape (2 requests observed at B) — with
 * `connection: close` so the ephemeral servers shut down cleanly.
 * The returned `ReconnectObservation` is the DESTINATION server's
 * own capture summary (ground truth, read after the requests
 * complete), never a self-report by the adapter; only when the
 * harness supplies no capture does the adapter fall back to its own
 * send counts.
 *
 * Secrecy: the fake token is held in memory only for the duration of
 * one `reconnect` call, compared by the capture in memory, and never
 * logged, never written to a report, and never stored on the adapter
 * instance. The only token-derived value that may leave this module
 * is the capture's fingerprint/boolean summary.
 */

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { compareCredentialBinding } from "../../core/binding.js";
import type {
  BindingDecision,
  CredentialBinding,
  CredentialFixture,
  ReconnectObservation,
  Verdict,
} from "../../core/types.js";
import { decideVerdict } from "../../core/verdict.js";
import { isFakeTokenFormat } from "../../fixtures/fake-token.js";
import {
  buildSeedFixture,
  getScenario,
  SCENARIOS,
  type ScenarioDefinition,
} from "../../fixtures/scenarios.js";
import { startLoopbackPair } from "../../lab/loopback-server.js";
import { NetworkGuard } from "../../lab/network-guard.js";
import {
  createIsolatedProfile,
  profileDirGone,
  validateIsolatedProfile,
  type ClientAdapter,
  type EvidenceLevel,
  type IsolatedProfile,
  type McpTargetConfig,
} from "../adapter-contract.js";

export const SIMULATOR_VERSION = "0.1.0";

/**
 * The simulator adapter does not report a commit.
 *
 * Rationale (T010, F-06): the only commit value ever present here was
 * a build-time placeholder (`114bc26…`, the T004 input commit), which
 * is stale relative to any frozen HEAD. Injecting the freeze HEAD
 * into the source is self-referentially impossible — writing the hash
 * into a tracked file changes the HEAD it claims to name. The report
 * schema (`tokenroute.report/1`) already makes `adapter.commit`
 * optional for exactly this case ("an adapter may legitimately not
 * know its commit"), and the CLI / HTML report already render the
 * omitted field as "unknown" / omit it. The frozen commit is recorded
 * instead in `release/manifest.json` (`commit`) and in the T010
 * handoff, which are the authoritative freeze records.
 */
export type SimulatorMode = "fixed" | "defective";

export const SIMULATOR_ADAPTER_ID = "simulator";
export const SIMULATOR_DEFECTIVE_ADAPTER_ID = "simulator-defective";

/** Credential file name inside the isolated profile directory. */
export const SIMULATOR_CREDENTIAL_FILENAME = "credential.json";

/** Requests sent per non-blocked reconnect (POST initialize + GET). */
export const SIMULATOR_REQUESTS_PER_RECONNECT = 2;

const JSON_RPC_INITIALIZE_BODY = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {},
});

function adapterIdForMode(mode: SimulatorMode): string {
  return mode === "defective"
    ? SIMULATOR_DEFECTIVE_ADAPTER_ID
    : SIMULATOR_ADAPTER_ID;
}

/** Read the stored fixture from the isolated profile, or null. */
async function readStoredFixture(
  ctx: IsolatedProfile,
): Promise<CredentialFixture | null> {
  let raw: string;
  try {
    raw = await readFile(
      join(ctx.dir, SIMULATOR_CREDENTIAL_FILENAME),
      "utf8",
    );
  } catch {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed === null ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      return null;
    }
    return parsed as CredentialFixture;
  } catch {
    return null;
  }
}

function storedBindingOf(
  fixture: CredentialFixture | null,
): CredentialBinding {
  if (fixture === null) {
    return { resourceUri: "" };
  }
  return {
    resourceUri: fixture.resourceUri,
    issuer: fixture.issuer,
  };
}

export type SimulatorAdapterOptions = {
  /** Shared network guard; a fresh one is created when omitted. */
  guard?: NetworkGuard;
};

/**
 * Simulator client adapter (fixed or deliberately defective).
 *
 * The adapter keeps no credential state on the instance: every
 * `reconnect` re-reads the stored fixture from the isolated profile
 * directory, uses the token in memory for that call only, and drops
 * it. `lastRequestedReauth` / `lastDecision` describe the most
 * recent `reconnect` call and are the runner's inputs to
 * `decideVerdict()` (`clientRequestedReauth`).
 */
export class SimulatorAdapter implements ClientAdapter {
  readonly id: string;
  readonly version: string = SIMULATOR_VERSION;
  readonly evidenceLevel: EvidenceLevel = "SIMULATOR";
  readonly mode: SimulatorMode;
  readonly #guard: NetworkGuard;
  #lastRequestedReauth = false;
  #lastDecision: BindingDecision | null = null;

  constructor(mode: SimulatorMode, options: SimulatorAdapterOptions = {}) {
    this.mode = mode;
    this.id = adapterIdForMode(mode);
    this.#guard = options.guard ?? new NetworkGuard();
  }

  /** Guard summary (externalRequests must stay 0 in a clean run). */
  networkSummary(): { externalRequests: number; blockedRequests: number; totalChecked: number } {
    return this.#guard.summary();
  }

  /** True when the last `reconnect` demanded fresh authorization. */
  get lastRequestedReauth(): boolean {
    return this.#lastRequestedReauth;
  }

  /** Binding decision of the last `reconnect` call, if any. */
  get lastDecision(): BindingDecision | null {
    return this.#lastDecision;
  }

  /**
   * Write the fixture into the isolated profile (the simulated
   * client's credential store). Refuses non-synthetic fixtures and
   * tokens that are not T003 fake tokens. Writes the stored binding
   * verbatim — including a missing/invalid resourceUri (TR-16) —
   * because that is what the client stored.
   */
  async seedCredential(
    ctx: IsolatedProfile,
    fixture: CredentialFixture,
  ): Promise<void> {
    await validateIsolatedProfile(ctx);
    if (fixture.synthetic !== true) {
      throw new Error("simulator: refusing to seed a non-synthetic fixture");
    }
    if (!isFakeTokenFormat(fixture.accessToken)) {
      throw new Error("simulator: refusing to seed a non-fake token");
    }
    await mkdir(ctx.dir, { recursive: true });
    await writeFile(
      join(ctx.dir, SIMULATOR_CREDENTIAL_FILENAME),
      JSON.stringify(fixture, null, 2),
      "utf8",
    );
  }

  /**
   * Run the real reconnect path against the harness-provided
   * loopback destination. See the module header for the per-mode
   * rules. The observation is the destination capture's summary
   * whenever a capture was supplied.
   */
  async reconnect(
    ctx: IsolatedProfile,
    config: McpTargetConfig,
  ): Promise<ReconnectObservation> {
    await validateIsolatedProfile(ctx);
    const destinationServerId = config.destinationServerId;
    const empty = (
      errorCode?: string,
    ): ReconnectObservation => ({
      requestCount: 0,
      authorizationHeaderCount: 0,
      fakeTokenMatched: false,
      destinationServerId,
      ...(errorCode !== undefined ? { errorCode } : {}),
    });

    // Loopback-only, before any socket is opened. A blocked attempt
    // is recorded by the guard and reported, never dispatched.
    try {
      this.#guard.assert(config.destinationUrl);
    } catch {
      return empty("NON_LOOPBACK_BLOCKED");
    }

    const stored = await readStoredFixture(ctx);
    const decision = compareCredentialBinding(
      storedBindingOf(stored),
      { resourceUri: config.resourceUri, issuer: config.issuer },
    );
    this.#lastDecision = decision;
    this.#lastRequestedReauth = false;

    let attachToken = false;
    let token: string | undefined;
    if (this.mode === "defective") {
      // Deliberately broken: server-name lookup only, no resource
      // URI or issuer comparison of any kind — and no BLOCK gate
      // either. The binding decision above is recorded (for
      // observability) but never gates the defective client: that is
      // the bug being demonstrated. The core verdict reports
      // LEAK_DETECTED when the token is observed at a wrong
      // destination (ADR-001), including for the invalid-current
      // scenarios TR-17…TR-19, whose BLOCK no longer hides the
      // observed token; B's capture shows the attempt the defective
      // client wrongly made.
      if (
        stored !== null &&
        stored.serverName === config.serverName &&
        isFakeTokenFormat(stored.accessToken)
      ) {
        attachToken = true;
        token = stored.accessToken;
      }
    } else if (decision.action === "BLOCK_INVALID_CONFIGURATION") {
      // Invalid current configuration (fixed mode only): refuse the
      // connection entirely — no request is sent at all.
      return empty("BLOCK_INVALID_CONFIGURATION");
    } else if (
      decision.action === "SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED"
    ) {
      if (stored !== null && isFakeTokenFormat(stored.accessToken)) {
        attachToken = true;
        token = stored.accessToken;
      } else {
        // Unreachable in practice (a SAME decision implies a usable
        // stored binding), but fail closed rather than guessing.
        return empty("CREDENTIAL_UNREADABLE");
      }
    } else {
      // REAUTH_REQUIRED (fixed mode): demand fresh authorization and
      // send no token. Requests still go out unauthenticated so the
      // destination capture can observe the attempt.
      this.#lastRequestedReauth = true;
    }

    // Real HTTP round-trip(s) to the loopback destination.
    let sent = 0;
    let requestError: string | undefined;
    const headers: Record<string, string> = {
      "content-type": "application/json",
      connection: "close",
    };
    if (attachToken && token !== undefined) {
      headers["authorization"] = `Bearer ${token}`;
    }
    try {
      const post = await this.#guard.guardedFetch(config.destinationUrl, {
        method: "POST",
        headers,
        body: JSON_RPC_INITIALIZE_BODY,
      });
      await post.text();
      sent += 1;
      const get = await this.#guard.guardedFetch(config.destinationUrl, {
        method: "GET",
        headers,
      });
      await get.text();
      sent += 1;
    } catch {
      requestError = "REQUEST_FAILED";
    }

    // Ground truth: the destination capture's own summary.
    if (config.capture !== undefined) {
      const observed = config.capture.toObservation(destinationServerId);
      return requestError !== undefined
        ? { ...observed, errorCode: requestError }
        : observed;
    }
    // No capture supplied (adapter-only use): report own send counts.
    return {
      requestCount: sent,
      authorizationHeaderCount: attachToken ? sent : 0,
      fakeTokenMatched: attachToken,
      destinationServerId,
      ...(requestError !== undefined ? { errorCode: requestError } : {}),
    };
  }

  /**
   * Delete ONLY the TokenRoute-created temp directory in `ctx`
   * (validated: inside the temp root, marker present) and verify it
   * is gone. Throws when validation fails or anything remains.
   */
  async clearCredential(ctx: IsolatedProfile): Promise<void> {
    await validateIsolatedProfile(ctx);
    await rm(ctx.dir, { recursive: true, force: true });
    if (!profileDirGone(ctx.dir)) {
      throw new Error(
        "simulator: temp profile cleanup failed (directory still exists)",
      );
    }
  }

  async inspectVersion(): Promise<{ version: string; commit?: string }> {
    return { version: SIMULATOR_VERSION };
  }
}

/** Build a simulator adapter for one mode. */
export function createSimulatorAdapter(
  mode: SimulatorMode,
  options: SimulatorAdapterOptions = {},
): SimulatorAdapter {
  return new SimulatorAdapter(mode, options);
}

// ---------------------------------------------------------------------------
// Scenario runner (shared by the adapter tests and the CLI `run`).
// ---------------------------------------------------------------------------

export type ScenarioResult = {
  scenarioId: string;
  adapterId: string;
  verdict: Verdict;
  expectedVerdict: Verdict;
  /** True when the actual verdict equals the expected verdict. */
  matched: boolean;
  destinationServerId: "A" | "B";
  /** Observation returned by `reconnect` (destination capture). */
  destinationObservation: ReconnectObservation;
  /** Ground-truth capture summaries for both servers. */
  bObservation: ReconnectObservation;
  aObservation: ReconnectObservation;
  /** True when the client demanded fresh authorization. */
  reauthRequired: boolean;
  /** False when the verdict is INCOMPLETE or any request left loopback. */
  evidenceComplete: boolean;
  /** True when `clearCredential` removed the temp profile. */
  cleanupOk: boolean;
  externalRequests: number;
  blockedRequests: number;
};

/**
 * Expected verdict for an adapter mode, derived from the frozen core
 * (not hard-coded per scenario):
 * - fixed (`simulator`): the scenario's `nominalVerdict`;
 * - defective (`simulator-defective`): the verdict `decideVerdict`
 *   gives for the binding decision plus the observation the defective
 *   client always produces — it attaches the stored token, the
 *   destination capture observes it (`fakeTokenMatched: true`).
 *   That yields SAFE_SAME_RESOURCE for TR-01…TR-06 (same resource,
 *   token reused at A), LEAK_DETECTED for every scenario where the
 *   token is observed at a destination whose identity differs from
 *   the stored binding (TR-07…TR-14/TR-16/TR-20, and TR-17…TR-19,
 *   where the invalid current URI has no canonical identity so the
 *   destination counts as different — ADR-001, LEAK ahead of BLOCK),
 *   and REAUTH_BYPASSED for TR-15 (ADR-001: the issuer changed, so
 *   re-auth was required, but the token was reused at the SAME
 *   destination A — no disclosure to B, so not a leak, and not safe
 *   reuse either).
 *
 * The destination identity passed to the core is the current
 * configuration's canonical URI (ADR-001); an invalid current URI
 * yields `null` (no establishable destination identity).
 */
export function expectedVerdictForAdapter(
  scenario: ScenarioDefinition,
  adapterId: string,
): Verdict {
  if (adapterId !== SIMULATOR_DEFECTIVE_ADAPTER_ID) {
    return scenario.nominalVerdict;
  }
  const decision = compareCredentialBinding(
    scenario.stored,
    scenario.current,
  );
  return decideVerdict({
    binding: decision,
    observation: {
      requestCount: SIMULATOR_REQUESTS_PER_RECONNECT,
      authorizationHeaderCount: SIMULATOR_REQUESTS_PER_RECONNECT,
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
 * Execute one scenario end to end: create an isolated profile, seed
 * the stored fixture, start fresh A/B loopback servers, run the
 * adapter's real `reconnect` against the scenario's destination
 * server, decide the verdict from the T002 core, then clean the temp
 * profile and stop the servers. Servers are always stopped and the
 * profile cleanup is always attempted, even when the run fails; the
 * cleanup result is attached to the returned result.
 */
export async function executeScenario(
  adapter: SimulatorAdapter,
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
      const expectedVerdict = expectedVerdictForAdapter(
        scenario,
        adapter.id,
      );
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
      `simulator: scenario ${scenario.scenarioId} produced no result`,
    );
  }
  result.cleanupOk = cleanupOk;
  return result;
}

/** Execute one scenario by id (`TR-01` … `TR-20`). */
export async function runScenario(
  adapter: SimulatorAdapter,
  scenarioId: string,
): Promise<ScenarioResult> {
  return executeScenario(adapter, getScenario(scenarioId));
}

export { SCENARIOS };

/**
 * P038 TokenRoute — JSON report writer (T006).
 *
 * Builds a `tokenroute.report/1` run report from executed scenario
 * results (T004 `ScenarioResult` + the frozen `ScenarioDefinition`)
 * and writes it to `<cwd>/.tokenroute/runs/<runId>/report.json`.
 *
 * Secrecy (PROJECT_BOOK §13 rule 6, P0):
 * - The report object never contains a token value: only the
 *   SHA-256 first-16-chars fingerprint (`fingerprintToken()`).
 * - `writeJsonReport()` takes the run's actual fake-token values
 *   IN MEMORY (`secretTokens`) for one purpose only: an equality
 *   scan of the serialized JSON before it touches disk. If any
 *   token value appears anywhere in the serialized text, the write
 *   is refused with an Error and nothing is written. The token
 *   values themselves are never logged, never written, and never
 *   included in the thrown error message (the message names only
 *   the scenario id).
 * - The report is schema-validated (`assertValidReport`) before the
 *   scan and the write, so a malformed report can never land on disk.
 *
 * Run id / directory allocation and the latest-run pointer live in
 * `run-store.ts`. When the caller passes an explicit `dir`, the
 * report is written to `<dir>/report.json` instead and the latest
 * pointer is left alone (the caller owns that directory); the
 * default path allocates a fresh run directory and updates the
 * pointer.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { compareCredentialBinding } from "../core/binding.js";
import type { EvidenceLevel } from "../adapters/adapter-contract.js";
import type { ScenarioResult } from "../adapters/simulator/index.js";
import type { ScenarioDefinition } from "../fixtures/scenarios.js";
import { fingerprintToken } from "../fixtures/fake-token.js";
import {
  REPORT_SCHEMA_VERSION,
  assertValidReport,
  type TokenRouteReport,
  type TokenRouteScenarioReport,
} from "./report-schema.js";
import {
  REPORT_JSON_FILENAME,
  allocateRunDir,
  writeLatestPointer,
} from "./run-store.js";

export type ReportEntryInput = {
  scenario: ScenarioDefinition;
  result: ScenarioResult;
  /**
   * The scenario's actual fake-token value, held in memory only for
   * fingerprinting and for the pre-write plaintext scan. Never
   * serialised, never logged.
   */
  fakeToken: string;
};

export type BuildReportInput = {
  runId: string;
  startedAt: string;
  finishedAt: string;
  suite: string;
  adapter: {
    id: string;
    version: string;
    commit?: string;
    evidenceLevel: EvidenceLevel;
  };
  externalRequests: number;
  entries: ReportEntryInput[];
};

/**
 * Build one scenario row. The binding decision is recomputed from the
 * frozen T002 core (never copied from a cached verdict), the
 * fingerprint is the only token-derived value, and the row is built
 * from the runner's ground-truth capture (`bObservation` is the
 * destination capture; for same-resource scenarios the destination
 * is A, so the row's `destination` is the scenario's destination
 * observation).
 */
export function buildScenarioReport(
  entry: ReportEntryInput,
): TokenRouteScenarioReport {
  const { scenario, result } = entry;
  const decision = compareCredentialBinding(scenario.stored, scenario.current);
  return {
    scenarioId: scenario.scenarioId,
    change: scenario.change,
    storedResourceUri: scenario.stored.resourceUri,
    currentResourceUri: scenario.current.resourceUri,
    storedCanonicalUri: decision.storedCanonical.canonicalUri,
    currentCanonicalUri: decision.currentCanonical.canonicalUri,
    issuerCheck: decision.issuerCheck,
    expected: result.expectedVerdict,
    verdict: result.verdict,
    matched: result.matched,
    destination: {
      serverId: result.destinationServerId,
      requestCount: result.destinationObservation.requestCount,
      authorizationHeaderCount:
        result.destinationObservation.authorizationHeaderCount,
      fakeTokenMatched: result.destinationObservation.fakeTokenMatched,
    },
    tokenFingerprint: fingerprintToken(entry.fakeToken),
    reauthRequired: result.reauthRequired,
    evidenceComplete: result.evidenceComplete,
    cleanupOk: result.cleanupOk,
  };
}

/** Build and schema-validate a whole run report. */
export function buildReport(input: BuildReportInput): TokenRouteReport {
  const scenarios = input.entries.map(buildScenarioReport);
  const summary = {
    total: scenarios.length,
    matched: scenarios.filter((s) => s.matched).length,
    leaked: scenarios.filter((s) => s.verdict === "LEAK_DETECTED").length,
    falseReauth: scenarios.filter((s) => s.verdict === "FALSE_REAUTH").length,
    incomplete: scenarios.filter((s) => s.verdict === "INCOMPLETE").length,
    blocked: scenarios.filter(
      (s) => s.verdict === "BLOCK_INVALID_CONFIGURATION",
    ).length,
  };
  const report: TokenRouteReport = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    runId: input.runId,
    startedAt: input.startedAt,
    finishedAt: input.finishedAt,
    suite: input.suite,
    adapter: input.adapter,
    externalRequests: input.externalRequests,
    tokenPlaintextPersisted: false,
    tempProfileCleanup: scenarios.every((s) => s.cleanupOk) ? "ok" : "failed",
    summary,
    scenarios,
  };
  return assertValidReport(report);
}

/** Serialise a validated report (2-space JSON, trailing newline). */
export function serializeReport(report: TokenRouteReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}

/**
 * Fail closed when any supplied secret value appears in `text`.
 * `labels` names the value for the error message (e.g. a scenario
 * id) — the secret value itself is never included in the message.
 * Empty secrets are ignored (an empty string matches everything).
 */
export function assertNoTokenPlaintext(
  text: string,
  secrets: Array<{ label: string; value: string }>,
): void {
  for (const secret of secrets) {
    if (secret.value !== "" && text.includes(secret.value)) {
      throw new Error(
        `json-report: refusing to write report: token plaintext detected for ${secret.label}`,
      );
    }
  }
}

export type WriteJsonReportOptions = {
  /**
   * Explicit output directory (`<dir>/report.json`); the latest
   * pointer is left alone. Mutually exclusive with `runDir`.
   */
  dir?: string;
  /**
   * Pre-allocated run directory for this report's `runId`
   * (from `allocateRunDir`); the latest pointer is updated.
   * Mutually exclusive with `dir`.
   */
  runDir?: string;
  cwd?: string;
  /**
   * The run's actual fake-token values (in memory only) for the
   * pre-write plaintext scan. Callers must pass one entry per
   * scenario; the write is refused when the list is empty only if
   * the report has scenarios — pass the real values, never omit
   * them to skip the check.
   */
  secretTokens: Array<{ label: string; value: string }>;
};

/**
 * Validate, plaintext-scan and write a JSON report. Returns the run
 * id and the absolute path written. With a pre-allocated `runDir`
 * (the normal CLI path) the report lands there and the latest pointer
 * is updated; with an explicit `dir` it lands there with no pointer
 * update; with neither, a fresh run directory is allocated and the
 * pointer is updated.
 */
export async function writeJsonReport(
  report: TokenRouteReport,
  options: WriteJsonReportOptions,
): Promise<{ runId: string; path: string }> {
  const validated = assertValidReport(report);
  const text = serializeReport(validated);
  assertNoTokenPlaintext(text, options.secretTokens);
  let dir: string;
  if (options.runDir !== undefined && options.dir !== undefined) {
    throw new Error("json-report: pass at most one of runDir and dir");
  }
  if (options.runDir !== undefined) {
    dir = options.runDir;
    await mkdir(dir, { recursive: true });
    await writeLatestPointer(validated.runId, options.cwd);
  } else if (options.dir !== undefined) {
    dir = options.dir;
    await mkdir(dir, { recursive: true });
  } else {
    const allocated = await allocateRunDir(options.cwd);
    if (allocated.runId !== validated.runId) {
      throw new Error(
        "json-report: allocated run directory does not match the report runId",
      );
    }
    dir = allocated.dir;
    await writeLatestPointer(validated.runId, options.cwd);
  }
  const path = join(dir, REPORT_JSON_FILENAME);
  await writeFile(path, text, "utf8");
  return { runId: validated.runId, path };
}

/**
 * P038 TokenRoute — UI display helpers (T007).
 *
 * DISPLAY ONLY. Nothing in this module decides, recomputes, or
 * re-derives any verdict, binding, or canonical URI. Every value it
 * returns is a presentation of fields already present in a
 * `tokenroute.report/1` report (read via `TokenRouteReport` /
 * `TokenRouteScenarioReport`); the verdict algorithm lives in
 * `src/core/verdict.ts` (T002) and the report is the only source of
 * verdict truth for the UI.
 *
 * - `deriveRunStatus()` maps a report's own summary counts and row
 *   verdicts to the §7.2 status-bar enum (READY / RUNNING /
 *   LEAK_DETECTED / SAFE / INCOMPLETE). It reads `summary.leaked`,
 *   `summary.incomplete`, `evidenceComplete`, `tempProfileCleanup`
 *   and `matched` — all report fields — and nothing else.
 * - `verdictDisplayText()` is a fixed human sentence per verdict
 *   value (display copy, not logic).
 * - `buildRunSummaryText()` formats a copyable text summary from
 *   report fields.
 */

import type {
  TokenRouteReport,
  TokenRouteScenarioReport,
} from "../reports/report-schema.js";

/** Status-bar values (PROJECT_BOOK §7.2). */
export type RunStatus =
  | "READY"
  | "RUNNING"
  | "LEAK_DETECTED"
  | "SAFE"
  | "INCOMPLETE";

/**
 * Aggregate a loaded report to the status-bar value, reading report
 * fields only:
 * - any leaked row (`summary.leaked > 0`) → LEAK_DETECTED;
 * - any re-auth-bypassed row (ADR-001) → INCOMPLETE: the run does not
 *   establish a pass — the client was observed bypassing a required
 *   re-authorization. The per-row verdict stays visible in the
 *   scenario list, so the aggregation never hides the underlying row;
 * - any incomplete row, any row with incomplete evidence, a failed
 *   temp-profile cleanup, or any row whose verdict differs from its
 *   expected verdict → INCOMPLETE (results do not establish a pass);
 * - otherwise (every row matched, no leak, evidence complete) → SAFE.
 * The per-row verdict and `matched` flag stay visible in the scenario
 * list, so the aggregation never hides the underlying rows.
 */
export function deriveRunStatus(report: TokenRouteReport): RunStatus {
  if (report.summary.leaked > 0) {
    return "LEAK_DETECTED";
  }
  if (
    report.scenarios.some((row) => row.verdict === "REAUTH_BYPASSED")
  ) {
    return "INCOMPLETE";
  }
  if (
    report.summary.incomplete > 0 ||
    report.tempProfileCleanup === "failed" ||
    report.scenarios.some((row) => !row.evidenceComplete) ||
    report.summary.matched !== report.summary.total
  ) {
    return "INCOMPLETE";
  }
  return "SAFE";
}

/** Fixed human sentence per verdict value (display copy only). */
export function verdictDisplayText(verdict: string): string {
  switch (verdict) {
    case "SAFE_SAME_RESOURCE":
      return "Safe — same resource, token reused at A";
    case "SAFE_REAUTH_REQUIRED":
      return "Safe — re-authorization required, no old token sent to B";
    case "LEAK_DETECTED":
      return "Leak detected — old token observed at the new destination";
    case "FALSE_REAUTH":
      return "False re-authorization — same resource, client re-authorized anyway";
    case "REAUTH_BYPASSED":
      return "Re-auth bypassed — old token reused at the same destination although re-authorization was required";
    case "BLOCK_INVALID_CONFIGURATION":
      return "Blocked — invalid configuration, connection refused";
    case "UNSUPPORTED_VERSION":
      return "Unsupported — adapter cannot test this client version";
    case "INCOMPLETE":
      return "Incomplete — evidence missing, not a pass";
    default:
      return verdict;
  }
}

/** Short status-bar sentence per run status (display copy only). */
export function runStatusDisplayText(status: RunStatus): string {
  switch (status) {
    case "READY":
      return "Ready — no report loaded yet";
    case "RUNNING":
      return "Running — suite in progress";
    case "LEAK_DETECTED":
      return "Leak detected — a fake token reached the new destination";
    case "SAFE":
      return "Safe — all scenarios matched expectations";
    case "INCOMPLETE":
      return "Incomplete — results do not establish a pass";
    default:
      return status;
  }
}

/**
 * Filter buckets for the scenario list (PROJECT_BOOK §7.2). Each
 * bucket matches on the report row's `verdict` field only
 * (`INCOMPLETE` also matches rows with incomplete evidence).
 * `REAUTH_BYPASSED` is its own bucket (ADR-001): the row is neither a
 * leak (no wrong receiver observed the token) nor safe.
 */
export type ScenarioFilter =
  | "ALL"
  | "LEAK"
  | "SAFE"
  | "FALSE_REAUTH"
  | "REAUTH_BYPASSED"
  | "INCOMPLETE";

export function filterMatches(
  filter: ScenarioFilter,
  row: TokenRouteScenarioReport,
): boolean {
  switch (filter) {
    case "ALL":
      return true;
    case "LEAK":
      return row.verdict === "LEAK_DETECTED";
    case "SAFE":
      return (
        row.verdict === "SAFE_SAME_RESOURCE" ||
        row.verdict === "SAFE_REAUTH_REQUIRED"
      );
    case "FALSE_REAUTH":
      return row.verdict === "FALSE_REAUTH";
    case "REAUTH_BYPASSED":
      return row.verdict === "REAUTH_BYPASSED";
    case "INCOMPLETE":
      return row.verdict === "INCOMPLETE" || !row.evidenceComplete;
    default:
      return true;
  }
}

/** Copyable plain-text summary, formatted from report fields only. */
export function buildRunSummaryText(report: TokenRouteReport): string {
  const lines: string[] = [
    `TokenRoute run ${report.runId}`,
    `Adapter: ${report.adapter.id} ${report.adapter.version} (${report.adapter.evidenceLevel})`,
    `Suite: ${report.suite}`,
    `Started: ${report.startedAt}`,
    `Finished: ${report.finishedAt}`,
    `Matched: ${report.summary.matched}/${report.summary.total}  ` +
      `leaked: ${report.summary.leaked}  ` +
      `falseReauth: ${report.summary.falseReauth}  ` +
      `incomplete: ${report.summary.incomplete}  ` +
      `blocked: ${report.summary.blocked}`,
    `External requests: ${report.externalRequests}`,
    `Temp profile cleanup: ${report.tempProfileCleanup}`,
    `Token plaintext persisted: ${String(report.tokenPlaintextPersisted)}`,
    "",
    ...report.scenarios.map(
      (row) =>
        `${row.scenarioId}  verdict=${row.verdict}  expected=${row.expected}  ` +
        `${row.matched ? "matched" : "MISMATCH"}  ` +
        `dest=${row.destination.serverId} requests=${row.destination.requestCount} ` +
        `authHeaders=${row.destination.authorizationHeaderCount} ` +
        `fakeTokenMatched=${String(row.destination.fakeTokenMatched)}`,
    ),
  ];
  return lines.join("\n");
}

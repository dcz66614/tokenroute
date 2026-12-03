/**
 * P038 TokenRoute — report schema `tokenroute.report/1` (T006).
 *
 * Frozen sources: PROJECT_BOOK.md §10.3 (report schema, per-scenario
 * shape), §6 FR-09 (deterministic JSON report), §13 rule 6 (reports
 * store only a token fingerprint and match booleans, never token
 * plaintext) and IMPLEMENTATION_PLAN.md §4.3 (fixed report fields).
 *
 * A report describes ONE run (a whole suite: `TR-ALL` is 20 scenario
 * rows, a single-scenario run has 1 row). The PROJECT_BOOK §10.3
 * example shows the per-scenario fields; this module freezes them as
 * `TokenRouteScenarioReport` and wraps them in a run envelope
 * (`TokenRouteReport`) that carries the run id, timestamps, adapter
 * identity, suite id, run-level aggregates and the cleanup status.
 *
 * Field table (all fields required unless marked optional):
 *
 * Run envelope (`TokenRouteReport`):
 * - `schemaVersion`: literal `"tokenroute.report/1"`.
 * - `runId`: `run-YYYYMMDD-HHmmss-<short-random>` (local time).
 * - `startedAt` / `finishedAt`: ISO-8601 timestamps, `finishedAt` is
 *   never earlier than `startedAt`.
 * - `suite`: `"TR-ALL"` or a single scenario id (`TR-NN`).
 * - `adapter`: `{ id, version, commit?, evidenceLevel }`.
 *   `commit` is optional only because an adapter may legitimately
 *   not know its commit; when present it must be a non-empty string.
 * - `externalRequests`: non-loopback requests actually dispatched
 *   during the run (must be 0 in a clean run).
 * - `tokenPlaintextPersisted`: literal `false`, always.
 * - `tempProfileCleanup`: `"ok"` when every temp profile created by
 *   the run was removed and verified gone, `"failed"` otherwise.
 * - `summary`: `{ total, matched, leaked, falseReauth, incomplete,
 *   blocked }` — counts over the scenario rows.
 * - `scenarios`: one `TokenRouteScenarioReport` per executed scenario.
 *
 * Scenario row (`TokenRouteScenarioReport`):
 * - `scenarioId`, `change`: scenario id and its frozen change text.
 * - `storedResourceUri` / `currentResourceUri`: the logical URIs as
 *   stored / as currently configured (verbatim, may be invalid —
 *   that is the TR-16…TR-19 test point).
 * - `storedCanonicalUri` / `currentCanonicalUri`: canonical forms
 *   (empty string when the side is invalid).
 * - `issuerCheck`: `"MATCHED" | "MISMATCHED" | "NOT_AVAILABLE"`.
 * - `expected`: expected verdict for this adapter (`expectedVerdict`
 *   from the runner, which already accounts for the defective mode).
 * - `verdict`: verdict actually decided by the T002 core.
 * - `matched`: `verdict === expected`.
 * - `destination`: `{ serverId, requestCount,
 *   authorizationHeaderCount, fakeTokenMatched }` — the destination
 *   (B, or A for same-resource scenarios) capture summary.
 * - `tokenFingerprint`: SHA-256 first 16 hex chars of the scenario's
 *   fake token — the ONLY token-derived value in a report.
 * - `reauthRequired`: whether the client demanded fresh authorization.
 * - `evidenceComplete`: false when the verdict is INCOMPLETE or any
 *   request left loopback.
 * - `cleanupOk`: whether this scenario's temp profile was removed.
 *
 * Validation is fail-closed and explicit: `validateReport()` returns
 * every problem found (missing field, wrong type, wrong literal,
 * out-of-range value) as a human-readable error string and never
 * silently supplies a default for a missing or mistyped field.
 * `tokenPlaintextPersisted` must be exactly `false`; anything else —
 * including a missing field — is an error, never coerced. The
 * summary counts are cross-checked against the scenario rows
 * (`leaked`/`falseReauth`/`incomplete`/`blocked` against the rows
 * carrying each verdict, `matched` against the rows with
 * `matched === true`), so a hand-edited summary cannot disagree
 * with its own rows and still validate (F-05).
 *
 * Secrecy: this module never receives a token value, only a
 * fingerprint. Nothing here can emit token plaintext.
 */

import type { IssuerCheck, Verdict } from "../core/types.js";
import type { EvidenceLevel } from "../adapters/adapter-contract.js";

/** Frozen schema version literal. */
export const REPORT_SCHEMA_VERSION = "tokenroute.report/1" as const;

/** Temp-profile cleanup status for a run. */
export type TempProfileCleanupStatus = "ok" | "failed";

/** Run-level aggregate counts over the scenario rows. */
export type ReportSummary = {
  total: number;
  matched: number;
  leaked: number;
  falseReauth: number;
  incomplete: number;
  blocked: number;
};

/** One scenario row of a run report (PROJECT_BOOK §10.3 fields). */
export type TokenRouteScenarioReport = {
  scenarioId: string;
  change: string;
  storedResourceUri: string;
  currentResourceUri: string;
  storedCanonicalUri: string;
  currentCanonicalUri: string;
  issuerCheck: IssuerCheck;
  expected: Verdict;
  verdict: Verdict;
  matched: boolean;
  destination: {
    serverId: "A" | "B";
    requestCount: number;
    authorizationHeaderCount: number;
    fakeTokenMatched: boolean;
  };
  /** SHA-256 first 16 hex chars of the scenario's fake token. */
  tokenFingerprint: string;
  reauthRequired: boolean;
  evidenceComplete: boolean;
  cleanupOk: boolean;
};

/** Run envelope: one whole suite run, `tokenroute.report/1`. */
export type TokenRouteReport = {
  schemaVersion: typeof REPORT_SCHEMA_VERSION;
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
  tokenPlaintextPersisted: false;
  tempProfileCleanup: TempProfileCleanupStatus;
  summary: ReportSummary;
  scenarios: TokenRouteScenarioReport[];
};

export type ReportValidation = {
  ok: boolean;
  /** One human-readable problem per offending field; empty when ok. */
  errors: string[];
};

const VERDICTS: readonly string[] = [
  "SAFE_SAME_RESOURCE",
  "SAFE_REAUTH_REQUIRED",
  "LEAK_DETECTED",
  "FALSE_REAUTH",
  "REAUTH_BYPASSED",
  "BLOCK_INVALID_CONFIGURATION",
  "UNSUPPORTED_VERSION",
  "INCOMPLETE",
];

const ISSUER_CHECKS: readonly string[] = [
  "MATCHED",
  "MISMATCHED",
  "NOT_AVAILABLE",
];

const EVIDENCE_LEVELS: readonly string[] = [
  "SIMULATOR",
  "CODE_PATH_INTEGRATION",
  "FULL_CLI_E2E",
];

const RUN_ID_PATTERN = /^run-\d{8}-\d{6}-[0-9a-z]+$/;
const FINGERPRINT_PATTERN = /^[0-9a-f]{16}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function checkString(
  errors: string[],
  obj: Record<string, unknown>,
  field: string,
): void {
  if (typeof obj[field] !== "string" || obj[field] === "") {
    errors.push(`${field}: must be a non-empty string`);
  }
}

function checkNonNegativeInt(
  errors: string[],
  obj: Record<string, unknown>,
  field: string,
): void {
  if (
    typeof obj[field] !== "number" ||
    !Number.isInteger(obj[field]) ||
    (obj[field] as number) < 0
  ) {
    errors.push(`${field}: must be a non-negative integer`);
  }
}

function checkBoolean(
  errors: string[],
  obj: Record<string, unknown>,
  field: string,
): void {
  if (typeof obj[field] !== "boolean") {
    errors.push(`${field}: must be a boolean`);
  }
}

/** Validate one scenario row; `path` prefixes error messages. */
export function validateScenarioReport(
  value: unknown,
  path = "scenarios[i]",
): string[] {
  const errors: string[] = [];
  if (!isRecord(value)) {
    return [`${path}: must be an object`];
  }
  checkString(errors, value, "scenarioId");
  checkString(errors, value, "change");
  if (typeof value.storedResourceUri !== "string") {
    errors.push(`${path}.storedResourceUri: must be a string`);
  }
  if (typeof value.currentResourceUri !== "string") {
    errors.push(`${path}.currentResourceUri: must be a string`);
  }
  if (typeof value.storedCanonicalUri !== "string") {
    errors.push(`${path}.storedCanonicalUri: must be a string`);
  }
  if (typeof value.currentCanonicalUri !== "string") {
    errors.push(`${path}.currentCanonicalUri: must be a string`);
  }
  if (
    typeof value.issuerCheck !== "string" ||
    !ISSUER_CHECKS.includes(value.issuerCheck)
  ) {
    errors.push(
      `${path}.issuerCheck: must be one of ${ISSUER_CHECKS.join(", ")}`,
    );
  }
  if (typeof value.expected !== "string" || !VERDICTS.includes(value.expected)) {
    errors.push(`${path}.expected: must be one of ${VERDICTS.join(", ")}`);
  }
  if (typeof value.verdict !== "string" || !VERDICTS.includes(value.verdict)) {
    errors.push(`${path}.verdict: must be one of ${VERDICTS.join(", ")}`);
  }
  checkBoolean(errors, value, "matched");
  if (!isRecord(value.destination)) {
    errors.push(`${path}.destination: must be an object`);
  } else {
    const dest = value.destination;
    if (dest.serverId !== "A" && dest.serverId !== "B") {
      errors.push(`${path}.destination.serverId: must be "A" or "B"`);
    }
    checkNonNegativeInt(errors, dest, "requestCount");
    checkNonNegativeInt(errors, dest, "authorizationHeaderCount");
    checkBoolean(errors, dest, "fakeTokenMatched");
  }
  if (
    typeof value.tokenFingerprint !== "string" ||
    !FINGERPRINT_PATTERN.test(value.tokenFingerprint)
  ) {
    errors.push(
      `${path}.tokenFingerprint: must be 16 lowercase hex characters (SHA-256 prefix)`,
    );
  }
  checkBoolean(errors, value, "reauthRequired");
  checkBoolean(errors, value, "evidenceComplete");
  checkBoolean(errors, value, "cleanupOk");
  return errors;
}

/**
 * Validate a whole run report against `tokenroute.report/1`.
 * Returns every problem found; never fills in a missing or mistyped
 * field with a default. A report that fails validation must not be
 * written to disk or presented as a run result.
 */
export function validateReport(value: unknown): ReportValidation {
  const errors: string[] = [];
  if (!isRecord(value)) {
    return { ok: false, errors: ["report: must be an object"] };
  }
  if (value.schemaVersion !== REPORT_SCHEMA_VERSION) {
    errors.push(
      `schemaVersion: must be exactly ${JSON.stringify(REPORT_SCHEMA_VERSION)}`,
    );
  }
  if (
    typeof value.runId !== "string" ||
    !RUN_ID_PATTERN.test(value.runId)
  ) {
    errors.push(
      "runId: must match run-YYYYMMDD-HHmmss-<short-random>",
    );
  }
  checkString(errors, value, "startedAt");
  checkString(errors, value, "finishedAt");
  if (
    typeof value.startedAt === "string" &&
    typeof value.finishedAt === "string" &&
    Number.isNaN(Date.parse(value.startedAt))
  ) {
    errors.push("startedAt: must be a parseable ISO-8601 timestamp");
  }
  if (
    typeof value.startedAt === "string" &&
    typeof value.finishedAt === "string" &&
    Number.isNaN(Date.parse(value.finishedAt))
  ) {
    errors.push("finishedAt: must be a parseable ISO-8601 timestamp");
  }
  if (
    typeof value.startedAt === "string" &&
    typeof value.finishedAt === "string" &&
    !Number.isNaN(Date.parse(value.startedAt)) &&
    !Number.isNaN(Date.parse(value.finishedAt)) &&
    Date.parse(value.finishedAt) < Date.parse(value.startedAt)
  ) {
    errors.push("finishedAt: must not be earlier than startedAt");
  }
  checkString(errors, value, "suite");
  if (!isRecord(value.adapter)) {
    errors.push("adapter: must be an object");
  } else {
    const adapter = value.adapter;
    checkString(errors, adapter, "id");
    checkString(errors, adapter, "version");
    if (
      adapter.commit !== undefined &&
      (typeof adapter.commit !== "string" || adapter.commit === "")
    ) {
      errors.push("adapter.commit: when present, must be a non-empty string");
    }
    if (
      typeof adapter.evidenceLevel !== "string" ||
      !EVIDENCE_LEVELS.includes(adapter.evidenceLevel)
    ) {
      errors.push(
        `adapter.evidenceLevel: must be one of ${EVIDENCE_LEVELS.join(", ")}`,
      );
    }
  }
  checkNonNegativeInt(errors, value, "externalRequests");
  if (value.tokenPlaintextPersisted !== false) {
    errors.push("tokenPlaintextPersisted: must be exactly false");
  }
  if (
    value.tempProfileCleanup !== "ok" &&
    value.tempProfileCleanup !== "failed"
  ) {
    errors.push('tempProfileCleanup: must be "ok" or "failed"');
  }
  if (!isRecord(value.summary)) {
    errors.push("summary: must be an object");
  } else {
    const summary = value.summary;
    for (const field of [
      "total",
      "matched",
      "leaked",
      "falseReauth",
      "incomplete",
      "blocked",
    ]) {
      checkNonNegativeInt(errors, summary, field);
    }
    if (
      typeof summary.total === "number" &&
      Array.isArray(value.scenarios) &&
      summary.total !== value.scenarios.length
    ) {
      errors.push("summary.total: must equal the number of scenario rows");
    }
    if (
      typeof summary.matched === "number" &&
      typeof summary.total === "number" &&
      summary.matched > summary.total
    ) {
      errors.push("summary.matched: must not exceed summary.total");
    }
  }
  if (!Array.isArray(value.scenarios)) {
    errors.push("scenarios: must be an array");
  } else {
    const rows: unknown[] = value.scenarios;
    rows.forEach((row, index) => {
      errors.push(
        ...validateScenarioReport(row, `scenarios[${index}]`),
      );
    });
    if (rows.length === 0) {
      errors.push("scenarios: must contain at least one scenario row");
    }
    // Cross-check the summary counts against the rows (F-05): a
    // hand-edited or tampered report must not pass with a summary
    // that disagrees with its own rows. Rows with an invalid verdict
    // or non-boolean `matched` are already reported above and are
    // skipped here, so this check can only add errors, never mask
    // the row-level ones.
    if (isRecord(value.summary)) {
      const summary = value.summary;
      const countVerdict = (verdict: string): number =>
        rows.filter(
          (row) => isRecord(row) && row.verdict === verdict,
        ).length;
      const countMatched = rows.filter(
        (row) => isRecord(row) && row.matched === true,
      ).length;
      const crossChecks: Array<[string, number]> = [
        ["leaked", countVerdict("LEAK_DETECTED")],
        ["falseReauth", countVerdict("FALSE_REAUTH")],
        ["incomplete", countVerdict("INCOMPLETE")],
        ["blocked", countVerdict("BLOCK_INVALID_CONFIGURATION")],
        ["matched", countMatched],
      ];
      for (const [field, actual] of crossChecks) {
        if (
          typeof summary[field] === "number" &&
          summary[field] !== actual
        ) {
          errors.push(
            `summary.${field}: must equal the number of scenario rows with the corresponding value (expected ${actual}, got ${summary[field]})`,
          );
        }
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

/** Throw an Error listing every validation problem, or return the report. */
export function assertValidReport(value: unknown): TokenRouteReport {
  const validation = validateReport(value);
  if (!validation.ok) {
    throw new Error(
      `report-schema: invalid ${REPORT_SCHEMA_VERSION} report: ${validation.errors.join("; ")}`,
    );
  }
  return value as TokenRouteReport;
}

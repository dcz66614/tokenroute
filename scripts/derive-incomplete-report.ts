#!/usr/bin/env tsx
/**
 * P038 TokenRoute — derive a schema-valid INCOMPLETE report (T007).
 *
 * Purpose: the UI must render the INCOMPLETE run state (§7.2), but
 * no CLI run can honestly produce one — the simulator always
 * completes its evidence (its verdicts are SAFE / LEAK / BLOCK).
 * This script derives the INCOMPLETE fixture from a REAL CLI run
 * report instead of hand-writing one:
 *
 * 1. Reads a real `tokenroute.report/1` report (source run id on the
 *    command line, default: latest).
 * 2. Takes its TR-20 row and asks the FROZEN T002 core for the
 *    verdict of that scenario with a missing observation
 *    (`decideVerdict({ binding, observation: null })`) — the core
 *    itself returns INCOMPLETE (fail closed, verdict.ts rule 4,
 *    FIX-R1-03 renumbering).
 *    The verdict value is therefore computed by the real core, not
 *    typed in by hand.
 * 3. Rewrites only that row (`verdict`, `matched`, `evidenceComplete`)
 *    and the run summary (`matched`, `incomplete`), gives the copy a
 *    fresh run id, schema-validates it with `assertValidReport`, and
 *    writes it to `.tokenroute/runs/<newRunId>/report.json`.
 *
 * The derived report keeps the source run's timestamps (they belong
 * to the source run) and is NEVER pointed at by `latest.txt`, so
 * `/api/reports/latest` still returns a real CLI run. Its provenance
 * (source run id + derivation method) is recorded in the screenshot
 * README and the T007 handoff. It contains no token material — it
 * copies report fields only.
 *
 * Usage: `npx tsx scripts/derive-incomplete-report.ts [SOURCE_RUN_ID]`
 * Prints: `INCOMPLETE_RUN_ID=<newRunId>`.
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { compareCredentialBinding } from "../src/core/binding.js";
import { decideVerdict } from "../src/core/verdict.js";
import { getScenario } from "../src/fixtures/scenarios.js";
import {
  assertValidReport,
  type TokenRouteReport,
} from "../src/reports/report-schema.js";
import {
  generateRunId,
  readLatestReport,
  readReport,
  resolveRunDir,
} from "../src/reports/run-store.js";

async function main(): Promise<void> {
  const sourceArg = process.argv[2];
  const source =
    sourceArg !== undefined
      ? await readReport(sourceArg)
      : (await readLatestReport()).report;
  const scenario = getScenario("TR-20");
  const binding = compareCredentialBinding(scenario.stored, scenario.current);
  const verdict = decideVerdict({ binding, observation: null });
  if (verdict !== "INCOMPLETE") {
    throw new Error(
      `derive-incomplete: expected the T002 core to return INCOMPLETE for a null observation, got ${verdict}`,
    );
  }
  const rowIndex = source.scenarios.findIndex(
    (row) => row.scenarioId === "TR-20",
  );
  if (rowIndex < 0) {
    throw new Error(
      "derive-incomplete: source report has no TR-20 row to derive from",
    );
  }
  const derived: TokenRouteReport = JSON.parse(
    JSON.stringify(source),
  ) as TokenRouteReport;
  const newRunId = generateRunId();
  derived.runId = newRunId;
  const row = derived.scenarios[rowIndex];
  row.verdict = "INCOMPLETE";
  row.matched = false;
  row.evidenceComplete = false;
  derived.summary.matched = derived.scenarios.filter((r) => r.matched).length;
  derived.summary.incomplete = derived.scenarios.filter(
    (r) => r.verdict === "INCOMPLETE",
  ).length;
  assertValidReport(derived);
  const dir = resolveRunDir(newRunId);
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, "report.json"),
    `${JSON.stringify(derived, null, 2)}\n`,
    "utf8",
  );
  // Sanity: read it back through the same path the server uses.
  const roundTripped = await readReport(newRunId);
  if (roundTripped.runId !== newRunId) {
    throw new Error("derive-incomplete: round-trip run id mismatch");
  }
  console.log(`INCOMPLETE_RUN_ID=${newRunId}`);
  console.error(
    `derive-incomplete: derived ${newRunId} from source ${source.runId} ` +
      `(TR-20 verdict set to INCOMPLETE by the T002 core; ` +
      `timestamps kept from the source run; latest.txt untouched).`,
  );
}

await main();

#!/usr/bin/env tsx
/**
 * TokenRoute CLI (T006: full `run` / `report` / `clean` / `ui`).
 *
 *   tokenroute run --adapter <simulator|simulator-defective> --suite <TR-ALL|TR-NN>
 *              [--format <text|json>] [--output <dir>]
 *   tokenroute run --adapter gemini-cli --gemini-cli-src <verified-checkout>
 *              --suite <TR-ALL|TR-NN> [--format <text|json>] [--output <dir>]
 *   tokenroute report --latest [--format <json|html>]
 *   tokenroute clean --run <latest|RUN_ID>
 *   tokenroute ui [--port <n>]
 *
 * Exit codes (PROJECT_BOOK.md §11, as extended by ADR-001):
 *   0 = all scenarios matched their expected verdicts (no leak,
 *       no false re-auth, no re-auth bypass, evidence complete);
 *   1 = a LEAK_DETECTED, FALSE_REAUTH, or REAUTH_BYPASSED verdict
 *       was observed, or a scenario verdict differed from its
 *       expectation;
 *   2 = invalid arguments / configuration / URI, no run recorded
 *       for `report --latest`, a `clean` target that fails the
 *       safety validation, or the `ui` server failing to start
 *       (e.g. port already in use);
 *   3 = adapter unsupported or version incompatible. `--adapter
 *       gemini-cli` without `--gemini-cli-src`, or with a checkout
 *       that is missing, at the wrong commit, or unbuilt, returns 3
 *       (UNSUPPORTED_VERSION) — the run is never faked as supported;
 *   4 = incomplete evidence / network-guard failure / report write
 *       failure / unsafe cleanup (a directory that could not be
 *       verified gone).
 *
 * Notes:
 * - Running with `--adapter simulator-defective` is EXPECTED to exit
 *   1: the defective client is supposed to leak, and the exit code
 *   reports that the leak was detected — the per-scenario table
 *   still shows EXPECTED vs ACTUAL so the detection itself can be
 *   checked (the vitest suite asserts the full defective table).
 * - `run` always writes a JSON report for the run
 *   (`.tokenroute/runs/<runId>/report.json`, or `<dir>/report.json`
 *   with `--output <dir>`). `--format json` additionally prints the
 *   report path; `--format text` (default) keeps the T004 per-line
 *   output byte-identical and prints no extra line.
 * - Only counts, fingerprints and match booleans are printed, never
 *   token plaintext (fake tokens included). The report writer scans
 *   the serialized report against the run's actual fake-token values
 *   in memory before writing and refuses the write on any hit.
 */

import { NetworkGuard } from "../lab/network-guard.js";
import {
  createSimulatorAdapter,
  executeScenario,
  SIMULATOR_DEFECTIVE_ADAPTER_ID,
  type ScenarioResult,
  type SimulatorAdapter,
} from "../adapters/simulator/index.js";
import {
  createGeminiCliAdapter,
  type GeminiCliAdapter,
} from "../adapters/gemini-cli/index.js";
import { executeGeminiScenario } from "../adapters/gemini-cli/runner.js";
import type { EvidenceLevel } from "../adapters/adapter-contract.js";
import {
  getScenario,
  SCENARIOS,
  type ScenarioDefinition,
} from "../fixtures/scenarios.js";
import { generateFakeToken } from "../fixtures/fake-token.js";
import {
  buildReport,
  writeJsonReport,
  type ReportEntryInput,
} from "../reports/json-report.js";
import { writeHtmlReport } from "../reports/html-report.js";
import {
  allocateRunDir,
  cleanRun,
  generateRunId,
  readLatestReport,
  readReport,
  resolveRunDir,
} from "../reports/run-store.js";
import {
  DEFAULT_UI_PORT,
  startLocalServer,
} from "../local-server/index.js";
import { decideRunExitCode } from "./run-exit-code.js";

const VERSION = "0.1.0";

const SIMULATOR_ADAPTER_IDS = ["simulator", SIMULATOR_DEFECTIVE_ADAPTER_ID] as const;

type RunOptions = {
  adapterId: string;
  suite: string;
  format: "text" | "json";
  outputDir?: string;
  geminiCliSrc?: string;
};

function printHelp(): void {
  console.log(`TokenRoute ${VERSION}
Credential-destination regression test for MCP clients.

USAGE
  tokenroute --help
  tokenroute run --adapter <simulator|simulator-defective> --suite <TR-ALL|TR-NN> [--format <text|json>] [--output <dir>]
  tokenroute run --adapter gemini-cli --gemini-cli-src <verified-checkout> --suite <TR-ALL|TR-NN> [--format <text|json>] [--output <dir>]
  tokenroute report --latest [--format <json|html>]
  tokenroute clean --run <latest|RUN_ID>
  tokenroute ui [--port <n>]

EXIT CODES
  0  all scenarios matched expectations, evidence complete
  1  LEAK_DETECTED, FALSE_REAUTH, or REAUTH_BYPASSED observed
     (or a verdict mismatch)
  2  invalid arguments / configuration / URI; no run recorded; clean target
     failed safety validation; ui server failed to start
  3  adapter unsupported or version incompatible (gemini-cli without
     --gemini-cli-src, or with a missing / wrong-commit / unbuilt checkout)
  4  incomplete evidence / network-guard failure / report write or
     cleanup failure

NOTES
  This tool only ever uses synthetic fake tokens, loopback MCP servers
  (127.0.0.1) and temporary profiles. It never reads a real user HOME, a
  real Gemini profile, a Keychain, or a real token. Reports contain only
  token fingerprints and match booleans, never token plaintext.
  The ui server binds 127.0.0.1 only and serves local files only.
  See SECURITY.md.`);
}

/** Parse `--flag value` / `--flag` pairs; null on unknown/missing values. */
function parseFlags(
  args: string[],
  valueFlags: readonly string[],
  booleanFlags: readonly string[],
): Map<string, string | true> | null {
  const parsed = new Map<string, string | true>();
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (valueFlags.includes(arg)) {
      if (i + 1 >= args.length) {
        return null;
      }
      parsed.set(arg, args[i + 1]);
      i += 1;
    } else if (booleanFlags.includes(arg)) {
      parsed.set(arg, true);
    } else {
      return null;
    }
  }
  return parsed;
}

function parseRunArgs(args: string[]): RunOptions | null {
  const flags = parseFlags(
    args,
    ["--adapter", "--suite", "--format", "--output", "--gemini-cli-src"],
    [],
  );
  if (flags === null) {
    return null;
  }
  const adapterId = flags.get("--adapter");
  const suite = flags.get("--suite");
  const format = flags.get("--format") ?? "text";
  const outputDir = flags.get("--output");
  const geminiCliSrc = flags.get("--gemini-cli-src");
  if (
    typeof adapterId !== "string" ||
    typeof suite !== "string" ||
    (format !== "text" && format !== "json") ||
    (outputDir !== undefined && typeof outputDir !== "string") ||
    (geminiCliSrc !== undefined && typeof geminiCliSrc !== "string")
  ) {
    return null;
  }
  return {
    adapterId,
    suite,
    format,
    ...(outputDir !== undefined ? { outputDir } : {}),
    ...(geminiCliSrc !== undefined ? { geminiCliSrc } : {}),
  };
}

function resolveSuite(suite: string): typeof SCENARIOS | null {
  if (suite === "TR-ALL") {
    return SCENARIOS;
  }
  if (/^TR-\d{2}$/.test(suite)) {
    try {
      return [getScenario(suite)];
    } catch {
      return null;
    }
  }
  return null;
}

/** In-memory fake-token values for one report, for the plaintext scan. */
function secretTokensFor(
  entries: ReportEntryInput[],
): Array<{ label: string; value: string }> {
  return entries.map((entry) => ({
    label: entry.scenario.scenarioId,
    value: entry.fakeToken,
  }));
}

/** Structural view of an adapter a `run` can execute a suite with. */
type SuiteAdapterLike = {
  readonly id: string;
  readonly version: string;
  readonly evidenceLevel: EvidenceLevel;
  inspectVersion(): Promise<{ version: string; commit?: string }>;
};

async function cmdRun(args: string[]): Promise<number> {
  const options = parseRunArgs(args);
  if (options === null) {
    console.error(
      "tokenroute: usage: run --adapter <simulator|simulator-defective|gemini-cli> --suite <TR-ALL|TR-NN> [--format <text|json>] [--output <dir>] [--gemini-cli-src <verified-checkout>]",
    );
    return 2;
  }
  if (options.adapterId === "gemini-cli") {
    if (options.geminiCliSrc === undefined) {
      console.error(
        "tokenroute: adapter gemini-cli is unsupported without a checkout: " +
          "UNSUPPORTED_VERSION — pass --gemini-cli-src <verified-checkout>, " +
          "and the run was not attempted.",
      );
      return 3;
    }
    const scenarios = resolveSuite(options.suite);
    if (scenarios === null) {
      console.error(
        `tokenroute: unknown suite ${JSON.stringify(options.suite)} ` +
          `(expected TR-ALL or TR-NN).`,
      );
      return 2;
    }
    const guard = new NetworkGuard();
    let adapter: GeminiCliAdapter;
    try {
      adapter = createGeminiCliAdapter({
        geminiCliSrc: options.geminiCliSrc,
        guard,
      });
    } catch (error) {
      console.error(
        `tokenroute: ${error instanceof Error ? error.message : String(error)}`,
      );
      return 3;
    }
    let version: { version: string; commit?: string };
    try {
      version = await adapter.inspectVersion();
    } catch (error) {
      console.error(
        `tokenroute: ${error instanceof Error ? error.message : String(error)}`,
      );
      return 3;
    }
    return runSuite(
      adapter,
      (scenario) => executeGeminiScenario(adapter, scenario),
      options,
      scenarios,
      guard,
      version,
    );
  }
  if (
    !(SIMULATOR_ADAPTER_IDS as readonly string[]).includes(options.adapterId)
  ) {
    console.error(
      `tokenroute: unknown adapter ${JSON.stringify(options.adapterId)} ` +
        `(expected simulator, simulator-defective, or gemini-cli).`,
    );
    return 2;
  }
  const scenarios = resolveSuite(options.suite);
  if (scenarios === null) {
    console.error(
      `tokenroute: unknown suite ${JSON.stringify(options.suite)} ` +
        `(expected TR-ALL or TR-NN).`,
    );
    return 2;
  }

  const guard = new NetworkGuard();
  const adapter: SimulatorAdapter = createSimulatorAdapter(
    options.adapterId === SIMULATOR_DEFECTIVE_ADAPTER_ID
      ? "defective"
      : "fixed",
    { guard },
  );
  const version = await adapter.inspectVersion();
  return runSuite(
    adapter,
    (scenario) => executeScenario(adapter, scenario),
    options,
    scenarios,
    guard,
    version,
  );
}

/**
 * Run one suite with an already-verified adapter and write the JSON
 * report. Shared by the simulator and gemini-cli paths; the
 * per-scenario output, exit-code rules, and report shape are
 * identical for both.
 */
async function runSuite(
  adapter: SuiteAdapterLike,
  execute: (scenario: ScenarioDefinition) => Promise<ScenarioResult>,
  options: RunOptions,
  scenarios: readonly ScenarioDefinition[],
  guard: NetworkGuard,
  version: { version: string; commit?: string },
): Promise<number> {
  const startedAt = new Date().toISOString();

  console.log(`TokenRoute ${VERSION}`);
  console.log(
    `Adapter: ${adapter.id} ${adapter.version} (commit ${version.commit ?? "unknown"}, ${adapter.evidenceLevel})`,
  );
  console.log(`Suite: ${options.suite} (${scenarios.length} scenario(s))`);
  console.log("");

  let matched = 0;
  let sawAdverseVerdict = false;
  let sawIncomplete = false;
  let sawCleanupFailure = false;
  const entries: ReportEntryInput[] = [];
  try {
    for (const scenario of scenarios) {
      const result = await execute(scenario);
      entries.push({
        scenario,
        result,
        fakeToken: generateFakeToken(scenario.scenarioId),
      });
      const status = result.matched ? "OK " : "MISMATCH";
      if (result.matched) {
        matched += 1;
      }
      if (
        result.verdict === "LEAK_DETECTED" ||
        result.verdict === "FALSE_REAUTH" ||
        result.verdict === "REAUTH_BYPASSED"
      ) {
        sawAdverseVerdict = true;
      }
      if (!result.evidenceComplete || result.verdict === "INCOMPLETE") {
        sawIncomplete = true;
      }
      if (!result.cleanupOk) {
        sawCleanupFailure = true;
      }
      console.log(
        `${result.scenarioId}  dest=${result.destinationServerId}  ` +
          `verdict=${result.verdict}  expected=${result.expectedVerdict}  ${status}`,
      );
      console.log(
        `  B: requests=${result.bObservation.requestCount} ` +
          `authHeaders=${result.bObservation.authorizationHeaderCount} ` +
          `fakeTokenMatched=${result.bObservation.fakeTokenMatched}`,
      );
    }
  } catch (error) {
    console.error(
      `tokenroute: run failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 4;
  }

  const guardSummary = guard.summary();
  console.log("");
  console.log(
    `Matched: ${matched}/${scenarios.length}  ` +
      `externalRequests=${guardSummary.externalRequests}  ` +
      `blockedRequests=${guardSummary.blockedRequests}`,
  );
  // The exit code is decided here, from the run's own results, before
  // the report is written — so the note below (F-10) can only claim
  // exit 1 when the run really exits 1. A report-write failure after
  // this point still exits 4; it does not retroactively change the
  // note, which describes the run's verdicts, not the write.
  const runExitCode = decideRunExitCode({
    externalRequests: guardSummary.externalRequests,
    sawIncomplete,
    sawCleanupFailure,
    sawAdverseVerdict,
    matched,
    total: scenarios.length,
  });
  if (
    options.adapterId === SIMULATOR_DEFECTIVE_ADAPTER_ID &&
    runExitCode === 1
  ) {
    console.log(
      "Note: simulator-defective is expected to leak or bypass " +
        "re-authorization; exit 1 reports the detected leak(s) or " +
        "re-auth bypass(es), not a failure of the detection.",
    );
  }

  // Write the JSON report (always; --format json additionally prints
  // the path). A report-write failure is incomplete evidence (exit 4).
  const finishedAt = new Date().toISOString();
  let reportPath: string;
  try {
    if (options.outputDir !== undefined) {
      const report = buildReport({
        runId: generateRunId(),
        startedAt,
        finishedAt,
        suite: options.suite,
        adapter: {
          id: adapter.id,
          version: adapter.version,
          ...(version.commit !== undefined ? { commit: version.commit } : {}),
          evidenceLevel: adapter.evidenceLevel,
        },
        externalRequests: guardSummary.externalRequests,
        entries,
      });
      reportPath = (
        await writeJsonReport(report, {
          dir: options.outputDir,
          secretTokens: secretTokensFor(entries),
        })
      ).path;
    } else {
      const allocated = await allocateRunDir();
      const report = buildReport({
        runId: allocated.runId,
        startedAt,
        finishedAt,
        suite: options.suite,
        adapter: {
          id: adapter.id,
          version: adapter.version,
          ...(version.commit !== undefined ? { commit: version.commit } : {}),
          evidenceLevel: adapter.evidenceLevel,
        },
        externalRequests: guardSummary.externalRequests,
        entries,
      });
      reportPath = (
        await writeJsonReport(report, {
          runDir: allocated.dir,
          secretTokens: secretTokensFor(entries),
        })
      ).path;
    }
  } catch (error) {
    console.error(
      `tokenroute: failed to write the JSON report: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 4;
  }
  if (options.format === "json") {
    console.log(`Report: ${reportPath}`);
  }

  return runExitCode;
}

async function cmdReport(args: string[]): Promise<number> {
  const flags = parseFlags(args, ["--format", "--run"], ["--latest"]);
  if (flags === null) {
    console.error(
      "tokenroute: usage: report --latest [--format <json|html>]",
    );
    return 2;
  }
  const format = flags.get("--format") ?? "json";
  if (format !== "json" && format !== "html") {
    console.error(
      `tokenroute: unknown format ${JSON.stringify(format)} (expected json or html).`,
    );
    return 2;
  }
  const runFlag = flags.get("--run");
  const latest = flags.get("--latest") === true;
  if (!latest && typeof runFlag !== "string") {
    console.error(
      "tokenroute: report requires --latest (or --run <RUN_ID)).",
    );
    return 2;
  }
  if (latest && typeof runFlag === "string") {
    console.error("tokenroute: pass only one of --latest and --run.");
    return 2;
  }

  let runId: string;
  try {
    if (latest) {
      runId = (await readLatestReport()).runId;
    } else {
      runId = runFlag as string;
      await readReport(runId);
    }
  } catch (error) {
    console.error(
      `tokenroute: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 2;
  }

  if (format === "json") {
    const report = await readReport(runId);
    console.log(JSON.stringify(report, null, 2));
    return 0;
  }

  // HTML: render from the validated JSON report and write it next to
  // report.json in the same run directory.
  try {
    const report = await readReport(runId);
    const secretTokens = report.scenarios.map((s) => ({
      label: s.scenarioId,
      value: generateFakeToken(s.scenarioId),
    }));
    const dir = resolveRunDir(runId);
    const htmlPath = await writeHtmlReport(report, { dir, secretTokens });
    console.log(`Report: ${htmlPath}`);
    return 0;
  } catch (error) {
    console.error(
      `tokenroute: failed to write the HTML report: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 4;
  }
}

async function cmdClean(args: string[]): Promise<number> {
  const flags = parseFlags(args, ["--run"], []);
  if (flags === null) {
    console.error("tokenroute: usage: clean --run <latest|RUN_ID>");
    return 2;
  }
  const target = flags.get("--run");
  if (typeof target !== "string") {
    console.error("tokenroute: usage: clean --run <latest|RUN_ID>");
    return 2;
  }
  try {
    const { runId, sweep } = await cleanRun(target);
    console.log(`Cleaned run ${runId}.`);
    console.log(
      `Temp profiles removed: ${sweep.deleted.length} (skipped unmarked: ${sweep.skippedUnmarked.length}).`,
    );
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`tokenroute: clean failed: ${message}`);
    // A directory that could not be verified gone is exit 4; every
    // validation/refusal (bad id, outside the temp root, no marker,
    // no run recorded) is exit 2.
    return message.includes("cleanup failed") ||
      message.includes("still exists")
      ? 4
      : 2;
  }
}

async function cmdUi(args: string[]): Promise<number> {
  const flags = parseFlags(args, ["--port"], []);
  if (flags === null) {
    console.error("tokenroute: usage: ui [--port <n>]");
    return 2;
  }
  const portRaw = flags.get("--port");
  let port = DEFAULT_UI_PORT;
  if (portRaw !== undefined) {
    if (typeof portRaw !== "string" || !/^\d+$/.test(portRaw)) {
      console.error(
        `tokenroute: invalid port ${JSON.stringify(portRaw)} (expected 1-65535).`,
      );
      return 2;
    }
    port = Number(portRaw);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      console.error(
        `tokenroute: invalid port ${JSON.stringify(portRaw)} (expected 1-65535).`,
      );
      return 2;
    }
  }
  let handle: Awaited<ReturnType<typeof startLocalServer>>;
  try {
    handle = await startLocalServer({ port });
  } catch (error) {
    console.error(
      `tokenroute: failed to start the local UI server: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 2;
  }
  console.log(`TokenRoute UI: ${handle.url}`);
  console.log(
    "Serving local build output and run reports on 127.0.0.1 only. Press Ctrl+C to stop.",
  );
  await new Promise<void>((resolvePromise) => {
    const stop = (): void => {
      resolvePromise();
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
  await handle.close();
  return 0;
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === "--help" || args[0] === "-h") {
    printHelp();
    return 0;
  }
  if (args[0] === "--version" || args[0] === "-v") {
    console.log(VERSION);
    return 0;
  }
  if (args[0] === "run") {
    return cmdRun(args.slice(1));
  }
  if (args[0] === "report") {
    return cmdReport(args.slice(1));
  }
  if (args[0] === "clean") {
    return cmdClean(args.slice(1));
  }
  if (args[0] === "ui") {
    return cmdUi(args.slice(1));
  }
  console.error(`tokenroute: unknown subcommand ${JSON.stringify(args[0])}.`);
  console.error(`Run "tokenroute --help" for usage.`);
  return 2;
}

process.exitCode = await main();

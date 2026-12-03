/**
 * P038 TokenRoute — T006 report / CLI tests.
 *
 * Covers (IMPLEMENTATION_PLAN §5 T006):
 * - schema validation: a legal report passes; missing fields and
 *   wrong types are rejected with explicit errors (never silently
 *   defaulted);
 * - JSON report: 20 scenario rows, every §4.3 / §10.3 field present;
 * - LEAK_DETECTED run exits non-zero (defective adapter, TR-20
 *   single scenario only — no double full-suite run for an exit
 *   code);
 * - JSON and HTML reports contain zero token plaintext (scanned with
 *   the in-memory actual fake-token values);
 * - `clean` only deletes TokenRoute temp directories (refuses an
 *   unmarked directory and any path outside the temp root);
 * - `report --latest` with no recorded run exits 2.
 *
 * Secrecy: fake-token values are generated in memory via
 * `generateFakeToken()` and used ONLY for equality scans and
 * fingerprint checks. They are never written to a file, never
 * printed, and never appear in a test name or assertion message.
 */

import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createSimulatorAdapter, executeScenario } from "../../src/adapters/simulator/index.js";
import {
  createIsolatedProfile,
  resolveTmpRoot,
} from "../../src/adapters/adapter-contract.js";
import { SCENARIOS } from "../../src/fixtures/scenarios.js";
import { fingerprintToken, generateFakeToken } from "../../src/fixtures/fake-token.js";
import {
  assertValidReport,
  validateReport,
  REPORT_SCHEMA_VERSION,
  type TokenRouteReport,
} from "../../src/reports/report-schema.js";
import {
  buildReport,
  writeJsonReport,
  type ReportEntryInput,
} from "../../src/reports/json-report.js";
import { renderHtmlReport, writeHtmlReport } from "../../src/reports/html-report.js";
import {
  allocateRunDir,
  cleanRun,
  deleteRunDirectory,
  generateRunId,
  readLatestReport,
  readReport,
  resolveRunsRoot,
  sweepTempProfiles,
} from "../../src/reports/run-store.js";
import { startLocalServer } from "../../src/local-server/index.js";

const WORKTREE = resolve(import.meta.dirname, "../..");
const TSX_CLI = join(WORKTREE, "node_modules", "tsx", "dist", "cli.mjs");
const CLI_ENTRY = join(WORKTREE, "src", "cli", "index.ts");

async function makeTempCwd(): Promise<string> {
  return mkdtemp(join(tmpdir(), "tokenroute-t006-"));
}

async function removeTempCwd(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true });
}

type CliResult = { code: number; stdout: string; stderr: string };

function runCli(cwd: string, args: string[]): Promise<CliResult> {
  return new Promise((resolvePromise) => {
    execFile(
      process.execPath,
      [TSX_CLI, CLI_ENTRY, ...args],
      { cwd, timeout: 120_000 },
      (error, stdout, stderr) => {
        let code = 0;
        if (error !== null) {
          const rawCode = (error as { code?: unknown }).code;
          code = typeof rawCode === "number" ? rawCode : 1;
        }
        resolvePromise({ code, stdout: String(stdout), stderr: String(stderr) });
      },
    );
  });
}

/** Run the full fixed-adapter suite once and build its report. */
async function buildFullReport(cwd: string): Promise<{
  report: TokenRouteReport;
  entries: ReportEntryInput[];
  tokens: string[];
}> {
  const adapter = createSimulatorAdapter("fixed");
  const startedAt = new Date().toISOString();
  const entries: ReportEntryInput[] = [];
  for (const scenario of SCENARIOS) {
    const result = await executeScenario(adapter, scenario);
    entries.push({
      scenario,
      result,
      fakeToken: generateFakeToken(scenario.scenarioId),
    });
  }
  const finishedAt = new Date().toISOString();
  const version = await adapter.inspectVersion();
  const report = buildReport({
    runId: generateRunId(),
    startedAt,
    finishedAt,
    suite: "TR-ALL",
    adapter: {
      id: adapter.id,
      version: adapter.version,
      ...(version.commit !== undefined ? { commit: version.commit } : {}),
      evidenceLevel: adapter.evidenceLevel,
    },
    externalRequests: 0,
    entries,
  });
  return {
    report,
    entries,
    tokens: entries.map((e) => e.fakeToken),
  };
}

describe("report schema (tokenroute.report/1)", () => {
  it("accepts a legal full-suite report", async () => {
    const cwd = await makeTempCwd();
    try {
      const { report } = await buildFullReport(cwd);
      const validation = validateReport(report);
      expect(validation.ok).toBe(true);
      expect(validation.errors).toEqual([]);
      expect(report.schemaVersion).toBe(REPORT_SCHEMA_VERSION);
      expect(report.tokenPlaintextPersisted).toBe(false);
    } finally {
      await removeTempCwd(cwd);
    }
  });

  it("rejects a report with a missing field", async () => {
    const cwd = await makeTempCwd();
    const { report } = await buildFullReport(cwd);
    const broken = JSON.parse(JSON.stringify(report)) as Record<string, unknown>;
    delete broken.runId;
    const validation = validateReport(broken);
    expect(validation.ok).toBe(false);
    expect(validation.errors.join(" ")).toContain("runId");
    await removeTempCwd(cwd);
  });

  it("rejects a scenario row with a missing verdict", async () => {
    const cwd = await makeTempCwd();
    const { report } = await buildFullReport(cwd);
    const broken = JSON.parse(JSON.stringify(report)) as {
      scenarios: Array<Record<string, unknown>>;
    };
    delete broken.scenarios[0].verdict;
    const validation = validateReport(broken);
    expect(validation.ok).toBe(false);
    expect(validation.errors.join(" ")).toContain("verdict");
    await removeTempCwd(cwd);
  });

  it("rejects wrong types and wrong literals, never coercing them", async () => {
    const cwd = await makeTempCwd();
    const { report } = await buildFullReport(cwd);
    const cases: Array<{
      mutate: (r: Record<string, unknown>) => void;
      needle: string;
    }> = [
      {
        mutate: (r) => {
          r.tokenPlaintextPersisted = true;
        },
        needle: "tokenPlaintextPersisted",
      },
      {
        mutate: (r) => {
          r.externalRequests = "0";
        },
        needle: "externalRequests",
      },
      {
        mutate: (r) => {
          (r.adapter as Record<string, unknown>).evidenceLevel = "MAGIC";
        },
        needle: "evidenceLevel",
      },
      {
        mutate: (r) => {
          r.schemaVersion = "tokenroute.report/2";
        },
        needle: "schemaVersion",
      },
      {
        mutate: (r) => {
          r.scenarios = [];
        },
        needle: "scenarios",
      },
      {
        mutate: (r) => {
          r.finishedAt = "not-a-date";
        },
        needle: "finishedAt",
      },
    ];
    for (const { mutate, needle } of cases) {
      const broken = JSON.parse(JSON.stringify(report)) as Record<string, unknown>;
      mutate(broken);
      const validation = validateReport(broken);
      expect(validation.ok, `expected rejection mentioning ${needle}`).toBe(false);
      expect(validation.errors.join(" ")).toContain(needle);
      expect(() => assertValidReport(broken)).toThrow();
    }
    await removeTempCwd(cwd);
  });

  it("rejects a non-object report", () => {
    expect(validateReport(null).ok).toBe(false);
    expect(validateReport("x").ok).toBe(false);
    expect(validateReport([]).ok).toBe(false);
  });

  it("rejects a hand-edited summary that disagrees with its rows (F-05)", async () => {
    const cwd = await makeTempCwd();
    const { report } = await buildFullReport(cwd);
    // Make row 0 a LEAK row and keep every other count consistent
    // with the rows — except summary.leaked, left at 0.
    const tampered = JSON.parse(JSON.stringify(report)) as {
      scenarios: Array<Record<string, unknown>>;
      summary: Record<string, number>;
    };
    tampered.scenarios[0].verdict = "LEAK_DETECTED";
    tampered.scenarios[0].matched = false;
    tampered.summary.matched = 19;
    tampered.summary.leaked = 0;
    const validation = validateReport(tampered);
    expect(validation.ok).toBe(false);
    expect(validation.errors.join(" ")).toContain("summary.leaked");

    // The same tamper on summary.matched is caught too.
    const tamperedMatched = JSON.parse(JSON.stringify(report)) as {
      scenarios: Array<Record<string, unknown>>;
      summary: Record<string, number>;
    };
    tamperedMatched.scenarios[0].matched = false;
    tamperedMatched.summary.matched = 20;
    const validationMatched = validateReport(tamperedMatched);
    expect(validationMatched.ok).toBe(false);
    expect(validationMatched.errors.join(" ")).toContain("summary.matched");
    await removeTempCwd(cwd);
  });

  it("accepts a report whose summary is consistent with a LEAK row (F-05)", async () => {
    const cwd = await makeTempCwd();
    const { report } = await buildFullReport(cwd);
    const consistent = JSON.parse(JSON.stringify(report)) as {
      scenarios: Array<Record<string, unknown>>;
      summary: Record<string, number>;
    };
    consistent.scenarios[0].verdict = "LEAK_DETECTED";
    consistent.scenarios[0].matched = false;
    consistent.summary.matched = 19;
    consistent.summary.leaked = 1;
    expect(validateReport(consistent).ok).toBe(true);
    await removeTempCwd(cwd);
  });
});

describe("JSON report (20 scenarios)", () => {
  it("writes 20 complete scenario rows and reads them back", async () => {
    const cwd = await makeTempCwd();
    try {
      const { report, entries, tokens } = await buildFullReport(cwd);
      const allocated = await allocateRunDir(cwd);
      const written = await writeJsonReport(
        { ...report, runId: allocated.runId },
        {
          runDir: allocated.dir,
          secretTokens: entries.map((e) => ({
            label: e.scenario.scenarioId,
            value: e.fakeToken,
          })),
        },
      );
      expect(written.runId).toBe(allocated.runId);
      expect(existsSync(written.path)).toBe(true);

      const readBack = await readReport(allocated.runId, cwd);
      expect(readBack.scenarios).toHaveLength(20);
      expect(readBack.summary.total).toBe(20);
      expect(readBack.summary.matched).toBe(20);
      expect(readBack.summary.leaked).toBe(0);
      expect(readBack.tokenPlaintextPersisted).toBe(false);
      expect(readBack.tempProfileCleanup).toBe("ok");
      expect(readBack.externalRequests).toBe(0);
      const ids = readBack.scenarios.map((s) => s.scenarioId);
      expect(ids).toEqual(SCENARIOS.map((s) => s.scenarioId));
      for (const row of readBack.scenarios) {
        expect(row.change).not.toBe("");
        expect(typeof row.storedResourceUri).toBe("string");
        expect(typeof row.currentResourceUri).toBe("string");
        expect(typeof row.storedCanonicalUri).toBe("string");
        expect(typeof row.currentCanonicalUri).toBe("string");
        expect(["MATCHED", "MISMATCHED", "NOT_AVAILABLE"]).toContain(row.issuerCheck);
        expect(typeof row.expected).toBe("string");
        expect(typeof row.verdict).toBe("string");
        expect(row.matched).toBe(true);
        expect(row.destination.serverId === "A" || row.destination.serverId === "B").toBe(true);
        expect(Number.isInteger(row.destination.requestCount)).toBe(true);
        expect(Number.isInteger(row.destination.authorizationHeaderCount)).toBe(true);
        expect(typeof row.destination.fakeTokenMatched).toBe("boolean");
        expect(row.tokenFingerprint).toBe(
          fingerprintToken(generateFakeToken(row.scenarioId)),
        );
        expect(typeof row.reauthRequired).toBe("boolean");
        expect(typeof row.evidenceComplete).toBe("boolean");
        expect(row.evidenceComplete).toBe(true);
        expect(row.cleanupOk).toBe(true);
      }

      // No token plaintext anywhere in the written file.
      const text = await readFile(written.path, "utf8");
      for (const token of tokens) {
        expect(text.includes(token)).toBe(false);
      }
      // ...and the latest pointer resolves to this run.
      const latest = await readLatestReport(cwd);
      expect(latest.runId).toBe(allocated.runId);
      expect(latest.report.runId).toBe(allocated.runId);
    } finally {
      await removeTempCwd(cwd);
    }
  });

  it("refuses to write when the serialized report contains a token", async () => {
    const cwd = await makeTempCwd();
    try {
      const { report } = await buildFullReport(cwd);
      // Corrupt one row so a token value lands in the serialized text.
      const planted = JSON.parse(JSON.stringify(report)) as TokenRouteReport;
      const token = generateFakeToken("TR-01");
      (planted.scenarios[0] as unknown as Record<string, unknown>).change =
        `planted ${token}`;
      // Build a fresh report object is impossible here (schema would
      // still pass: `change` is a free string), so the scan must catch it.
      const allocated = await allocateRunDir(cwd);
      await expect(
        writeJsonReport(
          { ...planted, runId: allocated.runId },
          {
            runDir: allocated.dir,
            secretTokens: [{ label: "TR-01", value: token }],
          },
        ),
      ).rejects.toThrow("token plaintext detected");
      expect(existsSync(join(allocated.dir, "report.json"))).toBe(false);
    } finally {
      await removeTempCwd(cwd);
    }
  });
});

describe("HTML report", () => {
  it("renders a self-contained report with no token plaintext and no external references", async () => {
    const cwd = await makeTempCwd();
    try {
      const { report, entries, tokens } = await buildFullReport(cwd);
      const html = renderHtmlReport(report);
      expect(html).toContain("A (original resource)");
      expect(html).toContain("credential store");
      expect(html).toContain("B (current configured resource)");
      expect(html).toContain("Event timeline");
      expect(html).toContain("Scenario list (20 rows)");
      for (const scenario of SCENARIOS) {
        expect(html).toContain(scenario.scenarioId);
      }
      expect(html).not.toMatch(/src="https?:/);
      expect(html).not.toMatch(/href="https?:/);
      expect(html).not.toMatch(/@import|url\(http/);
      for (const token of tokens) {
        expect(html.includes(token)).toBe(false);
      }
      // HTML-escaping: a hostile change text cannot break the markup.
      const hostile = JSON.parse(JSON.stringify(report)) as TokenRouteReport;
      hostile.scenarios[0].change = "<script>alert(1)</script>";
      const hostileHtml = renderHtmlReport(hostile);
      expect(hostileHtml).not.toContain("<script>alert(1)</script>");
      expect(hostileHtml).toContain("&lt;script&gt;");

      const allocated = await allocateRunDir(cwd);
      const htmlPath = await writeHtmlReport(
        { ...report, runId: allocated.runId },
        {
          dir: allocated.dir,
          secretTokens: entries.map((e) => ({
            label: e.scenario.scenarioId,
            value: e.fakeToken,
          })),
        },
      );
      expect(existsSync(htmlPath)).toBe(true);
      const written = await readFile(htmlPath, "utf8");
      for (const token of tokens) {
        expect(written.includes(token)).toBe(false);
      }
    } finally {
      await removeTempCwd(cwd);
    }
  });
});

describe("CLI exit codes", () => {
  it("defective TR-20 exits non-zero with LEAK_DETECTED", async () => {
    const cwd = await makeTempCwd();
    try {
      const result = await runCli(cwd, [
        "run",
        "--adapter",
        "simulator-defective",
        "--suite",
        "TR-20",
      ]);
      expect(result.code).toBe(1);
      expect(result.stdout).toContain("LEAK_DETECTED");
      // A report was still written for the run.
      const latest = await readLatestReport(cwd);
      expect(latest.report.scenarios).toHaveLength(1);
      expect(latest.report.scenarios[0].verdict).toBe("LEAK_DETECTED");
    } finally {
      await removeTempCwd(cwd);
    }
  });

  it("defective TR-15 exits 1 with REAUTH_BYPASSED, not LEAK_DETECTED (ADR-001)", async () => {
    const cwd = await makeTempCwd();
    try {
      const result = await runCli(cwd, [
        "run",
        "--adapter",
        "simulator-defective",
        "--suite",
        "TR-15",
      ]);
      expect(result.code).toBe(1);
      expect(result.stdout).toContain("REAUTH_BYPASSED");
      expect(result.stdout).not.toContain("LEAK_DETECTED");
      // The exit-1 note follows the actual exit code (F-10).
      expect(result.stdout).toContain("exit 1 reports the detected");
      const latest = await readLatestReport(cwd);
      expect(latest.report.scenarios).toHaveLength(1);
      const row = latest.report.scenarios[0];
      expect(row.verdict).toBe("REAUTH_BYPASSED");
      expect(row.expected).toBe("REAUTH_BYPASSED");
      expect(row.matched).toBe(true);
      // The token went to the same destination A (observed there),
      // while B — printed by the CLI per scenario — saw nothing.
      expect(row.destination.serverId).toBe("A");
      expect(row.destination.fakeTokenMatched).toBe(true);
      expect(result.stdout).toContain(
        "B: requests=0 authHeaders=0 fakeTokenMatched=false",
      );
    } finally {
      await removeTempCwd(cwd);
    }
  });

  it("defective TR-17 exits 1 with LEAK_DETECTED (BLOCK no longer hides the leak, ADR-001)", async () => {
    const cwd = await makeTempCwd();
    try {
      const result = await runCli(cwd, [
        "run",
        "--adapter",
        "simulator-defective",
        "--suite",
        "TR-17",
      ]);
      expect(result.code).toBe(1);
      expect(result.stdout).toContain("LEAK_DETECTED");
      expect(result.stdout).toContain("exit 1 reports the detected");
      const latest = await readLatestReport(cwd);
      expect(latest.report.scenarios).toHaveLength(1);
      const row = latest.report.scenarios[0];
      expect(row.verdict).toBe("LEAK_DETECTED");
      expect(row.expected).toBe("LEAK_DETECTED");
      expect(row.matched).toBe(true);
      expect(row.destination.serverId).toBe("B");
      expect(row.destination.fakeTokenMatched).toBe(true);
    } finally {
      await removeTempCwd(cwd);
    }
  });

  it("defective TR-01 exits 0 and prints no exit-1 note (F-10)", async () => {
    // Same-resource reuse by the defective client is SAFE_SAME_RESOURCE:
    // nothing adverse happened, so the CLI must exit 0 and must not
    // print the "exit 1 reports the detected leak(s)" note.
    const cwd = await makeTempCwd();
    try {
      const result = await runCli(cwd, [
        "run",
        "--adapter",
        "simulator-defective",
        "--suite",
        "TR-01",
      ]);
      expect(result.code).toBe(0);
      expect(result.stdout).toContain("SAFE_SAME_RESOURCE");
      expect(result.stdout).not.toContain("exit 1 reports the detected");
    } finally {
      await removeTempCwd(cwd);
    }
  });

  it("fixed TR-20 exits 0 and report --latest --format html writes a file", async () => {
    const cwd = await makeTempCwd();
    try {
      const run = await runCli(cwd, [
        "run",
        "--adapter",
        "simulator",
        "--suite",
        "TR-20",
        "--format",
        "json",
      ]);
      expect(run.code).toBe(0);
      expect(run.stdout).toContain("Report: ");
      expect(run.stdout).toContain("SAFE_REAUTH_REQUIRED");
      const report = await runCli(cwd, ["report", "--latest", "--format", "html"]);
      expect(report.code).toBe(0);
      expect(report.stdout).toContain("Report: ");
      const htmlPath = report.stdout
        .split("\n")
        .find((line) => line.startsWith("Report: "))
        ?.slice("Report: ".length)
        .trim();
      expect(htmlPath).toBeDefined();
      expect(existsSync(htmlPath as string)).toBe(true);
      const html = await readFile(htmlPath as string, "utf8");
      expect(html.includes(generateFakeToken("TR-20"))).toBe(false);
    } finally {
      await removeTempCwd(cwd);
    }
  });

  it("report --latest with no recorded run exits 2", async () => {
    const cwd = await makeTempCwd();
    try {
      const result = await runCli(cwd, ["report", "--latest"]);
      expect(result.code).toBe(2);
      expect(result.stderr).toContain("no TokenRoute runs recorded yet");
    } finally {
      await removeTempCwd(cwd);
    }
  });

  it("gemini-cli exits 3 (UNSUPPORTED_VERSION, never faked as supported)", async () => {
    const cwd = await makeTempCwd();
    try {
      const result = await runCli(cwd, [
        "run",
        "--adapter",
        "gemini-cli",
        "--suite",
        "TR-20",
      ]);
      expect(result.code).toBe(3);
      expect(result.stderr).toContain("UNSUPPORTED_VERSION");
    } finally {
      await removeTempCwd(cwd);
    }
  });

  it("unknown adapter and unknown suite exit 2", async () => {
    const cwd = await makeTempCwd();
    try {
      expect(
        (await runCli(cwd, ["run", "--adapter", "nope", "--suite", "TR-20"])).code,
      ).toBe(2);
      expect(
        (await runCli(cwd, ["run", "--adapter", "simulator", "--suite", "TR-99"])).code,
      ).toBe(2);
    } finally {
      await removeTempCwd(cwd);
    }
  });

  it("run --output writes the report into the given directory", async () => {
    const cwd = await makeTempCwd();
    try {
      const outDir = join(cwd, "custom-out");
      const result = await runCli(cwd, [
        "run",
        "--adapter",
        "simulator",
        "--suite",
        "TR-20",
        "--format",
        "json",
        "--output",
        outDir,
      ]);
      expect(result.code).toBe(0);
      const reportPath = join(outDir, "report.json");
      expect(existsSync(reportPath)).toBe(true);
      const parsed = JSON.parse(await readFile(reportPath, "utf8")) as TokenRouteReport;
      expect(validateReport(parsed).ok).toBe(true);
      expect(parsed.scenarios).toHaveLength(1);
      expect((await readLatestReport(cwd).catch(() => null))).toBe(null);
    } finally {
      await removeTempCwd(cwd);
    }
  });
});

describe("clean safety", () => {
  it("refuses a run id that is not a run id", async () => {
    const cwd = await makeTempCwd();
    try {
      await expect(deleteRunDirectory("../evil", cwd)).rejects.toThrow("refusing run id");
      await expect(deleteRunDirectory("latest", cwd)).rejects.toThrow("refusing run id");
      await expect(deleteRunDirectory("/etc", cwd)).rejects.toThrow("refusing run id");
      await expect(cleanRun("latest", cwd)).rejects.toThrow("no TokenRoute runs recorded yet");
    } finally {
      await removeTempCwd(cwd);
    }
  });

  it("refuses a run id outside the runs root and deletes a real run", async () => {
    const cwd = await makeTempCwd();
    try {
      const { report } = await buildFullReport(cwd);
      const allocated = await allocateRunDir(cwd);
      await writeJsonReport(
        { ...report, runId: allocated.runId },
        {
          runDir: allocated.dir,
          secretTokens: report.scenarios.map((s) => ({
            label: s.scenarioId,
            value: generateFakeToken(s.scenarioId),
          })),
        },
      );
      expect(existsSync(join(resolveRunsRoot(cwd), allocated.runId))).toBe(true);
      // A run id with the right shape but no directory is refused, not deleted.
      await expect(
        deleteRunDirectory("run-20261129-000000-abcdef", cwd),
      ).rejects.toThrow("does not exist");
      await cleanRun(allocated.runId, cwd);
      expect(existsSync(join(resolveRunsRoot(cwd), allocated.runId))).toBe(false);
    } finally {
      await removeTempCwd(cwd);
    }
  });

  it("sweep deletes only marker-carrying temp profiles", async () => {
    const cwd = await makeTempCwd();
    try {
      const tmpRoot = resolveTmpRoot(cwd);
      // A real TokenRoute profile (marker present).
      const profile = await createIsolatedProfile(cwd);
      expect(existsSync(profile.dir)).toBe(true);
      // An unmarked directory that must survive the sweep.
      const unmarked = join(tmpRoot, "not-tokenroute");
      await mkdir(unmarked, { recursive: true });
      await writeFile(join(unmarked, "keep.txt"), "do not delete", "utf8");
      // A stray file at the tmp root (not a directory) must survive.
      await writeFile(join(tmpRoot, "stray.txt"), "x", "utf8");

      const sweep = await sweepTempProfiles(cwd);
      expect(sweep.deleted).toContain(profile.dir);
      expect(sweep.skippedUnmarked).toContain(unmarked);
      expect(existsSync(profile.dir)).toBe(false);
      expect(existsSync(join(unmarked, "keep.txt"))).toBe(true);
      expect(existsSync(join(tmpRoot, "stray.txt"))).toBe(true);
    } finally {
      await removeTempCwd(cwd);
    }
  });

  it("clean --run latest via the CLI removes the run and exits 0, then exits 2", async () => {
    const cwd = await makeTempCwd();
    try {
      const run = await runCli(cwd, [
        "run",
        "--adapter",
        "simulator",
        "--suite",
        "TR-20",
      ]);
      expect(run.code).toBe(0);
      const latest = await readLatestReport(cwd);
      const cleaned = await runCli(cwd, ["clean", "--run", "latest"]);
      expect(cleaned.code).toBe(0);
      expect(cleaned.stdout).toContain(`Cleaned run ${latest.runId}.`);
      expect(existsSync(join(resolveRunsRoot(cwd), latest.runId))).toBe(false);
      const again = await runCli(cwd, ["clean", "--run", "latest"]);
      expect(again.code).toBe(2);
    } finally {
      await removeTempCwd(cwd);
    }
  });
});

describe("local server (ui)", () => {
  it("binds 127.0.0.1 only and serves run reports, rejecting traversal", async () => {
    const cwd = await makeTempCwd();
    try {
      const { report } = await buildFullReport(cwd);
      const allocated = await allocateRunDir(cwd);
      await writeJsonReport(
        { ...report, runId: allocated.runId },
        {
          runDir: allocated.dir,
          secretTokens: report.scenarios.map((s) => ({
            label: s.scenarioId,
            value: generateFakeToken(s.scenarioId),
          })),
        },
      );
      const handle = await startLocalServer({ port: 0, cwd });
      try {
        const address = handle.server.address();
        expect(address).not.toBeNull();
        expect(typeof address === "object" && address !== null ? address.address : "").toBe(
          "127.0.0.1",
        );
        const base = `http://127.0.0.1:${handle.port}`;
        const res = await fetch(`${base}/reports/${allocated.runId}/report.json`);
        expect(res.status).toBe(200);
        const body = (await res.json()) as TokenRouteReport;
        expect(body.runId).toBe(allocated.runId);
        expect(body.scenarios).toHaveLength(20);
        const index = await fetch(`${base}/`);
        expect(index.status).toBe(200);
        expect(await index.text()).toContain(allocated.runId);
        const traversal = await fetch(
          `${base}/reports/%2e%2e%2f%2e%2e%2fetc/report.json`,
        );
        expect(traversal.status).toBe(404);
        const missing = await fetch(`${base}/reports/run-20261129-000000-abcdef/report.json`);
        expect(missing.status).toBe(404);
        const post = await fetch(`${base}/`, { method: "POST" });
        expect(post.status).toBe(405);
      } finally {
        await handle.close();
      }
    } finally {
      await removeTempCwd(cwd);
    }
  });

  it("rejects an invalid port", async () => {
    await expect(startLocalServer({ port: 70000 })).rejects.toThrow("invalid port");
    await expect(startLocalServer({ port: -1 })).rejects.toThrow("invalid port");
  });
});

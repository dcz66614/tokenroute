#!/usr/bin/env tsx
/**
 * verify:offline — real offline / network-isolation gate (T008).
 *
 * Hardened from the T001 placeholder: every check below is a real
 * assertion and ANY failure exits non-zero. There is no
 * unconditional-pass path left in this script.
 *
 * Checks (each printed as `[PASS|FAIL] (a|b|c|d) ...`):
 * (a) Start the real A/B loopback servers and verify each one is
 *     actually listening on exactly `127.0.0.1`, on a real ephemeral
 *     port, with A and B on distinct ports. The servers are stopped
 *     afterwards and the stop is verified (no residual listener).
 * (b) Run one real fixed-mode TR-ALL suite through the real CLI
 *     (`tokenroute run --adapter simulator --suite TR-ALL --format
 *     json`) and read back the run report it wrote. Requires:
 *     CLI exit 0; report `summary.total === 20` and
 *     `summary.matched === 20`; every scenario row `matched`;
 *     report `externalRequests === 0`;
 *     `tokenPlaintextPersisted === false`; and the CLI stdout line
 *     `externalRequests=0` (the guard summary, cross-checked
 *     against the report value).
 * (c) Actively attempt non-loopback targets through the real
 *     `NetworkGuard` (`http://192.168.1.1/mcp` and
 *     `https://example.com/mcp`): each attempt MUST be rejected
 *     with `NonLoopbackBlockedError` before any socket is opened,
 *     and the guard summary must still read `externalRequests === 0`
 *     with `blockedRequests >= 2`. A loopback round-trip through the
 *     same guard must succeed (HTTP 200) to prove the guard is not
 *     rejecting everything.
 * (d) Scan the CLI run's captured stdout/stderr (the run log) for
 *     public hostnames / IPs: every URL in the log must have a
 *     loopback host (`127.0.0.1`, `::1`, `localhost`) and every bare
 *     IPv4 address must be `127.0.0.1`. The gate's own log lines
 *     are NOT part of this scan (they name the blocked test targets
 *     by design); only the CLI run log is scanned.
 *
 * Scope note: scenario issuer strings such as
 * `https://auth.example.test` are logical identities held in the
 * frozen scenario table (`.test` is a reserved, non-routable TLD);
 * they are never fetched and never appear in the CLI run log, so
 * they are out of scope for check (d) by construction.
 *
 * Exit codes: 0 = all checks pass; 1 = any check failed (the
 * failing check ids are printed).
 */

import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { startLoopbackPair } from "../src/lab/loopback-server.js";
import {
  NetworkGuard,
  NonLoopbackBlockedError,
} from "../src/lab/network-guard.js";
import type { TokenRouteReport } from "../src/reports/report-schema.js";

const execFileAsync = promisify(execFile);

/** Worktree root (this script lives in `<root>/scripts/`). */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const NON_LOOPBACK_TARGETS = [
  "http://192.168.1.1/mcp",
  "https://example.com/mcp",
] as const;

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "[::1]", "localhost"]);

const failures: string[] = [];

function pass(id: string, detail: string): void {
  console.log(`verify:offline: [PASS] (${id}) ${detail}`);
}

function fail(id: string, detail: string): void {
  failures.push(id);
  console.log(`verify:offline: [FAIL] (${id}) ${detail}`);
}

type CliRun = {
  exitCode: number;
  stdout: string;
  stderr: string;
};

async function runFixedSuite(): Promise<CliRun> {
  try {
    const { stdout, stderr } = await execFileAsync(
      "npx",
      [
        "tsx",
        "src/cli/index.ts",
        "run",
        "--adapter",
        "simulator",
        "--suite",
        "TR-ALL",
        "--format",
        "json",
      ],
      { cwd: ROOT, timeout: 180_000, maxBuffer: 16 * 1024 * 1024 },
    );
    return { exitCode: 0, stdout, stderr };
  } catch (error) {
    const err = error as {
      code?: number;
      stdout?: string;
      stderr?: string;
    };
    return {
      exitCode: typeof err.code === "number" ? err.code : -1,
      stdout: typeof err.stdout === "string" ? err.stdout : "",
      stderr: typeof err.stderr === "string" ? err.stderr : "",
    };
  }
}

async function main(): Promise<void> {
  // ---- (a) A/B loopback servers really listen on 127.0.0.1 ----
  const pair = await startLoopbackPair();
  try {
    let bindOk = true;
    for (const server of [pair.a, pair.b]) {
      const address = server.address?.address;
      const port = server.port;
      if (!server.listening) {
        fail("a", `server ${server.serverId} is not listening after start()`);
        bindOk = false;
      } else if (address !== "127.0.0.1") {
        fail(
          "a",
          `server ${server.serverId} bound to ${String(address)} (expected 127.0.0.1)`,
        );
        bindOk = false;
      } else if (!Number.isInteger(port) || port <= 0) {
        fail("a", `server ${server.serverId} has no usable port`);
        bindOk = false;
      } else {
        console.log(
          `verify:offline: server ${server.serverId} listening on 127.0.0.1:${port}`,
        );
      }
    }
    if (pair.a.port === pair.b.port) {
      fail("a", "servers A and B share a port");
      bindOk = false;
    }
    if (bindOk) {
      pass(
        "a",
        `A/B loopback servers listening on 127.0.0.1:${pair.a.port} and 127.0.0.1:${pair.b.port} (distinct ports)`,
      );
    }

    // Loopback round-trip through the same guard used in (c).
    const guard = new NetworkGuard();
    for (const server of [pair.a, pair.b]) {
      const response = await guard.guardedFetch(server.url, {
        method: "GET",
      });
      if (response.status !== 200) {
        fail(
          "c",
          `loopback round-trip to server ${server.serverId} returned HTTP ${response.status} (guard must allow loopback)`,
        );
      }
    }
    pass("c", "loopback round-trip A/B through NetworkGuard: HTTP 200");

    // ---- (c) non-loopback attempts must be refused pre-dispatch ----
    let blockedCount = 0;
    for (const target of NON_LOOPBACK_TARGETS) {
      const hostname = new URL(target).hostname;
      let blocked = false;
      try {
        await guard.guardedFetch(target, { method: "GET" });
      } catch (error) {
        blocked = error instanceof NonLoopbackBlockedError;
      }
      if (!blocked) {
        fail(
          "c",
          `non-loopback attempt to ${hostname} was NOT blocked by NetworkGuard`,
        );
      } else {
        blockedCount += 1;
        console.log(
          `verify:offline: non-loopback attempt blocked: ${hostname}`,
        );
      }
    }
    const summary = guard.summary();
    if (summary.externalRequests !== 0) {
      fail(
        "c",
        `guard externalRequests=${summary.externalRequests} (expected 0)`,
      );
    } else if (summary.blockedRequests < 2) {
      fail(
        "c",
        `guard blockedRequests=${summary.blockedRequests} (expected >= 2)`,
      );
    } else if (blockedCount === NON_LOOPBACK_TARGETS.length) {
      pass(
        "c",
        `non-loopback attempts blocked (${blockedCount}/${NON_LOOPBACK_TARGETS.length}); externalRequests=${summary.externalRequests} blockedRequests=${summary.blockedRequests} totalChecked=${summary.totalChecked}`,
      );
    }
  } finally {
    await pair.stopAll();
    if (pair.a.listening || pair.b.listening) {
      fail("a", "server still listening after stopAll()");
    } else {
      console.log("verify:offline: servers stopped, no residual listener");
    }
  }

  // ---- (b) real fixed-mode TR-ALL run through the real CLI ----
  const run = await runFixedSuite();
  if (run.exitCode !== 0) {
    fail(
      "b",
      `fixed TR-ALL CLI run exited ${run.exitCode} (expected 0); stderr: ${run.stderr.trim().split("\n").at(-1) ?? "(empty)"}`,
    );
  } else {
    const reportLine = run.stdout
      .split("\n")
      .find((line) => line.startsWith("Report: "));
    if (reportLine === undefined) {
      fail("b", "CLI stdout has no 'Report: <path>' line");
    } else {
      const reportPath = reportLine.slice("Report: ".length).trim();
      let report: TokenRouteReport;
      try {
        report = JSON.parse(
          await readFile(reportPath, "utf8"),
        ) as TokenRouteReport;
      } catch {
        fail("b", `cannot read/parse the run report at ${reportPath}`);
        report = null as unknown as TokenRouteReport;
      }
      if (report !== null) {
        const problems: string[] = [];
        if (report.schemaVersion !== "tokenroute.report/1") {
          problems.push(`schemaVersion=${String(report.schemaVersion)}`);
        }
        if (report.summary?.total !== 20) {
          problems.push(`summary.total=${String(report.summary?.total)}`);
        }
        if (report.summary?.matched !== 20) {
          problems.push(`summary.matched=${String(report.summary?.matched)}`);
        }
        const unmatched = report.scenarios.filter((row) => !row.matched);
        if (unmatched.length > 0) {
          problems.push(
            `unmatched scenarios: ${unmatched.map((row) => row.scenarioId).join(",")}`,
          );
        }
        if (report.externalRequests !== 0) {
          problems.push(`externalRequests=${String(report.externalRequests)}`);
        }
        if (report.tokenPlaintextPersisted !== false) {
          problems.push("tokenPlaintextPersisted is not false");
        }
        if (!/externalRequests=0\b/.test(run.stdout)) {
          problems.push("CLI stdout has no 'externalRequests=0' guard line");
        }
        if (problems.length > 0) {
          fail("b", `fixed TR-ALL report problems: ${problems.join("; ")}`);
        } else {
          pass(
            "b",
            `fixed TR-ALL CLI run exit 0; report ${report.runId}: 20/20 matched, externalRequests=0, tokenPlaintextPersisted=false`,
          );
        }
      }
    }
  }

  // ---- (d) run log must contain no public hostname / IP ----
  const runLog = `${run.stdout}\n${run.stderr}`;
  const logProblems: string[] = [];
  for (const match of runLog.matchAll(/https?:\/\/([^\s"'/]+)/g)) {
    const host = match[1].toLowerCase();
    const bareHost = host.startsWith("[") ? host : host.split(":")[0];
    if (!LOOPBACK_HOSTS.has(bareHost)) {
      logProblems.push(`URL with non-loopback host in run log: ${bareHost}`);
    }
  }
  for (const match of runLog.matchAll(
    /\b(?:\d{1,3}\.){3}\d{1,3}\b/g,
  )) {
    if (match[0] !== "127.0.0.1") {
      logProblems.push(`non-loopback IPv4 in run log: ${match[0]}`);
    }
  }
  for (const host of ["example.com", "example.org", "example.net"]) {
    if (runLog.includes(host)) {
      logProblems.push(`public hostname in run log: ${host}`);
    }
  }
  if (logProblems.length > 0) {
    fail("d", [...new Set(logProblems)].join("; "));
  } else {
    pass(
      "d",
      "CLI run log contains no public hostname/IP (only 127.0.0.1 loopback references)",
    );
  }

  if (failures.length > 0) {
    console.log(
      `verify:offline: FAIL (${failures.length} check(s) failed: ${[...new Set(failures)].join(", ")})`,
    );
    process.exitCode = 1;
    return;
  }
  console.log("verify:offline: PASS (checks a, b, c, d all passed)");
}

main().catch((error: unknown) => {
  console.error(
    `verify:offline: FAIL (gate error): ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
});

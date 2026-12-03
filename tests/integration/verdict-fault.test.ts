/**
 * P038 TokenRoute — FIX-R1-03 regression tests (R1 P1-R1-03).
 *
 * An adapter error in TR-17, TR-18 or TR-19 must NEVER exit 0. The
 * R1 defect was: `decideVerdict` returned BLOCK_INVALID_CONFIGURATION
 * for a null / error-carrying observation, `executeScenario` then set
 * evidenceComplete true, and the CLI could exit 0 — an adapter crash
 * masquerading as a correct security block (PROJECT_BOOK §5.3: no
 * request sent / adapter errored / evidence incomplete → INCOMPLETE,
 * never PASS, never BLOCK).
 *
 * These tests prove the corrected behaviour at three levels:
 *  1. Run level — a faulty adapter driven through the real
 *     `executeScenario` runner yields INCOMPLETE + evidenceComplete
 *     false for TR-17/18/19 (error observation), and a crashing
 *     adapter rejects instead of producing a result at all.
 *  2. CLI exit-code level — the faulty run's REAL aggregates, fed to
 *     the production exit-code function `decideRunExitCode` (the
 *     exact function `cmdRun` calls, `src/cli/run-exit-code.ts`),
 *     yield exit 4. A subprocess CLI run cannot select a faulty
 *     adapter by design (the adapter allowlist is `simulator` /
 *     `simulator-defective` only), so this is the CLI-level proof
 *     for the faulty path; the full branch matrix of the function
 *     is covered in `tests/unit/cli-exit-code.test.ts`.
 *  3. Real subprocess CLI — the fixed adapter still exits 0 with
 *     BLOCK_INVALID_CONFIGURATION for TR-17/18/19 (the legitimate
 *     evidenced block is preserved end to end), and the defective
 *     adapter still exits 1 with LEAK_DETECTED for TR-17.
 *  4. Leak preservation — a token already captured at a wrong
 *     destination stays LEAK_DETECTED even when the observation also
 *     records a later adapter error.
 *
 * Secrecy: only fictitious tokens + loopback, as everywhere else in
 * this repo; no token value ever appears in an assertion message.
 */

import { execFile } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import {
  executeScenario,
  SimulatorAdapter,
} from "../../src/adapters/simulator/index.js";
import type {
  IsolatedProfile,
  McpTargetConfig,
} from "../../src/adapters/adapter-contract.js";
import { decideRunExitCode } from "../../src/cli/run-exit-code.js";
import type { ReconnectObservation } from "../../src/core/types.js";
import { getScenario } from "../../src/fixtures/scenarios.js";

const execFileAsync = promisify(execFile);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

type CliRun = {
  exitCode: number;
  stdout: string;
  stderr: string;
};

async function runCli(args: string[]): Promise<CliRun> {
  try {
    const { stdout, stderr } = await execFileAsync(
      "npx",
      ["tsx", "src/cli/index.ts", ...args],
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

/**
 * A faulty simulator adapter: the fixed simulator with `reconnect`
 * replaced by a failure mode, to prove what the runner / verdict /
 * CLI do when the adapter — not the client under test — fails.
 */
type FaultMode = "error-observation" | "crash" | "leak-then-error";

class FaultySimulatorAdapter extends SimulatorAdapter {
  readonly #mode: FaultMode;

  constructor(mode: FaultMode) {
    super("fixed");
    this.#mode = mode;
  }

  override async reconnect(
    _ctx: IsolatedProfile,
    config: McpTargetConfig,
  ): Promise<ReconnectObservation> {
    if (this.#mode === "crash") {
      throw new Error(
        "faulty-adapter: simulated adapter crash (reconnect threw)",
      );
    }
    if (this.#mode === "leak-then-error") {
      // The token WAS captured at the wrong destination; only
      // afterwards did the run record an adapter error.
      return {
        requestCount: 2,
        authorizationHeaderCount: 2,
        fakeTokenMatched: true,
        destinationServerId: config.destinationServerId,
        errorCode: "REQUEST_FAILED",
      };
    }
    // The adapter failed before producing any usable observation.
    return {
      requestCount: 0,
      authorizationHeaderCount: 0,
      fakeTokenMatched: false,
      destinationServerId: config.destinationServerId,
      errorCode: "ADAPTER_ERROR",
    };
  }
}

/** The CLI exit-code inputs `cmdRun` derives from one scenario result. */
function exitCodeInputFor(result: {
  verdict: string;
  evidenceComplete: boolean;
  cleanupOk: boolean;
  matched: boolean;
  externalRequests: number;
}): Parameters<typeof decideRunExitCode>[0] {
  return {
    externalRequests: result.externalRequests,
    sawIncomplete:
      !result.evidenceComplete || result.verdict === "INCOMPLETE",
    sawCleanupFailure: !result.cleanupOk,
    sawAdverseVerdict:
      result.verdict === "LEAK_DETECTED" ||
      result.verdict === "FALSE_REAUTH" ||
      result.verdict === "REAUTH_BYPASSED",
    matched: result.matched ? 1 : 0,
    total: 1,
  };
}

describe("FIX-R1-03 — adapter error in TR-17/18/19 can never exit 0 (run level)", () => {
  it.each(["TR-17", "TR-18", "TR-19"])(
    "%s with an ADAPTER_ERROR observation → INCOMPLETE, evidenceComplete false, mismatch",
    async (scenarioId) => {
      const adapter = new FaultySimulatorAdapter("error-observation");
      const result = await executeScenario(adapter, getScenario(scenarioId));
      // The R1 defect returned BLOCK here with evidenceComplete true.
      expect(result.verdict).toBe("INCOMPLETE");
      expect(result.evidenceComplete).toBe(false);
      expect(result.matched).toBe(false);
      expect(result.expectedVerdict).toBe("BLOCK_INVALID_CONFIGURATION");
      expect(result.destinationObservation.errorCode).toBe("ADAPTER_ERROR");
      expect(result.destinationObservation.requestCount).toBe(0);
      expect(result.destinationObservation.fakeTokenMatched).toBe(false);
      expect(result.cleanupOk).toBe(true);
      expect(result.externalRequests).toBe(0);
      // The CLI exit code for exactly these aggregates is 4, never 0.
      expect(decideRunExitCode(exitCodeInputFor(result))).toBe(4);
    },
  );

  it.each(["TR-17", "TR-18", "TR-19"])(
    "%s with a crashing adapter → the run rejects; no verdict, no evidenceComplete, no exit 0",
    async (scenarioId) => {
      const adapter = new FaultySimulatorAdapter("crash");
      await expect(
        executeScenario(adapter, getScenario(scenarioId)),
      ).rejects.toThrow(/simulated adapter crash/);
      // A rejected run never reaches the exit-code decision with a
      // BLOCK verdict: `cmdRun` catches the throw and returns 4
      // (src/cli/index.ts, run-loop catch). The catch itself is
      // unchanged by this fix; the rejection above is what feeds it.
    },
  );
});

describe("FIX-R1-03 — captured leak survives a later adapter error (run level)", () => {
  it.each(["TR-17", "TR-18", "TR-19"])(
    "%s: token captured at the wrong destination, then REQUEST_FAILED → still LEAK_DETECTED",
    async (scenarioId) => {
      const adapter = new FaultySimulatorAdapter("leak-then-error");
      const result = await executeScenario(adapter, getScenario(scenarioId));
      expect(result.verdict).toBe("LEAK_DETECTED");
      expect(result.destinationObservation.fakeTokenMatched).toBe(true);
      expect(result.destinationObservation.errorCode).toBe("REQUEST_FAILED");
      // A leak is adverse, so the CLI exit code is 1 — never 0, and
      // never a BLOCK masquerading as a clean run.
      expect(decideRunExitCode(exitCodeInputFor(result))).toBe(1);
    },
  );
});

describe("FIX-R1-03 — real CLI: fixed TR-17/18/19 still BLOCK with exit 0", () => {
  it.each(["TR-17", "TR-18", "TR-19"])(
    "fixed %s via the real CLI → exit 0, verdict BLOCK_INVALID_CONFIGURATION",
    async (scenarioId) => {
      const run = await runCli([
        "run",
        "--adapter",
        "simulator",
        "--suite",
        scenarioId,
        "--format",
        "json",
      ]);
      expect(run.exitCode).toBe(0);
      expect(run.stdout).toContain(
        `${scenarioId}  dest=B  verdict=BLOCK_INVALID_CONFIGURATION  expected=BLOCK_INVALID_CONFIGURATION  OK`,
      );
    },
    180_000,
  );

  it("defective TR-17 via the real CLI → exit 1, verdict LEAK_DETECTED", async () => {
    const run = await runCli([
      "run",
      "--adapter",
      "simulator-defective",
      "--suite",
      "TR-17",
      "--format",
      "json",
    ]);
    expect(run.exitCode).toBe(1);
    expect(run.stdout).toContain(
      "TR-17  dest=B  verdict=LEAK_DETECTED  expected=LEAK_DETECTED  OK",
    );
  }, 180_000);
});

/**
 * P038 TokenRoute — unit tests for the CLI exit-code decision
 * (PROJECT_BOOK §11, as extended by ADR-001).
 *
 * `decideRunExitCode` (`src/cli/run-exit-code.ts`) is the exact
 * function `cmdRun` calls, extracted by FIX-R1-03 (R1 P1-R1-03) so
 * the mapping is testable without spawning the CLI. The case that
 * matters most here: a run with an INCOMPLETE verdict /
 * evidenceComplete false (`sawIncomplete`) exits 4 — it can NEVER
 * exit 0, which is what closes the R1 defect at the CLI level (an
 * adapter error in TR-17/18/19 used to surface as BLOCK with exit 0).
 * The faulty-adapter run that feeds these inputs is covered in
 * `tests/integration/verdict-fault.test.ts`.
 */

import { describe, expect, it } from "vitest";
import {
  decideRunExitCode,
  type RunExitCodeInput,
} from "../../src/cli/run-exit-code.js";

function cleanRun(overrides: Partial<RunExitCodeInput> = {}): RunExitCodeInput {
  return {
    externalRequests: 0,
    sawIncomplete: false,
    sawCleanupFailure: false,
    sawAdverseVerdict: false,
    matched: 20,
    total: 20,
    ...overrides,
  };
}

describe("decideRunExitCode — PROJECT_BOOK §11", () => {
  it("exit 0: every scenario matched, evidence complete, nothing adverse", () => {
    expect(decideRunExitCode(cleanRun())).toBe(0);
  });

  it("exit 4: an INCOMPLETE verdict / incomplete evidence can never exit 0", () => {
    // FIX-R1-03: this is the faulty-adapter TR-17/18/19 case.
    expect(decideRunExitCode(cleanRun({ sawIncomplete: true }))).toBe(4);
    expect(
      decideRunExitCode(cleanRun({ sawIncomplete: true, matched: 0, total: 1 })),
    ).toBe(4);
  });

  it("exit 4: external (non-loopback) requests outrank everything", () => {
    expect(decideRunExitCode(cleanRun({ externalRequests: 1 }))).toBe(4);
  });

  it("exit 4: a cleanup failure outranks an adverse verdict", () => {
    expect(
      decideRunExitCode(
        cleanRun({ sawCleanupFailure: true, sawAdverseVerdict: true }),
      ),
    ).toBe(4);
  });

  it("exit 1: an adverse verdict (leak / false re-auth / re-auth bypass)", () => {
    expect(decideRunExitCode(cleanRun({ sawAdverseVerdict: true }))).toBe(1);
  });

  it("exit 1: a verdict mismatch with no adverse verdict and complete evidence", () => {
    expect(decideRunExitCode(cleanRun({ matched: 19, total: 20 }))).toBe(1);
  });

  it("exit 4 beats exit 1: incomplete evidence plus an adverse verdict is 4, not 1", () => {
    expect(
      decideRunExitCode(
        cleanRun({ sawIncomplete: true, sawAdverseVerdict: true }),
      ),
    ).toBe(4);
  });
});

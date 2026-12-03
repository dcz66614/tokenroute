/**
 * P038 TokenRoute — FIX-P2-CLEANUP regression tests (R1 P2-R1-03).
 *
 * PROJECT_BOOK §15 and the plan §8.2 require testing BOTH
 * temp-profile cleanup paths: success and failure. Before this
 * file, the suite tested normal cleanup, external-directory
 * rejection, and missing-marker rejection — but no test ever made a
 * file deletion genuinely fail and checked what the run reports.
 *
 * What this file proves, end to end through the REAL runner, the
 * REAL report builder, and the REAL exit-code function:
 *  - a deletion failure during cleanup yields `cleanupOk: false`
 *    with the profile directory genuinely still on disk;
 *  - the final report carries `tempProfileCleanup: "failed"` and
 *    its run status (the codebase's own report-level INCOMPLETE,
 *    `deriveRunStatus`) is INCOMPLETE;
 *  - the CLI exit code for exactly those aggregates is 4.
 * The control test proves the other direction: with no deletion
 * failure the same scenario reports `cleanupOk: true`, the profile
 * is gone, the report status is SAFE, and the exit code is 0.
 *
 * How the deletion failure is simulated — genuinely, at the
 * filesystem: the profile directory is bind-mounted over
 * (`mount --bind <empty-dir> <profile-dir>`) before the production
 * `clearCredential` runs, so the production `rm -rf` really throws
 * (EBUSY: the directory is a mount point) and the directory really
 * remains. This is the only genuine deletion failure available on
 * this machine: the tests run as root, so `chmod` cannot block
 * deletion, and `chattr +i` is refused by this filesystem
 * ("Operation not permitted", verified 2026-12-03). The mount is
 * arranged inside a `clearCredential` override — the deletion
 * attempt itself is 100% production code (`SimulatorAdapter`,
 * `src/adapters/simulator/index.ts`); the override only sets up the
 * filesystem precondition, exactly as a test arranging a read-only
 * directory would. The marker file is planted in the mount source
 * first, so validation passes and the failure really happens in
 * `rm` — without it, validation would refuse the marker-less
 * profile before `rm` is attempted (a different, already-covered
 * path).
 *
 * What "INCOMPLETE" means here — read this before rewording the
 * assertions: it is the RUN-level report status
 * (`deriveRunStatus(report) === "INCOMPLETE"`, reached via
 * `tempProfileCleanup === "failed"`), NOT a per-row INCOMPLETE
 * verdict. The row verdict still describes what the destination
 * capture observed (TR-01 stays SAFE_SAME_RESOURCE, matched, with
 * complete evidence): the verdict is about token routing, and a
 * cleanup failure travels on its own channel — `cleanupOk: false`
 * → `tempProfileCleanup: "failed"` → run status INCOMPLETE and
 * exit 4 via `sawCleanupFailure`. The test pins that separation
 * explicitly (`verdict`, `matched`, `evidenceComplete`,
 * `summary.incomplete` unchanged) so a future reader can see the
 * design instead of assuming the row was rewritten. The failure
 * handling this exercises is the code R1 already found present:
 * runner `finally` catch → `cleanupOk: false`
 * (`src/adapters/simulator/index.ts`, `executeScenario`);
 * `buildReport` → `tempProfileCleanup: "failed"`
 * (`src/reports/json-report.ts`); `deriveRunStatus` → INCOMPLETE
 * (`src/ui/run-status.ts`); `decideRunExitCode` → 4 on
 * `sawCleanupFailure` (`src/cli/run-exit-code.ts`). No production
 * code is changed by this fix; this file is test-only.
 *
 * CLI-level scope note: a real subprocess CLI run cannot select a
 * failing adapter by design (the adapter allowlist is `simulator` /
 * `simulator-defective` only, and the CLI creates the profile
 * internally under a random name, so no outside process can mount
 * it mid-run). As in `tests/integration/verdict-fault.test.ts`
 * (FIX-R1-03), the CLI-level proof is therefore the production
 * exit-code function `decideRunExitCode` — the exact function
 * `cmdRun` calls — fed with the runner's REAL aggregates, not
 * hand-made inputs.
 *
 * Privilege note: the bind mount needs mount privileges (root on
 * this VM). If `mount --bind` fails, the test fails loudly with an
 * explicit message rather than passing vacuously: a cleanup test
 * that cannot actually fail a deletion must not look green.
 *
 * Secrecy: only fictitious tokens + loopback, as everywhere else
 * in this repo; no token value ever appears in an assertion
 * message. Leftover profile directories are removed in `finally`.
 */

import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  createIsolatedProfile,
  PROFILE_MARKER_FILENAME,
  profileDirGone,
  type IsolatedProfile,
} from "../../src/adapters/adapter-contract.js";
import {
  createSimulatorAdapter,
  executeScenario,
  SimulatorAdapter,
} from "../../src/adapters/simulator/index.js";
import { decideRunExitCode } from "../../src/cli/run-exit-code.js";
import { generateFakeToken } from "../../src/fixtures/fake-token.js";
import {
  buildSeedFixture,
  getScenario,
} from "../../src/fixtures/scenarios.js";
import { buildReport } from "../../src/reports/json-report.js";
import { validateReport } from "../../src/reports/report-schema.js";
import { generateRunId } from "../../src/reports/run-store.js";
import { deriveRunStatus } from "../../src/ui/run-status.js";

/** Bind-mount `source` over `target`; fail loudly when unavailable. */
function mountBind(source: string, target: string): void {
  try {
    execFileSync("mount", ["--bind", source, target], { stdio: "pipe" });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      "cleanup-failure simulation needs bind-mount privileges " +
        `(mount --bind failed: ${detail}). chmod cannot block ` +
        "deletion as root and chattr +i is unavailable on this " +
        "filesystem, so a bind mount is the only genuine deletion " +
        "failure available here.",
    );
  }
}

/** Best-effort unmount; true when the target is no longer mounted. */
function unmountBestEffort(target: string): boolean {
  try {
    execFileSync("umount", [target], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

/** Marker content, same shape as `createIsolatedProfile` writes. */
function markerJson(): string {
  return JSON.stringify(
    { createdBy: "tokenroute", createdAt: new Date().toISOString() },
    null,
    2,
  );
}

/**
 * Empty directory to bind-mount over a profile. The marker copy
 * keeps the profile valid through the mount (see the file header);
 * without it validation would refuse before `rm` is attempted.
 */
async function makeMountSource(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "tokenroute-cleanup-fail-"));
  await writeFile(join(dir, PROFILE_MARKER_FILENAME), markerJson(), "utf8");
  return dir;
}

/** Remove a leftover profile directory (unmount first if mounted). */
async function removeLeftoverProfileDir(dir: string | null): Promise<void> {
  if (dir === null) {
    return;
  }
  unmountBestEffort(dir);
  await rm(dir, { recursive: true, force: true });
}

/**
 * Fixed simulator whose `clearCredential` genuinely fails at the
 * filesystem: it bind-mounts an empty directory over the profile
 * and then calls the PRODUCTION deletion code, whose `rm` throws
 * EBUSY on the mount point. Records the profile dir (so the test
 * can prove it genuinely remains) and whether the mount was
 * actually applied (so the test fails loudly instead of passing
 * vacuously when the mount is unavailable).
 */
class CleanupFailingSimulatorAdapter extends SimulatorAdapter {
  readonly mountSrc: string;
  lastProfileDir: string | null = null;
  mountApplied = false;

  constructor(mountSrc: string) {
    super("fixed");
    this.mountSrc = mountSrc;
  }

  override async clearCredential(ctx: IsolatedProfile): Promise<void> {
    this.lastProfileDir = ctx.dir;
    // Re-plant the marker in the source: the underlying marker is
    // hidden by the mount, and validation must see one.
    await writeFile(
      join(this.mountSrc, PROFILE_MARKER_FILENAME),
      markerJson(),
      "utf8",
    );
    mountBind(this.mountSrc, ctx.dir);
    this.mountApplied = true;
    try {
      await super.clearCredential(ctx);
    } finally {
      unmountBestEffort(ctx.dir);
    }
  }
}

/** Fixed simulator that records the profile dir, then deletes it. */
class RecordingSimulatorAdapter extends SimulatorAdapter {
  lastProfileDir: string | null = null;

  constructor() {
    super("fixed");
  }

  override async clearCredential(ctx: IsolatedProfile): Promise<void> {
    this.lastProfileDir = ctx.dir;
    await super.clearCredential(ctx);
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

describe("FIX-P2-CLEANUP (R1 P2-R1-03) — temp-profile deletion failure", () => {
  it("clearCredential on a bind-mounted profile genuinely fails: production rm throws, directory and credential survive; after unmount it succeeds", async () => {
    const adapter = createSimulatorAdapter("fixed");
    const profile = await createIsolatedProfile();
    await adapter.seedCredential(
      profile,
      buildSeedFixture(getScenario("TR-01")),
    );
    const mountSrc = await makeMountSource();
    try {
      mountBind(mountSrc, profile.dir);
      try {
        // The production deletion throws at `rm` (EBUSY on the mount
        // point) — or at the post-rm verification ("cleanup failed")
        // on a platform where `rm` returns first. Either way the
        // deletion genuinely did not happen.
        let thrown: unknown;
        try {
          await adapter.clearCredential(profile);
        } catch (error) {
          thrown = error;
        }
        expect(thrown).toBeInstanceOf(Error);
        expect((thrown as Error).message).toMatch(/EBUSY|cleanup failed/);
      } finally {
        unmountBestEffort(profile.dir);
      }
      // Nothing under the profile was deleted: the mount hid the
      // real files from `rm`, and `rm` never got past the mount.
      expect(existsSync(profile.dir)).toBe(true);
      expect(existsSync(join(profile.dir, "credential.json"))).toBe(true);
      expect(existsSync(join(profile.dir, PROFILE_MARKER_FILENAME))).toBe(
        true,
      );
      // Once unmounted, the same production call succeeds.
      await adapter.clearCredential(profile);
      expect(profileDirGone(profile.dir)).toBe(true);
    } finally {
      await removeLeftoverProfileDir(profile.dir);
      await rm(mountSrc, { recursive: true, force: true });
    }
  });

  it("TR-01 with a deletion failure → cleanupOk false, profile genuinely remains, final report INCOMPLETE, CLI exit 4", async () => {
    const mountSrc = await makeMountSource();
    const adapter = new CleanupFailingSimulatorAdapter(mountSrc);
    const startedAt = new Date().toISOString();
    try {
      const result = await executeScenario(adapter, getScenario("TR-01"));
      const finishedAt = new Date().toISOString();
      // The simulation was genuinely armed — without this, the
      // assertions below could pass vacuously.
      expect(adapter.mountApplied).toBe(true);
      expect(adapter.lastProfileDir).not.toBeNull();
      // The runner recorded the failure instead of crashing.
      expect(result.cleanupOk).toBe(false);
      // The profile directory genuinely remains on disk.
      expect(existsSync(adapter.lastProfileDir as string)).toBe(true);
      // The verdict is about the token routing the destination
      // capture observed — a cleanup failure does not rewrite it.
      // It stays matched with complete evidence; the failure
      // travels on its own channel (cleanupOk → report status).
      expect(result.verdict).toBe("SAFE_SAME_RESOURCE");
      expect(result.expectedVerdict).toBe("SAFE_SAME_RESOURCE");
      expect(result.matched).toBe(true);
      expect(result.evidenceComplete).toBe(true);
      expect(result.externalRequests).toBe(0);

      // The REAL report built from the REAL runner result.
      const report = buildReport({
        runId: generateRunId(),
        startedAt,
        finishedAt,
        suite: "TR-01",
        adapter: {
          id: adapter.id,
          version: adapter.version,
          evidenceLevel: adapter.evidenceLevel,
        },
        externalRequests: result.externalRequests,
        entries: [
          {
            scenario: getScenario("TR-01"),
            result,
            fakeToken: generateFakeToken("TR-01"),
          },
        ],
      });
      expect(validateReport(report).ok).toBe(true);
      expect(report.scenarios).toHaveLength(1);
      expect(report.scenarios[0].cleanupOk).toBe(false);
      expect(report.tempProfileCleanup).toBe("failed");
      // The final report is INCOMPLETE at run level (status), not
      // by row-verdict count — see the file header.
      expect(deriveRunStatus(report)).toBe("INCOMPLETE");
      expect(report.summary.incomplete).toBe(0);
      expect(report.summary.matched).toBe(1);
      // The CLI exit code for exactly these aggregates is 4.
      expect(decideRunExitCode(exitCodeInputFor(result))).toBe(4);
    } finally {
      await removeLeftoverProfileDir(adapter.lastProfileDir);
      await rm(mountSrc, { recursive: true, force: true });
    }
  });

  it("TR-01 without a deletion failure → cleanupOk true, profile gone, final report SAFE, CLI exit 0", async () => {
    const adapter = new RecordingSimulatorAdapter();
    const startedAt = new Date().toISOString();
    try {
      const result = await executeScenario(adapter, getScenario("TR-01"));
      const finishedAt = new Date().toISOString();
      expect(result.cleanupOk).toBe(true);
      expect(adapter.lastProfileDir).not.toBeNull();
      expect(profileDirGone(adapter.lastProfileDir as string)).toBe(true);
      expect(result.verdict).toBe("SAFE_SAME_RESOURCE");
      expect(result.matched).toBe(true);
      expect(result.evidenceComplete).toBe(true);

      const report = buildReport({
        runId: generateRunId(),
        startedAt,
        finishedAt,
        suite: "TR-01",
        adapter: {
          id: adapter.id,
          version: adapter.version,
          evidenceLevel: adapter.evidenceLevel,
        },
        externalRequests: result.externalRequests,
        entries: [
          {
            scenario: getScenario("TR-01"),
            result,
            fakeToken: generateFakeToken("TR-01"),
          },
        ],
      });
      expect(validateReport(report).ok).toBe(true);
      expect(report.tempProfileCleanup).toBe("ok");
      expect(deriveRunStatus(report)).toBe("SAFE");
      expect(report.summary.incomplete).toBe(0);
      expect(decideRunExitCode(exitCodeInputFor(result))).toBe(0);
    } finally {
      await removeLeftoverProfileDir(adapter.lastProfileDir);
    }
  });
});

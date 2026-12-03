/**
 * P038 TokenRoute — FIX-CLEAN-EXIT regression tests.
 *
 * Follow-up to the FIX-P2-CLEANUP review (REVIEW-P2-CLEANUP §5):
 * a genuine temp-profile deletion failure during `tokenroute clean`
 * exited 2 (bad arguments) instead of 4 (cleanup failure).
 * `sweepTempProfiles` called `rm` directly; when `rm` threw (EBUSY
 * on a mount point) the error propagated before the post-`rm`
 * existence check that throws "... cleanup failed ... still
 * exists ...", and `cmdClean` maps to 4 only on those phrases —
 * so the raw EBUSY message fell through to 2. The fix catches the
 * `rm` throw in run-store and rethrows it in the cleanup-failed
 * shape (same for `deleteRunDirectory`, which had the identical
 * hole for the run directory itself).
 *
 * What this file proves, through the REAL CLI subprocess (the
 * `clean` path, unlike the `run` path, can be driven end to end:
 * the profile to delete is a leftover on disk, so it can be
 * bind-mounted before `clean` runs):
 *  - a deletion failure during `clean` exits 4 with an accurate
 *    "cleanup failed ... still exists ... (rm failed: EBUSY ...)"
 *    message, and the profile directory, its credential file, and
 *    its marker all survive;
 *  - the control direction: with no deletion failure the same
 *    `clean` exits 0 and the profile is gone;
 *  - `deleteRunDirectory` maps an `rm` throw the same way
 *    (rejects with "cleanup failed" / "still exists", directory
 *    survives).
 *
 * What this file deliberately does NOT change or re-prove:
 *  - the `run` path is untouched: any `clearCredential` throw
 *    already maps to `cleanupOk: false` → report INCOMPLETE →
 *    exit 4, proven by `tests/integration/cleanup-failure.test.ts`
 *    (3 tests, still green in the full suite);
 *  - exit 0/1/3 mappings and all verdict logic are untouched.
 *
 * Failure simulation, as in cleanup-failure.test.ts: the profile
 * (or run) directory is bind-mounted over before the production
 * deletion runs, so the production `rm -rf` really throws EBUSY
 * and the directory really remains. This is the only genuine
 * deletion failure on this machine: tests run as root, so `chmod`
 * cannot block deletion, and `chattr +i` is refused by this
 * filesystem ("Operation not permitted", verified 2026-12-03).
 * The marker is planted in the mount source first, so the sweep's
 * marker gate passes and the failure really happens in `rm` —
 * without it the sweep would skip the profile and `clean` would
 * exit 0 (confirmed by the P2-CLEANUP reviewer). Each test asserts
 * the mount was actually applied, so it fails loudly instead of
 * passing vacuously if the mount is unavailable (needs mount
 * privileges — root on this VM).
 *
 * Secrecy: only fictitious tokens + loopback, as everywhere else
 * in this repo; no token value ever appears in an assertion
 * message. Leftover profile/run directories are unmounted and
 * removed in `finally`.
 */

import { execFile, execFileSync } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  createIsolatedProfile,
  PROFILE_MARKER_FILENAME,
} from "../../src/adapters/adapter-contract.js";
import {
  createSimulatorAdapter,
} from "../../src/adapters/simulator/index.js";
import { buildSeedFixture, getScenario } from "../../src/fixtures/scenarios.js";
import {
  allocateRunDir,
  deleteRunDirectory,
  readLatestReport,
  resolveRunsRoot,
} from "../../src/reports/run-store.js";

const WORKTREE = resolve(import.meta.dirname, "../..");
const TSX_CLI = join(WORKTREE, "node_modules", "tsx", "dist", "cli.mjs");
const CLI_ENTRY = join(WORKTREE, "src", "cli", "index.ts");

async function makeTempCwd(): Promise<string> {
  return mkdtemp(join(tmpdir(), "tokenroute-clean-exit-"));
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

/** Bind-mount `source` over `target`; fail loudly when unavailable. */
function mountBind(source: string, target: string): void {
  try {
    execFileSync("mount", ["--bind", source, target], { stdio: "pipe" });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      "clean-exit simulation needs bind-mount privileges " +
        `(mount --bind failed: ${detail}). chmod cannot block ` +
        "deletion as root and chattr +i is unavailable on this " +
        "filesystem, so a bind mount is the only genuine deletion " +
        "failure available here.",
    );
  }
}

/** True when `target` is currently a mount point. */
function isMounted(target: string): boolean {
  const table = execFileSync("mount", { encoding: "utf8" });
  return table.split("\n").some((line) => line.includes(` on ${target} `));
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
 * without it the sweep would skip the profile as unmarked.
 */
async function makeMountSource(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "tokenroute-clean-exit-fail-"));
  await writeFile(join(dir, PROFILE_MARKER_FILENAME), markerJson(), "utf8");
  return dir;
}

/**
 * A recorded run plus a leftover marked profile carrying a
 * credential, as a crashed run would leave behind. Returns the run
 * id and the profile directory.
 */
async function prepareCleanTarget(cwd: string): Promise<{
  runId: string;
  profileDir: string;
}> {
  const run = await runCli(cwd, [
    "run",
    "--adapter",
    "simulator",
    "--suite",
    "TR-01",
  ]);
  expect(run.code).toBe(0);
  const { runId } = await readLatestReport(cwd);
  const adapter = createSimulatorAdapter("fixed");
  const profile = await createIsolatedProfile(cwd);
  await adapter.seedCredential(
    profile,
    buildSeedFixture(getScenario("TR-01")),
  );
  expect(existsSync(join(profile.dir, "credential.json"))).toBe(true);
  return { runId, profileDir: profile.dir };
}

describe("FIX-CLEAN-EXIT — temp-profile deletion failure during clean", () => {
  it(
    "real CLI clean --run latest on a bind-mounted leftover profile exits 4 and the profile + credential survive",
    { timeout: 120_000 },
    async () => {
      const cwd = await makeTempCwd();
      const mountSrc = await makeMountSource();
      let profileDir: string | null = null;
      try {
        const { runId, profileDir: dir } = await prepareCleanTarget(cwd);
        profileDir = dir;
        mountBind(mountSrc, profileDir);
        // The simulation was genuinely armed — without this, the
        // assertions below could pass vacuously.
        expect(isMounted(profileDir)).toBe(true);

        const cleaned = await runCli(cwd, ["clean", "--run", "latest"]);
        expect(cleaned.code).toBe(4);
        expect(cleaned.stderr).toMatch(/clean failed/);
        expect(cleaned.stderr).toMatch(/cleanup failed/);
        expect(cleaned.stderr).toMatch(/still exists/);
        expect(cleaned.stderr).toMatch(/EBUSY/);
        // The run directory itself was deleted before the sweep;
        // only the undeletable profile stopped the clean.
        expect(existsSync(join(resolveRunsRoot(cwd), runId))).toBe(false);
      } finally {
        if (profileDir !== null) {
          unmountBestEffort(profileDir);
        }
        await rm(mountSrc, { recursive: true, force: true });
      }
      // Checked after unmount: the mount hid the real files from
      // `rm`, and `rm` never got past the mount point.
      expect(existsSync(profileDir as string)).toBe(true);
      expect(existsSync(join(profileDir as string, "credential.json"))).toBe(
        true,
      );
      expect(
        existsSync(join(profileDir as string, PROFILE_MARKER_FILENAME)),
      ).toBe(true);
      await removeTempCwd(cwd);
    },
  );

  it(
    "control: real CLI clean --run latest with no deletion failure exits 0 and the profile is gone",
    { timeout: 120_000 },
    async () => {
      const cwd = await makeTempCwd();
      try {
        const { runId, profileDir } = await prepareCleanTarget(cwd);
        const cleaned = await runCli(cwd, ["clean", "--run", "latest"]);
        expect(cleaned.code).toBe(0);
        expect(cleaned.stdout).toContain(`Cleaned run ${runId}.`);
        expect(cleaned.stdout).toMatch(/Temp profiles removed: 1/);
        expect(existsSync(join(resolveRunsRoot(cwd), runId))).toBe(false);
        expect(existsSync(profileDir)).toBe(false);
      } finally {
        await removeTempCwd(cwd);
      }
    },
  );

  it("deleteRunDirectory on a bind-mounted run directory rejects as cleanup failed and the directory survives", async () => {
    const cwd = await makeTempCwd();
    const mountSrc = await mkdtemp(join(tmpdir(), "tokenroute-clean-exit-fail-"));
    let runDir: string | null = null;
    try {
      const allocated = await allocateRunDir(cwd);
      runDir = allocated.dir;
      mountBind(mountSrc, runDir);
      expect(isMounted(runDir)).toBe(true);
      let thrown: unknown;
      try {
        await deleteRunDirectory(allocated.runId, cwd);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(Error);
      expect((thrown as Error).message).toMatch(/cleanup failed/);
      expect((thrown as Error).message).toMatch(/still exists/);
      expect((thrown as Error).message).toMatch(/EBUSY/);
    } finally {
      if (runDir !== null) {
        unmountBestEffort(runDir);
      }
      await rm(mountSrc, { recursive: true, force: true });
    }
    expect(existsSync(runDir as string)).toBe(true);
    await removeTempCwd(cwd);
  });
});

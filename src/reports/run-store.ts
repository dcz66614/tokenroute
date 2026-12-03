/**
 * P038 TokenRoute — run store + safe cleanup (T006).
 *
 * Owns the on-disk layout for run reports and the safety rules for
 * `tokenroute clean`:
 *
 *   <cwd>/.tokenroute/
 *     runs/<runId>/report.json        one directory per run
 *     runs/<runId>/report.html        written by `report --latest --format html`
 *     runs/latest.txt                  runId of the most recent run
 *     tmp/tr-profile-<random>/        isolated profiles (T004 contract)
 *       .tokenroute-managed.json       marker proving TokenRoute created it
 *
 * Safety (PROJECT_BOOK §6 FR-12, §13 rule 7):
 * - `clean` only ever deletes a run directory strictly inside the
 *   runs root, or a temp profile directory strictly inside the temp
 *   root that carries the TokenRoute marker file. Anything else is
 *   refused with a plain Error (the CLI maps it to exit 2) and
 *   nothing is deleted.
 * - A run id must match `run-YYYYMMDD-HHmmss-<short-random>`; any
 *   other value (including `..`, absolute paths, or `latest` passed
 *   as a literal directory name) is rejected before any filesystem
 *   access.
 * - After deletion the path is verified gone; if anything remains,
 *   the caller gets an Error (CLI maps it to exit 4). A deletion
 *   that throws instead of returning (e.g. EBUSY on a mount point)
 *   is rethrown in the same cleanup-failed shape, so it is also
 *   exit 4 rather than a validation exit 2.
 * - The user's HOME, real Gemini profiles, and every directory
 *   outside the TokenRoute roots are never touched — this module has
 *   no code path that can address them.
 *
 * `runs/` and `tmp/` live under `.tokenroute/`, which is gitignored;
 * run reports are runtime evidence, not source. The handoff evidence
 * copies under `evidence/test-logs/` are made explicitly by the task
 * agent, never by this module.
 */

import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import {
  PROFILE_MARKER_FILENAME,
  TOKENROUTE_TMP_RELATIVE,
  isPathInside,
  resolveTmpRoot,
} from "../adapters/adapter-contract.js";
import type { TokenRouteReport } from "./report-schema.js";
import { assertValidReport } from "./report-schema.js";

/** Relative path of the runs root below the workspace. */
export const TOKENROUTE_RUNS_RELATIVE = join(".tokenroute", "runs");

/** File name of the JSON report inside a run directory. */
export const REPORT_JSON_FILENAME = "report.json";

/** File name of the HTML report inside a run directory. */
export const REPORT_HTML_FILENAME = "report.html";

/** File holding the most recent run id (plain text, one line). */
export const LATEST_POINTER_FILENAME = "latest.txt";

/** Run ids must match this shape; anything else is refused by clean/read. */
export const RUN_ID_PATTERN = /^run-\d{8}-\d{6}-[0-9a-z]{4,}$/;

/** Absolute path of the runs root for the current working directory. */
export function resolveRunsRoot(cwd: string = process.cwd()): string {
  return resolve(cwd, TOKENROUTE_RUNS_RELATIVE);
}

/** Two-digit local-time component. */
function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * Generate a run id from the LOCAL clock:
 * `run-YYYYMMDD-HHmmss-<6 hex chars>`. The random suffix plus a
 * collision check in `allocateRunDir` keeps ids unique even for two
 * runs started in the same second.
 */
export function generateRunId(now: Date = new Date()): string {
  const stamp =
    `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}` +
    `-${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
  return `run-${stamp}-${randomBytes(3).toString("hex")}`;
}

/**
 * Allocate a fresh run directory (creating the runs root if needed).
 * Retries with a new id when the directory already exists, so two
 * runs in the same second can never share a directory.
 */
export async function allocateRunDir(
  cwd: string = process.cwd(),
): Promise<{ runId: string; dir: string }> {
  const runsRoot = resolveRunsRoot(cwd);
  await mkdir(runsRoot, { recursive: true });
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const runId = generateRunId();
    const dir = join(runsRoot, runId);
    if (!existsSync(dir)) {
      await mkdir(dir);
      return { runId, dir };
    }
  }
  throw new Error("run-store: could not allocate a unique run directory");
}

/** Record `runId` as the most recent run (overwrites the pointer). */
export async function writeLatestPointer(
  runId: string,
  cwd: string = process.cwd(),
): Promise<void> {
  const runsRoot = resolveRunsRoot(cwd);
  await mkdir(runsRoot, { recursive: true });
  await writeFile(join(runsRoot, LATEST_POINTER_FILENAME), `${runId}\n`, "utf8");
}

/**
 * Read the latest run id from the pointer file, falling back to the
 * newest run directory name when the pointer is missing or stale.
 * Returns null when no run exists at all.
 */
export async function readLatestRunId(
  cwd: string = process.cwd(),
): Promise<string | null> {
  const runsRoot = resolveRunsRoot(cwd);
  try {
    const raw = await readFile(join(runsRoot, LATEST_POINTER_FILENAME), "utf8");
    const runId = raw.trim();
    if (RUN_ID_PATTERN.test(runId) && existsSync(join(runsRoot, runId))) {
      return runId;
    }
  } catch {
    // Fall through to the directory scan.
  }
  const ids = await listRunIds(cwd);
  return ids.length === 0 ? null : ids[ids.length - 1];
}

/** Sorted run ids present in the runs root (oldest first). */
export async function listRunIds(cwd: string = process.cwd()): Promise<string[]> {
  const runsRoot = resolveRunsRoot(cwd);
  let entries: Array<{ name: string; isDirectory: () => boolean }>;
  try {
    entries = await readdir(runsRoot, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((entry) => RUN_ID_PATTERN.test(entry))
    .sort();
}

/**
 * Resolve a run id to its directory, validating the id shape and that
 * the resolved path is strictly inside the runs root. Throws on any
 * invalid id — never returns a path outside the runs root.
 */
export function resolveRunDir(runId: string, cwd: string = process.cwd()): string {
  if (!RUN_ID_PATTERN.test(runId)) {
    throw new Error(
      `run-store: refusing run id ${JSON.stringify(runId)} (expected run-YYYYMMDD-HHmmss-<short-random>)`,
    );
  }
  const runsRoot = resolveRunsRoot(cwd);
  const dir = resolve(runsRoot, runId);
  if (!isPathInside(runsRoot, dir)) {
    throw new Error("run-store: refusing run directory outside the runs root");
  }
  return dir;
}

/**
 * Read and schema-validate the JSON report of one run. Throws when
 * the run does not exist, the file is missing/unparseable, or the
 * report fails schema validation.
 */
export async function readReport(
  runId: string,
  cwd: string = process.cwd(),
): Promise<TokenRouteReport> {
  const dir = resolveRunDir(runId, cwd);
  let raw: string;
  try {
    raw = await readFile(join(dir, REPORT_JSON_FILENAME), "utf8");
  } catch {
    throw new Error(`run-store: no report found for run ${runId}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`run-store: report for run ${runId} is not valid JSON`);
  }
  return assertValidReport(parsed);
}

/** Read the most recent run's report; throws when no run exists. */
export async function readLatestReport(
  cwd: string = process.cwd(),
): Promise<{ runId: string; report: TokenRouteReport }> {
  const runId = await readLatestRunId(cwd);
  if (runId === null) {
    throw new Error("run-store: no TokenRoute runs recorded yet");
  }
  return { runId, report: await readReport(runId, cwd) };
}

/**
 * Delete one run directory (validated: id shape + inside runs root).
 * Verifies the directory is gone afterwards. If the latest pointer
 * named this run, it is cleared. Throws when validation fails or
 * anything remains.
 */
export async function deleteRunDirectory(
  runId: string,
  cwd: string = process.cwd(),
): Promise<void> {
  const dir = resolveRunDir(runId, cwd);
  if (!existsSync(dir)) {
    throw new Error(`run-store: run ${runId} does not exist`);
  }
  try {
    await rm(dir, { recursive: true, force: true });
  } catch (error) {
    // `rm` throwing (e.g. EBUSY on a mount point) is a deletion
    // failure, not a validation failure: rethrow in the
    // cleanup-failed shape the CLI maps to exit 4, instead of
    // letting the raw `rm` message fall through to exit 2.
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `run-store: cleanup failed, run directory still exists: ${runId} (rm failed: ${detail})`,
    );
  }
  if (existsSync(dir)) {
    throw new Error(`run-store: cleanup failed, run directory still exists: ${runId}`);
  }
  const runsRoot = resolveRunsRoot(cwd);
  try {
    const pointer = (await readFile(join(runsRoot, LATEST_POINTER_FILENAME), "utf8")).trim();
    if (pointer === runId) {
      await rm(join(runsRoot, LATEST_POINTER_FILENAME), { force: true });
    }
  } catch {
    // No pointer file: nothing to clear.
  }
}

export type TempSweepResult = {
  /** Marker-carrying profile directories deleted. */
  deleted: string[];
  /** Directories skipped because they lack the marker (never deleted). */
  skippedUnmarked: string[];
};

/**
 * Sweep leftover TokenRoute temp profiles under `.tokenroute/tmp/`.
 * Only directories that carry the marker file are deleted; unmarked
 * directories are reported as skipped and left untouched. Throws when
 * a marked directory cannot be removed or is still present afterwards.
 */
export async function sweepTempProfiles(
  cwd: string = process.cwd(),
): Promise<TempSweepResult> {
  const tmpRoot = resolveTmpRoot(cwd);
  const deleted: string[] = [];
  const skippedUnmarked: string[] = [];
  let entries: string[];
  try {
    entries = await readdir(tmpRoot);
  } catch {
    return { deleted, skippedUnmarked };
  }
  for (const entry of entries) {
    const dir = resolve(tmpRoot, entry);
    if (!isPathInside(tmpRoot, dir)) {
      continue;
    }
    let isDir = false;
    try {
      isDir = (await stat(dir)).isDirectory();
    } catch {
      continue;
    }
    if (!isDir) {
      continue;
    }
    const hasMarker = existsSync(join(dir, PROFILE_MARKER_FILENAME));
    if (!hasMarker) {
      skippedUnmarked.push(dir);
      continue;
    }
    try {
      await rm(dir, { recursive: true, force: true });
    } catch (error) {
      // `rm` throwing (e.g. EBUSY on a mount point) is a deletion
      // failure, not a validation failure: rethrow in the
      // cleanup-failed shape the CLI maps to exit 4, instead of
      // letting the raw `rm` message fall through to exit 2.
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(
        `run-store: temp profile cleanup failed, directory still exists: ${dir} (rm failed: ${detail})`,
      );
    }
    if (existsSync(dir)) {
      throw new Error(`run-store: temp profile cleanup failed, directory still exists: ${dir}`);
    }
    deleted.push(dir);
  }
  return { deleted, skippedUnmarked };
}

/**
 * `clean --run <latest|runId>`: delete the run directory and sweep
 * leftover marked temp profiles. Returns the deleted run id and the
 * sweep result. Throws (nothing deleted yet, or only the run dir) on
 * validation failure; the CLI maps validation errors to exit 2 and
 * deletion failures to exit 4.
 */
export async function cleanRun(
  target: string,
  cwd: string = process.cwd(),
): Promise<{ runId: string; sweep: TempSweepResult }> {
  let runId: string;
  if (target === "latest") {
    const latest = await readLatestRunId(cwd);
    if (latest === null) {
      throw new Error("run-store: no TokenRoute runs recorded yet, nothing to clean");
    }
    runId = latest;
  } else {
    runId = target;
  }
  await deleteRunDirectory(runId, cwd);
  const sweep = await sweepTempProfiles(cwd);
  return { runId, sweep };
}

/** True when `path` no longer exists (cleanup verification helper). */
export function pathGone(path: string): boolean {
  return !existsSync(path);
}

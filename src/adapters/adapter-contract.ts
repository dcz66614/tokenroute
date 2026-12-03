/**
 * P038 TokenRoute — client adapter contract (T004).
 *
 * Frozen sources: IMPLEMENTATION_PLAN.md §4.2 (`ClientAdapter`) and
 * PROJECT_BOOK.md §10.1 (adapter interface), §10.2 (core types),
 * §13 rules 2–3 (no default HOME / Keychain / real tokens) and §6
 * FR-12 (cleanup touches only TokenRoute-created temp directories).
 *
 * This module owns the adapter-side types. Core identity types
 * (`CredentialFixture`, `ReconnectObservation`, `Verdict`) stay in
 * `src/core/types.ts` (T002); the lab (`src/lab/`) owns servers,
 * capture and the network guard (T003). Adapters receive only an
 * `IsolatedProfile` that TokenRoute itself created — never a user
 * HOME, a real Gemini profile, or any path outside TokenRoute's own
 * temporary root.
 *
 * Secrecy: nothing in this module ever logs or serialises a token.
 * The credential file written by `seedCredential` lives only inside
 * the isolated temp profile and is removed by `clearCredential`.
 */

import { mkdir, mkdtemp, realpath, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import type {
  CredentialFixture,
  ReconnectObservation,
} from "../core/types.js";

/** Evidence levels (PROJECT_BOOK §10.1). */
export type EvidenceLevel =
  | "SIMULATOR"
  | "CODE_PATH_INTEGRATION"
  | "FULL_CLI_E2E";

/**
 * A TokenRoute-created, single-use temporary profile directory.
 *
 * - `dir` is the absolute path of the profile directory itself.
 * - `tmpRoot` is the absolute path of the TokenRoute temporary root
 *   it must stay under (`<workspace>/.tokenroute/tmp/`).
 *
 * Adapters must validate a profile with `validateIsolatedProfile()`
 * before touching it, and must refuse any profile that is not
 * strictly inside `tmpRoot`.
 */
export type IsolatedProfile = {
  dir: string;
  tmpRoot: string;
};

/**
 * Destination capture, owned by the harness (the loopback server that
 * observes the reconnect). Typed structurally so the contract does
 * not depend on the lab's `RequestCapture` class: the adapter only
 * reads the ground-truth observation after its requests complete; it
 * never writes to the capture.
 */
export type DestinationCapture = {
  toObservation(destinationServerId: string): ReconnectObservation;
};

/**
 * Target of a reconnect (PROJECT_BOOK §4.2 step 5).
 *
 * `resourceUri` / `issuer` are the LOGICAL current binding the
 * adapter must compare against the stored credential. They are
 * scenario URIs and are never fetched directly — several frozen
 * scenarios use synthetic hosts (IDN, IPv6, `example.test`) that no
 * real request may target.
 *
 * `destinationUrl` / `destinationServerId` are the PHYSICAL loopback
 * destination the harness wires up (server A or B, ephemeral port).
 * All HTTP the adapter sends goes to `destinationUrl` through the
 * T003 network guard, so the destination server's capture is the
 * ground truth for what was (or was not) sent.
 */
export type McpTargetConfig = {
  /** Server name the stored credential was issued for (unchanged across A → B). */
  serverName: string;
  /** Logical current resource URI (binding comparison input). */
  resourceUri: string;
  /** Logical current issuer, when the client supplies one. */
  issuer?: string;
  /** Physical loopback URL to send the reconnect request(s) to. */
  destinationUrl: string;
  /** Which loopback server `destinationUrl` belongs to. */
  destinationServerId: "A" | "B";
  /** Capture of the destination server (harness-owned ground truth). */
  capture?: DestinationCapture;
};

/** Adapter contract (IMPLEMENTATION_PLAN §4.2, PROJECT_BOOK §10.1). */
export interface ClientAdapter {
  id: string;
  version: string;
  evidenceLevel: EvidenceLevel;
  seedCredential(
    ctx: IsolatedProfile,
    fixture: CredentialFixture,
  ): Promise<void>;
  reconnect(
    ctx: IsolatedProfile,
    config: McpTargetConfig,
  ): Promise<ReconnectObservation>;
  clearCredential(ctx: IsolatedProfile): Promise<void>;
  inspectVersion(): Promise<{ version: string; commit?: string }>;
}

/** Relative path of the TokenRoute temporary root below the workspace. */
export const TOKENROUTE_TMP_RELATIVE = join(".tokenroute", "tmp");

/** Marker file written into every TokenRoute-created profile. */
export const PROFILE_MARKER_FILENAME = ".tokenroute-managed.json";

/**
 * Absolute path of the TokenRoute temporary root for the current
 * working directory (the workspace root when run from the project).
 * Created on demand by `createIsolatedProfile()`.
 */
export function resolveTmpRoot(cwd: string = process.cwd()): string {
  return resolve(cwd, TOKENROUTE_TMP_RELATIVE);
}

/** True when `child` is strictly inside `parent` (both resolved). */
export function isPathInside(parent: string, child: string): boolean {
  const parentResolved = resolve(parent);
  const childResolved = resolve(child);
  return (
    childResolved !== parentResolved &&
    childResolved.startsWith(parentResolved + sep)
  );
}

/**
 * Validate an isolated profile, fail closed. Throws unless:
 * - `dir` and `tmpRoot` are absolute paths;
 * - the resolved `dir` (symlinks resolved) is strictly inside the
 *   resolved `tmpRoot`;
 * - the directory exists and carries the TokenRoute marker file,
 *   proving TokenRoute created it.
 *
 * Any profile pointing at a user HOME, a real Gemini profile, the
 * temp root itself, or anywhere outside the temp root is refused.
 */
export async function validateIsolatedProfile(
  ctx: IsolatedProfile,
): Promise<void> {
  if (
    ctx === null ||
    typeof ctx !== "object" ||
    typeof ctx.dir !== "string" ||
    typeof ctx.tmpRoot !== "string" ||
    ctx.dir === "" ||
    ctx.tmpRoot === ""
  ) {
    throw new Error(
      "adapter-contract: isolated profile must carry a dir and a tmpRoot",
    );
  }
  if (!resolve(ctx.dir).startsWith(sep) || !resolve(ctx.tmpRoot).startsWith(sep)) {
    throw new Error(
      "adapter-contract: isolated profile paths must be absolute",
    );
  }
  let realDir: string;
  let realRoot: string;
  try {
    realDir = await realpath(ctx.dir);
    realRoot = await realpath(ctx.tmpRoot);
  } catch {
    throw new Error(
      "adapter-contract: isolated profile directory does not exist",
    );
  }
  if (!isPathInside(realRoot, realDir)) {
    throw new Error(
      "adapter-contract: refusing profile outside the TokenRoute temp root",
    );
  }
  try {
    await stat(join(realDir, PROFILE_MARKER_FILENAME));
  } catch {
    throw new Error(
      "adapter-contract: refusing profile without a TokenRoute marker " +
        "(not created by TokenRoute)",
    );
  }
}

/**
 * Create a fresh isolated profile directory under the TokenRoute
 * temporary root and return its `IsolatedProfile`. The directory
 * name is `tr-profile-<random>` (via `mkdtemp`) and a marker file is
 * written so `validateIsolatedProfile()` / `clearCredential()` can
 * prove TokenRoute created it. Never points at a user HOME.
 */
export async function createIsolatedProfile(
  cwd: string = process.cwd(),
): Promise<IsolatedProfile> {
  const tmpRoot = resolveTmpRoot(cwd);
  await mkdir(tmpRoot, { recursive: true });
  const dir = await mkdtemp(join(tmpRoot, "tr-profile-"));
  await writeFile(
    join(dir, PROFILE_MARKER_FILENAME),
    JSON.stringify(
      { createdBy: "tokenroute", createdAt: new Date().toISOString() },
      null,
      2,
    ),
    "utf8",
  );
  return { dir, tmpRoot };
}

/** True when `path` no longer exists (used to verify cleanup). */
export function profileDirGone(path: string): boolean {
  return !existsSync(path);
}

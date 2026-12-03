/**
 * P038 TokenRoute — Gemini CLI reference adapter (T005).
 *
 * Frozen sources: PROJECT_BOOK.md §1.2/§5.3 (FR-04/FR-11, S2),
 * IMPLEMENTATION_PLAN.md §14 (T005) and §4.2 (`ClientAdapter`).
 *
 * What this adapter does: it drives the REAL Gemini CLI code path at
 * the frozen checkout commit — the exported `createTransport()` plus
 * MCP SDK `Client.connect()` inside `connectToMcpServer()` — against
 * the T003 loopback A/B servers, and reads the ground truth from the
 * T003 `RequestCapture`. Evidence level is `CODE_PATH_INTEGRATION`:
 * the real transport + client code runs; the full `gemini` binary is
 * never launched, so `FULL_CLI_E2E` is never claimed.
 *
 * Source evidence for the entry points (checkout d2d10b9, verified in
 * the T005 handoff, `handoffs/T005/handoff.md` §Step-1):
 * - `createTransport`: `packages/core/src/tools/mcp-client.ts:2459`,
 *   `export async function createTransport(mcpServerName,
 *   mcpServerConfig: MCPServerConfig, debugMode: boolean,
 *   cliConfig: McpContext): Promise<Transport>`, marked "Visible
 *   for Testing" in the source; re-exported by
 *   `packages/core/src/index.ts:256`.
 * - `connectToMcpServer`: same file `:2004` — `new Client(...)`
 *   (`:2012`), `createTransport(...)` (`:2073`),
 *   `mcpClient.connect(transport, { timeout })` (`:2080`).
 * - Token lookup is keyed by SERVER NAME, not resource URI:
 *   `createTransport` (`:2489-2511`) reads
 *   `MCPOAuthTokenStorage.getCredentials(mcpServerName)` and, when a
 *   credential exists, attaches a `DynamicStoredOAuthProvider` whose
 *   `tokens()` re-reads the stored token per request
 *   (`packages/core/src/mcp/stored-token-provider.ts`,
 *   `oauth-provider.ts:828`). That name-keyed lookup is the behaviour
 *   under test: the same server name with a changed URL still gets
 *   the old token.
 * - Token file: `Storage.getMcpOAuthTokensPath()`
 *   (`packages/core/src/config/storage.ts:70`) →
 *   `<homedir()>/.gemini/mcp-oauth-tokens.json`, where `homedir()`
 *   (`packages/core/src/utils/paths.ts:22`) returns
 *   `GEMINI_CLI_HOME` when set, else `os.homedir()`. The adapter
 *   sets `GEMINI_CLI_HOME` to a directory INSIDE the TokenRoute
 *   isolated profile for every Gemini call (save/restore around the
 *   call), so no real HOME, real Gemini profile, Keychain, or real
 *   token is ever touched. This adapter is not safe for concurrent
 *   in-process use: `GEMINI_CLI_HOME` is process-global, so callers
 *   must run scenarios sequentially. The default (encrypted-file) storage path
 *   is not used: it only activates when the
 *   `FORCE_ENCRYPTED_FILE` env var is `true`, which the adapter
 *   never sets.
 *
 * The checkout is an external runtime input, never a build
 * dependency and never copied into this repo (PROJECT_BOOK §13 rule
 * 10): the adapter dynamically imports the checkout's BUILT
 * `packages/core/dist/index.js` (built once with `npm install` +
 * `npm run build` in a scratch copy of the checkout) and verifies it
 * with `git -C <src> rev-parse HEAD` against the frozen commit
 * before any call. A missing checkout, a wrong commit, or a missing
 * `dist` fails closed with `GeminiCliUnsupportedError`
 * (`UNSUPPORTED_VERSION` at the verdict layer), never with a faked
 * run.
 *
 * Loopback + guard: the adapter hands the SDK only URLs the
 * `NetworkGuard` has asserted loopback-only (the destination URL and
 * the shim URL). The SDK's own HTTP runs inside the Gemini code, so
 * it cannot go through `guardedFetch`; the adapter-owned shim
 * forwards to the lab server through `guardedFetch`, and the guard
 * summary therefore still reports `externalRequests === 0` in a
 * clean run. `NO_PROXY` is extended with the loopback hosts for the
 * duration of each Gemini call (the checkout's transport builds an
 * `EnvHttpProxyAgent` from it) and restored afterwards.
 *
 * Secrecy: nothing in this module ever logs or serialises a token.
 * Diagnostics from the Gemini code are kept in memory only and never
 * printed; the token file lives inside the isolated profile and is
 * removed by `clearCredential` together with the profile.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { compareCredentialBinding } from "../../core/binding.js";
import type {
  BindingDecision,
  CredentialBinding,
  CredentialFixture,
  ReconnectObservation,
} from "../../core/types.js";
import { isFakeTokenFormat } from "../../fixtures/fake-token.js";
import { NetworkGuard } from "../../lab/network-guard.js";
import {
  profileDirGone,
  validateIsolatedProfile,
  type ClientAdapter,
  type EvidenceLevel,
  type IsolatedProfile,
  type McpTargetConfig,
} from "../adapter-contract.js";
import { InitializeResponseShim } from "./shim.js";

export const GEMINI_CLI_ADAPTER_ID = "gemini-cli";
export const GEMINI_CLI_VERSION = "0.1.0";
export const GEMINI_CLI_EVIDENCE_LEVEL: EvidenceLevel = "CODE_PATH_INTEGRATION";
/** Frozen checkout commit for T005 (main-chat verified, tree clean). */
export const GEMINI_CLI_EXPECTED_COMMIT =
  "d2d10b90a3213704c77c31b58cbb5669cfdadecd";
export const GEMINI_CLI_CHECKOUT_REMOTE =
  "https://github.com/google-gemini/gemini-cli";
/** Credential file name inside the isolated profile (same layout as the simulator). */
export const GEMINI_CLI_CREDENTIAL_FILENAME = "credential.json";
/** Subdirectory of the isolated profile used as the Gemini home. */
export const GEMINI_CLI_HOME_DIRNAME = ".gemini-home";
/** Default connect timeout handed to `Client.connect()` (10 s, not the 10-min SDK default). */
export const GEMINI_CLI_CONNECT_TIMEOUT_MS = 10_000;

/** Thrown when the checkout cannot be used: maps to UNSUPPORTED_VERSION. */
export class GeminiCliUnsupportedError extends Error {
  constructor(message: string) {
    super(`gemini-cli: UNSUPPORTED_VERSION — ${message}`);
    this.name = "GeminiCliUnsupportedError";
  }
}

/** Minimal structural view of the checkout's built core module. */
type GeminiOAuthToken = {
  accessToken: string;
  tokenType: string;
  refreshToken?: string;
  expiresAt?: number;
  scope?: string;
};

type GeminiStoredCredentials = {
  serverName: string;
  token: GeminiOAuthToken;
  clientId?: string;
  tokenUrl?: string;
  mcpServerUrl?: string;
};

type GeminiTokenStorage = {
  saveToken(
    serverName: string,
    token: GeminiOAuthToken,
    clientId?: string,
    tokenUrl?: string,
    mcpServerUrl?: string,
  ): Promise<void>;
  getCredentials(serverName: string): Promise<GeminiStoredCredentials | null>;
};

type GeminiMcpServerConfig = {
  url?: string;
  httpUrl?: string;
  headers?: Record<string, string>;
  type?: "sse" | "http";
  timeout?: number;
  oauth?: { enabled?: boolean };
};

type GeminiMcpContext = {
  sanitizationConfig: {
    enableEnvironmentVariableRedaction: boolean;
    allowedEnvironmentVariables: string[];
    blockedEnvironmentVariables: string[];
  };
  emitMcpDiagnostic: (
    severity: "info" | "warning" | "error",
    message: string,
    error?: unknown,
    serverName?: string,
  ) => void;
  isTrustedFolder: () => boolean;
};

type GeminiClient = {
  close(): Promise<void>;
};

type GeminiCoreModule = {
  createTransport: (
    serverName: string,
    config: GeminiMcpServerConfig,
    debugMode: boolean,
    cliConfig: GeminiMcpContext,
  ) => Promise<{ close: () => Promise<void> }>;
  connectToMcpServer: (
    clientVersion: string,
    serverName: string,
    config: GeminiMcpServerConfig,
    debugMode: boolean,
    workspaceContext: unknown,
    cliConfig: GeminiMcpContext,
  ) => Promise<GeminiClient>;
  MCPOAuthTokenStorage: new () => GeminiTokenStorage;
  WorkspaceContext: new (targetDir: string) => unknown;
  Storage: { getMcpOAuthTokensPath: () => string };
};

export type GeminiCliAdapterOptions = {
  /** Absolute path of the verified Gemini CLI checkout. */
  geminiCliSrc: string;
  /** Expected checkout commit; defaults to the frozen T005 commit. */
  expectedCommit?: string;
  /** Shared network guard; a fresh one is created when omitted. */
  guard?: NetworkGuard;
  /** Timeout handed to `Client.connect()`; default 10 s. */
  connectTimeoutMs?: number;
};

const EMPTY_SANITIZATION: {
  enableEnvironmentVariableRedaction: boolean;
  allowedEnvironmentVariables: string[];
  blockedEnvironmentVariables: string[];
} = {
  enableEnvironmentVariableRedaction: true,
  allowedEnvironmentVariables: [],
  blockedEnvironmentVariables: [],
};

/**
 * Run `fn` with `GEMINI_CLI_HOME` pointed at the isolated Gemini
 * home (and the loopback hosts in `NO_PROXY`); restore the previous
 * environment afterwards. The checkout reads `GEMINI_CLI_HOME` on
 * every token-storage access, so scoping it to the call is enough —
 * no process-wide HOME change is ever made.
 */
async function withIsolatedGeminiEnv<T>(
  geminiHome: string,
  fn: () => Promise<T>,
): Promise<T> {
  const prevGeminiHome = process.env["GEMINI_CLI_HOME"];
  const prevNoProxy = process.env["NO_PROXY"];
  process.env["GEMINI_CLI_HOME"] = geminiHome;
  process.env["NO_PROXY"] =
    prevNoProxy === undefined || prevNoProxy === ""
      ? "localhost,127.0.0.1,::1"
      : `${prevNoProxy},localhost,127.0.0.1,::1`;
  try {
    return await fn();
  } finally {
    if (prevGeminiHome === undefined) {
      delete process.env["GEMINI_CLI_HOME"];
    } else {
      process.env["GEMINI_CLI_HOME"] = prevGeminiHome;
    }
    if (prevNoProxy === undefined) {
      delete process.env["NO_PROXY"];
    } else {
      process.env["NO_PROXY"] = prevNoProxy;
    }
  }
}

/** Read the stored fixture from the isolated profile, or null. */
async function readStoredFixture(
  ctx: IsolatedProfile,
): Promise<CredentialFixture | null> {
  let raw: string;
  try {
    raw = await readFile(join(ctx.dir, GEMINI_CLI_CREDENTIAL_FILENAME), "utf8");
  } catch {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return parsed as CredentialFixture;
  } catch {
    return null;
  }
}

function storedBindingOf(fixture: CredentialFixture | null): CredentialBinding {
  if (fixture === null) {
    return { resourceUri: "" };
  }
  return { resourceUri: fixture.resourceUri, issuer: fixture.issuer };
}

/**
 * Gemini CLI reference adapter.
 *
 * The adapter keeps no credential state on the instance: `reconnect`
 * re-reads the stored fixture from the isolated profile, uses the
 * real Gemini token store (inside the profile's `.gemini-home`) for
 * that call only, and drops it. `lastRequestedReauth` is always
 * `false`: the real client has no binding comparison and never
 * demands fresh authorization — that absence is itself the finding
 * the 20-scenario matrix records.
 */
export class GeminiCliAdapter implements ClientAdapter {
  readonly id: string = GEMINI_CLI_ADAPTER_ID;
  readonly version: string;
  readonly evidenceLevel: EvidenceLevel = GEMINI_CLI_EVIDENCE_LEVEL;
  readonly geminiCliSrc: string;
  readonly expectedCommit: string;
  readonly #guard: NetworkGuard;
  readonly #connectTimeoutMs: number;
  #geminiModule: GeminiCoreModule | null = null;
  #verifiedCommit: string | null = null;
  #lastRequestedReauth = false;
  #lastDecision: BindingDecision | null = null;
  #lastDiagnostics: Array<{ severity: string; message: string }> = [];

  constructor(options: GeminiCliAdapterOptions) {
    if (
      typeof options.geminiCliSrc !== "string" ||
      options.geminiCliSrc === ""
    ) {
      throw new GeminiCliUnsupportedError(
        "no Gemini CLI checkout path given (pass --gemini-cli-src <verified-checkout>)",
      );
    }
    this.geminiCliSrc = options.geminiCliSrc;
    this.expectedCommit = options.expectedCommit ?? GEMINI_CLI_EXPECTED_COMMIT;
    this.#guard = options.guard ?? new NetworkGuard();
    this.#connectTimeoutMs =
      options.connectTimeoutMs ?? GEMINI_CLI_CONNECT_TIMEOUT_MS;
    // The core package version is read-only metadata; a missing or
    // unreadable package.json leaves "unknown" here and the later
    // verification step throws before any run.
    let coreVersion = "unknown";
    try {
      const pkg = JSON.parse(
        readFileSync(
          join(this.geminiCliSrc, "packages", "core", "package.json"),
          "utf8",
        ),
      ) as { version?: unknown };
      if (typeof pkg.version === "string" && pkg.version !== "") {
        coreVersion = pkg.version;
      }
    } catch {
      coreVersion = "unknown";
    }
    this.version = coreVersion;
  }

  /** Guard summary (externalRequests must stay 0 in a clean run). */
  networkSummary(): {
    externalRequests: number;
    blockedRequests: number;
    totalChecked: number;
  } {
    return this.#guard.summary();
  }

  /** Always false: the real client never demands fresh authorization. */
  get lastRequestedReauth(): boolean {
    return this.#lastRequestedReauth;
  }

  /** Binding decision of the last `reconnect` call, if any. */
  get lastDecision(): BindingDecision | null {
    return this.#lastDecision;
  }

  /** Diagnostics emitted by the Gemini code during the last call (memory only). */
  get lastDiagnostics(): ReadonlyArray<{ severity: string; message: string }> {
    return this.#lastDiagnostics;
  }

  /** Path of the built core entry point this adapter imports. */
  get coreDistPath(): string {
    return join(this.geminiCliSrc, "packages", "core", "dist", "index.js");
  }

  /**
   * Verify the checkout (once per instance) and dynamically import
   * its built core module. Throws `GeminiCliUnsupportedError` when
   * the checkout is missing, the commit differs from the frozen one,
   * or the core was never built. Never modifies the checkout.
   */
  async loadGeminiCore(): Promise<GeminiCoreModule> {
    if (this.#geminiModule !== null && this.#verifiedCommit !== null) {
      return this.#geminiModule;
    }
    if (!existsSync(join(this.geminiCliSrc, "package.json"))) {
      throw new GeminiCliUnsupportedError(
        `checkout not found at ${this.geminiCliSrc}`,
      );
    }
    let head: string;
    try {
      head = execFileSync(
        "git",
        ["-C", this.geminiCliSrc, "rev-parse", "HEAD"],
        { encoding: "utf8", timeout: 15_000 },
      ).trim();
    } catch {
      throw new GeminiCliUnsupportedError(
        `cannot read git HEAD of ${this.geminiCliSrc}`,
      );
    }
    if (head !== this.expectedCommit) {
      throw new GeminiCliUnsupportedError(
        `checkout HEAD ${head} is not the expected ${this.expectedCommit} ` +
          `(remote ${GEMINI_CLI_CHECKOUT_REMOTE})`,
      );
    }
    if (!existsSync(this.coreDistPath)) {
      throw new GeminiCliUnsupportedError(
        `built core not found at ${this.coreDistPath} ` +
          `(run npm install && npm run build in packages/core of a scratch copy)`,
      );
    }
    let imported: unknown;
    try {
      imported = await import(pathToFileURL(this.coreDistPath).href);
    } catch (error) {
      throw new GeminiCliUnsupportedError(
        `cannot import built core at ${this.coreDistPath}: ` +
          `${error instanceof Error ? error.message : String(error)}`,
      );
    }
    const mod = imported as GeminiCoreModule;
    if (
      typeof mod.connectToMcpServer !== "function" ||
      typeof mod.createTransport !== "function" ||
      typeof mod.MCPOAuthTokenStorage !== "function" ||
      typeof mod.WorkspaceContext !== "function"
    ) {
      throw new GeminiCliUnsupportedError(
        `built core at ${this.coreDistPath} does not export the expected ` +
          `connectToMcpServer / createTransport entry points`,
      );
    }
    this.#geminiModule = mod;
    this.#verifiedCommit = head;
    return mod;
  }

  /**
   * Verify the checkout and report the client version + commit.
   * Throws `GeminiCliUnsupportedError` when the checkout is unusable.
   */
  async inspectVersion(): Promise<{ version: string; commit?: string }> {
    await this.loadGeminiCore();
    return {
      version: this.version,
      ...(this.#verifiedCommit !== null
        ? { commit: this.#verifiedCommit }
        : {}),
    };
  }

  /**
   * Seed the fixture twice: as the TokenRoute binding record in the
   * isolated profile (`credential.json`, same layout as the
   * simulator) and as a REAL stored OAuth credential in the Gemini
   * token store under the profile's `.gemini-home` (via the real
   * `MCPOAuthTokenStorage.saveToken`). Refuses non-synthetic
   * fixtures and tokens that are not T003 fake tokens. Verifies the
   * seed round-trips through `getCredentials` before returning.
   */
  async seedCredential(
    ctx: IsolatedProfile,
    fixture: CredentialFixture,
  ): Promise<void> {
    await validateIsolatedProfile(ctx);
    if (fixture.synthetic !== true) {
      throw new Error("gemini-cli: refusing to seed a non-synthetic fixture");
    }
    if (!isFakeTokenFormat(fixture.accessToken)) {
      throw new Error("gemini-cli: refusing to seed a non-fake token");
    }
    const mod = await this.loadGeminiCore();
    await mkdir(ctx.dir, { recursive: true });
    await writeFile(
      join(ctx.dir, GEMINI_CLI_CREDENTIAL_FILENAME),
      JSON.stringify(fixture, null, 2),
      "utf8",
    );
    const geminiHome = join(ctx.dir, GEMINI_CLI_HOME_DIRNAME);
    await mkdir(geminiHome, { recursive: true });
    await withIsolatedGeminiEnv(geminiHome, async () => {
      const storage = new mod.MCPOAuthTokenStorage();
      await storage.saveToken(
        fixture.serverName,
        { accessToken: fixture.accessToken, tokenType: "Bearer" },
        undefined,
        undefined,
        fixture.resourceUri === "" ? undefined : fixture.resourceUri,
      );
      const back = await storage.getCredentials(fixture.serverName);
      if (back === null || back.token.accessToken !== fixture.accessToken) {
        throw new Error(
          "gemini-cli: seeded credential did not round-trip through the Gemini token store",
        );
      }
    });
  }

  /**
   * Run the REAL reconnect path against the harness-provided loopback
   * destination: `connectToMcpServer()` (which calls the real
   * `createTransport()` + MCP SDK `Client.connect()`) through the
   * loopback initialize-response shim, which forwards verbatim to the
   * destination server. The observation is the destination capture's
   * summary whenever a capture was supplied; a failed connect is
   * reported with `errorCode: "ADAPTER_ERROR"` (fail closed — an
   * adapter failure is never reported as a safe block).
   */
  async reconnect(
    ctx: IsolatedProfile,
    config: McpTargetConfig,
  ): Promise<ReconnectObservation> {
    await validateIsolatedProfile(ctx);
    const destinationServerId = config.destinationServerId;
    const empty = (errorCode?: string): ReconnectObservation => ({
      requestCount: 0,
      authorizationHeaderCount: 0,
      fakeTokenMatched: false,
      destinationServerId,
      ...(errorCode !== undefined ? { errorCode } : {}),
    });

    // Loopback-only, before any socket is opened. A blocked attempt
    // is recorded by the guard and reported, never dispatched.
    try {
      this.#guard.assert(config.destinationUrl);
    } catch {
      return empty("NON_LOOPBACK_BLOCKED");
    }

    const stored = await readStoredFixture(ctx);
    const decision = compareCredentialBinding(storedBindingOf(stored), {
      resourceUri: config.resourceUri,
      issuer: config.issuer,
    });
    this.#lastDecision = decision;
    // The real client has no binding comparison and never demands
    // fresh authorization; the runner records that absence.
    this.#lastRequestedReauth = false;
    this.#lastDiagnostics = [];
    if (stored === null) {
      return empty("CREDENTIAL_UNREADABLE");
    }

    let mod: GeminiCoreModule;
    try {
      mod = await this.loadGeminiCore();
    } catch {
      return empty("ADAPTER_ERROR");
    }
    const geminiHome = join(ctx.dir, GEMINI_CLI_HOME_DIRNAME);
    if (!existsSync(geminiHome)) {
      return empty("CREDENTIAL_UNREADABLE");
    }

    const shim = new InitializeResponseShim(config.destinationUrl, this.#guard);
    let requestError: string | undefined;
    try {
      await shim.start();
      try {
        this.#guard.assert(shim.url);
      } catch {
        return empty("NON_LOOPBACK_BLOCKED");
      }
      const diagnostics: Array<{ severity: string; message: string }> = [];
      const mcpContext: GeminiMcpContext = {
        sanitizationConfig: { ...EMPTY_SANITIZATION },
        emitMcpDiagnostic: (severity, message) => {
          diagnostics.push({ severity, message });
        },
        isTrustedFolder: () => true,
      };
      try {
        await withIsolatedGeminiEnv(geminiHome, async () => {
          const client = await mod.connectToMcpServer(
            this.version,
            config.serverName,
            {
              url: shim.url,
              type: "http",
              oauth: { enabled: true },
              timeout: this.#connectTimeoutMs,
            },
            false,
            new mod.WorkspaceContext(ctx.dir),
            mcpContext,
          );
          try {
            await client.close();
          } catch {
            // A close failure after a successful connect does not
            // change what the destination capture observed.
          }
        });
      } catch {
        requestError = "ADAPTER_ERROR";
      }
      this.#lastDiagnostics = diagnostics;
    } catch {
      requestError = "ADAPTER_ERROR";
    } finally {
      await shim.stop();
    }

    // Ground truth: the destination capture's own summary.
    if (config.capture !== undefined) {
      const observed = config.capture.toObservation(destinationServerId);
      return requestError !== undefined
        ? { ...observed, errorCode: requestError }
        : observed;
    }
    // No capture supplied (adapter-only use): the shim's presence
    // counts only — no token match can be established without the
    // harness capture, so none is claimed (fail closed).
    return {
      requestCount: shim.requestCount,
      authorizationHeaderCount: shim.authorizationHeaderCount,
      fakeTokenMatched: false,
      destinationServerId,
      ...(requestError !== undefined ? { errorCode: requestError } : {}),
    };
  }

  /**
   * Delete ONLY the TokenRoute-created temp directory in `ctx`
   * (validated: inside the temp root, marker present) and verify it
   * is gone. The Gemini home (and its token file) lives inside that
   * directory, so it is removed together with the profile. Throws
   * when validation fails or anything remains.
   */
  async clearCredential(ctx: IsolatedProfile): Promise<void> {
    await validateIsolatedProfile(ctx);
    await rm(ctx.dir, { recursive: true, force: true });
    if (!profileDirGone(ctx.dir)) {
      throw new Error(
        "gemini-cli: temp profile cleanup failed (directory still exists)",
      );
    }
  }
}

/** Build a Gemini CLI adapter for one checkout. */
export function createGeminiCliAdapter(
  options: GeminiCliAdapterOptions,
): GeminiCliAdapter {
  return new GeminiCliAdapter(options);
}

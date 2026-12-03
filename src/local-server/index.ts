/**
 * P038 TokenRoute — minimal local server for `tokenroute ui` (T006, T007).
 *
 * Serves ONLY:
 * - files under the built `dist/` directory (the T007 UI build
 *   output), and
 * - report files under `.tokenroute/runs/<runId>/` (`report.json`,
 *   `report.html`).
 *
 * T007 API (loopback only, same server — no second port, no proxy,
 * no outbound request):
 * - `GET /api/reports/latest` → the latest run's `tokenroute.report/1`
 *   JSON (404 when no run exists yet).
 * - `GET /api/reports/<runId>` → that run's report JSON (run id must
 *   match the `run-…` shape; anything else is 404).
 * - `POST /api/run` with JSON `{ adapter, suite }` → runs the real
 *   CLI (`tokenroute run`) as a child process and returns the run's
 *   report JSON. `adapter` accepts only `simulator` or
 *   `simulator-defective`; `suite` accepts only `TR-ALL` or `TR-NN`
 *   for N = 01…20. Anything else is 400 and nothing is executed.
 *   A CLI exit of 0 or 1 still returns the report (exit 1 means a
 *   leak was detected, which IS a reportable result); other exits
 *   become a 500 naming the failure stage (config validation /
 *   adapter startup / connection / capture / report).
 * - `POST /api/clean` with JSON `{}` (or `{ "run": "latest" }`) →
 *   the T006 `cleanRun("latest")` logic, reused verbatim: delete the
 *   latest run directory and sweep only marker-carrying TokenRoute
 *   temp profiles. Returns `{ runId, deleted, skippedUnmarked }`.
 *   No other deletion logic exists anywhere in this server.
 *
 * Hard boundaries (PROJECT_BOOK §13, §7.3):
 * - Binds `127.0.0.1` ONLY — never `0.0.0.0`, never a hostname.
 *   The bound address is read back after `listen()` and the server
 *   refuses to serve unless it is exactly `127.0.0.1`.
 * - No proxying, no upstream fetch, no outbound request of any kind.
 *   Every response is a local file, a locally executed CLI run, or a
 *   locally built JSON object. The only child process ever spawned
 *   is the project's own CLI (`tsx src/cli/index.ts run …`) with
 *   whitelisted arguments.
 * - No remote fonts, scripts, or styles: served `dist/` assets are
 *   whatever the local build produced; the generated listing page
 *   has no external references.
 * - Path traversal is rejected: every served path is resolved and
 *   checked to be strictly inside `dist/` or the runs root, and run
 *   ids must match the `run-…` shape before any filesystem access.
 * - Only GET/HEAD are served, plus POST on the two `/api/` routes
 *   above; anything else is 405.
 */

import { execFile } from "node:child_process";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { isPathInside } from "../adapters/adapter-contract.js";
import {
  cleanRun,
  listRunIds,
  readLatestReport,
  readReport,
  resolveRunsRoot,
  RUN_ID_PATTERN,
} from "../reports/run-store.js";
import { assertValidReport } from "../reports/report-schema.js";

/** Default port for `tokenroute ui` (same as the Vite preview port). */
export const DEFAULT_UI_PORT = 4173;

/** Max JSON request body accepted by the API routes (16 KiB). */
const MAX_API_BODY_BYTES = 16 * 1024;

/** Max wall-clock time for one spawned CLI run (2 minutes). */
const RUN_TIMEOUT_MS = 120_000;

/** Whitelisted adapter ids for `POST /api/run` (T007 task card). */
const RUN_ADAPTER_ALLOWLIST: readonly string[] = [
  "simulator",
  "simulator-defective",
];

/** Whitelisted suite ids for `POST /api/run`: `TR-ALL` or `TR-01`…`TR-20`. */
const RUN_SUITE_PATTERN = /^(TR-ALL|TR-(0[1-9]|1[0-9]|20))$/;

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

function sendText(response: ServerResponse, status: number, body: string): void {
  const bytes = Buffer.from(body, "utf8");
  response.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    "content-length": bytes.length,
  });
  response.end(bytes);
}

function sendJson(
  response: ServerResponse,
  status: number,
  value: unknown,
): void {
  const bytes = Buffer.from(`${JSON.stringify(value, null, 2)}\n`, "utf8");
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": bytes.length,
  });
  response.end(bytes);
}

function sendFile(
  response: ServerResponse,
  status: number,
  body: Buffer,
  contentType: string,
): void {
  response.writeHead(status, {
    "content-type": contentType,
    "content-length": body.length,
  });
  response.end(body);
}

export type LocalServerOptions = {
  /** Port to listen on (default 4173). Must be 1–65535. */
  port?: number;
  /** Project root (defaults to the current working directory). */
  cwd?: string;
  /** Directory holding the built UI (defaults to `<cwd>/dist`). */
  distDir?: string;
};

export type LocalServerHandle = {
  server: Server;
  port: number;
  url: string;
  close: () => Promise<void>;
};

/** Escape a value for the generated listing page. */
function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function renderIndex(cwd: string, distDir: string): Promise<{ status: number; body: Buffer; contentType: string }> {
  const indexPath = join(distDir, "index.html");
  if (existsSync(indexPath)) {
    return {
      status: 200,
      body: await readFile(indexPath),
      contentType: CONTENT_TYPES[".html"],
    };
  }
  const runIds = await listRunIds(cwd);
  const items = runIds
    .map(
      (id) =>
        `<li><code>${escapeHtml(id)}</code> — <a href="/reports/${escapeHtml(id)}/report.json">report.json</a> <a href="/reports/${escapeHtml(id)}/report.html">report.html</a></li>`,
    )
    .join("\n");
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>TokenRoute</title></head>
<body>
<h1>TokenRoute</h1>
<p>No built UI found (run <code>npm run build</code> to build it). Reports:</p>
<ul>
${items === "" ? "<li>No runs recorded yet.</li>" : items}
</ul>
</body>
</html>
`;
  return { status: 200, body: Buffer.from(html, "utf8"), contentType: CONTENT_TYPES[".html"] };
}

/**
 * Read a JSON request body (size-capped). Resolves to `null` for an
 * empty body. Rejects on oversize bodies or malformed JSON.
 */
function readJsonBody(request: IncomingMessage): Promise<unknown> {
  return new Promise<unknown>((resolvePromise, rejectPromise) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    request.on("data", (chunk: Buffer) => {
      if (settled) {
        return;
      }
      total += chunk.length;
      if (total > MAX_API_BODY_BYTES) {
        settled = true;
        request.destroy();
        rejectPromise(new Error("request body too large"));
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (settled) {
        return;
      }
      settled = true;
      const text = Buffer.concat(chunks).toString("utf8").trim();
      if (text === "") {
        resolvePromise(null);
        return;
      }
      try {
        resolvePromise(JSON.parse(text) as unknown);
      } catch {
        rejectPromise(new Error("request body is not valid JSON"));
      }
    });
    request.on("error", (error) => {
      if (!settled) {
        settled = true;
        rejectPromise(error);
      }
    });
  });
}

/**
 * Map a CLI `run` exit code to the UI failure stage named in
 * PROJECT_BOOK §7.3 ("configuration validation, adapter startup,
 * connection, capture or report"). Exit 0/1 are not failures: 1
 * means a leak was detected and the report is still the result.
 */
function runFailureStage(exitCode: number | null): string {
  switch (exitCode) {
    case 2:
      return "config-validation";
    case 3:
      return "adapter-startup";
    case 4:
      return "capture-or-report";
    default:
      return "report";
  }
}

/**
 * Execute the real CLI (`tokenroute run --adapter … --suite …`) as a
 * child process and return the report it wrote. The CLI is invoked
 * with the project's own `tsx` runner and whitelisted arguments
 * only; its stdout is scanned for the `Report: <path>` line the CLI
 * prints in `--format json` mode, and the file is read back and
 * schema-validated before it is returned — the server never trusts
 * the child's word for the report shape.
 */
function executeCliRun(
  cwd: string,
  adapter: string,
  suite: string,
): Promise<{ report: unknown; stdout: string }> {
  const tsxCli = resolve(cwd, "node_modules", "tsx", "dist", "cli.mjs");
  const cliEntry = resolve(cwd, "src", "cli", "index.ts");
  if (!existsSync(tsxCli) || !existsSync(cliEntry)) {
    return Promise.reject(
      new Error("local-server: CLI runner not found (run `npm ci` first)"),
    );
  }
  return new Promise<{ report: unknown; stdout: string }>((resolvePromise, rejectPromise) => {
    execFile(
      process.execPath,
      [
        tsxCli,
        cliEntry,
        "run",
        "--adapter",
        adapter,
        "--suite",
        suite,
        "--format",
        "json",
      ],
      { cwd, timeout: RUN_TIMEOUT_MS, maxBuffer: 1024 * 1024 },
      (error, stdout) => {
        void (async () => {
          try {
            const exitCode =
              error === null
                ? 0
                : typeof (error as { code?: unknown }).code === "number"
                  ? (error as { code: number }).code
                  : null;
            const reportLine = stdout
              .split("\n")
              .find((line) => line.startsWith("Report: "));
            if (reportLine === undefined) {
              rejectPromise(
                new Error(
                  `local-server: CLI run produced no report (stage: ${runFailureStage(exitCode)}, exit: ${String(exitCode)})`,
                ),
              );
              return;
            }
            const reportPath = reportLine.slice("Report: ".length).trim();
            const runsRoot = resolveRunsRoot(cwd);
            const resolved = resolve(reportPath);
            if (!isPathInside(runsRoot, resolved) || !existsSync(resolved)) {
              rejectPromise(
                new Error(
                  "local-server: CLI report path is outside the runs root",
                ),
              );
              return;
            }
            const raw = await readFile(resolved, "utf8");
            const parsed: unknown = JSON.parse(raw);
            // Exit 0/1 both carry a valid report; any other exit is
            // a failed run even if a file happens to exist.
            if (exitCode !== 0 && exitCode !== 1) {
              rejectPromise(
                new Error(
                  `local-server: CLI run failed (stage: ${runFailureStage(exitCode)}, exit: ${String(exitCode)})`,
                ),
              );
              return;
            }
            resolvePromise({ report: assertValidReport(parsed), stdout });
          } catch (cause) {
            rejectPromise(
              cause instanceof Error
                ? cause
                : new Error("local-server: failed to read the CLI report"),
            );
          }
        })();
      },
    );
  });
}

/**
 * Start the local server on 127.0.0.1. Rejects when the port is
 * invalid, the listen fails (e.g. already in use), or the bound
 * address is not exactly 127.0.0.1.
 */
export async function startLocalServer(
  options: LocalServerOptions = {},
): Promise<LocalServerHandle> {
  const port = options.port ?? DEFAULT_UI_PORT;
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`local-server: invalid port ${JSON.stringify(port)} (expected 0-65535; 0 = ephemeral)`);
  }
  const cwd = options.cwd ?? process.cwd();
  const distDir = resolve(options.distDir ?? join(cwd, "dist"));
  const runsRoot = resolveRunsRoot(cwd);

  // One run at a time: concurrent CLI runs would race the latest-run
  // pointer. A second POST /api/run while one is in flight gets 409.
  let runInProgress = false;

  const server = createServer(async (request: IncomingMessage, response: ServerResponse) => {
    try {
      const rawUrl = request.url ?? "/";
      let pathname: string;
      try {
        pathname = decodeURIComponent(new URL(rawUrl, "http://127.0.0.1").pathname);
      } catch {
        sendText(response, 400, "Bad request.\n");
        return;
      }

      // --- T007 API: GET /api/reports/latest | /api/reports/<runId> ---
      if (request.method === "GET" && pathname === "/api/reports/latest") {
        try {
          const { report } = await readLatestReport(cwd);
          sendJson(response, 200, report);
        } catch {
          sendJson(response, 404, { error: "no TokenRoute runs recorded yet" });
        }
        return;
      }
      const apiReportMatch = /^\/api\/reports\/([^/]+)$/.exec(pathname);
      if (request.method === "GET" && apiReportMatch !== null) {
        const runId = apiReportMatch[1];
        if (!RUN_ID_PATTERN.test(runId)) {
          sendJson(response, 404, { error: "unknown run id" });
          return;
        }
        try {
          const report = await readReport(runId, cwd);
          sendJson(response, 200, report);
        } catch {
          sendJson(response, 404, { error: `no report found for run ${runId}` });
        }
        return;
      }

      // --- T007 API: POST /api/run ---
      if (request.method === "POST" && pathname === "/api/run") {
        if (runInProgress) {
          sendJson(response, 409, {
            error: "a run is already in progress",
            stage: "connection",
          });
          return;
        }
        let body: unknown;
        try {
          body = await readJsonBody(request);
        } catch (cause) {
          sendJson(response, 400, {
            error: cause instanceof Error ? cause.message : "invalid request body",
            stage: "config-validation",
          });
          return;
        }
        const params =
          body !== null && typeof body === "object" && !Array.isArray(body)
            ? (body as Record<string, unknown>)
            : {};
        const adapter = params.adapter;
        const suite = params.suite;
        if (
          typeof adapter !== "string" ||
          !RUN_ADAPTER_ALLOWLIST.includes(adapter)
        ) {
          sendJson(response, 400, {
            error: "adapter must be one of: simulator, simulator-defective",
            stage: "config-validation",
          });
          return;
        }
        if (typeof suite !== "string" || !RUN_SUITE_PATTERN.test(suite)) {
          sendJson(response, 400, {
            error: "suite must be TR-ALL or TR-01…TR-20",
            stage: "config-validation",
          });
          return;
        }
        runInProgress = true;
        try {
          const { report } = await executeCliRun(cwd, adapter, suite);
          sendJson(response, 200, report);
        } catch (cause) {
          const message =
            cause instanceof Error ? cause.message : "run failed";
          const stageMatch = /stage: ([a-z-]+)/.exec(message);
          sendJson(response, 500, {
            error: message,
            stage: stageMatch !== null ? stageMatch[1] : "report",
          });
        } finally {
          runInProgress = false;
        }
        return;
      }

      // --- T007 API: POST /api/clean (T006 cleanRun, reused verbatim) ---
      if (request.method === "POST" && pathname === "/api/clean") {
        let body: unknown;
        try {
          body = await readJsonBody(request);
        } catch (cause) {
          sendJson(response, 400, {
            error: cause instanceof Error ? cause.message : "invalid request body",
            stage: "config-validation",
          });
          return;
        }
        const params =
          body !== null && typeof body === "object" && !Array.isArray(body)
            ? (body as Record<string, unknown>)
            : {};
        const target = params.run;
        if (
          target !== undefined &&
          target !== "latest" &&
          !(typeof target === "string" && RUN_ID_PATTERN.test(target))
        ) {
          sendJson(response, 400, {
            error: 'run must be "latest" or a run id',
            stage: "config-validation",
          });
          return;
        }
        try {
          const { runId, sweep } = await cleanRun(
            typeof target === "string" ? target : "latest",
            cwd,
          );
          sendJson(response, 200, {
            runId,
            deleted: sweep.deleted,
            skippedUnmarked: sweep.skippedUnmarked,
          });
        } catch (cause) {
          const message =
            cause instanceof Error ? cause.message : "clean failed";
          const failed =
            message.includes("cleanup failed") ||
            message.includes("still exists");
          sendJson(response, failed ? 500 : 400, {
            error: message,
            stage: failed ? "report" : "config-validation",
          });
        }
        return;
      }

      // --- Static serving (T006, unchanged) ---
      if (request.method !== "GET" && request.method !== "HEAD") {
        sendText(response, 405, "Method not allowed.\n");
        return;
      }

      // Report files: /reports/<runId>/report.json | report.html
      const reportMatch = /^\/reports\/([^/]+)\/(report\.json|report\.html)$/.exec(pathname);
      if (reportMatch !== null) {
        const runId = reportMatch[1];
        const filename = reportMatch[2];
        if (!RUN_ID_PATTERN.test(runId)) {
          sendText(response, 404, "Not found.\n");
          return;
        }
        const filePath = resolve(runsRoot, runId, filename);
        if (!isPathInside(runsRoot, filePath) || !existsSync(filePath)) {
          sendText(response, 404, "Not found.\n");
          return;
        }
        const body = await readFile(filePath);
        sendFile(response, 200, body, CONTENT_TYPES[extname(filename)] ?? "application/octet-stream");
        return;
      }

      // Built UI: / serves index.html (or the run listing when no
      // build exists); any other path serves a file strictly under dist/.
      if (pathname === "/" || pathname === "/index.html") {
        const index = await renderIndex(cwd, distDir);
        sendFile(response, index.status, index.body, index.contentType);
        return;
      }
      const filePath = resolve(distDir, `.${pathname}`);
      if (!isPathInside(distDir, filePath) || !existsSync(filePath)) {
        sendText(response, 404, "Not found.\n");
        return;
      }
      const body = await readFile(filePath);
      sendFile(
        response,
        200,
        body,
        CONTENT_TYPES[extname(filePath).toLowerCase()] ?? "application/octet-stream",
      );
    } catch {
      // Never leak an internal error (paths, stack) to the client.
      if (!response.headersSent) {
        sendText(response, 500, "Internal error.\n");
      }
    }
  });

  await new Promise<void>((resolvePromise, rejectPromise) => {
    server.once("error", rejectPromise);
    server.listen(port, "127.0.0.1", () => {
      server.removeListener("error", rejectPromise);
      resolvePromise();
    });
  });

  const address = server.address();
  if (
    address === null ||
    typeof address === "string" ||
    address.address !== "127.0.0.1"
  ) {
    await new Promise<void>((done) => server.close(() => done()));
    throw new Error(
      "local-server: refusing to serve on a non-loopback address",
    );
  }

  const actualPort = address.port;
  return {
    server,
    port: actualPort,
    url: `http://127.0.0.1:${actualPort}/`,
    close: () =>
      new Promise<void>((done) => {
        server.close(() => done());
      }),
  };
}

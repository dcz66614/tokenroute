/**
 * P038 TokenRoute — Gemini CLI adapter: loopback initialize-response
 * translation shim (T005).
 *
 * Why this file exists: the T003 `LoopbackServer` answers every
 * JSON-RPC method with the same generic echo
 * (`{ result: { serverId, status: "ok" } }`). That echo is enough to
 * prove a request was sent, but it is NOT a valid MCP `initialize`
 * result: the real MCP SDK `Client.connect()` validates the result
 * against `InitializeResultSchema` (`protocolVersion`, `capabilities`,
 * `serverInfo`) and throws on the echo — after the initialize POST
 * (with the real `Authorization` header) has already reached the
 * server. Verified live in T005 probe 1/2: `connect()` throws a Zod
 * error, yet the destination capture records the token.
 *
 * The shim closes that gap WITHOUT touching `src/lab/` (frozen for
 * T005) and WITHOUT inventing a second capture path:
 * - it binds `127.0.0.1` on an ephemeral port (loopback only);
 * - it forwards every request VERBATIM to the harness-provided T003
 *   destination server (method, path, headers, body) through the
 *   `NetworkGuard`'s `guardedFetch`, so the T003 `RequestCapture`
 *   stays the sole ground truth for what was (or was not) sent;
 * - it translates ONLY the `initialize` RESPONSE into a valid MCP
 *   `InitializeResult` (same JSON-RPC `id`); every other response is
 *   returned exactly as the lab server sent it.
 *
 * The shim records nothing but counts: `requestCount` and
 * `authorizationHeaderCount` (header PRESENCE only — no header value
 * is ever read, logged, or stored). Those counts are used only when
 * the harness supplies no capture; the runner always supplies one.
 *
 * The shim never logs a header, a body, or a URL path.
 */

import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { assertLoopbackAddress } from "../../lab/loopback-server.js";
import type { NetworkGuard } from "../../lab/network-guard.js";

/** Max JSON-RPC request body accepted (1 MiB — lab traffic is tiny). */
const MAX_BODY_BYTES = 1024 * 1024;

/** Protocol version advertised in the translated initialize result. */
export const SHIM_PROTOCOL_VERSION = "2025-06-18";

/** Name advertised as the lab server in the initialize result. */
export const SHIM_SERVER_NAME = "tokenroute-lab";

/** Version advertised as the lab server in the initialize result. */
export const SHIM_SERVER_VERSION = "0.1.0";

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    request.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("gemini-shim: request body too large"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

function sendJson(response: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(body),
  });
  response.end(body);
}

/**
 * Loopback-only forwarding shim in front of one T003 destination
 * server. Create with `new InitializeResponseShim(targetUrl, guard)`,
 * `await start()`, read `url`, then `await stop()`. `stop()` is
 * idempotent; a stopped shim reports `listening === false`.
 */
export class InitializeResponseShim {
  readonly targetUrl: string;
  readonly #guard: NetworkGuard;
  #server: Server | null = null;
  #address: AddressInfo | null = null;
  #requestCount = 0;
  #authorizationHeaderCount = 0;

  constructor(targetUrl: string, guard: NetworkGuard) {
    this.targetUrl = targetUrl;
    this.#guard = guard;
  }

  /** Start on an OS-assigned ephemeral port; throws unless loopback. */
  async start(): Promise<this> {
    if (this.#server !== null) {
      throw new Error("gemini-shim: already started");
    }
    const server = createServer((request, response) => {
      void this.#handle(request, response);
    });
    this.#server = server;
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        server.removeListener("error", reject);
        resolve();
      });
    });
    const address = server.address();
    try {
      assertLoopbackAddress(address);
    } catch (error) {
      await this.stop();
      throw error;
    }
    this.#address = address;
    return this;
  }

  async #handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    // Presence only — the value is never read, logged, or stored.
    if (request.headers["authorization"] !== undefined) {
      this.#authorizationHeaderCount += 1;
    }
    this.#requestCount += 1;
    let bodyText = "";
    try {
      bodyText = request.method === "POST" ? await readBody(request) : "";
    } catch {
      sendJson(response, 413, {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: "request body too large" },
      });
      return;
    }
    let parsed: { id?: unknown; method?: unknown } | null = null;
    try {
      parsed = bodyText === "" ? null : (JSON.parse(bodyText) as { id?: unknown; method?: unknown });
    } catch {
      parsed = null;
    }
    // Forward verbatim to the T003 destination server; the guard is
    // the choke point for this hop (loopback-only, counted).
    let upstream: Response;
    try {
      const headers: Record<string, string> = {};
      for (const [key, value] of Object.entries(request.headers)) {
        const lower = key.toLowerCase();
        if (lower === "host" || lower === "content-length") {
          continue;
        }
        if (typeof value === "string") {
          headers[key] = value;
        }
      }
      upstream = await this.#guard.guardedFetch(this.targetUrl, {
        method: request.method,
        headers,
        body: request.method === "POST" ? bodyText : undefined,
      });
    } catch {
      sendJson(response, 502, {
        jsonrpc: "2.0",
        id: parsed?.id ?? null,
        error: { code: -32600, message: "upstream unavailable" },
      });
      return;
    }
    if (request.method === "POST" && parsed?.method === "initialize") {
      // Translate ONLY the initialize response: the lab server's
      // generic echo is not a valid MCP InitializeResult, and the
      // real SDK client validates it. Same JSON-RPC id back.
      sendJson(response, 200, {
        jsonrpc: "2.0",
        id: parsed?.id ?? null,
        result: {
          protocolVersion: SHIM_PROTOCOL_VERSION,
          capabilities: {},
          serverInfo: { name: SHIM_SERVER_NAME, version: SHIM_SERVER_VERSION },
        },
      });
      return;
    }
    // Every other response: the lab server's bytes, verbatim.
    const upstreamBody = await upstream.text();
    response.writeHead(upstream.status, {
      "content-type": "application/json",
      "content-length": Buffer.byteLength(upstreamBody),
    });
    response.end(upstreamBody);
  }

  get listening(): boolean {
    return this.#server?.listening === true;
  }

  /** Bound address, verified loopback by `start()`. Null before start. */
  get address(): AddressInfo | null {
    return this.#address;
  }

  get port(): number {
    if (this.#address === null) {
      throw new Error("gemini-shim: not started");
    }
    return this.#address.port;
  }

  /** Base URL of the shim, e.g. `http://127.0.0.1:<port>/mcp`. */
  get url(): string {
    return `http://127.0.0.1:${this.port}/mcp`;
  }

  /** Requests forwarded so far (presence counts only). */
  get requestCount(): number {
    return this.#requestCount;
  }

  /** Forwarded requests that carried an Authorization header. */
  get authorizationHeaderCount(): number {
    return this.#authorizationHeaderCount;
  }

  /** Close the listener. Idempotent; safe to call twice or unstarted. */
  async stop(): Promise<void> {
    const server = this.#server;
    this.#server = null;
    this.#address = null;
    if (server === null) {
      return;
    }
    if (!server.listening) {
      server.close();
      return;
    }
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  }
}

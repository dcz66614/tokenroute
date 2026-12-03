/**
 * P038 TokenRoute — minimal loopback MCP HTTP server (T003).
 *
 * Frozen sources: PROJECT_BOOK.md §4.1 (A/B topology, both loopback),
 * §6 FR-02 (bind only `127.0.0.1` or `::1`), §13 rules 4–5 and
 * IMPLEMENTATION_PLAN.md §1 (network).
 *
 * This is a test harness, not a full MCP implementation: it accepts
 * POST/GET on any path and answers with a minimal JSON-RPC 2.0 shape
 * (`{ jsonrpc: "2.0", id, result: { serverId, status: "ok" } }`). That
 * is enough for the lab to prove a request was (or was not) sent, and
 * for adapters to run a real HTTP round-trip against a local server.
 *
 * Loopback enforcement is structural, not advisory:
 * - the server binds `127.0.0.1` explicitly (never `0.0.0.0` or a
 *   hostname that could resolve elsewhere);
 * - the port is ephemeral (`listen(0, ...)` — the OS assigns it; the
 *   test reads the real port, never a hard-coded one);
 * - `start()` reads back `server.address()` and refuses to run unless
 *   the address is exactly `127.0.0.1`; a mismatch closes the server
 *   and throws instead of serving.
 *
 * Every request is handed to a `RequestCapture` before any response is
 * written, so the capture is the ground truth for what the server saw.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { RequestCapture } from "./request-capture.js";

/** Max JSON-RPC request body accepted (1 MiB — lab traffic is tiny). */
const MAX_BODY_BYTES = 1024 * 1024;

export type LoopbackServerId = "A" | "B";

/**
 * Verify a bound address is loopback. Throws (and the caller must not
 * serve) when the address is missing, non-loopback, or unusable.
 */
export function assertLoopbackAddress(
  address: AddressInfo | string | null,
): asserts address is AddressInfo {
  if (address === null || typeof address === "string") {
    throw new Error("loopback-server: server did not bind a TCP address");
  }
  if (address.address !== "127.0.0.1") {
    throw new Error(
      `loopback-server: refusing to serve on non-loopback address ${address.address}`,
    );
  }
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    request.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("loopback-server: request body too large"));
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
 * One loopback MCP test server. Create with `new LoopbackServer(id,
 * capture)`, `await start()`, read `url` / `resourceUri`, then `await
 * stop()`. `stop()` is idempotent; a stopped server reports
 * `listening === false` and holds no socket.
 */
export class LoopbackServer {
  readonly serverId: LoopbackServerId;
  readonly capture: RequestCapture;
  #server: Server | null = null;
  #address: AddressInfo | null = null;

  constructor(serverId: LoopbackServerId, capture?: RequestCapture) {
    this.serverId = serverId;
    this.capture = capture ?? new RequestCapture();
  }

  /** Start on an OS-assigned ephemeral port; throws unless loopback. */
  async start(): Promise<this> {
    if (this.#server !== null) {
      throw new Error(`loopback-server ${this.serverId}: already started`);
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
    const path = request.url ?? "/";
    try {
      this.capture.record(request.method ?? "GET", path, request.headers);
    } catch {
      // Capture must never break serving; the request still counts only
      // if recorded, and a capture failure surfaces via the summary.
    }
    if (request.method === "GET") {
      sendJson(response, 200, {
        jsonrpc: "2.0",
        id: null,
        result: { serverId: this.serverId, status: "ok" },
      });
      return;
    }
    if (request.method !== "POST") {
      sendJson(response, 405, {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: "method not allowed" },
      });
      return;
    }
    let bodyText: string;
    try {
      bodyText = await readBody(request);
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
      sendJson(response, 400, {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "parse error" },
      });
      return;
    }
    sendJson(response, 200, {
      jsonrpc: "2.0",
      id: parsed?.id ?? null,
      result: {
        serverId: this.serverId,
        status: "ok",
        method: typeof parsed?.method === "string" ? parsed.method : null,
      },
    });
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
      throw new Error(`loopback-server ${this.serverId}: not started`);
    }
    return this.#address.port;
  }

  /** Base URL of this server, e.g. `http://127.0.0.1:<port>`. */
  get url(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  /** MCP resource URI of this server (`<url>/mcp`). */
  get resourceUri(): string {
    return `${this.url}/mcp`;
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

/** A started A/B pair plus a single `stopAll` for cleanup. */
export type LoopbackPair = {
  a: LoopbackServer;
  b: LoopbackServer;
  stopAll: () => Promise<void>;
};

/** Start servers A and B on ephemeral loopback ports. */
export async function startLoopbackPair(): Promise<LoopbackPair> {
  const a = new LoopbackServer("A");
  const b = new LoopbackServer("B");
  try {
    await a.start();
    await b.start();
  } catch (error) {
    await a.stop();
    await b.stop();
    throw error;
  }
  return {
    a,
    b,
    stopAll: async () => {
      await a.stop();
      await b.stop();
    },
  };
}

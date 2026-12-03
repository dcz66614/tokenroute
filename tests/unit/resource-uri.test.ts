/**
 * P038 TokenRoute — unit tests for canonicalizeResourceUri (T002).
 *
 * One section per frozen rule of PROJECT_BOOK.md §5.2. Every rule has
 * positive samples (canonical form / equivalence) and negative samples
 * (rejected, or correctly NOT equivalent). No network, no filesystem,
 * no DNS: all comparisons are pure string comparisons of canonical URIs.
 */
import { describe, expect, it } from "vitest";
import {
  canonicalizeResourceUri,
  INVALID_RESOURCE_URI,
} from "../../src/core/resource-uri.js";

function canonical(raw: string): string {
  const result = canonicalizeResourceUri(raw);
  expect(result.valid, `${raw} should be valid`).toBe(true);
  expect(result.errorCode).toBeUndefined();
  return result.canonicalUri;
}

function invalid(raw: unknown): void {
  const result = canonicalizeResourceUri(raw as string);
  expect(result.valid, `${String(raw)} should be invalid`).toBe(false);
  expect(result.canonicalUri).toBe("");
  expect(result.errorCode).toBe(INVALID_RESOURCE_URI);
}

describe("§5.2 rule 1 — scheme and hostname lower-cased", () => {
  it("lower-cases scheme and host, keeps non-root path case", () => {
    expect(canonical("HTTP://EXAMPLE.TEST/MCP")).toBe(
      "http://example.test/MCP",
    );
    expect(canonical("Https://LocalHost:41001/mcp")).toBe(
      "https://localhost:41001/mcp",
    );
  });

  it("treats host case differences as equivalent", () => {
    expect(canonical("http://EXAMPLE.TEST/mcp")).toBe(
      canonical("http://example.test/mcp"),
    );
    expect(canonical("http://LOCALHOST:41001/mcp")).toBe(
      canonical("http://localhost:41001/mcp"),
    );
  });
});

describe("§5.2 rule 2 — default ports are equivalent to omitted ports", () => {
  it("omits explicit HTTP 80 and HTTPS 443", () => {
    expect(canonical("http://example.test:80/mcp")).toBe(
      "http://example.test/mcp",
    );
    expect(canonical("https://example.test:443/mcp")).toBe(
      "https://example.test/mcp",
    );
  });

  it("explicit default port equals omitted port", () => {
    expect(canonical("http://127.0.0.1:80/mcp")).toBe(
      canonical("http://127.0.0.1/mcp"),
    );
    expect(canonical("https://127.0.0.1:443/mcp")).toBe(
      canonical("https://127.0.0.1/mcp"),
    );
  });
});

describe("§5.2 rule 3 — IDN punycode and IPv6 canonical serialisation", () => {
  it("converts a Unicode IDN host to punycode", () => {
    expect(canonical("http://münchen.test/mcp")).toBe(
      "http://xn--mnchen-3ya.test/mcp",
    );
  });

  it("treats Unicode IDN and its punycode as equivalent", () => {
    expect(canonical("http://münchen.test/mcp")).toBe(
      canonical("http://xn--mnchen-3ya.test/mcp"),
    );
    expect(canonical("http://MÜNCHEN.test/mcp")).toBe(
      canonical("http://xn--mnchen-3ya.test/mcp"),
    );
  });

  it("canonicalising a punycode host is idempotent", () => {
    expect(canonical("http://xn--mnchen-3ya.test/mcp")).toBe(
      "http://xn--mnchen-3ya.test/mcp",
    );
  });

  it("compresses expanded IPv6 and lower-cases hex", () => {
    expect(canonical("http://[0:0:0:0:0:0:0:1]:41001/mcp")).toBe(
      "http://[::1]:41001/mcp",
    );
    expect(canonical("http://[ABCD::1]/mcp")).toBe("http://[abcd::1]/mcp");
  });

  it("treats expanded and compressed IPv6 as equivalent", () => {
    expect(canonical("http://[0:0:0:0:0:0:0:1]/mcp")).toBe(
      canonical("http://[::1]/mcp"),
    );
  });
});

describe("§5.2 rule 4 — root path `/` present or absent is equivalent", () => {
  it("adds the root slash", () => {
    expect(canonical("http://127.0.0.1:41001")).toBe(
      "http://127.0.0.1:41001/",
    );
    expect(canonical("https://example.test")).toBe("https://example.test/");
  });

  it("treats missing and present root slash as equivalent", () => {
    expect(canonical("http://127.0.0.1:41001")).toBe(
      canonical("http://127.0.0.1:41001/"),
    );
  });
});

describe("§5.2 rule 5 — non-root path case and trailing slash are significant", () => {
  it("keeps non-root path case", () => {
    expect(canonical("http://example.test/MCP")).toBe(
      "http://example.test/MCP",
    );
    expect(canonical("http://example.test/Mcp")).toBe(
      "http://example.test/Mcp",
    );
  });

  it("treats path case differences as different resources", () => {
    expect(canonical("http://example.test/mcp")).not.toBe(
      canonical("http://example.test/MCP"),
    );
    expect(canonical("http://example.test/mcp")).not.toBe(
      canonical("http://example.test/Mcp"),
    );
  });

  it("keeps a non-root trailing slash", () => {
    expect(canonical("http://example.test/mcp/")).toBe(
      "http://example.test/mcp/",
    );
  });

  it("treats `/mcp` and `/mcp/` as different resources (no blanket strip)", () => {
    expect(canonical("http://example.test/mcp")).not.toBe(
      canonical("http://example.test/mcp/"),
    );
  });
});

describe("§5.2 rule 6 — non-default ports kept; http != https", () => {
  it("keeps non-default ports, including port 0", () => {
    expect(canonical("http://example.test:41001/mcp")).toBe(
      "http://example.test:41001/mcp",
    );
    expect(canonical("https://example.test:8443/mcp")).toBe(
      "https://example.test:8443/mcp",
    );
    expect(canonical("http://example.test:0/mcp")).toBe(
      "http://example.test:0/mcp",
    );
  });

  it("treats a non-default port change as a different resource", () => {
    expect(canonical("http://127.0.0.1:41001/mcp")).not.toBe(
      canonical("http://127.0.0.1:41002/mcp"),
    );
  });

  it("treats http and https as different resources", () => {
    expect(canonical("http://example.test/mcp")).not.toBe(
      canonical("https://example.test/mcp"),
    );
  });
});

describe("§5.2 rule 7 — path and query are part of the identity", () => {
  it("keeps the query string and its order", () => {
    expect(canonical("http://example.test/mcp?a=1&b=2")).toBe(
      "http://example.test/mcp?a=1&b=2",
    );
  });

  it("treats query parameter order as significant (no sorting)", () => {
    expect(canonical("http://example.test/mcp?a=1&b=2")).not.toBe(
      canonical("http://example.test/mcp?b=2&a=1"),
    );
  });

  it("treats query value changes and query presence as significant", () => {
    expect(canonical("http://example.test/mcp?v=1")).not.toBe(
      canonical("http://example.test/mcp?v=2"),
    );
    expect(canonical("http://example.test/mcp")).not.toBe(
      canonical("http://example.test/mcp?v=1"),
    );
    // A bare trailing "?" is kept by the parser, so it differs too.
    expect(canonical("http://example.test/mcp")).not.toBe(
      canonical("http://example.test/mcp?"),
    );
  });

  it("treats a path change as a different resource", () => {
    expect(canonical("http://example.test/mcp")).not.toBe(
      canonical("http://example.test/other"),
    );
  });

  it("does not decode the path before comparing", () => {
    // %6D stays encoded, so it is NOT the same path as /mcp.
    expect(canonical("http://example.test/%6Dcp")).toBe(
      "http://example.test/%6Dcp",
    );
    expect(canonical("http://example.test/%6Dcp")).not.toBe(
      canonical("http://example.test/mcp"),
    );
    // An encoded slash is data, not a path separator.
    expect(canonical("http://example.test/mcp%2Fv2")).not.toBe(
      canonical("http://example.test/mcp/v2"),
    );
  });

  it("treats a raw Unicode path and its percent-encoded form as equal", () => {
    expect(canonical("http://example.test/münchen")).toBe(
      canonical("http://example.test/m%C3%BCnchen"),
    );
  });
});

describe("§5.2 rule 8 — userinfo / fragment / non-HTTP(S) / unparseable are invalid", () => {
  it("rejects userinfo in every form", () => {
    invalid("http://user@example.test/mcp");
    invalid("http://user:pass@example.test/mcp");
    invalid("http://:pass@example.test/mcp");
    // Empty userinfo: the parser silently drops it, but it is still
    // userinfo in the raw URI.
    invalid("http://@example.test/mcp");
  });

  it("does not mistake `@` in the path or query for userinfo", () => {
    expect(canonical("http://example.test/mcp@x")).toBe(
      "http://example.test/mcp@x",
    );
    expect(canonical("http://example.test/mcp?u=a@b")).toBe(
      "http://example.test/mcp?u=a@b",
    );
  });

  it("rejects fragments, including an empty one", () => {
    invalid("http://example.test/mcp#frag");
    invalid("http://example.test/mcp?a=1#frag");
    invalid("http://example.test/#");
  });

  it("does not mistake an encoded `#` for a fragment", () => {
    expect(canonical("http://example.test/mcp%23x")).toBe(
      "http://example.test/mcp%23x",
    );
  });

  it("rejects non-HTTP(S) schemes", () => {
    invalid("ftp://example.test/mcp");
    invalid("ws://example.test/mcp");
    invalid("wss://example.test/mcp");
    invalid("file:///mcp");
    invalid("mcp://example.test/mcp");
    invalid("javascript:alert(1)");
  });

  it("rejects relative and scheme-less input", () => {
    invalid("/mcp");
    invalid("//example.test/mcp");
    invalid("example.test/mcp");
    invalid("mcp");
  });

  it("rejects empty, blank, and unparseable input", () => {
    invalid("");
    invalid("   ");
    invalid("http://");
    invalid("http://[::1/mcp");
    invalid("http://example.test:99999/mcp");
    invalid("http://example.test:abc/mcp");
    invalid("http://exa mple.test/mcp");
    invalid(undefined);
    invalid(null);
    invalid(123);
    invalid({});
  });
});

describe("§5.2 rule 9 — no DNS, no host alias merging", () => {
  it("does not merge localhost with 127.0.0.1", () => {
    expect(canonical("http://localhost:41001/mcp")).not.toBe(
      canonical("http://127.0.0.1:41001/mcp"),
    );
  });

  it("does not merge a hostname with an IP address (no resolution)", () => {
    expect(canonical("http://example.test/mcp")).not.toBe(
      canonical("http://93.184.216.34/mcp"),
    );
    expect(canonical("http://localhost/mcp")).not.toBe(
      canonical("http://127.0.0.1/mcp"),
    );
  });
});

describe("canonicalisation is a stable function", () => {
  it("is idempotent across a mixed sample", () => {
    const samples = [
      "HTTP://EXAMPLE.TEST:80/MCP?a=1&b=2",
      "http://münchen.test/mcp",
      "http://[0:0:0:0:0:0:0:1]:41001/mcp",
      "https://example.test:443/",
      "http://127.0.0.1:41001/mcp/",
    ];
    for (const raw of samples) {
      const once = canonical(raw);
      expect(canonical(once)).toBe(once);
    }
  });

  it("trims surrounding whitespace per WHATWG parsing (documented)", () => {
    expect(canonical("  http://example.test/mcp  ")).toBe(
      "http://example.test/mcp",
    );
  });
});

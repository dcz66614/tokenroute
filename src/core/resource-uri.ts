/**
 * P038 TokenRoute — canonical resource URI (T002).
 *
 * Implements the frozen rules of PROJECT_BOOK.md §5.2 verbatim, using the
 * Node WHATWG `URL` parser and its serialisation (`url.href`):
 *
 *  1. scheme and hostname lower-cased by the parser.
 *  2. HTTP default port 80 / HTTPS default port 443 omitted by the parser;
 *     an explicit default port is therefore equivalent to omitting it.
 *  3. Host case differences are equivalent; IDN hosts become ASCII
 *     punycode; IPv6 uses the parser's canonical serialisation.
 *  4. A missing root path and `/` serialise identically (`.../`).
 *  5. NON-ROOT path case and trailing slash keep their semantic
 *     difference: `/mcp` and `/mcp/` are DIFFERENT resources. No blanket
 *     trailing-slash stripping is ever applied.
 *  6. Non-default ports are kept; `http` and `https` are not equivalent.
 *  7. Path and query are part of the identity; query parameters are NOT
 *     sorted, and the path is NOT decoded before comparison
 *     (percent-encoded bytes such as `%6D` stay encoded).
 *  8. URIs with userinfo, with a fragment, with a non-HTTP(S) scheme, or
 *     that fail to parse are INVALID_RESOURCE_URI.
 *  9. No DNS resolution; `localhost` and `127.0.0.1` are NOT merged; a
 *     hostname is never replaced by an IP it resolves to.
 *
 * Parser behaviour inherited from WHATWG URL (documented, not redefined
 * here): leading/trailing ASCII whitespace is trimmed; dot segments
 * (`/a/../mcp`) are resolved; `\` counts as `/` in special schemes;
 * an empty authority (`http:///path`) is read as host `path`. None of
 * these is a TokenRoute rule — they are what "use the URL parser and
 * serialise" means in §5.2.
 *
 * Pure function: no filesystem, no network, no DNS.
 */

import type { ResourceIdentity } from "./types.js";

export const INVALID_RESOURCE_URI = "INVALID_RESOURCE_URI" as const;

function invalid(): ResourceIdentity {
  return { canonicalUri: "", valid: false, errorCode: INVALID_RESOURCE_URI };
}

/**
 * Canonicalize an absolute `http:` / `https:` resource URI.
 *
 * Returns `{ valid: true, canonicalUri }` on success, otherwise
 * `{ valid: false, canonicalUri: "", errorCode: "INVALID_RESOURCE_URI" }`.
 * Non-string / empty / whitespace-only input is invalid.
 */
export function canonicalizeResourceUri(raw: string): ResourceIdentity {
  if (typeof raw !== "string") {
    return invalid();
  }
  const trimmed = raw.trim();
  if (trimmed === "") {
    return invalid();
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return invalid();
  }

  // Rule 8: only HTTP(S). Anything else (ftp, ws, file, custom schemes,
  // protocol-relative or scheme-less input, which the parser rejects
  // without a base) is invalid.
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return invalid();
  }

  // Rule 8: userinfo is invalid. The parsed username/password miss an
  // empty userinfo (`http://@host/`, `http:@host/` — the parser silently
  // drops it), so also inspect the raw authority: in a URI, `@` inside
  // the authority always delimits userinfo, while `@` in the path or
  // query is ordinary data and must not trip this check.
  const withoutScheme = trimmed.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:/, "");
  const authority =
    withoutScheme.replace(/^\/+/, "").split(/[/?#]/, 1)[0] ?? "";
  if (authority.includes("@") || url.username !== "" || url.password !== "") {
    return invalid();
  }

  // Rule 8: any fragment is invalid. `url.hash` misses an empty fragment
  // (`http://host/#` has hash "" but href keeps "#"), so check the raw
  // string: in a URI, a literal `#` always starts the fragment, while
  // `%23` is an encoded data character and is fine.
  if (trimmed.includes("#")) {
    return invalid();
  }

  // Rules 1–7 and 9 fall out of WHATWG serialisation (`url.href`):
  // lower-cased scheme/host, default port omitted, punycode IDN,
  // canonical IPv6, root `/`, non-root path case/trailing slash kept,
  // non-default port kept, query kept in order, no decoding, no DNS.
  return { canonicalUri: url.href, valid: true };
}

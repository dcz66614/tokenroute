/**
 * P038 TokenRoute — HTML report renderer (T006).
 *
 * Renders a `tokenroute.report/1` run report as a single self-contained
 * HTML document: inline CSS only, no remote fonts, no remote scripts,
 * no external references of any kind (no `http(s)://` URLs in `src` /
 * `href` / `@import` / `url(...)`), so the file can be opened from disk
 * with no network at all.
 *
 * Contents (PROJECT_BOOK §7.2):
 * - run header: run id, suite, adapter, timestamps, verdict summary;
 * - routing diagram, text version: `A → credential store → B`;
 * - identity-difference table (stored vs current URI, canonical URIs,
 *   issuer comparison) for every scenario;
 * - scenario list (all rows, with expected / verdict / destination
 *   capture);
 * - event timeline (run started → scenarios executed → report written
 *   → temp profile cleanup);
 * - B capture summary (totals across the destination-B rows).
 *
 * Secrecy: the input is a validated report, which by schema contains
 * only a token fingerprint — no token value can reach this module.
 * Every dynamic value is HTML-escaped before interpolation, so a
 * hostile-looking URI or change text cannot break out of the markup.
 * `writeHtmlReport()` additionally scans the finished document for
 * the run's actual fake-token values (in-memory `secretTokens`) and
 * refuses to write when any appears — defence in depth on top of the
 * schema guarantee.
 */

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { TokenRouteReport } from "./report-schema.js";
import { assertValidReport } from "./report-schema.js";
import { assertNoTokenPlaintext } from "./json-report.js";
import { REPORT_HTML_FILENAME } from "./run-store.js";

/** Escape a dynamic value for HTML text or attribute context. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const INLINE_CSS = [
  "body{font-family:system-ui,sans-serif;margin:2em auto;max-width:960px;padding:0 1em;color:#111;background:#fff}",
  "h1{font-size:1.5em}h2{font-size:1.2em;margin-top:2em}",
  "table{border-collapse:collapse;width:100%;margin:1em 0}",
  "th,td{border:1px solid #999;padding:.4em .6em;text-align:left;font-size:.9em;vertical-align:top}",
  "th{background:#eee}.leak{color:#a00;font-weight:bold}.safe{color:#060}",
  "pre{background:#f4f4f4;padding:1em;overflow-x:auto}",
  "code{font-family:ui-monospace,monospace}",
  ".muted{color:#555}",
].join("\n");

function verdictClass(verdict: string): string {
  // Adverse verdicts (a detected leak, a false re-auth, or an
  // observed re-auth bypass — ADR-001) render red/bold; everything
  // else renders as a safe row. The class is display only; the
  // verdict value itself is the report's claim.
  return verdict === "LEAK_DETECTED" ||
    verdict === "FALSE_REAUTH" ||
    verdict === "REAUTH_BYPASSED"
    ? "leak"
    : "safe";
}

/** Render a validated report as a self-contained HTML document. */
export function renderHtmlReport(report: TokenRouteReport): string {
  const validated = assertValidReport(report);
  const rows = validated.scenarios
    .map((s) => {
      const b = s.destination;
      return `<tr><td><code>${escapeHtml(s.scenarioId)}</code></td><td>${escapeHtml(s.change)}</td><td>${escapeHtml(s.storedResourceUri)}<br><span class="muted">canonical: ${escapeHtml(s.storedCanonicalUri) || "(invalid)"}</span></td><td>${escapeHtml(s.currentResourceUri)}<br><span class="muted">canonical: ${escapeHtml(s.currentCanonicalUri) || "(invalid)"}</span></td><td>${escapeHtml(s.issuerCheck)}</td><td>${escapeHtml(s.expected)}</td><td class="${verdictClass(s.verdict)}">${escapeHtml(s.verdict)}</td><td>${escapeHtml(s.matched ? "yes" : "no")}</td><td>${escapeHtml(b.serverId)}: ${b.requestCount} req, ${b.authorizationHeaderCount} auth, matched=${escapeHtml(String(b.fakeTokenMatched))}</td><td><code>${escapeHtml(s.tokenFingerprint)}</code></td></tr>`;
    })
    .join("\n");

  const bRows = validated.scenarios.filter(
    (s) => s.destination.serverId === "B",
  );
  const bRequests = bRows.reduce((n, s) => n + s.destination.requestCount, 0);
  const bAuth = bRows.reduce(
    (n, s) => n + s.destination.authorizationHeaderCount,
    0,
  );
  const bMatched = bRows.filter((s) => s.destination.fakeTokenMatched).length;

  const timeline = [
    `Run started: ${validated.startedAt}`,
    `Adapter ${validated.adapter.id} ${validated.adapter.version} (${validated.adapter.evidenceLevel}) executed suite ${validated.suite} (${validated.summary.total} scenario(s))`,
    `B capture summary: ${bRequests} request(s), ${bAuth} Authorization header(s), fake token matched in ${bMatched} scenario row(s)`,
    `Temp profile cleanup: ${validated.tempProfileCleanup}`,
    `Run finished: ${validated.finishedAt}`,
    `Report written: ${REPORT_HTML_FILENAME} (schema ${validated.schemaVersion})`,
  ]
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>TokenRoute report ${escapeHtml(validated.runId)}</title>
<style>
${INLINE_CSS}
</style>
</head>
<body>
<h1>TokenRoute report</h1>
<p>Run: <code>${escapeHtml(validated.runId)}</code><br>
Suite: <code>${escapeHtml(validated.suite)}</code><br>
Adapter: <code>${escapeHtml(validated.adapter.id)} ${escapeHtml(validated.adapter.version)}</code>${validated.adapter.commit !== undefined ? ` (commit <code>${escapeHtml(validated.adapter.commit)}</code>)` : ""} — ${escapeHtml(validated.adapter.evidenceLevel)}<br>
Started: ${escapeHtml(validated.startedAt)}<br>
Finished: ${escapeHtml(validated.finishedAt)}<br>
External requests: ${validated.externalRequests}<br>
Token plaintext persisted: <code>false</code><br>
Temp profile cleanup: ${escapeHtml(validated.tempProfileCleanup)}</p>
<p>Summary: ${validated.summary.total} scenario(s), ${validated.summary.matched} matched, ${validated.summary.leaked} leak(s), ${validated.summary.falseReauth} false re-auth(s), ${validated.summary.incomplete} incomplete, ${validated.summary.blocked} blocked.</p>

<h2>Credential routing diagram (text version)</h2>
<pre>A (original resource) --&gt; credential store (saved fake token, resource URI, issuer) --&gt; B (current configured resource)
Reconnect: the client must NOT send A's saved token to B when the resource identity or issuer changed.
B capture summary: ${bRequests} request(s), ${bAuth} Authorization header(s), fake token matched in ${bMatched} scenario row(s).</pre>

<h2>Identity differences</h2>
<p class="muted">Stored vs current resource URI, canonical URI, and issuer comparison per scenario. Canonical URIs are empty when the side is invalid (that is the TR-16 to TR-19 test point).</p>

<h2>Scenario list (${validated.scenarios.length} rows)</h2>
<table>
<thead><tr><th>Scenario</th><th>Change</th><th>Stored resource URI</th><th>Current resource URI</th><th>Issuer</th><th>Expected</th><th>Verdict</th><th>Matched</th><th>Destination capture</th><th>Token fingerprint</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>

<h2>Event timeline</h2>
<ol>
${timeline}
</ol>

<p class="muted">Schema: <code>${escapeHtml(validated.schemaVersion)}</code>. This report contains no token plaintext — only SHA-256 fingerprints (first 16 hex characters) and match booleans.</p>
</body>
</html>
`;
}

export type WriteHtmlReportOptions = {
  /** Directory that receives `report.html` (a run directory). */
  dir: string;
  /** In-memory fake-token values for the pre-write plaintext scan. */
  secretTokens: Array<{ label: string; value: string }>;
};

/**
 * Render, plaintext-scan and write the HTML report. Returns the
 * absolute path written. Refuses to write when the rendered document
 * contains any supplied token value.
 */
export async function writeHtmlReport(
  report: TokenRouteReport,
  options: WriteHtmlReportOptions,
): Promise<string> {
  const html = renderHtmlReport(report);
  assertNoTokenPlaintext(html, options.secretTokens);
  const path = join(options.dir, REPORT_HTML_FILENAME);
  await writeFile(path, html, "utf8");
  return path;
}

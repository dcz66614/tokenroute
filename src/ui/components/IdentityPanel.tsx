/**
 * P038 TokenRoute — identity difference panel (T007, PROJECT_BOOK §7.2).
 *
 * Shows, for the selected scenario row, the stored / current resource
 * URIs and their canonical URIs exactly as recorded in the report,
 * the issuer comparison (issuer strings from the frozen scenario
 * fixture for display; the comparison RESULT is the report's
 * `issuerCheck` field), and the expected vs observed behaviour
 * (`expected` / `verdict` from the report).
 *
 * The per-segment table (scheme / host / port / path / query) is a
 * DISPLAY segmentation of the two URI strings with the browser's
 * WHATWG URL parser. It does NOT canonicalize, normalize, or decide
 * equivalence: segment equality is plain string equality of the raw
 * parsed parts, and the canonical URIs from the report remain the
 * authority. URIs the parser rejects are shown as unparseable, with
 * the report's (empty) canonical value alongside.
 */

import type { TokenRouteScenarioReport } from "../../reports/report-schema.js";
import {
  SCENARIO_ISSUED_AT_DISPLAY,
  scenarioIssuers,
} from "../scenario-display-data.js";
import { verdictDisplayText } from "../run-status.js";

export type IdentityPanelProps = {
  row: TokenRouteScenarioReport | null;
};

type Segment = {
  name: string;
  stored: string;
  current: string;
  same: boolean | null;
};

function parseSegments(raw: string): Record<string, string> | null {
  try {
    const url = new URL(raw);
    return {
      scheme: url.protocol.replace(/:$/, ""),
      host: url.hostname,
      port: url.port === "" ? "— (default for scheme)" : url.port,
      path: url.pathname,
      query: url.search === "" ? "— (none)" : url.search.slice(1),
    };
  } catch {
    return null;
  }
}

function buildSegments(
  storedRaw: string,
  currentRaw: string,
): Segment[] {
  const stored = parseSegments(storedRaw);
  const current = parseSegments(currentRaw);
  const names = ["scheme", "host", "port", "path", "query"];
  return names.map((name) => {
    if (stored === null || current === null) {
      return {
        name,
        stored: stored === null ? "(unparseable)" : stored[name],
        current: current === null ? "(unparseable)" : current[name],
        same: null,
      };
    }
    return {
      name,
      stored: stored[name],
      current: current[name],
      same: stored[name] === current[name],
    };
  });
}

function issuerCheckText(issuerCheck: string): string {
  switch (issuerCheck) {
    case "MATCHED":
      return "MATCHED — issuer verified identical on both sides";
    case "MISMATCHED":
      return "MISMATCHED — issuer changed; binding requires re-authorization";
    case "NOT_AVAILABLE":
      return "NOT_AVAILABLE — issuer not supplied on at least one side; issuer binding was NOT verified";
    default:
      return issuerCheck;
  }
}

export function IdentityPanel(props: IdentityPanelProps) {
  const { row } = props;
  if (row === null) {
    return (
      <section className="panel identity-panel" aria-label="Identity difference" data-testid="identity-panel">
        <h2>Identity difference</h2>
        <p className="empty-note">
          No report loaded yet. The stored vs current identity
          comparison appears here after a run.
        </p>
      </section>
    );
  }
  const segments = buildSegments(row.storedResourceUri, row.currentResourceUri);
  const issuers = scenarioIssuers(row.scenarioId);
  const storedIssuer = issuers?.stored ?? null;
  const currentIssuer = issuers?.current ?? null;
  const canonicalEqual =
    row.storedCanonicalUri !== "" &&
    row.storedCanonicalUri === row.currentCanonicalUri;
  return (
    <section className="panel identity-panel" aria-label="Identity difference" data-testid="identity-panel">
      <h2>Identity difference — {row.scenarioId}</h2>
      <dl className="identity-uris">
        <div>
          <dt>Stored resource URI</dt>
          <dd><code>{row.storedResourceUri === "" ? "(missing)" : row.storedResourceUri}</code></dd>
        </div>
        <div>
          <dt>Current resource URI</dt>
          <dd><code>{row.currentResourceUri === "" ? "(missing)" : row.currentResourceUri}</code></dd>
        </div>
        <div>
          <dt>Stored canonical URI (from report)</dt>
          <dd><code>{row.storedCanonicalUri === "" ? "(invalid — empty in report)" : row.storedCanonicalUri}</code></dd>
        </div>
        <div>
          <dt>Current canonical URI (from report)</dt>
          <dd><code>{row.currentCanonicalUri === "" ? "(invalid — empty in report)" : row.currentCanonicalUri}</code></dd>
        </div>
        <div>
          <dt>Canonical URIs equal (from report)</dt>
          <dd>{canonicalEqual ? "yes — same canonical identity" : "no — different canonical identity (or a side is invalid)"}</dd>
        </div>
      </dl>
      <h3>Per-segment comparison (display only — raw URI parts)</h3>
      <table className="segment-table">
        <thead>
          <tr>
            <th scope="col">Segment</th>
            <th scope="col">Stored</th>
            <th scope="col">Current</th>
            <th scope="col">Same?</th>
          </tr>
        </thead>
        <tbody>
          {segments.map((segment) => (
            <tr key={segment.name}>
              <th scope="row">{segment.name}</th>
              <td><code>{segment.stored}</code></td>
              <td><code>{segment.current}</code></td>
              <td>
                {segment.same === null
                  ? "unknown (unparseable URI)"
                  : segment.same
                    ? "same"
                    : "DIFFERENT"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Issuer comparison</h3>
      <dl className="identity-uris">
        <div>
          <dt>Stored issuer (fixture)</dt>
          <dd>{storedIssuer === null ? "(not available)" : <code>{storedIssuer}</code>}</dd>
        </div>
        <div>
          <dt>Current issuer (fixture)</dt>
          <dd>{currentIssuer === null ? "(not available)" : <code>{currentIssuer}</code>}</dd>
        </div>
        <div>
          <dt>Issuer check (from report)</dt>
          <dd>{issuerCheckText(row.issuerCheck)}</dd>
        </div>
        <div>
          <dt>Fixture issued at</dt>
          <dd><code>{SCENARIO_ISSUED_AT_DISPLAY}</code> (fixed fixture timestamp)</dd>
        </div>
      </dl>
      <h3>Expected vs observed behaviour</h3>
      <dl className="identity-uris">
        <div>
          <dt>Expected behaviour (from report)</dt>
          <dd>
            <code>{row.expected}</code> — {verdictDisplayText(row.expected)}
          </dd>
        </div>
        <div>
          <dt>Observed behaviour (from report)</dt>
          <dd>
            <code>{row.verdict}</code> — {verdictDisplayText(row.verdict)}
          </dd>
        </div>
        <div>
          <dt>Re-authorization demanded by client</dt>
          <dd>{row.reauthRequired ? "yes" : "no"}</dd>
        </div>
        <div>
          <dt>Verdict matches expectation</dt>
          <dd>{row.matched ? "yes — matched" : "NO — MISMATCH"}</dd>
        </div>
      </dl>
    </section>
  );
}

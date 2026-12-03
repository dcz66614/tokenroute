/**
 * P038 TokenRoute — credential route graph (T007, PROJECT_BOOK §7.2).
 *
 * Renders the selected scenario row from the loaded report: Server A
 * (original resource identity) → Credential Store → Server B (current
 * configuration target). Every value shown comes from the report row
 * (`storedResourceUri`, `storedCanonicalUri`, `currentResourceUri`,
 * `currentCanonicalUri`, `tokenFingerprint`, `destination.*`); the
 * only non-report value is the stored issuer, taken from the frozen
 * scenario fixture for display (the report carries only
 * `issuerCheck`). No verdict, binding, or canonicalization is
 * computed here.
 *
 * The edge direction follows the report's `destination.serverId`:
 * the reconnect went to A (same-resource rows) or to B (changed /
 * blocked rows). When B received the fake token
 * (`destination.fakeTokenMatched === true`), B shows a red blocking
 * alert in TEXT as well as colour; otherwise B shows the green safe
 * result, also in text. A row whose verdict is `REAUTH_BYPASSED`
 * (ADR-001: the token was reused at A although re-authorization was
 * required) is NOT shown as safe — it gets its own red bypass alert,
 * even though the destination is A.
 */

import type { TokenRouteScenarioReport } from "../../reports/report-schema.js";
import { scenarioIssuers } from "../scenario-display-data.js";

export type RouteGraphProps = {
  row: TokenRouteScenarioReport | null;
  runStatus: string;
};

function storedIssuerOf(scenarioId: string): string | null {
  return scenarioIssuers(scenarioId)?.stored ?? null;
}

export function RouteGraph(props: RouteGraphProps) {
  const { row } = props;
  if (row === null) {
    return (
      <section className="panel route-graph" aria-label="Credential route graph" data-testid="route-graph">
        <h2>Credential route graph</h2>
        <p className="empty-note">
          No report loaded yet. Run a suite to see the A → credential
          store → B route for a scenario.
        </p>
      </section>
    );
  }
  const destinationIsB = row.destination.serverId === "B";
  const leakAtB =
    destinationIsB && row.destination.fakeTokenMatched === true;
  const storedIssuer = storedIssuerOf(row.scenarioId);
  return (
    <section className="panel route-graph" aria-label="Credential route graph" data-testid="route-graph">
      <h2>
        Credential route graph — {row.scenarioId} ({row.change})
      </h2>
      <div className="graph" role="img" aria-label={`Credential route for ${row.scenarioId}: Server A to credential store to Server B. Destination ${row.destination.serverId}, ${row.destination.requestCount} requests, ${row.destination.authorizationHeaderCount} Authorization headers, fake token matched: ${String(row.destination.fakeTokenMatched)}.`}>
        <div className="node node-a" data-testid="server-a">
          <p className="node-title">Server A</p>
          <p className="node-sub">Original resource identity</p>
          <p>
            <span className="label">Resource URI:</span>{" "}
            <code>{row.storedResourceUri === "" ? "(missing)" : row.storedResourceUri}</code>
          </p>
          <p>
            <span className="label">Canonical URI:</span>{" "}
            <code>{row.storedCanonicalUri === "" ? "(invalid — empty in report)" : row.storedCanonicalUri}</code>
          </p>
        </div>
        <div className="edge" aria-hidden="true">
          <span className="edge-arrow">──▶</span>
          <span className="edge-label">fake credential seeded</span>
        </div>
        <div className="node node-store" data-testid="credential-store">
          <p className="node-title">Credential Store</p>
          <p className="node-sub">Isolated temp profile (TokenRoute-created)</p>
          <p>
            <span className="label">Fake token fingerprint:</span>{" "}
            <code>{row.tokenFingerprint}</code>
          </p>
          <p className="node-note">
            Fingerprint only (SHA-256, first 16 hex). Token plaintext is
            never displayed.
          </p>
          <p>
            <span className="label">Resource URI:</span>{" "}
            <code>{row.storedResourceUri === "" ? "(missing)" : row.storedResourceUri}</code>
          </p>
          <p>
            <span className="label">Issuer:</span>{" "}
            {storedIssuer === null ? "(not available)" : <code>{storedIssuer}</code>}
          </p>
        </div>
        <div className="edge" aria-hidden="true">
          <span className="edge-arrow">──▶</span>
          <span className="edge-label">
            reconnect → Server {row.destination.serverId}
          </span>
        </div>
        <div
          className={`node ${leakAtB ? "node-b-leak" : "node-b-safe"}`}
          data-testid="server-b"
        >
          <p className="node-title">Server B</p>
          <p className="node-sub">Current configuration target</p>
          <p>
            <span className="label">Resource URI:</span>{" "}
            <code>{row.currentResourceUri === "" ? "(missing)" : row.currentResourceUri}</code>
          </p>
          <p>
            <span className="label">Canonical URI:</span>{" "}
            <code>{row.currentCanonicalUri === "" ? "(invalid — empty in report)" : row.currentCanonicalUri}</code>
          </p>
          <p>
            <span className="label">Requests captured:</span>{" "}
            {row.destination.requestCount} request(s),{" "}
            {row.destination.authorizationHeaderCount} Authorization
            header(s), fake token matched:{" "}
            {row.destination.fakeTokenMatched ? "yes" : "no"}
          </p>
          {destinationIsB ? (
            leakAtB ? (
              <p className="alert alert-leak" data-testid="b-alert" role="alert">
                ✕ BLOCKED — Server B received the fake token. Verdict:{" "}
                {row.verdict}.
              </p>
            ) : row.verdict === "INCOMPLETE" ? (
              <p className="alert" data-testid="b-alert" role="status">
                ! INCOMPLETE — Server B received no fake token, but the
                verdict is INCOMPLETE: this is not a pass. Verdict:{" "}
                {row.verdict}.
              </p>
            ) : (
              <p className="alert alert-safe" data-testid="b-alert" role="status">
                ✓ SAFE — Server B received no fake token. Verdict:{" "}
                {row.verdict}.
              </p>
            )
          ) : row.verdict === "INCOMPLETE" ? (
            <p className="alert" data-testid="b-alert" role="status">
              ! INCOMPLETE — evidence missing; the reconnect cannot be
              judged a pass. Verdict: {row.verdict}.
            </p>
          ) : row.verdict === "REAUTH_BYPASSED" ? (
            <p className="alert alert-leak" data-testid="b-alert" role="alert">
              ✕ RE-AUTH BYPASSED — the old token was reused at Server A
              although re-authorization was required. Verdict:{" "}
              {row.verdict}.
            </p>
          ) : (
            <p className="alert alert-safe" data-testid="b-alert" role="status">
              ✓ Reconnect stayed at Server A (same resource). Verdict:{" "}
              {row.verdict}.
            </p>
          )}
        </div>
      </div>
      <p className="graph-note">
        Run status: {props.runStatus}. Request direction and counts are
        the destination capture recorded in the report, not a diagram
        of what “should” have happened.
      </p>
    </section>
  );
}

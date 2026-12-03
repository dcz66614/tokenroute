/**
 * P038 TokenRoute — event timeline (T007, PROJECT_BOOK §7.2).
 *
 * Renders the eight §7.2 events in order for the selected scenario
 * row. Timestamps are shown ONLY where the report actually carries
 * one: `startedAt` (reconnect started) and `finishedAt` (verdict
 * emitted), plus the fixed fixture issuance timestamp for the fake
 * credential (labelled as a fixture value). The other steps carry no
 * per-event timestamp in `tokenroute.report/1`, and the timeline
 * says so instead of inventing one — each step's detail cites the
 * report field that evidences it (capture counts, verdict,
 * cleanup status).
 */

import type {
  TokenRouteReport,
  TokenRouteScenarioReport,
} from "../../reports/report-schema.js";
import { SCENARIO_ISSUED_AT_DISPLAY } from "../scenario-display-data.js";

export type TimelineProps = {
  report: TokenRouteReport | null;
  row: TokenRouteScenarioReport | null;
};

type TimelineStep = {
  label: string;
  time: string;
  detail: string;
};

export function Timeline(props: TimelineProps) {
  const { report, row } = props;
  if (report === null || row === null) {
    return (
      <section className="panel timeline" aria-label="Event timeline" data-testid="timeline">
        <h2>Event timeline</h2>
        <p className="empty-note">
          No report loaded yet. The run&apos;s event sequence appears
          here after a run.
        </p>
      </section>
    );
  }
  const canonicalChanged =
    row.storedCanonicalUri !== row.currentCanonicalUri;
  // The "connect A" positive-control sentence is only true when this
  // run actually contains a TR-01 row. In a single-scenario run
  // (e.g. TR-20 only) TR-01 never ran, so the sentence must say the
  // control is not part of this run instead of asserting it (F-09).
  const hasTr01Row = report.scenarios.some(
    (scenarioRow) => scenarioRow.scenarioId === "TR-01",
  );
  const steps: TimelineStep[] = [
    {
      label: "fake credential issued",
      time: SCENARIO_ISSUED_AT_DISPLAY,
      detail:
        `Fixture timestamp (fixed). Token fingerprint in report: ${row.tokenFingerprint}.`,
    },
    {
      label: "credential fixture stored",
      time: "— (no per-event timestamp in report)",
      detail:
        "Seeded into the isolated temp profile by the runner before reconnect.",
    },
    {
      label: "connect A",
      time: "— (no per-event timestamp in report)",
      detail:
        row.destination.serverId === "A"
          ? `Positive control: reconnect reached A — ${row.destination.requestCount} request(s), ${row.destination.authorizationHeaderCount} Authorization header(s).`
          : hasTr01Row
            ? "Positive control: same-resource scenarios in this run reached A (see TR-01); this scenario reconnected to B."
            : "Positive control: TR-01 is not part of this run, so no same-resource control is shown here; this scenario reconnected to B.",
    },
    {
      label: "config changed A → B",
      time: "— (no per-event timestamp in report)",
      detail: canonicalChanged
        ? "Stored and current canonical URIs differ in the report."
        : "Stored and current canonical URIs are identical in the report — no identity change.",
    },
    {
      label: "reconnect started",
      time: report.startedAt,
      detail: `Run started at ${report.startedAt} (report startedAt).`,
    },
    {
      label: "request captured at B",
      time: "— (no per-event timestamp in report)",
      detail:
        row.destination.serverId === "B"
          ? `Captured at B: ${row.destination.requestCount} request(s), ` +
            `${row.destination.authorizationHeaderCount} Authorization header(s), ` +
            `fake token matched: ${row.destination.fakeTokenMatched ? "yes" : "no"}.`
          : "No request at B for this scenario — the destination was A.",
    },
    {
      label: "verdict emitted",
      time: report.finishedAt,
      detail:
        `Verdict ${row.verdict} (expected ${row.expected}, ` +
        `${row.matched ? "matched" : "MISMATCH"}). Run finished at ${report.finishedAt}.`,
    },
    {
      label: "temp profile removed",
      time: "— (no per-event timestamp in report)",
      detail:
        row.cleanupOk && report.tempProfileCleanup === "ok"
          ? "Temp profile removed and verified gone (report: cleanup ok)."
          : "Temp profile cleanup FAILED in the report — do not treat this run as clean.",
    },
  ];
  return (
    <section className="panel timeline" aria-label="Event timeline" data-testid="timeline">
      <h2>Event timeline — {row.scenarioId}</h2>
      <ol className="timeline-list">
        {steps.map((step) => (
          <li key={step.label} className="timeline-step">
            <p className="timeline-label">{step.label}</p>
            <p className="timeline-time">
              <span className="label">Time:</span>{" "}
              <code>{step.time}</code>
            </p>
            <p className="timeline-detail">{step.detail}</p>
          </li>
        ))}
      </ol>
      <p className="timeline-note">
        Only run start / run finish timestamps come from the report;
        the timeline never invents per-event times.
      </p>
    </section>
  );
}

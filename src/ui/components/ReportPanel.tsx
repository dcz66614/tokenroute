/**
 * P038 TokenRoute — report area (T007, PROJECT_BOOK §7.2).
 *
 * Shows the run summary (all values from the report), a JSON preview
 * of the loaded report, a link to the HTML report served by the
 * local server (`/reports/<runId>/report.html`), and a Copy run
 * summary button. The JSON preview is the report object itself —
 * which by schema construction contains only a token fingerprint,
 * never token plaintext.
 */

import type { TokenRouteReport } from "../../reports/report-schema.js";

export type ReportPanelProps = {
  report: TokenRouteReport | null;
  copyState: "idle" | "copied" | "failed";
  onCopySummary: () => void;
};

export function ReportPanel(props: ReportPanelProps) {
  const { report } = props;
  if (report === null) {
    return (
      <section className="panel report-panel" aria-label="Report" data-testid="report-panel">
        <h2>Report</h2>
        <p className="empty-note">
          No report loaded yet. Run a suite or wait for the latest run
          to load.
        </p>
      </section>
    );
  }
  return (
    <section className="panel report-panel" aria-label="Report" data-testid="report-panel">
      <h2>Report — <span data-testid="report-run-id">{report.runId}</span></h2>
      <dl className="identity-uris">
        <div>
          <dt>Schema</dt>
          <dd><code>{report.schemaVersion}</code></dd>
        </div>
        <div>
          <dt>Suite</dt>
          <dd>{report.suite}</dd>
        </div>
        <div>
          <dt>Started / finished</dt>
          <dd>
            <code>{report.startedAt}</code> /{" "}
            <code>{report.finishedAt}</code>
          </dd>
        </div>
        <div>
          <dt>Summary</dt>
          <dd data-testid="report-summary">
            matched {report.summary.matched}/{report.summary.total};
            leaked {report.summary.leaked}; false re-auth{" "}
            {report.summary.falseReauth}; incomplete{" "}
            {report.summary.incomplete}; blocked {report.summary.blocked}
          </dd>
        </div>
        <div>
          <dt>External requests</dt>
          <dd>{report.externalRequests}</dd>
        </div>
        <div>
          <dt>Temp profile cleanup</dt>
          <dd>{report.tempProfileCleanup}</dd>
        </div>
        <div>
          <dt>Token plaintext persisted</dt>
          <dd>{String(report.tokenPlaintextPersisted)}</dd>
        </div>
      </dl>
      <div className="report-actions">
        <a
          href={`/reports/${report.runId}/report.html`}
          target="_blank"
          rel="noreferrer"
        >
          Open HTML report
        </a>
        <button type="button" onClick={props.onCopySummary}>
          Copy run summary
        </button>
        {props.copyState === "copied" ? (
          <span role="status">Run summary copied.</span>
        ) : null}
        {props.copyState === "failed" ? (
          <span role="alert">
            Copy failed — clipboard unavailable in this browser.
          </span>
        ) : null}
      </div>
      <h3>JSON preview</h3>
      <pre
        className="json-preview"
        data-testid="json-preview"
        tabIndex={0}
        aria-label="JSON preview of the loaded report"
      >
        {JSON.stringify(report, null, 2)}
      </pre>
    </section>
  );
}

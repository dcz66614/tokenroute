/**
 * P038 TokenRoute — scenario list (T007, PROJECT_BOOK §7.2).
 *
 * One row per scenario in the loaded report (20 rows for TR-ALL):
 * scenario id, change type, expected action, observed result, and
 * verdict — all read from the report row. Filter buttons (LEAK /
 * SAFE / FALSE_REAUTH / REAUTH_BYPASSED / INCOMPLETE, plus ALL) match
 * on the row's `verdict` field only (see `filterMatches` in
 * `run-status.ts`). Rows are buttons: selecting a row drives the route
 * graph, identity panel, and timeline. Filter buttons use
 * `aria-pressed` and show counts, so the filter state is text, not
 * colour alone.
 */

import type { TokenRouteScenarioReport } from "../../reports/report-schema.js";
import {
  filterMatches,
  verdictDisplayText,
  type ScenarioFilter,
} from "../run-status.js";

export type ScenarioListProps = {
  rows: TokenRouteScenarioReport[];
  filter: ScenarioFilter;
  selectedScenarioId: string | null;
  onFilterChange: (filter: ScenarioFilter) => void;
  onSelect: (scenarioId: string) => void;
};

const FILTERS: readonly ScenarioFilter[] = [
  "ALL",
  "LEAK",
  "SAFE",
  "FALSE_REAUTH",
  "REAUTH_BYPASSED",
  "INCOMPLETE",
];

export function ScenarioList(props: ScenarioListProps) {
  const { rows, filter } = props;
  const visible = rows.filter((row) => filterMatches(filter, row));
  return (
    <section className="panel scenario-list" aria-label="Scenario list" data-testid="scenario-list">
      <h2>Scenarios ({rows.length} in this run)</h2>
      <div className="filter-group" role="group" aria-label="Filter scenarios by verdict">
        {FILTERS.map((candidate) => {
          const count = rows.filter((row) =>
            filterMatches(candidate, row),
          ).length;
          return (
            <button
              key={candidate}
              type="button"
              aria-pressed={filter === candidate}
              className={filter === candidate ? "filter-active" : ""}
              onClick={() => props.onFilterChange(candidate)}
            >
              {candidate} ({count})
            </button>
          );
        })}
      </div>
      {rows.length === 0 ? (
        <p className="empty-note">
          No report loaded yet. Scenario rows appear here after a run.
        </p>
      ) : visible.length === 0 ? (
        <p className="empty-note" data-testid="no-scenarios-match">
          No scenarios match the {filter} filter in this run.
        </p>
      ) : (
        <table className="scenario-table">
          <thead>
            <tr>
              <th scope="col">Scenario</th>
              <th scope="col">Change</th>
              <th scope="col">Expected</th>
              <th scope="col">Observed</th>
              <th scope="col">Verdict</th>
              <th scope="col">Match</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr
                key={row.scenarioId}
                data-testid={`scenario-row-${row.scenarioId}`}
                className={
                  props.selectedScenarioId === row.scenarioId
                    ? "row-selected"
                    : ""
                }
              >
                <th scope="row">
                  <button
                    type="button"
                    className="row-select"
                    aria-pressed={
                      props.selectedScenarioId === row.scenarioId
                    }
                    onClick={() => props.onSelect(row.scenarioId)}
                  >
                    {row.scenarioId}
                  </button>
                </th>
                <td>{row.change}</td>
                <td><code>{row.expected}</code></td>
                <td>
                  dest {row.destination.serverId}:{" "}
                  {row.destination.requestCount} req,{" "}
                  {row.destination.authorizationHeaderCount} auth, token
                  matched: {row.destination.fakeTokenMatched ? "yes" : "no"}
                </td>
                <td>
                  <code>{row.verdict}</code>
                  <br />
                  <span className="verdict-text">
                    {verdictDisplayText(row.verdict)}
                  </span>
                </td>
                <td>{row.matched ? "✓ matched" : "✕ MISMATCH"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

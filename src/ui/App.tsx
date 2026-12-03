/**
 * P038 TokenRoute — local visualization UI (T007).
 *
 * Page structure (PROJECT_BOOK §7.2, in order):
 * - Top status bar: project name, adapter name + version, run status,
 *   Run suite / Clear temp profile / Export report.
 * - Run configuration: adapter + suite selectors.
 * - Route graph (A → credential store → B) for the selected scenario.
 * - Identity difference panel for the selected scenario.
 * - Event timeline for the selected scenario.
 * - Scenario list (20 fixed scenarios, filterable).
 * - Report area (summary, HTML report link, copy summary, JSON preview).
 *
 * Data flow: the UI ONLY displays `tokenroute.report/1` reports
 * fetched from the loopback local server (`/api/reports/latest`,
 * `/api/reports/<runId>`) and controls local runs via
 * `POST /api/run` / `POST /api/clean`. It never computes a verdict,
 * a binding, or a canonical URI — see `run-status.ts` and the
 * component headers. `?run=<runId>` loads one run; `?fresh=1` shows
 * the pre-run (READY) state without auto-loading the latest run.
 *
 * Accessibility (§7.3): status is text plus a marker, never colour
 * alone; every control is a native keyboard-operable element;
 * failures name the stage (configuration validation / adapter
 * startup / connection / capture / report); no animation stands in
 * for evidence; the page only talks to the loopback server and loads
 * no remote fonts or scripts.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { StatusBar } from "./components/StatusBar";
import { RunControls } from "./components/RunControls";
import { RouteGraph } from "./components/RouteGraph";
import { IdentityPanel } from "./components/IdentityPanel";
import { Timeline } from "./components/Timeline";
import { ScenarioList } from "./components/ScenarioList";
import { ReportPanel } from "./components/ReportPanel";
import {
  buildRunSummaryText,
  deriveRunStatus,
  type RunStatus,
  type ScenarioFilter,
} from "./run-status.js";
import type { TokenRouteReport } from "../reports/report-schema.js";

type UiError = {
  stage: string;
  message: string;
};

const STAGE_LABELS: Record<string, string> = {
  "config-validation": "configuration validation",
  "adapter-startup": "adapter startup",
  connection: "connection",
  "capture-or-report": "capture or report",
  report: "report",
};

function stageLabel(stage: string): string {
  return STAGE_LABELS[stage] ?? stage;
}

/** Default selected scenario: first LEAK row, else TR-20, else first row. */
function defaultSelectedScenario(report: TokenRouteReport): string {
  const leak = report.scenarios.find(
    (row) => row.verdict === "LEAK_DETECTED",
  );
  if (leak !== undefined) {
    return leak.scenarioId;
  }
  if (report.scenarios.some((row) => row.scenarioId === "TR-20")) {
    return "TR-20";
  }
  return report.scenarios[0]?.scenarioId ?? "";
}

export function App() {
  const [report, setReport] = useState<TokenRouteReport | null>(null);
  const [running, setRunning] = useState(false);
  const [adapter, setAdapter] = useState("simulator");
  const [suite, setSuite] = useState("TR-ALL");
  const [filter, setFilter] = useState<ScenarioFilter>("ALL");
  const [selectedScenarioId, setSelectedScenarioId] = useState<string | null>(null);
  const [error, setError] = useState<UiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [runDirRemoved, setRunDirRemoved] = useState(false);

  // Initial load: ?run=<runId>, ?fresh=1 (pre-run state), or latest.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("fresh") === "1") {
      return;
    }
    const runId = params.get("run");
    const url =
      runId !== null && runId !== ""
        ? `/api/reports/${encodeURIComponent(runId)}`
        : "/api/reports/latest";
    let cancelled = false;
    void fetch(url)
      .then(async (response) => {
        if (response.status === 404) {
          return null;
        }
        if (!response.ok) {
          throw new Error(`local server returned HTTP ${response.status}`);
        }
        return (await response.json()) as TokenRouteReport;
      })
      .then((loaded) => {
        if (cancelled || loaded === null) {
          return;
        }
        setReport(loaded);
        // T008: keep the adapter selector in sync with the loaded
        // report (previously it stayed on its default "simulator"
        // even for a simulator-defective report).
        if (
          loaded.adapter.id === "simulator" ||
          loaded.adapter.id === "simulator-defective"
        ) {
          setAdapter(loaded.adapter.id);
        }
        setSelectedScenarioId(defaultSelectedScenario(loaded));
      })
      .catch(() => {
        if (!cancelled) {
          setError({
            stage: "connection",
            message:
              "Could not reach the local TokenRoute server (loopback). " +
              "Start the UI with `tokenroute ui` and reload.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const status: RunStatus = running
    ? "RUNNING"
    : report === null
      ? "READY"
      : deriveRunStatus(report);

  const selectedRow = useMemo(() => {
    if (report === null) {
      return null;
    }
    return (
      report.scenarios.find((row) => row.scenarioId === selectedScenarioId) ??
      report.scenarios[0] ??
      null
    );
  }, [report, selectedScenarioId]);

  const adapterLabel =
    report === null
      ? "none loaded yet"
      : `${report.adapter.id} ${report.adapter.version} (${report.adapter.evidenceLevel})`;

  const handleRun = useCallback(() => {
    setRunning(true);
    setError(null);
    setNotice(null);
    setRunDirRemoved(false);
    void fetch("/api/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ adapter, suite }),
    })
      .then(async (response) => {
        if (!response.ok) {
          let stage = "report";
          let message = `local server returned HTTP ${response.status}`;
          try {
            const payload = (await response.json()) as {
              error?: string;
              stage?: string;
            };
            if (typeof payload.error === "string") {
              message = payload.error;
            }
            if (typeof payload.stage === "string") {
              stage = payload.stage;
            }
          } catch {
            // Keep the HTTP-status message.
          }
          throw new Error(`${stage}::${message}`);
        }
        return (await response.json()) as TokenRouteReport;
      })
      .then((loaded) => {
        setReport(loaded);
        setSelectedScenarioId(defaultSelectedScenario(loaded));
        setNotice(`Run complete: ${loaded.runId}.`);
      })
      .catch((cause: unknown) => {
        const raw = cause instanceof Error ? cause.message : "run failed";
        const split = raw.indexOf("::");
        if (split >= 0) {
          setError({
            stage: raw.slice(0, split),
            message: raw.slice(split + 2),
          });
        } else {
          setError({ stage: "connection", message: raw });
        }
      })
      .finally(() => {
        setRunning(false);
      });
  }, [adapter, suite]);

  const handleClear = useCallback(() => {
    setError(null);
    setNotice(null);
    void fetch("/api/clean", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ run: "latest" }),
    })
      .then(async (response) => {
        if (!response.ok) {
          let message = `local server returned HTTP ${response.status}`;
          try {
            const payload = (await response.json()) as { error?: string };
            if (typeof payload.error === "string") {
              message = payload.error;
            }
          } catch {
            // Keep the HTTP-status message.
          }
          throw new Error(message);
        }
        return (await response.json()) as {
          runId: string;
          deleted: string[];
          skippedUnmarked: string[];
        };
      })
      .then((result) => {
        setRunDirRemoved(true);
        setNotice(
          `Temp profile cleared for run ${result.runId}: ` +
            `${result.deleted.length} temp profile(s) removed, ` +
            `${result.skippedUnmarked.length} unmarked director(ies) skipped. ` +
            `The run directory was removed; the report above is the in-memory copy.`,
        );
      })
      .catch((cause: unknown) => {
        setError({
          stage: "report",
          message:
            cause instanceof Error
              ? cause.message
              : "clear temp profile failed",
        });
      });
  }, []);

  const handleExport = useCallback(() => {
    if (report === null) {
      return;
    }
    const blob = new Blob([`${JSON.stringify(report, null, 2)}\n`], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${report.runId}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice(`Report exported: ${report.runId}.json.`);
  }, [report]);

  const handleCopySummary = useCallback(() => {
    if (report === null) {
      return;
    }
    const text = buildRunSummaryText(report);
    const done = () => setCopyState("copied");
    const failed = () => setCopyState("failed");
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard !== undefined &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      void navigator.clipboard.writeText(text).then(done, failed);
      return;
    }
    try {
      const area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      if (ok) {
        done();
      } else {
        failed();
      }
    } catch {
      failed();
    }
  }, [report]);

  return (
    <main>
      <StatusBar
        status={status}
        adapterLabel={adapterLabel}
        runDisabled={running}
        clearDisabled={running}
        exportDisabled={running || report === null}
        onRun={handleRun}
        onClear={handleClear}
        onExport={handleExport}
      />
      {error !== null ? (
        <p className="alert alert-error" role="alert" data-testid="ui-error">
          Failed at stage: {stageLabel(error.stage)} — {error.message}
        </p>
      ) : null}
      {notice !== null ? (
        <p className="notice" role="status" data-testid="ui-notice">
          {notice}
        </p>
      ) : null}
      {runDirRemoved ? (
        <p className="notice" role="status">
          Note: the latest run directory was removed by Clear temp
          profile; the report shown is the in-memory copy.
        </p>
      ) : null}
      <RunControls
        adapter={adapter}
        suite={suite}
        disabled={running}
        onAdapterChange={setAdapter}
        onSuiteChange={setSuite}
      />
      <RouteGraph row={selectedRow} runStatus={status} />
      <IdentityPanel row={selectedRow} />
      <Timeline report={report} row={selectedRow} />
      <ScenarioList
        rows={report === null ? [] : report.scenarios}
        filter={filter}
        selectedScenarioId={selectedScenarioId}
        onFilterChange={setFilter}
        onSelect={setSelectedScenarioId}
      />
      <ReportPanel
        report={report}
        copyState={copyState}
        onCopySummary={handleCopySummary}
      />
      <footer className="page-footer">
        <p>
          TokenRoute local UI — loopback only (127.0.0.1). Synthetic
          fake tokens only; reports contain token fingerprints, never
          token plaintext. No remote fonts or scripts.
        </p>
      </footer>
    </main>
  );
}

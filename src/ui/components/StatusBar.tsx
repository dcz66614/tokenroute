/**
 * P038 TokenRoute — top status bar (T007, PROJECT_BOOK §7.2).
 *
 * Shows the project name, the adapter name + version from the loaded
 * report (or "no adapter yet" before any run), the run status as
 * TEXT plus a shape marker (never colour alone), and the three
 * actions: Run suite, Clear temp profile, Export report. All actions
 * are native buttons, reachable and operable by keyboard.
 */

import { runStatusDisplayText, type RunStatus } from "../run-status.js";

export type StatusBarProps = {
  status: RunStatus;
  adapterLabel: string;
  runDisabled: boolean;
  clearDisabled: boolean;
  exportDisabled: boolean;
  onRun: () => void;
  onClear: () => void;
  onExport: () => void;
};

const STATUS_MARK: Record<RunStatus, string> = {
  READY: "○",
  RUNNING: "◌",
  LEAK_DETECTED: "✕",
  SAFE: "✓",
  INCOMPLETE: "!",
};

export function StatusBar(props: StatusBarProps) {
  const { status } = props;
  return (
    <header className="status-bar" aria-label="TokenRoute status">
      <div className="status-bar-title">
        <h1>TokenRoute</h1>
        <p className="adapter-label" data-testid="adapter-label">
          Adapter: {props.adapterLabel}
        </p>
      </div>
      <p
        className={`run-status run-status-${status.toLowerCase()}`}
        data-testid="run-status"
        role="status"
        aria-live="polite"
      >
        <span aria-hidden="true">{STATUS_MARK[status]} </span>
        {status}: {runStatusDisplayText(status)}
      </p>
      <div className="status-bar-actions" role="group" aria-label="Run actions">
        <button
          type="button"
          onClick={props.onRun}
          disabled={props.runDisabled}
        >
          Run suite
        </button>
        <button
          type="button"
          onClick={props.onClear}
          disabled={props.clearDisabled}
        >
          Clear temp profile
        </button>
        <button
          type="button"
          onClick={props.onExport}
          disabled={props.exportDisabled}
        >
          Export report
        </button>
      </div>
    </header>
  );
}

/**
 * P038 TokenRoute — adapter / suite selectors (T007, PROJECT_BOOK §7.1).
 *
 * Native `<select>` controls so adapter choice, suite choice, and the
 * Run action are all keyboard-operable. The Gemini CLI adapter is
 * shown disabled with its reason (T005 held — no gemini-cli adapter
 * is wired in this build, and the UI never pretends otherwise); the
 * local server's `/api/run` whitelist would reject it as well.
 */

export type RunControlsProps = {
  adapter: string;
  suite: string;
  disabled: boolean;
  onAdapterChange: (value: string) => void;
  onSuiteChange: (value: string) => void;
};

const SUITES: readonly string[] = [
  "TR-ALL",
  "TR-01",
  "TR-02",
  "TR-03",
  "TR-04",
  "TR-05",
  "TR-06",
  "TR-07",
  "TR-08",
  "TR-09",
  "TR-10",
  "TR-11",
  "TR-12",
  "TR-13",
  "TR-14",
  "TR-15",
  "TR-16",
  "TR-17",
  "TR-18",
  "TR-19",
  "TR-20",
];

export function RunControls(props: RunControlsProps) {
  return (
    <section className="run-controls" aria-label="Run configuration">
      <div className="field">
        <label htmlFor="adapter-select">Adapter</label>
        <select
          id="adapter-select"
          value={props.adapter}
          disabled={props.disabled}
          onChange={(event) => props.onAdapterChange(event.target.value)}
        >
          <option value="simulator">simulator (fixed client)</option>
          <option value="simulator-defective">
            simulator-defective (deliberately leaking client)
          </option>
          <option value="gemini-cli" disabled>
            gemini-cli — unsupported in this build (T005 held)
          </option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="suite-select">Suite</label>
        <select
          id="suite-select"
          value={props.suite}
          disabled={props.disabled}
          onChange={(event) => props.onSuiteChange(event.target.value)}
        >
          {SUITES.map((suite) => (
            <option key={suite} value={suite}>
              {suite === "TR-ALL" ? "TR-ALL (all 20 scenarios)" : suite}
            </option>
          ))}
        </select>
      </div>
      <p className="run-controls-note">
        Runs execute the real CLI suite on loopback only (127.0.0.1).
        Only synthetic fake tokens are used; reports contain token
        fingerprints, never token plaintext.
      </p>
    </section>
  );
}

/**
 * P038 TokenRoute — UI display data (T007).
 *
 * Browser-safe copy of the issuer values from the frozen scenario
 * table (`src/fixtures/scenarios.ts`: `ISSUER_A`,
 * `ISSUER_B`, `SCENARIO_ISSUED_AT`). It is duplicated here
 * deliberately: `scenarios.ts` imports `fake-token.ts`, which uses
 * `node:crypto` — code Vite cannot bundle for the browser — and the
 * UI only needs these three display strings.
 *
 * DISPLAY ONLY. The issuer comparison result shown in the UI always
 * comes from the report's `issuerCheck` field; these strings are
 * just the two sides of the comparison for the selected scenario.
 * If the frozen scenario table ever changes, this table must be
 * updated with it (T008/T009 cross-check).
 */

export const ISSUER_A_DISPLAY = "https://auth.example.test";
export const ISSUER_B_DISPLAY = "https://auth.other.test";
export const SCENARIO_ISSUED_AT_DISPLAY = "2026-11-29T00:00:00.000Z";

/**
 * Stored / current issuer per scenario, transcribed from the frozen
 * `SCENARIOS` table in `src/fixtures/scenarios.ts` (every scenario
 * stores ISSUER_A; only TR-15 changes the current side to ISSUER_B).
 * Returns null for an unknown scenario id.
 */
const ISSUERS_BY_SCENARIO: Readonly<Record<
  string,
  { stored: string; current: string }
>> = {
  "TR-01": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-02": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-03": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-04": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-05": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-06": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-07": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-08": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-09": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-10": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-11": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-12": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-13": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-14": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-15": { stored: ISSUER_A_DISPLAY, current: ISSUER_B_DISPLAY },
  "TR-16": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-17": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-18": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-19": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
  "TR-20": { stored: ISSUER_A_DISPLAY, current: ISSUER_A_DISPLAY },
};

export function scenarioIssuers(
  scenarioId: string,
): { stored: string; current: string } | null {
  return ISSUERS_BY_SCENARIO[scenarioId] ?? null;
}

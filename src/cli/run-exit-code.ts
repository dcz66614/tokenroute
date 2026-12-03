/**
 * P038 TokenRoute — pure CLI exit-code decision (PROJECT_BOOK §11,
 * as extended by ADR-001).
 *
 * Split out of `src/cli/index.ts` by FIX-R1-03 (R1 P1-R1-03) so the
 * mapping is directly testable: `index.ts` runs `main()` at import
 * time, so no test can import the decision from there. `cmdRun` calls
 * exactly this function, so a test of it is a test of the CLI's exit
 * code — no copy of the logic, no drift.
 *
 *   4 = incomplete evidence (an INCOMPLETE verdict, evidenceComplete
 *       false, a network-guard failure, or a cleanup failure);
 *   1 = an adverse verdict (LEAK_DETECTED / FALSE_REAUTH /
 *       REAUTH_BYPASSED) or a verdict mismatch;
 *   0 = every scenario matched its expectation, evidence complete.
 *
 * A faulty adapter whose run yields INCOMPLETE / evidenceComplete
 * false sets `sawIncomplete`, so such a run can NEVER exit 0.
 */

export type RunExitCodeInput = {
  externalRequests: number;
  sawIncomplete: boolean;
  sawCleanupFailure: boolean;
  sawAdverseVerdict: boolean;
  matched: number;
  total: number;
};

export function decideRunExitCode(input: RunExitCodeInput): number {
  if (
    input.externalRequests > 0 ||
    input.sawIncomplete ||
    input.sawCleanupFailure
  ) {
    return 4;
  }
  if (input.sawAdverseVerdict || input.matched !== input.total) {
    return 1;
  }
  return 0;
}

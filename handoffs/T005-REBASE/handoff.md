# P038-T005 REBASE — Handoff

- Branch: `t005-rebased`, worktree
  `/home/hatch/workspace/projects/P038-tokenroute-t005-rebased`
- Input (T005 tip): `cf84a025088ec0d00fa81b03b33122f63da33577`
- Rebase target (main): `7eda4d3f81812705735a19439b4bebd799829a82`
- Output (rebased HEAD): `ae2e40e2021b93cc776515983f9cc7128831c98a`
- Date: 2026-12-03 ~21:15–21:20 GMT. Rebase agent did NOT merge to main
  and wrote no scope-change ADR. No `FULL_CLI_E2E` claim made.

## Old → new commit mapping (rebase kept the 4-commit series)

| Old (on `t005`, base `ee647fd`) | New (on `t005-rebased`, base `7eda4d3`) | Subject |
|---|---|---|
| `01af7fca432fac3ec83de49be7664769ea0d1d00` | `f81ecf6bd3c94ea04c2d70afab2bc82e0e6cef5c` | P038-T005: Gemini CLI reference adapter (CODE_PATH_INTEGRATION) |
| `8a82ea3` (short; full hash not recorded pre-rebase) | `6c9481f7b26a2da5b7d9855992dfd64b8493e872` | P038-T005: handoff metadata (output commit + changed files) |
| `4b1d44d` (short) | `2ef65ee76b3bef6b9168a835f49659edb4e220c5` | P038-T005 FIX-UP: document GEMINI_CLI_HOME concurrency limit; de-hardcode test checkout path |
| `cf84a025088ec0d00fa81b03b33122f63da33577` | `ae2e40e2021b93cc776515983f9cc7128831c98a` | P038-T005 FIX-UP: handoff metadata (output commit + changed files) |

## 1. Conflict resolution — `src/cli/index.ts` (the only overlapping file)

**Important: `git rebase` reported NO conflict and exited 0.** This was
not taken on trust. I read both versions of `src/cli/index.ts` in full
before rebasing (T005: 646 lines; main: 557 lines; base `ee647fd`: 554
lines) and verified the rebased file from disk afterwards. The reason
no conflict arose: T005's diff moves the run loop from `cmdRun` into
`runSuite` without touching the exit-code computation lines — those
lines fall outside every diff hunk (they are neither added, removed,
nor context lines in T005's patch). Replaying that patch onto main,
which already carries FIX-R1-03's `decideRunExitCode` call at exactly
that spot, therefore keeps the call. The rebased file is exactly the
resolution REVIEW-T005 §3 Q4 prescribes. Verified line by line:

**Kept from T005** (rebased `src/cli/index.ts`):

- `runSuite` shared runner, `:312–317` (doc comment) and `:318–473`
  (function): one suite runner shared by the simulator and gemini-cli
  paths; per-scenario output, exit-code rules, and report shape
  identical for both.
- gemini-cli branch in `cmdRun`, `:228–271`: `--gemini-cli-src`
  required; missing checkout → exit 3 `UNSUPPORTED_VERSION`
  (`:229–237`); `createGeminiCliAdapter` failure → exit 3 (`:240–252`);
  `inspectVersion` failure → exit 3 (`:253–264`); success delegates to
  `runSuite(adapter, (scenario) => executeGeminiScenario(adapter,
  scenario), …)` (`:265–271`).
- `--gemini-cli-src` flag wiring: `RunOptions.geminiCliSrc` (`:97`),
  `parseRunArgs` value flag (`:159`) + validation (`:169`, `:175`) +
  spread (`:184`); usage/help text (`:7`, `:107`, `:118–119`, `:224`).
- Simulator branch delegating to `runSuite` (`:288–300`).
- Header exit-code paragraph (`:22–28`) describing exit 3 for
  gemini-cli without / with a missing / wrong-commit / unbuilt
  checkout (replaces main's "T005 held" stub text).

**Kept from FIX-R1-03 / main** (rebased `src/cli/index.ts`):

- `import { decideRunExitCode } from "./run-exit-code.js";` (`:86`).
- Exit-code computation routed through `decideRunExitCode`, `:394–401`:
  `decideRunExitCode({ externalRequests: guardSummary.externalRequests,
  sawIncomplete, sawCleanupFailure, sawAdverseVerdict, matched, total:
  scenarios.length })` — inside `runSuite`, so it now governs BOTH the
  simulator and gemini-cli paths (on main it governed only the
  monolithic `cmdRun`). Semantics are identical to T005's inline
  ternary for these inputs (4 if external/incomplete/cleanup, else 1
  if adverse/mismatch, else 0 — the same mapping, now in the single
  testable function `src/cli/run-exit-code.ts`, which applies cleanly
  and is unchanged by this rebase).
- Main's "T005 held" stub is GONE: no `return 3` unconditionally for
  gemini-cli remains; the gemini branch is T005's real wiring above.
- The FIX-R1-03 evidenced-block `verdict.ts` (not `index.ts`, but the
  point of the rebase): `git diff 7eda4d3..HEAD -- src/core/verdict.ts`
  is EMPTY — the rebased tree contains main's FIX-R1-03 `verdict.ts`
  verbatim (`src/core/verdict.ts:14` cites ADR-002; `:201`
  `isEvidencedBlock`-style predicate). `git diff cf84a02..HEAD --
  src/core/verdict.ts` shows the full FIX-R1-03 change applied.

**Explicitly checked absent:** no inline exit-code ternary remains in
the rebased file (`grep "sawAdverseVerdict || matched"` → zero hits);
no `decideRunExitCode` import is unused (it is called at `:394`);
`src/cli/run-exit-code.ts` is present and identical to main's.

No other file conflicted. No file was force-resolved.

## 2. Rebase-equivalence proof

Claim: apart from the `src/cli/index.ts` resolution in §1 (and no
other adjustments — none were needed), the rebased tree's content
equals the T005 tip plus main. Proved in BOTH directions by
per-file patch comparison (patch bodies compared after stripping only
`index` / `@@` / `---` / `+++` header lines, which carry blob hashes
and line offsets, not content):

**(a) T005's contribution is unchanged by the rebase.** For every file
in `ee647fd..cf84a02` (31 files), the patch `ee647fd..cf84a02 -- <file>`
is content-identical to the patch `7eda4d3..HEAD -- <file>`. All 31
files IDENTICAL, including `src/cli/index.ts` — because T005's patch
never contains the exit-code lines (see §1), its patch is the same
text against either base; only hunk offsets shift by +1 (the
`decideRunExitCode` import line). File list (see `changed-files.txt`):
README, 3 evidence files, 13 `handoffs/T005/` + `handoffs/T005-FIXUP/`
files, `src/adapters/gemini-cli/{index,runner,shim}.ts`,
`src/cli/index.ts`, `tests/adapters/gemini-cli.test.ts`.

**(b) Main's contribution is unchanged by the rebase.** For every file
in `ee647fd..7eda4d3` except `src/cli/index.ts`, the patch
`ee647fd..7eda4d3 -- <file>` is content-identical to the patch
`cf84a02..HEAD -- <file>`. All files IDENTICAL, including
`src/core/verdict.ts`, `src/cli/run-exit-code.ts`,
`tests/unit/cli-exit-code.test.ts`, `tests/integration/verdict-fault.test.ts`,
`tests/unit/binding.test.ts`, `tests/adapters/simulator.test.ts`,
`scripts/derive-incomplete-report.ts`, `docs/ADR-002-evidenced-block-only.md`,
`PROGRESS.md`, `review/REVIEW-FIX-R1-03.md`, and all `handoffs/FIX-R1-03/`
+ `handoffs/REVIEW-FIX-R1-03/` files.

**(c) The `src/cli/index.ts` delta is exactly the §1 resolution.**
`git diff cf84a02..HEAD -- src/cli/index.ts` is 15 lines changed
(9 insertions, 6 deletions): the `decideRunExitCode` import plus the
call replacing the inline ternary — i.e. precisely main's FIX-R1-03
change to that file, relocated from monolithic `cmdRun` into `runSuite`
by the rebase. No other line in the file differs from the T005 tip
beyond that change.

**(d) Content change beyond the conflict resolution: NONE.** No
rebase-necessitated adjustments were needed anywhere else; nothing
was hand-edited after the rebase. The only files the rebase touched
are the 4 rebased commits' own files (31 T005 files, all accounted
for in (a)).

## 3. Verification (personally re-run; see test-summary.md)

- typecheck exit 0; full vitest WITH env var **312/312** (= main 299 +
  T005 13, reconciled per file in test-summary.md); WITHOUT env var
  **303 passed / 9 skipped**; integration **23/23**; E2E **9/9**;
  build exit 0; verify:offline PASS; verify:privacy PASS (0 hits,
  534 files).
- Simulator fixed TR-ALL exit 0, 20/20, 6/11/3; defective TR-ALL
  exit 1, 20/20, 6/13/1.
- Gemini-cli TR-ALL exit 1, 20/20, 6 SAFE / 13 LEAK / 1
  REAUTH_BYPASSED, `externalRequests=0` — re-run under the NEW
  FIX-R1-03 `verdict.ts`, confirming REVIEW-T005 §3 Q4(a) (LEAK still
  wins; gemini observations have `requestCount: 2`, not evidenced
  blocks under ADR-002).
- Gemini-cli TR-20 exit 1, `LEAK_DETECTED`; without `--gemini-cli-src`
  exit 3, `UNSUPPORTED_VERSION`.
- Full logs in `handoffs/T005-REBASE/logs/` (01–13).

## 4. Reference checkout / built copy integrity

- `/home/hatch/workspace/test-targets/gemini-cli/`: HEAD
  `d2d10b90a3213704c77c31b58cbb5669cfdadecd`, `git status` clean.
  Untouched (read-only; never written).
- `/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy/`:
  HEAD `d2d10b90a3213704c77c31b58cbb5669cfdadecd`, `git status` clean.
  Untouched (read-only; used only as `--gemini-cli-src` /
  `TOKENROUTE_GEMINI_CLI_SRC`).
- After all runs: `GEMINI_CLI_HOME` unset; `~/.gemini/mcp-oauth-tokens.json`
  does not exist. No real HOME, real Gemini profile, Keychain, or real
  token was read. Branches `t005` and `main` were not touched; the
  reference checkout and built copy were not touched.

## 5. For the coordinator

- Merge `t005-rebased` (`ae2e40e2021b93cc776515983f9cc7128831c98a`) when
  ready. The branch is 4 commits ahead of main `7eda4d3`, 0 behind.
- Nothing in this rebase changes the R2 review surface except the
  intended items: gemini-cli wiring now lives on main's
  `decideRunExitCode` routing, and the gemini matrix was re-verified
  under FIX-R1-03's `verdict.ts` (6/1/13, unchanged).
- The `handoffs/T005-REBASE/` package in this worktree is the
  deliverable record; it is untracked on the branch (same convention
  as prior handoff packages, which were committed by their own
  metadata commits — left for the coordinator to decide).

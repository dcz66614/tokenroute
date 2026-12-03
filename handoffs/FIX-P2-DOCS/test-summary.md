# P038 FIX-P2-DOCS — Test summary

**No test run was performed, and none is required: this change is docs-only (README.md + PROGRESS.md). No `.ts`, script, or test file changed, and `release/` was not touched.**

## How the numbers written were verified instead (read-the-source, per claim)

| Claim written | Source read | Verification |
|---|---|---|
| T009 findings all closed; re-review P0 0 / P1 0 | `review/RE-REVIEW.md` §1 + header | "P0 0 / P1 0; F-01–F-10 除 F-06 外全部已关闭；新发现 P2 × 4（N-01…N-04，均不阻断）。T010 可进。" |
| F-06 closed at the T010 freeze by omitting `adapter.commit` | `handoffs/T010/handoff.md` §3; `release/manifest.json` `known_limitations` | "F-06 以省略字段关闭"; manifest: "F-06 resolved by omission: the simulator adapter no longer reports adapter.commit." |
| FIX-R1-03 review's single blocking P1 (ADR-002) closed by fix-up, fix merged | `review/REVIEW-FIX-R1-03.md` §5 (P1-1) + `docs/ADR-002-evidenced-block-only.md` present in tree + PROGRESS merge record | Review verdict CHANGES REQUIRED on P1-1 only (no P0; P2-1/2/3 non-blocking); ADR-002 exists at `docs/ADR-002-evidenced-block-only.md`; merge commit `61f5a1a` is an ancestor of this base (verified by `git merge-base --is-ancestor`). |
| T005 review P0 0 / P1 0 / P2 2; re-review PASS, both P2s fixed | `review/REVIEW-T005.md` (Verdict: CHANGES REQUIRED — P0 0, P1 0, P2 2) + `handoffs/REVIEW-T005-FIXUP/re-review.md` (Verdict: PASS; §1 P2-1 + §2 P2-2 verified from disk) | Read directly, not copied from handoff summaries. |
| Exit 1 covers LEAK_DETECTED / FALSE_REAUTH / REAUTH_BYPASSED | `src/cli/run-exit-code.ts` header comment + `src/cli/index.ts:16,114,336,354-355,398` | `sawAdverseVerdict` set when verdict is LEAK_DETECTED, FALSE_REAUTH, or REAUTH_BYPASSED; `decideRunExitCode` returns 1. Exit 0 only on clean pass; exit 3 UNSUPPORTED_VERSION; exit 4 incomplete/fault — all match the README table's other rows (unchanged). |
| Vitest 312/312 (303 pass + 9 skip without checkout); per-file split | `handoffs/T005-REBASE/test-summary.md` | "312 = main's 299 + T005's 13 gemini tests, exactly." Per-file: binding 105, resource-uri 35, report 25, loopback 10, verdict-fault 13, cli-exit-code 7, simulator 103, gemini-cli 13, smoke 1 (= 312). "Without the env var: 303 passed / 9 skipped." Also confirms no src/tests change between rebase `6f1e64f` and this base `c85bcd2` (`git diff --name-only` grep empty), so the count stands at this base. |
| Integration 23/23 (was 10) | `handoffs/T005-REBASE/test-summary.md` + `review/REVIEW-FIX-R1-03.md` §1 | 23/23 = loopback 10 + verdict-fault 13 (new in FIX-R1-03). |
| S2 met at CODE_PATH_INTEGRATION; no longer Simulator-only; T005 merged | `review/REVIEW-T005.md` §1 (matrix 20/20, 6/1/13, exit 1) + `handoffs/T005-REBASE/test-summary.md` (gemini matrix re-run under new verdict.ts, still 6/1/13) + main log `4e0d5a6` ("T005 merged to main (P1-R1-02 closed pending R2)") + `src/adapters/gemini-cli/` present in tree | T005 code present via rebase `6f1e64f` (ancestor of base, verified). |
| `test:adapter` 116 (103 without) unchanged | Same rebase summary (simulator 103 + gemini-cli 13) | Left as-is in README. |

## Deliberately NOT re-run

- `npm test` / typecheck / build / E2E / verify gates: no code changed, so no regression is possible from this diff; the task states no test run is required. The counts above come from the rebase + review records that personally re-ran the suite at this exact tree (rebase `6f1e64f` → base `c85bcd2` is review-docs-only, verified by diff).
- No FULL_CLI_E2E claim is made anywhere in this change.

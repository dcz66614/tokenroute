# P038-T005 REBASE — Task Card

- Agent: rebase agent (mechanical rebase + conflict resolution + verification).
- Worktree: `/home/hatch/workspace/projects/P038-tokenroute-t005-rebased`
- Branch: `t005-rebased` (new; created from the T005 tip, rebased onto current main).
- Input (T005 tip, branch `t005`): `cf84a025088ec0d00fa81b03b33122f63da33577`
- Rebase target (current main): `7eda4d3f81812705735a19439b4bebd799829a82`
- Output (rebased HEAD): `ae2e40e2021b93cc776515983f9cc7128831c98a`
- Date: 2026-12-03 ~21:15–21:20 GMT. Node v24.22.1, npm 10.9.4.
- Guidance read first: REVIEW-T005 §3 Q4 and REVIEW-T005-FIXUP re-review.md.
- Do NOT merge to main (coordinator merges). No scope-change ADR written.
- No `FULL_CLI_E2E` claim made or verified (only the pre-existing enum
  value and explicit denials occur in the tree).

## What was done

1. Created worktree + branch `t005-rebased` from `cf84a02`.
2. `git rebase 7eda4d3` — completed with NO git-level conflict. The
   expected `src/cli/index.ts` overlap resolved itself in the rebase:
   T005's diff moved the run loop into `runSuite` without touching the
   exit-code computation lines (they were context-free, outside every
   hunk), so replaying onto main — which already carries FIX-R1-03's
   `decideRunExitCode` call at that spot — kept the call. The result
   was verified from disk (see handoff.md §1), not trusted from the
   rebase tool's word.
3. Proved rebase equivalence in both directions (see handoff.md §2).
4. Personally re-ran the full acceptance set + all four matrices
   (see test-summary.md). All exit codes as expected.
5. Verified the reference checkout and the built gemini copy are
   unmodified (see handoff.md §4).

## Result

Rebased branch `t005-rebased` at `ae2e40e2021b93cc776515983f9cc7128831c98a`
is ready for the coordinator to merge. No content change beyond the
conflict resolution (see handoff.md §1–§2).

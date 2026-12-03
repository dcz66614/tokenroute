# P038 FIX-P2-DOCS — Handoff (builder C, doc fixes)

- **Branch:** `fix-p2-docs`, worktree `/home/hatch/workspace/projects/P038-tokenroute-fix-p2-docs`
- **Input commit (main):** `c85bcd2538afa52eb8857e02a8398cb2f6efeed7`
- **Output commit (doc changes):** `d1fbd4c3a06f1f28bbc5faadb28f1a91ad590d7a`
- **Handoff-metadata commit:** this package (`handoffs/FIX-P2-DOCS/`), separate commit per the T001 pattern — see `output-commit.txt` in the metadata commit for its hash (the doc commit above is `d1fbd4c`).
- **Date:** 2026-12-03 ~21:30 GMT. **Do NOT merge** — coordinator merges after review.

## 1. What changed (2 files, docs only)

| File | Change |
|---|---|
| `README.md` | (a) Status header: T005 "built on this branch" → "built and merged"; "Simulator-only lab" → lab including the merged Gemini adapter. (b) Test counts 289 → **312** with corrected per-file split (binding 105, resource-uri 35, report 25, loopback 10, verdict-fault 13, cli-exit-code 7, simulator 103, gemini-cli 13, smoke 1; 303 pass + 9 skip without checkout). (c) `test:integration` 10 → **23** tests. (d) Exit-1 table row: added **`REAUTH_BYPASSED`** to `LEAK_DETECTED` / `FALSE_REAUTH`. (e) Review-findings line: "Open review findings (T009, P1 × 2 / P2 × 8)" replaced with the actual outcomes (T009 all closed per re-review P0 0 / P1 0; FIX-R1-03 P1 closed by ADR-002 fix-up + merged; T005 P0 0 / P1 0 / P2 2, re-review PASS). (f) Evidence line: T009 "findings P0 0 / P1 2 / P2 8" annotated "(all closed per `review/RE-REVIEW.md`; F-06 closed at the T010 freeze)". |
| `PROGRESS.md` | (a) "当前状态" header re-dated to 2026-12-03 ~21:20 (T005 merged; FIX-R1 P2 batch in progress). (b) "下一个任务" no longer "终审（GPT R1）" — R1 already ruled FAIL; next is re-freeze + REVIEW_INDEX regeneration + Drive + R2 draft; `release/` noted as an expired snapshot that must not be hand-edited. (c) Gemini-checkout paragraph: "待主聊决定" resolved (Sam's 2026-12-03 18:33 self-decide authorisation; T005 executed the real code path, reviewed, merged; no real HOME/profile/Keychain/token touched). (d) Task-table T005 row: "暂缓" → merged, with review outcome + re-run counts. (e) T010 table row: trailing "S2 未达成…T005 仍暂缓" replaced with a post-freeze note (frozen package still Simulator-only; current main is not). (f) Two "T005 构建者仍在跑" lines → completed-and-merged pointer. (g) "待办" + "FIX-R1 待主聊接手" bullets updated: (1)(2) done, (3) P2 batch in progress (this branch), (4) re-freeze etc. pending. (h) New section "FIX-R1 Phase 2 状态（2026-12-03 ~21:20）" recording the T005 review, fix-up + re-review PASS, rebase + merge, FIX-R1-03 P1-1 closure, P2 batch dispatch, and the frozen-package state. |

Historical bullets (T009 conclusion "P1 × 2 阻断，不可进 T010", FIX-P2/FIX-F01 records, the T005 dispatch-failure record) were left intact — they are accurate records of events at the time, not current-state claims.

## 2. Sources for every number/claim written (all read from disk, not copied from summaries)

- T009 closure / re-review P0 0 / P1 0: `review/RE-REVIEW.md` ("P0 0 / P1 0; F-01–F-10 除 F-06 外全部已关闭；新发现 P2 × 4（N-01…N-04，均不阻断）。T010 可进。").
- F-06 closed by omission at T010: `handoffs/T010/handoff.md` §3 + `release/manifest.json` `known_limitations` ("F-06 resolved by omission").
- FIX-R1-03 review P1-1 (ADR-002), CHANGES REQUIRED, no P0: `review/REVIEW-FIX-R1-03.md` §5; closure: `docs/ADR-002-evidenced-block-only.md` present in tree; merge `61f5a1a` verified as an ancestor of this base (`git merge-base --is-ancestor`).
- T005 review P0 0 / P1 0 / P2 2: `review/REVIEW-T005.md` (Verdict: CHANGES REQUIRED; P2-1 concurrency sentence, P2-2 hardcoded test path).
- T005 re-review PASS, both P2s fixed: `handoffs/REVIEW-T005-FIXUP/re-review.md` (Verdict: PASS; §1 + §2 verified from disk).
- Exit-1 verdict set: `src/cli/run-exit-code.ts` header comment (1 = LEAK_DETECTED / FALSE_REAUTH / REAUTH_BYPASSED or mismatch) + `src/cli/index.ts:16,114,354-355`.
- Vitest 312 + per-file split + 303/9 without checkout: `handoffs/T005-REBASE/test-summary.md` ("312 = main's 299 + T005's 13 gemini tests, exactly"; full per-file table; "Without the env var: 303 passed / 9 skipped"). No src/tests change between rebase `6f1e64f` and this base `c85bcd2` (diff grep empty), so the count stands at this base.
- Integration 23/23: same rebase summary + `review/REVIEW-FIX-R1-03.md` §1 (23/23 = loopback 10 + verdict-fault 13).
- T005 merged / S2 met at CODE_PATH_INTEGRATION: `src/adapters/gemini-cli/` present; rebase `6f1e64f` ancestor of base; main HEAD `4e0d5a6` coordinator record ("T005 merged to main (P1-R1-02 closed pending R2)"). Note: `4e0d5a6` is one commit ahead of this branch's base `c85bcd2` (a coordinator-record commit only, no code); the T005 code itself is already in `c85bcd2` via the rebase.

## 3. Verification performed

- `git diff --stat`: only `README.md` + `PROGRESS.md` (27 insertions / 18 deletions across both; README 18 lines changed, PROGRESS 27).
- `git diff release/`: empty — frozen R1 package byte-identical.
- `git diff --name-only`: `README.md`, `PROGRESS.md` only — no `.ts`, no scripts, no `release/`, no `review/`.
- Post-edit grep for stale phrases (`暂缓|仍在跑|待主聊接手|下一个任务：**终审`): zero matches.
- Other non-frozen metadata docs checked and clean (no stale-state wording): `docs/SECURITY_BOUNDARY.md` (N-02 fix already in place: TR-15 `REAUTH_BYPASSED`, E2E 9/9), `docs/ADR-001*`, `docs/ADR-002*`, `SECURITY.md`, `THIRD_PARTY_NOTICES.md`, `evidence/screenshots/README.md`, `evidence/oracle/README.md`.
- No test run (none required — docs only). No FULL_CLI_E2E claim. No real HOME / Gemini profile / Keychain / tokens read.

## 4. Notes for the coordinator / reviewer

- **Line-number drift:** the dispatch's `README.md:83` / `:72` are the line numbers in the **frozen** README inside `release/source.zip`; the live README's equivalents are `:97` / `:86`. The live lines were fixed; the frozen copies are itemised in §5.
- **Base vs main HEAD:** this branch was cut from main `c85bcd2` exactly as dispatched. Main has since moved one commit to `4e0d5a6` (coordinator record only: "T005 merged to main; P2 batch dispatched"). No rebase needed — the record commit touches neither file changed here — but the coordinator may fast-forward the base pointer if desired.
- **Sibling P2 branches:** `fix-p2-privacy` and `fix-p2-cleanup` exist in parallel (per main `4e0d5a6`); this branch touches neither of their areas (privacy scan scope, cleanup regression test). Expected merge conflicts: none with them (disjoint files); possible PROGRESS.md overlap if siblings also append status lines — resolve by keeping both.
- **REVIEW-FIX-R1-03 P2-2** (test helper mirrors `cmdRun`) was explicitly NOT done by the FIX-R1-03 fix-up; nothing in this branch changes that. The README review-findings line therefore says only that the review's *blocking P1* was closed, not that all its P2s were.
- The new PROGRESS "Phase 2" section cites the rebase base as `7eda4d3` (from `handoffs/T005-REBASE/test-summary.md`), correcting the dispatch-time expectation `5975f5d` in the old "待主聊接手" bullet.

## 5. Frozen-file wording list — for the re-freeze step (DO NOT hand-edit; regenerate the package)

These were found by extracting `release/source.zip` read-only to /tmp and by reading the live `release/manifest.json` + `release/RELEASE_NOTES.md`. All are fixed automatically when the package is regenerated from current main; they are listed here so the re-freeze step can confirm each is gone in the new package.

### A. Inside `release/source.zip` (`tokenroute/` prefix, frozen at `c508861`)

1. `tokenroute/README.md:7` — "This build implements the Simulator-only lab end to end" — S2 is now met at `CODE_PATH_INTEGRATION` (T005 merged); the build is no longer Simulator-only.
2. `tokenroute/README.md:17` — "**276 vitest tests pass** (binding 102, resource-uri 35, report 25, loopback 10, simulator 103, smoke 1)" — now **312** (binding 105; plus verdict-fault 13, cli-exit-code 7).
3. `tokenroute/README.md:28` — "the S2 gate … is **not met**, and this build is **Simulator-only — it is not a complete MVP**" — S2 now met (see §2).
4. `tokenroute/README.md:44` — "`npm test` … 276 tests" — now 312.
5. `tokenroute/README.md:72` — exit-1 row omits `REAUTH_BYPASSED` (the dispatch's `README:72` item, in the frozen copy).
6. `tokenroute/README.md:79` — "Simulator-only (see above): no Gemini CLI adapter, S2 not met, not a complete MVP" — the adapter now exists and is merged.
7. `tokenroute/README.md:83` — "Open review findings (T009, P1 × 2 / P2 × 8)" — all closed (the dispatch's `README:83` item, in the frozen copy).
8. `tokenroute/README.md:89` — "findings P0 0 / P1 2 / P2 8" with no closure note — the live README now annotates the closure.
9. `tokenroute/PROGRESS.md:22` — "下一个任务：**T010 冻结、证据包与发布候选**（已派出…）。**T005 仍暂缓**" — T010 is done; T005 is merged.
10. `tokenroute/PROGRESS.md:27` — Gemini checkout paragraph: "**待主聊决定**…T005 按计划执行真实代码路径前由主聊定夺" — decided (Sam 2026-12-03 18:33 self-decide) and executed.
11. `tokenroute/PROGRESS.md:40` — task-table row T005: "暂缓（等主聊定夺 Gemini checkout 记录方式）" — now merged.
12. `tokenroute/PROGRESS.md:49` — task-table row T010: "进行中（已派工，独立 worktree）" — T010 completed (freeze `c508861`).
13. `tokenroute/docs/` — contains ADR-001 only; **ADR-002 is missing** (added post-freeze by the FIX-R1-03 fix-up). Regeneration adds it.
14. `tokenroute/review/` — contains `REVIEW_INDEX.md` (R1 freeze index, input `d6981d2`, 65 files; **25 hashes stale vs the freeze `c508861`** — R1 P1-R1-01; the re-freeze regenerates it) and lacks the post-freeze `REVIEW-FIX-R1-03.md` and `REVIEW-T005.md`. Regeneration adds/regenerates them.

Checked and NOT an issue in the frozen ZIP: `tokenroute/docs/SECURITY_BOUNDARY.md`, `tokenroute/docs/ADR-001-verdict-destination-identity.md`, `tokenroute/SECURITY.md`, `tokenroute/THIRD_PARTY_NOTICES.md`, `tokenroute/evidence/screenshots/README.md`, `tokenroute/evidence/oracle/README.md` — all byte-identical to the live files (verified by `diff`).

### B. Live `release/` files (frozen R1 package, outside the ZIP)

15. `release/manifest.json` — `gemini_adapter.status: "MISSING_NOT_BUILT"` + evidence "T005 held pending decision…"; `known_limitations[0]`: "S2_NOT_MET_SIMULATOR_ONLY: this is a Simulator-only release candidate, NOT a complete MVP. The Gemini CLI reference adapter (T005) does not exist…"; `test_counts.vitest.passed/total: 276/276` (now 312); `verify_privacy: "0 hits in 417 files"` (file count has since grown). Regenerate at re-freeze.
16. `release/RELEASE_NOTES.md` — "## S2 NOT MET — this is a Simulator-only release candidate, NOT a complete MVP"; "Gemini CLI, TR-20 — exit 3, `UNSUPPORTED_VERSION`"; test counts 276/276, integration 10/10 (now 312 / 23/23); scope line lists only "T001–T008 construction, T009 independent review, FIX-F01 and FIX-P2 repairs…" (omits FIX-R1-03 + T005). Regenerate at re-freeze.
17. `release/SHA256SUMS` — hashes only, no wording issue; regenerated with the new package as a matter of course.

### C. Frozen review files (live `review/`, not edited per the hard boundary)

18. `review/REVIEW_INDEX.md` — the R1 freeze index (input `d6981d2`, 65 files); 25 hashes stale vs freeze `c508861` (R1 P1-R1-01). The re-freeze regenerates it; do not hand-edit. (`REVIEW_PACK_01/02/03.md` and `RE-REVIEW.md` are historical records of the T009 review + re-review and need no change.)

## 6. Residual risks / open questions

- None in scope. One judgement call to flag: the README review-findings line now names three review outcomes in one sentence; if the coordinator prefers the original "does not re-list them, so it cannot go stale" policy, the sentence can be shortened at merge time — but the numbers it now states are verified, so it cannot go stale in the way the old line did.
- The live `PROGRESS.md` still contains historically-accurate pre-freeze statements (e.g. the T009 bullet's "P1 × 2 阻断，不可进 T010" and "Gemini 适配器不存在，S2 未达成"). These describe the state at the time of the event and were deliberately left untouched; a reader unfamiliar with the file's append-only convention could misread them as current, but the header, the T010 row, and the new Phase 2 section all state the current position.

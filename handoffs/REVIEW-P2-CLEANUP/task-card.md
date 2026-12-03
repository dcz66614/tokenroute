# REVIEW-P2-CLEANUP — Task Card

- **Project:** P038 TokenRoute
- **Review of:** FIX-P2-CLEANUP — R1 P2-R1-03 regression test
  (test-only; one new file,
  `tests/integration/cleanup-failure.test.ts`, 3 tests, 386 lines).
- **Input commit (builder tip):**
  `8ef4cd939a9228d843a76b8d6fa1a604bbb40f02` (branch
  `fix-p2-cleanup`; code commit `f4e0c3b`, metadata `8ef4cd9`;
  base main `c85bcd2`).
- **Review branch:** `review-p2-cleanup`, worktree
  `/home/hatch/workspace/projects/P038-tokenroute-review-p2-cleanup`.
- **Review commit:** `65c34097f94a4a4ee702a5b2520f17957ee56e78`
  (`review/REVIEW-P2-CLEANUP.md`).
- **Verdict: PASS — merge-ready.**
- **R1 text (verbatim):** "清理失败路径缺少回归测试。项目书 §15
  和计划书 §8.2 都要求测试临时 profile 清理成功和失败两种路径。
  当前测试验证了正常清理、外部目录拒绝、缺少 marker 拒绝，但没
  有真正模拟文件删除失败，并验证最终报告为 INCOMPLETE、CLI exit
  4。代码已有失败处理逻辑，因此目前作为测试证据缺口，而不是已
  证实的清理绕过漏洞。"
- **Scope of review:** diff scope from disk; independent re-runs
  (typecheck, isolated 3/3, full 315/315, fail-first mutation with
  byte-identical restore); genuineness of the bind-mount failure
  simulation; adjudication of the INCOMPLETE reading (run-level
  report status vs per-row verdict); verification of the new
  `clean` exit-2 finding.
- **Key rulings (see `review/REVIEW-P2-CLEANUP.md` §4–§5):**
  - INCOMPLETE reading: the builder's run-level reading is
    faithful to R1, PROJECT_BOOK §13.7 / §11 / §15, and plan §8.2.
    No per-row INCOMPLETE verdict is required; demanding one would
    be a production design change, not a test fix.
  - `clean` exit-2 finding: CONFIRMED real (code + builder log 05
    + reviewer's independent live reproduction, log 05 in this
    package). Out of scope, not a blocker for this item; disclosed
    known issue for the R2 draft; recommended P1 follow-up dispatch
    (fix the `clean` mapping + a `clean`-path regression test).
  - The `run` path (the R1 item) is unaffected: any
    `clearCredential` throw → `cleanupOk: false` → report
    INCOMPLETE → exit 4, proven by the new tests.
- **Acceptance (all in the review worktree, exit codes in
  `exit-codes.txt`):** typecheck 0; new file in isolation 3/3;
  fail-first mutation 1 failed / 2 passed (exit 1), file restored
  byte-identical (SHA-256 `e60c7863…`), re-run green 3/3; full
  vitest 315/315 (10 files), with
  `TOKENROUTE_GEMINI_CLI_SRC=/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy`.
- **Reviewer rules honoured:** no edits to `src/`, `tests/`, or
  builder files (the only test-file write was the temporary
  fail-first mutation, restored byte-identical and SHA-verified);
  no FULL_CLI_E2E claimed; real HOME / Gemini profile / Keychain /
  real tokens never touched; no mounts leaked
  (`mount | grep tokenroute` empty after every run), no leftover
  profiles (`.tokenroute/tmp/` empty).

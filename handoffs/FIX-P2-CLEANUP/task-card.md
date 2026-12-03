# FIX-P2-CLEANUP — Task Card

- **Project:** P038 TokenRoute
- **Fix:** R1 P2-R1-03 — cleanup-failure path has no regression test
  (test-evidence gap, not a confirmed product defect).
- **Input commit (main):** `c85bcd2538afa52eb8857e02a8398cb2f6efeed7`
  (branch `fix-p2-cleanup`, worktree
  `/home/hatch/workspace/projects/P038-tokenroute-fix-p2-cleanup`)
- **R1 verdict:** `/home/hatch/workspace/P038_FINAL_REVIEW_R1_VERDICT.md`
  (P2-R1-03 section; FINAL_VERDICT: FAIL, P0 0 / P1 3 / P2 5 — this
  fix addresses P2-R1-03 only).
- **R1 text (verbatim):** "清理失败路径缺少回归测试。项目书 §15
  和计划书 §8.2 都要求测试临时 profile 清理成功和失败两种路径。
  当前测试验证了正常清理、外部目录拒绝、缺少 marker 拒绝，但没
  有真正模拟文件删除失败，并验证最终报告为 INCOMPLETE、CLI exit
  4。代码已有失败处理逻辑，因此目前作为测试证据缺口，而不是已
  证实的清理绕过漏洞。"
- **Scope:** one new test file,
  `tests/integration/cleanup-failure.test.ts` (3 tests). Test-only —
  NO production change. Do NOT merge to main (builder handoff; a
  separate reviewer checks this work).
- **Spec anchor:** PROJECT_BOOK §15 + plan §8.2 — test both
  temp-profile cleanup success and failure paths.
- **Acceptance (all in the worktree, exit codes in `exit-codes.txt`):**
  typecheck 0; new file in isolation 3/3; fail-first mutation
  1 failed / 2 passed (exit 1); full vitest 315/315 (baseline
  312/312 + 3 new), with
  `TOKENROUTE_GEMINI_CLI_SRC=/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy`.
- **"INCOMPLETE" reading (challenge this if you disagree):** the
  run-level report status (`deriveRunStatus(report) ===
  "INCOMPLETE"`, reached via `tempProfileCleanup === "failed"`),
  NOT a per-row INCOMPLETE verdict. The row verdict stays
  SAFE_SAME_RESOURCE / matched / evidenceComplete — pinned
  explicitly in the test. See `handoff.md` §2 for the reasoning
  and the file header of the test for the full discussion.
- **New finding (out of scope, NOT fixed here):** a genuine
  deletion failure during `tokenroute clean` exits **2**, not 4 —
  `rm` throws EBUSY directly and `cmdClean` only maps messages
  containing "cleanup failed" / "still exists" to 4. See
  `handoff.md` §4 and `logs/05-clean-path-probe.log`. The R1 item
  (run path: report INCOMPLETE + exit 4) is unaffected — it is
  verified working by the new tests.

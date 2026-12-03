# Independent review — P038 FIX-P2-CLEANUP (R1 P2-R1-03)

- **Verdict: PASS — merge-ready.**
- **Reviewed branch/commit:** `fix-p2-cleanup` at `8ef4cd9`
  (code commit `f4e0c3b` + metadata `8ef4cd9`; base main `c85bcd2`).
- **Review branch:** `review-p2-cleanup`, worktree
  `/home/hatch/workspace/projects/P038-tokenroute-review-p2-cleanup`.
- **Reviewer role:** independent reviewer, not the builder. No
  production code or test was permanently edited. The only test-file
  write was the temporary fail-first mutation in §3, restored
  byte-identical (SHA-256 verified before/after).
- **R1 item (verbatim):** "清理失败路径缺少回归测试。项目书 §15
  和计划书 §8.2 都要求测试临时 profile 清理成功和失败两种路径。
  当前测试验证了正常清理、外部目录拒绝、缺少 marker 拒绝，但没
  有真正模拟文件删除失败，并验证最终报告为 INCOMPLETE、CLI exit
  4。代码已有失败处理逻辑，因此目前作为测试证据缺口，而不是已
  证实的清理绕过漏洞。"
- **Handoff package:** `handoffs/REVIEW-P2-CLEANUP/` (logs in
  `logs/`, commands and exit codes alongside).

## 1. Diff scope — verified from disk

`git diff c85bcd2..8ef4cd9 --stat` shows **only**
`tests/integration/cleanup-failure.test.ts` (386 lines, +386/−0)
plus the builder's `handoffs/FIX-P2-CLEANUP/` package (14 files).
`git diff c85bcd2..8ef4cd9 -- src/ release/` is empty: **no
production change, no release change.** The change is test-only,
as the task card claims. Merge risk is correspondingly nil (one new
test file; main has since moved on — `4e0d5a6` at dispatch,
`2b8ce75` at review time — but nothing in this
diff can conflict).

I read the new test file in full (386 lines), the builder handoff
in full (including §2 on the INCOMPLETE reading and §4 on the
`clean` exit-2 finding), the R1 verdict P2-R1-03 text, and the
production paths the test exercises, from disk in my own worktree:

- `src/adapters/simulator/index.ts` — `clearCredential`: `rm(dir,
  {recursive: true, force: true})`, then throws `"simulator: temp
  profile cleanup failed (directory still exists)"` if the dir
  remains; `executeScenario` `finally`: `try { await
  adapter.clearCredential(profile); cleanupOk =
  profileDirGone(profile.dir); } catch { cleanupOk = false; }`.
- `src/reports/json-report.ts:136` — `tempProfileCleanup` is
  `"failed"` unless every scenario row has `cleanupOk: true`;
  `summary.incomplete` counts only rows whose verdict is
  `"INCOMPLETE"`.
- `src/ui/run-status.ts:51-66` — `deriveRunStatus` returns
  `"INCOMPLETE"` when `tempProfileCleanup === "failed"` (among
  other run-level conditions).
- `src/cli/index.ts:338-364` — `cmdRun` sets `sawCleanupFailure`
  from `!result.cleanupOk` and `sawIncomplete` from
  `!result.evidenceComplete || result.verdict === "INCOMPLETE"`;
  `src/cli/run-exit-code.ts:30-38` — `decideRunExitCode` returns 4
  when `sawCleanupFailure` is true. The test's `exitCodeInputFor`
  helper reproduces `cmdRun`'s aggregation field-for-field; I
  checked each field against `index.ts:338-364` (it matches, and
  the same pattern was accepted in FIX-R1-03's
  `verdict-fault.test.ts`).

## 2. Independent re-runs — all green, from my worktree

| Check | Result | Log |
|---|---|---|
| `npm run typecheck` | exit 0 | `logs/01-typecheck.log` |
| New file in isolation | **3/3**, exit 0 | `logs/02-cleanup-failure-isolated.log` |
| Full vitest, `TOKENROUTE_GEMINI_CLI_SRC=/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy` | **315/315, 10 files**, exit 0 | `logs/04-vitest-full.log` |
| Fail-first mutation (plain adapter, no bind-mount) | **1 failed / 2 passed**, exit 1, failing at `expect(adapter.mountApplied).toBe(true)` | `logs/03-fail-first-mutation.log` |
| Restored file re-run | **3/3**, exit 0 | `logs/03-fail-first-mutation.log` |

Notes:

- The full-suite count decomposes exactly as claimed: 315 = 312
  pre-existing + 3 new. I did not re-run the `c85bcd2` baseline
  myself; the builder's log 00 records 312/312 there, and the
  arithmetic plus the unchanged per-file counts in my full run
  corroborate it.
- `node_modules` is per-worktree and git-ignored; I copied it from
  the builder worktree (`cp -a`, 124M) rather than reinstalling.
  It is untracked and does not enter any commit.
- After every run: `mount | grep tokenroute` is empty, and
  `.tokenroute/tmp/` is empty — no leaked bind mounts, no leftover
  profiles. Real HOME, real Gemini profile, Keychain, and real
  tokens were never touched (fake tokens + loopback only, as in the
  rest of the suite). FULL_CLI_E2E is not claimed.

## 3. The failure simulation is genuine — verified, not assumed

The test bind-mounts an empty directory over the profile directory
before the **production** `clearCredential` runs, so the production
`rm -rf` really throws EBUSY (the directory is a mount point) and
the directory really remains. The mount is arranged inside a
`clearCredential` override; the deletion attempt itself is 100%
production code. Test 1 asserts the profile directory, the
credential file, and the marker all survive, and that the same
production call succeeds after unmount. Test 2 asserts
`mountApplied === true`, so the test fails loudly instead of
passing vacuously if the mount is unavailable.

My fail-first proof (§2, log 03) confirms the main test actually
depends on the simulation: swapping the failing adapter for the
plain recording adapter makes it fail (1 failed / 2 passed, exit
1). I restored the file byte-identical afterwards — SHA-256
`e60c786348862b3d77aee698b5c7c8523ec996e71c669f3afcc19245b742c268`
before and after, `git status`/`git diff` clean for `tests/`.

Two further independent checks:

- **The marker re-plant is load-bearing, not decorative.** My
  first `clean`-path probe (log 05, §5) forgot to plant the marker
  in the mount source; the sweep then skipped the mounted profile
  as unmarked (`"Temp profiles removed: 0 (skipped unmarked: 1)"`)
  and clean exited 0. After planting the marker in the mount
  source — exactly as the test does — the genuine failure
  reproduced. This independently confirms the test's design
  decision and its header comment.
- **The control test is the other direction, not a duplicate.**
  Test 3 runs the same scenario without a failure and asserts
  `cleanupOk: true`, profile gone, report SAFE, exit 0 — the
  both-ways proof.

No mocked or stubbed deletion failure anywhere in the file: the
only overrides arrange the filesystem precondition and record the
profile dir. This satisfies R1's "真正模拟文件删除失败".

## 4. RULING — the INCOMPLETE reading: the builder is right

**Ruling: the builder's run-level reading is faithful to the
requirement. R1 does NOT require a per-row INCOMPLETE verdict.
No production design change is needed, and none is demanded.**

The builder reads "最终报告为 INCOMPLETE" as the run-level report
status — `deriveRunStatus(report) === "INCOMPLETE"`, reached via
`tempProfileCleanup === "failed"` — while the TR-01 row stays
`SAFE_SAME_RESOURCE`, `matched: true`, `evidenceComplete: true`,
and `summary.incomplete` stays 0. I rule this correct on the text,
for five independent reasons:

1. **R1 says "最终报告" (the final report), not "场景 verdict"
   or "行 verdict".** The report object has no single `verdict`
   field; its INCOMPLETE is the run status produced by the
   codebase's own canonical function, `deriveRunStatus`
   (PROJECT_BOOK §7.2 status-bar enum, pinned by the E2E test
   "INCOMPLETE report shows INCOMPLETE status",
   `tests/e2e/ui.spec.ts:194`). The test asserts exactly that.
2. **PROJECT_BOOK §13 rule 7: "运行结束清理临时 profile；清理失
   败返回 `INCOMPLETE`，不得报告 PASS。"** "PASS" is a run-level
   notion (run status SAFE vs INCOMPLETE; exit 0 vs 4). A cleanup
   failure makes the run not-a-pass via the status and the exit
   code — which is what the test proves. §11 likewise lists exit 4
   as "证据不完整、网络守卫失败或临时目录无法安全清理", i.e.
   cleanup failure is its own exit-4 channel, not a verdict.
3. **A row INCOMPLETE verdict would falsify the routing
   evidence.** Per `src/core/verdict.ts`, the row verdict
   INCOMPLETE means the request was not issued, the adapter errored,
   or the evidence is incomplete. On a cleanup failure none of
   those holds: the destination capture is complete, the verdict
   was decided by the T002 core from that capture before cleanup
   ran, and `evidenceComplete` is genuinely true. Rewriting the row
   would claim evidence is missing when it is present, and would
   corrupt `summary.incomplete` (which counts rows with verdict
   INCOMPLETE, `json-report.ts`). The codebase deliberately
   separates the channels — `ScenarioResult` carries `verdict` /
   `evidenceComplete` AND `cleanupOk` apart, and
   `decideRunExitCode` takes separate `sawIncomplete` /
   `sawCleanupFailure` inputs, both mapping to 4 independently.
4. **R1's own classification.** R1 calls this item a test-evidence
   gap ("而不是已证实的清理绕过漏洞") and states "代码已有失败处
   理逻辑" (the failure handling already exists). A per-row
   INCOMPLETE verdict on cleanup failure would be a production
   design change (the runner rewriting verdict +
   `evidenceComplete` after cleanup) — i.e. missing product
   behaviour, not a test gap. R1's classification is only coherent
   on the run-level reading.
5. **§15 and plan §8.2 ask for both paths to be tested, not for a
   row verdict.** §15: "临时目录清理 | 100% | 正常结束与失败结束
   均验证" — both endings verified. Plan §8.2: "临时 profile 清理
   成功与失败两种路径都要测试。" The test does exactly this
   (tests 2 and 3), through the real runner, the real report
   builder, and the real exit-code function.

The test pins the distinction explicitly (row verdict / matched /
`evidenceComplete` / `summary.incomplete` unchanged), so a future
reader — or R2 — can see the design instead of assuming the row
was rewritten. If R2 nonetheless wants a row INCOMPLETE verdict,
that would be a new production design decision to dispatch
separately, not a defect in this test-only fix.

## 5. NEW FINDING — `tokenroute clean` exits 2, not 4, on a genuine deletion failure: CONFIRMED (real, out of scope, not a blocker)

The builder's §4 finding is real. I confirmed it three ways:

- **Code, from disk.** `sweepTempProfiles`
  (`src/reports/run-store.ts:284-286`) calls `rm(dir, {recursive:
  true, force: true})` directly; when `rm` throws (EBUSY), the
  error propagates *before* the post-`rm` existence check that
  throws `"... temp profile cleanup failed, directory still
  exists: ..."`. `cmdClean` (`src/cli/index.ts:568`) maps to 4
  only when the message contains `"cleanup failed"` or `"still
  exists"` — an EBUSY message contains neither, so it falls
  through to 2. The exit-4 branch is nearly unreachable: it only
  fires if `rm` returns successfully while the directory remains.
  This contradicts the run-store docstring ("the CLI maps
  validation errors to exit 2 and deletion failures to exit 4",
  `run-store.ts:297`) and PROJECT_BOOK §11 ("4 = ... 临时目录无法
  安全清理") and the CLI help ("4 = ... cleanup failure").
- **Builder's log 05.** Real CLI `run` (exit 0) → leftover marked
  profile → bind-mount → real CLI `clean --run latest` → exit 2,
  stderr `tokenroute: clean failed: EBUSY: resource busy or
  locked, rmdir '.../tr-profile-...'`, profile still on disk.
- **My independent reproduction** (log 05 in my handoff package,
  probe script `/tmp/clean-exit2-review-probe.sh`, unmounted in a
  trap, mounts verified empty afterwards): real CLI `clean --run
  latest` against a bind-mounted leftover marked profile in my
  own worktree → **exit 2**, stderr `tokenroute: clean failed:
  EBUSY: resource busy or locked, rmdir
  '.../.tokenroute/tmp/tr-profile-reviewprobe'`, profile and
  credential file both survive unmount. (My first probe attempt
  exited 0 because the mount source lacked the marker — see §3 —
  which is itself a confirmation of the sweep's marker gating.)

**The R1 item (`run` path) is unaffected.** The `run` path maps
ANY `clearCredential` throw to `cleanupOk: false` → report
INCOMPLETE → exit 4, and the new tests prove it (test 2:
`deriveRunStatus(report) === "INCOMPLETE"`,
`decideRunExitCode(...) === 4` on the runner's real aggregates).
The `clean`-path mapping is a separate CLI behaviour defect.

**Disposition:** record as a disclosed known issue for the R2
draft. Recommended follow-up dispatch (not a blocker for merging
this item): fix the `clean` mapping (catch `rm` errors in
run-store and rethrow as cleanup-failed, or invert `cmdClean`'s
mapping) plus a `clean`-path regression test reusing the
bind-mount technique from this file. Severity for that follow-up:
P1 — a genuine deletion failure is reported with the wrong exit
code, contradicting the frozen spec §11; the profile itself is
never wrongly deleted (fail-closed on the data, wrong only on the
code).

## 6. Non-blocking observations

- **Real-subprocess CLI `run` exit 4 is not demonstrated** — and
  is unachievable by design (adapter allowlist
  `simulator`/`simulator-defective`; the CLI creates the profile
  internally under a random name, so no outside process can mount
  it mid-run). The CLI-level proof is `decideRunExitCode` — the
  exact function `cmdRun` calls — fed with the runner's real
  aggregates. This is the same precedent accepted in FIX-R1-03
  (`verdict-fault.test.ts`). Not a defect; the scope note in the
  test header is accurate.
- **No P0/P1/P2 items against this change.** The test file is
  well-documented (its header states the INCOMPLETE reading, the
  simulation method, the CLI scope, and the privilege requirement
  explicitly), the assertions are specific (including negative pins
  on the row verdict and `summary.incomplete`), and the
  fail-loudly guard (`mountApplied`) prevents vacuous passes.

## 7. Limits of this review

- Playwright E2E was not run (no UI code touched; the full vitest
  suite covers the report/status/exit-code chain this fix tests).
  `npm run build`, `verify:offline`, `verify:privacy` were not run
  (test-only change, no source/docs/release change).
- The `c85bcd2` baseline (312/312) was not re-run by me; see §2.
- The `clean` exit-2 reproduction consumed two git-ignored
  recorded run directories in my own worktree (`.tokenroute/`
  is git-ignored); no tracked file was affected and `git status`
  is clean apart from this review's own files.

## Verdict

**PASS — merge-ready.** The change is test-only, the failure
simulation is genuine, the fail-first proof holds, the full suite
is 315/315, and the INCOMPLETE reading is faithful to R1, §13.7,
§11, §15, and plan §8.2. The `clean` exit-2 finding is confirmed
as a real, separate, disclosed known issue for the R2 draft and a
follow-up dispatch — not a blocker for this item.

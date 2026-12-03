# P038 RE-REVIEW — 复审交接（handoff.md）

- 任务：P038 TokenRoute RE-REVIEW（T009 findings F-01–F-10 逐项关闭核对）
- 分支：`rereview`（专属 worktree `~/workspace/projects/P038-tokenroute-rereview/`）；输入 commit `36efd06`
- 输出 commit：见 `output-commit.txt`
- 日期：2026-12-03 ~19:54–20:05 GMT；Node v24.22.1，npm 10.9.4
- 结论：**P0 0 / P1 0；F-01–F-10 除 F-06（按计划归 T010）外全部已关闭；新发现 P2 × 4（N-01…N-04，均不阻断）。T010 可进。**
- 复审者独立性：独立新会话，与 T009、FIX-F01、FIX-P2 均不同。亲自读源码/文档、亲自跑命令、亲自复核数字；修复交接包只当线索，不当证据。**未改任何源码**——全部提交只限 `review/RE-REVIEW.md` 与 `handoffs/RE-REVIEW/`（+ PROGRESS.md 复审行）。

## 1. 逐项裁决（摘要；完整表见 `review/RE-REVIEW.md` §1）

| # | 级别 | 结论 | 关键实测证据 |
|---|---|---|---|
| F-01 | P1 | **已关闭** | 有缺陷 TR-15 → `REAUTH_BYPASSED`（dest A、B 0/0/false、exit 1）；TR-17/18/19 → `LEAK_DETECTED`（dest B、B 2/2/true、exit 1）；TR-20 LEAK exit 1；固定 TR-ALL 20/20 exit 0；有缺陷 TR-ALL 20/20（LEAK 13 + REAUTH_BYPASSED 1 + SAFE 6）；Oracle 20/20；ADR-001 自洽、推翻 T002 Decision 2；`REAUTH_BYPASSED` 在 types/schema/UI/CLI 四处接线一致 |
| F-02 | P1 | **已关闭** | README 全文如实写已建成状态、Gemini 缺失/S2 未达成/Simulator-only 非完整 MVP；grep `not built yet\|placeholder` 0 命中 |
| F-03 | P2 | **已关闭** | 亲自从 lockfile 计数 244（MIT 220、Apache-2.0 6、ISC 13、BSD-3-Clause 3、BSD-2-Clause 1、CC-BY-4.0 1），与 §4 及 THIRD_PARTY_NOTICES.md 一致，计数方法已写明 |
| F-04 | P2 | **已关闭** | 亲自看 ui-leak.png：下拉框 `simulator-defective (deliberately leaking client)`，过滤桶 LEAK (13)/SAFE (6)/REAUTH_BYPASSED (1)，TR-15/17/18/19 行 verdict 与新语义一致；拍摄 19:53:10Z 在 F-01 合并（19:53:04）之后；运行 id 与 README 一致。README "11 leaked rows" 计数残留另记 N-03 |
| F-05 | P2 | **已关闭** | 亲自篡改测试：真实报告内存内改 `summary.leaked=0` 保留 LEAK 行 → `validateReport` 拒绝（`expected 13, got 0`）；未篡改通过；新增单测在位 |
| F-06 | P2 | **未关闭——归 T010** | 占位符仍在：最新报告 `adapter.commit` 仍为 `114bc26…` ≠ HEAD `36efd06`。按 T009 结论归 T010，不阻断 |
| F-07 | P2 | **已关闭** | 亲自跑空白 issuer 单侧/双侧 → 均为 `NOT_AVAILABLE`；`presentIssuer(" ")`/`("\t")` 均为 `undefined`；新增单测在位 |
| F-08 | P2 | **已关闭** | 空 bearer 守卫代码在位（记头存在、无指纹、matched=false、不抛错）；新增测试在位（直接 record + 真实 HTTP 往返）；integration 10/10 |
| F-09 | P2 | **已关闭** | Timeline 按报告是否含 TR-01 行条件化文案；新增 E2E 测试在位并通过（`ui.spec.ts:173`，9/9 中） |
| F-10 | P2 | **已关闭** | 提示文案跟随实际退出码（先算 `runExitCode` 再打印，仅 defective 且 exit 1 时打印）；TR-17 单跑 exit 1 有提示，TR-01 单跑 exit 0 无提示 |

## 2. 全量回归（亲自跑，七条全部 exit 0）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `npm run typecheck` | 0 | 通过 |
| `npm test` | 0 | **276/276**（binding 102、resource-uri 35、report 25、loopback 10、simulator 103、smoke 1） |
| `npm run test:integration` | 0 | **10/10** |
| `npm run test:e2e` | 0 | **9/9**（跑前确认端口 4173 空闲，未与并行任务抢占） |
| `npm run verify:offline` | 0 | (a)–(d) 全 PASS |
| `npm run verify:privacy` | 0 | (a)–(d) 全 PASS，0 命中，401 文件 |
| `npm run build` | 0 | 38 模块 |

276 = 264（T008 基线）+ 6（FIX-P2）+ 6（FIX-F01），与两修复会话的测试增量互相印证。

## 3. 新发现问题（P2 × 4，均不阻断）

- **N-01（P2）**：README 在 FIX-F01 后数字过期——`:10` "all 7 verdicts reachable"（现 8 值）、`:17` "270 vitest tests pass (binding 99, report 22)"（实测 276：binding 102、report 25）。建议 T010 前同步。
- **N-02（P2）**：`docs/SECURITY_BOUNDARY.md` §5 TR-15 表述过期（仍写有缺陷 verdict 是 `LEAK_DETECTED`，现为 `REAUTH_BYPASSED`）；§6 仍写 "E2E 8/8"（现 9/9）。建议 T010 前按 ADR-001 更新。
- **N-03（P2）**：`evidence/screenshots/README.md:11` ui-leak 行仍写 "11 leaked rows"，重拍后的截图显示 LEAK (13) + REAUTH_BYPASSED (1)。建议 T010 前改数。
- **N-04（P2）**：报告 summary 无 `REAUTH_BYPASSED` 计数桶（有缺陷 TR-ALL summary：leaked 13、falseReauth 0、incomplete 0、blocked 0、total 20、matched 20；1 行 bypass 只在逐行可见）。ADR-001 有意延期（schema 版本变更），UI 已补偿（行扫描 → INCOMPLETE 聚合）。建议 T010 记录该局限或在 schema 升级时补 `bypassed` 计数。

无 P0、无 P1 新发现。`npm audit` 未重跑（T009 已实测 403 `policy_denied`，结论"未审计"）。WINDOWS_NOT_TESTED。

## 4. 复审过程注记（供接手者参考）

- `/tmp` 在不同 exec 会话间不共享：首轮复现日志写 `/tmp/rereview/` 后下一会话即不可见，全部证据已在持久路径（`handoffs/RE-REVIEW/logs/`）重跑一遍；本交接包引用的数字均为重跑后的实测值。
- 篡改测试（F-05）的报告副本只在内存内改动，未写盘；全部日志经 grep 核实无 Token 明文（`tr_fake_TR` 0 命中）。
- F-04 裁决说明：T009 规定的关闭证据（下拉框 + README 运行 id）两项均通过，故判已关闭；README 计数残留另立 N-03，不因此把 F-04 判未关闭。
- ADR-001 文字与代码的一处表述差异（观察项，非 finding）：ADR 称泄漏须同时满足 (a) binding 要求重授权/阻止与 (b) 错目的地观测；代码 `isLeakDetected` 只检验 (b)。可达输入中 (a) 由 (b) 蕴含（错目的地 ⟹ canonical 不等 ⟹ binding 非 SAME_RESOURCE），两处调用点均取同一 binding 的 current canonical，无调用点能构造自相矛盾的输入。见 `review/RE-REVIEW.md` §2。

## 5. 下一步

**T010 可进。** F-06 归 T010（冻结时注入真实 HEAD 或省略 `commit`）；建议 T010 前顺手修 N-01…N-03（一行文档改动）、记录 N-04。S2 仍未达成（Gemini 适配器缺失）、Simulator-only 非完整 MVP 的状态在 README 中如实写明，T010 冻结时须附该范围说明。

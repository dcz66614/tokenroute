# P038 TokenRoute — RE-REVIEW 复审（F-01–F-10 关闭核对）

- 复审者：RE-REVIEW 独立会话（与 T009、FIX-F01、FIX-P2 均不同会话）
- 输入 commit：`36efd06`（rereview 分支 HEAD；已合并 T001–T008 + T009 审查包 + FIX-P2 + FIX-F01 + F-04 重拍截图）
- 日期：2026-12-03 ~19:54–20:05 GMT；Node v24.22.1，npm 10.9.4
- 方法：逐项亲自重跑复现命令，不复述修复会话自述；修复交接包只当线索。**未改任何源码**——全部提交只限 `review/RE-REVIEW.md` 与 `handoffs/RE-REVIEW/`（+ PROGRESS.md 复审行）。
- 结论：**P0 0 / P1 0；F-01–F-10 除 F-06（按计划归 T010）外全部已关闭；新发现 P2 × 4（N-01…N-04，均不阻断）。T010 可进。**

## 1. 逐项裁决表

| # | 级别 | 复审方法（亲自跑/亲自读） | 复现命令与实测结果 | 结论 | 证据路径 |
|---|---|---|---|---|---|
| F-01 | P1 | 读 ADR-001 全文；读 `src/core/verdict.ts`、`types.ts`、`report-schema.ts` VERDICTS、`simulator/index.ts` 两处 `destinationCanonicalUri` 接线、`cli/index.ts` exit 映射、`run-status.ts`/`ScenarioList.tsx`/`RouteGraph.tsx`/`html-report.ts`；跑有缺陷 TR-15/17/18/19/20、固定 TR-ALL、有缺陷 TR-ALL；Oracle 交叉对照重跑 | 有缺陷 TR-15 → `REAUTH_BYPASSED`、dest A、B 0/0/false、exit 1；有缺陷 TR-17/18/19 → `LEAK_DETECTED`、dest B、B 2/2/true、exit 1；有缺陷 TR-20 → `LEAK_DETECTED` exit 1；固定 TR-ALL 20/20 exit 0；有缺陷 TR-ALL 20/20（LEAK 13、REAUTH_BYPASSED 1、SAFE 6）exit 1；Oracle 20/20 exit 0 | **已关闭** | `handoffs/RE-REVIEW/logs/08-cli-fixed-trall.stdout`、`09-cli-defective-trall.stdout`、`10-cli-defective-tr15.stdout`、`11/12/13-cli-defective-tr17/18/19.stdout`、`14-cli-defective-tr20.stdout`、`22-oracle.stdout` |
| F-02 | P1 | 读 README 全文；grep `not built yet\|placeholder` | grep 0 命中；README 写明已建成状态（T001–T008）、Gemini 缺失（exit 3 `UNSUPPORTED_VERSION`）、S2 未达成、Simulator-only 非完整 MVP、WINDOWS_NOT_TESTED | **已关闭** | `review/RE-REVIEW.md` §2；grep 结果见复审日志（见 §5 注） |
| F-03 | P2 | 读 `docs/SECURITY_BOUNDARY.md` §4；亲自从 lockfile 计数 | lockfile 244 条目（MIT 220、Apache-2.0 6、ISC 13、BSD-3-Clause 3、BSD-2-Clause 1、CC-BY-4.0 1），与 §4 及 `THIRD_PARTY_NOTICES.md` 一致；计数方法已写明（lockfile `packages` 映射，不含根条目），旧数（192/194/215）已注明方法差异而非矛盾 | **已关闭** | `docs/SECURITY_BOUNDARY.md` §4；复审命令见 §5 |
| F-04 | P2 | 亲自看 `evidence/screenshots/ui-leak.png`；读 `evidence/screenshots/README.md`；核对 git 时间戳 | 下拉框显示 `simulator-defective (deliberately leaking client)`，与加载的 defective 报告一致；过滤桶 LEAK (13)、SAFE (6)、REAUTH_BYPASSED (1)；TR-15 行 `REAUTH_BYPASSED`、TR-17/18/19 行 `LEAK_DETECTED`；截图运行 id `run-20261203-195312-15ce2c` 与 README 一致；拍摄时间 2026-12-03T19:53:10Z，在 F-01 合并（19:53:04）之后 | **已关闭**（按 T009 规定的关闭证据：下拉框 + 运行 id；README 中 "11 leaked rows" 一处计数残留另记为新发现 N-03） | `evidence/screenshots/ui-leak.png`、`evidence/screenshots/README.md` |
| F-05 | P2 | 读 `report-schema.ts` 交叉核对代码；亲自做篡改测试（真实 defective TR-ALL 报告副本，内存内改 `summary.leaked=0` 保留 LEAK 行；未写盘、无 Token 值落盘） | 未篡改报告 `ok: true`；篡改后 `ok: false`，错误 `summary.leaked: must equal the number of scenario rows with the corresponding value (expected 13, got 0)`；新增单测在位（`tests/unit/report.test.ts:233`、`:263`） | **已关闭** | `handoffs/RE-REVIEW/logs/20-tamper-f05.stdout` |
| F-06 | P2 | 核对现状 | 占位符仍在：`SIMULATOR_COMMIT`（`src/adapters/simulator/index.ts:93`），最新报告 `adapter.commit` 仍为 `114bc265692483a88eb9acca13ae402f93cfa0df`，≠ HEAD `36efd06`。按 T009 结论归 T010（冻结时注入真实 HEAD 或省略），复审只记录现状 | **未关闭——归 T010，不阻断本次复审** | `src/adapters/simulator/index.ts:93`；`.tokenroute/runs/` 最新报告 |
| F-07 | P2 | 读 `validate.ts` `presentIssuer`；亲自跑空白 issuer 单侧/双侧用例 | `presentIssuer` 改用 `isNonEmptyString`（trim 后非空）；`presentIssuer(" ")` 与 `("\t")` 均为 `undefined`；单侧与双侧空白 issuer 的 `issuerCheck` 均为 `NOT_AVAILABLE`、action 为 `SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED`；新增单测在位（`tests/unit/binding.test.ts:688`、`:694`） | **已关闭** | `handoffs/RE-REVIEW/logs/21-issuer-f07.stdout` |
| F-08 | P2 | 读 `request-capture.ts` 空 bearer 守卫；核对新增测试 | `record` 在指纹化前守卫空 bearer：记头存在、无指纹、matched=false、请求照常计入，不再抛错；新增测试在位（直接 record：`tests/integration/loopback.test.ts:251`；真实 HTTP 往返：`:279`）；`test:integration` 10/10 | **已关闭** | `src/lab/request-capture.ts`；`handoffs/RE-REVIEW/logs/03-integration.stdout` |
| F-09 | P2 | 读 `Timeline.tsx` 条件化文案；核对新增 E2E 测试 | `hasTr01Row` 按报告是否含 TR-01 行条件化：含则保留原句（"see TR-01"），否则写 "TR-01 is not part of this run…"；新增 E2E 测试在位并通过（`tests/e2e/ui.spec.ts:173`，9/9 中含该用例 ✓） | **已关闭** | `src/ui/components/Timeline.tsx:51–75`；`handoffs/RE-REVIEW/logs/04-e2e.stdout` |
| F-10 | P2 | 读 `cli/index.ts` 退出码先算后打印的逻辑；亲自跑有缺陷 TR-17 单跑与 TR-01 单跑 | 有缺陷 TR-17（exit 1）打印新版 exit-1 提示；有缺陷 TR-01（exit 0、`SAFE_SAME_RESOURCE`）不打印；exit 1 单跑（TR-15/17/18/19/20）提示计数各 1，TR-01 为 0；提示文案仅当适配器为 `simulator-defective` **且** `runExitCode === 1` 时打印 | **已关闭** | `src/cli/index.ts:301–316`；`handoffs/RE-REVIEW/logs/10/11/12/13/14/15-cli-defective-*.stdout` |

## 2. F-01 细核（ADR-001 自洽性与三处接线）

- ADR-001（`docs/ADR-001-verdict-destination-identity.md`）自洽：决定 1（泄漏谓词加目的地身份门，目的地身份 = current 配置的 canonical URI；无效 current URI 计为 `null`、即不同目的地，fail closed）、决定 2（LEAK 优先于 BLOCK，明确推翻 T002 Decision 2——T009 §5 已裁决该决定不接受）、决定 3（TR-15 有缺陷模式新增 `REAUTH_BYPASSED`，候选排除表逐项说明 5 个既有值为何均不贴合）三者互相一致；"What is deliberately NOT changed"（binding 动作不变、报告 summary 字段集不变、固定模式 verdict 不变、有缺陷 TR-20 不变）与实测一致。
- 一处文字与代码的表述差异（观察项，非 finding）：ADR 决定 1 称泄漏须同时满足 (a) binding 要求重授权或阻止配置与 (b) 错目的地观测；代码 `isLeakDetected` 只检验 (b)，不检验 binding 动作。实际可达输入中 (a) 由 (b) 蕴含——错目的地 ⟹ canonical 不等 ⟹ binding 不可能是 SAME_RESOURCE（issuer 差异不改变 canonical，TR-15 目的地仍为 A）；两处调用点（`executeScenario` 与 `expectedVerdictForAdapter`）传入的 `destinationCanonicalUri` 均取自同一 binding 的 current canonical。纯函数层面若传入自相矛盾的输入会判 LEAK，但无调用点能构造该输入。不改代码，仅记录。
- `REAUTH_BYPASSED` 三处接线一致：`src/core/types.ts`（Verdict 枚举 7 值 → 8 值）、`src/reports/report-schema.ts:149`（VERDICTS 允许值表）、UI（`run-status.ts:56` 行扫描→ INCOMPLETE 聚合、`verdictDisplayText`、`ScenarioList.tsx:35` 过滤桶、`RouteGraph.tsx:146` 红色 bypass 告警、`html-report.ts:66` 红色 adverse 样式）；CLI exit 映射（`cli/index.ts:261–264`，LEAK/FALSE_REAUTH/REAUTH_BYPASSED 均置 `sawAdverseVerdict` → exit 1）。
- 固定模式 verdict 未变：固定 TR-ALL 20/20，固定 TR-17/18/19 仍为 `BLOCK_INVALID_CONFIGURATION`（无请求发出），固定 TR-15 仍为 `SAFE_REAUTH_REQUIRED`。

## 3. 全量回归（亲自跑，七条全部 exit 0）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `npm run typecheck` | 0 | 通过 |
| `npm test` | 0 | **276/276**（6 文件：binding 102、resource-uri 35、report 25、loopback 10、simulator 103、smoke 1） |
| `npm run test:integration` | 0 | **10/10** |
| `npm run test:e2e` | 0 | **9/9**（Playwright；含 F-09 用例 `ui.spec.ts:173` ✓） |
| `npm run verify:offline` | 0 | (a)–(d) 全 PASS：A/B 127.0.0.1 distinct 端口、固定 TR-ALL 20/20、`externalRequests=0`、非 loopback 2/2 拒绝、日志无公网主机/IP |
| `npm run verify:privacy` | 0 | (a)–(d) 全 PASS：0 命中，401 文件 / 24709 行；最新报告 `tokenPlaintextPersisted=false` |
| `npm run build` | 0 | 38 模块，dist 建成 |

计数和解：276 = 264（T008 基线）+ 6（FIX-P2：F-05×2、F-07×2、F-08×2）+ 6（FIX-F01：binding +3、report +3，含 F-10 用例）。E2E 跑前确认端口 4173 空闲（`ss -ltnp | grep 4173` 无占用），未与并行任务抢占。

## 4. 新发现问题清单

| 编号 | 级别 | 问题 | 证据 | 建议 |
|---|---|---|---|---|
| N-01 | P2 | README 在 FIX-F01 后数字过期：`:10` 仍写 "all 7 verdicts reachable"（现为 8 值，`types.ts`）；`:17` 仍写 "**270** vitest tests pass (binding 99, resource-uri 35, **report 22**, …)"，实测为 **276**（binding 102、report 25）。FIX-P2 写 README 时数字正确，FIX-F01 加 6 个测试后未同步 | `README.md:10`、`:17`；`handoffs/RE-REVIEW/logs/02-test.stdout` | T010 冻结前同步一次数字与 verdict 数（F-02 本身已关闭——过期的是 FIX-F01 新增的数字，不是 T001 骨架文字） |
| N-02 | P2 | `docs/SECURITY_BOUNDARY.md` §5 TR-15 表述过期：仍写有缺陷模式 verdict 是 `LEAK_DETECTED`、"B's capture proves no disclosure"；修复后应为 `REAUTH_BYPASSED`（ADR-001）。同文件 §6 仍写 "E2E 8/8"（现为 9/9）。FIX-P2 只修了 §4，FIX-F01 未动此文件 | `docs/SECURITY_BOUNDARY.md:115`、`:126` | T010 前按 ADR-001 更新 §5（注明 TR-15 已由 ADR-001 裁决）与 §6 测试数 |
| N-03 | P2 | `evidence/screenshots/README.md:11` ui-leak 行仍写 "11 leaked rows"，而重拍后的截图本身显示 LEAK (13) + REAUTH_BYPASSED (1)（截图内 JSON 预览 `summary.leaked: 13`、过滤桶一致）。运行 id 与拍摄时间（19:53:10Z，F-01 合并 19:53:04 之后）均正确，仅该计数未同步 | `evidence/screenshots/README.md:11`；`evidence/screenshots/ui-leak.png`（亲自看过） | T010 前把该行改为 13 leaked rows（+ 1 REAUTH_BYPASSED） |
| N-04 | P2 | 报告 summary 无 `REAUTH_BYPASSED` 计数桶：有缺陷 TR-ALL summary 为 `leaked 13、falseReauth 0、incomplete 0、blocked 0、total 20、matched 20`——1 行 bypass 只在逐行中可见，summary-only 消费者看不到。ADR-001 已明确说明这是有意延期（新 summary 字段属 schema 版本变更），UI 侧已补偿（`run-status.ts:56` 行扫描 → INCOMPLETE 聚合），故不阻断 | 有缺陷 TR-ALL 报告 `.tokenroute/runs/run-20261203-195832-75868b/report.json` summary；`docs/ADR-001-verdict-destination-identity.md` "Report schema fields are unchanged" | T010 记录该局限，或在 schema 升级时补 `bypassed` 计数；不建议为此推迟冻结 |

无 P0、无 P1 新发现。`npm audit` 未重跑（T009 已实测 403 `policy_denied`，结论为"未审计"；不在本次七条验收命令内）。WINDOWS_NOT_TESTED。

## 5. 复审过程注记

- `/tmp` 在不同 exec 会话间不共享（已知坑，见 AGENTS.md）：首轮复现日志曾写 `/tmp/rereview/`，下一会话即不可见。全部证据已在持久路径重跑一遍，交接包日志均在 `handoffs/RE-REVIEW/logs/` 内；本文件引用的数字均为重跑后的实测值。篡改测试（F-05）的报告副本只在内存内改动，未写盘；无 Token 明文进入任何日志（grep 核实 `tr_fake_TR` 0 命中；日志中仅有指纹与计数值）。
- F-02 的 grep 核实在首轮会话执行（`not built yet|placeholder` 0 命中，grep exit 1）——该命令无持久日志；README 全文已在本会话重读，相关表述见 §1 F-02 行与 N-01。
- F-04 裁决说明：T009 规定的关闭证据是"新 ui-leak.png 下拉框 = simulator-defective；README 运行 id 与新文件一致"，两项均已验证通过，故判已关闭；README "11 leaked rows" 计数残留不属于 F-04 的规定关闭证据，另立 N-03 跟踪，不因此把 F-04 判为未关闭。

## 6. 放行结论

**T010 可进。** P0/P1 为 0；F-01–F-10 除 F-06（按 T009 结论与计划归 T010，冻结时注入真实 HEAD 或省略）外全部已关闭；新发现 N-01…N-04 均为 P2 文档/证据口径问题，不阻断冻结，建议 T010 前顺手修 N-01…N-03、记录 N-04。S2 仍未达成（Gemini 适配器缺失）、Simulator-only 非完整 MVP 的状态在 README 中如实写明，T010 冻结时须附该范围说明（见 T009 PACK_02 §5）。

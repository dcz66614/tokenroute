# P038-T010 冻结、证据包与发布候选交接（handoff.md）

- 任务：P038-T010（计划 §5 T010，阶段门槛 §6 S5）
- 分支：`t010-freeze`（专属 worktree `~/workspace/projects/P038-tokenroute-t010/`）
- 输入 commit：`071385b`（main，已合并 T001–T008 + T009 审查包 + FIX-P2 + FIX-F01 + F-04 重拍截图 + 复审 + N-01–N-03 文档修正）
- 日期：2026-12-03 ~20:02–20:10 GMT；Node v24.22.1，npm 10.9.4
- **冻结 commit（ZIP 对应的树）：`c508861e90021e958c72530e386c03ef095971e3`**
- **输出 commit：`a00207e17fbd947f5860ccb4e7561b56b287588b`**（记录 commit 补记）
- 下一个任务：**终审（GPT R1，主聊发起）**

## 1. 冻结产出

| 交付物 | 实测值 |
|---|---|
| 冻结 HEAD | `c508861e90021e958c72530e386c03ef095971e3` |
| `release/source.zip` | 2,367,830 字节；SHA-256 `5ebc3ec120f920768f7d9f12f84c00948a9078113628f802fff248bbbbf789ae` |
| ZIP 内文件数 | 426（`git ls-files` 逐项比对，数量一致；逐文件 SHA-256 与 HEAD blob 比对，**0 不符**） |
| ZIP 禁入项 | 无 `node_modules`、`dist`、`.tokenroute`、`.git`、`test-results`、`release/` 条目（逐项 grep 核实；`.gitignore` 文件本身是合法跟踪文件，不计入） |
| `release/SHA256SUMS` | 427 行（426 文件 + source.zip 本身）；`sha256sum -c release/SHA256SUMS` **exit 0，427/427 OK**——对冻结树验证。验证方法与主 worktree 单项差异见下段。 |
| `release/manifest.json` | 按计划 §12 字段；JSON 解析通过 |
| `release/RELEASE_NOTES.md` | 冻结说明 + S2 未达成声明 + 已知限制 |

说明：SHA256SUMS 的文件行使用工作区相对路径（其哈希已逐项证实与 ZIP 内字节一致），因此 `sha256sum -c` 可在工作区根直接验证；ZIP 本身另有一行。`manifest.json` 与 `SHA256SUMS` 是 `release/` 下的兄弟文件，不在 ZIP 内（ZIP = 冻结 HEAD 的源码树）。

**关于 `sha256sum -c` 的复现口径（重要）：** SHA256SUMS 描述的是冻结树（commit `c508861`）。生成后、冻结后，PROGRESS.md 按任务要求又改了两处（T010 行状态 + output commit 记录），因此在当前主 worktree 里直接跑 `sha256sum -c release/SHA256SUMS` 会显示 426/427，仅 PROGRESS.md 一项 FAILED，其余全部 OK——这是冻结后记账改动，不是包损坏。冻结树本身的复现方法已实测通过：另建 scratch worktree 检出 `c508861`，把 `release/SHA256SUMS` 与 `release/source.zip` 拷入后跑 `sha256sum -c release/SHA256SUMS`，**exit 0，427/427 OK**（2026-12-03 ~20:10 GMT 实测，scratch worktree 已删）。复核 SHA256SUMS 请用此法，或直接解压 source.zip 逐文件比对。

## 2. 全量验收（亲自跑，日志 `evidence/test-logs/T010/`，退出码逐项见 `exit-codes.txt`）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `npm ci`（新 worktree 无 node_modules，计划 T010 验收命令首项） | 0 | 194 包 |
| `npm run typecheck` | 0 | — |
| `npm test` | 0 | **276/276**（binding 102、resource-uri 35、report 25、loopback 10、simulator 103、smoke 1） |
| `npm run test:integration` | 0 | **10/10** |
| `npm run test:e2e`（跑前确认端口 4173 空闲） | 0 | **9/9** |
| `npm run verify:offline` | 0 | (a)–(d) 全 PASS；固定 TR-ALL 20/20，externalRequests=0 |
| `npm run verify:privacy` | 0 | (a)–(d) 全 PASS，**0 hits in 417 files** |
| `npm run build` | 0 | dist 建成（1.54s） |
| `run --adapter simulator --suite TR-ALL` | 0 | **20/20**（6 SAFE_SAME_RESOURCE、11 SAFE_REAUTH_REQUIRED、3 BLOCK_INVALID_CONFIGURATION） |
| `run --adapter simulator-defective --suite TR-ALL` | 1（预期） | **20/20**（13 LEAK_DETECTED、6 SAFE_SAME_RESOURCE、1 REAUTH_BYPASSED） |
| `run --adapter simulator-defective --suite TR-15` | 1（预期） | **REAUTH_BYPASSED**（ADR-001）；CLI 现显示 `(commit unknown, SIMULATOR)` |
| `run --adapter gemini-cli --suite TR-20` | 3（预期） | **UNSUPPORTED_VERSION**（T005 暂缓，无适配器接入） |

注：首轮验收曾全项 exit 127——原因是新 worktree 没有 `node_modules`，`tsc` 不存在；不是代码问题。按计划原文补跑 `npm ci`（exit 0）后重跑，全项恢复为上表结果。旧 127 日志已被新日志覆盖，不留存。

Token 明文检查：T010 日志中 `tr_fake_` 唯一命中是 `verify:privacy` 输出里对格式模板串 `"tr_fake_<scenarioId>_<digest>"` 的说明（无 digest 值，不匹配任何生成值）；其余日志 0 命中。

## 3. F-06（SIMULATOR_COMMIT 占位符）——已关闭，采用方案 (b) 省略字段

- **处理方式：** (b) 在能说实话前省略该字段。`src/adapters/simulator/index.ts` 删除 `SIMULATOR_COMMIT` 导出（旧值 `114bc26…` 为 T004 输入 commit 占位符，已过期）；`inspectVersion()` 现只返回 `{ version: "0.1.0" }`；注释写明省略理由。
- **为什么不用 (a)：** 在冻结时把真实 HEAD commit 注入源码是自指不可能——把哈希写进任一跟踪文件本身就改变了它所声称的 HEAD。任何 (a) 方案要么撒谎，要么需要构建时生成未跟踪文件（与“ZIP 与 HEAD 内容一致”冲突）。
- **不撒谎的依据：** 报告 schema（`tokenroute.report/1`）早已把 `adapter.commit` 定为可选，注释原文“an adapter may legitimately not know its commit”；CLI 与 HTML 报告早已处理省略（CLI 显示 `commit unknown`，HTML 省略该段），无需改 schema 或 CLI。冻结 commit 的权威记录是 `release/manifest.json` 的 `commit` 字段与本交接包。
- **测试证明：** `tests/adapters/simulator.test.ts` 改为断言两模式 `inspectVersion().commit` 均为 `undefined`（原“同为占位符 commit”断言已删）；vitest 276/276 通过，含该断言。
- **改动范围：** 仅上述两文件（src + tests 各一处），无其他业务逻辑改动。

## 4. S2 未达成声明（Simulator-only，不是完整 MVP）

Gemini CLI 参考适配器（T005）不存在：`src/adapters/gemini-cli/` 无此目录，`--adapter gemini-cli` 退出 3（UNSUPPORTED_VERSION，已实测）。S2 未达成、T005 暂缓（等主聊定夺 Gemini checkout 记录方式）。此声明已写入三处：`release/manifest.json`（`gemini_adapter` + `known_limitations` 首条）、`release/RELEASE_NOTES.md`（专节）、PROGRESS.md 的 T010 行。**本包任何地方均未把 Simulator-only 版本称为完整 MVP。**

## 5. Gemini 适配器状态

- commit：**缺失 / 未建成**（未编造）。
- 证据等级：无（`evidence_level: null`，manifest 如实写缺失）。
- 证据：T010 实测 `gemini-cli --suite TR-20` exit 3，`UNSUPPORTED_VERSION — no gemini-cli adapter is wired yet`。

## 6. Windows 状态

**WINDOWS_NOT_TESTED。** 全部验收在 Linux 上跑（Node v24.22.1、npm 10.9.4）。manifest 与 RELEASE_NOTES 均如实写。

## 7. 已知限制（manifest / RELEASE_NOTES / PROGRESS.md 一致）

1. S2 未达成，Simulator-only，非完整 MVP（见 §4）。
2. F-06 以省略字段关闭（见 §3）；报告里 commit 显示为 unknown。
3. N-04：报告 `summary` 无 REAUTH_BYPASSED 计数桶（ADR-001 有意延期，summary 字段属冻结契约；UI 场景表已有 REAUTH_BYPASSED 分桶补偿），交终审裁决。
4. TR-15 有缺陷 verdict 由 ADR-001 定义为 REAUTH_BYPASSED（非 LEAK_DETECTED；B 0 请求、无 Token 匹配，故按项目书 §5.3 未发生向 B 的泄漏；过错是绕过必需的重新授权；退出码同泄漏为 1）。
5. `npm audit` **未执行**——VM 出口策略挡 registry 审计端点（403 policy_denied，T008 已证实）。结论只能是“未审计”，不得写“无漏洞”。
6. WINDOWS_NOT_TESTED。
7. T009 复审遗留 4 个新 P2，不阻断（见 `review/RE-REVIEW.md`）。

## 8. Drive 归档（`07_release/`，逐文件 MD5 核对全过）

- Drive P038 文件夹：`1xQ_twM_BH4bMD44Ww-Rv1otE5nXVelf9`（`agent project auto` 之下）
- 上传前拉取清单：当时仅有 `00_spec_bundle`、`01_project_book`、`02_implementation_plan`，无同名冲突。
- 新建子文件夹 `07_release/`：id `1FKH6mP-rVEm9sSKq68tqVA7G1uahFhAC`（Drive CLI `files create` 一次建成，无异常）。

| 本地路径 | Drive id | MD5 一致 |
|---|---|---|
| `release/manifest.json` | `1nzAYqP_dmjeVRv_dtliARLJT-GAoYeXy` | ✅ `177b52f2d463e0bff05efe98e7745ace` |
| `release/SHA256SUMS` | `1Yv_4xUwi5EZmkhzdX9NAuLyBE3YGs44T` | ✅ `d4304e0a69de767effb55333dc34785c` |
| `release/RELEASE_NOTES.md` | `1Ymi5me_-mwlPrCT7X43ZfKnhoz-XT6Xb` | ✅ `8578408e41ceaafd404aa7a0f4f40c8c` |
| `review/REVIEW_INDEX.md` | `1L3sjyC9ZhRD-OIETKcVHzf-KFNMi9GT2` | ✅ `532bd6abb512f77acfbb1c94d118fa27` |
| `review/REVIEW_PACK_01.md` | `1RlK5Qtlv69BNYIPBXWQ2tmeDvftKJOfE` | ✅ `2e43923cb29fd1dae6b32e17a722ac44` |
| `review/REVIEW_PACK_02.md` | `137WD26ZaGmhCzBsK-fn-UOJhNLP5L0UR` | ✅ `46bbceaf569b8909edac0bc7be64cc9a` |
| `review/REVIEW_PACK_03.md` | `1QHtBanzl8j1pwaoEVDeveBjwu9l_FLO6` | ✅ `2a3cefbce3e5b7ad2a15e966b1159d65` |
| `review/RE-REVIEW.md` | `1r1u-HKV8LJP-yvjgJNygTN8G8K-KsTWe` | ✅ `18ea93a39dfc0767e04c8f3d2b882015` |
| `release/source.zip` | `1cLkRCO3Z6HpY-89aVv8HgGQWAQDuLOHM` | ✅ `453714abf28f2707d9556bb7810da51b`（2,367,830 字节） |

核对方法：上传后用 `drive files list`（`q='<folder>' in parents`，含 `md5Checksum`）拉取清单，与本地 `md5sum` 逐项比对，**9/9 一致**。

## 9. 改动文件（本任务全部提交，均在 `t010-freeze`）

- 冻结 commit `c508861`：F-06 两文件 + `evidence/test-logs/T010/`（27 文件）。
- 输出 commit（见 output-commit.txt）：`release/`（source.zip、SHA256SUMS、manifest.json、RELEASE_NOTES.md）、`handoffs/T010/`、PROGRESS.md 的 T010 行。
- 未改任何其他业务代码；`node_modules/`、`dist/`、`test-results/` 未提交（gitignore）。

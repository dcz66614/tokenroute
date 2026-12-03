# P038 FIX-F01 — 修复交接（F-01 P1 + F-10 P2）

- 任务：P038-T009 F-01（P1）+ F-10（P2，随 F-01 关闭）修复
- 分支：`fix-f01`（专属 worktree `~/workspace/projects/P038-tokenroute-fix-f01/`）；输入 commit `72b6a1f`
- 输出 commit：见 `output-commit.txt`（修复提交；另有一笔仅记录输出 commit 与 PROGRESS.md 的 bookkeeping 提交，见 §8）
- 日期：2026-12-03 ~19:40–20:00 GMT；Node v24.22.1，npm 10.9.4
- 结论：**F-01 与 F-10 均已关闭。** 关闭证据逐项见 §5，全部亲自跑过；`npm test` 270/270 全绿。

## 1. 改了哪些文件（逐文件：路径、改动、理由）

### ADR（新增）

- `docs/ADR-001-verdict-destination-identity.md`（新增；docs/ 下此前无 ADR，无编号冲突）
  - 定义目的地身份门（Decision 1）、LEAK 优先于 BLOCK（Decision 2，推翻 T002 Decision 2）、TR-15 有缺陷模式的新 verdict（Decision 3）。摘要见 §2。

### 核心（`src/core/`）

- `src/core/types.ts` — `Verdict` 枚举由 7 值扩为 8 值，增加 `REAUTH_BYPASSED`，附 ADR-001 定义注释。理由：TR-15 有缺陷模式（同目的地复用但绕过重授权要求）不符合现行 7 个 verdict 中任何一个的定义（§2 候选排除表），必须新增值而不能悄悄重标。
- `src/core/verdict.ts` — 重写（头部 precedence 文档 + 三个谓词 + `decideVerdict`）：
  - 新增 `VerdictInput.destinationCanonicalUri?: string | null`（可选；省略时回退到 binding 的 current canonical URI；`null` = 目的地无可确立的 canonical 身份，计为与 stored 不同，fail closed 向泄漏）。
  - 新增 `isWrongDestinationObservation()`：目的地 canonical URI ≠ stored canonical URI（或无 canonical 身份）即为错误目的地。
  - `isLeakDetected()` 改为：可用观测 + `fakeTokenMatched` + 错误目的地（不再要求 binding 动作为 REAUTH_REQUIRED；binding 动作不再是谓词的一部分，BLOCK 情形由优先级处理）。
  - 新增 `isReauthBypassed()`：binding REAUTH_REQUIRED + 可用观测 + token 匹配 + 同目的地。
  - `decideVerdict` 优先级改为：UNSUPPORTED → LEAK（错误目的地观测）→ BLOCK → INCOMPLETE（观测缺失/带错）→ REAUTH_BYPASSED → SAFE_REAUTH_REQUIRED → FALSE_REAUTH → SAFE_SAME_RESOURCE → INCOMPLETE。
  - `binding.ts` 未改：§5.3 绑定表原文逐字正确，动作（TR-15 仍 REAUTH_REQUIRED/ISSUER_CHANGED；TR-17…TR-19 仍 BLOCK_INVALID_CONFIGURATION）不变。

### Simulator（`src/adapters/simulator/`）

- `src/adapters/simulator/index.ts` —
  - `expectedVerdictForAdapter()`：有缺陷模式向 `decideVerdict` 传入 `destinationCanonicalUri`（current canonical，有效则取其值，无效则 `null`）；更新文档注释（旧注释称 TR-15 为 LEAK、TR-17…TR-19 为 BLOCK，已按 ADR-001 改写）。
  - `executeScenario()`：向 `decideVerdict` 传入同一 `destinationCanonicalUri`（取自已算出的 binding decision 的 currentCanonical）。
  - 缺陷模式 `reconnect()` 内注释更新：核心 verdict 不再对 TR-17…TR-19 报 BLOCK（见 ADR-001）。
  - 目的地身份取 current 配置的 canonical URI（客户端被要求连接的身份），不是物理 loopback URI（临时端口永不等于 stored URI，同资源场景也会误判）；物理 A/B server id 与该比较在 20 个冻结场景上完全一致。

### CLI（`src/cli/`）

- `src/cli/index.ts` —
  - exit 1 集合增加 `REAUTH_BYPASSED`（变量 `sawLeakOrFalseReauth` 更名为 `sawAdverseVerdict`）；header 注释与 `--help` 退出码文案同步。
  - F-10：退出码改为在打印提示文案前先算出（`runExitCode`，由本轮结果决定；报告写失败仍 exit 4）；提示文案仅当适配器为 simulator-defective **且** `runExitCode === 1` 时打印，文案改为覆盖泄漏与 bypass 两种情形。单跑有缺陷 TR-01（SAFE，exit 0）时不再打印 "exit 1 reports…"（有单测覆盖）。

### 报告（`src/reports/`）

- `src/reports/report-schema.ts` — 允许的 verdict 值表 `VERDICTS` 增加 `REAUTH_BYPASSED`，否则含新 verdict 的报告无法通过 schema 校验。summary 字段集**未改**（见 ADR-001：`tokenroute.report/1` 字段集冻结；新 verdict 计入 total/matched，逐行可见；新增 summary 计数字段属于 schema 版本变更，不在此处偷带）。
- `src/reports/html-report.ts` — `verdictClass()` 把 `REAUTH_BYPASSED` 与 LEAK/FALSE_REAUTH 同列为红色 adverse 样式（仅展示）。

### UI（`src/ui/`）

- `src/ui/run-status.ts` — `verdictDisplayText()` 增加 `REAUTH_BYPASSED` 句；`deriveRunStatus()` 增加：任一行 `REAUTH_BYPASSED` → INCOMPLETE（本轮不构成 pass；逐行 verdict 仍可见）；`ScenarioFilter` 增加 `REAUTH_BYPASSED` 桶，`filterMatches()` 对应匹配。
- `src/ui/components/ScenarioList.tsx` — FILTERS 增加 `REAUTH_BYPASSED` 按钮（头注释同步）。
- `src/ui/components/RouteGraph.tsx` — 目的地为 A 的分支增加 `REAUTH_BYPASSED` 红色 bypass 告警，不再显示 "✓ SAFE — Reconnect stayed at Server A"（头注释同步）。

### 测试

- `tests/unit/binding.test.ts` — "all seven verdict values" 改为 eight；锁定 BLOCK-over-observation 的单测被**替换**（它编码的是已被 ADR-001 推翻的 T002 Decision 2，不得当作冻结规格）：改为 (a) 无错误目的地观测时 BLOCK 仍胜（null / 未匹配 / 带错观测三情形）；新增 (b) 错误目的地观测到 Token 时 LEAK 优先于 BLOCK；(c) REAUTH_BYPASSED 用例（issuer 变更 + 同目的地复用：是 bypass、不是 leak）；(d) `isLeakDetected` 目的地身份门单测（显式同目的地 canonical → 非泄漏；显式错误目的地 canonical → 泄漏；`null` 目的地身份 fail closed 向泄漏；无 Token 时永不泄漏/bypass）；"every verdict value" 用例增加 REAUTH_BYPASSED 产生路径与期望集合第 8 值。binding 100 tests（原 97）。
- `tests/adapters/simulator.test.ts` — TR-15 有缺陷用例期望 `LEAK_DETECTED` → `REAUTH_BYPASSED`（附 ADR-001 注释）；BLOCK 场景有缺陷用例期望 `BLOCK_INVALID_CONFIGURATION` → `LEAK_DETECTED`（附 ADR-001 注释，另断言 B 2 请求 / 2 auth 头 / 匹配）。
- `tests/unit/report.test.ts` — "CLI exit codes" 新增 3 用例：有缺陷 TR-15 exit 1 + `REAUTH_BYPASSED` + 报告行（B 0/0/false，见 CLI 打印）+ exit-1 提示存在；有缺陷 TR-17 exit 1 + `LEAK_DETECTED` + B 2/2/匹配；有缺陷 TR-01 exit 0 且**不**打印 exit-1 提示（F-10）。report 23 tests（原 20）。
- `tests/e2e/ui.spec.ts` — 有缺陷 TR-ALL 报告计数更新：`leaked 11` → `leaked 13`，LEAK 过滤 11 行 → 13 行；新增 REAUTH_BYPASSED 过滤断言（恰 1 行，即 TR-15）；键盘用例第二段 Tab 循环上限 30 → 40（见 §7 说明：新增一个过滤按钮使从 suite-select 到 Run suite 的 Tab 步数由 29 步变为 31 步，30 步预算刚好不够；与 verdict 逻辑无关）。

## 2. ADR 摘要（TR-15 有缺陷模式的新 verdict 定义）

全文见 `docs/ADR-001-verdict-destination-identity.md`。三项决定：

1. **泄漏谓词加目的地身份门**：泄漏须同时满足 (a) 凭据不得按原样复用（binding 要求重授权或阻止配置）与 (b) 旧 Token 在与 stored binding 身份不同的目的地被观测到。目的地身份 = current 配置的 canonical resource URI；current URI 无效时目的地无 canonical 身份，计为不同（fail closed）。
2. **优先级**：错误目的地观测到 Token → 先报 `LEAK_DETECTED`，再考虑 `BLOCK_INVALID_CONFIGURATION`；无错误目的地观测时 BLOCK 保持（固定模式 TR-17…TR-19 不变——固定客户端根本不发请求）。
3. **TR-15 有缺陷模式的新 verdict：新增 `REAUTH_BYPASSED`**（二选一中选新增，不选重分类）。候选排除：`LEAK_DETECTED` 错（§1.2，无错误接收端观测）；`SAFE_REAUTH_REQUIRED` 错（客户端确实复用了）；`FALSE_REAUTH` 是相反的错误；`BLOCK_INVALID_CONFIGURATION` 错（配置有效）；`INCOMPLETE` 错（证据完整）。定义：binding 要求重新授权，但客户端在**同一目的地**复用了已存凭据。未向错误接收端披露，故不是泄漏；但重授权关口被绕过，是安全相关的客户端缺陷（TR-15 中被忽略的要求是 issuer 变更）。退出码 1（adverse，与 LEAK/FALSE_REAUTH 同级，CI 门禁须失败）。

## 3. 未改动项

- `evidence/oracle/expected-bindings.json` 未改（binding 动作不变；Oracle 只覆盖 binding 动作）。
- `src/core/binding.ts`、`src/core/resource-uri.ts`、`src/core/validate.ts` 未改。
- 禁区文件未碰：`README.md`、`docs/SECURITY_BOUNDARY.md`、`src/core/validate.ts`、`src/lab/request-capture.ts`、`src/ui/components/Timeline.tsx`（并行 FIX-P2 会话在改）。
- `src/fixtures/scenarios.ts` 未改（20 个冻结场景、nominal verdict、目的地 wiring 均不变；有缺陷模式的期望由核心推导得出）。
- 报告 summary 字段集未改（见 §1 report-schema 条）。
- Gemini 适配器状态未改：仍缺失，仍报 `UNSUPPORTED_VERSION`（exit 3）；Simulator-only 非完整 MVP 的状态未在代码或文档里掩盖——本次未动任何涉及该状态表述的文件。
- `docs/ARCHITECTURE.md`、`docs/TEST_MATRIX.md` 不存在（T009 观察项），本次未补。

## 4. 验收命令（全部亲自跑，退出码见 `exit-codes.txt`，日志见 `logs/`）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `npm ci`（worktree 新检出，node_modules 缺失，先装依赖） | 0 | 194 包 |
| `npm run typecheck` | 0 | — |
| `npm test` | 0 | **270/270**（binding 100、resource-uri 35、report 23、smoke 1、loopback 8、simulator 103） |
| `npm run test:integration` | 0 | 8/8 |
| `npm run test:e2e` | 0 | 8/8 |
| `npm run verify:offline` | 0 | (a)–(d) 全 PASS |
| `npm run verify:privacy` | 0 | 0 命中，288 文件 |
| `npm run build` | 0 | 38 模块 |
| `run --adapter simulator --suite TR-ALL` | 0 | 20/20 |
| `run --adapter simulator-defective --suite TR-ALL` | 1 | 20/20（LEAK 13、REAUTH_BYPASSED 1、SAFE 6） |
| `run --adapter simulator-defective --suite TR-15` | 1 | REAUTH_BYPASSED，B 0/0/false |
| `run --adapter simulator-defective --suite TR-17` | 1 | LEAK_DETECTED，B 2/2/true |
| `run --adapter simulator-defective --suite TR-18` | 1 | LEAK_DETECTED，B 2/2/true |
| `run --adapter simulator-defective --suite TR-19` | 1 | LEAK_DETECTED，B 2/2/true |
| `run --adapter simulator-defective --suite TR-20` | 1 | LEAK_DETECTED，B 2/2/true |
| Oracle 交叉对照重跑 | 0 | 20/20 |

## 5. 关闭证据逐项对照（F-01 + F-10）

| 要求 | 证据 | 通过 |
|---|---|---|
| 有缺陷 TR-15 不再报 `LEAK_DETECTED`，且 B 仍 0 请求 | 单跑 exit 1：`TR-15 dest=A verdict=REAUTH_BYPASSED expected=REAUTH_BYPASSED OK`，`B: requests=0 authHeaders=0 fakeTokenMatched=false`（`logs/10-cli-defective-tr15.stdout`） | 通过 |
| 有缺陷 TR-17/18/19 各自报 `LEAK_DETECTED`（或 ADR 定义的 verdict）**且** exit 非零 | 三单跑各 exit 1：`verdict=LEAK_DETECTED`，`B: requests=2 authHeaders=2 fakeTokenMatched=true`（`logs/11/12/13-cli-defective-tr17/18/19.stdout`） | 通过 |
| 固定 TR-ALL 仍 20/20 exit 0 | exit 0，`Matched: 20/20`，nominal verdicts 全不变（含固定 TR-15 `SAFE_REAUTH_REQUIRED`、固定 TR-17…TR-19 `BLOCK_INVALID_CONFIGURATION`）（`logs/08-cli-fixed-trall.stdout`） | 通过 |
| 有缺陷 TR-20 仍 `LEAK_DETECTED` exit 1 | 单跑 exit 1：`TR-20 dest=B verdict=LEAK_DETECTED`，B 2/2/true（`logs/14-cli-defective-tr20.stdout`） | 通过 |
| Oracle 交叉对照重跑 20/20 | `rows=20 canonMismatches=0 actionMismatches=0 issuerMismatches=0`，exit 0（`logs/20-oracle-crosscheck.stdout`） | 通过 |
| `npm test` 全绿 | 270/270，exit 0（`logs/02-npm-test.stdout`） | 通过 |
| F-10：提示文案跟随实际退出码 | 有缺陷 TR-17/18/19/TR-15 单跑（exit 1）打印新版 exit-1 提示；有缺陷 TR-01 单跑（exit 0，`SAFE_SAME_RESOURCE`）不打印（`tests/unit/report.test.ts` 新用例断言；CLI 日志核对） | 通过 |

## 6. Oracle 重核结果

方法：复制 `handoffs/T002/coordinator-crosscheck.mts` 为
`handoffs/FIX-F01/logs/coordinator-crosscheck-fixf01.mts`，仅把两处硬编码
路径改指本 worktree（core 导入与 `evidence/oracle/expected-bindings.json`），
**未改主工作区文件**。结果：20 行 canonical/action/issuer 全 OK，
`rows=20 canonMismatches=0 actionMismatches=0 issuerMismatches=0`，exit 0。
预期：binding 动作未变，Oracle 表未改，重核应 20/20——实测一致。

## 7. 过程中遇到的问题（均已解决，如实记录）

1. **首轮 `npm test` 269/270**：我新增的 TR-15 CLI 用例断言报告行 `destination.fakeTokenMatched === false`，实测为 `true`——断言本身写错：报告行的 destination 是场景目的地 A（Token 确实在 A 被观测到），B 0 请求体现在 CLI 逐行打印的 `B: requests=0 … fakeTokenMatched=false`。已修正用例（断言 A 行 matched=true + CLI 输出含 B 0/0/false），重跑 270/270。
2. **首轮 `test:e2e` 1/8**：Playwright webServer 报 `EADDRINUSE 127.0.0.1:4173`（端口被占），与本次改动无关；查时端口已空，重跑后 7/8。
3. **次轮 `test:e2e` 7/8（键盘用例）**：新增的 `REAUTH_BYPASSED` 过滤按钮使 Tab 步数由 30 步变为 31 步（实测 tab-walk 脚本确认：6 过滤 + 20 行 + 报告链接/按钮 + 可聚焦预览 + wrap 后 Run suite 在第 31 次 Tab；旧预算 30 步刚好够用），超出用例 30 步预算。机制与 verdict 逻辑无关；把该用例第二段循环上限改为 40 步并附注释。临时 tab-walk 脚本已删，未留文件。重跑 8/8。
4. **`pkill` 自杀**：清 4173 端口时 `pkill -f` 模式命中自身 exec 会话命令行，会话被 SIGTERM（已知坑，见 AGENTS.md）。事后用 `ss` 核实端口已空、UI 服务器已无残留；无文件损失。

## 8. 提交与交接包

- 交接包：`handoffs/FIX-F01/`（task-card.md、input-commit.txt、output-commit.txt、changed-files.txt、commands.txt、stdout.log、stderr.log、exit-codes.txt、test-summary.json、handoff.md、logs/ 下按命令分的日志 + Oracle 脚本副本）。
- 输出 commit：见 `output-commit.txt`。其后另有一笔 bookkeeping 提交（仅写 output-commit.txt、changed-files.txt 与 PROGRESS.md FIX-F01 行），内容不含源码改动。
- 日志 Token 明文检查：`stdout.log` / `stderr.log` 及全部 `logs/` 经 grep 核实不含任何 Token 值（0 命中；唯一含 token  pattern 字样的是 `verify:privacy` 自身输出的格式文档行，无值）。
- WINDOWS_NOT_TESTED。Simulator-only 非完整 MVP 状态未改动、未掩盖。

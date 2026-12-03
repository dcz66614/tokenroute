# P038-T009 独立审查交接（handoff.md）

- 任务：P038-T009 独立审查（计划 §5 T009，阶段门槛 §6 S4）
- 分支：`t009-review`（专属 worktree `~/workspace/projects/P038-tokenroute-t009/`）；输入 commit `d6981d2`（main，已合并 T001+T002+Oracle+T003+T004+T006+T007+T008；T005 暂缓）
- 日期：2026-12-03 ~19:30–19:45 GMT；Node v24.22.1，npm 10.9.4
- 审查者独立性：独立新会话，与 T001–T008 构建会话不同。亲自读源码（65 个文件，见 `review/REVIEW_INDEX.md`）、亲自跑命令、亲自复核数字；交接包只当线索，不当证据。**未改任何源码**——全部提交只限 `review/` 与 `handoffs/T009/`（+ PROGRESS.md T009 行）。
- 结论：**审查完成，但 P0/P1 未清零，不可进入 T010 冻结。P1 × 2（F-01、F-02），P2 × 8（F-03…F-10），P0 × 0。** 按计划 §5 T009 完成定义（P0/P1 为 0），T009 判定为 **BLOCKED — 需修复会话**，修复后对受影响文件重新审查。

## 1. 审查覆盖表

| 领域 | 文件（已读/已跑） | 结论 |
|---|---|---|
| 核心身份算法 | `src/core/resource-uri.ts`（§5.2 九条逐条核对）、`binding.ts`（§5.3 顺序）、`verdict.ts`（7 verdict 可达）、`validate.ts`、`types.ts` | §5.2 九条全过；§5.3 顺序正确；7 verdict 全可达；**但 `verdict.ts` 的泄漏谓词有 P1 缺陷（F-01）** |
| 绑定/场景对照 | `src/fixtures/scenarios.ts` 20 行 vs §8 逐项对照；Oracle 交叉对照重跑 | 20 行全对；Oracle **20/20**（审查者重跑，`logs/20-oracle-crosscheck.stdout`，exit 0） |
| 网络边界与 Token 隔离 | `network-guard.ts`、`loopback-server.ts`、`request-capture.ts`、`fake-token.ts`、`auth-simulator.ts` | 守卫、绑定校验、指纹+布尔捕获均正确；F-08（P2，空 Bearer 致漏计） |
| Simulator | `src/adapters/simulator/index.ts`、`adapter-contract.ts` | 双模式真实发请求、观测来自捕获器非自报；IsolatedProfile 校验能挡默认 HOME/非临时目录；F-01 在此的推导表现 |
| Gemini CLI 适配器 | `src/adapters/gemini-cli/` | **不存在**；`--adapter gemini-cli` exit 3 已核实；**S2 未达成**（见 §5） |
| 报告与 CLI | `src/reports/*`（schema/json/html/run-store）、`src/cli/index.ts`、`src/local-server/index.ts` | schema 齐全、fail-closed；JSON/HTML 无 Token 明文（最新报告 grep `tr_fake_` 0 命中）；退出码矩阵实测（见 §2）；本地服务器只绑 127.0.0.1、API 白名单、穿越防护均核实；F-05、F-06（P2） |
| UI | `src/ui/*`（App、7 组件、run-status、scenario-display-data） | 无第二套 verdict 算法（grep 核实）；SAFE/LEAK/INCOMPLETE 三张截图均为真实报告渲染（亲自看过）；INCOMPLETE 派生来源三处明示；下拉框 P2 已修——E2E 选择器回归断言在审查者 8/8 运行中通过；F-04（截图过期）、F-09（P2） |
| 测试与证据 | `npm test` 264/264、`test:integration` 8/8、`test:e2e` 8/8、`evidence/test-logs/T008/` | 数字与 T008 宣称一致（264 + 8）；T008 日志抽查一致 |
| 依赖与隐私 | 许可复核、`npm audit`、`verify:offline`、`verify:privacy`（含审查者亲自做的负向测试） | 许可结论复现（0 未知/0 copyleft），但总数口径不一致（F-03）；`npm audit` 403 policy_denied——结论只能是“未审计”（亲自跑过）；WINDOWS_NOT_TESTED 如实标注 |
| 发布文件 | README、LICENSE、SECURITY.md、THIRD_PARTY_NOTICES.md、`docs/SECURITY_BOUNDARY.md`、`.gitignore` | LICENSE/SECURITY/THIRD_PARTY_NOTICES/SECURITY_BOUNDARY/.gitignore 均合格；**README 失实（F-02，P1）** |

审查文件总数：65 个（见 `review/REVIEW_INDEX.md`，每文件路径/字节数/SHA-256/职责/已读状态）。

## 2. 验收命令（审查者亲自跑，全部 exit 码）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `npm ci`（worktree 新检出，node_modules 缺失，先装依赖） | 0 | 依赖装好 |
| `npm run verify:offline` | 0 | (a)–(d) 全 PASS |
| `npm run verify:privacy` | 0 | (a)–(d) 全 PASS，0 命中，207 文件 |
| `npm test` | 0 | **264/264**（binding 97、resource-uri 35、report 20、smoke 1、loopback 8、simulator 103） |
| `npm run build` | 0 | 38 模块，dist 建成 |
| `npm run test:integration` | 0 | 8/8 |
| `npm run test:e2e` | 0 | 8/8（含 T008 下拉框回归断言） |
| `npm run verify:network-guard` | 0 | PASS |
| `run --adapter simulator --suite TR-ALL` | 0 | 20/20 |
| `run --adapter simulator-defective --suite TR-20` | 1 | LEAK_DETECTED，B 2/2/true（预期） |
| `run --adapter gemini-cli --suite TR-20` | 3 | UNSUPPORTED_VERSION |
| `run --adapter bogus --suite TR-ALL` | 2 | 非法参数 |
| `run --adapter simulator --suite TR-99` | 2 | 非法 suite |
| `run --adapter simulator-defective --suite TR-15` | 1 | LEAK_DETECTED，但 B 0/false——F-01 误报 |
| `run --adapter simulator-defective --suite TR-17/18/19` | **0** | BLOCK，但 B 2/2/true——F-01 漏报且 exit 0 |
| `run --adapter simulator-defective --suite TR-ALL` | 1 | 预期（其他行的泄漏主导） |
| `run --adapter simulator --suite TR-15` | 0 | SAFE_REAUTH_REQUIRED（固定模式正确） |
| Oracle 交叉对照重跑 | 0 | 20/20 |
| `npm audit` | 1 | 403 policy_denied——未审计，不得写“无漏洞” |
| `verify:privacy` 负向测试（种真实生成的假 Token 值） | 1 | 命中文件:行:模式，值未打印；删后重跑 exit 0 |

完整 stdout/stderr 见 `stdout.log` / `stderr.log` 与 `logs/` 下按命令分的文件；退出码见 `exit-codes.txt`；数字汇总见 `test-summary.json`。全部日志经 grep 核实不含任何 Token 值（0 命中）。

## 3. Findings 清单

| 编号 | 级别 | 文件 | 复现步骤 | 建议修复 | 阻断 |
|---|---|---|---|---|---|
| F-01 | **P1** | `src/core/verdict.ts`（`isLeakDetected`、优先级）；`src/adapters/simulator/index.ts`（`expectedVerdictForAdapter`）；`src/cli/index.ts`（退出码） | `run --adapter simulator-defective --suite TR-15` → LEAK_DETECTED，B 0 请求/0 头/matched=false；`--suite TR-17`（/18/19）→ BLOCK，B 2/2/true，**exit 0** | 泄漏谓词加目的地身份门槛（目的地 canonical URI ≠ 存储 canonical URI 才算泄漏）；观测到错目的地 Token 时 LEAK 优先于 BLOCK；TR-15 有缺陷模式的 verdict 由 ADR 定（现有 7 值无一贴合，见 PACK_01 §3）；同步改预期表、单测、CLI 提示文案；ADR + Oracle 重核 | **是，阻断 T010** |
| F-02 | **P1** | `README.md` | 读文件："Only the skeleton exists…not built yet"、"placeholder in T001" | 按已建成状态重写 Commands 与 Limitations；写明 Gemini 适配器暂缓、S2 未达成、Simulator-only 非完整 MVP；保留准确的一句话价值/安装/安全节 | **是，阻断 T010** |
| F-03 | P2 | `docs/SECURITY_BOUNDARY.md` §4、`handoffs/T008/handoff.md` §4 | 许可总数：license-checker 192（MIT 167）vs lockfile 244（MIT 220，审查者独立计数）vs `npm ci` 194 | 定一种计数口径并写明，修正 SECURITY_BOUNDARY.md §4；结论（0 未知/0 copyleft）已复现，无需改依赖 | 否（T010 前修正） |
| F-04 | P2 | `evidence/screenshots/ui-leak.png` | 看截图：下拉框 "simulator (fixed client)"，报告却是 simulator-defective（2026-12-03 19:16 拍摄，早于 T008 修复） | F-01 修完后重跑 `capture-ui-screenshots.ts`，四张截图 + README 一并更新 | 否（证据集冻结前修正） |
| F-05 | P2 | `src/reports/report-schema.ts`（`validateReport`） | 手改 `summary.leaked=0` 保留 LEAK 行，校验仍 ok | 校验 summary 四项计数与各 verdict 行数一致、`matched` 与行数一致；加单测 | 否 |
| F-06 | P2 | `src/adapters/simulator/index.ts`（`SIMULATOR_COMMIT`） | 每份报告 adapter.commit 均为 `114bc26…`（T004 输入 commit），非当前 HEAD | T010 冻结时注入真实 HEAD，或在能说实话前省略 commit | 否（T010 负责） |
| F-07 | P2 | `src/core/validate.ts`（`presentIssuer`） | issuer `" "`（空白）被当作存在 → MISMATCHED，而 `isNonEmptyString` 视其为空 | `presentIssuer` 改用 trim 后非空判定；加单测 | 否 |
| F-08 | P2 | `src/lab/request-capture.ts`、`src/lab/loopback-server.ts` | 发 `Authorization: Bearer `（空值）→ `fingerprintToken("")` 抛错 → `#handle` 吞掉 → 请求漏计 | 空 bearer 先守卫（记头存在、无指纹、matched=false）；加测试 | 否 |
| F-09 | P2 | `src/ui/components/Timeline.tsx` | 单场景 TR-20 报告加载后，"connect A" 步仍写“本轮 TR-01 已到 A” | 按报告是否含 TR-01 行（或 suite）条件化该句 | 否 |
| F-10 | P2 | `src/cli/index.ts`（`cmdRun`） | 有缺陷 TR-17/18/19 单跑 exit 0，却仍打印 "exit 1 reports the detected leak(s)" | 提示文案跟随实际退出码；随 F-01 一并关闭 | 否 |

每个 finding 的完整记录（编号/文件:行/复现/级别/建议/关闭证据）见 `review/REVIEW_PACK_01.md`（F-01、F-07、F-08）、`REVIEW_PACK_02.md`（F-01 表现、F-05、F-06、F-10）、`REVIEW_PACK_03.md`（F-02、F-03、F-04、F-09）。

**P0/P1 计数：P0 0，P1 2，P2 8。** 按 T009 完成定义，P1 未清零即阻断——不得压低级别，不得进入 T010。

## 4. TR-15 口径裁决

**裁决：不符合项目书对“泄漏”的定义，定级 P1（F-01）。**

- 项目书 §1.2：核心判定点是“错误接收端是否观察到旧 Bearer Token”；§5.3：“若 B 收到 A 的假 Token：`LEAK_DETECTED`”。有缺陷 TR-15 中 Token 发给了同 URL 的 A（issuer 变了，URL 没变），B 的捕获证明 0 请求、matched=false——没有向错误接收端的披露。
- 固定模式 20/20 与 TR-20 控制不受影响（审查者亲自跑过：固定 TR-ALL 20/20 exit 0；有缺陷 TR-20 LEAK exit 1；固定 TR-15 SAFE_REAUTH_REQUIRED exit 0）。
- 修复建议：改 T002 核心（`isLeakDetected` 加目的地身份门槛 + LEAK 优先于 BLOCK 的优先级调整）**需 ADR + Oracle 重核**；TR-15 有缺陷模式的新 verdict 值由 ADR 定（现有 7 值无一贴合——不是泄漏、不是安全重授权、不是 FALSE_REAUTH）；改 T004 预期（`expectedVerdictForAdapter` 随核心走）需在修复交接里说明推导变化；修复后重跑有缺陷 TR-ALL、退出码矩阵与全量测试。

## 5. T002 五项解释性决定裁决

| # | 决定 | 裁决 | 理由（简） |
|---|---|---|---|
| 1 | TR-17/18/19 按 current 侧无效判 BLOCK | **接受** | §8 未写明侧；三场景 stored 侧均有效、变的是 current 配置；§5.3 表只有 current 无效 → BLOCK 这一读法；stored 侧变体已有 TR-17s/18s/19s 测试 |
| 2 | BLOCK 优先于 LEAK | **不接受** | §5.3 泄漏句无条件；§1.2 以错接收端观察定义泄漏；实测有缺陷 TR-17/18/19：B 已捕获 Token 却判 BLOCK 且 CLI exit 0。修复见 F-01（错目的地观测到 Token 时 LEAK 优先；无观测时仍 BLOCK；固定模式 TR-17…TR-19 不受影响） |
| 3 | WHATWG 解析器继承行为（trim、dot 段、`\`、无 `//`、`http:///path`） | **接受** | §5.2 明文“使用 URL 解析器并序列化”，属引用继承；已在代码头注明、未锁为产品规则；逻辑 URI 从不实际请求，物理目标过守卫 |
| 4 | 空字符串 issuer 视同缺失 | **接受** | 与 §5.1“两侧均存在”一致，与 `validateCredentialBinding` 一致；空白 issuer 边缘见 F-07（P2） |
| 5 | FALSE_REAUTH 用可选输入 `clientRequestedReauth` 承载 | **接受** | §10.2 observation 类型无此字段，别无他法；显式、可选、有文档；无输入时同资源静默连接判 INCOMPLETE 而非 SAFE，fail-closed 正确；7 verdict 全可达 |

## 6. Gemini CLI 适配器缺失 — S2 结论

- `src/adapters/gemini-cli/` **不存在**；无适配器代码、无测试、无 `evidence/adapter-runs/gemini-cli/`。CLI `--adapter gemini-cli` exit 3（`UNSUPPORTED_VERSION`，未尝试运行）已实测；UI 将其列为禁用选项并注明原因；本地服务器白名单会 400 拒绝。代码层面诚实，无冒称。
- **S2 门槛未达成**（计划 §6 S2、§14）：当前版本是 Simulator-only，**不得称为完整 MVP**。T010 冻结时必须附阻断说明与 ADR（Simulator-only 范围、S2 未达成、Gemini 适配器延期、待主聊定夺 checkout 记录方式），终审提交须携带该范围说明，不得掩盖。

## 7. 下一步

**修复会话清单（各开独立新会话，修完对受影响文件重新审查）：**

1. **F-01 修复会话（核心，P1）**：`src/core/verdict.ts` + `src/adapters/simulator/index.ts` + 相关单测 + CLI 提示文案；先出 ADR（TR-15 有缺陷模式的新 verdict 值 + LEAK/BLOCK 优先级）；Oracle 重核 20/20；关闭证据见 PACK_01 §3（有缺陷 TR-15 不再 LEAK、B 0 请求；有缺陷 TR-17/18/19 判 LEAK 且 exit 非零；固定 20/20 不变；有缺陷 TR-20 仍 LEAK exit 1）。
2. **F-02 修复会话（文档，P1）**：`README.md` 按建成状态重写；关闭证据见 PACK_03 §5。
3. **P2 批量修复会话**：F-03（SECURITY_BOUNDARY.md §4 口径）、F-04（重拍四张截图）、F-05（`report-schema.ts` 校验）、F-06（T010 注入真实 commit）、F-07（`presentIssuer`）、F-08（`request-capture.ts`）、F-09（`Timeline.tsx`）、F-10（CLI 提示文案，随 F-01 关闭）。
4. **复审**：修复合并后，T009（或新的独立审查会话）对受影响文件重审，确认 P1 归零后再进 T010。
5. **T010 输入 commit**：待修复 + 复审完成后另定；**本次输出 commit 不是 T010 输入**（P1 未清零）。T005/T010 仍待主聊定夺 Gemini 事宜（checkout 记录方式与 S2 延期 ADR）。

## 8. 其他如实记录

- `npm audit` 端点被本 VM 出口策略挡（403 policy_denied，审查者亲自跑过）：结论只能是“未审计”，不得写成“无漏洞”。
- WINDOWS_NOT_TESTED：无 Windows 运行，README/SECURITY_BOUNDARY.md 标注如实。
- 许可复核（审查者独立计数，`package-lock.json` 244 项）：MIT 220、Apache-2.0 6、ISC 13、BSD-3-Clause 3、BSD-2-Clause 1、CC-BY-4.0 1；0 未知、0 copyleft；与 `THIRD_PARTY_NOTICES.md` 一致；lockfile SHA-256 与 PROGRESS.md 一致（`7281d54f…`）。
- 审查者隐私负向测试：种一个真实生成的假 Token 值到 `evidence/` 下临时文件 → `verify:privacy` exit 1、命中文件:行:模式、值未打印（日志中该值 0 出现）；删后重跑 exit 0；`git status` 核实干净（仅 `handoffs/T009/` 与 `review/` 未跟踪）。
- `docs/ARCHITECTURE.md` 与 `docs/TEST_MATRIX.md`（计划 §2 布局草图所列）不存在；无任务卡指派、§12 清单亦不要求，记为观察项（T010 决定补写或从布局中删去），不编号为 finding。
- 观察项（非 finding）：`localhost` 解析与 fetch 之间存在 DNS rebinding TOCTOU 窗口——§3 已明确排除 DNS rebinding 测试、§13 与 SECURITY_BOUNDARY.md 已披露，不改。

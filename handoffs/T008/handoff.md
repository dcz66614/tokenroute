# P038-T008 — 全量集成与隐私门禁（交接）

- 任务：P038-T008（计划 §5 T008，阶段门槛 §6 S4）
- 分支：`t008-integration`；输入 commit `89a41c0`；输出 commit `5e7db5a999340d95d6ff1cdc5a7217c1daee8a92`
- 日期：2026-12-03 ~19:20–19:27 GMT；Node v24.22.1，npm 10.9.4；工作区 `~/workspace/projects/P038-tokenroute-t008/`
- 结论：7 条验收命令全部 exit 0；全量 264 vitest + 8 E2E 通过；两门禁已硬化为 fail-closed 并通过负向测试；无 P0/P1。

## 1. 验收命令（逐项退出码与测试计数）

| # | 命令 | 退出码 | 计数 |
|---|---|---|---|
| 1 | `npm run typecheck` | 0 | — |
| 2 | `npm test` | 0 | 264/264 通过（6 个文件：unit + integration + adapters） |
| 3 | `npm run test:integration` | 0 | 8/8 通过（`npm test` 的子集，单独重跑） |
| 4 | `npm run test:e2e` | 0 | 8/8 通过（含新增的下拉框回归断言） |
| 5 | `npm run verify:offline` | 0 | 检查 (a)(b)(c)(d) 4/4 通过 |
| 6 | `npm run verify:privacy` | 0 | 检查 (a)(b)(c)(d) 4/4 通过，secret 命中 0 |
| 7 | `npm run build` | 0 | 构建成功（1.58s，`dist/` 已生成） |

另跑集成证据：`run --adapter simulator --suite TR-ALL --format json` exit 0（20/20，`externalRequests=0`，报告 `run-20261203-192457-7b687a`）；defective TR-20 exit 1（预期：`LEAK_DETECTED`，B 2 请求 / 2 auth 头 / matched=true，报告 `run-20261203-192457-bd392f`）。验收后又各终跑一次两门禁（日志 12/13），仍全绿。日志：`evidence/test-logs/T008/01`–`13`。

## 2. 门禁硬化方法与检查项

### `verify:offline`（`scripts/verify-offline.ts`，T001 占位 → 真实门禁）
- (a) 启动真实 A/B loopback 服务器，核实监听地址确为 `127.0.0.1`、端口为真实临时端口、A/B 端口不同；停服后核实无残留监听。验收轮：A `:42459`、B `:36001`；终跑轮：A `:43227`、B `:37495`。
- (b) 跑一次固定模式 TR-ALL（真实 CLI），读回报告：CLI exit 0、20/20 matched、每行 matched、`externalRequests=0`、`tokenPlaintextPersisted=false`，并与 CLI stdout 的 `externalRequests=0` 守卫行交叉核对。
- (c) 经真实 `NetworkGuard` 主动尝试 `http://192.168.1.1/mcp` 与 `https://example.com/mcp`：两次均被 `NonLoopbackBlockedError` 在开 socket 前拒绝，`externalRequests=0`、`blockedRequests=2`；同一守卫的 loopback 往返 HTTP 200（证明守卫不是一律拒绝）。
- (d) 扫描 CLI 运行日志（stdout+stderr）：全部 URL 的 host 须为 loopback（`127.0.0.1`/`::1`/`localhost`），全部裸 IPv4 须为 `127.0.0.1`，不得出现 `example.com/org/net`。注：场景 issuer 字符串（`https://auth.example.test`，`.test` 保留域）是逻辑标识、从不实际请求，且不出现在 CLI 日志中，故不在 (d) 扫描范围内——已在脚本注释中说明。
- 任一失败即 exit 1 并打印失败项编号；无永远通过的路径。

### `verify:privacy`（`scripts/verify-privacy.ts`，T001 占位 → 真实门禁）
- (a) 用 T003 生成器在内存内重算 20 个场景的真实假 Token 值，扫描 `evidence/`、`handoffs/`、`.tokenroute/runs/`（全部运行报告）、`docs/`、`src/`、`tests/`、`scripts/`（除两门禁脚本本身，见下）及顶层 md，共 192 文件 / 17,396 行（终跑轮）：0 命中。
- (b) 通用秘密模式表（6 项）：`bearer-token`（`Authorization: Bearer <非占位值>`，`<...>`/`[...]` 占位除外）、`openai-key`（`sk-` + 20+ 字符）、`github-token`（`ghp_/gho_/ghu_/ghs_/ghr_/github_pat_`）、`aws-access-key`（`AKIA` + 16 大写字符）、`private-key`（PEM 私钥头）、`slack-token`（`xox[baprs]-`）。0 命中。
- (c) 模板字样 `tr_fake_<scenarioId>_<digest>` 本身不是泄漏（格式说明，无摘要值，不匹配具体值判定）：终跑轮出现 7 次，均计为模板、不计命中；门禁先验证模板串不等于任一生成值，再报告计数与方法。
- (d) 最新报告（终跑轮 `run-20261203-192612-5f6dad`）`tokenPlaintextPersisted === false`、20 个指纹均为 16 位小写 hex、除 `tokenFingerprint` / `tokenPlaintextPersisted` / 冻结布尔 `fakeTokenMatched` 外无其他含 "token" 的键、序列化报告不含任一 Token 值。无运行报告时 fail-closed（见负向测试）。
- 命中只报文件、行号与模式名，**不打印命中值**。排除说明：两门禁脚本本身被排除在扫描外（模式表以字面形式存在于其中是设计使然），排除已记入日志。
- 负向测试（均 exit 1，证明门禁不是摆设）：① 尚无运行报告时跑 privacy，因 (d) 失败 exit 1；② 种植一个真实 TR-07 Token 值到 `evidence/test-logs/planted-negative-test.txt`，检出 `[HIT] <文件>:1 pattern=fake-token-plaintext`、值未打印，exit 1，种植文件随后删除。③ 首轮还抓到一个门禁自身的过严判定：冻结 schema 布尔 `fakeTokenMatched` 含 "token" 被 (d) 误判，已把允许键修正为三项并重跑全绿（见 test-summary.json 的 negative_tests）。

## 3. Secret scan 结果

- 假 Token 明文：0 命中（20 值 × 192 文件）。
- 通用秘密模式：0 命中（6 模式 × 17,396 行）。
- 模板出现：7 次（格式说明，非泄漏）。

## 4. 依赖审查

- `npm audit`：exit 1——**不是漏洞**，是本 VM 出口策略挡了审计端点：`403 policy_denied`（`POST https://registry.npmjs.org/-/npm/v1/security/audits/quick`，规则 `zz_managed_internal_spaces_package_registries`）。未作任何审计结论，未 `--force` 修。日志 `10-npm-audit.log`。
- 许可复核（`license-checker`）：192 包——MIT 167、ISC 13、Apache-2.0 6、BSD-3-Clause 3、CC-BY-4.0 1、BSD-2-Clause 1、UNLICENSED 1。唯一 UNLICENSED 是 `tokenroute@0.1.0` 自身（根目录有 MIT `LICENSE` 文件，`private: true`），不是第三方依赖。0 copyleft，0 未知许可。
- 新增依赖：**0**。`package.json` 与 `package-lock.json` 与输入 commit 相比零改动（`git diff` 为空）；`npm ci` 装 194 包成功。

## 5. 清理测试（两种路径）

- 路径 B（失败结束）：defective TR-20（exit 1，`run-20261203-192457-bd392f`）→ `clean --run latest` exit 0 → 运行目录已删、`.tokenroute/tmp/` 0 项、`latest.txt` 已清。
- 路径 A（正常结束）：固定 TR-ALL（exit 0，`run-20261203-192528-bc3a6b`）→ `clean --run latest` exit 0 → 运行目录已删、`.tokenroute/tmp/` 0 项、`latest.txt` 已清。
- 清理后重跑 TR-ALL：exit 0（20/20，新报告 `run-20261203-192529-796a1c`），清理不影响下次运行。注：每次运行自身已清掉当次临时 profile（`cleanupOk`），故清理前 tmp 已是 0 项；`clean` 额外删运行目录。日志 `11-cleanup.log`。

## 6. P2 清单

| ID | 问题 | 状态 |
|---|---|---|
| P2-ui-adapter-selector（T007 留下） | LEAK 截图里适配器下拉框仍显示“simulator (fixed client)”而加载的报告是 simulator-defective（选择器未跟随已加载报告） | **已在 T008 小修并验证**：`src/ui/App.tsx` 初始加载时按报告 `adapter.id` 同步选择器（5 行，仅接受 `simulator` / `simulator-defective`）；`tests/e2e/ui.spec.ts` 加回归断言（defective 报告加载后 `#adapter-select` 值为 `simulator-defective`）；E2E 8/8 全绿。复现：`/?run=<defective runId>` 后读下拉框值。 |

无其他 P2 发现。

## 7. 缺陷归属表

| 缺陷 | 归属 | 处理 |
|---|---|---|
| 全量中无失败 | — | 无跨任务缺陷可记 |
| `npm audit` 端点被 VM 出口策略挡（403 policy_denied） | 环境/策略，非产品缺陷 | 只记录，不修；T009/T010 可在允许审计端点的环境重跑 |
| 门禁首轮过严判定 `fakeTokenMatched`（见 §2） | T008 自身 | 已在本任务内修正并重跑全绿 |

冻结接口零改动：`src/core/*`、`src/reports/report-schema.ts`、`src/adapters/adapter-contract.ts`、`package.json`、`package-lock.json` 与输入 commit 相比无 diff；未发现需 ADR 的核心接口错误，故未新建 ADR。`PROJECT_BOOK.md`、`IMPLEMENTATION_PLAN.md` 未动。

## 8. 其他交付

- `docs/SECURITY_BOUNDARY.md`：威胁边界（只测本地凭据路由回归；不保证抵御恶意本机进程/已被攻陷的 OS/DNS rebinding/域名接管/被窃真实 Token；不证明服务器端 audience 校验；loopback 隔离是产品门槛不是形式化沙箱证明）、硬性规则（假 Token、loopback、临时 profile、只存指纹）、TR-15 口径说明（引用 `PROGRESS.md` 已知口径，未重写定义）、WINDOWS_NOT_TESTED。
- 截图：`evidence/screenshots/` 4 张齐全（`ui-pre-run.png`、`ui-safe.png`、`ui-leak.png`、`ui-incomplete.png` + README.md，来源说明见该 README；T008 未重拍，内容未变）。
- 证据日志：`evidence/test-logs/T008/`（01–13 号日志 + 两个跑批脚本 + exit-codes.txt）。注意：`.log` 被根 `.gitignore` 的 `*.log` 忽略，本任务用 `git add -f` 强制入库（证据是有意保留的）；`handoffs/T008/*.log` 本就被 `!handoffs/**/*.log` 豁免。

## 9. 下一步（T009 输入）

- T009 输入 commit：`5e7db5a999340d95d6ff1cdc5a7217c1daee8a92`（本任务输出 commit，即工作内容所在 commit；交接包与 PROGRESS.md 更新在最终 commit `0db4adb`）。
- T009 注意：① 两门禁是 fail-closed 真门禁，改动它们须重跑负向测试；② `npm audit` 在本 VM 仍会被策略挡，T009/T010 若需审计结论请换可达审计端点的环境；③ TR-15 口径待 T009 独立审查与终审裁决（动核心须 ADR + Oracle 重核）；④ T005 仍暂缓（等主聊定夺 Gemini checkout 记录方式），Simulator-only 不得称为完整 MVP。

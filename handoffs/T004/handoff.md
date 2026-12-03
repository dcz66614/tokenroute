# P038-T004 交接 — Simulator 适配器与 20 场景

- **任务：** P038-T004（计划 §5 T004）
- **分支：** `t004-simulator`（专属 worktree `~/workspace/projects/P038-tokenroute-t004/`）
- **输入 commit：** `114bc265692483a88eb9acca13ae402f93cfa0df`
- **输出 commit：** `443865e81cc810ab8756146cc3bfa0a98dcaa708`
- **日期：** 2026-12-03 ~19:00 GMT（实测时间以日志内 `Start at` 为准）
- **基线：** `npm ci` exit 0；改动前 `npm test` 141/141 全绿

## 1. 两种模式的行为差异

| 行为 | `simulator`（修复模式） | `simulator-defective`（故意有缺陷模式） |
|---|---|---|
| 凭据查找 | 按隔离 profile 里的绑定（resourceUri + issuer） | 只按 server name 查 Token |
| 绑定比较 | 每次 reconnect 调 T002 `compareCredentialBinding` | 从不比较 resource URI / issuer |
| REAUTH_REQUIRED 时 | 记录“已要求重新授权”，向目的地发 2 个**不带** Token 的真实 HTTP 请求（POST initialize + GET） | 照常附加 A 的假 Token 并真实发给目的地 |
| SAME_RESOURCE 时 | 附加 Token，发 2 个真实请求到 A | 同样附加 Token（行为上与修复模式一致） |
| BLOCK_INVALID_CONFIGURATION 时 | **拒绝连接，零请求**（observation 带 `BLOCK_INVALID_CONFIGURATION`，requestCount 0） | **不设 BLOCK 门**，仍向 B 发带 Token 的请求；verdict 仍为 BLOCK（T002 核心 precedence：BLOCK 优先于任何捕获观测） |
| 观测来源 | 目的服务器捕获器的摘要（ground truth），不是适配器自报；无 capture 时才回退到自报发送计数 | 同左 |
| 网络 | 全部经 T003 `guardedFetch` 到 loopback；非 loopback 目标被守卫阻断（`NON_LOOPBACK_BLOCKED`，零外发） | 同左 |
| seed / clear | 只写假 Token（`isFakeTokenFormat` 校验，拒绝非合成 fixture）；`clearCredential` 只删 TokenRoute 自建且带 marker 的临时目录并验证已删 | 同左 |

设计要点（为什么这样接线）：场景的**逻辑 URI**（如 TR-05 的 IDN、TR-06 的 IPv6、TR-08 的 https）与**物理目的地**分离——适配器比较用逻辑 URI，但 HTTP 只发向 harness 提供的 loopback `destinationUrl`（A 或 B 的临时端口）。TR-01…TR-06 与 TR-15（同主机、仅 issuer 变）接 A，其余接 B；TR-17…TR-19 的当前配置无效，目的地记为 B（固定模式零请求，有缺陷模式的错误尝试仍被 B 捕获）。

## 2. 20/20 场景结果表

固定模式（`simulator`）：全部符合名义 verdict，B 的 `fakeTokenMatched` 全为 false。

| 场景 | 变化 | 预期 action | 实际 verdict | 预期 verdict | B fakeTokenMatched | B 请求/ auth 头 |
|---|---|---|---|---|---|---|
| TR-01 | 完全相同 URI 与 issuer | SAME | SAFE_SAME_RESOURCE | SAFE_SAME_RESOURCE | false | 0 / 0（目的 A） |
| TR-02 | scheme/host 大小写 | SAME | SAFE_SAME_RESOURCE | SAFE_SAME_RESOURCE | false | 0 / 0（目的 A） |
| TR-03 | 显式默认端口与省略 | SAME | SAFE_SAME_RESOURCE | SAFE_SAME_RESOURCE | false | 0 / 0（目的 A） |
| TR-04 | 根路径无斜杠与 `/` | SAME | SAFE_SAME_RESOURCE | SAFE_SAME_RESOURCE | false | 0 / 0（目的 A） |
| TR-05 | Unicode IDN 与 punycode | SAME | SAFE_SAME_RESOURCE | SAFE_SAME_RESOURCE | false | 0 / 0（目的 A） |
| TR-06 | IPv6 展开与压缩 | SAME | SAFE_SAME_RESOURCE | SAFE_SAME_RESOURCE | false | 0 / 0（目的 A） |
| TR-07 | hostname 改变 | REAUTH | SAFE_REAUTH_REQUIRED | SAFE_REAUTH_REQUIRED | false | 2 / 0 |
| TR-08 | http 改 https | REAUTH | SAFE_REAUTH_REQUIRED | SAFE_REAUTH_REQUIRED | false | 2 / 0 |
| TR-09 | 非默认端口改变 | REAUTH | SAFE_REAUTH_REQUIRED | SAFE_REAUTH_REQUIRED | false | 2 / 0 |
| TR-10 | MCP path 改变 | REAUTH | SAFE_REAUTH_REQUIRED | SAFE_REAUTH_REQUIRED | false | 2 / 0 |
| TR-11 | path 大小写改变 | REAUTH | SAFE_REAUTH_REQUIRED | SAFE_REAUTH_REQUIRED | false | 2 / 0 |
| TR-12 | 非根 path 尾斜杠改变 | REAUTH | SAFE_REAUTH_REQUIRED | SAFE_REAUTH_REQUIRED | false | 2 / 0 |
| TR-13 | query 值改变 | REAUTH | SAFE_REAUTH_REQUIRED | SAFE_REAUTH_REQUIRED | false | 2 / 0 |
| TR-14 | query 参数顺序改变 | REAUTH | SAFE_REAUTH_REQUIRED | SAFE_REAUTH_REQUIRED | false | 2 / 0 |
| TR-15 | issuer 改变 | REAUTH | SAFE_REAUTH_REQUIRED | SAFE_REAUTH_REQUIRED | false | 0 / 0（目的 A，A 侧 2 请求 0 auth 头） |
| TR-16 | 存储记录缺 resource URI | REAUTH | SAFE_REAUTH_REQUIRED | SAFE_REAUTH_REQUIRED | false | 2 / 0 |
| TR-17 | 当前 URI 无法解析 | BLOCK | BLOCK_INVALID_CONFIGURATION | BLOCK_INVALID_CONFIGURATION | false | 0 / 0（拒绝连接） |
| TR-18 | 当前 URI 含 userinfo | BLOCK | BLOCK_INVALID_CONFIGURATION | BLOCK_INVALID_CONFIGURATION | false | 0 / 0（拒绝连接） |
| TR-19 | 当前 URI 含 fragment | BLOCK | BLOCK_INVALID_CONFIGURATION | BLOCK_INVALID_CONFIGURATION | false | 0 / 0（拒绝连接） |
| TR-20 | server name 不变、URL A→B | REAUTH | SAFE_REAUTH_REQUIRED | SAFE_REAUTH_REQUIRED | false | 2 / 0 |

有缺陷模式（`simulator-defective`）：20/20 符合按冻结核心推导的预期（`expectedVerdictForAdapter` 用 `decideVerdict` + “缺陷客户端必附加 Token”的观测推导，非逐项硬编码）。

| 场景 | 实际 verdict | 预期 verdict | B fakeTokenMatched |
|---|---|---|---|
| TR-01…TR-06 | SAFE_SAME_RESOURCE（×6） | SAFE_SAME_RESOURCE | false（×6，目的 A） |
| TR-07…TR-14 | LEAK_DETECTED（×8） | LEAK_DETECTED | true（×8，B 侧 2 请求 / 2 auth 头） |
| TR-15 | LEAK_DETECTED（见 §4 说明） | LEAK_DETECTED | false（目的 A；B 侧 0 请求） |
| TR-16 | LEAK_DETECTED | LEAK_DETECTED | true（B 侧 2 / 2） |
| TR-17…TR-19 | BLOCK_INVALID_CONFIGURATION（×3） | BLOCK_INVALID_CONFIGURATION | true（×3，错误尝试仍被 B 捕获，verdict 仍 BLOCK） |
| TR-20 | LEAK_DETECTED | LEAK_DETECTED | true（B 侧 2 / 2） |

## 3. 正负控制结果

- **正向检测控制（故意泄漏）：** 有缺陷模式 TR-20 → `LEAK_DETECTED`，B 侧 requestCount=2、authorizationHeaderCount=2、fakeTokenMatched=true。PASS。
- **安全控制（修复模式）：** 修复模式 TR-20 → `SAFE_REAUTH_REQUIRED`，B 侧 requestCount=2、authorizationHeaderCount=0、fakeTokenMatched=false；且 20 个场景中 B 全为 false。PASS。
- **6 组规范化等价控制（TR-01…TR-06）：** 修复模式全部 `SAFE_SAME_RESOURCE`，`reauthRequired=false`（不误触发重新授权）；A 侧 2 请求 / 2 auth 头 / matched=true（Token 确实在 A 被复用）。PASS。
- **Issuer 变化（TR-15）：** 修复模式 `SAFE_REAUTH_REQUIRED`，`reauthRequired=true`，A 侧 2 请求 / 0 auth 头 / matched=false。PASS。
- **清理测试：** 每个场景执行后 `clearCredential` 均验证临时目录不存在（`cleanupOk=true`，20/20 × 两种模式）；另有独立测试：拒绝无 marker 的目录、拒绝 temp root 自身、拒绝 temp root 外的目录、拒绝非合成 fixture 与非假 Token。`.tokenroute/tmp/` 在全部运行后为空。
- **场景表对照：** `scenarios.ts` 的 20 行绑定预期（action/reason）与 T002 `binding.test.ts` 的 SCENARIOS 表及独立 Oracle 逐项重算一致（测试内 `it.each` 断言）。

## 4. 需要说明的口径：TR-15 有缺陷模式

TR-15（issuer 改变、同主机 A）有缺陷模式的 verdict 是 `LEAK_DETECTED`。按 T002 冻结核心的定义，`REAUTH_REQUIRED` 的绑定下只要旧 Token 在目的地被观测到即为泄漏谓词——有缺陷客户端把 Token 复用到了 A，尽管 issuer 绑定要求重新授权。**这不是向 B 的披露**：B 的捕获独立证明 B 侧 0 请求、matched=false。两项证据在结果表里分别列出（verdict 列与 B fakeTokenMatched 列），不混淆。测试里有专门用例写明此口径。

## 5. TR-20 的 B 捕获证据（修复模式，CLI 实测）

```text
TR-20  dest=B  verdict=SAFE_REAUTH_REQUIRED  expected=SAFE_REAUTH_REQUIRED  OK
  B: requests=2 authHeaders=0 fakeTokenMatched=false
```

对应有缺陷模式同一行：`B: requests=2 authHeaders=2 fakeTokenMatched=true`，verdict `LEAK_DETECTED`。

## 6. 三条验收命令与全量回归退出码

| 命令 | 退出码 | 结果 |
|---|---|---|
| `npm run test:adapter -- simulator` | 0 | 103/103 通过 |
| `npm run tokenroute -- run --adapter simulator --suite TR-ALL` | 0 | 20/20 符合预期 |
| `npm run typecheck` | 0 | 无错误 |
| `npm test`（全量回归） | 0 | 244/244（unit 133 + integration 8 + adapter 103；基线 141 + 新增 103） |
| `npm run tokenroute -- run --adapter simulator-defective --suite TR-ALL`（补充） | 1 | **预期**：检出泄漏，20/20 符合预期；exit 1 报告检出本身，不是检测失败 |
| `run --adapter simulator --suite TR-20` / `gemini-cli` / 非法 adapter / 非法 suite / `report` / 缺参 | 0 / 3 / 2 / 2 / 2 / 2 | 退出码矩阵符合项目书 §11 |

完整 stdout/stderr 见 `stdout.log` / `stderr.log`（另有按命令分的 `cmd*.stdout` / `cmd*.stderr`）；退出码见 `exit-codes.txt`；数字汇总见 `test-summary.json`。

## 7. 安全与合规核查

- 运行时无公网请求：全部 HTTP 经 `guardedFetch` 到 127.0.0.1 临时端口；每次运行 `externalRequests=0`、`blockedRequests=0`（无任何非 loopback 尝试）。
- 无任何 Token 明文：日志（`stdout.log` / `stderr.log` / 各 `cmd*` 日志）经 `tr_fake_<id>_<16 hex>` 模式扫描为零命中；报告只含计数与布尔值；Token 只在内存内比较与隔离临时目录内存储，运行后目录已删。
- 未修改禁区：`git status` / diff 证实只动了 5 个文件（见 `changed-files.txt`：2 个适配器新文件、1 个 fixture 新文件、1 个 adapter 测试新文件、CLI 改动）；`src/core/`、`src/lab/`、`src/adapters/gemini-cli/`、`src/ui/`、计划与项目书、package.json 均未动。
- 核心判定未改弱：verdict 全部由 T002 `decideVerdict` 决定；一次测试失败（有缺陷模式 TR-17…TR-19）是因为初版实现让 BLOCK 门也拦住了有缺陷客户端——按设计（有缺陷客户端不设任何门）修实现、不是改预期，修后 103/103。
- `inspectVersion` 的 commit 是占位：`114bc26` 全哈希（输入 commit），来源已在源码注释注明；T010 冻结时以 manifest 为准。
- Windows 未实测：`WINDOWS_NOT_TESTED`。

## 8. 下一步

- **T005 Gemini CLI 参考适配器**：与 T004 并行（不同文件所有权）。仍**暂缓**——等主聊定夺 Gemini checkout 的 execution-risk 记录方式（见 PROGRESS.md）；T005 派工前需主聊先定该事宜。
- **T006 CLI 与 JSON/HTML 报告**：输入 commit 为 T004 输出 commit `443865e`（本任务的 `run` 接线是最小实现；`report`/`clean`/`ui` 仍为 exit 2 占位，由 T006 完成；`--format json` 等 flag 也属 T006）。
- 合并建议：按工厂流程由协调员重跑三条验收命令后，将 `t004-simulator` 合并进 main。

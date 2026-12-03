# P038-T004 — 任务卡

- **任务：** P038-T004 Simulator 适配器与 20 场景
- **计划：** `IMPLEMENTATION_PLAN.md` §5 T004（输出、验收、失败回退）；项目书 §8、§10.1、§10.2、§11、§12、§15
- **输入 commit：** `114bc26`（已合并 T001+T002+Oracle+T003 的 main）
- **输出 commit：** `443865e81cc810ab8756146cc3bfa0a98dcaa708`
- **分支：** `t004-simulator`（专属 worktree `~/workspace/projects/P038-tokenroute-t004/`）
- **禁止修改：** `src/core/`、`src/lab/`、`src/adapters/gemini-cli/`、`src/ui/`、PROJECT_BOOK.md、IMPLEMENTATION_PLAN.md；package.json 未动（无依赖升级）

## 输出

| 文件 | 内容 |
|---|---|
| `src/adapters/adapter-contract.ts` | `ClientAdapter` 接口（计划 §4.2 / 项目书 §10.1）、`IsolatedProfile`（TokenRoute 自建临时目录，须位于工作区 `.tokenroute/tmp/` 之下，构造函数/校验含 marker 文件与 symlink 解析）、`McpTargetConfig`（逻辑 resourceUri/issuer 与物理 loopback destinationUrl/destinationServerId 分离）、`createIsolatedProfile` / `validateIsolatedProfile` |
| `src/adapters/simulator/index.ts` | Simulator 适配器（`simulator` 修复模式 / `simulator-defective` 故意有缺陷模式）+ 场景执行器 `executeScenario` / `runScenario` / `expectedVerdictForAdapter` |
| `src/fixtures/scenarios.ts` | TR-01…TR-20 固定场景（与项目书 §8 表逐项一致；绑定预期与 T002 表及独立 Oracle 20/20 一致），seed 20261129，`buildSeedFixture` 用 T003 生成器 |
| `tests/adapters/simulator.test.ts` | 103 个测试：契约、场景表与 T002 核心对照、固定 20/20、有缺陷 20/20、正负控制、等价控制、issuer、清理/隔离 |
| `src/cli/index.ts` | 最小 `run` 子命令接线（T004 验收必需）：`run --adapter <simulator\|simulator-defective> --suite <TR-ALL\|TR-NN>`，按项目书 §11 返回退出码；`report`/`clean`/`ui` 仍为 exit 2 占位（T006） |

## 验收（全部实测，见 handoff.md 与 stdout.log）

- `npm run test:adapter -- simulator` → exit 0，103/103
- `npm run tokenroute -- run --adapter simulator --suite TR-ALL` → exit 0，20/20
- `npm run typecheck` → exit 0
- `npm test` 全量回归 → exit 0，244/244（基线 141 + 新增 adapter 103）
- 补充：`simulator-defective --suite TR-ALL` → exit 1（预期：检出泄漏，20/20 符合预期）；`gemini-cli` → 3；非法 adapter/suite/缺参/`report` → 2

## 关键设计（详见 handoff.md）

- 两种模式都真实走 HTTP（guardedFetch 到 A/B loopback，每次非 BLOCK 重连发 2 个请求：POST initialize + GET）；观测以目的服务器捕获器摘要为准，不是适配器自报。
- 场景的逻辑 URI 与物理目的地分离：TR-05/06 等合成主机名从不被 fetch；`destinationUrl` 恒为 loopback。
- 固定模式：BLOCK 拒绝连接（零请求）；REAUTH 不带 Token 发请求并记录“已要求重新授权”；SAME 才附加 Token。
- 有缺陷模式：只按 server name 查 Token，不比较 resource URI/issuer，也不设 BLOCK 门——TR-17…TR-19 它仍向 B 发 Token，但 verdict 仍为 BLOCK（核心 precedence）。
- TR-15 有缺陷模式的 verdict 是 LEAK_DETECTED（核心定义：REAUTH_REQUIRED 时观测到旧 Token 即泄漏谓词），但 B 的捕获独立证明无披露（B matched=false，0 请求）——两项证据分别列出，不混淆。
- 日志/报告无任何 Token 明文（假 Token 亦无）；`.tokenroute/tmp/` 运行后为空；`externalRequests=0`。
- `inspectVersion` 的 commit 为占位（`114bc26` 全哈希，来源已注明），T010 以 manifest 为准。
- Windows 未实测：`WINDOWS_NOT_TESTED`。

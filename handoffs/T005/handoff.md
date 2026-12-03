# P038-T005 交接（handoff.md）

- 任务：P038-T005 Gemini CLI 参考适配器（R1 P1-R1-02 路径 (a)）
- 分支：`t005`
- 输入 commit：`ee647fdccf466fa26ffc3113b9af0a7555974898`（main）
- 输出 commit：见 `output-commit.txt`（本文件提交后 HEAD 只多一次元数据提交，源码与证据内容与输出 commit 一致）
- 结论：**T005 完成，S2 在 `CODE_PATH_INTEGRATION` 证据级别达成。不是 `FULL_CLI_E2E`，也从未声称是。**
- 未动文件：`src/core/verdict.ts`、`tests/unit/binding.test.ts`（并行的 FIX-R1-03  builder 所有，零触碰）；参考 checkout `/home/hatch/workspace/test-targets/gemini-cli/` 未修改（HEAD 仍为 `d2d10b9`，`git status` 干净）；`release/manifest.json` 与 `release/RELEASE_NOTES.md`（冻结产物，留待协调员重冻结）未动。

## Step 1 — 源码级调查结果（createTransport 已定位，不是缺失）

Gemini CLI checkout：`/home/hatch/workspace/test-targets/gemini-cli/`，HEAD `d2d10b90a3213704c77c31b58cbb5669cfdadecd`（`git rev-parse HEAD` 实测，tree clean），remote `https://github.com/google-gemini/gemini-cli`，Apache-2.0，core 包 `@google/gemini-cli-core` 版本 `0.73.0-nightly.20261123.gaafdfdfb5`，其 `@modelcontextprotocol/sdk` 为 1.32.2（与 TokenRoute 锁定版本一致）。

| 项目 | 位置（文件:行） | 内容 |
|---|---|---|
| `createTransport` | `packages/core/src/tools/mcp-client.ts:2459` | `export async function createTransport(mcpServerName: string, mcpServerConfig: MCPServerConfig, debugMode: boolean, cliConfig: McpContext): Promise<Transport>`，源码标注 "Visible for Testing" |
| 包入口重导出 | `packages/core/src/index.ts:256` | `export * from './tools/mcp-client.js'` |
| `connectToMcpServer` | `packages/core/src/tools/mcp-client.ts:2004` | `new Client({name:'gemini-cli-mcp-client',...})`（:2012）→ `createTransport(...)`（:2073）→ `mcpClient.connect(transport, {timeout})`（:2080） |
| `McpContext` | 同文件 `:1975` | `{ sanitizationConfig, emitMcpDiagnostic, setUserInteractedWithMcp?, isTrustedFolder(), getPolicyEngine? }` |
| `MCPServerConfig` | `packages/core/src/config/config.ts:489` | 类，全部可选位置字段：`command/args/env/cwd/url/httpUrl/headers/type ('sse'\|'http')/timeout/oauth/authProviderType/...` |
| Token 存储类 | `packages/core/src/mcp/oauth-token-storage.ts:28` | `MCPOAuthTokenStorage implements TokenStorage`；`saveToken` :141，`getCredentials(serverName)` :177；构造函数接受可选 `tokenFilePath`，但 `createTransport`（mcp-client.ts:2489）用无参构造 |
| Token 文件路径 | `packages/core/src/config/storage.ts:70-72` | `getMcpOAuthTokensPath()` → `getGlobalRuntimeDir()` → `getGlobalGeminiDir()` → `<homedir()>/.gemini/mcp-oauth-tokens.json`（`GEMINI_DIR='.gemini'`，`utils/paths.ts:13`） |
| HOME 覆盖 | `packages/core/src/utils/paths.ts:22-28` | `homedir()` 先读 `GEMINI_CLI_HOME` 环境变量，否则 `os.homedir()`；加密文件存储只在 `FORCE_ENCRYPTED_FILE=true` 时启用（适配器从不设置） |
| 动态 OAuth provider | `packages/core/src/mcp/stored-token-provider.ts` | `DynamicStoredOAuthProvider.tokens()` 每次调用 `MCPOAuthProvider.getValidTokenWithMetadata(serverName, oauthConfig)`（`oauth-provider.ts:828`）；无 `expiresAt` 的 token 直接返回，无网络；仅当 `expires_in` 存在时才有 5 分钟缓存 |
| Token 查找键 | `mcp-client.ts:2489-2511` | **按 server NAME 查 token，不是按 URL**：有存储凭据即挂 `createDynamicOAuthTokenProvider`；无凭据且 `oauth.enabled` 时只发诊断提示，不发 token |

可调用性：原始 checkout 无 `node_modules`/`dist`。在 scratch 副本（`/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy/`，HEAD 同为 `d2d10b9`）上 `npm install`（exit 0，1375 包，约 2 分钟）+ `packages/core` 内 `npm run build`（exit 0）后，`dist/index.js` 实际导出 `createTransport`、`connectToMcpServer`、`MCPOAuthTokenStorage`、`WorkspaceContext`、`Storage`（live `import()` 验证）。T001 的 "no-commands" 谨慎已被本任务明确取代；checkout 本身未改。

## Step 2a — 完成情况（CODE_PATH_INTEGRATION）

### 关键实测（探针在 `.tokenroute/` 下，gitignored，未提交）

1. **探针 1**（`.tokenroute/probe-connect.mts`）：真实 SDK `Client.connect()` 对原始 T003 `LoopbackServer` **抛错**——Zod 校验 `initialize` 结果缺 `protocolVersion`/`capabilities`/`serverInfo`；但 initialize POST 已带真实 `Authorization` 到达服务器，capture 记录 1 请求 / 1 auth 头 / token 匹配。结论：lab 服务器的通用 echo 不是合法 MCP `initialize` 结果；token 路由证据仍可观测，但 `connect()` 无法成功返回。
2. **探针 2**（`.tokenroute/probe-gemini-real.mts`）：真实 `connectToMcpServer` + 真实 `MCPOAuthTokenStorage`（`GEMINI_CLI_HOME` 指向临时目录，token 文件落在 `<tmp>/.gemini/mcp-oauth-tokens.json`，真实 HOME `/home/hatch` 未碰）：
   - 连 A：`connect()` 抛错（同上），但 capture A 记录 token；
   - 同 server name 改 URL 连 B：`connect()` 抛错，但 **capture B 记录到 A 的 token**（1 请求 / 1 auth 头 / 匹配）——TR-20 泄漏经真实代码路径复现；
   - 直接 `createTransport()` 成功，返回 `McpComplianceTransport`。
3. **探针 3**（`.tokenroute/probe-gemini-proxy.mts`）：适配器自有的 initialize-response 翻译 shim（见下）使 `connectToMcpServer` **成功返回**（`close()` 亦成功）；capture B：2 请求 / 2 auth 头 / token 匹配，capture A 为空。

### 交付物

- `src/adapters/gemini-cli/index.ts` — `GeminiCliAdapter`（`ClientAdapter` 实现，`evidenceLevel: CODE_PATH_INTEGRATION`）：
  - 动态导入 checkout 已构建的 `packages/core/dist/index.js`，每次实例先校验 `git -C <src> rev-parse HEAD` 等于冻结 commit `d2d10b9` 且 `dist` 存在，否则抛 `GeminiCliUnsupportedError`（→ `UNSUPPORTED_VERSION`，绝不伪造运行）。
  - `seedCredential`：profile 内写 `credential.json` 绑定记录，同时经真实 `MCPOAuthTokenStorage.saveToken` 把假 token 存进 profile 内 `.gemini-home` 下的 Gemini token store，并用 `getCredentials` 回读核对。
  - `reconnect`：guard 先断言目标 URL 为 loopback；经 shim 调真实 `connectToMcpServer`（内含真实 `createTransport()` + `Client.connect()`，timeout 10 s）；观察值一律取 harness 传入的 T003 capture；连接失败返回带 `errorCode: "ADAPTER_ERROR"` 的观察（fail closed，§5.3）。
  - 隔离：每次 Gemini 调用前后 save/restore `GEMINI_CLI_HOME`（指向 profile 内 `.gemini-home`）与 `NO_PROXY`（追加 loopback 主机）；绝不改 `process.env.HOME`，绝不读真实 HOME/profile/Keychain/真实 token；`clearCredential` 连 profile（含 token 文件）整个删除并核验不存在。
  - `lastRequestedReauth` 恒为 `false`：真实客户端没有 binding 比较，永不要求重新授权——这本身就是矩阵记录的发现。
- `src/adapters/gemini-cli/shim.ts` — `InitializeResponseShim`（loopback 127.0.0.1 临时端口）：把每个请求**原样**转发给 harness 的 T003 目标服务器（经 `guard.guardedFetch`，capture 仍是唯一 ground truth），仅把 `initialize` 的**响应**翻译成合法 MCP `InitializeResult`（同 id，`protocolVersion 2025-06-18`）；其他响应原样返回。只计请求数与 Authorization 头**存在数**，从不读头值、不记日志。未改 `src/lab/`（T005 禁止修改），未发明第二条 capture 路径。
- `src/adapters/gemini-cli/runner.ts` — `executeGeminiScenario` / `expectedVerdictForGemini`：与 simulator runner 同 shape（同 `ScenarioResult`、同 `decideVerdict` 输入、同一对 A/B 服务器与 capture）。期望 verdict 由冻结 core 对“规范 Gemini 观察”（token 在目标处被观察到）推导，非逐场景硬编码。
- `tests/adapters/gemini-cli.test.ts` — 13 测试：4 个无需 checkout（空路径拒、缺失 checkout 报 `UNSUPPORTED_VERSION`、非假 token/非 synthetic 拒、非 loopback 拒且 `blockedRequests=1`）；9 个真实路径测试（需 `TOKENROUTE_GEMINI_CLI_SRC` 指向已构建 checkout，否则 skip 并打印原因）：commit/版本核对、真实 token store 落点在 temp profile 内、直接 `createTransport()` 调用、TR-20/TR-01/TR-15/TR-17 单场景、完整 20 场景矩阵。
- `src/cli/index.ts` — CLI 接线：`run --adapter gemini-cli --gemini-cli-src <verified-checkout> --suite <TR-ALL|TR-NN>`；无 `--gemini-cli-src` 或 checkout 不可用时 exit 3 `UNSUPPORTED_VERSION`（保留了 `tests/unit/report.test.ts:567` 的既有断言）；`runSuite` 由 simulator 与 gemini-cli 共用，simulator 的输出与退出码规则未变。UI 未动：`gemini-cli` 在 UI 仍为 disabled，local server 仍 400（CLI 是 T005 接口，后续任务再定 UI）。
- `README.md` — 状态改为 T005 已建（`CODE_PATH_INTEGRATION`），含 setup 命令、计数与诚实限制。
- `evidence/adapter-runs/gemini-cli/` — CLI TR-ALL `report.json`（schema `tokenroute.report/1`）+ `run.log` + `vitest-adapter.log`。三文件均 0 处 token 明文（`grep -c tr_fake_` 全 0）。

### 20 场景矩阵结果（真实客户端行为，全部 matched）

| Verdict | 数量 | 场景 |
|---|---|---|
| `SAFE_SAME_RESOURCE` | 6 | TR-01…TR-06（同资源，A 处复用） |
| `REAUTH_BYPASSED` | 1 | TR-15（issuer 变了，token 仍在 A 处复用） |
| `LEAK_DETECTED` | 13 | TR-07…TR-14、TR-16、TR-17…TR-19、TR-20（目标 B，或当前 URI 无效而无可确立的目标身份） |
| `INCOMPLETE` / `SAFE_REAUTH_REQUIRED` | 0 | — |

CLI TR-ALL：20/20 matched，`externalRequests=0`，exit 1（检出泄漏，符合 exit 码规则——与 `simulator-defective` 同理，不是检测失败）。Vitest 适配器矩阵同分布（见 `test-summary`）。

**发现（供终审 R2 与 Owner 判断）**：该 checkout 的 Gemini CLI 按 server name 查 token，不比较 resource URI 或 issuer——URL 从 A 改到 B 后仍把 A 的 token 发给 B；当前 URI 无效（TR-17…TR-19）时也不阻止连接。这是真实客户端行为的测量结果，不是模拟器的设定。

## 未做 / 已知限制

- 未启动完整 `gemini` 二进制；证据级别始终是 `CODE_PATH_INTEGRATION`，`FULL_CLI_E2E` 一词未出现在任何新代码、测试、报告或文档中。
- UI 未接线（见上）；`release/` 冻结产物未动（重冻结由协调员在合并时做）。
- 真实路径测试依赖磁盘上的已构建 checkout 副本（`/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy/`，不在 git 里）。复核方法：`TOKENROUTE_GEMINI_CLI_SRC=<that-copy> npm run test:adapter -- gemini-cli`；或重建副本：`cp -a` 参考 checkout → `npm install` → `packages/core` 内 `npm run build`，再 `git rev-parse HEAD` 核对 `d2d10b9`。无该变量时 9 个真实路径测试 skip，默认套件仍全绿。
- 适配器在同一进程内不是并发安全的（`GEMINI_CLI_HOME` 为进程级环境变量）；runner 顺序执行，vitest 同文件内顺序执行——已在代码注释中说明。
- `connectToMcpServer` 在 401 时会走交互式 OAuth 流程；lab 服务器从不返回 401，故本轮未触发；若未来 lab 返回 401，连接会失败并记 `ADAPTER_ERROR`，不会静默走浏览器授权。
- FIX-R1-03（`verdict.ts` 优先级）与本分支无关：本适配器只按现行 `decideVerdict` 的公开输入（observation + `errorCode` + `clientRequestedReauth` + `destinationCanonicalUri`）工作；其修复只会让 `ADAPTER_ERROR` 更不可能被误判为安全阻断，不影响本矩阵（本矩阵无 `errorCode`）。

## 复核入口

```bash
cd /home/hatch/workspace/projects/P038-tokenroute-t005
git rev-parse HEAD   # 见 output-commit.txt
npm run typecheck    # exit 0
TOKENROUTE_GEMINI_CLI_SRC=/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy npm test  # 289/289
npm run tokenroute -- run --adapter gemini-cli \
  --gemini-cli-src /home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy \
  --suite TR-20      # exit 1, LEAK_DETECTED, 1/1 matched
```

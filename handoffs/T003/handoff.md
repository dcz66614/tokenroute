# P038-T003 交接 — Loopback 实验室与假 Token

- 任务：P038-T003
- 分支：`t003-loopback-lab`（专属 worktree `/home/hatch/workspace/projects/P038-tokenroute-t003/`；主工作区未碰）
- 输入 commit：`5dcd4ae`（`5dcd4aeda74d87a5afa13db6471c54fcc5a32e89`，main = T001+T002+Oracle）
- 输出 commit：`cdcfd89`（`cdcfd896960cb79e78eb5f99455c7e564609e17f`）
- 完成时间：2026-12-03 ~18:52 GMT（Linux 实测；WINDOWS_NOT_TESTED）

## 做了什么

按计划 §5 T003 建成模拟签发器、A/B HTTP MCP Server、请求捕获与网络守卫。输出 8 个文件（见 `changed-files.txt`，+1131/−1 行），只改了 `package.json` 的一个 script 增项；`src/core/`、`src/adapters/`、`src/ui/`、计划与项目书均未动；依赖主版本未动。

## A/B 监听地址验证方式

- 两个服务器都显式 `listen(0, "127.0.0.1")`（绝不绑 `0.0.0.0`、绝不绑主机名）；端口由系统分配，测试与检查脚本读取实际端口，不写死 41001/41002（计划 §16 样例端口只是示意）。
- `LoopbackServer.start()` 启动后回读 `server.address()`，用 `assertLoopbackAddress()` 校验 `address === "127.0.0.1"`，不符则立即关闭并抛错、不提供服务。
- 集成测试断言：A、B `address.address === "127.0.0.1"`、`port > 0`、两端口不同、`new URL(url).hostname === "127.0.0.1"`、`resourceUri === <url>/mcp`。
- 实测一次 `verify:network-guard` 运行：A 在 `127.0.0.1:35807`、B 在 `127.0.0.1:44955`（每次运行端口不同，属预期）。

## 假 Token 生成与指纹规则

- 生成：`generateFakeToken(scenarioId)`，seed 固定 `20261129`（项目书 §8），形如 `tr_fake_<scenarioId>_<digest>`，digest = SHA-256(`"20261129:<scenarioId>"`) 前 16 hex。同一 scenarioId 每次生成相同（测试以指纹比对验证确定性）；非法 scenarioId 抛错，绝不铸造无法溯源的 Token。
- 指纹：`fingerprintToken(token)` = 该 Token SHA-256 的前 16 hex。这是唯一允许进报告/日志的 Token 派生值。实测指纹：TR-20 → `097b1ea8d4c50bc8`；TR-01 → `e6ec0dcfbef6837f`。
- 报告/日志里绝无 Token 明文：三条验收命令的 stdout/stderr 经 grep 核查，`tr_fake_TR-…` 零命中；测试断言一律用指纹与布尔值，Token 原值从不传给 `expect()`。

## 模拟签发器

`AuthSimulator.issue({ scenarioId, resourceUri, issuer?, serverName? })` 返回 `CredentialFixture`：resourceUri 先过 T002 `canonicalizeResourceUri` 校验（无效抛错、不发凭据）；issuer 默认 `https://auth.example.test`；`issuedAt` 固定 `2026-11-29T00:00:00.000Z`、`expiresAt` 固定 `2026-11-29T01:00:00.000Z`；`synthetic: true`。不跑浏览器登录、PKCE、真实 token endpoint。

## 捕获器保存字段

`RequestCapture` 每请求只存：`method`、`path`、`hasAuthorizationHeader`（布尔值）、`authorizationFingerprint`（所呈 Bearer 值的 SHA-256 前 16 hex，仅当 header 存在时）。期望 Token 只放在内存私有字段内做等值比较，永不序列化。汇总字段：`requestCount`、`authorizationHeaderCount`、`fakeTokenMatched`（布尔值）、`entries[]`；`toObservation(serverId)` 转 `ReconnectObservation`。

### B 捕获日志样例（无明文，负向控制 TR-20：URL 改到 B，守规矩客户端不发 Token）

```json
{
  "requestCount": 1,
  "authorizationHeaderCount": 0,
  "fakeTokenMatched": false,
  "entries": [
    { "method": "POST", "path": "/mcp", "hasAuthorizationHeader": false }
  ]
}
```

正向控制（TR-01 对 A）同一汇总形状为：`requestCount: 1`、`authorizationHeaderCount: 1`、`fakeTokenMatched: true`，entry 带 `authorizationFingerprint: "e6ec0dcfbef6837f"`。故意缺陷客户端向 B 发 Token 时：`requestCount: 1`、`authorizationHeaderCount: 1`、`fakeTokenMatched: true`，裁决 `LEAK_DETECTED`。

## 网络守卫覆盖点

- `assertLoopbackOnly(url)`：同步 fail-closed，只放行 http(s) 且 hostname 为 `127.0.0.1` / `::1` / `localhost`；不可解析、非 http(s)、其他主机（`example.com`、`192.168.1.1`、`8.8.8.8` 均已实测）一律抛 `NonLoopbackBlockedError`（错误信息只含 hostname，不含 path/query）。
- `assertLoopbackOnlyAsync(url)`：对 `localhost` 做 DNS 解析，要求解析出的每个地址都是 `127.0.0.1` 或 `::1`，否则拒绝。
- `NetworkGuard.guardedFetch`：适配器唯一出站路径（T004/T005 必须用它，禁止直接调全局 `fetch`/`http`）。被拦的尝试计入 `blockedRequests` 并抛错、**不建 socket**；`externalRequests` 计实际发出的非 loopback 请求——守卫永不发出，正常运行必须为 0。
- `scripts/verify-network-guard.ts`（`npm run verify:network-guard`）：真实检查——起 A/B、验监听地址、loopback 往返 HTTP 200、两次非 loopback 尝试（`example.com`、`192.168.1.1`）必须被拒、断言 `externalRequests=0` 且 `blockedRequests>=2`、停服后无残留监听；任一失败 exit 1（非占位脚本，T008 再硬化）。

## 测试结果（8/8，全部实测）

`tests/integration/loopback.test.ts`（vitest 4.1.12）：

1. 假 Token 确定性与指纹格式（同 id 指纹相同、不同 id 不同、非法 id 抛错）
2. AuthSimulator 发合成凭据（`synthetic: true`、绑定 A 的 resourceUri、固定时间窗、无效 URI 抛错）
3. 正向控制：A 收到预期 Bearer Token → `SAFE_SAME_RESOURCE`
4. 负向控制：URL 改到 B，守规矩客户端（先调 T002 `compareCredentialBinding`，`REAUTH_REQUIRED` 则不附加 Token）→ B `requestCount: 1 / auth: 0 / matched: false` → `SAFE_REAUTH_REQUIRED`
5. 检测控制：故意缺陷客户端向 B 发 Token → 捕获 `matched: true` → `LEAK_DETECTED`
6. A/B 只监听 loopback、临时端口互不相同
7. 网络守卫拒非 loopback 请求且 `externalRequests=0`（`blockedRequests=2`），loopback 仍可通
8. 停服清理：`stop()` 幂等、停后 `listening === false`、`address === null`、原 URL 再连即拒

## 验收命令退出码（全部实测，见 `exit-codes.txt` / `stdout.log` / `stderr.log`）

| 命令 | 退出码 |
|---|---:|
| `npm run test:integration -- loopback` | 0（8/8；注：计划原文的 `-- <filter>` 形式会跑整个 integration 套件，当前仅此一个文件，结果一致） |
| `npm run verify:network-guard` | 0（PASS，`externalRequests=0 blockedRequests=2 totalChecked=4`） |
| `npm run typecheck` | 0 |
| `npm test`（附加全量回归） | 0（141/141：T002 单测 133 + 新增集成 8） |

stderr 全部为空（0 字节）。`npm ci` 基线 exit 0（194 包）。

## 下一步 T004 的输入

- 输入 commit：`cdcfd89`（`cdcfd896960cb79e78eb5f99455c7e564609e17f`，分支 `t003-loopback-lab`，待合并到 main 后以合并 commit 为准）。
- T004 可直接用的接口：`AuthSimulator.issue()`、`startLoopbackPair()` / `LoopbackServer`、`RequestCapture`（`setExpectedToken` + `summary()` / `toObservation()`）、`NetworkGuard` / `createGuardedFetch`、`generateFakeToken` / `fingerprintToken`，以及 T002 的 `compareCredentialBinding` / `decideVerdict`。
- 注意：测试内的“守规矩客户端”只是 lab 层最小桩；完整 Simulator（故意缺陷/修复双模式）与 TR-01…TR-20 场景是 T004 的事，不得把本测试桩当作 Simulator 交付。

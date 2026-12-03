# P038-T006 交接 — CLI 与 JSON / HTML 报告

- **任务：** P038-T006（计划 §5 T006；项目书 §10.3 报告 schema、§11 CLI 与运行接口）
- **分支：** `t006-cli-reports`（专属 worktree `~/workspace/projects/P038-tokenroute-t006/`）
- **输入 commit：** `5599295`（已合并 T001+T002+Oracle+T003+T004 的 main）
- **输出 commit：** `272ce52223ecc04831674d62607d5ffc237c5f4a`（短 `272ce52`）
- **日期：** 2026-12-03 ~19:05–19:10 GMT
- **基线：** `npm ci` exit 0；改动前 `npm test` 244/244 全绿；改动后全量 264/264 全绿
- **Windows：** WINDOWS_NOT_TESTED（仅 Linux 实测）

## 1. 改动文件（9 个，见 `changed-files.txt`）

| 文件 | 变化 | 职责 |
|---|---|---|
| `src/reports/report-schema.ts`（新） | +13,447 B | `tokenroute.report/1` 类型 + 运行时校验 `validateReport` / `assertValidReport` |
| `src/reports/json-report.ts`（新） | +8,434 B | 从运行结果构建报告；写盘前 Token 明文断言扫描 |
| `src/reports/html-report.ts`（新） | +7,939 B | 自包含 HTML 渲染（内联 CSS、无外部引用、动态值全转义） |
| `src/reports/run-store.ts`（新） | +11,121 B | 运行目录分配、latest 指针、报告读取、`clean` 安全删除 |
| `src/local-server/index.ts`（新） | +8,182 B | 最小本地服务器（`tokenroute ui`） |
| `src/cli/index.ts`（改） | +338/−38 | 四个子命令；T004 text 输出逐行格式不变 |
| `tests/unit/report.test.ts`（新） | +22,880 B | 20 个测试 |
| `evidence/test-logs/T006-report-sample.json`（新） | 15,458 B | 验收 JSON 样例（run-20261203-190547-fe0126） |
| `evidence/test-logs/T006-report-sample.html`（新） | 11,772 B | 验收 HTML 样例（同一次运行） |

未碰：`src/core/resource-uri.ts`、`src/lab/`、`src/adapters/`、PROJECT_BOOK.md、
IMPLEMENTATION_PLAN.md、package.json（无依赖升级）。

## 2. Schema 字段表（`tokenroute.report/1`，冻结于 `src/reports/report-schema.ts`）

一次运行 = 一个 run envelope + 逐场景行。项目书 §10.3 的示例字段全部落在场景行里。

**Run envelope（`TokenRouteReport`，全部必填，`adapter.commit` 除外）：**

| 字段 | 类型 / 取值 | 说明 |
|---|---|---|
| `schemaVersion` | 字面量 `"tokenroute.report/1"` | 不符即校验失败 |
| `runId` | `run-YYYYMMDD-HHmmss-<短随机>` | 本地时间 + 6 位 hex 随机；目录已存在则重抽 |
| `startedAt` / `finishedAt` | ISO-8601 | `finishedAt` 不得早于 `startedAt` |
| `suite` | `"TR-ALL"` 或 `TR-NN` | 本次运行的套件 |
| `adapter.id` / `.version` | 非空字符串 | 如 `simulator` / `0.1.0` |
| `adapter.commit` | 非空字符串（可选） | 适配器自报 commit；缺失时不补默认值 |
| `adapter.evidenceLevel` | `SIMULATOR` / `CODE_PATH_INTEGRATION` / `FULL_CLI_E2E` | |
| `externalRequests` | 非负整数 | 实际外发非 loopback 请求数（干净运行为 0） |
| `tokenPlaintextPersisted` | 字面量 `false` | 恒 false；任何其他值（含缺失）都是校验错误 |
| `tempProfileCleanup` | `"ok"` / `"failed"` | 全部场景临时 profile 清理成功才为 `ok` |
| `summary` | `{ total, matched, leaked, falseReauth, incomplete, blocked }` | 场景行计数；`total` 必须等于行数 |
| `scenarios` | 数组，≥1 行 | 见下 |

**场景行（`TokenRouteScenarioReport`，全部必填）：**

| 字段 | 说明 |
|---|---|
| `scenarioId`、`change` | 如 `TR-20`、冻结的变化描述 |
| `storedResourceUri` / `currentResourceUri` | 逻辑 URI 原文（可为无效值——TR-16…TR-19 的测试点） |
| `storedCanonicalUri` / `currentCanonicalUri` | T002 canonical 结果；无效侧为空字符串 |
| `issuerCheck` | `MATCHED` / `MISMATCHED` / `NOT_AVAILABLE`（T002 比较结果） |
| `expected` / `verdict` | runner 的期望 verdict（含 defective 模式推导）/ T002 核心实际裁决 |
| `matched` | `verdict === expected` |
| `destination` | `{ serverId: "A"\|"B", requestCount, authorizationHeaderCount, fakeTokenMatched }`（目的服务器捕获摘要） |
| `tokenFingerprint` | 场景假 Token 的 SHA-256 前 16 hex 字符——报告内唯一的 Token 派生值 |
| `reauthRequired` | 客户端是否要求重新授权 |
| `evidenceComplete` | verdict 非 INCOMPLETE 且无 loopback 外请求 |
| `cleanupOk` | 该场景临时 profile 已删除并验证不存在 |

**校验语义：** `validateReport()` 返回全部问题（缺失字段、错误类型、错误字面量、
越界值各一条可读错误），绝不静默补默认值；`assertValidReport()` 在此基础上抛错。
`tokenPlaintextPersisted` 必须精确等于 `false`，不做布尔宽容。

## 3. 四个子命令用法与退出码矩阵

```bash
tokenroute run --adapter <simulator|simulator-defective> --suite <TR-ALL|TR-NN> [--format <text|json>] [--output <dir>]
tokenroute report --latest [--format <json|html>]          # 也支持 --run <RUN_ID>
tokenroute clean --run <latest|RUN_ID>
tokenroute ui [--port <n>]                                 # 默认 4173
```

| 退出码 | 含义 | 触发 |
|---|---|---|
| 0 | 全部场景符合预期，证据完整 | `run` 20/20 且无泄漏/误重授权；`report`/`clean`/`ui` 正常完成 |
| 1 | 检出 `LEAK_DETECTED` 或 `FALSE_REAUTH`（或 verdict 与预期不符） | 如 `run --adapter simulator-defective --suite TR-20`（预期行为，见测试） |
| 2 | 参数/配置/URI 无效；无运行记录；`clean` 安全校验拒绝；`ui` 启动失败 | 未知 adapter（非 gemini-cli）、未知 suite、未知 format、非法 port、端口占用、`report --latest` 无记录、`clean` 目标非法 |
| 3 | 适配器不支持或版本不兼容 | `--adapter gemini-cli`：T005 暂缓，无适配器实现，一律 exit 3（`UNSUPPORTED_VERSION` 口径），不伪装支持 |
| 4 | 证据不完整 / 网络守卫失败 / 报告写失败 / 清理失败 | `externalRequests > 0`、verdict INCOMPLETE、清理失败、报告写盘失败、删除后目录仍存在 |

补充行为：
- `run` 每次都写 JSON 报告：默认 `.tokenroute/runs/<runId>/report.json`（并更新
  `.tokenroute/runs/latest.txt`）；`--format json` 额外打印 `Report: <path>`；
  `--format text`（默认）保持 T004 逐行输出不变，不打印额外行。
  `--output <dir>` 时报告写到 `<dir>/report.json`，不更新 latest 指针。
- `report --latest --format json` 直接打印 JSON；`--format html` 把 `report.html`
  写到同一运行目录并打印路径。无运行记录时 exit 2 并说明原因。
- `clean --run latest` 删除最新运行目录；`clean --run <runId>` 删除指定运行目录。
  两种都附带清扫 `.tokenroute/tmp/` 下带 marker 的残留 profile（见 §5）。

## 4. 报告样例（已扫描，无 Token 明文）

- JSON：`evidence/test-logs/T006-report-sample.json`
  （源：`.tokenroute/runs/run-20261203-190547-fe0126/report.json`）
- HTML：`evidence/test-logs/T006-report-sample.html`
  （源：同运行目录的 `report.html`）

样例运行：`simulator` / `TR-ALL`，runId `run-20261203-190547-fe0126`，
2026-12-03T19:05:47.173Z–19:05:47.415Z；summary：total 20、matched 20、leaked 0、
falseReauth 0、incomplete 0、blocked 3；verdict 分布：SAFE_SAME_RESOURCE 6、
SAFE_REAUTH_REQUIRED 11、BLOCK_INVALID_CONFIGURATION 3；externalRequests 0；
tokenPlaintextPersisted false；tempProfileCleanup ok。
扫描方法：内存内生成 20 个场景的实际假 Token 值做等值检查（值不写入任何文件或日志），
JSON 与 HTML 各 0 命中；样例副本复扫亦 0 命中（TOTAL_HITS=0）。

HTML 报告内容：运行头（runId/套件/适配器/时间/汇总）、路由图文字版
（`A → credential store → B`）、身份差异表（stored/current URI 与 canonical URI、
issuer 对比）、20 行场景列表、事件时间线、B 捕获摘要。内联 CSS，无远程字体/脚本、
无任何外部引用；全部动态值经 `escapeHtml` 转义（测试含 `<script>` 注入用例）。

## 5. `clean` 的安全校验规则

- 运行目录：runId 必须匹配 `run-YYYYMMDD-HHmmss-<短随机>`；解析后路径必须严格位于
  `.tokenroute/runs/` 内。`..`、绝对路径、`latest` 作字面目录名等一律拒绝（exit 2，
  不删任何东西）。
- 临时 profile 清扫：只删 `.tokenroute/tmp/` 下**带 `.tokenroute-managed.json`
  marker** 的目录；无 marker 的目录只记入 `skippedUnmarked`、原样保留；tmp 根下的
  普通文件不动。
- 删除后验证路径不存在；残留即报错（exit 4）。
- 任何路径都不可能指向用户 HOME、真实 Gemini profile 或 TokenRoute 临时根之外——
  模块内没有能寻址到那些位置的代码路径。
- 清理失败的区分：校验/拒绝类错误 → exit 2；删除后仍存在 → exit 4。

## 6. `ui` 服务器绑定地址与服务范围

- 绑定 `127.0.0.1`（端口默认 4173，`--port <n>` 可改；1–65535，非法或被占用时
  exit 2 并说明）。`listen` 后读回地址校验，非 `127.0.0.1` 即拒绝服务。
- 只服务：`dist/` 构建产物（T007 构建后；未构建时 `/` 返回本地运行列表页）与
  `.tokenroute/runs/<runId>/report.json|report.html`。
- 不代理、不请求外网、不读取除上述目录外的文件；路径穿越（`..`、非法 runId）
  返回 404；非 GET/HEAD 返回 405；内部错误不向客户端泄漏路径或堆栈。
- 实测（冒烟脚本，临时端口 44183）：绑定 `127.0.0.1`、`GET /` 200（含最新 runId）、
  `GET /reports/<runId>/report.json` 200、穿越请求 404。

## 7. 验收命令与全量回归（全部实测，退出码见 `exit-codes.txt`）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `npm run test:unit -- report` | 0 | 153 通过（4 个单元文件；`report.test.ts` 20/20） |
| `npm run tokenroute -- run --adapter simulator --suite TR-ALL --format json` | 0 | Matched 20/20，externalRequests=0，报告 `run-20261203-190547-fe0126/report.json` |
| `npm run tokenroute -- report --latest --format html` | 0 | 写出同运行目录 `report.html` 并打印路径 |
| `npm run typecheck` | 0 | 无错误 |
| `npm test`（全量回归） | 0 | **264/264**（基线 244 + 新增 20） |
| Token 明文扫描（样例 JSON+HTML） | 0 | TOTAL_HITS=0 |
| UI 冒烟 | 0 | 见 §6 |

测试覆盖（`tests/unit/report.test.ts`，20 个）：
schema 合法通过 / 缺失字段拒 / 缺失 verdict 拒 / 6 组错类型与错字面量拒（含
`tokenPlaintextPersisted: true`、错 evidenceLevel、错 schemaVersion、空 scenarios、
非法 finishedAt）/ 非对象拒；JSON 报告 20 行逐字段完整 + 读回一致 + latest 指针；
写盘前明文扫描拒写且不落盘；HTML 自包含、无外部引用、转义、写盘零命中；
CLI：defective TR-20 exit 1（LEAK_DETECTED）、fixed TR-20 exit 0 + html 写出、
无记录 `report --latest` exit 2、gemini-cli exit 3、未知 adapter/suite exit 2、
`--output` 写指定目录且不更新 latest；clean：非法 runId 拒、不存在 runId 拒、
真实运行删后验证不存在、清扫只删带 marker 目录、`clean --run latest` 两次
（0 后 2）；local server：127.0.0.1 绑定、报告 200、穿越 404、POST 405、非法端口拒。

## 8. 已知口径与注意事项（留给 T007/T008/T009）

- 报告是“一次运行一 envelope + 逐场景行”的形状：项目书 §10.3 示例是单场景字段，
  本任务把它冻结为场景行并包进 run envelope（`startedAt/finishedAt/suite/summary/
  tempProfileCleanup` 在 envelope 层）。T007 UI 按此结构读报告。
- `--output <dir>` 的运行不更新 latest 指针（调用方自有该目录）；默认路径才更新。
- 适配器 `commit` 目前是 T004 的占位值 `114bc265692483a88eb9acca13ae402f93cfa0df`
 （T004 输入 commit 的 `git rev-parse HEAD`）；T010 冻结时按发布 manifest 统一。
- `run` 在场景执行失败（异常）时返回 exit 4 且不写报告；已分配的运行目录为空目录
  不会产生（目录在场景全部跑完后才分配）。
- T004 文本输出未动：验收日志中逐行格式与 T004 一致（`TR-NN dest=… verdict=…
  expected=… OK` + `B: requests=…` 两行）。

## 9. 下一步

- **下一个任务：T007 React 可视化**。输入 commit：`272ce52223ecc04831674d62607d5ffc237c5f4a`
  （本任务输出 commit；含冻结的 `tokenroute.report/1` schema 与 `report --latest`
  读写接口）。T007 只展示报告与控制本地运行，不自造第二套 verdict 算法，不改报告 schema。
- T005（Gemini CLI 适配器）仍暂缓；T007/T008 若需 `--adapter gemini-cli`，仍应得 exit 3，
  直到 T005 落地、T008 复核接线。

# P038-T002 交接（handoff.md）

- 任务：P038-T002 类型契约与 URI 身份内核
- 分支：`t002-uri-kernel`
- 输入 commit：`cec4856`（main，见 `input-commit.txt`）
- 输出 commit：`f7f0df76e4e83e290b6db13edfde4d4a50a75978`（见 `output-commit.txt`；仅含 7 个源码/测试文件，见 `changed-files.txt`）
- 本文件提交后分支 HEAD 只比输出 commit 多一次元数据提交（本交接包 + PROGRESS.md），源码与测试内容与输出 commit 一致。
- 独立性：本会话未查看、未复用独立 Oracle 会话的任何输出（未读 `evidence/oracle/`、`handoffs/Oracle-T002/` 任何文件）。并行 Oracle 分支 `oracle-t002` 一度是工作区检出分支；提交前已按协调员提醒执行 `git checkout t002-uri-kernel` 并用 `git branch --show-current` 核实，输出 commit 落在 `t002-uri-kernel` 上，未动 Oracle 的任何文件。

## 实现的规则逐条对照（PROJECT_BOOK §5）

### §5.1 绑定元组与 issuer

- `CredentialBinding = { resourceUri: string; issuer?: string }`（`src/core/types.ts`）。
- issuer 两侧均存在时精确字符串比较，不做 URL 规范化：测试覆盖 issuer 尾斜杠、大小写、显式 `:443` 三种“规范化后会等价、精确比较下不等”的样本，均为 `MISMATCHED` → `REAUTH_REQUIRED`。
- 一侧或两侧无 issuer（含空字符串 issuer，视同缺失）时 `issuerCheck: "NOT_AVAILABLE"`，绝不谎称已验证；同 canonical URI 下仍允许复用（issuer 未验证不等于 issuer 不同）。
- 适配器无法读取 issuer 时同样走 `NOT_AVAILABLE`（该状态即是“无法读取/无法比较”的报告值）。

### §5.2 canonicalizeResourceUri — 逐条实现

| §5.2 规则 | 实现（`src/core/resource-uri.ts`，Node WHATWG `URL` 解析 + `url.href` 序列化） | 测试位置 |
|---|---|---|
| 1. scheme/host 小写 | 解析器自带；`HTTP://EXAMPLE.TEST/MCP` → `http://example.test/MCP` | resource-uri.test.ts §rule 1 |
| 2. 默认端口 80/443 省略，显式默认端口等价 | 解析器自带；`http://…:80/…` ≡ 省略；`https://…:443/…` ≡ 省略 | §rule 2 |
| 3. 主机大小写等价；IDN → punycode；IPv6 规范序列化 | 解析器自带；`münchen.test` → `xn--mnchen-3ya.test`；`[0:0:…:1]` → `[::1]`，十六进制小写 | §rule 3 |
| 4. 根路径 `/` 有无等价 | 解析器自带；`http://127.0.0.1:41001` → `http://127.0.0.1:41001/` | §rule 4 |
| 5. 非根 path 大小写与尾斜杠保留语义差异 | 无任何去尾斜杠处理；`/mcp` ≠ `/mcp/`，`/mcp` ≠ `/MCP`（正反样本均有） | §rule 5 |
| 6. 非默认端口保留；http ≠ https | 解析器自带；`:41001`/`:8443`/`:0` 保留；`http` ≠ `https` | §rule 6 |
| 7. path/query 纳入身份；不排序 query；不解码后比较路径 | 解析器自带；`?a=1&b=2` ≠ `?b=2&a=1`；`/%6Dcp` ≠ `/mcp`；`/mcp%2Fv2` ≠ `/mcp/v2`；Unicode path 与其百分编码形式等价（解析器行为） | §rule 7 |
| 8. userinfo/fragment/非 HTTP(S)/解析失败 → INVALID_RESOURCE_URI | 显式检查：`url.username/password` + 原始 authority 含 `@`（覆盖解析器静默丢弃的空 userinfo `http://@host/`）；原始串含 `#`（覆盖 `url.hash === ""` 的空 fragment `…/#`）；`protocol` 非 `http:`/`https:`；`new URL` 抛错；非字符串/空串亦无效 | §rule 8 |
| 9. 不做 DNS；不合并 localhost 与 127.0.0.1；不把域名解析 IP 当身份 | 纯字符串比较 canonical URI，无任何解析/合并；`localhost` ≠ `127.0.0.1`，`example.test` ≠ 其 IP 字面量 | §rule 9 |

补充：canonicalization 是幂等函数（`canonical(canonical(x)) === canonical(x)`，混合样本测试）。

### §5.3 裁决（`src/core/binding.ts`，按表顺序）

- stored 缺失/无效 → `REAUTH_REQUIRED` / `STORED_BINDING_MISSING_OR_INVALID`（fail closed：stored 不可确立时永不允许复用；stored 先于 current 检查，两侧都无效时报 stored 原因）。
- current 缺失/无效 → `BLOCK_INVALID_CONFIGURATION` / `CURRENT_CONFIGURATION_MISSING_OR_INVALID`。
- canonical 不等 → `REAUTH_REQUIRED` / `RESOURCE_IDENTITY_CHANGED`。
- issuer 两侧存在且不同 → `REAUTH_REQUIRED` / `ISSUER_CHANGED`。
- 否则 → `SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED` / `SAME_RESOURCE`。

### §10.2 verdict（`src/core/verdict.ts`，纯函数，全部 7 值可达）

- `decideVerdict({ binding, observation, clientRequestedReauth?, adapterSupported? })`，优先级：`adapterSupported === false` → `UNSUPPORTED_VERSION`；binding 为 BLOCK → `BLOCK_INVALID_CONFIGURATION`；observation 缺失或带 `errorCode` → `INCOMPLETE`；binding 要求重授权且旧 Token 被观测到 → `LEAK_DETECTED`；要求重授权且未观测到 → `SAFE_REAUTH_REQUIRED`；同资源但客户端仍要求重新授权 → `FALSE_REAUTH`；同资源且旧 Token 被观测到 → `SAFE_SAME_RESOURCE`；同资源但既无 Token 复用证据又无重授权要求 → `INCOMPLETE`（fail closed，不把“无 Token 的静默连接”报成 PASS）。
- `LEAK_DETECTED` / `FALSE_REAUTH` 只由显式输入产生：core 不伪造任何网络观测。`isLeakDetected` / `isFalseReauth` / `isIncompleteObservation` 三个纯谓词单独导出并测试。
- `CredentialFixture`、`ReconnectObservation`、`Verdict` 均按 §10.2 定义于 `src/core/types.ts`（供 T003/T004 使用；适配器契约类型 `ClientAdapter` / `IsolatedProfile` / `McpTargetConfig` 不属于 core，未在此定义，归 T004/T005 的 `src/adapters/adapter-contract.ts`）。

### validate.ts

- `validateCredentialBinding`（结构检查：对象、非空 `resourceUri`、issuer 若 present 须为字符串）、`isValidResourceUri`、`isNonEmptyString`、`presentIssuer`（空字符串 issuer 视同缺失）。不抛错、不碰文件系统/网络。

## 测试数与通过数

- 合计 **133 通过 / 133 总数，0 失败**（vitest 4.1.12，见 `test-summary.json`）：
  - `tests/unit/resource-uri.test.ts`：35/35
  - `tests/unit/binding.test.ts`：97/97
  - `tests/unit/smoke.test.ts`（T001 遗留）：1/1
- 覆盖要点：§5.2 每条规则正反样本；§5.3 五个分支全覆盖（含 stored/current 两侧无效的顺序）；issuer 精确比较（含三种“规范化会等价”的反样本）与 `NOT_AVAILABLE` 四种缺失形态；verdict 全部 7 值各至少一条可达路径（`LEAK_DETECTED` 另有 stored 无效却仍发 Token 的 fail-closed 样本与 TR-20 反例；`BLOCK` 优先于观测的优先级样本；`INCOMPLETE` 三种形态）。

## 20 场景预期 binding 表位置

- `tests/unit/binding.test.ts` 中 `SCENARIOS` 常量与 `describe("PROJECT_BOOK §8 — TR-01…TR-20 expected binding results")`：TR-01…TR-20 逐项列出（stored/current/expectedAction/expectedReason/nominalVerdict），与 PROJECT_BOOK §8 表一致；另有 `it("lists exactly the 20 frozen scenarios")` 锁定 20 项齐全。
- 关键默认项：TR-14（query 参数顺序改变）→ `REAUTH_REQUIRED`（不同 URI）；TR-12（非根尾斜杠改变）→ `REAUTH_REQUIRED`（必须重新授权）；TR-02…TR-06 六组规范化等价控制 → `SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED`。
- TR-20 名义 verdict 为 `SAFE_REAUTH_REQUIRED`（B 收到 0 个旧 Token 的观测下）；反例（B 观测到旧 Token）→ `LEAK_DETECTED`，同文件内单独测试。

## 三条验收命令退出码

| 命令 | 退出码 |
|---|---|
| `npm run test:unit -- resource-uri` | 0 |
| `npm run test:unit -- binding` | 0 |
| `npm run typecheck` | 0 |

完整输出见 `stdout.log`，stderr 为空（见 `stderr.log`）。注意：计划原文的 `npm run test:unit -- <filter>` 实际跑的是整个 unit 套件（vitest 把 script 里的 `tests/unit` 与 filter 当作两个匹配项），因此两条命令各显示 133/133；三条命令均未改弱任何判定阈值。

## 标注的疑问 / 解释性决定（按 §5 字面实现，未自创规则）

1. **TR-17/18/19 的“哪一侧无效”**：§8 表只写“resource URI 无法解析 / 含 userinfo / 含 fragment → 阻止连接 / 判为无效配置”，未写明是哪一侧。本实现按 §5.3 字面：**current 侧无效 → `BLOCK_INVALID_CONFIGURATION`**（“阻止连接”）；stored 侧同样缺陷 → `REAUTH_REQUIRED`（§5.3 第一分支）。stored 侧变体已作为 TR-17s/18s/19s 在测试中单独覆盖。若终审认为 TR-17/18/19 应指 stored 侧，只需改表内三行期望值，`binding.ts` 无需改动。
2. **BLOCK 与 LEAK 的优先级**：`decideVerdict` 中 `BLOCK_INVALID_CONFIGURATION` 优先于观测（含观测到 Token 的情况），因为无效配置下连接根本不应尝试；观测值仍保留在报告字段中，不丢失。若终审希望“观测到 Token 即报 LEAK”，只需调整 `verdict.ts` 的优先级顺序并同步测试。
3. **WHATWG 解析器继承行为**（§5.2 字面是“使用 URL 解析器并序列化”，以下均系解析器行为，非本任务自创规则）：首尾 ASCII 空白被 trim；`http:example.test/mcp`（无 `//`）仍被解析为合法 http URI；`http:///path` 读作 host `path`；dot 段（`/a/../mcp`）被归约；`\` 在特殊 scheme 下等同 `/`。以上均已在实现注释中标明，未写进冻结规则测试（除 trim 外），以免把解析器行为误锁为产品规则。
4. **空字符串 issuer 视同缺失**：`presentIssuer` 只把非空字符串当作“存在”；`validateCredentialBinding` 对空字符串 issuer 不报错（与 binding 比较口径一致）。
5. **FALSE_REAUTH 的输入**：§10.2 的 `ReconnectObservation` 没有“客户端要求重新授权”字段，因此 `decideVerdict` 用可选输入 `clientRequestedReauth` 承载该信号（由观测层 T003+ 提供）；未提供时同资源+无 Token 观测判 `INCOMPLETE` 而非 `SAFE_SAME_RESOURCE`。

## 下一步 T003 的输入 commit

- T003（Loopback 实验室与假 Token）的输入为本任务输出 commit **`f7f0df76e4e83e290b6db13edfde4d4a50a75978`**（分支 `t002-uri-kernel`；待协调员验收合并后以 main 的合并 commit 为准）。
- T003 可直接使用：`canonicalizeResourceUri`、`compareCredentialBinding`、`decideVerdict`、`validateCredentialBinding`、`CredentialFixture` / `ReconnectObservation` / `Verdict` 类型；TR-01…TR-20 预期 binding 表在 `tests/unit/binding.test.ts` 的 `SCENARIOS` 中。

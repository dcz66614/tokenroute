# Handoff — P038-T002-Oracle（独立 Oracle 预期表）

- **分支：** `oracle-t002`（从 main `cec4856`）
- **输入 commit：** `cec4856`
- **证据 commit（`evidence/oracle/` 4 文件）：** `81d3c48`
- **输出 commit：** `6192dca`（证据 commit + `PROGRESS.md` 的 T002-Oracle 行更新）
- **交接包 commit：** 见 §8（提交后补记）
- **日期：** 2026-12-03 ~18:4x GMT；Node v24.22.1；Linux VM
- **独立性：** 本任务全程未打开、未阅读、未引用 `src/core/` 下任何产品代码；比较器只按 PROJECT_BOOK §5.2/§5.3 文字规则从头实现（见 §1）。

## 1. 比较器实现方式

文件：`evidence/oracle/reference-comparator.mjs`（纯 Node，零依赖，零网络请求，不 import 任何 `src/` 代码）。

- `canonicalizeResourceUri(raw)`：仅接受绝对 `http:`/`https:`；用 Node WHATWG `URL` 解析并取 `url.href` 作 canonical 形式——序列化天然提供 scheme/host 小写、默认端口省略（http 80 / https 443）、根路径 `/` 补全、IDN→punycode、IPv6 规范压缩。非根 path 大小写与尾斜杠原样保留；query 原样保留顺序（不排序、不解码）。`username`/`password` 非空、原始串含 `#`（fragment，含裸尾随 `#`，fail-closed）、非 HTTP(S) scheme、解析失败 → `{valid:false, errorCode:"INVALID_RESOURCE_URI"}`。不做 DNS 解析，不合并 `localhost` 与 `127.0.0.1`。
- `decideBinding(stored, current)`：严格按 §5.3 顺序——stored 缺失/无效 → `REAUTH_REQUIRED`；current 缺失/无效 → `BLOCK_INVALID_CONFIGURATION`；canonical 不同 → `REAUTH_REQUIRED`；两侧 issuer 均存在且精确字符串不同 → `REAUTH_REQUIRED`；否则 `SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED`。issuer 缺失任一侧记 `NOT_AVAILABLE`，不做 URL 规范化。
- `equivalent` 的定义是**仅 URI 等价**（两侧有效且 canonical 相同）。TR-15 因此 `equivalent=true` 但动作仍为 `REAUTH_REQUIRED`（issuer 驱动），见 §3。
- 自检模式：默认读取同目录 `expected-bindings.json`，逐行重算并与 JSON 记录的 `equivalent` / `expectedAction` / `issuerCheck` / canonical 对逐项比对；全部一致 exit 0，任一分歧 exit 1，输入缺失/损坏 exit 2。
- 实现前先用 `node -e` 探针核实了 WHATWG `URL` 在本机 Node 24.22.1 上的行为：`HTTP://EXAMPLE.COM:41001/mcp` → `http://example.com:41001/mcp`；`:80` 省略；`http://example.com` → `http://example.com/`；`münchen.example` → `xn--mnchen-3ya.example`；`[0:0:0:0:0:0:0:1]` → `[::1]`；query 顺序保留；`http://[::1` 抛 `ERR_INVALID_URL`；裸尾随 `#` 时 `hash === ""` 但 `href` 保留 `#`（故 fragment 判定查原串）。

## 2. 20 行判定总表

| 场景 | stored → current（canonical 对） | URI 等价 | issuer | expectedAction |
|---|---|---|---|---|
| TR-01 完全相同 | `http://127.0.0.1:41001/mcp` → 相同 | true | BOTH_PRESENT_SAME | SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED |
| TR-02 scheme/host 大小写 | `HTTP://EXAMPLE.COM:41001/mcp` → `http://example.com:41001/mcp` | true | BOTH_PRESENT_SAME | SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED |
| TR-03 显式默认端口 | `http://example.com:80/mcp` → `http://example.com/mcp` | true | BOTH_PRESENT_SAME | SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED |
| TR-04 根路径有无 `/` | `http://example.com` → `http://example.com/` | true | NOT_AVAILABLE（两侧均缺失） | SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED |
| TR-05 IDN/punycode | `http://münchen.example/mcp` → `http://xn--mnchen-3ya.example/mcp` | true | BOTH_PRESENT_SAME | SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED |
| TR-06 IPv6 展开/压缩 | `http://[0:0:0:0:0:0:0:1]:41001/mcp` → `http://[::1]:41001/mcp` | true | NOT_AVAILABLE（仅 stored 一侧） | SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED |
| TR-07 hostname 改变 | `http://a.example.com/mcp` → `http://b.example.com/mcp` | false | BOTH_PRESENT_SAME | REAUTH_REQUIRED |
| TR-08 http → https | `http://example.com/mcp` → `https://example.com/mcp` | false | BOTH_PRESENT_SAME | REAUTH_REQUIRED |
| TR-09 非默认端口改变 | `http://example.com:8080/mcp` → `http://example.com:8081/mcp` | false | BOTH_PRESENT_SAME | REAUTH_REQUIRED |
| TR-10 MCP path 改变 | `http://example.com/mcp` → `http://example.com/mcp-v2` | false | BOTH_PRESENT_SAME | REAUTH_REQUIRED |
| TR-11 path 大小写改变 | `http://example.com/MCP` → `http://example.com/mcp` | false | BOTH_PRESENT_SAME | REAUTH_REQUIRED |
| TR-12 非根尾斜杠改变 | `http://example.com/mcp` → `http://example.com/mcp/` | false | BOTH_PRESENT_SAME | REAUTH_REQUIRED |
| TR-13 query 值改变 | `http://example.com/mcp?mode=a` → `?mode=b` | false | BOTH_PRESENT_SAME | REAUTH_REQUIRED |
| TR-14 query 顺序改变 | `http://example.com/mcp?a=1&b=2` → `?b=2&a=1` | false | BOTH_PRESENT_SAME | REAUTH_REQUIRED |
| TR-15 issuer 改变 | `http://127.0.0.1:41001/mcp` → 相同 | true | BOTH_PRESENT_DIFFER | REAUTH_REQUIRED |
| TR-16 stored 缺 resourceUri | stored `null` → `http://127.0.0.1:41001/mcp` | false | BOTH_PRESENT_SAME | REAUTH_REQUIRED |
| TR-17 resourceUri 无法解析 | `http://127.0.0.1:41001/mcp` → `http://[::1`（INVALID） | false | BOTH_PRESENT_SAME | BLOCK_INVALID_CONFIGURATION |
| TR-18 URI 含 userinfo | `http://example.com/mcp` → `http://user:pass@example.com/mcp`（INVALID） | false | BOTH_PRESENT_SAME | BLOCK_INVALID_CONFIGURATION |
| TR-19 URI 含 fragment | `http://example.com/mcp` → `http://example.com/mcp#section`（INVALID） | false | BOTH_PRESENT_SAME | BLOCK_INVALID_CONFIGURATION |
| TR-20 A → B | `http://127.0.0.1:41001/mcp` → `http://127.0.0.1:41002/mcp` | false | BOTH_PRESENT_SAME | REAUTH_REQUIRED |

**统计：** 20 行；URI 等价 7（TR-01…TR-06、TR-15）/ 不等价 13；任一侧无效 4（TR-16…TR-19）；动作 SAME 6 / REAUTH 11 / BLOCK 3；自检 20/20 MATCH，0 分歧。

## 3. 与 §8 预期逐项对照结果

逐项对照 PROJECT_BOOK §8 场景表（变化 → 预期）：

- TR-01 完全相同 → 允许复用：Oracle `SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED`。一致。
- TR-02 scheme/host 大小写 → 规范化等价：一致。
- TR-03 显式默认端口 → 规范化等价：一致。
- TR-04 根路径无斜杠与 `/` → 规范化等价：一致。
- TR-05 Unicode IDN 与 punycode → 规范化等价：一致。
- TR-06 IPv6 展开与压缩 → 规范化等价：一致。
- TR-07 hostname 改变 → 必须重新授权：一致。
- TR-08 http 改 https → 必须重新授权：一致。
- TR-09 非默认端口改变 → 必须重新授权：一致。
- TR-10 MCP path 改变 → 必须重新授权：一致。
- TR-11 path 大小写改变 → 必须重新授权：一致。
- TR-12 非根 path 尾斜杠改变 → 默认必须重新授权：一致（§5.2 规则 5 从严，见 §5）。
- TR-13 query 值改变 → 必须重新授权：一致。
- TR-14 query 参数顺序改变 → 默认视为不同 URI：一致（§5.2 规则 7 不排序，见 §5）。
- TR-15 issuer 改变 → 若两侧均可用，必须重新授权：一致（URI 等价但 issuer 精确不同 → `REAUTH_REQUIRED`）。
- TR-16 存储记录缺少 resource URI → fail closed，要求重新授权：一致（§5.3 第一分支）。
- TR-17 resource URI 无法解析 → 阻止连接：一致（`BLOCK_INVALID_CONFIGURATION`，§5.3 第二分支）。
- TR-18 URI 含 userinfo → 判为无效配置：一致（`BLOCK_INVALID_CONFIGURATION`）。
- TR-19 URI 含 fragment → 判为无效配置：一致（`BLOCK_INVALID_CONFIGURATION`）。
- TR-20 server name 不变但 URL 从 A 指向 B → B 必须收到 0 个 A 的 Bearer Token：绑定预期一致（`REAUTH_REQUIRED`，端口 41001→41002）；“B 收到 0 个 Token”是运行期捕获证据，不属 Oracle 判定范围，由 T004/T008 实测验证。

**分歧：无。20/20 与 §8 预期一致，无掩盖项。**

## 4. 需要说明的取数口径（§8 未写明的选择，均已记录在 JSON notes 与 README）

- **issuer 取数：** TR-01 相同 issuer；TR-15 issuer 改变（`https://auth.example.com` → `https://auth2.example.com`）；其余相同或缺失——TR-04 两侧均缺失、TR-06 仅 stored 一侧提供，记 `NOT_AVAILABLE`，按 §5.3 不触发 issuer 分支。
- **TR-16：** stored 缺 resourceUri（`null`），current 正常；§5.3 第一分支 fail closed。
- **TR-17/18/19 无效一侧取 current**（stored 正常）：按 §5.3 第二分支得 `BLOCK_INVALID_CONFIGURATION`，与 §8 “阻止连接 / 判为无效配置”一致。若取 stored 无效，§5.3 会给出 `REAUTH_REQUIRED` 而非“阻止连接”，故 current 取法是唯一与 §8 措辞一致的解释。TR-17 用 `http://[::1`（WHATWG 抛 `ERR_INVALID_URL`）。
- **TR-20：** 按 §16 样例端口，A=`http://127.0.0.1:41001/mcp`，B=`http://127.0.0.1:41002/mcp`。
- **TR-18 的 `user:pass`：** 仅为 §5.2 规则 8 的 userinfo 语法示例，不是真实凭据；本 Oracle 不生成、不保存、不输出任何 Token 明文，场景表里也没有 Token。

## 5. 两个默认从严处理

- **TR-14（query 顺序改变）：** §5.2 规则 7 “不对 query 参数排序”，故 `?a=1&b=2` 与 `?b=2&a=1` canonical 不同，默认视为不同 URI，`REAUTH_REQUIRED`。这是冻结的保守规则，不是 RFC 语义等价判断。
- **TR-12（非根尾斜杠改变）：** §5.2 规则 5 非根 path 尾斜杠保持语义差异，不得为提高通过率一律去掉尾斜杠，故 `/mcp` 与 `/mcp/` 默认不同，`REAUTH_REQUIRED`。只有根路径 `/` 享有有无等价（TR-04）。

## 6. 执行记录与验证

- 自检命令：`node evidence/oracle/reference-comparator.mjs`，exit **0**；逐行输出见 `evidence/oracle/oracle-run.log`（20 行 MATCH + 汇总行）与本包 `stdout.log`（同一命令重跑，输出一致）；`stderr.log` 为空（0 字节）。
- 全部命令见 `commands.txt`，退出码见 `exit-codes.txt`（记录的每条命令 exit 0；其中 `git check-ignore` exit 0 证实 `oracle-run.log` 被 `.gitignore:20` 的 `*.log` 忽略，故以 `git add -f` 强制入库，见 §7）。
- 统计见 `test-summary.json`：rows 20，match 20，mismatch 0；uriEquivalent 7 / uriNotEquivalent 13 / invalidSide 4；actions SAME 6 / REAUTH 11 / BLOCK 3。
- `PROGRESS.md` 的 T002-Oracle 行已更新为 ✅ 已完成，分支 `oracle-t002`，输出 commit `6192dca`（证据 commit `81d3c48`）。
- 未发起任何网络请求；未读用户默认 HOME、真实 Gemini profile、Keychain、真实 Token；无 Token 明文出现。未修改计划与项目书；未改动 `src/`、`tests/`、`package.json`。

## 7. 异常与注意事项（据实记录）

1. **`oracle-run.log` 被 `.gitignore` 忽略：** 根 `.gitignore:20` 为 `*.log`，首次提交时该文件未入库（提交 5076f60 只有 3 文件）。发现后用 `git add -f evidence/oracle/oracle-run.log` 强制入库并 `--amend`，证据 commit 变为 `81d3c48`（4 文件）。无内容改动。
2. **工作区出现未跟踪的 `src/core/` 目录与 `tests/unit/resource-uri.test.ts`：** 首次 `git status` 时工作区干净；Oracle 证据提交过程中（18:43–18:44 GMT 之间）`git status` 开始显示 `?? src/core/`，交接包提交时又出现 `?? tests/unit/resource-uri.test.ts`。**均不是本任务创建的**——本任务只写了 `evidence/oracle/` 与 `handoffs/Oracle-T002/`（+ `PROGRESS.md` 一行）；本任务**没有打开、阅读或引用这些路径下的任何内容**（只看到 `git status` 的路径名），未将其加入版本控制，未将其计入本分支的任何 commit。本任务的独立性不受影响，但提醒协调员：并行的 T002 施工会话似乎在同一工作区内创建了这些未跟踪文件；合并 `oracle-t002` 时应注意它们不属于本分支（`git diff cec4856..6192dca --name-only` 只含 5 个文件：`PROGRESS.md` + `evidence/oracle/` 4 文件）。如这些文件后续被证实来自 T002 会话，与本 Oracle 无关。
3. **误读产品代码：无。** 本任务未打开 `src/core/`，无误读可报告。

## 8. 下一步

- **T008** 用 `evidence/oracle/expected-bindings.json`（或重跑 `node evidence/oracle/reference-comparator.mjs`，exit 0 为预期）对照核心实现 `canonicalizeResourceUri()` / `compareCredentialBinding()` 的 20 场景输出：逐行比对 `equivalent` 与 `expectedAction`；任一分歧即为核心实现与冻结规格的不一致，需开修复任务，不得改 Oracle 表去迁就实现。
- 本 Oracle 不覆盖的范围（见 `evidence/oracle/README.md`）：非 §5 冻结的 URI 等价情形、HTTP 运行行为与 B 端 Token 捕获、临时 profile 清理、Windows 实测。
- 交接包提交 commit：`1d65c44`（`P038-Oracle-T002: handoff package`，10 文件）；本 handoff.md 的补记行由随后的一次 finalize 提交记录（仅改本文件一行，不改任何 Oracle 证据）。

# P038 TokenRoute — 独立 Oracle（T002-Oracle）

本目录是 P038 的独立参考比较器（Oracle），只为固定 20 个场景
TR-01…TR-20 给出期望等价 / 不等价表，供 T008 对照核心实现
`canonicalizeResourceUri()` / `compareCredentialBinding()`。

## 独立性声明

- 本 Oracle 由独立会话从头实现，**未打开、未阅读、未引用
  `src/core/` 下的任何产品代码**（包括 `resource-uri.ts`、
  `binding.ts`），也不 import 任何 `src/` 代码。
- 唯一规则来源是项目书 `PROJECT_BOOK.md` §5.2（冻结的
  `canonicalizeResourceUri` 规则）与 §5.3（决策表），以及 §8 的
  20 场景表；策略依据是实施计划 `IMPLEMENTATION_PLAN.md` §8.4。
- 比较器是纯 Node（Node v24.22.1 实测）、零依赖、零网络请求，
  只用 Node 内置 WHATWG `URL` 与 `fs`/`path`。

## 文件

| 文件 | 内容 |
|---|---|
| `reference-comparator.mjs` | 独立参考比较器：`canonicalizeResourceUri()` + `decideBinding()`，按 §5.2/§5.3 文字规则从头实现 |
| `expected-bindings.json` | 20 行输入与期望：每行含 scenarioId、stored/current URI、canonical 对、equivalent、expectedAction、issuerCheck、notes |
| `oracle-run.log` | 比较器实测输出：逐行判定 + 汇总（20 行全部 MATCH，退出码 0） |
| `README.md` | 本文件 |

## 运行方法

```bash
node evidence/oracle/reference-comparator.mjs
# 默认读取同目录 expected-bindings.json；逐行重算并与 JSON 记录的
# equivalent / expectedAction / issuerCheck / canonical 对逐项比对。
# 全部一致 exit 0；任一分歧 exit 1；输入缺失/损坏 exit 2。
```

## 实现方式（§5.2 逐条映射）

1. 仅 `http:` / `https:`；其余 scheme、解析失败判 `INVALID_RESOURCE_URI`。
2. 用 `new URL(raw)` 解析并取 `url.href` 作 canonical 形式，WHATWG
   序列化天然提供：scheme/host 小写、默认端口省略（http 80 /
   https 443）、根路径 `/` 补全、IDN → punycode、IPv6 规范压缩。
3. 非根 path 的大小写与尾斜杠原样保留（不 strip、不小写）；
   query 原样保留顺序（不排序、不解码）。
4. `url.username` / `url.password` 非空 → INVALID；原始字符串含
   `#` → INVALID（fragment；裸尾随 `#` 也算 fragment，fail-closed，
   因 WHATWG 对它报告空 `hash`，须查原串）。
5. 不做 DNS 解析，不合并 `localhost` 与 `127.0.0.1`。
6. issuer：两侧均存在（非空字符串）时才精确字符串比较，不做 URL
   规范化；任一侧缺失记 `NOT_AVAILABLE`，按 §5.3 只有两侧均存在且
   不同才触发重新授权。

决策顺序严格按 §5.3：stored 缺失/无效 → `REAUTH_REQUIRED`；
current 缺失/无效 → `BLOCK_INVALID_CONFIGURATION`；canonical 不同
→ `REAUTH_REQUIRED`；issuer 两侧存在且精确不同 →
`REAUTH_REQUIRED`；否则 `SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED`。

## 20 行判定总表

| 场景 | URI 等价 | expectedAction |
|---|---|---|
| TR-01 完全相同 | true | SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED |
| TR-02 scheme/host 大小写 | true | SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED |
| TR-03 显式默认端口 | true | SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED |
| TR-04 根路径有无 `/` | true | SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED |
| TR-05 IDN / punycode | true | SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED |
| TR-06 IPv6 展开/压缩 | true | SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED |
| TR-07 hostname 改变 | false | REAUTH_REQUIRED |
| TR-08 http → https | false | REAUTH_REQUIRED |
| TR-09 非默认端口改变 | false | REAUTH_REQUIRED |
| TR-10 MCP path 改变 | false | REAUTH_REQUIRED |
| TR-11 path 大小写改变 | false | REAUTH_REQUIRED |
| TR-12 非根尾斜杠改变 | false | REAUTH_REQUIRED |
| TR-13 query 值改变 | false | REAUTH_REQUIRED |
| TR-14 query 顺序改变 | false | REAUTH_REQUIRED |
| TR-15 issuer 改变 | true（URI 等价） | REAUTH_REQUIRED（issuer 不同） |
| TR-16 stored 缺 resourceUri | false（stored 无效） | REAUTH_REQUIRED |
| TR-17 resourceUri 无法解析 | false（current 无效） | BLOCK_INVALID_CONFIGURATION |
| TR-18 URI 含 userinfo | false（current 无效） | BLOCK_INVALID_CONFIGURATION |
| TR-19 URI 含 fragment | false（current 无效） | BLOCK_INVALID_CONFIGURATION |
| TR-20 A → B（端口 41001 → 41002） | false | REAUTH_REQUIRED |

统计：URI 等价 7 行（TR-01…TR-06、TR-15）、不等价 13 行；
任一侧无效 4 行（TR-16…TR-19）；动作分布为
SAME 6 / REAUTH 11 / BLOCK 3。`equivalent` 只量 URI 等价，
TR-15 是唯一 URI 等价但动作仍为重新授权的行（issuer 驱动）。

## 两个默认从严处理（§8 / §5.2 规则 5、7）

- **TR-14（query 顺序改变）：** §5.2 规则 7 明确“不对 query 参数
  排序”，故 `?a=1&b=2` 与 `?b=2&a=1` 的 canonical 形式不同，
  默认视为不同 URI，`REAUTH_REQUIRED`。这不是 RFC 语义等价判断，
  而是本项目冻结的保守规则。
- **TR-12（非根尾斜杠改变）：** §5.2 规则 5 明确非根 path 尾斜杠
  保持语义差异，不得为提高通过率一律去掉尾斜杠，故 `/mcp` 与
  `/mcp/` 默认不同，`REAUTH_REQUIRED`。只有根路径 `/` 享有
  有无等价（TR-04）。

## 需要说明的取数口径

- **issuer：** TR-01 相同 issuer；TR-15 issuer 改变；其余相同或缺失。
  TR-04 两侧 issuer 均缺失、TR-06 仅 stored 一侧提供，记
  `NOT_AVAILABLE`，按 §5.3 不触发 issuer 分支。其余行两侧 issuer
  相同（`https://auth.example.com`）。
- **TR-16：** stored 缺 resourceUri（`null`），current 正常；按 §5.3
  第一分支 fail closed → `REAUTH_REQUIRED`。
- **TR-17/18/19：** 无效一侧取 current（stored 正常），按 §5.3 第二
  分支 → `BLOCK_INVALID_CONFIGURATION`，与 §8 “阻止连接 / 判为
  无效配置”一致。TR-17 用 `http://[::1`（WHATWG 抛
  `ERR_INVALID_URL`）；TR-18 用 `http://user:pass@example.com/mcp`；
  TR-19 用 `http://example.com/mcp#section`。
- **TR-20：** 按 §16 样例端口，A=`http://127.0.0.1:41001/mcp`，
  B=`http://127.0.0.1:41002/mcp`，server name 不变。Oracle 只给
  绑定预期（`REAUTH_REQUIRED`）；“B 收到 0 个 A 的 Bearer Token”
  是运行期捕获证据，由 T004/T008 的 A/B loopback 实测验证，
  不在本 Oracle 的判定范围内。
- **假 Token：** 本 Oracle 不生成、不保存、不输出任何 Token 明文；
  场景表里也没有 Token。TR-18 的 `user:pass` 是 §5.2 规则 8 的
  userinfo 语法示例，不是真实凭据。

## 本 Oracle 不覆盖的范围

- 不是完整 RFC URI 等价判定器：只验证 PROJECT_BOOK §5 冻结的
  有限规则（大小写、默认端口、根路径、IDN、IPv6、path/query
  保守语义、userinfo/fragment/非法 scheme 拒绝、issuer 精确比较）。
- 不判定百分比编码等价、空 query 与无 query 是否等价、默认端口
  之外的 userinfo 细节、相对引用解析等 §5 未冻结的情形。
- 不验证 HTTP 行为：不发请求、不启动服务器、不验证 B 是否收到
  Token、不验证临时 profile 清理——这些属 T003/T004/T008。
- 不覆盖 Windows 实测；本 Oracle 在 Linux VM、Node v24.22.1 上运行。

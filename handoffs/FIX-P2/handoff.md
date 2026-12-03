# P038 FIX-P2 修复交接（handoff.md）

- 任务：P038 TokenRoute FIX-P2 批量修复（T009 findings F-02/F-03/F-05/F-07/F-08/F-09）
- 分支：`fix-p2`（专属 worktree `/home/hatch/workspace/projects/P038-tokenroute-fix-p2/`）
- 输入 commit：`72b6a1f`；输出 commit：`b055816`
- 日期：2026-12-03 ~19:40–19:55 GMT；Node v24.22.1，npm 10.9.4
- 结论：**六项全部关闭，七条验收命令全部 exit 0。** 未动禁止文件（`src/core/verdict.ts`、`src/adapters/simulator/index.ts`、`src/cli/index.ts`、docs/ADR* 均无改动，`git status` 核实）。

## 1. 逐项关闭证据（复现 — 修复 — 验证）

### F-02 (P1) — README.md 重写 ✅
- 复现：输入 commit 的 README 第 31 行仍是 T001 骨架文字（"Only the skeleton exists…not built yet"），且未提 Gemini/S2 暂缓（T009 PACK_03 §5 已核实）。
- 修复：全文重写 README.md。如实写已建成状态（T001–T008：类型契约与 URI 内核、Loopback 实验室、Simulator + 20 场景、CLI 与 JSON/HTML 报告、React UI、全量集成与隐私门禁）、实测测试数（270 vitest + 9 E2E）、20 场景固定 20/20、TR-20 有缺陷泄漏控制通过；明确写 Gemini CLI 适配器缺失（`--adapter gemini-cli` exit 3 UNSUPPORTED_VERSION，S2 未达成，当前版是 Simulator-only、不是完整 MVP，T005 暂缓）；七条验收命令 + 退出码矩阵（0/1/2/3/4，退出码 2 亲自跑 bogus adapter 核实）；证据位置（evidence/、review/、handoffs/）；WINDOWS_NOT_TESTED；`npm audit` 未审计（T009 记录，端点被策略挡）。
- 验证：README 全文 grep "not built yet|placeholder" 0 命中；退出码矩阵逐项与 CLI 源码及实测一致（0/1/3 终验实测，2 亲自跑，4 见 `src/cli/index.ts` cmdRun 与 report.test.ts CLI 测试）。

### F-03 (P2) — `docs/SECURITY_BOUNDARY.md` §4 许可口径 ✅
- 复现：三数不一致——license-checker 192 vs `npm ci` 194 vs lockfile 244（T009 PACK_03 §4）。
- 修复：定 lockfile 口径为规范方法并写明（`package-lock.json` 的 `packages` 映射条目，不含根条目，即每个安装路径，含嵌套重复），§4 改为该口径的数字；另注明旧数来自不同方法、已被取代而非矛盾：license-checker 192（按包名去重，T008 日志 `10-license-review.log` 亲自核对为 `license-checker --summary`）、`npm ci` 报告 194（本次 `npm ci` 亲自跑出 "added 194 packages"）、磁盘已装 `package.json` 文件 215 个（亲自计数，与 T009 的 215 一致）。
- 验证：亲自从 lockfile 计数：244 条目，MIT 220、Apache-2.0 6、ISC 13、BSD-3-Clause 3、BSD-2-Clause 1、CC-BY-4.0 1；0 未知、0 copyleft；与 `THIRD_PARTY_NOTICES.md` 的全 lockfile 扫描行一致。无依赖改动。

### F-05 (P2) — `src/reports/report-schema.ts` `validateReport` 校验 summary ✅
- 复现（修前，`logs/repro-f05-before.log`）：手改报告——第 0 行 verdict 改为 LEAK_DETECTED、matched=false，summary.leaked 仍为 0、summary.matched=19——`validateReport` 返回 ok=true、errors=[]。
- 修复：`validateReport` 在场景行校验后交叉核对 summary 五项：leaked/falseReauth/incomplete/blocked 分别等于对应 verdict 的行数，matched 等于 matched===true 的行数；行 verdict 非法或 matched 非布尔时该行已另报错误，此处跳过，不掩盖行级错误。模块头注释同步说明。
- 验证（修后，`logs/repro-f05-after.log`）：同一篡改报告 ok=false，错误为 `summary.leaked: must equal the number of scenario rows with the corresponding value (expected 1, got 0)`。新增单测 2 个（tests/unit/report.test.ts）：篡改 leaked=0 与篡改 matched=20 均被拒绝且报错点名对应字段；一致的 LEAK 报告（leaked=1、matched=19）仍通过。`npm test` 270/270。

### F-07 (P2) — `src/core/validate.ts` `presentIssuer` 空白判定 ✅
- 复现（修前，`logs/repro-f07-f08-before.log`）：`presentIssuer` 对 issuer `" "` 返回 `" "`；`compareCredentialBinding` 单侧空白 issuer 对真实 issuer 得 MISMATCHED → REAUTH_REQUIRED，双侧空白也得 MISMATCHED，与 `isNonEmptyString` 的 trim 判定自相矛盾。
- 修复：`presentIssuer` 改用 `isNonEmptyString`（trim 后非空判定）；模块头注释同步为"trim 后非空"。
- 验证（修后，`logs/repro-f07-f08-after.log`）：`presentIssuer(" ")` 为 undefined；单侧/双侧空白 issuer 的 `issuerCheck` 均为 NOT_AVAILABLE（单侧 action 为 SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED，即不再因空白 issuer 误判重授权）。新增单测 2 个（tests/unit/binding.test.ts）：`presentIssuer` 对 `" "`/`"\t"`/空白换行返回 undefined；单侧与双侧空白 issuer 比较均为 NOT_AVAILABLE。`npm test` 270/270。

### F-08 (P2) — `src/lab/request-capture.ts` 空 bearer 守卫 ✅
- 复现（修前，`logs/repro-f07-f08-before.log`）：`record("POST", "/mcp", { authorization: "Bearer " })` 抛错 `fake-token: cannot fingerprint an empty token`（`fingerprintToken("")` 抛错），而 `loopback-server.ts` 的 `#handle` 会吞掉该错，请求漏计。
- 修复：`record` 在指纹化前守卫空 bearer：bearer 为 "" 时记头存在（authorizationHeaderCount+1）、无指纹、matched=false，请求照常计入。`loopback-server.ts` 本身无需改动（其 catch 仍为防御层）。`record` 注释同步说明。
- 验证（修后，`logs/repro-f07-f08-after.log`）：同一调用不再抛错，返回 entry `{ method: "POST", path: "/mcp", hasAuthorizationHeader: true }`（无 authorizationFingerprint），requestCount=1。新增测试 2 个（tests/integration/loopback.test.ts）：直接 record 空 bearer（计 1 头、1 请求、matched=false、无指纹，随后真实 bearer 仍能匹配）；真实 HTTP 往返发 `Authorization: Bearer `（计 1 头、1 请求、matched=false；注：Node HTTP 解析器会 trim 尾部空白，故 live 测试不断言指纹字段——空 bearer 守卫本身由直接 record 测试钉死）。`npm run test:integration` 10/10。

### F-09 (P2) — `src/ui/components/Timeline.tsx` "connect A" 步条件化 ✅
- 复现：单场景 TR-20 报告加载后，"connect A" 步仍写"本轮 TR-01 已到 A"（T009 PACK_03 §1，组件文本核实）。
- 修复：按报告是否含 TR-01 行条件化该句：含 TR-01 行时保留原句（"see TR-01"）；否则写 "TR-01 is not part of this run, so no same-resource control is shown here; this scenario reconnected to B." 目的地为 A 的行不受影响。
- 验证：新增 E2E 测试 1 个（tests/e2e/ui.spec.ts，真实 CLI 单跑 TR-20 后加载）：单场景 TR-20 时间线含 "TR-01 is not part of this run" 且不含 "see TR-01"；同一测试加载 TR-ALL 报告核实原句仍在。`npm run test:e2e` 9/9。

## 2. 验收命令（终验轮，全部亲自跑，无管道测退出码）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `npm run typecheck` | 0 | 通过 |
| `npm test` | 0 | **270/270**（6 文件：binding 99、resource-uri 35、report 22、loopback 10、simulator 103、smoke 1；基线 264，新增 6：F-05×2、F-07×2、F-08×2） |
| `npm run test:integration` | 0 | **10/10**（基线 8，新增 F-08×2） |
| `npm run test:e2e` | 0 | **9/9**（基线 8，新增 F-09×1） |
| `npm run verify:offline` | 0 | (a)–(d) 全 PASS |
| `npm run verify:privacy` | 0 | (a)–(d) 全 PASS，0 命中，297 文件 |
| `npm run build` | 0 | 38 模块，dist 建成 |
| `run --adapter simulator --suite TR-ALL` | 0 | 20/20，externalRequests=0 |
| `run --adapter simulator-defective --suite TR-20` | 1 | LEAK_DETECTED，B 2/2/true（预期） |
| `run --adapter gemini-cli --suite TR-20` | 3 | UNSUPPORTED_VERSION（S2 未达成，README 如实写） |
| `run --adapter bogus --suite TR-ALL` | 2 | 非法参数（README 退出码矩阵核实） |

完整日志：`logs/01–11`（终验轮）+ `logs/baseline-*`（修前基线 CLI）+ `logs/repro-*-before/after`（F-05/F-07/F-08 复现与修复验证）；合并版见 `stdout.log` / `stderr.log`；退出码见 `exit-codes.txt`；数字汇总见 `test-summary.json`。全部日志经 grep 核实：除 `verify:privacy` 日志自身的模板字符串 `tr_fake_<scenarioId>_<digest>`（格式文档，无摘要值）外，无任何 Token 值出现。

## 3. 未修项

- **F-01（P1）与 F-10（P2）**：并行 FIX-F01 会话负责（`src/core/verdict.ts`、`src/adapters/simulator/index.ts`、`src/cli/index.ts`），本会话未碰这些文件。
- **F-04（P2）**：截图须等 F-01 合并后重拍（`evidence/screenshots/ui-leak.png` 等四张），本会话未重拍。
- **F-06（P2）**：`SIMULATOR_COMMIT` 占位符由 T010 冻结时注入真实 HEAD，本会话未动。

## 4. 改动文件（10 个源码/测试/文档文件 + 本交接包）

`README.md`、`docs/SECURITY_BOUNDARY.md`、`src/core/validate.ts`、`src/lab/request-capture.ts`、`src/reports/report-schema.ts`、`src/ui/components/Timeline.tsx`、`tests/e2e/ui.spec.ts`、`tests/integration/loopback.test.ts`、`tests/unit/binding.test.ts`、`tests/unit/report.test.ts`（完整清单见 `changed-files.txt`；交接包自身列为 `handoffs/FIX-P2/` 目录）。

## 5. 其他如实记录

- 修复过程中 `npm run typecheck` 曾两次 exit 2：一次是新 E2E 测试编辑时丢了 INCOMPLETE 测试的开头行（当场补回），一次是 report-schema.ts 交叉核对闭包内 TS 类型收窄丢失（改为先取 `const rows: unknown[]` 再用）；两次均已修好，终验 typecheck exit 0。
- `npm ci` 本次亲自跑出 "added 194 packages"（与 T008 的 194 一致）；lockfile 244 条目口径见 F-03。
- MEMORY.md 在本会话期间被外部改动一次（vector-paper G2 更新），与本任务无关，仅记录。
- Windows 未实测：WINDOWS_NOT_TESTED。

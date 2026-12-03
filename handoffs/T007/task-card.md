# P038-T007 任务卡 — 本地可视化 UI

- **任务：** P038-T007（计划 §5 T007；项目书 §7 用户流程与完整 UI 设计、§7.3 可访问性、§10.3 报告 schema、§13 硬性规则）
- **分支：** `t007-react-ui`（专属 worktree `~/workspace/projects/P038-tokenroute-t007/`）
- **输入 commit：** `8115ea7`（= 已合并 T001+T002+Oracle+T003+T004+T006 的 main）
- **输出 commit：** 见 `output-commit.txt`（代码提交；交接包与 PROGRESS.md 在随后的 finalize 提交）
- **日期：** 2026-12-03 ~19:10–19:25 GMT（实测时间以日志为准）
- **基线：** `npm ci` exit 0；改动前 `npm test` 264/264 全绿；改动后全量回归 264/264 全绿

## 目标

完成 A → credential store → B 路由图、身份差异、场景列表和事件时间线。
输出：`src/ui/*`（App.tsx、components/、styles.css）、`tests/e2e/ui.spec.ts`、截图 `evidence/screenshots/`。

## 输出

- `src/ui/App.tsx` — 页面状态机：加载 latest/`?run=`/`?fresh=1`、Run/Clear/Export 接线、错误分阶段提示
- `src/ui/run-status.ts` — 仅展示聚合：报告字段 → §7.2 状态栏枚举、verdict 文案、筛选、run summary 文本（不裁决、不重算 canonicalize/binding）
- `src/ui/scenario-display-data.ts` — 浏览器安全展示数据：issuer 取值表（逐项抄自冻结场景表）与 fixture issuedAt；因 `scenarios.ts` 拖入 `node:crypto` 无法进浏览器包，故单列
- `src/ui/components/StatusBar.tsx` — 顶部状态栏：项目名、适配器名与版本、运行状态（文字+标记）、Run suite / Clear temp profile / Export report
- `src/ui/components/RunControls.tsx` — 适配器/套件选择（gemini-cli 明确禁用：T005 held）
- `src/ui/components/RouteGraph.tsx` — A → Credential Store → B 路由图（指纹-only、方向按报告 destination、泄漏红阻断/安全绿结果）
- `src/ui/components/IdentityPanel.tsx` — 存储/当前 URI 与 canonical URI（报告原文）、逐段 diff（展示用原始分段比较）、issuer 对比（issuerCheck 为报告值）、期望 vs 实际行为
- `src/ui/components/ScenarioList.tsx` — 20 行场景表 + LEAK / SAFE / FALSE_REAUTH / INCOMPLETE 筛选（按报告 verdict 字段）
- `src/ui/components/Timeline.tsx` — 8 步事件时间线；时间戳只用报告 startedAt/finishedAt 与 fixture issuedAt，其余步明示“报告无逐事件时间戳”，不编造
- `src/ui/components/ReportPanel.tsx` — 报告摘要、HTML 报告链接、Copy run summary、JSON 预览
- `src/ui/styles.css` — 系统字体栈，无远程字体/脚本；状态文字+标记，不只靠颜色
- `src/local-server/index.ts`（扩展，唯一服务器改动）— `GET /api/reports/latest`、`/api/reports/<runId>`、`POST /api/run`（白名单 adapter/suite，子进程执行真实 CLI run，返回报告 JSON；非法参数 400）、`POST /api/clean`（复用 T006 `cleanRun("latest")`，无自写删除逻辑）；仍只绑 127.0.0.1，无代理、无外网
- `src/main.tsx` — 仅加 styles.css import
- `playwright.config.ts` — E2E 改走真实构建 + `tokenroute ui`（4173），不再用 Vite dev（dev 下无 /api）
- `tests/e2e/ui.spec.ts` — 8 个 E2E 测试（加载、四面板、SAFE 20 行+筛选、LEAK 红告警、INCOMPLETE、键盘 Tab+Enter 真实运行、无 Token 明文扫描、API 白名单、Clear）
- `scripts/derive-incomplete-report.ts` — 从真实 CLI 报告派生 INCOMPLETE 报告：TR-20 verdict 由冻结 T002 核心对 null observation 算出（非手填），schema 校验后落盘，不动 latest.txt
- `scripts/capture-ui-screenshots.ts` — 四张截图的拍摄脚本（真实 CLI 运行 + Playwright）
- `evidence/screenshots/ui-pre-run.png`、`ui-safe.png`、`ui-leak.png`、`ui-incomplete.png` + `README.md`（每张的报告来源 runId 与拍摄方式）

## 禁止项遵守

- 未修改 `src/core/`、`src/adapters/`、报告 schema（`src/reports/report-schema.ts`）、PROJECT_BOOK.md、IMPLEMENTATION_PLAN.md；package.json 未动（无依赖升级）。
- UI 不实现第二套 verdict 算法：所有 verdict/等价判定读报告字段；逐段 diff 只是原始 URI 分段的展示比较，不做 canonicalize；issuer 对比结果读报告 `issuerCheck`。
- 运行时无公网请求；页面与服务器只走 loopback；报告/日志/测试输出/截图里无 Token 明文（假 Token 亦然，只显示指纹；全 worktree 20 个真实假 Token 值扫描零命中）。
- 不读用户默认 HOME、真实 Gemini profile、Keychain、真实 Token。
- Windows 未实测：WINDOWS_NOT_TESTED。

## 已知口径（留给 T008/T009，不在本任务悄悄改）

- INCOMPLETE 报告无法由 CLI 真实跑出（simulator 总能完成证据），故用派生报告（T002 核心算 verdict + schema 校验），来源与方法在截图 README、派生脚本头与 handoff.md 中三处明示。
- `derive-incomplete-report.ts` 与 `capture-ui-screenshots.ts` 是证据生成脚本（scripts/），不在产品运行路径上。
- 场景表“Expected”列长词换行较碎（`SAFE_REAUTH_REQUIRE D` 式断行）——纯视觉 P2，不影响内容，登记在此。

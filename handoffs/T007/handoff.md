# P038-T007 交接 — 本地可视化 UI

- **任务：** P038-T007（计划 §5 T007；项目书 §7、§7.3、§10.3、§13）
- **分支：** `t007-react-ui`（专属 worktree `~/workspace/projects/P038-tokenroute-t007/`）
- **输入 commit：** `8115ea7`（已合并 T001+T002+Oracle+T003+T004+T006 的 main）
- **输出 commit：** `db64beac33d87a03f63618ab78b44c1d5f04f41b`（短 `db64bea`）
- **日期：** 2026-12-03 ~19:10–19:25 GMT
- **基线：** `npm ci` exit 0；改动前 `npm test` 264/264 全绿；改动后全量回归 264/264 全绿
- **Windows：** WINDOWS_NOT_TESTED（仅 Linux 实测）

## 1. 改动文件（29 个，见 `changed-files.txt`）

| 文件 | 变化 | 职责 |
|---|---|---|
| `src/ui/App.tsx`（改） | 占位 → 364 行状态机 | 页面状态机：加载 latest/`?run=`/`?fresh=1`、Run/Clear/Export 接线、错误分阶段提示 |
| `src/ui/run-status.ts`（新） | +164 行 | 仅展示聚合：报告字段 → §7.2 状态栏枚举、verdict 文案、筛选、run summary 文本 |
| `src/ui/scenario-display-data.ts`（新） | +58 行 | 浏览器安全展示数据：issuer 取值表（逐项抄自冻结场景表）与 fixture issuedAt |
| `src/ui/components/StatusBar.tsx`（新） | +76 行 | 顶部状态栏：项目名、适配器名与版本、运行状态（文字+标记）、三个动作按钮 |
| `src/ui/components/RunControls.tsx`（新） | +85 行 | 适配器/套件选择（gemini-cli 明确禁用：T005 held） |
| `src/ui/components/RouteGraph.tsx`（新） | +158 行 | A → Credential Store → B 路由图（指纹-only、方向按报告 destination、泄漏红阻断/安全绿结果） |
| `src/ui/components/IdentityPanel.tsx`（新） | +207 行 | 存储/当前 URI 与 canonical URI（报告原文）、逐段 diff、issuer 对比、期望 vs 实际行为 |
| `src/ui/components/Timeline.tsx`（新） | +127 行 | 8 步事件时间线；时间戳只用报告 startedAt/finishedAt 与 fixture issuedAt |
| `src/ui/components/ScenarioList.tsx`（新） | +127 行 | 20 行场景表 + LEAK / SAFE / FALSE_REAUTH / INCOMPLETE 筛选 |
| `src/ui/components/ReportPanel.tsx`（新） | +105 行 | 报告摘要、HTML 报告链接、Copy run summary、JSON 预览 |
| `src/ui/styles.css`（新） | +415 行 | 系统字体栈，无远程字体/脚本；状态文字+标记，不只靠颜色 |
| `src/local-server/index.ts`（改） | +388/−26 | 加 `GET /api/reports/latest`、`/api/reports/<runId>`、`POST /api/run`、`POST /api/clean`；仍只绑 127.0.0.1 |
| `src/main.tsx`（改） | +1 行 | 仅加 styles.css import |
| `playwright.config.ts`（改） | 15 行 | E2E 改走真实构建 + `tokenroute ui`（4173），不再用 Vite dev（dev 下无 /api） |
| `tests/e2e/ui.spec.ts`（新） | +265 行 | 8 个 E2E 测试（见 §4） |
| `scripts/derive-incomplete-report.ts`（新） | +107 行 | 从真实 CLI 报告派生 INCOMPLETE 报告（T002 核心算 verdict，schema 校验） |
| `scripts/capture-ui-screenshots.ts`（新） | +181 行 | 四张截图的拍摄脚本（真实 CLI 运行 + Playwright） |
| `evidence/screenshots/`（新） | 4 PNG + README | `ui-pre-run.png`、`ui-safe.png`、`ui-leak.png`、`ui-incomplete.png`（见 §5） |
| `handoffs/T007/`（新） | 9 文件 | 本交接包 |

未碰：`src/core/`、`src/adapters/`、报告 schema（`src/reports/report-schema.ts`）、PROJECT_BOOK.md、IMPLEMENTATION_PLAN.md、package.json（无依赖升级）。`git diff --name-only HEAD` 对禁区零命中。

## 2. 页面结构与项目书 §7 的逐项对照

| §7 要求 | 实现位置 | 对照 |
|---|---|---|
| 顶部状态栏：项目名 TokenRoute | `StatusBar.tsx` | ✓ 标题 + 适配器名与版本（取自报告 adapter 字段；未加载时写“none loaded yet”） |
| 运行状态 READY / RUNNING / LEAK_DETECTED / SAFE / INCOMPLETE | `run-status.ts: deriveRunStatus()` + `StatusBar.tsx` | ✓ 状态是文字 + 标记（○/◌/✕/✓/!），不只靠颜色；映射只读报告字段：`summary.leaked>0` → LEAK_DETECTED；任一 INCOMPLETE 行/证据不完整/清理失败/行 verdict≠expected → INCOMPLETE；其余全 matched → SAFE；运行中 → RUNNING；无报告 → READY |
| 按钮 Run suite / Clear temp profile / Export report | `StatusBar.tsx` + `App.tsx` | ✓ 三个原生按钮，键盘可达；接线见 §3 |
| 路由图：左绿 Server A（原始资源身份） | `RouteGraph.tsx` | ✓ A 节点：storedResourceUri + storedCanonicalUri（报告原文） |
| 中央 Credential Store（假 Token 指纹、resource URI、issuer） | `RouteGraph.tsx` | ✓ 只显示 `tokenFingerprint`（SHA-256 前 16 hex），注“Token 明文永不显示”；resource URI 与 issuer（issuer 取自 `scenario-display-data.ts` 的冻结表） |
| 右侧 Server B（当前配置目标），收到假 Token 红色阻断、未收到绿色安全 | `RouteGraph.tsx` | ✓ B 节点状态按报告 `destination.fakeTokenMatched`：true → 红色 ✕ BLOCKED 告警（`role="alert"`）；false 且 verdict 非 INCOMPLETE → 绿色 ✓ SAFE；verdict INCOMPLETE 时改为中性 ! INCOMPLETE 文案（不谎称 SAFE，截图复核后修的，见 §7） |
| 连线显示实际请求方向 | `RouteGraph.tsx` | ✓ 边方向跟报告 `destination.serverId`（A 或 B），边标注请求数/认证头数/fakeTokenMatched |
| 身份差异：Stored/Current resource URI、两者 canonical URI | `IdentityPanel.tsx` | ✓ 四值全部取自报告行原文；空 canonical 显示“(invalid — empty in report)” |
| 逐段 diff：scheme / host / port / path / query | `IdentityPanel.tsx` | ✓ 浏览器 WHATWG URL 对原始 URI 字符串分段，逐段原始字符串相等比较；仅展示，不做 canonicalize、不判等价；不可解析的 URI 显示 unparseable；canonical URI（报告值）始终是权威 |
| issuer 对比及是否可用 | `IdentityPanel.tsx` | ✓ 两侧 issuer 字符串（冻结表展示值）+ 报告 `issuerCheck`：MATCHED/MISMATCHED/NOT_AVAILABLE 各有文字解释；NOT_AVAILABLE 明确写“issuer binding was NOT verified” |
| 最终期望行为与实际观察行为 | `IdentityPanel.tsx` | ✓ 报告 `expected` 与 `verdict` 原文 + 固定文案 + reauthRequired + matched |
| 事件时间线 8 步（issued、stored、connect A、config changed、reconnect、captured、verdict、removed） | `Timeline.tsx` | ✓ 8 步按 §7.2 顺序；时间戳只用报告 `startedAt`（reconnect started）、`finishedAt`（verdict emitted）与 fixture issuedAt（fake credential issued，标注 fixed）；其余步写“— (no per-event timestamp in report)”并引用佐证报告字段（capture 计数、verdict、cleanup），不编造不存在的时间戳或事件 |
| 场景列表 20 行：ID、变化类型、预期动作、观察结果、verdict | `ScenarioList.tsx` | ✓ 每行 scenarioId（按钮，点击选中驱动路由图/身份面板/时间线）、change、expected、destination 观察（serverId、请求数、认证头数、fakeTokenMatched）、verdict + 文案、matched |
| 按 LEAK / SAFE / FALSE_REAUTH / INCOMPLETE 筛选 | `ScenarioList.tsx` + `run-status.ts: filterMatches()` | ✓ 筛选只按报告行 `verdict` 字段（INCOMPLETE 另含 evidenceComplete=false 的行）；按钮带计数与 `aria-pressed`；BLOCK 行只在 ALL 下可见 |
| 报告区：JSON 预览、HTML 报告打开、Copy run summary | `ReportPanel.tsx` | ✓ JSON 预览为报告对象原文（schema 保证只含指纹）；HTML 报告链接 `/reports/<runId>/report.html`（本地服务器服务）；Copy run summary 用报告字段拼文本，剪贴板不可用时回退 `execCommand` 并明示失败 |
| 不显示任何真实 Token；假 Token 只在合成 fixture 面板中以指纹形式可见 | 全 UI | ✓ 页面文本 20 个真实假 Token 值扫描零命中（E2E 第 6 测 + 全 worktree 扫描，见 §4）；产品不读真实 Token |
| §7.3：颜色之外有文字状态 | 全 UI | ✓ 状态、告警、筛选、匹配全部有文字；✓/✕/!/○ 为文字标记 |
| §7.3：键盘可完成适配器选择、运行、导出、清理 | 全 UI | ✓ 全部原生 button/select；E2E 第 5 测全程键盘（Tab 定位、End 选 TR-20、Enter 触发运行） |
| §7.3：错误提示说明失败阶段 | `App.tsx` + `local-server/index.ts` | ✓ 失败文案格式“Failed at stage: <阶段> — <原因>”，阶段取自服务器返回的 stage（config-validation / adapter-startup / connection / capture-or-report / report）；`POST /api/run` 的 CLI 退出码映射：2→config-validation、3→adapter-startup、4→capture-or-report |
| §7.3：不以动画替代实际证据 | 全 UI | ✓ 无动画；时间线、计数、 verdict 全部是报告字段 |
| §7.3：只连接本机 loopback，不下载远程字体或脚本 | 全 UI + 服务器 | ✓ 系统字体栈；构建产物无外部引用；服务器只绑 127.0.0.1，无代理、无外网 |

## 3. Run / Clear / Export 的接线方式

- **Run suite** — UI `POST /api/run {adapter, suite}` → 服务器白名单校验（adapter ∈ `simulator|simulator-defective`，suite ∈ `TR-ALL|TR-01…TR-20`，非法 → 400 + stage `config-validation`，不执行）→ 服务器以子进程执行真实 CLI（`node node_modules/tsx/dist/cli.mjs src/cli/index.ts run --adapter … --suite … --format json`，120 秒超时；同一时间只允许一个运行中任务，第二个得 409）→ 从 CLI stdout 的 `Report: <path>` 行定位报告（路径必须落在 runs 根内）→ 读回并 `assertValidReport` 校验 → 200 返回报告 JSON。CLI 退出 0 或 1 都返回报告（1 = 检出泄漏，是报告结果不是失败）；其他退出码 → 500 + stage（见 §2 错误行）。UI 收到后换报告、按“首个 LEAK 行 → TR-20 → 首行”选中默认场景、显示 `Run complete: <runId>`。
- **Clear temp profile** — UI `POST /api/clean {run: "latest"}` → 服务器直接调 T006 `cleanRun("latest")`（复用，无自写删除逻辑）：删除最新运行目录 + 只清扫带 marker 的 TokenRoute 临时目录 → 200 返回 `{runId, deleted, skippedUnmarked}`。UI 显示清理结果并注明“运行目录已删，当前显示的是内存中的报告副本”。实测：最新运行目录被删、0 个残留 temp profile（运行本身已清）、0 个未标记目录跳过。
- **Export report** — UI 本地用 Blob 下载当前报告 JSON（文件名 `<runId>.json`）；HTML 报告是到本地服务器 `/reports/<runId>/report.html` 的新标签链接（T006 既有路由）。导出按钮无报告时禁用。

## 4. 验收命令与全量回归（全部实测，退出码见 `exit-codes.txt`，输出见 `stdout.log` / `stderr.log`）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `npm run test:e2e -- ui` | 0 | **8/8 通过**（16.0s）：加载、四面板、SAFE 20 行+筛选、LEAK 红告警、INCOMPLETE、键盘 Tab+Enter 真实运行、无 Token 明文扫描、API 白名单、Clear |
| `npm run build` | 0 | `tsc -b && vite build` 成功（38 模块，dist 249.50 kB JS） |
| `npm run typecheck` | 0 | `tsc --noEmit` 无报错 |
| `npm test`（全量回归） | 0 | **264/264**（6 文件），与改动前基线一致，零回归 |

补充实测（`test-summary.json`）：
- 手动 API 冒烟：`GET /api/reports/latest` 200；非法 adapter（gemini-cli）400；非法 suite（TR-99）400；`POST /api/run` TR-20 返回报告（HTTP 200，CLI 内 exit 0）；`POST /api/clean` 200。
- 截图用运行：SAFE `run-20261203-191635-593907`（simulator TR-ALL，20/20 matched，exit 0）；LEAK `run-20261203-191636-b74656`（simulator-defective TR-ALL，20/20 matched，leaked 11，exit 1——预期，泄漏被检出）。
- Token 明文扫描：20 个真实假 Token 值在全 worktree（除 .git、node_modules、.tokenroute、dist、test-results、playwright-report）零命中。`tr_fake_` 字面只出现在 T003 生成器本身与 E2E 扫描器（内存内重算待扫值，不含任何真实 Token 值）。

## 5. 四张截图的报告来源（`evidence/screenshots/README.md` 同记）

| 截图 | 报告来源 runId | 状态 | 拍摄方式 |
|---|---|---|---|
| `ui-pre-run.png` | （无报告 — `/?fresh=1`） | READY，空面板 | `scripts/capture-ui-screenshots.ts`，Playwright Chromium，1440x900，全页 |
| `ui-safe.png` | `run-20261203-191635-593907` | SAFE（固定模式 TR-ALL，20/20 matched） | 同上，`?run=<runId>` 加载真实 CLI 报告 |
| `ui-leak.png` | `run-20261203-191636-b74656` | LEAK_DETECTED（有缺陷模式 TR-ALL，11 行泄漏） | 同上 |
| `ui-incomplete.png` | `run-20261203-191636-26c823` | INCOMPLETE（派生，见下） | 同上 |

INCOMPLETE 报告的诚实来源：没有 CLI 运行能真实产出 INCOMPLETE verdict（simulator 总能完成证据），所以用 `scripts/derive-incomplete-report.ts` 从 SAFE 报告派生：取其 TR-20 行，请冻结 T002 核心对 null observation 算 verdict（`decideVerdict` 按 verdict.ts 规则 3 返回 INCOMPLETE——verdict 值是核心算出的，不是手填的），只改该行 verdict/matched/evidenceComplete 与 run 汇总，换新 runId，`assertValidReport` 校验后落盘；源运行的时间戳保留、`latest.txt` 不动。四张截图均经目视核查（路由图、身份面板、时间线、场景表、报告区齐全；SAFE 绿、LEAK 红、INCOMPLETE 琥珀）。

## 6. UI 不实现第二套 verdict 算法的落实

- `src/ui/run-status.ts` 头部写明 DISPLAY ONLY：`deriveRunStatus()` 只读报告 `summary`/`scenarios` 字段做 §7.2 状态栏聚合；`verdictDisplayText()` 是固定文案表；`buildRunSummaryText()` 是字段格式化。
- `IdentityPanel` 的逐段 diff 只比较 WHATWG URL 解析出的原始分段字符串，不做 canonicalize、不判等价；canonical URI 一律取报告值。
- `scenario-display-data.ts` 的 issuer 表是展示数据（因 `scenarios.ts` 经 `fake-token.ts` 拖入 `node:crypto`，Vite 无法打进浏览器包，故单列并注明来源与同步义务）；issuer 对比结果一律读报告 `issuerCheck`。
- 构建曾因 `scenarios.ts` → `node:crypto` 失败一次，改单列展示数据后 `npm run build` exit 0（见 task-card §已知口径）。

## 7. 过程记录与修复

- 截图目视复核发现 INCOMPLETE 行的 B 节点文案自相矛盾（“✓ SAFE — … Verdict: INCOMPLETE”），当场修为中性 INCOMPLETE 告警（RouteGraph.tsx），重跑 E2E 8/8 与截图脚本后复核通过。
- 一次 exec 会话被自己的 `pkill -f "tsx src/cli/index.ts ui"` 误杀（pkill 匹配到自身命令行，AGENTS.md 已有同类教训）；改用 `ss`/`ps` 查端口与进程确认服务器已停，未影响结果。
- `run_one` 包装的退出码记录初版只写了 `npm`，已在 `exit-codes.txt` 中改写为完整命令行；日志原文（stdout.log 67 行）仍保留四条命令的完整输出以备核对。

## 8. 下一步

- **T008 全量集成与隐私门禁**：输入 commit `db64beac33d87a03f63618ab78b44c1d5f04f41b`（本任务输出 commit）；T008 按计划 §5 跑全量测试、网络隔离、秘密扫描、依赖审查与清理测试。注意：T007 的 E2E 与截图脚本每次运行都会产生新的 `.tokenroute/runs/`（gitignored），以及 `latest.txt` 指向变化——T008 的隐私/清理门禁应以此为准核对。
- 留给 T008/T009 的登记项：场景表长词换行较碎（视觉 P2）；`scenario-display-data.ts` 与冻结场景表的 issuer 同步义务（T009 审查时核对）。

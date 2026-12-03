# P038-T006 任务卡 — CLI 与 JSON / HTML 报告

- **任务：** P038-T006（计划 §5 T006；项目书 §10.3、§11）
- **分支：** `t006-cli-reports`（专属 worktree `~/workspace/projects/P038-tokenroute-t006/`）
- **输入 commit：** `5599295`（= 已合并 T001+T002+Oracle+T003+T004 的 main）
- **输出 commit：** `272ce52223ecc04831674d62607d5ffc237c5f4a`（短 `272ce52`）
- **日期：** 2026-12-03 ~19:05–19:10 GMT（实测时间以日志为准）
- **基线：** `npm ci` exit 0；改动前 `npm test` 244/244 全绿

## 目标

完成 `run`、`report`、`clean`、`ui` 四个子命令和稳定的 `tokenroute.report/1`
报告 schema。`gemini-cli` 适配器（T005 暂缓）必须返回 exit 3，不得伪装支持。

## 输出

- `src/reports/report-schema.ts` — schema 类型 + 运行时校验（fail-closed，不补默认值）
- `src/reports/json-report.ts` — 从运行结果构建报告、写盘前 Token 明文断言扫描
- `src/reports/html-report.ts` — 自包含 HTML（内联 CSS、无外部引用、动态值全转义）
- `src/reports/run-store.ts` — 运行目录分配、latest 指针、报告读取、`clean` 安全删除
- `src/local-server/index.ts` — 最小本地服务器（只绑 127.0.0.1，只服务 dist/ 与运行报告）
- `src/cli/index.ts` — 在 T004 最小 `run` 基础上扩展四个子命令（text 输出逐行格式不变）
- `tests/unit/report.test.ts` — 20 个测试
- `evidence/test-logs/T006-report-sample.json` / `T006-report-sample.html` — 验收样例（扫描零命中）

## 禁止项遵守

- 未修改 `src/core/resource-uri.ts`、`src/lab/`、`src/adapters/`、PROJECT_BOOK.md、
  IMPLEMENTATION_PLAN.md；未改核心 verdict 定义；package.json 未动（无依赖升级）。
- 运行时无公网请求；UI 只绑 127.0.0.1；报告/日志/测试输出无 Token 明文（假 Token 亦然，
  只存 SHA-256 前 16 字符指纹与布尔值）。
- Windows 未实测：WINDOWS_NOT_TESTED。

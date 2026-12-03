# P038-T008 — 全量集成与隐私门禁（任务卡）

- 任务：P038-T008 全量集成与隐私门禁（计划 §5 T008，阶段门槛 §6 S4）
- 输入 commit：`89a41c0`（已合并 T001+T002+Oracle+T003+T004+T006+T007 的 main）
- 分支：`t008-integration`（专属 worktree `~/workspace/projects/P038-tokenroute-t008/`）
- 输出 commit：`5e7db5a999340d95d6ff1cdc5a7217c1daee8a92`
- 日期：2026-12-03 ~19:20–19:27 GMT；Node v24.22.1，npm 10.9.4
- 目标：合并所有模块，运行全量测试、网络隔离、秘密扫描、依赖审查和清理测试；把 T001 的两个占位门禁硬化为 fail-closed；输出 `evidence/test-logs/`、`evidence/screenshots/`、`docs/SECURITY_BOUNDARY.md`。
- 禁止项：不改冻结接口（`src/core/*` 导出签名、`src/reports/report-schema.ts`、`ClientAdapter` 接口）；不改 PROJECT_BOOK.md / IMPLEMENTATION_PLAN.md；不升级依赖主版本。
- 结果：7 条验收命令全部 exit 0；全量 vitest 264 通过；E2E 8 通过；两门禁硬化完成并通过负向测试；清理两种路径验证通过；P2 下拉框问题已小修并 E2E 回归通过。无 P0/P1。

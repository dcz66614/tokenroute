# P038 FIX-P2 — 任务卡

- 任务：P038 TokenRoute FIX-P2 批量修复（T009 审查 findings 的一部分）
- 分支：`fix-p2`（专属 worktree `/home/hatch/workspace/projects/P038-tokenroute-fix-p2/`）
- 输入 commit：`72b6a1f`（T009 合并后，见 input-commit.txt）
- 日期：2026-12-03 ~19:40–19:55 GMT；Node v24.22.1，npm 10.9.4
- 修复范围（只修这六项，不做其他任务）：
  - F-02 (P1)：README.md 重写为已建成状态
  - F-03 (P2)：`docs/SECURITY_BOUNDARY.md` §4 许可总数口径统一
  - F-05 (P2)：`src/reports/report-schema.ts` `validateReport` 校验 summary 计数
  - F-07 (P2)：`src/core/validate.ts` `presentIssuer` 空白 issuer 判定
  - F-08 (P2)：`src/lab/request-capture.ts` 空 bearer 守卫
  - F-09 (P2)：`src/ui/components/Timeline.tsx` "connect A" 步条件化
- 不修：F-01、F-10（并行 FIX-F01 会话）；F-04（截图须等 F-01 合并后重拍）；F-06（T010 负责）。
- 禁止触碰的文件（未动）：`src/core/verdict.ts`、`src/adapters/simulator/index.ts`、`src/cli/index.ts`、docs/ADR*。
- 约束：£0/$0，零真人；运行时无公网请求；不读用户默认 HOME、真实 Gemini profile、Keychain、真实 Token；报告/日志无 Token 明文（仅模板字符串 `tr_fake_<scenarioId>_<digest>`，系格式文档）；数字全部实测；Windows 写 WINDOWS_NOT_TESTED。
- 验收：七条命令 + 两条 CLI 运行，退出码见 exit-codes.txt；日志见 logs/。

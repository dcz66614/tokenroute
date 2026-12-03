# P038-T009 — 独立代码审查与修复（审查部分；不改源码）

- 任务：P038-T009 独立审查（计划 §5 T009，阶段门槛 §6 S4）
- 分支：`t009-review`（专属 worktree `~/workspace/projects/P038-tokenroute-t009/`，唯一工作地点；未碰主工作区与其他任务 worktree）
- 输入 commit：`d6981d2`（main，已合并 T001+T002+Oracle+T003+T004+T006+T007+T008；T005 暂缓）
- 输出：`review/REVIEW_INDEX.md`、`review/REVIEW_PACK_01.md`、`review/REVIEW_PACK_02.md`、`review/REVIEW_PACK_03.md` + 本交接包 `handoffs/T009/`；PROGRESS.md T009 行更新
- 硬约束：审查者不直接改任何源码；只写 `review/` 与 `handoffs/T009/`（+ PROGRESS.md T009 行）；£0/$0，零真人；运行时无公网请求；不读默认 HOME/真实 Gemini profile/Keychain/真实 Token；报告/日志无 Token 明文（负向测试临时文件已删，git status 已核）；数字全部实测；Windows 写 WINDOWS_NOT_TESTED；不得把 Simulator-only 版本说成完整 MVP；不得把未读文件标为已审查
- 验收命令（审查者亲自跑）：`npm run verify:offline`、`npm run verify:privacy`、`npm test`、`npm run build`（另跑：`test:integration`、`test:e2e`、CLI 退出码矩阵、Oracle 交叉对照重跑、`npm audit`、`verify:network-guard`、privacy 负向测试）
- 完成定义：P0/P1 为 0——本次审查发现 P1 × 2，如实列出并阻断，不压低级别；P2 × 8 记录并说明是否阻断

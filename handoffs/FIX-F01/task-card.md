# P038 FIX-F01 — 任务卡

- **任务：** P038 TokenRoute FIX-F01：修复 T009 F-01（P1）+ F-10（P2，随 F-01 关闭）
- **输入 commit：** `72b6a1f`（分支 `fix-f01`，专属 worktree `~/workspace/projects/P038-tokenroute-fix-f01/`）
- **审查依据：** `review/REVIEW_PACK_01.md` §3（F-01）与 §5 Decision 2（BLOCK 优先于 LEAK：不接受）；`handoffs/T009/handoff.md` §F-10 行
- **范围（只修 F-01/F-10）：** 泄漏谓词加目的地身份门；LEAK 优先于 BLOCK；TR-15 有缺陷模式由 ADR 定义新 verdict；同步改预期表、单测、CLI 退出映射与提示文案、报告 schema、UI 展示；Oracle 重核
- **禁区（未碰）：** README、SECURITY_BOUNDARY.md、validate.ts、request-capture.ts、Timeline.tsx（并行 FIX-P2 会话在改）；`evidence/oracle/expected-bindings.json`（binding 动作不变，不改）
- **日期：** 2026-12-03 ~19:40–20:00 GMT；Node v24.22.1，npm 10.9.4
- **现金预算：** £0 / $0；零真人；运行时无公网请求；未读用户默认 HOME、真实 Gemini profile、Keychain、真实 Token
- **Windows：** WINDOWS_NOT_TESTED（无 Windows 运行）

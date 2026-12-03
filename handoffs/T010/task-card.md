# P038-T010 — 冻结、证据包与发布候选（task card）

- **任务：** P038-T010（计划 §5 T010，阶段门槛 §6 S5）
- **输入 commit：** `071385b`（main，已合并 T001–T008 + T009 审查包 + FIX-P2 + FIX-F01 + F-04 重拍截图 + 复审 + N-01–N-03 文档修正）
- **分支：** `t010-freeze`（专属 worktree `~/workspace/projects/P038-tokenroute-t010/`）
- **日期：** 2026-12-03 ~20:02–20:10 GMT；Node v24.22.1，npm 10.9.4
- **目标：** 冻结 Git commit，生成源码包、清单、报告、最终交接包；F-06 归 T010。
- **禁止修改：** 除 F-06 的 commit 字段处理（及其测试）外，不改 src/、tests/ 业务逻辑；只写 release/、evidence/test-logs/T010/、handoffs/T010/，以及 PROGRESS.md 的 T010 行。
- **硬约束：** £0/$0，零真人；运行时无公网请求；不读用户默认 HOME、真实 Gemini profile、Keychain、真实 Token；报告/日志里不得出现任何 Token 明文；不得把 Simulator-only 版本说成完整 MVP；数字全部实测；Windows 写 WINDOWS_NOT_TESTED；`npm audit` 未执行写“未审计”；ZIP 内不得含 node_modules、dist、.tokenroute、.git、test-results；SHA256SUMS 必须 `sha256sum -c` exit 0。

## 验收命令（逐项退出码见 exit-codes.txt，日志见 evidence/test-logs/T010/）

```bash
npm ci
npm run typecheck
npm test
npm run test:integration
npm run test:e2e
npm run verify:offline
npm run verify:privacy
npm run build
npm run tokenroute -- run --adapter simulator --suite TR-ALL
npm run tokenroute -- run --adapter simulator-defective --suite TR-ALL
npm run tokenroute -- run --adapter simulator-defective --suite TR-15
npm run tokenroute -- run --adapter gemini-cli --suite TR-20
sha256sum -c release/SHA256SUMS
```

## 完成定义

- 冻结 commit 与 source.zip 逐文件哈希一致；manifest、RELEASE_NOTES、SHA256SUMS 齐全；
- Drive `07_release/` 归档，逐文件 MD5 核对一致；
- S2 未达成在 manifest、RELEASE_NOTES、PROGRESS.md 三处如实声明；
- F-06 已关闭（见 handoff.md §F-06）。

# P038 RE-REVIEW — 复审任务卡

- 任务：P038 TokenRoute RE-REVIEW（T009 findings F-01–F-10 逐项关闭核对）
- 分支：`rereview`（专属 worktree `~/workspace/projects/P038-tokenroute-rereview/`）
- 输入 commit：`36efd06`（已合并 T001–T008 + T009 审查包 + FIX-P2 + FIX-F01 + F-04 重拍截图）
- 输出 commit：见 `output-commit.txt`
- 日期：2026-12-03 ~19:54–20:05 GMT；Node v24.22.1，npm 10.9.4
- 结论：**P0 0 / P1 0；F-01–F-10 除 F-06（归 T010）外全部已关闭；新发现 P2 × 4（N-01…N-04，不阻断）。T010 可进。**

## 任务要求

- 对 T009 的 10 项 findings 逐项裁决（已关闭 / 未关闭 / 部分关闭），逐项核对关闭证据，不得只复述修复会话自述。
- F-01：读 ADR-001 全文与 `verdict.ts` 改动；亲自跑有缺陷 TR-15（预期 `REAUTH_BYPASSED`、B 0/0/false、exit 1）、TR-17/18/19（预期 `LEAK_DETECTED`、dest B、exit 1）、固定 TR-ALL（20/20 exit 0）、有缺陷 TR-20（LEAK exit 1）；核对 `REAUTH_BYPASSED` 在 types/schema/UI 三处接线；Oracle 交叉对照重跑（预期 20/20）。
- F-02：读 README 全文，核对已建成状态、Gemini 缺失/S2 未达成/Simulator-only 非完整 MVP；grep "not built yet|placeholder" 应为 0。
- F-03：核对 `docs/SECURITY_BOUNDARY.md` §4 口径与亲自跑的计数。
- F-04：亲自看 `evidence/screenshots/ui-leak.png` 与 `evidence/screenshots/README.md`（拍摄时间是否为 F-01 合并后）。
- F-05：亲自做篡改测试（真实报告手改 summary.leaked=0 保留 LEAK 行，`validateReport` 必须拒绝）；核对新增单测。
- F-06：只记录现状，归 T010，不得要求本次修复。
- F-07：亲自跑空白 issuer 单侧/双侧用例（预期 NOT_AVAILABLE），核对 `presentIssuer` 实现。
- F-08：核对空 bearer 守卫代码与新增测试（直接 record + 真实 HTTP 往返）。
- F-09：核对 Timeline 条件化文案与新增 E2E 测试。
- F-10：亲自跑有缺陷 TR-17 单跑（exit 1，提示文案应出现）与有缺陷 TR-01 单跑（exit 0，提示文案不应出现）。
- 全量回归：`npm run typecheck`、`npm test`、`npm run test:integration`、`npm run test:e2e`、`npm run verify:offline`、`npm run verify:privacy`、`npm run build`，逐项记退出码与测试数。E2E 前确认端口 4173 空闲。

## 硬约束

- £0/$0，零真人；运行时无公网请求；不读用户默认 HOME、真实 Gemini profile、Keychain、真实 Token；报告/日志里无任何 Token 明文。
- 不直接改代码：只写 `review/RE-REVIEW.md` 与 `handoffs/RE-REVIEW/`（+ PROGRESS.md 复审行）。
- 数字全部实测；Windows 未实测，写 WINDOWS_NOT_TESTED。
- 不得把 Simulator-only 版本说成完整 MVP；Gemini 适配器缺失状态不得掩盖。

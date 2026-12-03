# P038 FIX-P2-PRIVACY — 任务卡

- 任务：P038 TokenRoute FIX-R1 P2 批量修复，builder A — P2-R1-02：verify:privacy 扫描根纳入 `review/`
- 分支：`fix-p2-privacy`（专属 worktree `/home/hatch/workspace/projects/P038-tokenroute-fix-p2-privacy/`）
- 输入 commit：`c85bcd2538afa52eb8857e02a8398cb2f6efeed7`（main，见 input-commit.txt）
- 输出 commit（代码）：`3fc8ae03aa5e739a38ff0976e0fd0b2618a8e178`（见 output-commit.txt；交接包元数据为第二笔提交，见 handoff.md）
- 日期：2026-12-03 ~21:20–21:30 GMT；Node v24.22.1，npm 10.9.4
- 缺陷（R1 P2-R1-02）：`verify:privacy` 扫描根不含 `review/`——R1 计数 417 文件、0 命中，但冻结时 5 个 `review/` 文件从未被扫描，门禁未覆盖发布树的全部文件。
- 修复范围（只改这一项，不做其他任务）：
  - `scripts/verify-privacy.ts`：`SCAN_ROOTS` 加 `"review"`（置于 `"docs"` 之后）；文件头注释 (a) 的扫描根清单同步加 `review/`。日志行由 `[...SCAN_ROOTS, ".tokenroute/runs"]` 自动生成，无需另改。
  - `docs/SECURITY_BOUNDARY.md` §4：门禁 (a) 的根清单同步加 `` `review/` ``，使文档与门禁实现一致。
- 不改：扫描语义（模式表、排除项、(a)–(d) 四项判定、模板与生成值区分）一字未动；不碰 adapter 逻辑、verdict 逻辑、任何测试期望；不碰 `release/`（冻结 R1 包，`git status` 干净）。
- 约束：£0/$0，零真人；不读用户默认 HOME、真实 Gemini profile、Keychain、真实 Token；报告/日志无 Token 明文（仅模板字符串 `tr_fake_<scenarioId>_<digest>`，系格式文档）；数字全部实测；Windows 写 WINDOWS_NOT_TESTED；不宣称 FULL_CLI_E2E。
- 验收：typecheck exit 0；`npm run verify:privacy` exit 0，0 命中（计数见 test-summary.json 与 handoff.md）；全量 vitest（`TOKENROUTE_GEMINI_CLI_SRC=/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy`）312/312 exit 0；退出码见 exit-codes.txt；日志见 logs/。

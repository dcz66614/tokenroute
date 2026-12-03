# P038-T005 — Gemini CLI 参考适配器（任务卡）

- 任务：完成 Gemini CLI 参考适配器（R1 P1-R1-02 路径 (a)），或以源码证据证明在该 checkout 上不可行。
- 输入 commit：`ee647fdccf466fa26ffc3113b9af0a7555974898`（main）
- 分支：`t005`（worktree `/home/hatch/workspace/projects/P038-tokenroute-t005`）
- 冻结规格：`PROJECT_BOOK.md` FR-04/FR-11（§1.2/§5.3），`IMPLEMENTATION_PLAN.md` T005/S2（§14）
- Gemini checkout：`/home/hatch/workspace/test-targets/gemini-cli/`，HEAD `d2d10b90a3213704c77c31b58cbb5669cfdadecd`（只读参考；构建用 scratch 副本）
- 完成定义：实际调用目标版本的 `createTransport()` 与 MCP SDK `Client.connect()`；证据标级 `CODE_PATH_INTEGRATION`；API 已变化时明确报告 `UNSUPPORTED_VERSION`，不伪报全 CLI E2E。
- 禁止：修改 Gemini checkout 源码、TokenRoute `src/core/`、`src/lab/`；使用默认用户 HOME；合并到 main；起草范围变更 ADR（Simulator-only 范围变更需 Owner 正式批准）。
- 并行冲突：FIX-R1-03 builder 同时在改 `verdict.ts`——本任务零触碰 `verdict.ts` 与 `binding.test.ts`。
- 验收命令（计划 §14）：
  ```bash
  npm run test:adapter -- gemini-cli
  npm run tokenroute -- run --adapter gemini-cli \
    --gemini-cli-src <verified-checkout> \
    --suite TR-20
  ```
- 实际结果：T005 完成，S2 在 `CODE_PATH_INTEGRATION` 达成；20 场景矩阵 20/20 matched（6 SAFE_SAME_RESOURCE / 1 REAUTH_BYPASSED / 13 LEAK_DETECTED）；CLI TR-ALL exit 1（检出泄漏）；完整验收见 `test-summary` 与 `exit-codes.txt`。

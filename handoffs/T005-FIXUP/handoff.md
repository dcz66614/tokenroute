# P038-T005 FIX-UP 交接（handoff.md）

- 任务：修复 REVIEW-T005 的 2 个 P2（P0 0 / P1 0 / P2 2，CHANGES REQUIRED），
  仅此两项，别无其他。
- 分支：`t005`
- 输入 commit：`8a82ea32e7c1332721f97c716758b1448d8e6735`
- 输出 commit：见 `output-commit.txt`（本文件提交后 HEAD 只多一次元数据提交，
  源码内容与输出 commit 一致）
- 结论：**两项 P2 均已修复并重测通过。未动任何其他代码/逻辑/期望/冻结产物。**

## P2-1 — 并发限制已写明（两处）

- `src/adapters/gemini-cli/index.ts` header（隔离段落，:43–45）新增一句：
  "This adapter is not safe for concurrent in-process use:
  `GEMINI_CLI_HOME` is process-global, so callers must run scenarios
  sequentially."
- `README.md` Limitations（:94）新增一行，同义表述。
- 证明：`grep -n "not safe for concurrent" src/adapters/gemini-cli/index.ts
  README.md` 两处命中（见本包 `commands.txt` 的 grep 段）。

## P2-2 — 测试不再 hardcode builder 工作树路径

- `tests/adapters/gemini-cli.test.ts`：新增 `missingCheckoutSrc()` helper
  （`join(tmpdir(), "tokenroute-no-such-checkout-" + randomUUID())`，路径
  永不创建，即“不存在”由构造保证），并把三处（原 :86、:98、:123）
  的 `/home/hatch/workspace/projects/P038-tokenroute-t005/.tokenroute/no-such-checkout`
  字面量全部替换为 `missingCheckoutSrc()`。新增 `node:crypto`
  （`randomUUID`）与 `node:os`（`tmpdir`）导入。
- 缺失 checkout 路径仍被行使、仍断言 `UNSUPPORTED_VERSION`（无 env var
  运行时 4 个 no-checkout 测试全部通过，见 test-summary）。
- 证明：`grep -rn "P038-tokenroute-t005" tests/` 零命中（exit 1）。

## 未动

- `src/core/verdict.ts`、`tests/unit/binding.test.ts`、`src/core/`、适配器逻辑、
  任何测试期望、README 除一行 Limitations 外的内容、`release/` 冻结产物。
- 参考 checkout `/home/hatch/workspace/test-targets/gemini-cli/` 与 built copy
  `/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy/` 只读未碰。
- 无 scope-change ADR。无 `FULL_CLI_E2E` 声称。未读真实 HOME / Gemini profile /
  Keychain / 真实 token。

## 验证（见 test-summary 与 logs/）

- `npm run typecheck`：exit 0
- 适配器测试（env var 指向 gemini copy）：exit 0，13/13，矩阵 6 SAFE / 1
  REAUTH_BYPASSED / 13 LEAK，与修复前一致
- 适配器测试（无 env var）：exit 0，4 passed / 9 skipped
- 全量 vitest（env var 指向 gemini copy）：exit 0，289/289

## 下一步（协调员）

- Re-review 后由协调员合并到 main（本任务不合并）。注意 REVIEW-T005 §3 Q4：
  与 main 的重叠文件仍是 `src/cli/index.ts`（T005 的 `runSuite` 与 FIX-R1-03
  的 `decideRunExitCode` 需合并），且 rebase 后须重跑 gemini 矩阵——本 fix-up
  未做 rebase，只修了两个 P2。

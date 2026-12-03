# P038 FIX-P2-PRIVACY — 交接

- 分支 `fix-p2-privacy`，输入 `c85bcd2538afa52eb8857e02a8398cb2f6efeed7`，代码输出 `3fc8ae03aa5e739a38ff0976e0fd0b2618a8e178`（2 文件，+3/−2 行）。交接包元数据为第二笔提交（见 `output-commit.txt` 代码提交；本文件随元数据提交）。
- 改动：`scripts/verify-privacy.ts`（`SCAN_ROOTS` + `"review"`，头注释同步）与 `docs/SECURITY_BOUNDARY.md` §4（根清单同步 + `` `review/` ``）。扫描语义、模式表、排除项、(a)–(d) 判定、adapter/verdict 逻辑、测试期望均未动；`release/` 未动（冻结 R1 包）。

## 覆盖证明（数字全部实测）

- 修前基线：`npm run verify:privacy` 扫描 **570 文件**（27,040 行），0 命中，checks a/b/c/d 全 PASS，exit 0。`review/` 此时未被扫描（日志根清单无 `review`）。
- 修后：`npm run verify:privacy` 扫描 **581 文件**（28,144 行），0 命中，checks a/b/c/d 全 PASS，exit 0。根清单现为 `evidence, handoffs, docs, review, src, tests, scripts, .tokenroute/runs (+ top-level docs)`。
- 增量核对：570 → 581 = +11，其中 +7 为 `review/` 的 7 个文件（`find review -type f` = 7，共 1,071 行），+4 为基线与修后两轮之间新写的交接日志（`02-typecheck.log/.err`、`03-privacy-after-fix.log/.err`）。修后单轮增量与 `review/` 文件数精确一致。
- 模板串计数 38 → 40：+1 来自 `review/REVIEW_PACK_01.md:137`（格式串 `tr_fake_<scenarioId>_<digest>` 本身）——这本身就是 `review/` 已被实际读取的证据；另 +1 来自基线门禁日志（其 (c) 行引用的模板串）。模板出现均按门禁 (c) 计为格式文档，不计命中。
- 终跑：交接包写完后又跑一轮 `verify:privacy`（`logs/05-privacy-final.log`），exit 0，**596 文件**（28,559 行）、**0 命中**、模板串 44 次。+15 相对修后轮：7 个交接文件 + 2 个 vitest 日志 + 2 个终跑日志 + 4 个修后 vitest 轮新增的 `.tokenroute/runs/` 报告。终跑后只改了本交接包两个元数据文件内的计数字段（test-summary.json 与 handoff.md 的终跑计数），不增文件、不改代码。

## Token 明文独立核查（`tr_fake_` 的诚实口径）

- 门禁 (a) 本身（权威判定）：在内存内重算 20 个真实假 Token 值，对 581 文件逐行比对，**0 命中**。
- 独立 grep（扫描集 = `evidence/ handoffs/ docs/ review/ src/ tests/ scripts/ .tokenroute/runs/` + 顶层 4 个 md）：
  - 混凝土值形态 `tr_fake_<id>_<16 hex>`：**0 命中**。
  - 前缀 `tr_fake_TR-`：2 行，均在 `handoffs/T003/`（`handoff.md:24`、`task-card.md:24`），内容是 `` `tr_fake_TR-…` ``——省略号 pattern 文档（“零命中”那句话里引用的 grep pattern），无摘要值，不构成明文。
  - 字面 `tr_fake_`：67 行。**此处不谎报 0**：字面串必然存在——生成器 `src/fixtures/fake-token.ts`（模板字面 `tr_fake_${scenarioId}_${digest}`、形态正则、注释）、`tests/e2e/ui.spec.ts`（同款生成器 + `not.toContain("tr_fake_")` 断言）、各处对格式串 `tr_fake_<scenarioId>_<digest>` 的文档引用（SECURITY.md、docs、handoffs、review/REVIEW_PACK_01）、以及门禁日志自身 (c) 行引用的模板串。67 行逐一可归类为模板串 / 生成器代码 / 正则 / E2E 断言 / 门禁日志，**无一行为混凝土 Token 值**（形态 grep 0 命中、门禁 (a) 0 命中为证）。历次交接（T003/T004/T007/T009/T010）均以混凝土值 grep 为明文判定口径，本轮沿用同一口径。
- `release/` 另查：混凝土值形态 0 命中，字面 `tr_fake_` 0 命中（发布包内无任何 token 提及）；`release/` 未动。

## 其余验收（亲自重跑）

- `npm run typecheck`：exit 0（修后）。
- 全量 vitest：`TOKENROUTE_GEMINI_CLI_SRC=/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy npm test`，修前基线与修后均为 **312/312**（9 文件，0 失败），exit 0。门禁改动未破坏任何测试。
- 未跑：E2E / build / verify:offline——本次改动只触门禁脚本根清单与一行文档，协调员指定验收为 typecheck + verify:privacy + vitest；三项全绿。未宣称 FULL_CLI_E2E。WINDOWS_NOT_TESTED。

## 待协调员

- 本分支不合并（协调员在审查后合并）。代码提交 `3fc8ae0` 与本交接包元数据提交分离（T001 模式）。
- 注意：R1 冻结时 `review/` 为 5 文件，本 worktree 基线时为 7 文件（新增 `RE-REVIEW.md`、`REVIEW-FIX-R1-03.md`）；“覆盖全部 426 文件”（PROGRESS.md P2-R1-02 口径）指冻结树——本轮门禁现已覆盖 worktree 内除设计排除项（`node_modules/`、`dist/`、`.git/`、`.tokenroute/tmp/`、门禁脚本自身）外的全部内容目录，`release/` 构建产物另经 grep 确认零 token 提及。

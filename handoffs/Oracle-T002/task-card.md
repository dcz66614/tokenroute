# Task Card — P038-T002-Oracle（独立 Oracle 预期表）

- **任务：** P038 TokenRoute 独立 Oracle agent（参考比较器与 20 场景预期表）
- **输入（只读）：** `/home/hatch/workspace/verify/p038/PROJECT_BOOK.md`（只以 §5、§8 为准）、`/home/hatch/workspace/verify/p038/IMPLEMENTATION_PLAN.md`（只以 §8.4 为准）
- **工作区：** `/home/hatch/workspace/projects/P038-tokenroute/`（git）
- **输入 commit（main）：** `cec4856`
- **分支：** `oracle-t002`（从 main `cec4856` 新建）
- **输出 commit：** `6192dca`（含 `evidence/oracle/` 4 文件 + `PROGRESS.md` 更新；见 `output-commit.txt`）
- **证据 commit（Oracle 文件本身）：** `81d3c48`（`evidence/oracle/` 4 文件；`oracle-run.log` 因 `.gitignore` 的 `*.log` 规则以 `git add -f` 强制入库）
- **交接包 commit：** 本包文件另行提交（见 `handoff.md` 末尾记录）；交接包本身不在输出 commit 内
- **只动目录：** `evidence/oracle/` 与 `handoffs/Oracle-T002/`（+ 根目录 `PROGRESS.md` 一行更新）；未碰 `src/`、`tests/`、`package.json`；未修改计划与项目书
- **独立性：** 未打开、未阅读、未引用 `src/core/` 下任何产品代码；比较器从 PROJECT_BOOK §5.2/§5.3 文字规则从头独立实现，纯 Node、零依赖、零网络请求
- **自检：** `node evidence/oracle/reference-comparator.mjs` → exit 0，20/20 MATCH
- **结果统计：** URI 等价 7 行 / 不等价 13 行 / 任一侧无效 4 行；动作 SAME 6 / REAUTH 11 / BLOCK 3
- **下一步：** T008 用本表对照核心实现 `canonicalizeResourceUri()` / `compareCredentialBinding()` 的 20 场景输出

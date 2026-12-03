# P038-T001 交接（handoff.md）

- 任务：P038-T001 环境探测与工程骨架
- 分支：`t001-environment-skeleton`
- 输入 commit：`729b76f`（main）
- 输出 commit（交付物冻结）：`74322a8814193177e692df0f1851df1c58132c95`
- 分支 HEAD（本文件提交后）：见 `git rev-parse HEAD`——HEAD 只比输出 commit
  多一次元数据提交（output-commit.txt、changed-files.txt、handoff.md 定稿），
  源码与证据内容与输出 commit 一致。

## 环境实测结果

- Node v24.22.1、npm 10.9.4、linux x64、git 2.43.0；
  Linux htch-runtime 7.0.0-44-generic；内存总量 8,124,612 kB；
  CPU AMD EPYC 9D25（本 VM 可见 4 核）；/home/hatch 69G 可用；
  绝对工作目录 /home/hatch/workspace/projects/P038-tokenroute。
- Playwright：`npx playwright install chromium` exit 0（已装）；
  `chromium.launch()` 实测成功，Chromium 159.0.8154.6。
- Windows：WINDOWS_NOT_TESTED。

## 锁定的依赖版本

- @modelcontextprotocol/sdk 1.32.2、react/react-dom 19.3.1、typescript 5.9.3、
  vite 7.3.8、@vitejs/plugin-react 5.2.0、vitest 4.1.12、
  playwright/@playwright/test 1.65.2、tsx 4.23.15、
  @types/node 24.19.4、@types/react 19.3.3、@types/react-dom 19.3.0。
- package-lock.json（lockfileVersion 3，244 个包）SHA-256：
  `7281d54f6d82f4c69b3a59e10324346a425eff6310c50f8fef186ac36e31d557`
- 许可扫描：MIT 220、Apache-2.0 6、ISC 13、BSD-3 3、BSD-2 1、CC-BY-4.0 1；
  UNKNOWN 0，copyleft/限制性 0，无未知高风险项。
- 注意：`npm install`（不带 flag）在 npm 10.9.4 下两次确定性失败
  （arborist `#loadPeerSet` TypeError `edgesOut`，与网络无关），改用
  `npm install --legacy-peer-deps` 成功；之后计划原文 `npm ci`（不带 flag）
  实测 exit 0，后续任务直接用计划原文命令。

## Gemini CLI checkout 状态

- 路径：`~/workspace/test-targets/gemini-cli/`（任务前不存在，本轮浅克隆成功）
- Remote：`https://github.com/google-gemini/gemini-cli`（branch main）
- HEAD commit：`d2d10b90a3213704c77c31b58cbb5669cfdadecd`
  （.git/shallow 纯文本读取；未对 checkout 运行 git rev-parse，见下条）
- LICENSE：Apache License 2.0（已核实文件头）
- 入口文件（纯查看核实存在）：根 `package.json`；
  `packages/core/package.json`；`packages/core/src/mcp/`（含
  oauth-provider.ts、oauth-token-storage.ts、token-storage/ 及测试文件）
- `createTransport` 具体文件：本轮未定位，T005 按源码实际读取确认，不猜。
- **执行风险检查说明：** 克隆命令返回后，运行环境对该 checkout 内容触发
  了一次 execution-risk 检查提示（克隆本身 exit 0、文件正常落盘，无任何
  操作被实际拒绝）。按 AGENTS.md 2026-11-20 的既定教训以实际 exit 码为准；
  但为稳妥，本轮对该 checkout 未运行任何 git / npm / 构建命令，commit 与
  remote 均通过纯文件查看（muse.read）读取；未修改其任何源码。请主聊确认
  是否接受此记录方式，或需另行核实 `git rev-parse HEAD`；确认前 T005
  不应对该 checkout 执行构建/安装。
- 未使用真实用户 profile 或默认 HOME；未读取真实 Token；无 Token 明文入日志。

## 四条验收命令退出码（最终代码状态）

| 命令 | 退出码 |
|---|---|
| `npm ci` | 0 |
| `npm run typecheck` | 0 |
| `npm test` | 0（1 文件 / 1 smoke 测试通过） |
| `npm run build` | 0（vite 7.3.8，28 modules，dist 已生成） |

附加：`tokenroute --help` 0；`verify:offline` 0；`verify:privacy` 0。
首轮 typecheck/build 因 `vite.config.ts` 用 `vite` 的 defineConfig 导致
`test` 键 TS2769 而失败，改为 `vitest/config` 的 defineConfig 后通过；
分命令日志在 handoffs/T001/（stdout-*.log 为最终通过轮次）。

## 骨架说明

- package.json 含计划 §7 全部固定 scripts；verify 脚本为最小占位实现
  （可执行、exit 0，T008 完善为 fail-closed 门禁）；CLI 占位仅 `--help` /
  `--version` 可用，其余子命令 exit 2（T006 接线）。
- README（一句话价值 + 安装 + 命令 + 限制）、SECURITY.md（假 Token /
  loopback / 临时 profile）、THIRD_PARTY_NOTICES.md（已填锁定版本与许可）、
  .gitignore（node_modules、dist、.tokenroute/、release 等）均已就位。

## 下一步 T002 的输入

- 输入 commit：`74322a8814193177e692df0f1851df1c58132c95`
  （分支 `t001-environment-skeleton`，待协调员验收合并到 main 后，
  T002 以合并后的 main commit 为输入）。
- T002 任务：类型契约与 URI 内核（`src/core/*`、`tests/unit/resource-uri.test.ts`、
  `tests/unit/binding.test.ts`），验收见计划 §5 T002。
- T002 前置提醒：T005 用的 Gemini checkout 在主聊确认 execution-risk
  记录方式前不要构建/安装；`createTransport` 位置由 T005 按源码确认。

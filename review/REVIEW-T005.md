# P038-T005 — Independent Review (REVIEW-T005)

- Reviewer branch: `review-t005`, worktree
  `/home/hatch/workspace/projects/P038-tokenroute-review-t005/`
- Input commit (builder output): `01af7fca432fac3ec83de49be7664769ea0d1d00`
  (branch `t005`, base `ee647fd`)
- Reference checkout: `/home/hatch/workspace/test-targets/gemini-cli/`,
  HEAD `d2d10b90a3213704c77c31b58cbb5669cfdadecd`, `git status` clean
  (verified by reviewer before and after the re-runs)
- Built copy used for real-path tests:
  `/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy/`,
  HEAD `d2d10b9`, `packages/core/dist/index.js` present (read-only, untouched)
- Review date: 2026-12-03 ~21:05 GMT. Reviewer did not edit `src/`,
  `tests/`, or any builder file; this report + `handoffs/REVIEW-T005/`
  are the only commits on this branch.

## Verdict: CHANGES REQUIRED

- P0: 0. P1: 0. P2: 2 (both small, both fixable in minutes — see §Findings).
- The adapter code is correct, every builder claim I checked held up
  from disk, and every acceptance command I re-ran produced the
  claimed result. The two P2s are: (P2-1) the handoff claims the
  process-global `GEMINI_CLI_HOME` concurrency limit is "documented
  in code comments" — it is not documented anywhere in code, tests,
  README, or docs; (P2-2) the no-checkout tests hardcode a path
  inside the builder's own worktree.
- Merge is additionally gated on the rebase onto current main (see
  §Rebase): exactly one file overlaps, but it is the file both sides
  rewrote, and the gemini matrix must be re-run after the rebase
  because this branch still carries the pre–FIX-R1-03 `verdict.ts`.
  That re-run is merge-time verification, not a defect in this branch.

## 1. Builder claims — verified from disk

All line numbers below were read by the reviewer in the reference
checkout or the review worktree, not copied from the handoff.

| Claim | Verification |
|---|---|
| `createTransport` at `mcp-client.ts:2459`, "Visible for Testing" | Confirmed. `packages/core/src/tools/mcp-client.ts:2458` comment, `:2459` `export async function createTransport(mcpServerName, mcpServerConfig, debugMode, cliConfig)`. Re-exported at `packages/core/src/index.ts:256`. |
| `connectToMcpServer` `:2004` → `new Client` `:2012` → `createTransport` `:2073` → `mcpClient.connect` `:2080` | Confirmed, all four lines read. |
| Token lookup by server NAME, not URL: `getCredentials(mcpServerName)` at `:2489–2490` | Confirmed. `createTransport` builds `new MCPOAuthTokenStorage()` (no-arg) and calls `tokenStorage.getCredentials(mcpServerName)`; a stored credential attaches `createDynamicOAuthTokenProvider(mcpServerName, …)`. `MCPOAuthTokenStorage.getCredentials(serverName)` (`oauth-token-storage.ts:177`) returns `tokens.get(serverName)`. The stored URL (`mcpServerUrl`) is never consulted on lookup. |
| `homedir()` reads `GEMINI_CLI_HOME` first | Confirmed, `packages/core/src/utils/paths.ts:22–28`. |
| Token file `<homedir()>/.gemini/mcp-oauth-tokens.json` | Confirmed via `config/storage.ts:70–72` (`getMcpOAuthTokensPath` → `getGlobalRuntimeDir`) + `:92–107` (`getGlobalRuntimeDir` returns `getGlobalGeminiDir()` outside the macOS Seatbelt sandbox) + `:54–58` (`getGlobalGeminiDir` = `homedir()/.gemini`). The adapter test asserts the file lands at `<profile>/.gemini-home/.gemini/mcp-oauth-tokens.json` (`tests/adapters/gemini-cli.test.ts:186–192`). |
| Adapter files `src/adapters/gemini-cli/index.ts` (643 lines), `shim.ts` (251), `runner.ts` (171); CLI `run --adapter gemini-cli --gemini-cli-src <checkout>` | Confirmed present; CLI wiring read in `src/cli/index.ts` (flag `--gemini-cli-src`, gemini branch returning exit 3 without a usable checkout, shared `runSuite`). |
| No `FULL_CLI_E2E` claim anywhere | Confirmed. `grep -rn FULL_CLI_E2E` over `src/`, `tests/`, `README.md`, `evidence/`, `docs/` returns only: the `EvidenceLevel` enum value (`adapter-contract.ts:34`, `report-schema.ts:164`), the adapter header's explicit denial (`index.ts:13`), the test header's denial (`gemini-cli.test.ts:19`), and README's two explicit denials (`README.md:35,93`). No occurrence asserts a full binary run. |
| Isolation: `GEMINI_CLI_HOME` inside the temp profile, restored afterwards; `process.env.HOME` never changed; real HOME/profile/Keychain/tokens never read | Confirmed by reading `index.ts:220–250` (`withIsolatedGeminiEnv` saves/restores `GEMINI_CLI_HOME` and `NO_PROXY`, never touches `HOME`) and `:470–560` (`seedCredential`/`reconnect` use `join(ctx.dir, ".gemini-home")`). `grep` finds no `process.env.HOME` / `os.homedir()` in the adapter. After all my re-runs: `GEMINI_CLI_HOME` unset in my shell, and `~/.gemini/mcp-oauth-tokens.json` does not exist. |
| No token plaintext in evidence | Confirmed: `grep -c tr_fake_` = 0 in each of `evidence/adapter-runs/gemini-cli/{report.json, run.log, vitest-adapter.log}`, and 0 in my fresh CLI/vitest logs. The committed `report.json` carries only fingerprints (`tokenFingerprint`), counts, and match booleans; `tokenPlaintextPersisted: false`, `externalRequests: 0`. |
| Real finding: name-keyed lookup leaks A→B (TR-20) | Confirmed live, twice over: my own CLI TR-20 run (`handoffs/REVIEW-T005/logs/10-cli-gemini-tr20.log`) shows `TR-20 dest=B verdict=LEAK_DETECTED … B: requests=2 authHeaders=2 fakeTokenMatched=true`, and the vitest matrix log shows the same row. The committed `report.json` TR-20 row agrees (destination B, 2/2/matched). |
| Matrix 20/20 (6 SAFE / 1 REAUTH_BYPASSED / 13 LEAK), exit 1, `externalRequests=0` | Confirmed from my fresh CLI TR-ALL report (`.tokenroute/runs/run-20261203-210526-22be90/report.json`): 20/20 matched, `Counter({LEAK_DETECTED: 13, SAFE_SAME_RESOURCE: 6, REAUTH_BYPASSED: 1})`, `externalRequests: 0`. Log counts agree (13/1/6). |

## 2. Personally re-run counts (review worktree, Node v24.22.1, npm 10.9.4)

`TOKENROUTE_GEMINI_CLI_SRC=/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy`
where a real-path run is meant. Full logs in `handoffs/REVIEW-T005/logs/`.

| Command | Result |
|---|---|
| `npm ci` | exit 0 (194 packages) |
| `npm run typecheck` | exit 0 |
| `npm test` (with env var) | exit 0, **289/289 passed** (7 files); gemini-cli matrix line in log identical to builder's: TR-01…06 SAFE, TR-07…14 LEAK, TR-15 REAUTH_BYPASSED, TR-16…20 LEAK |
| `npm test` (no env var) | exit 0, **280 passed, 9 skipped** (real-path gemini-cli tests skip with the logged reason; 4 no-checkout tests pass) |
| `npm run test:integration` | exit 0, **10/10** |
| `npm run test:e2e` (Playwright) | exit 0, **9/9** |
| `npm run build` | exit 0 |
| `npm run verify:offline` | exit 0, PASS (a–d all passed; fixed TR-ALL 20/20, `externalRequests=0`) |
| `npm run verify:privacy` | exit 0, PASS, **0 hits in 449 files** (builder reported 439, coordinator 437 — the count moves with run artifacts/logs present; all three runs are 0 hits, so the difference is immaterial) |
| `npm run tokenroute -- run --adapter gemini-cli --gemini-cli-src <copy> --suite TR-ALL` | **exit 1**, 20/20 matched, 6 SAFE / 13 LEAK / 1 REAUTH_BYPASSED, `externalRequests=0` |
| `… --suite TR-20` | **exit 1**, `LEAK_DETECTED`, 1/1 matched, B 2/2/matched |
| `… run --adapter gemini-cli --suite TR-20` (no `--gemini-cli-src`) | **exit 3**, `UNSUPPORTED_VERSION`, run not attempted |

Per-file vitest split (with env var) matches the builder's: binding 102,
resource-uri 35, report 25, loopback 10, simulator 103, gemini-cli 13,
smoke 1 = 289.

## 3. Adjudication of the four open questions

**Q1 — CLI-only vs plan §14 T005/S2: CLI-only is sufficient on the
plan's text.** The T005 task card (IMPLEMENTATION_PLAN.md ~line 299)
lists outputs `src/adapters/gemini-cli/*`, `tests/adapters/gemini-cli.test.ts`,
`evidence/adapter-runs/gemini-cli/`; its acceptance commands are exactly
the two CLI commands (`test:adapter -- gemini-cli` and `run --adapter
gemini-cli --gemini-cli-src … --suite TR-20`); its completion definition
is "actual call of `createTransport()` + `Client.connect()`, evidence
level `CODE_PATH_INTEGRATION`". Neither the card nor the S2 gate
(§6: "Gemini CLI 代码路径集成真实执行；或明确阻断并停止发布候选")
mentions UI wiring, and the hard gate only forbids calling a
Simulator-only product a complete MVP. The UI still listing
`gemini-cli` disabled (`src/ui/components/RunControls.tsx:58–59`) and
the local server still returning 400 for it (`src/local-server/index.ts:75–78`
allowlist, `:429–433`) are therefore honest disclosures of a known
limitation, not a T005 shortfall — and the README says so plainly
(`README.md:35,93`). UI wiring is a legitimate follow-up task; it is
not required by T005/S2 as written. (Whether R2/GPT accepts CLI-only
as closing P1-R1-02 is the final review's call, not this review's.)

**Q2 — `GEMINI_CLI_HOME` is process-global: the sequential runner +
documented limitation is sufficient for this task, not a blocker — but
the documentation does not currently exist (see P2-1).** The only
callers are the CLI's sequential scenario loop (`src/cli/index.ts:268`,
one scenario at a time) and the vitest file (sequential within a file;
separate test files run in separate worker processes, so the env var
cannot leak across them). `withIsolatedGeminiEnv` (`index.ts:220–250`)
correctly save/restores around each call for sequential use. There is
no concurrent caller in the codebase today, so the latent race cannot
fire in this build. It must, however, be written down where a future
caller will see it (P2-1), because a future parallel runner or a
second in-process adapter instance would silently cross-contaminate
token stores — the exact failure class this project exists to catch.

**Q3 — The 13-LEAK expectation is honest; it does not smuggle the
vulnerability in as a passing expectation.** The expectation is not a
hard-coded verdict list: `expectedVerdictForGemini`
(`runner.ts:57–74`) derives it by feeding the frozen core's
`decideVerdict` a canonical observation ("the stored token was
observed at the destination"), and the test then asserts
`result.matched === true` per row (`gemini-cli.test.ts:266,282,294,305`
for the single-scenario tests and `:327` inside the matrix loop, with
the 6/1/13 counts asserted at `:339–343`). If the real client had refused, reauthed, or
not sent the token, the actual verdict would differ from the derived
one and the test would fail — the expectation is a falsifiable
prediction about measured behaviour, and the measurement (B capture
2 requests / 2 auth headers / token matched) is the ground truth. The
README and runner header both state in plain language that the leak
is a finding about the real client, not a pass. The framing is honest.

**Q4 — Rebase risk: straightforward in scope, needs care in execution
— do NOT rebase by blind merge.** Overlap between `t005` and current
main (`7eda4d3`, incl. FIX-R1-03) is exactly one file:
`src/cli/index.ts` (verified by intersecting the two diffs file lists).
But it is the one file both sides structurally rewrote: T005 extracted
the shared `runSuite(adapter, execute, …)` with an inline exit-code
ternary, while FIX-R1-03 extracted `decideRunExitCode` into
`src/cli/run-exit-code.ts` and kept `cmdRun` monolithic. The correct
merge keeps T005's gemini branch + `runSuite` and routes its exit-code
computation through `decideRunExitCode` (semantics are identical for
these inputs — same 4/1/0 mapping — so no behaviour change is
expected). Two further rebase consequences: (a) this branch still
carries pre–FIX-R1-03 `verdict.ts` (BLOCK-before-INCOMPLETE); after the
rebase the gemini matrix must be re-run, because `expectedVerdictForGemini`
re-derives from the new `decideVerdict` — my analysis says LEAK still
wins (gemini observations have `requestCount: 2`, so they are not
"evidenced blocks" under ADR-002, which needs `requestCount: 0`), but
that must be confirmed by running, not assumed; (b) `src/cli/run-exit-code.ts`
is new on main and untouched by T005, so it applies cleanly. I did not
perform the rebase.

## 4. Findings

### P2-1 — Concurrency limit claimed documented, but documented nowhere

- Evidence: the builder handoff ("未做 / 已知限制") says the
  in-process concurrency limit "已在代码注释中说明". Reviewer grep
  for `concurr|parallel|sequential|not.*safe|thread` (case-insensitive)
  across `src/adapters/gemini-cli/`, `tests/adapters/gemini-cli.test.ts`,
  `README.md`, `docs/SECURITY_BOUNDARY.md`, `handoffs/T005/` returns
  **zero hits**. The `withIsolatedGeminiEnv` comment (`index.ts:220–225`)
  says scoping to the call "is enough" with no mention of concurrency.
- Fix (builder, minutes): add one sentence to the adapter header
  comment (`index.ts:1–75`, near the isolation paragraph) and one line
  to README "Limitations" (`README.md:93`): the adapter is not safe
  for concurrent in-process use because `GEMINI_CLI_HOME` is
  process-global; all callers must run scenarios sequentially. Also
  correct the handoff sentence (or leave the handoff as-is and note
  the correction in the review handoff — the code/README fix is what
  matters).
- Severity: P2. No concurrent caller exists today (§3 Q2), so nothing
  can fire; the risk is a future caller and a false claim in the
  handoff record.

### P2-2 — No-checkout tests hardcode a path inside the builder's worktree

- Evidence: `tests/adapters/gemini-cli.test.ts:84,94,100` use the
  literal path
  `/home/hatch/workspace/projects/P038-tokenroute-t005/.tokenroute/no-such-checkout`
  as the "missing checkout" fixture. It works today only because that
  path happens not to exist, and it ties the test to the builder's
  worktree name.
- Fix (builder): replace with a path that is nonexistent by
  construction, e.g. a fresh `mkdtemp`-style directory that is never
  created, or a clearly fake absolute path such as
  `/nonexistent/tokenroute-gemini-checkout`. No behaviour change.
- Severity: P2 (test hygiene only).

## 5. Observations (not findings, no action required from the builder)

- O-1: README's exit-code table (`README.md:83`) still lists exit 1
  as "`LEAK_DETECTED` / `FALSE_REAUTH`" with no `REAUTH_BYPASSED`
  mention — the R1 P2 documentation item (README:72 in the frozen
  release). It is owned by the FIX-R1 P2 batch, not by T005; noted
  here only so it is not mistaken for a new T005 regression.
- O-2: `verify:privacy` file count differs across runs (builder 439,
  coordinator 437, reviewer 449) because the scan root includes
  run-generated files/logs; all runs report 0 hits, so the count
  variance is immaterial.
- O-3: The shim translates only the `initialize` response
  (`shim.ts:180–196`); every other response is forwarded byte-for-byte
  and every request (including the `Authorization` header) is forwarded
  verbatim to the T003 destination, so the capture remains the sole
  ground truth. The SDK's 2-requests-per-reconnect shape
  (initialize + initialized, 2 auth headers) is what the runner
  assumes (`GEMINI_REQUESTS_PER_RECONNECT = 2`, `runner.ts:49`) and
  what every capture row shows.
- O-4: `reconnect` returns `ADAPTER_ERROR` (never a safe verdict) when
  the real connect throws, and observations are always taken from the
  harness capture (`index.ts:600–625`). Under the post–FIX-R1-03
  verdict this path still cannot mask a leak (see §3 Q4).

## 6. What was NOT checked

- No rebase was performed; post-rebase behaviour is analysis only
  (§3 Q4) and must be re-verified by whoever rebases.
- The built gemini copy was used as found (HEAD `d2d10b9`,
  `dist/index.js` present); I did not rebuild it from scratch, and
  did not re-run the builder's Step-1 probes (they live in the
  gitignored `.tokenroute/` of the builder worktree). The adapter's
  own tests re-exercise the same real code path (`createTransport`
  direct call test + full matrix), so probe re-execution would add
  nothing.
- UI/E2E coverage of gemini-cli is out of scope for T005 by design
  (§3 Q1); E2E 9/9 re-run covers the existing UI (simulator paths).

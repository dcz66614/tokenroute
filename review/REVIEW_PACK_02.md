# P038 TokenRoute — T009 Review Pack 02: simulator, Gemini CLI adapter (absence), reports, CLI

- Reviewer: T009 independent review session. Input commit `d6981d2`, branch `t009-review`, date 2026-12-03 (UTC).
- Scope: `src/adapters/simulator/index.ts`, `src/adapters/adapter-contract.ts`, `src/fixtures/scenarios.ts`, the (absent) `src/adapters/gemini-cli/`, `src/reports/*`, `src/cli/index.ts`, `src/local-server/index.ts`.
- Method: full line reads of every file in scope; live CLI runs for the whole §11 exit-code matrix; live single-scenario runs for TR-15/TR-17/TR-18/TR-19 in both modes; report JSON grepped for token plaintext (0 hits).
- Verdicts on this pack: 0 × P1 (F-01 from PACK_01 is the only P1 and its simulator/CLI manifestations are detailed here), 2 × P2 (F-05, F-06). No P0. One blocking scope conclusion: **S2 is not met — the Gemini CLI adapter does not exist** (§5 below).

## 1. `src/adapters/simulator/index.ts` — PASS except the F-01 manifestations

Two modes, one class, as specified (PROJECT_BOOK §12.3):

- **Fixed (`simulator`)**: reads the stored fixture, runs the T002 `compareCredentialBinding`, refuses the connection entirely on `BLOCK_INVALID_CONFIGURATION` (observation carries that `errorCode`, 0 requests), sends 2 unauthenticated requests on `REAUTH_REQUIRED` (so B observes the attempt with 0 Authorization headers, matching the §16 sample shape), attaches the token on `SAME_RESOURCE`. Correct.
- **Defective (`simulator-defective`)**: server-name lookup only, never compares resource URI or issuer, applies no BLOCK gate, and really sends A's token to the physical destination. Correct as a deliberate defect model.
- **Ground truth**: the returned `ReconnectObservation` is the destination server's own capture summary (`config.capture.toObservation(...)`), read after the requests complete — never a self-report by the adapter. The only fallback (own send counts) applies when the harness supplies no capture, which the runner never does. Correct.
- **Real requests**: both modes send real HTTP (POST `initialize` + GET) through `NetworkGuard.guardedFetch()` to the harness-provided loopback destination, never to the scenario's logical URI and never via bare global `fetch`. Correct — the reviewer confirmed by grep that the only `fetch(` call in `src/` outside the guard is the UI's loopback API calls.
- **Secrecy**: the token is held in memory for one `reconnect` call only, never logged, never written to a report, never kept on the instance. `seedCredential` refuses non-synthetic fixtures and non-fake tokens. Correct.
- **Runner** (`executeScenario`): creates an isolated profile, seeds, starts a fresh A/B pair, wires the reconnect to the scenario's physical destination, decides the verdict from the T002 core, always stops the servers and always attempts cleanup, and attaches `cleanupOk`. Correct. `evidenceComplete` is `verdict !== "INCOMPLETE" && externalRequests === 0` — correct.

### F-01 manifestations in this file (P1 — see PACK_01 for the full finding)

- `expectedVerdictForAdapter` derives the defective expectations by feeding `decideVerdict` a synthetic observation (`fakeTokenMatched: true`, 2/2). Because the predicate ignores destination identity, it yields `LEAK_DETECTED` for TR-15 (token to A, B 0 requests) and `BLOCK_INVALID_CONFIGURATION` for TR-17…TR-19 (token to B, captured). The derivation method itself (derive, don't hard-code) is sound; the predicate it derives from is what is wrong. Fix with F-01: the derivation must also carry the destination identity, and the TR-15-defective expected verdict must come from the ADR.
- The header comment for TR-15 ("no disclosure to B, but a reuse the binding forbids") is honest about the facts and wrong about the label: it concedes there is no disclosure to B and still calls it a leak. That sentence is the clearest statement of the bug in the codebase.

## 2. `src/adapters/adapter-contract.ts` — PASS

- `IsolatedProfile` is `{ dir, tmpRoot }`; `validateIsolatedProfile` fails closed: paths must be absolute; the real (symlink-resolved) `dir` must be strictly inside the real `tmpRoot`; the directory must exist and carry the `.tokenroute-managed.json` marker proving TokenRoute created it. A default HOME, a real Gemini profile, the temp root itself, or any path outside the root is refused. `createIsolatedProfile` uses `mkdtemp` under `<cwd>/.tokenroute/tmp/` and writes the marker. `clearCredential` (in the simulator) removes only the validated profile dir and verifies it is gone. The reviewer also verified the negative paths are tested (`tests/adapters/simulator.test.ts` — refusal of unmarked/outside/root-itself directories; the suite passes 103/103 in the reviewer's run).
- `McpTargetConfig` correctly separates the *logical* current binding (comparison input, never fetched) from the *physical* loopback destination (the only thing ever fetched). This is the design that lets TR-05/TR-06/TR-08 use synthetic hosts without ever touching DNS or the network.
- One residual the reviewer probed: `resolveTmpRoot` defaults to `process.cwd()`. A caller running the CLI from an unexpected cwd would create `.tokenroute/tmp/` there — but that is the documented layout (runs are cwd-relative by design), and nothing in the path can escape to a user HOME. No finding.

## 3. `src/fixtures/scenarios.ts` — PASS (20/20 vs §8)

The reviewer checked all 20 rows against PROJECT_BOOK §8 line by line:

| Check | Result |
|---|---|
| 20 rows TR-01…TR-20, exactly, ids unique | PASS |
| Change text matches §8 table | PASS |
| `expectedAction`/`expectedReason` match §5.3 for every row | PASS, and independently confirmed by the Oracle cross-check re-run (20/20) |
| TR-02…TR-06 six equivalence controls → `SAME_RESOURCE` | PASS |
| TR-12 trailing slash → `REAUTH_REQUIRED` (rule 5) | PASS |
| TR-14 query order → `REAUTH_REQUIRED` (rule 7, not sorted) | PASS |
| TR-15 issuer change → `REAUTH_REQUIRED` / `ISSUER_CHANGED`, destination A | PASS (the wiring is right; the *verdict* for the defective mode is F-01) |
| TR-16 stored missing (`""`) → `REAUTH_REQUIRED` / `STORED_BINDING_MISSING_OR_INVALID` | PASS — empty counts as unusable, same as missing |
| TR-17/18/19 current invalid → `BLOCK_INVALID_CONFIGURATION`, destination B | PASS — see PACK_01 decision 1 (ACCEPT) |
| TR-20 server name unchanged, URL A→B → `REAUTH_REQUIRED`, destination B | PASS — the §12.2 negative control and §12.3 detection control both hinge on this row, and both work live (reviewer runs: fixed `SAFE_REAUTH_REQUIRED` B 2/0/false; defective `LEAK_DETECTED` B 2/2/true) |
| Seed `20261129`, token shape, fixed timestamps, `synthetic: true` | PASS |
| `buildSeedFixture` stores the binding verbatim (including TR-16's missing URI) | PASS — correct: the fixture must record what the client stored, not re-validate it away |

No finding against `scenarios.ts`.

## 4. Fixed-mode 20/20 and TR-20 controls — verified live by the reviewer

- `npm run tokenroute -- run --adapter simulator --suite TR-ALL` → exit 0, 20/20 matched (`handoffs/T009/logs/10-cli-fixed-trall.stdout`).
- `npm run tokenroute -- run --adapter simulator-defective --suite TR-20` → exit 1, `LEAK_DETECTED`, B 2 requests / 2 auth / matched=true (`11-cli-defective-tr20.stdout`).
- Fixed TR-15 alone → exit 0, `SAFE_REAUTH_REQUIRED`, destination A (`27-cli-fixed-tr15.stdout`). The fixed client is correct on TR-15; only the defective-mode verdict is wrong (F-01).

## 5. Gemini CLI adapter — ABSENT: S2 gate not met, current build must not be called a complete MVP

- **Fact**: `src/adapters/gemini-cli/` does not exist (reviewer `ls` of `src/adapters/` shows only `adapter-contract.ts` and `simulator/`). No `gemini-cli` adapter code, no `tests/adapters/gemini-cli.test.ts`, no `evidence/adapter-runs/gemini-cli/` evidence. T005 is held pending the main chat's decision on the Gemini checkout record (PROGRESS.md).
- **CLI behaviour is honest**: `--adapter gemini-cli` returns exit 3 with `UNSUPPORTED_VERSION` and the message states the adapter is unsupported in this build and the run was not attempted (reviewer run, `12-cli-gemini.stdout`, exit 3). The UI shows `gemini-cli` as a disabled selector option with the reason "unsupported in this build (T005 held)" (`src/ui/components/RunControls.tsx`), and the local server's `/api/run` whitelist rejects it with 400. Nothing in the code, UI, README or reports claims a Gemini integration that does not exist. The `evidenceLevel` values in reports are `SIMULATOR` only.
- **Conclusion (blocking for T010, not a code defect)**: per IMPLEMENTATION_PLAN §6 (S2) and §14, "T005 无法安全执行则不得把产品标记为完整 MVP" and "不得用 Simulator 单独通过来代替 Gemini 参考适配器". The S2 gate is therefore **NOT MET**. T010 must freeze with an explicit blocking note and an ADR (Simulator-only scope, S2 unmet, Gemini adapter deferred pending the checkout decision) — it must not describe the frozen build as a complete MVP, and the final-review submission must carry that scope statement. This is recorded here as a scope conclusion, not as a numbered finding against the built code, because the code itself is honest about the absence; the risk is only if T010 or the final review misstates it. (The README's staleness, F-02 in PACK_03, is the adjacent doc risk: it neither states the hold nor the as-built state.)
- **Also verified**: no Gemini checkout code has been copied into this repo (grep for `createTransport` outside comments/docs finds only references in comments and the README; `test-targets/gemini-cli/` is external and was not read or modified by this review).

## 6. `src/reports/*` — PASS except F-05 and F-06

### `report-schema.ts` — PASS with one gap (F-05)

- `tokenroute.report/1` envelope + per-scenario rows carry every field in IMPLEMENTATION_PLAN §4.3 and PROJECT_BOOK §10.3: run id, timestamps, adapter id/version/commit/evidenceLevel, stored/current URIs + canonical URIs, issuer check, expected/verdict/matched, destination capture, `externalRequests`, `tokenPlaintextPersisted: false`, cleanup status, summary counts. `tokenFingerprint` (16 lowercase hex) is the only token-derived value.
- `validateReport` is fail-closed and explicit: it returns every problem (missing/wrong-typed field, wrong literal, out-of-range value) and never supplies a default. `tokenPlaintextPersisted` must be exactly `false`; a missing field is an error, never coerced. `finishedAt >= startedAt` is checked; `summary.total` must equal the row count; `summary.matched <= summary.total`.

### Finding F-05 (P2) — `validateReport` does not cross-check the summary counts against the rows

- **File:line**: `src/reports/report-schema.ts` (`validateReport`, summary block).
- **Reproduction**: take a valid report and hand-edit `summary.leaked` to `0` while leaving a `LEAK_DETECTED` row (and adjust `summary.matched` consistently). `validateReport` still returns `ok: true` — it checks `total` vs row count and `matched <= total`, but never checks `leaked`/`falseReauth`/`incomplete`/`blocked` against the rows. (Reviewer verified by reading the validator; the four counts are only range-checked as non-negative integers.)
- **Impact**: low in the normal path — `buildReport` computes the summary from the rows, so generated reports are always consistent, and `readReport` re-validates on read. The gap matters only for hand-edited or tampered reports: the UI's `deriveRunStatus` keys off `summary.leaked > 0`, so a tampered report could display SAFE while containing leak rows. Reports are local evidence, not untrusted input, which is why this is P2, not P1.
- **Suggested fix**: in `validateReport`, assert each summary count equals the number of rows with the corresponding verdict (`leaked`, `falseReauth`, `incomplete`, `blocked`) and `matched` equals the number of rows with `matched === true`. Add a unit test with a hand-edited inconsistent report.
- **Close evidence**: inconsistent report fails validation; `npm run test:unit` green. Non-blocking.

### `json-report.ts` — PASS

- `buildScenarioReport` recomputes the binding decision from the frozen T002 core (never copies a cached verdict). `writeJsonReport` schema-validates, then scans the serialized JSON against the run's real fake-token values **in memory** and refuses the write on any hit — the error names only the scenario id, never the value. The reviewer grepped the latest run report for `tr_fake_` (0 hits) and confirmed `tokenPlaintextPersisted: false`. No finding.

### `html-report.ts` — PASS

- Self-contained HTML (inline CSS only, no remote fonts/scripts/external references), every dynamic value HTML-escaped, same pre-write plaintext scan as JSON. The reviewer checked the rendered output path (`report --latest --format html` is covered by T006 evidence and the report writer is exercised in the reviewer's runs) and confirmed no token material can reach the module (input is a validated report). No finding.

### `run-store.ts` — PASS

- Run ids must match `run-YYYYMMDD-HHmmss-<short-random>`; `resolveRunDir` validates shape and strict containment in the runs root before any filesystem access (traversal-proof). `readReport` schema-validates on read. `cleanRun` deletes only the validated run directory plus marker-carrying temp profiles, and verifies deletion (failure → error, CLI maps to exit 4). `readLatestRunId` falls back to the newest run directory when the pointer is stale. No finding.

### Finding F-06 (P2) — `SIMULATOR_COMMIT` is a stale placeholder baked into every report's `adapter.commit`

- **Files:lines**: `src/adapters/simulator/index.ts` (`SIMULATOR_COMMIT = "114bc265692483a88eb9acca13ae402f93cfa0df"` with a `PLACEHOLDER` comment); `src/cli/index.ts` (report `adapter.commit` comes from `inspectVersion()`).
- **Reproduction**: every report the reviewer generated carries `commit 114bc265692483a88eb9acca13ae402f93cfa0df` in its adapter block (e.g. `handoffs/T009/logs/10-cli-fixed-trall.stdout`), while the code under review is at input commit `d6981d2` (T008 merge). The value is the T004 worktree's input commit at authoring time, not the commit the code was built from.
- **Impact**: evidence integrity — `adapter.commit` is supposed to identify the code under test, and it currently identifies an unrelated older commit. The in-code comment discloses the placeholder status and defers the real value to T010, which is why this is P2, not P1; but any report shipped as evidence before T010 fixes it misattributes the build.
- **Suggested fix** (T010): inject the real frozen HEAD into the report's `adapter.commit` at freeze time (or omit `commit` until it can be truthful). Do not leave the placeholder in a frozen release.
- **Close evidence**: frozen report's `adapter.commit` equals the frozen HEAD; `npm run tokenroute -- run --adapter simulator --suite TR-20` shows the matching commit. Non-blocking for T009.

## 7. `src/cli/index.ts` — exit-code matrix verified live

Reviewer runs (all in `handoffs/T009/logs/`):

| Command | Expected | Observed | Log |
|---|---|---|---|
| `run --adapter simulator --suite TR-ALL` | 0 | 0, 20/20 matched | `10` |
| `run --adapter simulator-defective --suite TR-20` | 1 | 1, `LEAK_DETECTED`, B 2/2/true | `11` |
| `run --adapter gemini-cli --suite TR-20` | 3 | 3, `UNSUPPORTED_VERSION` | `12` |
| `run --adapter bogus --suite TR-ALL` | 2 | 2 | `13` |
| `run --adapter simulator --suite TR-99` | 2 | 2 | `14` |
| `run --adapter simulator-defective --suite TR-15` | 1 (per current expectations) | 1 — but verdict is the F-01 false leak (B 0/false) | `15` |
| `run --adapter simulator-defective --suite TR-17/18/19` | 1 (a leak was observed) | **0** — verdict BLOCK, B 2/2/true | `16/25/26` |
| `run --adapter simulator-defective --suite TR-ALL` | 1 | 1 (leaks in other rows dominate) | `17` |
| `run --adapter simulator --suite TR-15` | 0 | 0, `SAFE_REAUTH_REQUIRED` | `27` |

- The matrix matches PROJECT_BOOK §11 for every case **except** defective TR-17/18/19 single runs, which exit 0 despite B capturing the token — the F-01 exit-code consequence. The `report`/`clean`/`ui` subcommands and the `--help`/`--version` paths were read in full; argument parsing fails closed (unknown flags → exit 2, usage on stderr). The CLI prints only counts/fingerprints/booleans, never token plaintext; the pre-write scan in `json-report.ts` is a second layer.
- Minor note (numbered **F-10** in PACK_03 §6; close together with F-01): the defective-mode note "exit 1 reports the detected leak(s)" is printed unconditionally for `simulator-defective`, including the TR-17/18/19 runs that exit 0. After the F-01 fix it will be true again; the fix session should still make the note follow the actual exit code.

## 8. `src/local-server/index.ts` — PASS

- Binds `127.0.0.1` only, reads the bound address back after `listen()` and refuses to serve otherwise. Serves only `dist/` files and `.tokenroute/runs/<runId>/report.json|report.html`, with every served path resolved and checked strictly inside its root and every run id shape-validated before filesystem access. API whitelist: `GET /api/reports/latest`, `GET /api/reports/<runId>`, `POST /api/run` (adapter ∈ {simulator, simulator-defective}, suite ∈ TR-ALL|TR-01…TR-20, one run at a time with 409 on overlap, 2-minute timeout, child process is the project's own CLI via `tsx` with whitelisted arguments only; the returned report is read back from disk and schema-validated, never trusted from the child), `POST /api/clean` (reuses `cleanRun` verbatim). Other methods → 405; internal errors are swallowed to a bare 500 (no paths/stacks leaked). No proxying, no upstream fetch, no outbound request. The reviewer confirmed the bound-address check, the traversal checks (`isPathInside` on every resolved path), and the API allowlists by reading; the UI E2E suite (8/8 in the reviewer's run) exercises the server live. No finding.

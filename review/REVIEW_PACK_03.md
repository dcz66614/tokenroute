# P038 TokenRoute — T009 Review Pack 03: UI, tests, dependencies, privacy, release files

- Reviewer: T009 independent review session. Input commit `d6981d2`, branch `t009-review`, date 2026-12-03 (UTC).
- Scope: `src/ui/*`, `src/main.tsx`, `index.html`, tests (`npm test`, `test:integration`, `test:e2e`, Oracle cross-check, `evidence/test-logs/T008/`), dependencies/licences (`package-lock.json`, `npm audit`, `THIRD_PARTY_NOTICES.md`), privacy gates (`verify:privacy`, reviewer's own negative test), release files (README, LICENSE, SECURITY.md, THIRD_PARTY_NOTICES.md, `docs/SECURITY_BOUNDARY.md`, `.gitignore`).
- Method: full reads of all UI source; `grep` for any second verdict algorithm (none found); visual inspection of the SAFE, LEAK and INCOMPLETE screenshots; live defective-report load verified through the E2E suite (8/8); all test commands re-run personally.
- Verdicts on this pack: 1 × P1 (F-02), 4 × P2 (F-03, F-04, F-09, F-10). No P0.

## 1. UI — `src/ui/*`: display-only, no second verdict algorithm

- **Grep verification** (reviewer ran): `src/ui/` contains no reference to `canonicalize`, `compareCredentialBinding`, `decideVerdict` or `isLeakDetected`. The only verdict-adjacent code is `run-status.ts:deriveRunStatus` (maps a report's own `summary` counts and row verdicts to the §7.2 status-bar enum) and `verdictDisplayText` (fixed human sentences per verdict value). Both read report fields only; neither recomputes anything. `IdentityPanel` segments URIs with the browser's WHATWG parser for *display* only (plain string equality of raw parts, report canonical URIs remain authoritative, and the header says so). `scenario-display-data.ts` is a deliberately duplicated, display-only copy of the two issuer strings (it cannot import `scenarios.ts`, which pulls in `node:crypto`); the reviewer checked all 20 rows against `scenarios.ts` — TR-15 is the only row with issuer B, and it matches.
- **Status bar / filters / timeline**: status is text plus a shape marker (never colour alone); all controls are native keyboard-operable elements; failures name the stage (config-validation / adapter-startup / connection / capture-or-report). The timeline shows timestamps only where the report carries them (`startedAt`/`finishedAt`, plus the fixed fixture issuance time labelled as a fixture value); every other step says "no per-event timestamp in report" instead of inventing one. The INCOMPLETE derivation is explicit in three places (screenshots README, derive script header, T007 handoff) — the reviewer verified the derivation method in `scripts/derive-incomplete-report.ts` (real report → T002 core with null observation → `INCOMPLETE` → schema-validated copy with a fresh run id, `latest.txt` untouched).
- **T007 dropdown P2 — verified fixed live**: the E2E test `tests/e2e/ui.spec.ts` ("defective TR-ALL report shows LEAK_DETECTED red alert") loads a real defective report via `?run=<runId>` and asserts `#adapter-select` has value `simulator-defective`; the reviewer's `npm run test:e2e` run passed 8/8, including that test. The selector fix in `src/ui/App.tsx` (sync `adapter` state from `loaded.adapter.id` on load) is correct. The shipped `ui-leak.png` still shows the bug only because it predates the fix — see F-04.
- **F-01 visible in the UI** (manifestation, not a separate finding): in the LEAK screenshot, TR-15's row shows "dest A: 2 req, 2 auth, token matched: yes" with verdict `LEAK_DETECTED` and the display sentence "Leak detected — old token observed at the new destination" — but the destination was A, not new. Likewise the RouteGraph for a TR-15-defective selection would show the green "✓ Reconnect stayed at Server A (same resource)" box next to a `LEAK_DETECTED` verdict. Both resolve when F-01 is fixed; no separate UI change is needed beyond the verdict fix (the display copy is correct for a genuine B-leak).

### Finding F-09 (P2) — Timeline "connect A" step asserts TR-01 evidence the loaded report may not contain

- **File:line**: `src/ui/components/Timeline.tsx` ("connect A" step detail for B-destination rows).
- **Reproduction**: load a single-scenario report (`tokenroute run --adapter simulator --suite TR-20`, then open the UI with `?run=<runId>`) and read the timeline's "connect A" step: "Positive control: same-resource scenarios in this run reached A (see TR-01); this scenario reconnected to B." In a TR-20-only run, TR-01 never ran — the sentence asserts evidence that is not in the loaded report. (Reviewer verified the text in the component; the TR-ALL screenshots show the sentence in its true context, which is why this is a conditional-truth bug, not a fabrication in the shipped screenshots.)
- **Impact**: low — a misleading sentence in one timeline step, only for single-scenario runs; no verdict or gate depends on it.
- **Suggested fix**: condition the sentence on the report actually containing a TR-01 row (or on `suite === "TR-ALL"`); otherwise say the positive control is not part of this run.
- **Close evidence**: single-scenario TR-20 load shows the corrected sentence; `npm run test:e2e` green. Non-blocking.

### Finding F-10 (P2) — `dist/` build output contains remote-URL strings (React error links) — checked, not fetched; no finding, recorded for the record

- The reviewer grepped the built `dist/assets/*.js` for `http(s)://` references. The only matches are `https://react.dev/errors/` (React's error-message links, embedded strings, never fetched) and the two issuer fixture strings (`https://auth.example.test`, `https://auth.other.test`, display data). There are no remote fonts, scripts, styles or fetch targets in the build output. No action required. (Listed here so the check is on the record, not as a finding.)

## 2. Screenshots — SAFE and LEAK are real report renders; LEAK is stale (F-04)

The reviewer visually inspected all three state screenshots:

- **ui-safe.png** — genuine render of real fixed run `run-20261203-191635-593907` (TR-ALL, 20/20 matched, TR-20 selected, B 2 requests / 0 auth / matched no, fingerprint only, JSON preview visible). Consistent with the report it claims to show.
- **ui-leak.png** — genuine render of real defective run `run-20261203-191636-b74656` (11 leaked rows, TR-07 selected, B 2/2/matched yes, red BLOCKED alert). The scenario table in the screenshot itself corroborates F-01: TR-15 reads "dest A: 2 req, 2 auth, token matched: yes — LEAK_DETECTED", and TR-17/18/19 read "dest B: 2 req, 2 auth, token matched: yes — BLOCK_INVALID_CONFIGURATION / Blocked — invalid configuration, connection refused".
- **ui-incomplete.png** — genuine render of derived run `run-20261203-191636-26c823` (TR-20 INCOMPLETE, matched 19/20, MISMATCH shown honestly, derivation noted in the screenshots README). Provenance is explicit.
- **ui-pre-run.png** — not visually inspected by the reviewer (empty READY state; the capture method is the same script and the E2E suite covers the pre-run state). Listed as "listed only" in the index, not marked reviewed.

### Finding F-04 (P2) — `ui-leak.png` is stale: captured before the T008 selector fix, still shows the fixed bug

- **File**: `evidence/screenshots/ui-leak.png` (captured 2026-12-03T19:16:34Z per `evidence/screenshots/README.md`, i.e. during T007, before the T008 fix).
- **Reproduction**: open the screenshot — the adapter dropdown reads "simulator (fixed client)" while the status bar and report say `simulator-defective` (run `run-20261203-191636-b74656`, "leaked 11"). The live UI no longer does this (E2E selector test passes in the reviewer's 8/8 run).
- **Impact**: evidence staleness only — the screenshot contradicts the fixed code it is meant to evidence. A final reviewer comparing screenshot to code would (rightly) flag the dropdown.
- **Suggested fix**: re-run `scripts/capture-ui-screenshots.ts` after the F-01 fix (it re-runs the real CLI for fresh run ids) and replace all four screenshots + README in one pass, so the set is internally consistent with the frozen code.
- **Close evidence**: new `ui-leak.png` shows `#adapter-select` = `simulator-defective` for the defective run; README run ids match the new files. Non-blocking for the code freeze, blocking for the evidence set.

## 3. Tests and evidence — numbers re-run by the reviewer

| Command | Reviewer result | T008 claimed | Match |
|---|---|---|---|
| `npm run verify:offline` | exit 0 (a–d all PASS) | exit 0 | ✓ |
| `npm run verify:privacy` | exit 0 (a–d, 0 hits, 207 files) | exit 0 (0 hits, 192 files — file count differs because this worktree now also holds `handoffs/T009/` logs; not a discrepancy in outcome) | ✓ |
| `npm test` | exit 0, **264/264** (6 files: binding 97, resource-uri 35, report 20, smoke 1, loopback 8, simulator 103) | 264/264 | ✓ |
| `npm run test:integration` | exit 0, 8/8 | 8/8 | ✓ |
| `npm run test:e2e` | exit 0, **8/8** Playwright | 8/8 | ✓ |
| `npm run build` | exit 0 (38 modules, dist built) | exit 0 | ✓ |
| `npm run verify:network-guard` | exit 0 | (T003 gate) | ✓ |
| Oracle cross-check (reviewer's re-run) | **20/20** canonical/action/issuer, exit 0 | 20/20 | ✓ |
| `evidence/test-logs/T008/` logs | spot-checked: `02-test.log` 264 passed, `exit-codes.txt` 01–07 all 0 | — | ✓ consistent |

- Test-to-spec mapping is good: §5.2 rules have positive and negative samples; §5.3's five branches, issuer exact-compare (including three "would-be-equal-if-normalized" anti-samples), all 7 verdict reachability paths, and the TR-01…TR-20 table are all asserted. The defective-mode expected table is derived from the core (not hard-coded per scenario), which is the right design — and is exactly why the F-01 predicate error propagates to the expectations instead of being caught by them.
- One coverage note (observation, not a finding): no test asserts the *exit code* of a defective TR-17/18/19 single-scenario run, which is how the exit-0 leak (F-01) shipped unnoticed. The fix session should add that CLI-level test as part of F-01's close evidence.

## 4. Dependencies and privacy

### Licences — conclusion reproduces; totals are inconsistent (F-03)

- Reviewer's independent count from `package-lock.json` (244 `node_modules/` entries): **MIT 220, Apache-2.0 6, ISC 13, BSD-3-Clause 3, BSD-2-Clause 1, CC-BY-4.0 1; 0 unknown, 0 copyleft**. This matches `THIRD_PARTY_NOTICES.md`'s full-lockfile scan line exactly, and the lockfile SHA-256 (`7281d54f…`) matches PROGRESS.md. All 13 direct dependencies are listed in `THIRD_PARTY_NOTICES.md` with versions matching the lockfile. No finding on the licences themselves.

### Finding F-03 (P2) — licence-count totals disagree across the record (192 vs 194 vs 244)

- **Files**: `handoffs/T008/handoff.md` §4 and `evidence/test-logs/T008/10-license-review.log` ("192 packages — MIT 167…"), `docs/SECURITY_BOUNDARY.md` §4 (repeats "192 packages — MIT 167…"), T008 handoff ("`npm ci` 装 194 包成功"), vs `package-lock.json` / `THIRD_PARTY_NOTICES.md` (244 entries, MIT 220). The reviewer counted 215 installed `package.json` files under `node_modules/` — a fourth number again.
- **Cause**: almost certainly different counting methods (`license-checker` dedupes by package name; the lockfile counts install paths; `npm ci` counts installed packages), but no source states its method, so the record contains three irreconcilable totals for the same dependency set.
- **Impact**: none on the safety conclusion — 0 unknown / 0 copyleft reproduces under the lockfile count (reviewer) and the `license-checker` count (T008) alike, and the only UNLICENSED entry is TokenRoute itself (root MIT `LICENSE`, `private: true`). This is an evidence-hygiene issue, not a licence risk.
- **Suggested fix**: pick one counting method, state it, and correct `SECURITY_BOUNDARY.md` §4 (and the T008 log annotation) to the reconciled numbers before T010.
- **Close evidence**: single consistent total + method stated in `SECURITY_BOUNDARY.md`; `THIRD_PARTY_NOTICES.md` scan line unchanged (already correct). Non-blocking.

### `npm audit` — "not audited", correctly stated

- Reviewer ran `npm audit` personally: exit 1, `403 Forbidden — POST https://registry.npmjs.org/-/npm/v1/security/audits/quick — policy_denied` (`logs/21-npm-audit.*`). The endpoint is blocked by this VM's egress policy, not by the project. The correct conclusion — and the one T008 already drew — is **"not audited"**: no vulnerability verdict may be claimed from this run, in either direction. The reviewer confirms T008's wording ("未作任何审计结论") is accurate and repeats it here. No finding.

### Privacy gates — PASS, including the reviewer's own negative test

- `verify:privacy` (reviewer re-run, exit 0): recomputes the 20 real fake-token values in memory and scans `evidence/`, `handoffs/`, `.tokenroute/runs/`, `docs/`, `src/`, `tests/`, `scripts/` (+ top-level docs) — 207 files, 0 hits; 6 generic secret patterns, 0 hits; template string counted separately; latest report `tokenPlaintextPersisted=false`, 16-hex fingerprints, no other token-bearing keys, no token value in the serialized report. The reviewer also grepped the latest run report for `tr_fake_` (0 hits).
- **Reviewer's negative test** (required by the task, performed personally): planted a real generated fake-token value (TR-20) into `evidence/t009-privacy-probe.txt` → `verify:privacy` exited **1**, reporting `[HIT] evidence/t009-privacy-probe.txt:2 pattern=fake-token-plaintext` and the same line for `bearer-token`, with the value never printed (reviewer verified 0 occurrences of the concrete value in the log). Deleted the file → re-ran → exit 0. `git status` after cleanup shows only `handoffs/T009/` (and `review/`) untracked; the probe file is gone.
- `verify:offline` (reviewer re-run, exit 0): A/B on distinct ephemeral loopback ports, fixed TR-ALL 20/20 with `externalRequests=0`, `192.168.1.1` and `example.com` blocked pre-dispatch, run log free of public hostnames/IPs.
- No real HOME, real Gemini profile, Keychain or real token is read anywhere: the reviewer grepped `src/`, `scripts/`, `tests/` for `homedir`/`process.env.HOME`/`USERPROFILE`/`keychain`/`.gemini` — the only hits are a comment in the CLI help, a test asserting the profile dir is *not* `$HOME`, and doc text. The only `fetch(` calls outside the network guard are the UI's loopback API calls and the screenshot script's local wait loop.

## 5. Release files

### Finding F-02 (P1) — `README.md` is stale T001 skeleton text and misstates the product state

- **File:lines**: `README.md` ("## Limitations (T001 skeleton)" and the Commands section).
- **Reproduction**: read the file. It says: "Only the skeleton exists: `--help` CLI, placeholder verify scripts, one smoke test. Core URI/binding logic (T002), loopback lab (T003), Simulator + 20 scenarios (T004), Gemini CLI adapter (T005), full CLI/reports (T006) and UI (T007) are not built yet." Every clause of that sentence is now false — T002–T004, T006, T007 are built, tested (264/264 + 8/8) and verified by this reviewer's own runs. The Commands section likewise labels the gates "placeholder in T001, real gate in T008" and the CLI "placeholder in T001, full commands in T006". And the file says nothing about the actual current limitation that matters: the Gemini CLI adapter is held (T005), S2 is unmet, and the build is Simulator-only.
- **Impact**: the release README is the front door of the frozen build (plan §12 requires it to carry the one-line value, install, commands and limits). As written it tells a reader the product does not exist yet, while omitting the one scope limitation (no Gemini adapter) that the final review must judge. A frozen release cannot ship with a README that is false in both directions.
- **Suggested fix** (fix session or T010, before freeze): rewrite the Commands section to the as-built commands and the Limitations section to the as-built state — Simulator + 20 scenarios complete; Gemini CLI adapter held (T005, exit 3 `UNSUPPORTED_VERSION`); S2 not met; Simulator-only, not a complete MVP (plan §14); Linux verified, Windows `WINDOWS_NOT_TESTED`. Keep the one-line value, install and safety sections (they are accurate).
- **Close evidence**: README Limitations/Commands sections match the frozen build; no "not built yet"/"placeholder" claim remains for shipped functionality; S2 status stated. **Blocking for T010.**

### Other release files — PASS

- **LICENSE**: full MIT text, Copyright (c) 2026 dcz66614. PASS.
- **SECURITY.md**: hard rules stated correctly (fake tokens only; loopback only; temp profiles only; no token plaintext; cleanup failure = INCOMPLETE; external code referenced, never copied; honest evidence level `CODE_PATH_INTEGRATION`, `UNSUPPORTED_VERSION` if the API changed). The Gemini checkout path it names (`~/workspace/test-targets/gemini-cli/`) is the external reference; no code was copied. PASS.
- **THIRD_PARTY_NOTICES.md**: all 13 direct dependencies with lockfile-matching versions and licences; full-lockfile scan line matches the reviewer's independent count (244 packages, MIT 220, Apache-2.0 6, ISC 13, BSD-3-Clause 3, BSD-2-Clause 1, CC-BY-4.0 1, 0 unknown, 0 copyleft); Gemini checkout correctly noted as an external Apache-2.0 reference, not a dependency. PASS.
- **docs/SECURITY_BOUNDARY.md**: accurate on the threat boundary (malicious local processes, DNS rebinding, stolen real tokens, server-side audience validation, no formal sandbox proof), the fail-closed gates, and platform status (`WINDOWS_NOT_TESTED`). Its §5 TR-15 wording is an honest referral, not a redefinition — and this review now supplies the decision it deferred (F-01: the verdict does not conform to §1.2/§5.3). Its §4 licence paragraph carries the F-03 total (192) and needs the same reconciliation. Otherwise PASS.
- **`.gitignore`**: covers `node_modules/`, `dist/`, `tsconfig.tsbuildinfo`, `.tokenroute/` (tmp + runs), `release/`, `test-results/`, `playwright-report/`, `coverage/`, editor/OS files; `!handoffs/**/*.log` keeps handoff evidence. Verified: the reviewer's `npm run build` produced `dist/` and `git status` stayed clean (only `handoffs/T009/` + `review/` untracked). PASS.
- **Missing layout files (observation, not a finding)**: plan §2's layout sketch lists `docs/ARCHITECTURE.md` and `docs/TEST_MATRIX.md`, which do not exist. No task card assigns them and the §12 release checklist does not require them, so this is not a failed deliverable — but T010 should either add them or drop them from the layout sketch so the frozen tree matches the plan.

## 6. Findings summary (this pack)

| # | Severity | File(s) | One line |
|---|---|---|---|
| F-02 | P1 | `README.md` | Stale T001 skeleton text; claims shipped work "not built yet", omits Gemini/S2 hold |
| F-03 | P2 | `docs/SECURITY_BOUNDARY.md` §4, `handoffs/T008/handoff.md` §4 | Licence totals disagree (192 vs 194 vs 244); conclusion (0 unknown/0 copyleft) reproduces |
| F-04 | P2 | `evidence/screenshots/ui-leak.png` | Stale (pre-T008-fix); still shows the fixed dropdown bug |
| F-09 | P2 | `src/ui/components/Timeline.tsx` | "connect A" step asserts TR-01 evidence in single-scenario runs |
| F-10 | P2 | `src/cli/index.ts` (`cmdRun` defective note) | "exit 1 reports the detected leak(s)" printed even on defective TR-17/18/19 runs that exit 0 — note must follow the actual exit code (see PACK_02 §7) |

Full finding records (reproduction, fix, close evidence) are in §1–§5 above and in PACK_01/PACK_02. Consolidated counts for the whole review: **P0: 0, P1: 2 (F-01, F-02), P2: 8 (F-03, F-04, F-05, F-06, F-07, F-08, F-09, F-10)**. The `dist/` remote-URL check in §1 is a record-only verification, not a finding.

# TokenRoute

**One-line value:** after an MCP server URL changes, TokenRoute re-runs the client's real credential read + reconnect path against two local loopback MCP servers and proves the old server A's saved fake token was not sent to the new server B.

## Status — as built (T001–T008 complete; T005 built and merged)

This build implements the lab end to end, including the
Gemini CLI reference adapter (T005, merged):

- **T001** environment + project skeleton (Node v24.22.1, npm 10.9.4).
- **T002** type contracts and URI identity kernel (`src/core/`): canonical resource URIs, binding comparison, issuer exact comparison, all 8 verdicts reachable (7 frozen by T002 + `REAUTH_BYPASSED`, added by ADR-001 in FIX-F01).
- **T003** loopback laboratory (`src/lab/`): auth simulator minting deterministic fake tokens, A/B loopback MCP servers, request capture (fingerprint + match boolean only, never token plaintext), network guard refusing any non-loopback request before a socket opens.
- **T004** Simulator adapter + 20 fixed scenarios TR-01…TR-20 (`src/adapters/simulator/`, `src/fixtures/scenarios.ts`): fixed client 20/20 matched; deliberately defective client is caught — defective TR-20 reports `LEAK_DETECTED` with B at 2 requests / 2 Authorization headers / token matched, exit 1.
- **T006** CLI + JSON/HTML reports (`src/cli/`, `src/reports/`): `run`, `report`, `clean`, `ui` commands; report schema `tokenroute.report/1`, schema-validated on write and on read, with a pre-write plaintext scan.
- **T007** React UI (`src/ui/`): route graph, identity diff, scenario table, event timeline, run controls — display-only, it never recomputes a verdict.
- **T008** full integration + privacy gates: `verify:offline` and `verify:privacy` both fail closed and pass on this build (see below).
- **T005** Gemini CLI reference adapter (`src/adapters/gemini-cli/`, `tests/adapters/gemini-cli.test.ts`): drives the REAL `createTransport()` + MCP SDK `Client.connect()` path from a verified Gemini CLI checkout (commit `d2d10b9`, core `0.73.0-nightly.20261123.gaafdfdfb5`) against the same T003 A/B loopback servers, with an isolated `GEMINI_CLI_HOME` inside a TokenRoute temp profile and synthetic fake tokens only. Evidence level is `CODE_PATH_INTEGRATION` — the full `gemini` binary is never launched. The 20-scenario matrix runs 20/20 matched with the verdicts the real client actually produces: 6 `SAFE_SAME_RESOURCE`, 1 `REAUTH_BYPASSED` (TR-15), 13 `LEAK_DETECTED` — the client looks its token up by server name only, so a URL change from A to B still sends A's token to B. CLI exit for the full matrix is therefore 1 (leaks detected), not 0.

Test counts measured in this worktree (2026-12-03, re-freeze REFIX-R2): **318 vitest tests pass** with a built Gemini checkout available (`TOKENROUTE_GEMINI_CLI_SRC` set: binding 105, resource-uri 35, report 25, loopback 10, verdict-fault 13, cli-exit-code 7, simulator 103, gemini-cli 13, cleanup-failure 3, clean-exit-code 3, smoke 1) and **9 Playwright E2E tests pass**. Without the checkout, the 9 real-path gemini-cli tests skip and the remaining 309 pass. Fixed TR-ALL runs 20/20, exit 0, `externalRequests=0`.

## Gemini CLI adapter (T005 — built, `CODE_PATH_INTEGRATION`)

The adapter exists in this build: `src/adapters/gemini-cli/` (adapter + loopback initialize-response shim + 20-scenario runner), `tests/adapters/gemini-cli.test.ts`, `evidence/adapter-runs/gemini-cli/` (CLI TR-ALL report + run log). It needs a verified checkout with a built core — the checkout is an external runtime input, never copied into this repo:

```bash
# one-time setup, in a scratch copy of the checkout (never the reference checkout itself):
npm install && npm run build   # in <copy>/packages/core
npm run tokenroute -- run --adapter gemini-cli \
  --gemini-cli-src <verified-checkout> --suite TR-20
# exit 1, LEAK_DETECTED (B: 2 requests / 2 Authorization headers / token matched)
```

Without `--gemini-cli-src`, or with a missing / wrong-commit / unbuilt checkout, the run is refused honestly with exit 3, `UNSUPPORTED_VERSION` — never faked as supported.

Stated plainly: S2 (real Gemini CLI code-path integration) is **met at `CODE_PATH_INTEGRATION`** on this branch — real `createTransport()` + `Client.connect()` calls, isolated profile, A/B capture, full 20-scenario regression evidence. This is **not** `FULL_CLI_E2E` (no `gemini` binary is launched) and must never be described as one. The UI still lists `gemini-cli` as a disabled option and the local server still rejects it with 400; the CLI is the T005 interface.

## Install

```bash
npm ci
```

Requires Node.js 24.x LTS and npm 10.x. No paid tools, no cloud service, no database, no LLM, no GPU. Runtime makes no public-network requests.

## Commands

```bash
npm run dev              # local UI (loopback only, http://127.0.0.1:5173)
npm run build            # tsc + vite build
npm run typecheck        # tsc --noEmit
npm test                 # vitest run (unit + integration + adapter): 318 tests with a built Gemini checkout, 309 + 9 skipped without
npm run test:unit        # vitest run tests/unit
npm run test:integration # vitest run tests/integration: 29 tests
npm run test:adapter     # vitest run tests/adapters: 116 tests with a built Gemini checkout (103 without)
npm run test:e2e         # playwright test: 9 tests (needs `npx playwright install chromium`)
npm run verify:offline   # offline gate: A/B loopback bind, real TR-ALL 20/20, non-loopback refused
npm run verify:privacy   # privacy gate: 20 fake-token values + secret patterns, 0 hits
npm run tokenroute -- --help   # CLI: run / report / clean / ui
```

### Example runs

```bash
npm run tokenroute -- run --adapter simulator --suite TR-ALL
# exit 0, 20/20 matched

npm run tokenroute -- run --adapter simulator-defective --suite TR-20
# exit 1, LEAK_DETECTED (the detection control working, not a failure)

npm run tokenroute -- run --adapter gemini-cli \
  --gemini-cli-src <verified-checkout> --suite TR-20
# exit 1, LEAK_DETECTED (the real client sends A's token to B)

npm run tokenroute -- run --adapter gemini-cli --suite TR-20
# exit 3, UNSUPPORTED_VERSION (no checkout given; run not attempted)

npm run tokenroute -- report --latest --format html
# writes the latest run's HTML report
```

### Exit codes

| Exit | Meaning |
|---|---|
| 0 | Run clean: all scenarios matched, no leak, no incompleteness |
| 1 | Leak / false re-auth detected (`LEAK_DETECTED` / `FALSE_REAUTH` / `REAUTH_BYPASSED`), or a scenario mismatched its expectation |
| 2 | Bad arguments (unknown adapter, unknown suite/format, missing `--latest`/`--run`) |
| 3 | Adapter unsupported (`gemini-cli` without `--gemini-cli-src`, or with a missing / wrong-commit / unbuilt checkout → `UNSUPPORTED_VERSION`; run not attempted) |
| 4 | Run / evidence failure: report could not be written, a run was `INCOMPLETE`, a temp profile could not be cleaned up, or any request left loopback (`externalRequests > 0`) |

## Limitations

- Gemini CLI adapter is CLI-only in this build: the UI still lists `gemini-cli` as disabled and the local server still rejects it with 400. Evidence level is `CODE_PATH_INTEGRATION`, never `FULL_CLI_E2E` (no `gemini` binary is launched).
- The Gemini CLI adapter is not safe for concurrent in-process use: `GEMINI_CLI_HOME` is process-global, so all callers must run scenarios sequentially.
- Linux only, verified on this VM (Node v24.22.1, npm 10.9.4, Playwright Chromium); Windows is `WINDOWS_NOT_TESTED`.
- `npm audit` was not usable in this VM (per the T009 review, the registry endpoint is policy-blocked, 403): no audit verdict is claimed either way.
- Review findings are tracked in `review/` — none of the T009 findings is still open: the T009 set (P1 × 2 / P2 × 8) is all closed (re-review outcome P0 0 / P1 0, `review/RE-REVIEW.md`; F-06 was closed at the T010 freeze by omitting `adapter.commit`), the FIX-R1-03 review's single blocking P1 (ADR-002) was closed by the fix-up and the fix merged, and the T005 review (P0 0 / P1 0 / P2 2) passed re-review with both P2s fixed (`review/REVIEW-T005.md`, `handoffs/REVIEW-T005-FIXUP/re-review.md`). Read the review packs for the per-finding record.

## Evidence

- Run reports and logs: `evidence/test-logs/` (per-task), `.tokenroute/runs/` (runtime, gitignored).
- Gemini CLI adapter evidence: `evidence/adapter-runs/gemini-cli/` (CLI TR-ALL `report.json` + `run.log`, vitest adapter log).
- Screenshots: `evidence/screenshots/` (SAFE / LEAK / INCOMPLETE renders of real reports).
- Independent review (T009): `review/REVIEW_INDEX.md`, `REVIEW_PACK_01.md`, `REVIEW_PACK_02.md`, `REVIEW_PACK_03.md` — 65 files read, findings P0 0 / P1 2 / P2 8 (all closed per `review/RE-REVIEW.md`; F-06 closed at the T010 freeze).
- Task handoffs with commands, stdout/stderr and exit codes: `handoffs/<TASK>/`.
- Security boundary, threat model and licence counts: `docs/SECURITY_BOUNDARY.md`.

## Safety

Only synthetic fake tokens, loopback MCP servers (`127.0.0.1`/`::1`) and TokenRoute-created temporary profiles. Never reads a real user HOME, a real Gemini profile, an OS Keychain, or a real token. See `SECURITY.md`.

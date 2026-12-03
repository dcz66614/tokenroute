# P038-T005 FIX-UP — Re-review (REVIEW-T005-FIXUP)

- Re-reviewer branch: `review-t005-fixup`, worktree
  `/home/hatch/workspace/projects/P038-tokenroute-review-t005-fixup/`
- Reviewed output: `cf84a025088ec0d00fa81b03b33122f63da33577`
  (branch `t005`, code commit `4b1d44d` + metadata `cf84a02`)
- Reviewed against: REVIEW-T005 input `01af7fca432fac3ec83de49be7664769ea0d1d00`
- Reference checkout: `/home/hatch/workspace/test-targets/gemini-cli/`
  (read-only, untouched); built copy
  `/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy/`
  (read-only, untouched, HEAD `d2d10b9`, `dist/index.js` present)
- Review date: 2026-12-03 ~21:13 GMT. Re-reviewer did not edit `src/`,
  `tests/`, or any builder file; this report + `handoffs/REVIEW-T005-FIXUP/`
  are the only commits on this branch.

## Verdict: PASS

- Both P2s from REVIEW-T005 are fixed as specified, verified from disk
  (not from the handoff), and every acceptance command I re-ran produced
  the claimed result. No new P0/P1/P2. T005 is merge-ready pending the
  rebase already flagged in REVIEW-T005 §3 Q4 (unchanged by this fix-up:
  `src/cli/index.ts` overlap with main, gemini matrix must be re-run
  after the rebase).
- One scope deviation is recorded below (D-1): two extra files in the
  `01af7fc..cf84a02` diff beyond the allowed list. Both are handoff
  metadata added by the fix-up's own input-metadata commit, not code;
  they do not change the verdict. The coordinator may delete them or
  leave them; no builder action is required.

## 1. P2-1 — Concurrency sentence present in both places, wording accurate

- `src/adapters/gemini-cli/index.ts:43-45` (header comment, isolation
  paragraph): "This adapter is not safe for concurrent in-process use:
  `GEMINI_CLI_HOME` is process-global, so callers must run scenarios
  sequentially." Confirmed by reading the file, not by grep alone.
- `README.md:94` (Limitations): "The Gemini CLI adapter is not safe for
  concurrent in-process use: `GEMINI_CLI_HOME` is process-global, so all
  callers must run scenarios sequentially." One added line, nothing else
  in the README changed.
- Wording accuracy checked against the adapter's actual usage:
  `withIsolatedGeminiEnv` (`index.ts:230-253`) writes
  `process.env["GEMINI_CLI_HOME"]` directly (a single process-wide env
  var) and restores it in `finally`; `GEMINI_CLI_HOME` is the only
  set/restore site for that var in the adapter (`grep -n` shows the
  header, the `:232-245` save/restore, and the two `join(ctx.dir,
  ".gemini-home")` call sites at `:477`/`:549`). Two concurrent
  in-process calls would interleave set/restore, so "process-global"
  and "not safe for concurrent in-process use" are correct. The
  pre-existing comment "scoping it to the call is enough" (`:224-226`)
  now reads as sequential-use scoping, qualified by the new sentence.
  PASS.

## 2. P2-2 — No hardcoded builder-worktree path remains in tests/

- `grep -rn "P038-tokenroute-t005" tests/` returns zero hits (exit 1).
  (The string still occurs in frozen evidence logs
  `evidence/adapter-runs/gemini-cli/{run,vitest-adapter}.log` and in the
  original `handoffs/T005/commands.txt` — historical records of the
  builder worktree path, not test fixtures; P2-2's scope was `tests/`
  only.)
- `missingCheckoutSrc()` helper (`tests/adapters/gemini-cli.test.ts:61-66`):
  `join(tmpdir(), "tokenroute-no-such-checkout-" + randomUUID())`.
  The path is nonexistent by construction: a fresh random UUID per call,
  and nothing in the repo creates it (`grep -rn
  "tokenroute-no-such-checkout"` finds only the helper and the fix-up
  handoff's description of it). New imports are `node:crypto`
  (`randomUUID`) and `node:os` (`tmpdir`); both are used.
- All three call sites read (original `:84`/`:94`/`:100` literals
  replaced, no other test change):
  1. "reports UNSUPPORTED_VERSION for a missing checkout" (`:94-102`) —
     `adapter.inspectVersion()` rejects with `GeminiCliUnsupportedError`
     and with `"UNSUPPORTED_VERSION"`. Still exercises the
     missing-checkout path and still asserts `UNSUPPORTED_VERSION`.
  2. "refuses a non-fake token before touching any checkout" (`:104-125`)
     — constructed with `missingCheckoutSrc()`; asserts the non-fake /
     non-synthetic token guards fire before any checkout use.
  3. "refuses a non-loopback destination without opening a socket"
     (`:127-155`) — constructed with `missingCheckoutSrc()`; asserts
     `NON_LOOPBACK_BLOCKED`, `requestCount === 0`, `externalRequests === 0`.
  - Note, for precision: only call site 1 ever asserted
    `UNSUPPORTED_VERSION`; sites 2–3 use the missing-checkout path as
    the fixture and assert guard behaviour. That is the same structure
    as the reviewed version — the fix changed only the path source, not
    any assertion. PASS.

## 3. Diff scope vs reviewed output 01af7fc

`git diff 01af7fc..cf84a02 --stat` (17 files) decomposes exactly into
three commits:

| Range | Files |
|---|---|
| `01af7fc..8a82ea3` (fix-up input metadata commit) | `handoffs/T005/changed-files.txt`, `handoffs/T005/output-commit.txt` (both new) — see D-1 |
| `8a82ea3..4b1d44d` (the fix) | `README.md` (+1), `src/adapters/gemini-cli/index.ts` (comment only), `tests/adapters/gemini-cli.test.ts` (helper + 3 call sites), `handoffs/T005-FIXUP/` (13 files: handoff, task-card, input-commit, commands, exit-codes, test-summary, 4 logs) |
| `4b1d44d..cf84a02` (fix-up output metadata commit) | `handoffs/T005-FIXUP/changed-files.txt`, `handoffs/T005-FIXUP/output-commit.txt` |

- No adapter logic, no test expectation, no verdict/runner/shim/CLI
  code, no `release/` frozen artifact, and no other `src/` or `tests/`
  file changed. The `index.ts` diff is 2 added comment lines (+1
  removed/added context line in the diff hunk); the README diff is
  exactly one added line; the test diff is the helper (+7), two imports
  (+2), and three one-line call-site substitutions.
- No new `FULL_CLI_E2E` claim: `grep` over the three changed files
  finds only the pre-existing denials (`index.ts:13`, test `:19`,
  `README.md:35,93`).
- The fix-up's own `output-commit.txt` records `4b1d44d` and its
  `input-commit.txt` records `8a82ea3`, matching the git log. Its
  `changed-files.txt` lists the 13 files of the fix commit.

### D-1 — Two extra metadata files in the 01af7fc..cf84a02 range (noted, not blocking)

- `handoffs/T005/changed-files.txt` (new, 16 lines: the T005 output
  file list) and `handoffs/T005/output-commit.txt` (new, 1 line:
  `01af7fca432fac3ec83de49be7664769ea0d1d00`) were added by the
  intermediate input-metadata commit `8a82ea3`, i.e. they are not part
  of the fix commit `4b1d44d` and were not in the reviewed output
  `01af7fc`. Strictly, the `01af7fc..cf84a02` diff therefore shows two
  files beyond the allowed list (fix files + `handoffs/T005-FIXUP/`).
- Characterisation: pure handoff bookkeeping that records the reviewed
  input commit; no code, expectation, or frozen artifact is touched.
  The files were presumably missing from the original T005 package and
  the fix-up task filled them in as its input step. No builder action
  is required; the coordinator may keep them (they correctly document
  the reviewed input) or drop them at merge time. This does not affect
  the PASS verdict.

## 4. Personally re-run counts (review worktree, Node v24.22.1, npm 10.9.4)

`TOKENROUTE_GEMINI_CLI_SRC=/home/hatch/workspace/projects/P038-tokenroute-t005-gemini-copy`
where a real-path run is meant. Full logs in `handoffs/REVIEW-T005-FIXUP/logs/`.

| Command | Result |
|---|---|
| `npm ci --legacy-peer-deps` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npx vitest run tests/adapters/gemini-cli.test.ts` (with env var) | exit 0, **13/13 passed**; matrix line identical to before: TR-01…06 SAFE, TR-07…14 LEAK, TR-15 REAUTH_BYPASSED, TR-16…20 LEAK (6 SAFE / 1 REAUTH_BYPASSED / 13 LEAK) |
| `npx vitest run tests/adapters/gemini-cli.test.ts` (no env var) | exit 0, **4 passed / 9 skipped** (real-path suite skipped with the logged reason; the 4 no-checkout tests pass) |
| `npm test` (full vitest, env var set) | exit 0, **289/289 passed** (7 files) |

All four results match the fix-up handoff's test-summary exactly.
After the runs: `GEMINI_CLI_HOME` unset in my shell, and
`~/.gemini/mcp-oauth-tokens.json` does not exist (no real HOME /
profile / token touched). No `FULL_CLI_E2E` claim made or verified.

## 5. What was NOT checked

- No rebase was performed; REVIEW-T005 §3 Q4 still stands (rebase
  onto current main, then re-run the gemini matrix).
- The built gemini copy was used as found (HEAD `d2d10b9`,
  `dist/index.js` present); it was not rebuilt, and the reference
  checkout was not modified.

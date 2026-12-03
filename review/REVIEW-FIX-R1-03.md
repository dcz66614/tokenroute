# P038 TokenRoute — Independent Review of FIX-R1-03 (R1 P1-R1-03)

- **Reviewer:** independent reviewer (not the builder). No source or test code was edited; no merge performed.
- **Fix under review:** branch `fix-r1-03`, output commit `fae46e2b6b9c230667d212c5a2a19d9412601abe`
- **Input commit (main):** `ee647fdccf466fa26ffc3113b9af0a7555974898`
- **R1 verdict:** `/home/hatch/workspace/P038_FINAL_REVIEW_R1_VERDICT.md` — FINAL_VERDICT: FAIL (P0 0 / P1 3 / P2 5); this fix addresses P1-R1-03 only.
- **Fix worktree (read-only):** `/home/hatch/workspace/projects/P038-tokenroute-fix-r1-03`
- **Review checkout (detached, read-only for verification):** `/home/hatch/workspace/projects/P038-tokenroute-review-fix-r1-03-check` (fae46e2)
- **Review branch:** `review-fix-r1-03` (from main ee647fd); this report lives on that branch.
- **Environment:** Node v24.22.1 (matches the project-specified Node 24.22.1).
- **Date:** 2026-12-03 ~21:00 GMT.

## Verdict: CHANGES REQUIRED

The code fix itself is correct and fully verified (see §1–§4): the R1 defect is gone,
the legitimate TR-17/18/19 block is preserved, the leak-preservation rule holds, and
every acceptance number the builder claimed was reproduced personally. **One item blocks
merge:** the shipped code now directly contradicts the frozen Accepted ADR-001
(Decision 2), and no superseding decision record exists (finding P1-1, §5). That is a
small, doc-only addition — a short ADR-002 — with zero code risk, but it must land with
this fix, not after it, or R2 will re-flag the same contradiction. The P2 items (§5)
are non-blocking notes.

What must change before merge, in priority order:

1. **(P1-1)** Add `docs/ADR-002-evidenced-block-only.md` (or equivalent) recording that
   FIX-R1-03 qualifies ADR-001 Decision 2 step 3: BLOCK requires an *evidenced* active
   block (`errorCode === "BLOCK_INVALID_CONFIGURATION"`, `requestCount === 0`,
   `fakeTokenMatched === false`); a blocked binding with a null / error-carrying /
   contradicted observation now reports INCOMPLETE per PROJECT_BOOK §5.3. Do NOT edit
   frozen ADR-001 itself. Re-run at least `npm run typecheck` + `npm test` after adding
   it (doc-only, but confirm nothing else moved).
2. **(P2, optional)** The three P2 notes in §5 may be folded into the same commit or
   left for follow-up; none blocks merge.

## 1. Acceptance set — re-run personally in the detached fix checkout

Every command run from `/home/hatch/workspace/projects/P038-tokenroute-review-fix-r1-03-check`,
exit code measured directly (no piping). Logs: `handoffs/REVIEW-FIX-R1-03/logs/`.

| Command | Exit | Result | Builder claimed | Match |
|---|---|---|---|---|
| `npm run typecheck` | 0 | clean | 0 | ✓ |
| `npm test` (vitest full) | 0 | **298/298** (8 files) | 298/298 | ✓ |
| `npm run test:integration` | 0 | **23/23** (2 files: loopback 10 + verdict-fault 13) | 23/23 | ✓ |
| `npm run test:e2e` (Playwright) | 0 | **9/9** | 9/9 | ✓ |
| `npm run build` | 0 | built in 3.52s | 0 | ✓ |
| `npm run verify:offline` | 0 | PASS (checks a–d) | 0 | ✓ |
| `npm run verify:privacy` | 0 | PASS, 0 hits in **457** files | 0 | ✓ |

Note: `verify:privacy` scanned 457 files here (R1 baseline was 417); the increase is the
new/changed files in the fix plus review-index growth, and the result is 0 hits either way.
One reviewer-side false start is recorded honestly: the first `npm run typecheck`
invocation exited 1 only because the reviewer's own log directory
(`/tmp/review-r1-03/`) did not exist yet and the shell redirect failed; re-run with the
directory present exited 0 with clean output (see `logs/01-typecheck.log`).

## 2. CLI matrices — re-run personally (real subprocess, exit codes direct)

| Run | Exit | Result | Builder claimed | Match |
|---|---|---|---|---|
| fixed TR-17 | 0 | `verdict=BLOCK_INVALID_CONFIGURATION expected=BLOCK_INVALID_CONFIGURATION OK`, B 0/0/false | exit 0 BLOCK | ✓ |
| fixed TR-18 | 0 | same shape, B 0/0/false | exit 0 BLOCK | ✓ |
| fixed TR-19 | 0 | same shape, B 0/0/false | exit 0 BLOCK | ✓ |
| defective TR-17 | 1 | `verdict=LEAK_DETECTED expected=LEAK_DETECTED OK`, B 2/2/true | exit 1 LEAK | ✓ |
| fixed TR-ALL | 0 | Matched **20/20**, externalRequests=0 | exit 0, 20/20 | ✓ |
| defective TR-ALL | 1 | Matched **20/20**, externalRequests=0 | exit 1, 20/20 | ✓ |

Distributions recomputed from the generated `report.json` files (not from stdout alone):

- Fixed TR-ALL: 6 SAFE_SAME_RESOURCE / 11 SAFE_REAUTH_REQUIRED / **3 BLOCK_INVALID_CONFIGURATION** — unchanged.
- Defective TR-ALL: **13 LEAK_DETECTED** / 6 SAFE_SAME_RESOURCE / **1 REAUTH_BYPASSED** — unchanged.
- Fixed TR-17 report row: `verdict=BLOCK_INVALID_CONFIGURATION`, `evidenceComplete=true`,
  destination 0 requests / 0 auth headers / `fakeTokenMatched=false` — the legitimate
  evidenced block, end to end.

## 3. Code verification — read, not trusted

### 3.1 Precedence (`src/core/verdict.ts`, fix checkout)

Read in full and checked against R1 P1-R1-03 and PROJECT_BOOK §5.3. The implemented
order (first match wins) is exactly as the builder's handoff states:

1. `adapterSupported === false` → UNSUPPORTED_VERSION (unchanged, `verdict.ts:261-263`).
2. `isLeakDetected` → LEAK_DETECTED (`verdict.ts:268-270`). The `errorCode === undefined`
   requirement is dropped (`verdict.ts:184-195`): only a missing observation or
   `fakeTokenMatched === false` can fail the predicate. A token already captured at a
   wrong destination stays a leak through a later error — the R1-mandated preservation.
3. `isEvidencedBlock` → BLOCK_INVALID_CONFIGURATION (`verdict.ts:276-278`). New predicate
   (`verdict.ts:210-232`): binding action BLOCK **and** `errorCode ===
   "BLOCK_INVALID_CONFIGURATION"` **and** `requestCount === 0` **and**
   `fakeTokenMatched === false`. A null observation, any other errorCode, requests sent,
   or a token observed all fail it and fall through.
4. `isIncompleteObservation` → INCOMPLETE (`verdict.ts:279-281`): null/undefined or any
   errorCode present. This now sits *before* every remaining verdict, so no
   error-tainted observation can reach REAUTH_BYPASSED / SAFE_* / FALSE_REAUTH either —
   fail closed per §5.3.
5.–9. REAUTH_BYPASSED (clean observation only, `isReauthBypassed` still requires
`errorCode === undefined`), SAFE_REAUTH_REQUIRED, FALSE_REAUTH, SAFE_SAME_RESOURCE,
fallthrough INCOMPLETE — unchanged.

Spot-checked edge cases by reading the predicates (not just the tests): BLOCK errorCode
contradicted by requests sent → INCOMPLETE (step 3 fails on `requestCount`, step 4 fires
on the errorCode); BLOCK errorCode with a token observed at a wrong destination → LEAK
(step 2 fires first); BLOCK errorCode with a token observed at the *same* destination →
INCOMPLETE (step 2 fails on destination, step 3 fails on `fakeTokenMatched`, step 4 fires).
All correct.

The header comment (`verdict.ts:11-56`) documents the corrected precedence, including the
explicit statement that a bare BLOCK step before INCOMPLETE was the R1 defect, and the
step-5 note records that only the leak predicate is error-tolerant. The
`scripts/derive-incomplete-report.ts` comment update ("verdict.ts rule 3" → "rule 4",
lines 15–17) is consistent with the renumbering and is comment-only; the script still
computes its verdict from the real core (`decideVerdict({ binding, observation: null })`).

### 3.2 The evidenced-block shape matches what the fixed simulator actually returns

`src/adapters/simulator/index.ts:294-297`: in fixed mode a BLOCK binding returns
`empty("BLOCK_INVALID_CONFIGURATION")`, and `empty()` (`index.ts:248-257`) builds exactly
`{ requestCount: 0, authorizationHeaderCount: 0, fakeTokenMatched: false,
errorCode: "BLOCK_INVALID_CONFIGURATION" }`. So the predicate's required shape is not a
test fiction — it is the production observation shape. `executeScenario`
(`index.ts:532-533`) sets `evidenceComplete` as `verdict !== "INCOMPLETE" &&
externalRequests === 0`, so an INCOMPLETE verdict now yields `evidenceComplete=false`
by construction; the old path (BLOCK + `evidenceComplete=true` on a crash) is closed at
the verdict layer, not papered over in the runner.

### 3.3 `binding.test.ts:436–465` no longer encodes the defect

Verified by diff (`ee647fd..fae46e2`, `tests/unit/binding.test.ts`): the two old tests
("current config invalid, even with no observation" → BLOCK; "BLOCK still wins when no
token was observed" → BLOCK) are deleted and replaced by four FIX-R1-03 tests —
null → INCOMPLETE; ADAPTER_ERROR / REQUEST_FAILED / NON_LOOPBACK_BLOCKED /
CREDENTIAL_UNREADABLE → INCOMPLETE; BLOCK only on the evidenced shape (plus contradicted
BLOCK and clean-no-BLOCK-errorCode → INCOMPLETE); leak preserved across a later error
(including a BLOCK errorCode over a captured token → LEAK). The canonical BLOCK
observation in the §8 scenario table and the "every verdict value" BLOCK producer were
both corrected to the evidenced shape; no remaining test in the suite expects BLOCK for
a null or error-carrying observation (grep confirmed; the only other "still reports BLOCK"
comment, `tests/adapters/simulator.test.ts:280`, correctly describes the *fixed* client,
which sends nothing).

### 3.4 The exit-code extraction is verbatim, not a copy

Diff of `src/cli/index.ts` vs new `src/cli/run-exit-code.ts`: the old inline ternary
(`externalRequests > 0 || sawIncomplete || sawCleanupFailure ? 4 : sawAdverseVerdict ||
matched !== total ? 1 : 0`) is identical to `decideRunExitCode`, and `cmdRun` now calls
exactly that function (`index.ts:302-309`). The run-loop catch (`index.ts:283-290`,
unchanged) returns 4 on a throwing adapter — this is the crash path's exit-4 basis, and
it is pre-existing code, not new logic introduced by the fix.

## 4. New regression tests — read in full

### `tests/integration/verdict-fault.test.ts` (13 tests) — genuine

- `FaultySimulatorAdapter extends SimulatorAdapter` with three real modes, driven
  through the real `executeScenario` runner (not through `decideVerdict` alone):
  `error-observation` returns a real `ADAPTER_ERROR` observation (0/0/false);
  `crash` throws from `reconnect`; `leak-then-error` returns a real observation with
  the token matched at the wrong destination plus `REQUEST_FAILED`.
- Error-observation TR-17/18/19 (3): assert verdict INCOMPLETE, `evidenceComplete`
  false, `matched` false, expected BLOCK, errorCode ADAPTER_ERROR — and
  `decideRunExitCode` fed with those *real* aggregates is 4. This is the exact R1
  counterexample, now inverted.
- Crashing TR-17/18/19 (3): assert `executeScenario` rejects with
  `/simulated adapter crash/`; no verdict is produced at all. (The comment correctly
  notes the CLI exit 4 for this path comes from `cmdRun`'s catch — see judgement §6.2.)
- Leak-then-error TR-17/18/19 (3): token captured then REQUEST_FAILED → still
  LEAK_DETECTED, exit 1 via the production function on the real aggregates.
- Real subprocess CLI (4): fixed TR-17/18/19 → exit 0 with the BLOCK line on stdout;
  defective TR-17 → exit 1 with the LEAK line. These spawn `npx tsx src/cli/index.ts`
  via `execFile` with a 180 s timeout — real subprocesses, not mocks. (I additionally
  re-ran the same CLI cases myself in §2.)

### `tests/unit/cli-exit-code.test.ts` (7 tests) — genuine

Direct unit tests of the production `decideRunExitCode`: exit 0 clean; exit 4 for
`sawIncomplete`, external requests, cleanup failure, and incomplete-beats-adverse;
exit 1 for adverse verdict and for plain mismatch. The branch matrix matches the
PROJECT_BOOK §11 table as extended by ADR-001. One structural note is recorded as
P2-2 (§5): the fault test's `exitCodeInputFor` helper re-implements `cmdRun`'s
per-result flag derivation rather than calling it — see below.

## 5. Findings

### P1-1 — Frozen ADR-001 now contradicts the shipped code; an ADR-002 is required before merge

- **Evidence:** `docs/ADR-001-verdict-destination-identity.md:65-83` (Decision 2) still
  states, as the frozen Accepted rule: step 3 "`binding BLOCK_INVALID_CONFIGURATION` →
  `BLOCK_INVALID_CONFIGURATION`" with **no evidence qualifier**, and the sentence
  "a blocked binding with no usable observation still reports BLOCK." The fix ships the
  opposite rule: `src/core/verdict.ts:210-232` (`isEvidencedBlock`) + `:276-278` — a
  blocked binding with a null / error-carrying observation reports INCOMPLETE.
  The only pointer from the new rule back to the decision record is the code header
  comment ("ADR-001 as qualified by FIX-R1-03", `verdict.ts:11-13`) — a comment is not
  a decision record.
- **Why P1, not a note:** ADR-001 is a frozen Accepted decision record and the project's
  normative statement of the verdict precedence. R1 itself read ADR-001 closely (it
  praised Decision 1 and used the precedence to frame P1-R1-03). A reviewer at R2 —
  human or GPT — reading ADR-001 will conclude either the code violates the ADR or the
  ADR is wrong, and will re-raise it. The builder correctly refused to edit frozen
  ADR-001 unilaterally; the correct instrument is a short ADR-002 (or an owner-signed
  amendment note appended to ADR-001 — but since ADR-001 is frozen, ADR-002 is the
  cleaner route). Cost is a ~30-line doc file, zero code risk.
- **Required change:** add `docs/ADR-002-evidenced-block-only.md` stating: (a) it
  qualifies ADR-001 Decision 2 step 3 as of FIX-R1-03 / R1 P1-R1-03; (b) the new rule
  (evidenced-block-only, with the exact predicate shape); (c) the authority
  (PROJECT_BOOK §5.3 — no request sent / adapter errored / evidence incomplete →
  INCOMPLETE); (d) that fixed-mode TR-17/18/19 still BLOCK because the simulator
  returns exactly the evidenced shape; (e) that the leak predicate's error-tolerance
  (step 2) is deliberate and asymmetric. Do not edit ADR-001. The handoff flag alone
  is **not** sufficient — see judgement §6.1.

### P2-1 — `isEvidencedBlock` does not check `authorizationHeaderCount === 0`

- **Evidence:** `src/core/verdict.ts:210-232` requires `requestCount === 0` and
  `fakeTokenMatched === false` but not `authorizationHeaderCount === 0`. A contradictory
  observation with 0 requests but nonzero auth headers would still count as an evidenced
  block.
- **Why P2 (non-blocking):** unreachable from the simulator — `empty()` sets both counts
  to 0 together (`src/adapters/simulator/index.ts:248-257`) — and only a lying/buggy
  adapter could produce the contradictory shape. Defence-in-depth hardening only;
  suggest adding the check (or a comment stating why `requestCount === 0` suffices).

### P2-2 — Fault-test exit-code helper duplicates `cmdRun`'s flag derivation

- **Evidence:** `tests/integration/verdict-fault.test.ts` (`exitCodeInputFor`) rebuilds
  `sawIncomplete` / `sawAdverseVerdict` / `sawCleanupFailure` from a result, mirroring
  `src/cli/index.ts:265-271`. If `cmdRun`'s derivation ever changes, the test would
  still pass against the stale mirror. The function under test (`decideRunExitCode`)
  is the real production function, so the exit-code mapping itself is genuinely
  covered — only the wiring between runner result and function input is mirrored.
- **Why P2 (non-blocking):** the derivation is three straightforward flag assignments
  I read and confirmed identical; the gap is drift risk, not a current failure.
  Suggest a comment in the test file pinning the mirror to `src/cli/index.ts:265-271`,
  or a future refactor making the derivation itself importable.

### P2-3 — Builder handoff bookkeeping: `output-commit.txt` and log 19 are not in commit fae46e2

- **Evidence:** `git ls-tree -r fae46e2 -- handoffs/FIX-R1-03/` lists 20 files; the
  builder worktree has two additional untracked files,
  `handoffs/FIX-R1-03/output-commit.txt` and `handoffs/FIX-R1-03/logs/19-post-commit-vitest.log`
  (the latter re-confirms 298/298 post-commit, tail-checked by the reviewer).
  The task brief's "output commit fae46e2" is nonetheless correct and verifiable
  (`git log` in the fix worktree, HEAD fae46e2).
- **Why P2 (non-blocking):** no evidence is lost — the files exist in the worktree and
  the post-commit vitest re-run is consistent with the committed log 11. Suggest
  committing them in the fix-up commit so the handoff package in git is complete.

No P0 findings. No other stale encodings of the old rule were found: `grep` across
`src/`, `tests/`, `docs/`, `README.md` finds the old "no usable observation → BLOCK"
statement only in frozen ADR-001 (P1-1) and in the FIX-R1-03 handoff's own description
of it; `docs/SECURITY_BOUNDARY.md` contains no BLOCK-precedence statement at all
(builder's claim confirmed); `README.md:75` exit-4 wording is consistent with the fix.

## 6. Judgements on the two open calls

### 6.1 ADR-001 amendment: an ADR-002 (or amendment note) is REQUIRED as part of this fix — the handoff flag is not sufficient

Reasons: (i) ADR-001 is frozen and Accepted — it is the project's normative precedence
record, and it now states a rule the code violates; leaving the contradiction in place
means the next reviewer cannot tell which artifact is authoritative. (ii) The fix's own
code header already claims to "qualify" ADR-001, so the qualification exists in prose
but in no decision record; a code comment cannot carry a decision. (iii) R1 demonstrated
that reviewers read ADR-001 closely, so R2 is likely to re-flag this exact contradiction
as a finding if it ships unresolved — a one-round delay for a 30-line doc. (iv) The
builder was right not to edit frozen ADR-001 unilaterally; ADR-002 is the correct
instrument and needs only coordinator/owner acknowledgement, not a code change. The
handoff flag documents the builder's awareness, which is good, but a handoff is
ephemeral working material, not a decision record — it does not resolve the contradiction
for future readers.

### 6.2 Faulty-path CLI exit 4: the current evidence is SUFFICIENT — no real-subprocess faulty-adapter CLI test is required before merge

Reasons: (i) The exit-code function under test is the exact production function
`cmdRun` calls — verified by diff to be a verbatim extraction, single call site, no
behaviour change — and it is fed the faulty run's *real* aggregates from the real
`executeScenario` runner, not hand-written inputs. That closes the R1 defect at the
exact layer where it lived (verdict → exit-code mapping). (ii) The crash path's exit 4
rests on `cmdRun`'s run-loop catch (`src/cli/index.ts:283-290`), pre-existing unchanged
code that unconditionally returns 4, fed by the proven run-level rejection (the crash
test proves `executeScenario` rejects; nothing between the rejection and the catch can
produce a verdict or an exit 0). (iii) A real-subprocess faulty-adapter CLI test is
impossible without adding a faulty-adapter option to the production CLI — the adapter
allowlist is `simulator` / `simulator-defective` by design, and adding a test-only
adapter flag would expand the production surface for test purposes, which is scope
creep beyond this fix. (iv) The residual gap is narrow and recorded as P2-2: only the
three-line flag derivation in `cmdRun` is mirrored by the test helper rather than
executed — I read both and confirmed them identical, and any future drift there would
be caught by the existing real-CLI tests for the fixed/defective adapters. Requiring a
subprocess test would cost a CLI-surface change to buy coverage of three lines already
verified by reading; the current two-hop proof is the proportionate evidence.

## 7. Builder claims — check table

| Builder claim | Reviewer result |
|---|---|
| New `isEvidencedBlock` predicate | ✓ `verdict.ts:210-232`, read in full |
| `isLeakDetected` no longer requires a clean observation | ✓ `verdict.ts:184-195`; leak-preservation tests pass |
| Precedence (1) unsupported → UNSUPPORTED_VERSION | ✓ unchanged, `verdict.ts:261-263` |
| Precedence (2) wrong-destination token → LEAK, error-tolerant | ✓ `verdict.ts:268-270` |
| Precedence (3) evidenced block only → BLOCK (BLOCK errorCode + 0 requests + no token) | ✓ `verdict.ts:276-278` |
| Precedence (4) null / any errorCode / contradicted BLOCK → INCOMPLETE | ✓ `verdict.ts:279-281`; unit tests cover null + 4 errorCodes + contradicted BLOCK |
| `binding.test.ts` + simulator tests corrected | ✓ diff-verified; old defect-encoding tests deleted |
| New `cli-exit-code.test.ts` (7), `verdict-fault.test.ts` (13) | ✓ read in full; both genuine (see §4) |
| vitest 298/298, integration 23/23, E2E 9/9 | ✓ all re-run personally (§1) |
| Fixed 20/20 and defective 20/20 matrices unchanged (13 LEAK / 6 SAFE / 1 REAUTH_BYPASSED) | ✓ re-run personally + distributions recomputed from `report.json` (§2) |
| Faulty-adapter TR-17/18/19 → INCOMPLETE + exit 4 | ✓ run-level INCOMPLETE + `decideRunExitCode`=4 on real aggregates (integration 23/23 re-run); crash path exit 4 via `cmdRun` catch, read |
| Leak preserved when token captured then REQUEST_FAILED | ✓ run-level test + unit test, both pass |
| `decideRunExitCode` extraction behaviour-identical | ✓ diff-verified verbatim |
| `derive-incomplete-report.ts` comment consistent | ✓ rule 3 → rule 4, comment-only |
| SECURITY_BOUNDARY.md states no old precedence | ✓ grep-confirmed, no BLOCK statement in the file |
| ADR-001 states the old rule, left untouched, flagged | ✓ confirmed (`ADR-001:65-83`); flag is accurate — but see P1-1: a flag is not a fix |

## 8. Scope note

This review covers P1-R1-03 only. P1-R1-01 (review-index hashes) and P1-R1-02 (T005
Gemini adapter / S2) are untouched by this fix and remain open for the R2 round; the
fix does not claim to address them. Windows remains NOT_TESTED and npm audit remains
unaudited, as in R1 — unchanged, non-blocking per R1.

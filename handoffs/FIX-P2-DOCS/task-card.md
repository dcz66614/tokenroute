# P038 FIX-P2-DOCS — Task card

- **Task:** FIX-R1 P2 batch, builder C (doc fixes). Fix stale wording in the LIVING docs (docs only — no code, no tests).
- **Branch:** `fix-p2-docs` (new), worktree `/home/hatch/workspace/projects/P038-tokenroute-fix-p2-docs`
- **Input commit (main):** `c85bcd2538afa52eb8857e02a8398cb2f6efeed7` (P038-T005 independent re-review, PASS)
- **Output commit:** `d1fbd4c3a06f1f28bbc5faadb28f1a91ad590d7a` (doc changes; this package is a separate metadata commit)
- **Date:** 2026-12-03 ~21:20–21:30 GMT
- **Do NOT merge** — the coordinator merges after review. Do NOT touch `main` or any other worktree.

## Scope (from dispatch)

1. README review-findings line — was "Open review findings (T009, P1 × 2 / P2 × 8)", contradicting the re-review outcome. Updated to the actual outcomes, verified against `review/REVIEW-FIX-R1-03.md`, `review/RE-REVIEW.md`, `review/REVIEW-T005.md`, `handoffs/REVIEW-T005-FIXUP/re-review.md`.
2. README exit-1 description — was missing `REAUTH_BYPASSED`. Added; exit-code table verified against `src/cli/run-exit-code.ts` (and `src/cli/index.ts`).
3. PROGRESS.md — wording still describing T010 as in progress / the release as un-frozen / T005 as deferred. Updated to the current (post-merge) state.
4. Other stale-state wording in non-frozen metadata docs — checked `docs/SECURITY_BOUNDARY.md`, `docs/ADR-001*`, `docs/ADR-002*`, `SECURITY.md`, `THIRD_PARTY_NOTICES.md`, `evidence/screenshots/README.md`, `evidence/oracle/README.md`: no further stale-state wording found (see handoff §4). Two additional stale items found in README itself (test counts, "Simulator-only") and fixed.

## Hard boundary respected

- `release/` NOT modified — the frozen R1 package (manifest.json, RELEASE_NOTES.md, SHA256SUMS, source.zip) is byte-identical. Verified: `git status` shows only `README.md` + `PROGRESS.md` modified; `git diff release/` empty.
- Frozen files under `review/` (REVIEW_INDEX.md etc.) NOT edited. Stale wording found INSIDE `release/` / the frozen ZIP is recorded as a numbered list in `handoff.md` §5 for the re-freeze step to fix by regenerating the package.
- No code (`.ts`), no scripts, no tests changed. No test run required (docs only); every number/claim written was verified by reading the source doc it cites (sources listed in `handoff.md` §2).
- Never claimed FULL_CLI_E2E. Never read the user's real HOME, real Gemini profile, Keychain, or real tokens. The frozen ZIP was inspected read-only via `unzip` to /tmp (no extraction into the repo, no modification).

## Line-number note (dispatch vs live file)

The dispatch cited `README.md:83` (stale P1/P2 numbers) and `README.md:72` (exit-1 omits REAUTH_BYPASSED). Those are the line numbers in the **frozen** README inside `release/source.zip` (`tokenroute/README.md:83` / `:72` — verified by extraction). In the **live** README at the input commit the same lines sit at `:97` and `:86` (the file grew when T005 content was added). The live lines were fixed; the frozen copies are listed in `handoff.md` §5 for re-freeze.

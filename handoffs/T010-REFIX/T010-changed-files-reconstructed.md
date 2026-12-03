# P038-T010 changed-files — reconstructed (REFIX-R2 supplement, P2-R1-01)

The original `handoffs/T010/` package has no `changed-files.txt`
(the T001 handoff pattern requires one). This file reconstructs it
from git — no original file was rewritten. Method (run by the
REFIX-R2 builder, 2026-12-03):

- Freeze commit `c508861e90021e958c72530e386c03ef095971e3` vs input
  `071385b`: `git diff --name-only 071385b c508861` — 27 files.
- Output commit `a00207e17fbd947f5860ccb4e7561b56b287588b`:
  `git show --name-only --format= a00207e` — 13 files.
- `handoffs/T010/output-commit.txt` itself is NOT in either list:
  it records `a00207e` and was committed later in a bookkeeping
  commit (T010 handoff §9: final HEAD `ecf36fc`, "冻结后两笔仅记账").

## Freeze commit c508861 (27 files)

- `evidence/test-logs/T010/00-npm-ci.stderr.log`
- `evidence/test-logs/T010/00-npm-ci.stdout.log`
- `evidence/test-logs/T010/01-typecheck.stderr.log`
- `evidence/test-logs/T010/01-typecheck.stdout.log`
- `evidence/test-logs/T010/02-vitest.stderr.log`
- `evidence/test-logs/T010/02-vitest.stdout.log`
- `evidence/test-logs/T010/03-integration.stderr.log`
- `evidence/test-logs/T010/03-integration.stdout.log`
- `evidence/test-logs/T010/04-e2e.stderr.log`
- `evidence/test-logs/T010/04-e2e.stdout.log`
- `evidence/test-logs/T010/05-verify-offline.stderr.log`
- `evidence/test-logs/T010/05-verify-offline.stdout.log`
- `evidence/test-logs/T010/06-verify-privacy.stderr.log`
- `evidence/test-logs/T010/06-verify-privacy.stdout.log`
- `evidence/test-logs/T010/07-build.stderr.log`
- `evidence/test-logs/T010/07-build.stdout.log`
- `evidence/test-logs/T010/08-run-simulator-TR-ALL.stderr.log`
- `evidence/test-logs/T010/08-run-simulator-TR-ALL.stdout.log`
- `evidence/test-logs/T010/09-run-defective-TR-ALL.stderr.log`
- `evidence/test-logs/T010/09-run-defective-TR-ALL.stdout.log`
- `evidence/test-logs/T010/10-run-defective-TR-15.stderr.log`
- `evidence/test-logs/T010/10-run-defective-TR-15.stdout.log`
- `evidence/test-logs/T010/11-run-gemini-TR-20.stderr.log`
- `evidence/test-logs/T010/11-run-gemini-TR-20.stdout.log`
- `evidence/test-logs/T010/exit-codes.txt`
- `src/adapters/simulator/index.ts`
- `tests/adapters/simulator.test.ts`

## Output commit a00207e (13 files)

- `PROGRESS.md`
- `handoffs/T010/commands.txt`
- `handoffs/T010/exit-codes.txt`
- `handoffs/T010/handoff.md`
- `handoffs/T010/input-commit.txt`
- `handoffs/T010/stderr.log`
- `handoffs/T010/stdout.log`
- `handoffs/T010/task-card.md`
- `handoffs/T010/test-summary.json`
- `release/RELEASE_NOTES.md`
- `release/SHA256SUMS`
- `release/manifest.json`
- `release/source.zip`

#!/usr/bin/env bash
# P038 T008 cleanup test — two paths (failure end, then normal end).
# Verifies after `clean --run latest`: the run directory is gone AND
# `.tokenroute/tmp/` is empty; then re-runs TR-ALL to prove cleanup
# does not break the next run. Prints only run ids / counts / paths.
set -u
cd "$(dirname "$0")/../../.." || exit 2
LOG="evidence/test-logs/T008/11-cleanup.log"
: > "$LOG"
{
echo "=== T008 cleanup test ==="
echo "worktree: $(pwd)"
echo "started: $(date -u +%FT%TZ)"

tmp_state() {
  if [ ! -d .tokenroute/tmp ]; then echo "tmp dir: ABSENT (treated as empty)"; return 0; fi
  local n
  n=$(find .tokenroute/tmp -mindepth 1 | wc -l)
  echo "tmp dir: .tokenroute/tmp entries=$n"
  if [ "$n" -gt 0 ]; then find .tokenroute/tmp -mindepth 1 -print; fi
}

latest_run() {
  if [ -f .tokenroute/runs/latest.txt ]; then cat .tokenroute/runs/latest.txt; else echo "(no latest.txt)"; fi
}

# ---- Path B first: latest run is the defective TR-20 run (exit 1) ----
echo ""
echo "--- Path B: failure end (defective TR-20, exit 1) ---"
run_b=$(latest_run)
echo "latest run before clean: $run_b"
tmp_state
echo "run dir exists before clean: $([ -d ".tokenroute/runs/$run_b" ] && echo yes || echo no)"
npm run tokenroute -- clean --run latest
echo "clean exit: $?"
echo "run dir exists after clean: $([ -d ".tokenroute/runs/$run_b" ] && echo YES-STILL-THERE || echo no)"
tmp_state
echo "latest.txt after clean: $([ -f .tokenroute/runs/latest.txt ] && cat .tokenroute/runs/latest.txt || echo '(absent)')"

# ---- Path A: normal end — fresh fixed TR-ALL run, then clean ----
echo ""
echo "--- Path A: normal end (fixed TR-ALL, exit 0) ---"
npm run tokenroute -- run --adapter simulator --suite TR-ALL --format json
echo "TR-ALL run exit: $?"
run_a=$(latest_run)
echo "latest run before clean: $run_a"
tmp_state
echo "run dir exists before clean: $([ -d ".tokenroute/runs/$run_a" ] && echo yes || echo no)"
npm run tokenroute -- clean --run latest
echo "clean exit: $?"
echo "run dir exists after clean: $([ -d ".tokenroute/runs/$run_a" ] && echo YES-STILL-THERE || echo no)"
tmp_state
echo "latest.txt after clean: $([ -f .tokenroute/runs/latest.txt ] && cat .tokenroute/runs/latest.txt || echo '(absent)')"

# ---- Re-run after cleanup proves the next run still works ----
echo ""
echo "--- Re-run TR-ALL after both cleans ---"
npm run tokenroute -- run --adapter simulator --suite TR-ALL --format json
echo "re-run TR-ALL exit: $?"
echo "latest run after re-run: $(latest_run)"
tmp_state
echo "finished: $(date -u +%FT%TZ)"
} 2>&1 | tee "$LOG"

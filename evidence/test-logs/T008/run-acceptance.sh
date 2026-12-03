#!/usr/bin/env bash
# P038 T008 acceptance runner — runs the 7 plan §5 T008 commands in
# order, one log file per command, exit codes recorded per command.
# Never prints token values: the commands themselves print only
# counts, fingerprints and match booleans.
set -u
cd "$(dirname "$0")/../../.." || exit 2
LOGDIR="evidence/test-logs/T008"
mkdir -p "$LOGDIR"
: > "$LOGDIR/exit-codes.txt"

run_one() {
  local name="$1"; shift
  echo "=== $name: $* ==="
  "$@" > "$LOGDIR/$name.log" 2>&1
  local code=$?
  echo "$name $code" >> "$LOGDIR/exit-codes.txt"
  echo "--- $name exit $code (log: $LOGDIR/$name.log) ---"
  return 0
}

run_one 01-typecheck npm run typecheck
run_one 02-test npm test
run_one 03-test-integration npm run test:integration
run_one 04-test-e2e npm run test:e2e
run_one 05-verify-offline npm run verify:offline
run_one 06-verify-privacy npm run verify:privacy
run_one 07-build npm run build

echo "=== exit codes ==="
cat "$LOGDIR/exit-codes.txt"

#!/bin/bash
# Reviewer live probe (adapted from builder's clean-exit-probe.sh):
# real CLI `clean --run latest` against a bind-mounted leftover marked
# profile, in the REVIEW worktree. Usage: review-clean-probe.sh <label>
# Prints CLEAN_EXIT=<n> on stdout; exits 0 when the probe ran.
set -u
WT="/home/hatch/workspace/projects/P038-tokenroute-review-clean-exit"
LABEL="${1:-review}"
CWD="$(mktemp -d /tmp/tokenroute-review-clean-probe-XXXXXX)"
trap 'umount "$CWD/.tokenroute/tmp/tr-profile-probe" 2>/dev/null; rm -rf "$CWD" /tmp/tokenroute-review-mountsrc-'"$LABEL"'; mount | grep -c tokenroute || true' EXIT
echo "== [$LABEL] cwd=$CWD"
cd "$CWD" || exit 1
node "$WT/node_modules/tsx/dist/cli.mjs" "$WT/src/cli/index.ts" run --adapter simulator --suite TR-01 >/tmp/review-clean-probe-run.log 2>&1
echo "run exit=$? (expect 0)"
PROFILE="$CWD/.tokenroute/tmp/tr-profile-probe"
mkdir -p "$PROFILE"
printf '{"createdBy":"tokenroute","createdAt":"2026-12-03T00:00:00.000Z"}' > "$PROFILE/.tokenroute-managed.json"
printf '{"server":"A","token":"fake-token-for-probe"}' > "$PROFILE/credential.json"
SRC="/tmp/tokenroute-review-mountsrc-$LABEL"
mkdir -p "$SRC"
printf '{"createdBy":"tokenroute","createdAt":"2026-12-03T00:00:00.000Z"}' > "$SRC/.tokenroute-managed.json"
mount --bind "$SRC" "$PROFILE" || { echo "MOUNT FAILED"; exit 1; }
echo "mount applied: $(mount | grep -c "tr-profile-probe" || true) match(es)"
node "$WT/node_modules/tsx/dist/cli.mjs" "$WT/src/cli/index.ts" clean --run latest >/tmp/review-clean-probe-clean.log 2>&1
CLEAN_EXIT=$?
echo "CLEAN_EXIT=$CLEAN_EXIT"
echo "--- clean output:"; cat /tmp/review-clean-probe-clean.log
umount "$PROFILE" || echo "UMOUNT FAILED"
echo "after unmount: profile dir exists: $(test -d "$PROFILE" && echo yes || echo no)"
echo "after unmount: credential.json exists: $(test -f "$PROFILE/credential.json" && echo yes || echo no)"
echo "after unmount: marker exists: $(test -f "$PROFILE/.tokenroute-managed.json" && echo yes || echo no)"
echo "run dir remaining: $(ls -d "$CWD"/.tokenroute/runs/run-* 2>/dev/null | wc -l)"
echo "--- control: fresh run + clean with no mount (expect 0)"
node "$WT/node_modules/tsx/dist/cli.mjs" "$WT/src/cli/index.ts" run --adapter simulator --suite TR-01 >/tmp/review-clean-probe-run2.log 2>&1
echo "run2 exit=$? (expect 0)"
node "$WT/node_modules/tsx/dist/cli.mjs" "$WT/src/cli/index.ts" clean --run latest >/tmp/review-clean-probe-clean2.log 2>&1
echo "CONTROL_CLEAN_EXIT=$?"
cat /tmp/review-clean-probe-clean2.log

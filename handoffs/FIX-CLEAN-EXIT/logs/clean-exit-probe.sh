#!/bin/bash
# Live probe: real CLI `clean --run latest` against a bind-mounted
# leftover marked profile. Usage: clean-exit-probe.sh <label>
# Exits 0 when the probe ran (regardless of the CLI's exit code);
# prints the CLI exit code on stdout as "CLEAN_EXIT=<n>".
set -u
WT="/home/hatch/workspace/projects/P038-tokenroute-fix-clean-exit"
LABEL="${1:-probe}"
CWD="$(mktemp -d /tmp/tokenroute-clean-probe-XXXXXX)"
trap 'umount "$CWD/.tokenroute/tmp/tr-profile-probe" 2>/dev/null; rm -rf "$CWD" /tmp/tokenroute-clean-mountsrc-'"$LABEL"'; mount | grep -c tokenroute || true' EXIT
echo "== [$LABEL] cwd=$CWD"
cd "$CWD" || exit 1
node "$WT/node_modules/tsx/dist/cli.mjs" "$WT/src/cli/index.ts" run --adapter simulator --suite TR-01 >/tmp/clean-probe-run.log 2>&1
echo "run exit=$? (expect 0)"
# Leftover marked profile with a credential, as a crashed run would leave.
PROFILE="$CWD/.tokenroute/tmp/tr-profile-probe"
mkdir -p "$PROFILE"
printf '{"createdBy":"tokenroute","createdAt":"2026-12-03T00:00:00.000Z"}' > "$PROFILE/.tokenroute-managed.json"
printf '{"server":"A","token":"fake-token-for-probe"}' > "$PROFILE/credential.json"
# Mount source: empty dir carrying the marker (else the sweep skips it).
SRC="/tmp/tokenroute-clean-mountsrc-$LABEL"
mkdir -p "$SRC"
printf '{"createdBy":"tokenroute","createdAt":"2026-12-03T00:00:00.000Z"}' > "$SRC/.tokenroute-managed.json"
mount --bind "$SRC" "$PROFILE" || { echo "MOUNT FAILED"; exit 1; }
echo "mount applied: $(mount | grep -c "tr-profile-probe" || true) match(es)"
node "$WT/node_modules/tsx/dist/cli.mjs" "$WT/src/cli/index.ts" clean --run latest >/tmp/clean-probe-clean.log 2>&1
CLEAN_EXIT=$?
echo "CLEAN_EXIT=$CLEAN_EXIT"
echo "--- clean stdout:"; cat /tmp/clean-probe-clean.log
umount "$PROFILE" || echo "UMOUNT FAILED"
echo "after unmount: profile dir exists: $(test -d "$PROFILE" && echo yes || echo no)"
echo "after unmount: credential.json exists: $(test -f "$PROFILE/credential.json" && echo yes || echo no)"
echo "after unmount: marker exists: $(test -f "$PROFILE/.tokenroute-managed.json" && echo yes || echo no)"
echo "run dir gone: $(ls -d "$CWD"/.tokenroute/runs/run-* 2>/dev/null | wc -l) remaining"

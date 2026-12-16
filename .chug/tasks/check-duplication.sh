#!/bin/sh
set -eu
export LC_ALL=C

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "check-duplication: LINTER ERROR — not a git checkout" >&2
	exit 2
fi
cd "$root" || exit 2

if [ ! -x ./node_modules/.bin/jscpd ]; then
	echo "check-duplication: LINTER ERROR — no local jscpd. Install with \`npm ci\`."
	exit 2
fi
RUN="./node_modules/.bin/jscpd"

out="$(mktemp)"
trap 'rm -f "$out"' EXIT

set +e
$RUN --min-lines 10 --min-tokens 80 --threshold 0 --reporters console . > "$out" 2>&1
rc=$?
set -e

if ! grep -qE "Found [0-9]+ clones|No duplicates found" "$out"; then
	echo "check-duplication: LINTER ERROR — jscpd produced no verdict (rc=$rc):"
	sed 's/^/    /' "$out"
	exit 2
fi

if [ "$rc" -ne 0 ]; then
	sed 's/^/    /' "$out"
	echo "check-duplication: clones found. Extract the shared part, or mark the"
	echo "    region with \`jscpd:ignore-start\` AND a reason on that line."
	exit 1
fi

scanned="$(awk '{ gsub(/\033\[[0-9;]*m/, "") }
/Total:/ { sub(/^[^0-9]*/, ""); sub(/[^0-9].*$/, ""); print; exit }' "$out")"
if [ -z "$scanned" ] || [ "$scanned" -eq 0 ]; then
	echo "check-duplication: LINTER ERROR — the scan measured nothing; check"
	echo "    \`.jscpd.json\`'s ignorePattern and that the corpus is where it looked:"
	sed 's/^/    /' "$out"
	exit 2
fi
echo "check-duplication: no clones ($scanned files)"

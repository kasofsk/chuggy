#!/bin/sh
set -eu
export LC_ALL=C

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "check-boundaries: LINTER ERROR — not a git checkout" >&2
	exit 2
fi
cd "$root" || exit 2

if [ ! -f .dependency-cruiser.cjs ]; then
	echo "check-boundaries: LINTER ERROR — no .dependency-cruiser.cjs; there are no rules to apply"
	exit 2
fi

if [ -x ./node_modules/.bin/depcruise ]; then
	DEPCRUISE=./node_modules/.bin/depcruise
elif command -v depcruise >/dev/null 2>&1; then
	DEPCRUISE=depcruise
else
	echo "check-boundaries: LINTER ERROR — no depcruise found. Install with \`npm ci\`."
	exit 2
fi

sources="$(git ls-files 'src/*.ts' 'src/**/*.ts' 2>/dev/null || true)"
if [ -z "$sources" ]; then
	echo "check-boundaries: LINTER ERROR — no tracked src/*.ts; the graph would be empty"
	exit 2
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

set +e
roots="src test"
for optional in ui scripts; do
	[ -d "$optional" ] && roots="$roots $optional"
done
"$DEPCRUISE" --config .dependency-cruiser.cjs --output-type err $roots >"$work/out" 2>"$work/err"
rc=$?
set -e

if [ "$rc" -ne 0 ] && [ ! -s "$work/out" ]; then
	echo "check-boundaries: LINTER ERROR — depcruise could not complete (rc=$rc)"
	sed 's/^/    /' "$work/err"
	exit 2
fi

if [ "$rc" -ne 0 ]; then
	cat "$work/out"
	echo "check-boundaries: the module graph violates a rule above"
	exit 1
fi

cruised="$(awk '{ gsub(/\033\[[0-9;]*m/, "") }
/ modules,/ {
	if (match($0, /[0-9]+ modules/)) {
		token = substr($0, RSTART, RLENGTH)
		sub(/ modules/, "", token)
		print token
		exit
	}
}' "$work/out")"
echo "check-boundaries: graph clean across ${cruised:-?} module(s)"

#!/bin/sh
set -eu
export LC_ALL=C

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "check-conformance: LINTER ERROR — not a git checkout" >&2
	exit 2
fi
cd "$root" || exit 2

unset FORCE_COLOR
export NO_COLOR=1

GOLDEN_DIR="${CHUG_GOLDEN_DIR:-test/golden}"

if ! command -v node >/dev/null 2>&1; then
	echo "check-conformance: LINTER ERROR — no node, so nothing can replay"
	exit 2
fi

if [ ! -d "$GOLDEN_DIR" ]; then
	echo "check-conformance: LINTER ERROR — no $GOLDEN_DIR; there is no corpus to replay"
	exit 2
fi

if [ ! -f "$GOLDEN_DIR/manifest.json" ]; then
	echo "check-conformance: LINTER ERROR — no $GOLDEN_DIR/manifest.json; the corpus says nothing about itself"
	exit 2
fi

goldens="$(find "$GOLDEN_DIR" -maxdepth 1 -name '*.itf.json' 2>/dev/null || true)"
if [ -z "$goldens" ]; then
	echo "check-conformance: LINTER ERROR — $GOLDEN_DIR holds no golden; the glob matched nothing"
	exit 2
fi

suites="$(find test/conformance -maxdepth 1 -name '*.test.ts' 2>/dev/null || true)"
if [ -z "$suites" ]; then
	echo "check-conformance: LINTER ERROR — no test/conformance suite; there is no replay to run"
	exit 2
fi

counted="$(node -e '
const rows = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).goldens
process.stdout.write(rows.length + " " + rows.reduce((n, r) => n + r.steps, 0))
' "$GOLDEN_DIR/manifest.json" 2>/dev/null || true)"
if [ -z "$counted" ]; then
	echo "check-conformance: LINTER ERROR — $GOLDEN_DIR/manifest.json could not be read"
	exit 2
fi
rows_counted="${counted%% *}"
steps_counted="${counted##* }"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

set -f
IFS='
'
set -- $suites
unset IFS
set +f

set +e
CHUG_GOLDEN_DIR="$GOLDEN_DIR" node --test --test-reporter=dot "$@" >"$work/out" 2>&1
rc=$?
set -e

if [ "$rc" -ne 0 ]; then
	sed 's/^/    /' "$work/out"
	echo "check-conformance: the replay reported the finding(s) above (rc=$rc)"
	echo "check-conformance: rerun with: CHUG_GOLDEN_DIR=$GOLDEN_DIR node --test test/conformance/*.test.ts"
	exit 1
fi

echo "check-conformance: $rows_counted golden(s), $steps_counted step(s) replayed clean, records, states and bundle"

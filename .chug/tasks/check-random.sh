#!/bin/sh
set -eu
export LC_ALL=C

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "check-random: LINTER ERROR — not a git checkout" >&2
	exit 2
fi
cd "$root" || exit 2

unset FORCE_COLOR
export NO_COLOR=1

if ! command -v node >/dev/null 2>&1; then
	echo "check-random: LINTER ERROR — no node, so nothing can walk"
	exit 2
fi

suites="$(find test/random -maxdepth 1 -name '*.test.ts' 2>/dev/null | sort || true)"
if [ -z "$suites" ]; then
	echo "check-random: LINTER ERROR — no test/random suite; the glob matched nothing"
	exit 2
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

set -f
IFS='
'
set -- $suites
unset IFS
set +f

cap_secs="${CHUG_RANDOM_TIMEOUT_SECS:-300}"
case "$cap_secs" in
*[!0-9]*)
	echo "check-random: LINTER ERROR — CHUG_RANDOM_TIMEOUT_SECS=$cap_secs is not a count of seconds, so no cap can be applied"
	exit 2
	;;
esac
if [ "$cap_secs" -lt 1 ]; then
	echo "check-random: LINTER ERROR — CHUG_RANDOM_TIMEOUT_SECS=$cap_secs turns the cap off, and an uncapped walk is not a verdict"
	exit 2
fi

timeout_cmd=""
if timeout 5 true >/dev/null 2>&1; then
	timeout_cmd="timeout"
elif gtimeout 5 true >/dev/null 2>&1; then
	timeout_cmd="gtimeout"
else
	echo "check-random: WARNING — no working \`timeout\` or \`gtimeout\`, so the walk"
	echo "check-random:           runs UNCAPPED. Install coreutils for the cap."
fi

set +e
if [ -n "$timeout_cmd" ]; then
	CHUG_WALK_SAMPLES="${CHUG_WALK_SAMPLES:-2000}" \
		CHUG_WALK_TALLY="$work/tally" \
		"$timeout_cmd" "$cap_secs" node --test --test-reporter=spec --test-reporter-destination=stdout \
		--test-reporter=tap --test-reporter-destination="$work/tap" \
		"$@" >"$work/out" 2>&1
else
	CHUG_WALK_SAMPLES="${CHUG_WALK_SAMPLES:-2000}" \
		CHUG_WALK_TALLY="$work/tally" \
		node --test --test-reporter=spec --test-reporter-destination=stdout \
		--test-reporter=tap --test-reporter-destination="$work/tap" \
		"$@" >"$work/out" 2>&1
fi
rc=$?
set -e

if [ -n "$timeout_cmd" ]; then
	case "$rc" in
	124)
		sed 's/^/    /' "$work/out"
		echo "check-random: LINTER ERROR — the walk did not finish inside ${cap_secs}s and was killed"
		echo "check-random: a walk that outruns its cap is not a verdict. Run this gate alone;"
		echo "check-random: if the sweep is honestly that long, lower CHUG_WALK_SAMPLES or raise"
		echo "check-random: CHUG_RANDOM_TIMEOUT_SECS."
		exit 2
		;;
	125 | 126 | 127)
		sed 's/^/    /' "$work/out"
		echo "check-random: LINTER ERROR — \`$timeout_cmd\` could not apply the cap CHUG_RANDOM_TIMEOUT_SECS=$cap_secs (rc=$rc)"
		echo "check-random: the walk never ran, so there is nothing here to call a finding."
		exit 2
		;;
	esac
fi

signals="$(sed -n "s/^ *signal: '\(SIG[A-Z0-9]*\)'\$/\1/p" "$work/tap" 2>/dev/null | sort -u | tr '\n' ' ' || true)"
if [ "$rc" -ne 0 ] && [ -n "$signals" ]; then
	sed 's/^/    /' "$work/out"
	echo "check-random: LINTER ERROR — a walk process was killed by ${signals% } under node $(node --version),"
	echo "check-random: so this run reached no verdict: it is not a pass, and the output above is"
	echo "check-random: what it printed before it died."
	exit 2
fi

if [ "$rc" -ne 0 ]; then
	sed 's/^/    /' "$work/out"
	echo "check-random: the walk reported the finding(s) above (rc=$rc)"
	echo "check-random: a failure names its seed and instance; rerun that one run with"
	echo "check-random:   CHUG_WALK_SEED=... CHUG_WALK_INSTANCE=... node --test test/random/walk.test.ts"
	exit 1
fi

counted="$(node -e '
const tally = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))
process.stdout.write(tally.instances + " " + tally.runs + " " + tally.steps)
' "$work/tally" 2>/dev/null || true)"
if [ -z "$counted" ]; then
	echo "check-random: LINTER ERROR — the walk passed but wrote no tally of what it consumed"
	exit 2
fi

set -f
set -- $counted
set +f
echo "check-random: $1 instance(s), $2 run(s), $3 step(s) walked clean against the bundle and the completion accumulator"

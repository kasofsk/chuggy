#!/bin/sh
set -eu
export LC_ALL=C

here="$(cd "$(dirname "$0")" && pwd)"

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "check-source: LINTER ERROR — not a git checkout" >&2
	exit 2
fi
cd "$root" || exit 2

mode="${1:-all}"
[ "$#" -eq 0 ] || shift
case "$mode" in
--static) run_static=1; run_unit=0 ;;
--unit) run_static=0; run_unit=1 ;;
--unit-outcome) run_static=0; run_unit=0 ;;
all) run_static=1; run_unit=1 ;;
*) echo "check-source: LINTER ERROR — expected --static, --unit or --unit-outcome"; exit 2 ;;
esac
if [ "$#" -gt 0 ] && [ "$mode" != --unit ] && [ "$mode" != --unit-outcome ]; then
	echo "check-source: LINTER ERROR — only --unit and --unit-outcome take suites"
	exit 2
fi

if [ "$mode" = --unit-outcome ]; then
	results="${CHUG_UNIT_RESULTS:-}"
	if [ "$#" -eq 0 ] || [ -z "$results" ]; then
		echo "check-source: LINTER ERROR — --unit-outcome takes suites, and CHUG_UNIT_RESULTS naming where they ran"
		exit 2
	fi
	passed=0
	failed=0
	unrun=0
	for suite do
		case "$(cat "$results/$suite.outcome" 2>/dev/null || true)" in
		pass) passed=$((passed + 1)) ;;
		fail) failed=$((failed + 1)) ;;
		*)
			echo "check-source: $suite did not run"
			unrun=$((unrun + 1))
			continue
			;;
		esac
		cat "$results/$suite.log" 2>/dev/null || true
	done
	echo "check-source: unit $passed suite(s) passed, $failed failed, $unrun did not run"
	[ "$unrun" -eq 0 ] || exit 2
	[ "$failed" -eq 0 ] || exit 1
	exit 0
fi

sources="$(git ls-files 'src/*.ts' 'src/**/*.ts' 'test/*.ts' 'test/**/*.ts' 2>/dev/null || true)"
if [ -z "$sources" ]; then
	echo "check-source: LINTER ERROR — no tracked TypeScript; the glob matched nothing"
	exit 2
fi

if [ "$run_static" -eq 1 ]; then
	for tool in tsc eslint prettier; do
		if [ ! -x "./node_modules/.bin/$tool" ]; then
			echo "check-source: LINTER ERROR — no local $tool. Install with \`npm ci\`."
			exit 2
		fi
	done
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
failed=0
ran=0

stage() {
	label="$1"
	shift
	printf '%s: ' "$label"
	set +e
	"$@" >"$work/out" 2>&1
	rc=$?
	set -e
	ran=$((ran + 1))
	if [ "$rc" -eq 0 ]; then
		echo "clean"
	else
		echo "FAILED"
		sed 's/^/    /' "$work/out"
		failed=$((failed + 1))
	fi
}

residue() {
	found="$(git ls-files 'src/*' 'src/**' 'test/*' 'test/**' 2>/dev/null |
		grep -E '(\.orig|\.rej|\.bak|~)$' || true)"
	[ -z "$found" ] && return 0
	printf '%s\n' "$found" | sed 's/^/tracked merge residue: /'
	return 1
}

heap() {
	NODE_OPTIONS="${NODE_OPTIONS:-} --max-old-space-size=4096" "$@"
}

lint() {
	for config in ui/*/eslint.config.js; do
		[ -f "$config" ] || continue
		set -- "$@" --ignore-pattern "${config%/eslint.config.js}/**"
	done
	heap env CHUG_SAFEQL_DATABASE_URL= ./node_modules/.bin/eslint "$@" .
}

if [ "$run_static" -eq 1 ]; then
	stage "  residue  " residue
	stage "  typecheck" heap ./node_modules/.bin/tsc --noEmit
	stage "  browser  " heap ./node_modules/.bin/tsc --noEmit -p tsconfig.contract.json
	stage "  lint     " lint
	stage "  format   " ./node_modules/.bin/prettier --check --log-level warn .
fi

if [ "$run_unit" -eq 1 ]; then
	. "$here/_unit-suites.sh"
	unit_listed=0
	unit_suites_list || unit_listed=$?
	if [ "$unit_listed" -ne 0 ]; then
		echo "check-source: LINTER ERROR — no tracked suite; the suite glob matched nothing"
		exit 2
	fi
	if [ -z "$unit_suites" ]; then
		echo "check-source: LINTER ERROR — every tracked suite belongs to another gate; this stage would run nothing"
		exit 2
	fi
	unit_count="$(printf '%s\n' "$unit_suites" | grep -c '' || true)"
	owned_count="$(printf '%s\n' "$unit_owned" | grep -c . || true)"
	unit_named=""
	for suite do
		if ! printf '%s\n' "$unit_suites" | grep -qxF -- "$suite"; then
			echo "check-source: LINTER ERROR — $suite is not one of the unit suites"
			exit 2
		fi
		unit_named="$unit_named$suite
"
	done
	[ -z "$unit_named" ] || unit_suites="$(printf '%s' "$unit_named" | sort -u)"

	. "$here/_test-timeout.sh"
	test_timeout_read "check-source"

	kernel="$(uname -s)"
	linux_suites=""
	if [ "$kernel" != Linux ]; then
		linux_suites="$(printf '%s\n' "$unit_suites" | grep -E '\.linux\.test\.ts$' || true)"
	fi
	host_suites="$(printf '%s\n' "$unit_suites" | grep -Ev '\.linux\.test\.ts$' || true)"
	[ "$kernel" != Linux ] || host_suites="$unit_suites"

	if [ -n "$linux_suites" ]; then
		linux_image="$(sed -n 's/^FROM \(node:[^ ]*\) AS base$/\1/p' images/worker/Dockerfile 2>/dev/null || true)"
		if [ -z "$linux_image" ]; then
			echo "check-source: LINTER ERROR — images/worker/Dockerfile pins no node base, so the Linux suites have no image to run in"
			exit 2
		fi
		if ! command -v docker >/dev/null 2>&1 || ! docker info >/dev/null 2>&1; then
			echo "check-source: LINTER ERROR — the Linux suites need a running docker on $kernel, and there is none"
			exit 2
		fi
		if ! docker image inspect "$linux_image" >/dev/null 2>&1 &&
			! docker pull -q "$linux_image" >/dev/null 2>&1; then
			echo "check-source: LINTER ERROR — $linux_image is neither held nor to be pulled, so the Linux suites have no image to run in"
			exit 2
		fi
		if ! docker run --rm -v "$root:$root:ro" "$linux_image" \
			test -r "$root/package.json" -a -d "$root/node_modules" >/dev/null 2>&1; then
			echo "check-source: LINTER ERROR — docker does not see $root and its node_modules at their own path, so the Linux suites cannot be read there"
			exit 2
		fi
	fi

	results="${CHUG_UNIT_RESULTS:-}"
	reporter="$here/../../scripts/unit-outcomes.ts"
	if [ -n "$results" ]; then
		if ! mkdir -p "$results" 2>/dev/null; then
			echo "check-source: LINTER ERROR — CHUG_UNIT_RESULTS=$results is no directory that can be made"
			exit 2
		fi
		results="$(cd "$results" && pwd)"
		CHUG_UNIT_RESULTS="$results"
		export CHUG_UNIT_RESULTS
	fi

	set -f
	IFS='
'
	if [ -n "$host_suites" ]; then
		set -- $host_suites
		unset IFS
		stage "  unit     " node --test --test-reporter=dot --test-reporter-destination=stdout \
			${results:+"--test-reporter=$reporter"} ${results:+"--test-reporter-destination=$results/outcomes"} \
			--test-timeout="$test_timeout_ms" --test-force-exit "$@"
	fi
	if [ -n "$linux_suites" ]; then
		IFS='
'
		set -- $linux_suites
		unset IFS
		stage "  linux    " docker run --rm --init -v "$root:$root:ro" ${results:+-v} ${results:+"$results:$results"} \
			-w "$root" -e CHUG_UNIT_RESULTS="$results" "$linux_image" \
			node --test --test-reporter=dot --test-reporter-destination=stdout \
			${results:+"--test-reporter=$reporter"} ${results:+"--test-reporter-destination=$results/outcomes"} \
			--test-timeout="$test_timeout_ms" --test-force-exit "$@"
	fi
	unset IFS
	set +f

	linux_note=""
	if [ -n "$linux_suites" ]; then
		linux_note=", $(printf '%s\n' "$linux_suites" | grep -c '') of them in $linux_image"
	fi
	ran_count="$(printf '%s\n' "$unit_suites" | grep -c '')"
	of_note=""
	[ "$ran_count" -eq "$unit_count" ] || of_note=" of $unit_count"
	echo "check-source: unit ran $ran_count$of_note suite(s)$linux_note; $owned_count left to check-conformance, check-random, check-postgres, check-keto, check-spicedb and check-console"
fi

echo "check-source: $failed stage(s) failed, $ran run"
[ "$failed" -eq 0 ]

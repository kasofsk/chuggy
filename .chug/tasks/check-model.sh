#!/bin/sh
set -eu
export LC_ALL=C

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "check-model: LINTER ERROR — not a git checkout" >&2
	exit 2
fi
cd "$root" || exit 2

unset FORCE_COLOR
export NO_COLOR=1

QUINT_VERSION="0.33.1"

if [ -x ./node_modules/.bin/quint ]; then
	QUINT=./node_modules/.bin/quint
elif command -v quint >/dev/null 2>&1; then
	QUINT=quint
else
	echo "check-model: LINTER ERROR — no quint found. Install with \`npm ci\`."
	exit 2
fi

have="$("$QUINT" --version 2>/dev/null || true)"
if [ "$have" != "$QUINT_VERSION" ]; then
	echo "check-model: LINTER ERROR — quint $have, expected $QUINT_VERSION."
	echo "check-model: a different release can change what typechecks; not guessing."
	exit 2
fi

modules="$(git ls-files 'model/*.qnt' 'model/mc/*.qnt' 'model/tests/*.qnt' || true)"
if [ -z "$modules" ]; then
	echo "check-model: LINTER ERROR — no model modules found; the glob matched nothing"
	exit 2
fi

seed=""
if [ -n "${TRACK_RECORD_KEY:-}" ]; then
	if ! printf '%s\n' "$TRACK_RECORD_KEY" | grep -Eqx '[0-9a-f]{16,}'; then
		echo "check-model: LINTER ERROR — TRACK_RECORD_KEY is not a key, so it cannot seed the randomized runs"
		exit 2
	fi
	seed="0x$(printf '%.16s' "$TRACK_RECORD_KEY")"
fi
samples=200

failed=0
errored=0
tests=0

verdict() {
	if printf '%s\n' "$3" | grep -Eq "$4"; then
		echo "ERROR $5"
		failed=$((failed + 1))
	else
		echo "check-model: LINTER ERROR — $1 could not run (exit $2)"
		errored=$((errored + 1))
	fi
	printf '%s\n' "$3" | sed 's/^/    /'
}

unread='^error: (parsing|typechecking) failed$'
staged_verdict() {
	if printf '%s\n' "$3" | grep -Eq "$unread"; then
		verdict "$1" "$2" "$3" "$unread" "$1 does not typecheck"
	else
		verdict "$@"
	fi
}
unit_suites='model/tests/chuggy_test.qnt
model/tests/capacity_test.qnt
model/tests/runner_test.qnt
model/tests/execution_requirement_test.qnt
model/tests/stacking_test.qnt'
package_suite=node_modules/@kasofsk/chug-ticket-domain/model/ticket-domain/ticket_tests.qnt
witness_suite=model/tests/chuggy_witness_test.qnt
refinement_suite=model/tests/chuggy_refinement_test.qnt
ticket_instance=model/mc/mc_chuggy.qnt
runner_instance=model/mc/mc_runner.qnt
stacking_instance=model/mc/mc_stacking.qnt
staged="$unit_suites
$package_suite
$witness_suite
$refinement_suite
$ticket_instance
$runner_instance
$stacking_instance"

jobs=4
if ! work="$(mktemp -d)"; then
	echo "check-model: LINTER ERROR — no temporary directory to hold the calls' output"
	exit 2
fi
trap 'rm -rf "$work"' EXIT
walk=queue
calls=0
fetching=""

children() {
	ps -A -o pid= -o ppid= | awk -v parents=" $* " 'index(parents, " " $2 " ") { print $1 }'
}

stop() {
	trap '' INT TERM HUP
	if [ -n "$fetching" ]; then
		echo "check-model: LINTER ERROR — interrupted while quint may be fetching its evaluator; waiting for that call to end"
	else
		echo "check-model: LINTER ERROR — interrupted before the calls completed"
		kill -TERM $(children "$$") 2>/dev/null || :
	fi
	wait
	exit 2
}
trap stop INT TERM HUP

quint_call() {
	calls=$((calls + 1))
	if [ "$walk" = queue ]; then
		printf '%s\n' "$@" > "$work/$calls.args"
		return 1
	fi
	if [ ! -s "$work/$calls.rc" ]; then
		echo "check-model: LINTER ERROR — quint $* never finished"
		errored=$((errored + 1))
		return 1
	fi
	rc="$(cat "$work/$calls.rc")"
	out="$(cat "$work/$calls.out")"
	return 0
}

running() {
	ps -A -o pid= -o stat= | awk -v pids=" $* " 'index(pids, " " $1 " ") && $2 !~ /^Z/ { print $1 }'
}

generations=8
looks=100
kill_tree() {
	stopped=""
	generation="$1"
	walked=0
	while [ -n "$generation" ] && [ "$walked" -lt "$generations" ]; do
		kill -STOP $generation 2>/dev/null || :
		stopped="$stopped $generation"
		generation="$(children $generation)"
		walked=$((walked + 1))
	done
	kill -KILL $stopped 2>/dev/null || :
	wait "$1" 2>/dev/null || :
	looked=0
	while [ -n "$(running $stopped)" ] && [ "$looked" -lt "$looks" ]; do
		sleep 0.05
		looked=$((looked + 1))
	done
}

worker() {
	self=""
	trap 'set +u; [ "$(ps -o ppid= -p "$!" 2>/dev/null | tr -d " ")" != "$self" ] || kill_tree "$!"; exit 2' TERM
	self="$(exec sh -c 'echo "$PPID"')"
	i="$1"
	last="$2"
	while [ "$i" -le "$last" ]; do
		parent="$(ps -o ppid= -p "$self" 2>/dev/null | tr -d ' ')"
		if [ "$parent" != "$$" ]; then
			if [ -n "$parent" ]; then
				rm -rf "$work"
			fi
			return 0
		fi
		set --
		while IFS= read -r arg; do
			set -- "$@" "$arg"
		done < "$work/$i.args"
		"$QUINT" "$@" > "$work/$i.out" 2>&1 &
		if wait "$!"; then
			status=0
		else
			status=$?
		fi
		{ echo "$status" > "$work/$i.rc"; } 2>/dev/null || :
		i=$((i + jobs))
	done
}

pool() {
	k="$1"
	while [ "$k" -le "$2" ] && [ "$k" -lt $(($1 + jobs)) ]; do
		worker "$k" "$2" &
		k=$((k + 1))
	done
	wait
}

say() {
	[ "$walk" = queue ] || echo "$@"
}

run_suite() {
	label="$1"
	shift
	quint_call test ${seed:+"--seed=$seed"} --max-samples="$samples" "$@" || return 0
	if [ "$rc" -ne 0 ]; then
		staged_verdict "$label" "$rc" "$out" '^ *[0-9][0-9]* failed' "$label failed"
		return 0
	fi
	passing="$(printf '%s\n' "$out" | sed -n 's/^ *\([0-9][0-9]*\) passing.*$/\1/p')"
	if [ -z "$passing" ] || [ "$passing" -eq 0 ]; then
		echo "ERROR $label selected no tests; a suite that did not run is not a pass"
		failed=$((failed + 1))
		return 0
	fi
	tests=$((tests + passing))
}

stages() {
	say "--- typecheck"
	IFS='
'
	for m in $modules; do
		if printf '%s\n' "$staged" | grep -Fqx -- "$m"; then
			continue
		fi
		quint_call typecheck "$m" || continue
		[ "$rc" -ne 0 ] || continue
		verdict "$m" "$rc" "$out" '^error' "$m: does not typecheck"
	done
	unset IFS

	say "--- unit suite"
	for u in $unit_suites; do
		run_suite "$u" "$u"
	done

	say "--- package suite"
	run_suite "$package_suite" "$package_suite"

	say "--- witnesses"
	for w in resume rework stage sparse gate dependency; do
		run_suite "witness $w" --match 'Witness$' \
			--main="chuggy_witness_${w}_test" "$witness_suite"
	done

	say "--- refinement"
	for r in unit witness hazard; do
		run_suite "refinement $r" --main="chuggy_refinement_${r}_test" \
			"$refinement_suite"
	done

	if [ -n "$seed" ]; then
		say "--- invariants (randomized, seeded $seed from TRACK_RECORD_KEY)"
	else
		say "--- invariants (randomized)"
	fi
	if quint_call run "$ticket_instance" --main=mc_chuggy ${seed:+"--seed=$seed"} \
		--invariant=allInvariants --max-samples=2000 --max-steps=40 &&
		[ "$rc" -ne 0 ]; then
		staged_verdict "ticket instance" "$rc" "$out" '\[violation\]' \
			"the ticket instance violated an invariant"
	fi
	if quint_call run "$runner_instance" --main=mc_registered_runner ${seed:+"--seed=$seed"} \
		--invariant=allInvariants --max-samples=2000 --max-steps=30 &&
		[ "$rc" -ne 0 ]; then
		staged_verdict "registered runner instance" "$rc" "$out" '\[violation\]' \
			"registered runner instance violated an invariant"
	fi
	if quint_call run "$stacking_instance" --main=mc_stacking ${seed:+"--seed=$seed"} \
		--invariant=allInvariants --max-samples=2000 --max-steps=60 &&
		[ "$rc" -ne 0 ]; then
		staged_verdict "stacking instance" "$rc" "$out" '\[violation\]' \
			"the stacking instance violated an invariant"
	fi
}

evaluator_runs() {
	quint_call test "$work/evaluator.qnt" || return 0
	if [ "$rc" -ne 0 ] || ! printf '%s\n' "$out" | grep -q '^ *1 passing'; then
		echo "check-model: LINTER ERROR — quint's evaluator did not run (exit $rc), so no suite can"
		printf '%s\n' "$out" | sed 's/^/    /'
		errored=$((errored + 1))
	fi
}
printf 'module evaluator {\n  run evaluatorTest = true\n}\n' > "$work/evaluator.qnt"
evaluator_runs
fetching=1
pool 1 1
fetching=""
walk=judge
calls=0
evaluator_runs
[ "$errored" -eq 0 ] || exit 2

walk=queue
stages
pool 2 "$calls"
walk=judge
calls=1
stages

echo "check-model: $failed failure(s), $tests test(s) run"
if [ "$errored" -ne 0 ]; then
	echo "check-model: LINTER ERROR — $errored stage(s) could not run; not a pass"
	exit 2
fi
[ "$failed" -eq 0 ]

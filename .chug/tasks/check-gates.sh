#!/bin/sh
set -eu
export LC_ALL=C

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "check-gates: LINTER ERROR — not a git checkout" >&2
	exit 2
fi
cd "$root" || exit 2

gates="$(git ls-files '.chug/tasks/*.sh' '.githooks/pre-commit' 2>/dev/null \
	| grep -v '\.test\.sh$' | grep -v '/_' || true)"

if [ -z "$gates" ]; then
	echo "check-gates: LINTER ERROR — no gate scripts found; the glob matched nothing"
	exit 2
fi

missing=0
count=0
IFS='
'
for gate in $gates; do
	count=$((count + 1))
	case "$gate" in
	.githooks/pre-commit) suite=".githooks/pre-commit.test.sh" ;;
	*.sh) suite="${gate%.sh}.test.sh" ;;
	*) suite="$gate.test.sh" ;;
	esac
	if ! git ls-files --error-unmatch "$suite" >/dev/null 2>&1; then
		echo "ERROR $gate: no sibling suite — expected $suite"
		missing=$((missing + 1))
	fi
done
unset IFS

echo "check-gates: $missing gate(s) without a suite, across $count gate(s)"
[ "$missing" -eq 0 ]

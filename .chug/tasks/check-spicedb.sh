#!/bin/sh
# The SpiceDB schema grants what its validation file asserts, and refuses every
# relationship a fixture under `src/adapters/spicedb/refused/` writes.
#
# `zed validate --fail-on-warn` runs `src/adapters/spicedb/schema.test.yaml`,
# whose assertions hold each way to a permission and a neighbour that does not
# hold it. A refusal cannot sit beside them: zed loads a file's relationships
# before any assertion, and one the schema refuses fails the whole file. So
# each refusal is a fixture of its own over the same schema, holding one
# relationship on a single `relationships:` line, and zed is required to exit 1
# naming it. A fixture zed accepts is a finding, and so is one it refuses for
# a reason that does not name its relationship.
#
# IT NEEDS NO SERVER, only `zed` on PATH, at the version the worker image pins
# as `ZED_VERSION` in `images/worker/Dockerfile`. zed exits 1 for its own
# errors as well as for a finding, so a missing input, a missing zed or a
# fixture without its one relationship is a could-not-run, checked before zed
# is asked anything. An exit zed has no use for, neither 0 nor 1, is too.
#
# Usage: .chug/tasks/check-spicedb.sh
# Exits 0 clean, 1 on a finding, 2 when it could not run. Two is not a pass.
set -eu
export LC_ALL=C

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "check-spicedb: LINTER ERROR — not a git checkout" >&2
	exit 2
fi
cd "$root" || exit 2

dir="src/adapters/spicedb"
validation="$dir/schema.test.yaml"
for input in "$dir/schema.zed" "$validation"; do
	if [ ! -f "$input" ]; then
		echo "check-spicedb: LINTER ERROR — no $input"
		exit 2
	fi
done
fixtures="$(find "$dir/refused" -maxdepth 1 -name '*.yaml' 2>/dev/null | sort || true)"
if [ -z "$fixtures" ]; then
	echo "check-spicedb: LINTER ERROR — no fixture under $dir/refused; the glob matched nothing"
	exit 2
fi

if ! command -v zed >/dev/null 2>&1; then
	version="$(sed -n 's/^ARG ZED_VERSION=//p' images/worker/Dockerfile 2>/dev/null | head -n 1)"
	echo "check-spicedb: LINTER ERROR — no zed on PATH."
	echo "check-spicedb: install zed ${version:-at the version images/worker/Dockerfile pins as ZED_VERSION}" \
		"from https://github.com/authzed/zed/releases, or run in the worker image, which ships it."
	exit 2
fi

relationships=""
while IFS= read -r fixture; do
	relationship="$(sed -n 's/^relationships: *//p' "$fixture")"
	case "$relationship" in
	"" | *"
"* | "|"* | ">"*)
		echo "check-spicedb: LINTER ERROR — $fixture holds no single relationship on a \`relationships:\` line"
		exit 2
		;;
	esac
	relationships="$relationships$fixture $relationship
"
done <<EOF
$fixtures
EOF

findings=0
out="$(mktemp)"
trap 'rm -f "$out"' EXIT

set +e
zed validate --fail-on-warn "$validation" >"$out" 2>&1
rc=$?
set -e
cat "$out"
case "$rc" in
0) ;;
1)
	echo "check-spicedb: FAILED — $validation does not validate"
	findings=$((findings + 1))
	;;
*)
	echo "check-spicedb: LINTER ERROR — zed exited $rc on $validation"
	exit 2
	;;
esac

refused=0
while IFS=' ' read -r fixture relationship; do
	[ -n "$fixture" ] || continue
	set +e
	zed validate --fail-on-warn "$fixture" >"$out" 2>&1
	rc=$?
	set -e
	case "$rc" in
	0)
		echo "check-spicedb: FAILED — the schema accepts $relationship ($fixture)"
		findings=$((findings + 1))
		;;
	1)
		if grep -qF -- "$relationship" "$out"; then
			refused=$((refused + 1))
		else
			cat "$out"
			echo "check-spicedb: FAILED — zed refused $fixture without naming $relationship"
			findings=$((findings + 1))
		fi
		;;
	*)
		cat "$out"
		echo "check-spicedb: LINTER ERROR — zed exited $rc on $fixture"
		exit 2
		;;
	esac
done <<EOF
$relationships
EOF

if [ "$findings" -gt 0 ]; then
	echo "check-spicedb: $findings finding(s)"
	exit 1
fi
echo "check-spicedb: clean — $validation validated, and the schema refused each of $refused fixture(s) under $dir/refused"

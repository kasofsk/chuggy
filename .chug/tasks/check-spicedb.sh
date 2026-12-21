#!/bin/sh
set -eu
export LC_ALL=C

here="$(cd "$(dirname "$0")" && pwd)"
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

suites="$(find test/spicedb -maxdepth 1 -name '*.test.ts' 2>/dev/null | sort || true)"
if [ -z "$suites" ]; then
	echo "check-spicedb: LINTER ERROR — no test/spicedb suite; the glob matched nothing"
	exit 2
fi
suite_count="$(printf '%s\n' "$suites" | grep -c '' || true)"

. "$here/_test-timeout.sh"
test_timeout_read "check-spicedb"

pinned="$(sed -n 's/^ARG ZED_VERSION=//p' images/worker/Dockerfile 2>/dev/null | head -n 1)"
if [ -z "$pinned" ]; then
	echo "check-spicedb: LINTER ERROR — images/worker/Dockerfile pins no ZED_VERSION"
	exit 2
fi
remedy() {
	echo "check-spicedb: install zed $pinned from https://github.com/authzed/zed/releases," \
		"or run in the worker image, which ships it."
}
if ! command -v zed >/dev/null 2>&1; then
	echo "check-spicedb: LINTER ERROR — no zed on PATH."
	remedy
	exit 2
fi
found="$(zed version --include-remote-version=false 2>/dev/null || true)"
if [ "$found" != "zed v$pinned" ]; then
	echo "check-spicedb: LINTER ERROR — zed on PATH reports '${found:-nothing}', not zed v$pinned."
	remedy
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
. "$here/_spicedb.sh"
. "$here/_keto.sh"
. "$here/_postgres.sh"
made=0
cleanup() {
	rm -f "$out"
	if [ "$made" -eq 1 ]; then
		node --experimental-strip-types "$database_helper" drop "$base_url" "$database" || true
		made=0
	fi
	postgres_drop_scratch
	spicedb_release
	keto_release
}
interrupted() {
	trap - EXIT INT TERM HUP
	cleanup
	echo "check-spicedb: LINTER ERROR — interrupted before the suites completed"
	exit 2
}
trap interrupted INT TERM HUP
trap cleanup EXIT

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
		if grep -qF -- "$relationship" "$out" && grep -qF -- "are not allowed on relation" "$out"; then
			refused=$((refused + 1))
		else
			cat "$out"
			echo "check-spicedb: FAILED — zed refused $fixture other than for $relationship's subject"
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

spicedb_acquire "check-spicedb"
keto_acquire "check-spicedb"
postgres_acquire "check-spicedb"

database="chuggy_spicedb_${run_id}"
postgres_name_check "$database"
database_helper="$root/.chug/tasks/postgres-databases.ts"

made=1
if ! node --experimental-strip-types "$database_helper" prepare "$base_url" "$database"; then
	echo "check-spicedb: LINTER ERROR — could not prepare the database"
	exit 2
fi
suite_url="$(node -e 'const u=new URL(process.argv[1]);u.pathname=`/${process.argv[2]}`;process.stdout.write(u.toString())' "$base_url" "$database")"

unset FORCE_COLOR
export NO_COLOR=1
set -f
IFS='
'
set -- $suites
unset IFS
set +f
suites_red=0
CHUG_PG_URL="$suite_url" \
	CHUG_SPICEDB_ENDPOINT="$spicedb_endpoint" \
	CHUG_SPICEDB_READONLY_ENDPOINT="$spicedb_readonly_endpoint" \
	CHUG_KETO_READ_URL="$keto_read_url" \
	CHUG_KETO_WRITE_URL="$keto_write_url" \
	node --test --test-concurrency=1 --test-reporter=dot \
	--test-timeout="$test_timeout_ms" --test-force-exit "$@" || suites_red=1
cleanup
trap - EXIT INT TERM HUP
if [ "$suites_red" -ne 0 ]; then
	echo "check-spicedb: FAILED — a suite went red against $spicedb_subject, $keto_subject and $subject"
	findings=$((findings + 1))
fi

if [ "$findings" -gt 0 ]; then
	echo "check-spicedb: $findings finding(s)"
	exit 1
fi
echo "check-spicedb: clean — $validation validated, the schema refused each of $refused fixture(s) under $dir/refused," \
	"and $suite_count suite(s) ran clean against $spicedb_subject, $keto_subject and $subject"

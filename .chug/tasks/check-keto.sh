#!/bin/sh
set -eu
export LC_ALL=C

here="$(cd "$(dirname "$0")" && pwd)"
root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "check-keto: LINTER ERROR — not a git checkout" >&2
	exit 2
fi
cd "$root" || exit 2

unset FORCE_COLOR
export NO_COLOR=1

suites="$(find test/keto -maxdepth 1 -name '*.test.ts' 2>/dev/null | sort || true)"
if [ -z "$suites" ]; then
	echo "check-keto: LINTER ERROR — no test/keto suite; the glob matched nothing"
	exit 2
fi
suite_count="$(printf '%s\n' "$suites" | grep -c '' || true)"

. "$here/_test-timeout.sh"
test_timeout_read "check-keto"
. "$here/_keto.sh"
. "$here/_postgres.sh"

made=0

cleanup() {
	if [ "$made" -eq 1 ]; then
		node --experimental-strip-types "$database_helper" drop "$base_url" "$database" || true
		made=0
	fi
	postgres_drop_scratch
	keto_release
}
interrupted() {
	trap - EXIT INT TERM HUP
	cleanup
	echo "check-keto: LINTER ERROR — interrupted before the suites completed"
	exit 2
}
trap interrupted INT TERM HUP
trap 'cleanup' EXIT

keto_acquire "check-keto"
postgres_acquire "check-keto"

database="chuggy_keto_${run_id}"
postgres_name_check "$database"
database_helper="$root/.chug/tasks/postgres-databases.ts"

made=1
if ! node --experimental-strip-types "$database_helper" prepare "$base_url" "$database"; then
	echo "check-keto: LINTER ERROR — could not prepare the database"
	exit 2
fi
suite_url="$(node -e 'const u=new URL(process.argv[1]);u.pathname=`/${process.argv[2]}`;process.stdout.write(u.toString())' "$base_url" "$database")"

rc=0
set -f
IFS='
'
set -- $suites
unset IFS
set +f

CHUG_PG_URL="$suite_url" \
	CHUG_KETO_READ_URL="$keto_read_url" \
	CHUG_KETO_WRITE_URL="$keto_write_url" \
	node --test --test-concurrency=1 --test-reporter=dot \
	--test-timeout="$test_timeout_ms" --test-force-exit "$@" || rc=1

cleanup
trap - EXIT INT TERM HUP

if [ "$rc" -ne 0 ]; then
	echo "check-keto: FAILED — a suite went red against $keto_subject and $subject"
	exit 1
fi
echo "check-keto: $suite_count suite(s) clean against $keto_subject and $subject"

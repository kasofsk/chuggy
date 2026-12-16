#!/bin/sh
set -eu
export LC_ALL=C

here="$(cd "$(dirname "$0")" && pwd)"
root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "check-postgres: LINTER ERROR — not a git checkout" >&2
	exit 2
fi
cd "$root" || exit 2

unset FORCE_COLOR
export NO_COLOR=1

suites="$(find test/postgres -maxdepth 1 -name '*.test.ts' 2>/dev/null | sort || true)"
if [ -z "$suites" ]; then
	echo "check-postgres: LINTER ERROR — no test/postgres suite; the glob matched nothing"
	exit 2
fi
suite_count="$(printf '%s\n' "$suites" | grep -c '' || true)"
workers="${CHUG_PG_WORKERS:-4}"
case "$workers" in
	''|*[!0-9]*|0)
		echo "check-postgres: LINTER ERROR — CHUG_PG_WORKERS must be from 1 through 16"
		exit 2
		;;
esac
if [ "$workers" -gt 16 ]; then
	echo "check-postgres: LINTER ERROR — CHUG_PG_WORKERS must be from 1 through 16"
	exit 2
fi
if [ "$workers" -gt "$suite_count" ]; then workers="$suite_count"; fi

. "$here/_test-timeout.sh"
test_timeout_read "check-postgres"
. "$here/_postgres.sh"
postgres_acquire "check-postgres"

run_scope="$(node -e '
const { createHash } = require("node:crypto");
let named = "";
try {
  const at = new URL(process.argv[1]);
  named = at.searchParams.get("dbname") ?? decodeURIComponent(at.pathname.replace(/^\//u, ""));
} catch {
  named = /(?:^|\s)dbname=(\S+)/u.exec(process.argv[1])?.[1] ?? "";
}
let name = named.toLowerCase().replace(/[^a-z0-9_]/gu, "_") || "postgres";
if (!/^[a-z]/u.test(name)) name = `d${name}`;
if (name.length > 32)
  name = `${name.slice(0, 23)}_${createHash("sha256").update(name).digest("hex").slice(0, 8)}`;
process.stdout.write(`${name}_${process.argv[2]}`);
' "$base_url" "$run_id")"
if [ -z "$run_scope" ]; then
	echo "check-postgres: LINTER ERROR — could not name this run's databases from the server it connects to"
	exit 2
fi
template="${run_scope}_t"
database_helper="$root/.chug/tasks/postgres-databases.ts"
work="${TMPDIR:-/tmp}/chuggy-postgres-${run_id}"
mkdir -p "$work"
pids=""
databases=""
cleaned=0

cleanup() {
	cleanup_rc=0
	if [ -n "$pids" ]; then
		for pid in $pids; do kill "$pid" 2>/dev/null || true; done
		for pid in $pids; do wait "$pid" 2>/dev/null || true; done
	fi
	if [ "$cleaned" -eq 0 ] && [ -n "$databases" ]; then
		node --experimental-strip-types "$database_helper" drop "$base_url" $databases || cleanup_rc=1
		cleaned=1
	fi
	rm -rf "$work"
	postgres_drop_scratch
	return "$cleanup_rc"
}
interrupted() {
	trap - EXIT INT TERM HUP
	cleanup || true
	echo "check-postgres: LINTER ERROR — interrupted before the workers completed"
	exit 2
}
trap interrupted INT TERM HUP
trap 'cleanup || true' EXIT

queue="$work/queue"
printf '%s\n' "$suites" | while IFS= read -r suite; do
	printf '%s %s\n' "$(wc -c <"$suite")" "$suite"
done | sort -k1,1nr -k2 | sed 's/^ *[0-9]* //' >"$queue"

names="$template"
position=1
while [ "$position" -le "$suite_count" ]; do
	names="${run_scope}_s${position} $names"
	position=$((position + 1))
done
postgres_name_check $names
databases="$names"

if ! node --experimental-strip-types "$database_helper" prepare "$base_url" "$template"; then
	echo "check-postgres: LINTER ERROR — could not prepare the template database"
	exit 2
fi

worker=1
while [ "$worker" -le "$workers" ]; do
	(
		position=0
		worker_rc=0
		while IFS= read -r suite; do
			position=$((position + 1))
			if ! (set -C && : >"$work/claimed.$position") 2>/dev/null; then continue; fi
			database="${run_scope}_s${position}"
			if ! node --experimental-strip-types "$database_helper" clone "$base_url" "$database" "$template"; then
				echo "check-postgres: LINTER ERROR — could not clone a database for $suite"
				exit 2
			fi
			suite_url="$(node -e 'const u=new URL(process.argv[1]);u.pathname=`/${process.argv[2]}`;process.stdout.write(u.toString())' "$base_url" "$database")"
			CHUG_PG_URL="$suite_url" node --test --test-concurrency=1 --test-reporter=dot \
				--test-timeout="$test_timeout_ms" --test-force-exit "$suite" || worker_rc=1
			: >"$work/ran.$position"
			node --experimental-strip-types "$database_helper" drop "$base_url" "$database" || true
		done <"$queue"
		exit "$worker_rc"
	) &
	pids="$pids $!"
	worker=$((worker + 1))
done

rc=0
for pid in $pids; do
	worker_rc=0
	wait "$pid" || worker_rc=$?
	if [ "$worker_rc" -eq 2 ]; then
		rc=2
	elif [ "$worker_rc" -ne 0 ] && [ "$rc" -eq 0 ]; then
		rc=1
	fi
done
pids=""
ran="$(find "$work" -maxdepth 1 -name 'ran.*' | grep -c '' || true)"
if ! cleanup; then
	echo "check-postgres: LINTER ERROR — could not remove the cloned databases"
	exit 2
fi
trap - EXIT INT TERM HUP

if [ "$rc" -eq 2 ]; then
	exit 2
fi
if [ "$rc" -ne 0 ]; then
	echo "check-postgres: FAILED — a worker went red against $subject"
	exit 1
fi
if [ "$ran" -ne "$suite_count" ]; then
	echo "check-postgres: LINTER ERROR — $ran of $suite_count suite(s) ran; no worker took the rest"
	exit 2
fi
echo "check-postgres: $ran suite(s) clean against $subject with $workers worker(s)"

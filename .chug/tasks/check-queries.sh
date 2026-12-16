#!/bin/sh
set -eu
export LC_ALL=C

here="$(cd "$(dirname "$0")" && pwd)"

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "check-queries: LINTER ERROR — not a git checkout" >&2
	exit 2
fi
cd "$root" || exit 2

unset FORCE_COLOR
export NO_COLOR=1

if [ ! -x ./node_modules/.bin/eslint ]; then
	echo "check-queries: LINTER ERROR — no local eslint. Install with \`npm ci\`."
	exit 2
fi

mismatch="$(node --input-type=module -e '
import { createRequire } from "node:module";
const here = createRequire(process.cwd() + "/");
let root, plugin;
try {
  root = here.resolve("typescript");
  plugin = createRequire(
    here.resolve("@ts-safeql/eslint-plugin"),
  ).resolve("typescript");
} catch {
  process.exit(0);
}
if (root !== plugin) console.log(plugin);
' 2>/dev/null)"
if [ -n "$mismatch" ]; then
	echo "check-queries: LINTER ERROR — the plugin resolves its own typescript at"
	echo "check-queries:   $mismatch"
	echo "check-queries: so every row type it infers answers for that compiler and"
	echo "check-queries: not the root's. Reconcile the versions and \`npm ci\`."
	exit 2
fi

. "$here/_postgres.sh"
postgres_acquire "check-queries"
url="$base_url"
database=""
database_helper="$root/.chug/tasks/postgres-databases.ts"

cleanup() {
	if [ -n "$database" ]; then
		node --experimental-strip-types "$database_helper" drop "$base_url" "$database" || true
	fi
	postgres_drop_scratch
}
interrupted() {
	trap - INT TERM HUP
	echo "check-queries: LINTER ERROR — interrupted before a verdict"
	exit 2
}
trap cleanup EXIT
trap interrupted INT TERM HUP

if [ -z "$scratch" ]; then
	postgres_name_check "chuggy_queries_${run_id}"
	if ! url="$(node -e '
let at;
try {
  at = new URL(process.argv[1]);
} catch {
  process.exit(1);
}
if (at.protocol === "socket:") at.searchParams.set("db", process.argv[2]);
else if (at.protocol === "postgres:" || at.protocol === "postgresql:")
  at.pathname = "/" + process.argv[2];
else process.exit(1);
process.stdout.write(at.toString());
' "$base_url" "chuggy_queries_${run_id}" 2>/dev/null)"; then
		echo "check-queries: LINTER ERROR — CHUG_PG_URL is not a URL this gate can name a database of the run's own in"
		exit 2
	fi
	database="chuggy_queries_${run_id}"
	if ! node --experimental-strip-types "$database_helper" create "$base_url" "$database"; then
		echo "check-queries: LINTER ERROR — could not create a database for this run beside the one CHUG_PG_URL names"
		exit 2
	fi
fi

if ! node --input-type=module -e '
const { postgresPool, postgresMigrate } = await import(
  "./src/adapters/postgres/pool.ts"
);
const pool = postgresPool(process.argv[1]);
try {
  await postgresMigrate(pool);
} finally {
  await pool.end();
}
' "$url"; then
	echo "check-queries: LINTER ERROR — the database did not migrate, so there is no schema to ask"
	exit 2
fi

set +e
CHUG_SAFEQL_DATABASE_URL="$url" ./node_modules/.bin/eslint src/adapters/postgres
rc=$?
set -e

if [ "$rc" -eq 0 ]; then
	echo "check-queries: src/adapters/postgres agrees with $subject"
	exit 0
fi
if [ "$rc" -eq 1 ]; then
	echo "check-queries: FAILED — a query or a row type disagrees with $subject"
	exit 1
fi
echo "check-queries: LINTER ERROR — eslint itself could not run"
exit 2

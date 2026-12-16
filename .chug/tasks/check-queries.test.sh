#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/check-queries.sh"
R="$WORK/repo"

. "$HERE/_gate-fixture.sh"

stub_pool() {
	mkdir -p "$R/src/adapters/postgres"
	cat > "$R/src/adapters/postgres/pool.ts" <<'TS'
export function postgresPool(url) {
  return { url, end: () => Promise.resolve() };
}
export function postgresMigrate(pool) {
  void pool;
  return Promise.resolve([]);
}
TS
}

stub_pool_failing() {
	mkdir -p "$R/src/adapters/postgres"
	cat > "$R/src/adapters/postgres/pool.ts" <<'TS'
export function postgresPool(url) {
  return { url, end: () => Promise.resolve() };
}
export function postgresMigrate() {
  return Promise.reject(new Error("fixture migration failure"));
}
TS
}

stub_pool_conflicting() {
	mkdir -p "$R/src/adapters/postgres"
	cat > "$R/src/adapters/postgres/pool.ts" <<'TS'
import { appendFileSync } from "node:fs";
export function postgresPool(url) {
  return { url, end: () => Promise.resolve() };
}
export function postgresMigrate(pool) {
  const database = new URL(pool.url).pathname.slice(1);
  appendFileSync(process.env.CHUG_PG_HELPER_LOG, `migrate ${database}\n`);
  if (database === "ignored") {
    return Promise.reject(new Error("schema_migration holds version 90 under another name"));
  }
  return Promise.resolve([]);
}
TS
}

databases_left() {
	awk '
		$1 == "create" { made[$2] = 1; count++ }
		$1 == "drop" { for (field = 2; field <= NF; field++) gone[$field] = 1 }
		END {
			for (name in made) if (!(name in gone)) print "left behind: " name
			print count + 0 " database(s) created"
		}
	' "$CHUG_PG_HELPER_LOG"
}

fake_typescript() {
	mkdir -p "$R/node_modules/typescript"
	printf '%s' '{"name":"typescript","version":"6.0.3","main":"index.js"}' \
		> "$R/node_modules/typescript/package.json"
	: > "$R/node_modules/typescript/index.js"
	mkdir -p "$R/node_modules/@ts-safeql/eslint-plugin"
	printf '%s' '{"name":"@ts-safeql/eslint-plugin","version":"5.4.1","main":"index.js"}' \
		> "$R/node_modules/@ts-safeql/eslint-plugin/package.json"
	: > "$R/node_modules/@ts-safeql/eslint-plugin/index.js"
	[ -z "${1:-}" ] && return 0
	mkdir -p "$R/node_modules/@ts-safeql/eslint-plugin/node_modules/typescript"
	printf '%s' '{"name":"typescript","version":"5.9.3","main":"index.js"}' \
		> "$R/node_modules/@ts-safeql/eslint-plugin/node_modules/typescript/package.json"
	: > "$R/node_modules/@ts-safeql/eslint-plugin/node_modules/typescript/index.js"
}

fake_eslint() {
	mkdir -p "$R/node_modules/.bin"
	{
		printf '%s\n' '#!/bin/sh'
		printf '%s\n' 'echo "eslint saw CHUG_SAFEQL_DATABASE_URL=${CHUG_SAFEQL_DATABASE_URL:-unset}"'
		[ -z "${2:-}" ] || printf '%s\n' "echo '$2'"
		printf 'exit %s\n' "$1"
	} > "$R/node_modules/.bin/eslint"
	chmod +x "$R/node_modules/.bin/eslint"
}

fixture() {
	fresh_repo "$R"
	stub_pool
	database_helper_double "$R"
	fake_eslint 0
}

fresh_repo "$R"
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=$ANSWERS"
check "no local eslint is a could-not-run" 2 "$RC" "no local eslint"

fixture
fake_typescript nested
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=$ANSWERS"
check "a typescript under the plugin is a could-not-run" 2 "$RC" "resolves its own typescript"

fixture
fake_typescript
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=$ANSWERS"
check "one typescript reaches the verdict" 0 "$RC" "agrees with"

fixture
git -C "$R" add -A
run_gate "$R" "PATH=$BIN" HOME="$HOME" CHUG_PG_URL=
check "no docker and no URL is a could-not-run" 2 "$RC" "check-queries: LINTER ERROR — no docker"
check "the continuation line speaks the same prefix" 2 "$RC" "check-queries:                Set CHUG_PG_URL"

fixture
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=postgres://fixture@$SILENT/ignored" CHUG_PG_READY_SECS=0
check "a URL nothing answers is a could-not-run" 2 "$RC" "nothing answered at $SILENT"

fixture
stub_pool_failing
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=$ANSWERS"
check "a failed migration is a could-not-run" 2 "$RC" "did not migrate"

fixture
fake_eslint 2 "the config did not load"
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=$ANSWERS"
check "an eslint that could not run is a could-not-run" 2 "$RC" "eslint itself could not run"

fixture
fake_eslint 1 'column "nope" does not exist'
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=$ANSWERS"
check "a disagreeing query is a finding" 1 "$RC" "FAILED — a query or a row type disagrees"
check "the diagnostic passes through" 1 "$RC" 'column "nope" does not exist'

fixture
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=$ANSWERS"
check "a clean run names its subject" 0 "$RC" "agrees with the server CHUG_PG_URL names"
check "eslint was handed the migrated URL under the dedicated variable" 0 "$RC" \
	"eslint saw CHUG_SAFEQL_DATABASE_URL=${ANSWERS%/ignored}/chuggy_queries_"

fixture
stub_pool_conflicting
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=$ANSWERS"
check "a named database holding a conflicting migration still gets a verdict" 0 "$RC" \
	"agrees with the server CHUG_PG_URL names"
OUT="$CHUG_PG_HELPER_LOG"
check "the run migrates a database it created" 0 0 "migrate chuggy_queries_"
refute "the named database is never migrated" 0 0 "migrate ignored"
refute "the named database is never created or dropped" 0 0 " ignored"
OUT="$WORK/.left"
databases_left >"$OUT"
check "the run creates one database of its own" 0 0 "1 database(s) created"
refute "and leaves it behind on no exit" 0 0 "left behind"

fixture
stub_pool_conflicting
fake_eslint 1 'column "nope" does not exist'
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=$ANSWERS"
check "a finding against the run's database is still a finding" 1 "$RC" "FAILED"
OUT="$WORK/.left"
databases_left >"$OUT"
check "a run ending in a finding creates one database" 0 0 "1 database(s) created"
refute "and drops it" 0 0 "left behind"

fixture
stub_pool_failing
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=$ANSWERS"
check "a run whose migration fails is a could-not-run" 2 "$RC" "did not migrate"
OUT="$WORK/.left"
databases_left >"$OUT"
check "a run ending in a could-not-run creates one database" 0 0 "1 database(s) created"
refute "and drops it" 0 0 "left behind"

fixture
stub_pool_conflicting
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=$ANSWERS" CHUG_PG_HELPER_FAIL=create
check "a database that cannot be created is a could-not-run" 2 "$RC" "could not create a database for this run"
OUT="$CHUG_PG_HELPER_LOG"
refute "and nothing is migrated" 2 2 "migrate"

fixture
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=postgres://fixture:hunter2@/ignored?host=/run/postgresql"
check "a URL no database can be named in is a could-not-run" 2 "$RC" "is not a URL this gate can name"
refute "and the password is not printed" 2 "$RC" "hunter2"
OUT="$WORK/.left"
databases_left >"$OUT"
check "and nothing is created" 2 2 "0 database(s) created"

fixture
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=socket:/run/postgresql?db=ignored"
check "a socket URL is asked in the run's database" 0 "$RC" \
	"eslint saw CHUG_SAFEQL_DATABASE_URL=socket:/run/postgresql?db=chuggy_queries_"

done_ "check-queries.test.sh"

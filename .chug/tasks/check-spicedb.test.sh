#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/check-spicedb.sh"
R="$WORK/repo"
LOG="$WORK/.zed-log"

. "$HERE/_gate-fixture.sh"

for tool in cat rm basename head env sleep tail; do
	ln -sf "$(command -v "$tool")" "$BIN/$tool"
done
ZED_BIN="$WORK/zedbin"
SPICEDB_BIN="$WORK/spicedbbin"
SPICEDB_STARTED="$SPICEDB_BIN/started"
mkdir -p "$ZED_BIN" "$SPICEDB_BIN"
cat >"$ZED_BIN/zed" <<'SH'
#!/bin/sh
if [ "$1" = version ]; then
	echo "zed v${STANDIN_VERSION:-9.8.7}"
	exit 0
fi
echo "$*" >>"$STANDIN_LOG"
file="$3"
name="$(basename "$file")"
if [ "$name" = schema.test.yaml ]; then
	echo "stand-in validated $file"
	exit "${STANDIN_VALIDATION_RC:-0}"
fi
case "$name" in
"${STANDIN_ACCEPTS:-}") echo "Success!"; exit 0 ;;
"${STANDIN_OTHER:-}") echo "error: parse error in \`$(sed -n 's/^relationships: *//p' "$file")\`: relation not found"; exit 1 ;;
"${STANDIN_CRASH:-}") echo "panic"; exit 3 ;;
esac
echo "error: parse error in \`$(sed -n 's/^relationships: *//p' "$file")\`: subjects of type \`user\` are not allowed on relation \`user#x\`"
exit 1
SH
chmod +x "$ZED_BIN/zed"

ln -sf "$NODE_DIR/node" "$SPICEDB_BIN/node"
cat >"$SPICEDB_BIN/listener.cjs" <<'JS'
const net = require("node:net");
for (const port of process.argv.slice(2))
  net.createServer((socket) => socket.destroy()).listen(Number(port), "127.0.0.1");
JS
cat >"$SPICEDB_BIN/spicedb" <<'SH'
#!/bin/sh
here="${0%/*}"
if [ "$1" = version ]; then
	echo "spicedb v0.0.0-fixture"
	exit 0
fi
{
	echo "pid $$"
	echo "arguments $*"
	echo "log level ${SPICEDB_LOG_LEVEL-the default}"
} >>"$here/started"
read -r mode <"$here/mode"
case "$mode" in
exits)
	echo "fixture spicedb: bind: address already in use" >&2
	exit 1
	;;
silent) exec "$here/node" -e 'setInterval(() => undefined, 1000)' ;;
esac
while [ "$#" -gt 0 ]; do
	case "$1" in
	--grpc-addr) writing="${2##*:}" ;;
	--readonly-grpc-addr) reading="${2##*:}" ;;
	esac
	shift
done
exec "$here/node" "$here/listener.cjs" "$writing" "$reading"
SH
chmod +x "$SPICEDB_BIN/spicedb"

endpoints_suite() {
	cat >"$1" <<'TS'
import assert from "node:assert/strict";
import { test } from "node:test";
test("each endpoint is handed under its own name", () => {
  assert.equal(process.env.CHUG_SPICEDB_ENDPOINT, process.env.EXPECT_ENDPOINT);
  assert.equal(process.env.CHUG_SPICEDB_READONLY_ENDPOINT, process.env.EXPECT_READONLY_ENDPOINT);
  assert.equal(process.env.CHUG_KETO_READ_URL, process.env.EXPECT_KETO_READ_URL);
  assert.equal(process.env.CHUG_KETO_WRITE_URL, process.env.EXPECT_KETO_WRITE_URL);
  assert.match(process.env.CHUG_PG_URL ?? "", /\/chuggy_spicedb_[0-9]+_[0-9a-f]{12}$/);
});
TS
}

fixture_repo() {
	fresh_repo "$R"
	mkdir -p "$R/src/adapters/spicedb/refused" "$R/images/worker" "$R/test/spicedb"
	printf 'definition user {}\n' >"$R/src/adapters/spicedb/schema.zed"
	printf 'schemaFile: ./schema.zed\n' >"$R/src/adapters/spicedb/schema.test.yaml"
	printf 'schemaFile: ../schema.zed\nrelationships: user:a#x@user:b\n' >"$R/src/adapters/spicedb/refused/one.yaml"
	printf 'schemaFile: ../schema.zed\nrelationships: user:c#y@user:d#z\n' >"$R/src/adapters/spicedb/refused/two.yaml"
	printf 'FROM scratch\nARG ZED_VERSION=9.8.7\nARG SPICEDB_VERSION=1.2.3\n' >"$R/images/worker/Dockerfile"
	endpoints_suite "$R/test/spicedb/endpoints.test.ts"
	database_helper_double "$R"
	echo serving >"$SPICEDB_BIN/mode"
	: >"$SPICEDB_STARTED"
	SPICEDB_PORT="$(free_port)"
	SPICEDB_READONLY_PORT="$(free_port)"
}

keto_double Project Tenant Site
KETO_WRITE="http://localhost:$KETO_PORT/"

run_on() {
	OUT="$WORK/.out"
	: >"$LOG"
	run_on_path="$1"
	shift
	set +e
	(cd "$R" && env PATH="$run_on_path" STANDIN_LOG="$LOG" \
		"CHUG_SPICEDB_PORT=$SPICEDB_PORT" "CHUG_SPICEDB_READONLY_PORT=$SPICEDB_READONLY_PORT" \
		CHUG_SPICEDB_READY_SECS=5 \
		"CHUG_KETO_READ_URL=$KETO_ANSWERS" "CHUG_KETO_WRITE_URL=$KETO_WRITE" \
		"CHUG_PG_URL=$ANSWERS" "CHUG_PG_HELPER_LOG=$CHUG_PG_HELPER_LOG" \
		"EXPECT_ENDPOINT=127.0.0.1:$SPICEDB_PORT" "EXPECT_READONLY_ENDPOINT=127.0.0.1:$SPICEDB_READONLY_PORT" \
		"EXPECT_KETO_READ_URL=$KETO_ANSWERS" "EXPECT_KETO_WRITE_URL=$KETO_WRITE" \
		"$@" "$SUT") >"$OUT" 2>&1
	RC=$?
	set -e
}

run() {
	run_on "$ZED_BIN:$SPICEDB_BIN:$BIN" "$@"
}

spicedb_left() {
	started_pid="$(sed -n 's/^pid //p' "$SPICEDB_STARTED" | head -1)"
	[ -n "$started_pid" ] || { echo "check-spicedb.test.sh: LINTER ERROR — no spicedb was started"; exit 2; }
	OUT="$WORK/.left"
	if kill -0 "$started_pid" 2>/dev/null; then
		kill "$started_pid" 2>/dev/null || true
		echo "the spicedb outlived the run" >"$OUT"
	else
		echo "the spicedb was stopped" >"$OUT"
	fi
}

fixture_repo
run
check "a schema that validates and refuses every fixture is clean" 0 "$RC" \
	"check-spicedb: clean — src/adapters/spicedb/schema.test.yaml validated, the schema refused each of 2 fixture(s)"
check "the clean line names the suites it ran and every server" 0 "$RC" \
	"and 1 suite(s) ran clean against spicedb v0.0.0-fixture from PATH, the server CHUG_KETO_READ_URL names and the server CHUG_PG_URL names"
OUT="$LOG"
check "the validation file is validated with warnings as errors" 0 "$RC" \
	"validate --fail-on-warn src/adapters/spicedb/schema.test.yaml"
check "each fixture is validated with warnings as errors" 0 "$RC" \
	"validate --fail-on-warn src/adapters/spicedb/refused/two.yaml"

run STANDIN_VALIDATION_RC=1
check "a validation file zed fails is a finding" 1 "$RC" \
	"check-spicedb: FAILED — src/adapters/spicedb/schema.test.yaml does not validate"

run STANDIN_ACCEPTS=two.yaml
check "a fixture the schema accepts is a finding" 1 "$RC" \
	"check-spicedb: FAILED — the schema accepts user:c#y@user:d#z (src/adapters/spicedb/refused/two.yaml)"

run STANDIN_OTHER=one.yaml
check "a fixture refused for another reason than its subject is a finding" 1 "$RC" \
	"check-spicedb: FAILED — zed refused src/adapters/spicedb/refused/one.yaml other than for user:a#x@user:b's subject"

run STANDIN_VALIDATION_RC=1 STANDIN_ACCEPTS=one.yaml
check "every finding is counted, not only the first" 1 "$RC" "check-spicedb: 2 finding(s)"

run STANDIN_VALIDATION_RC=4
check "an exit zed has no use for on the validation file could not run" 2 "$RC" \
	"check-spicedb: LINTER ERROR — zed exited 4 on src/adapters/spicedb/schema.test.yaml"

run STANDIN_CRASH=two.yaml
check "an exit zed has no use for on a fixture could not run" 2 "$RC" \
	"check-spicedb: LINTER ERROR — zed exited 3 on src/adapters/spicedb/refused/two.yaml"

run_on "$SPICEDB_BIN:$BIN"
check "no zed on PATH could not run" 2 "$RC" "check-spicedb: LINTER ERROR — no zed on PATH."
check "no zed names the version the worker image pins, and where to get it" 2 "$RC" \
	"install zed 9.8.7 from https://github.com/authzed/zed/releases"

run STANDIN_VERSION=9.8.6
check "a zed at another version than the pin could not run" 2 "$RC" \
	"check-spicedb: LINTER ERROR — zed on PATH reports 'zed v9.8.6', not zed v9.8.7."
check "another zed names the pinned version, and where to get it" 2 "$RC" \
	"install zed 9.8.7 from https://github.com/authzed/zed/releases"
OUT="$LOG"
refute "another zed validates nothing" 2 "$RC" "validate"

printf 'FROM scratch\n' >"$R/images/worker/Dockerfile"
run
check "a worker image that pins no zed could not run" 2 "$RC" \
	"check-spicedb: LINTER ERROR — images/worker/Dockerfile pins no ZED_VERSION"

for input in schema.zed schema.test.yaml; do
	fixture_repo
	rm "$R/src/adapters/spicedb/$input"
	run
	check "no $input could not run" 2 "$RC" "check-spicedb: LINTER ERROR — no src/adapters/spicedb/$input"
	OUT="$LOG"
	refute "no $input asks zed nothing" 2 "$RC" "validate"
done

fixture_repo
rm "$R/src/adapters/spicedb/refused/"*.yaml
run
check "no refused fixture could not run" 2 "$RC" "no fixture under src/adapters/spicedb/refused"

fixture_repo
printf 'schemaFile: ../schema.zed\nrelationships: |-\n  user:a#x@user:b\n' >"$R/src/adapters/spicedb/refused/two.yaml"
run
check "a fixture without its relationship on one line could not run" 2 "$RC" \
	"src/adapters/spicedb/refused/two.yaml holds no single relationship"
OUT="$LOG"
refute "a malformed fixture asks zed nothing" 2 "$RC" "validate"

fixture_repo
run SPICEDB_LOG_LEVEL=debug
check "a green run against every server is clean" 0 "$RC" "1 suite(s) ran clean"
OUT="$SPICEDB_STARTED"
check "the spicedb is started as serve-testing, each endpoint on loopback at its own port" 0 0 \
	"arguments serve-testing --skip-release-check --grpc-addr 127.0.0.1:$SPICEDB_PORT --readonly-grpc-addr 127.0.0.1:$SPICEDB_READONLY_PORT"
check "nothing the caller's environment names reaches the spicedb" 0 0 "log level the default"
spicedb_left
check "a spicedb started for a run is stopped when the run ends" 0 0 "the spicedb was stopped"
OUT="$CHUG_PG_HELPER_LOG"
check "a green run prepares one database" 0 0 "prepare chuggy_spicedb_"
check "a green run removes its database" 0 0 "drop chuggy_spicedb_"

fixture_repo
failing_suite "$R/test/spicedb/red.test.ts"
run
check "a red suite is a finding" 1 "$RC" \
	"check-spicedb: FAILED — a suite went red against spicedb v0.0.0-fixture from PATH, the server CHUG_KETO_READ_URL names and the server CHUG_PG_URL names"
spicedb_left
check "a red run stops its spicedb" 0 0 "the spicedb was stopped"
OUT="$CHUG_PG_HELPER_LOG"
check "a red run still removes its database" 0 0 "drop chuggy_spicedb_"

fixture_repo
run CHUG_PG_URL=
check "no PostgreSQL could not run" 2 "$RC" "check-spicedb: LINTER ERROR — no docker, so no server can be started."
spicedb_left
check "a spicedb started before no PostgreSQL is stopped" 0 0 "the spicedb was stopped"

fixture_repo
run CHUG_PG_HELPER_FAIL=prepare
check "a database that cannot be prepared could not run" 2 "$RC" \
	"check-spicedb: LINTER ERROR — could not prepare the database"
OUT="$CHUG_PG_HELPER_LOG"
check "a partial preparation still removes its database" 0 0 "drop chuggy_spicedb_"

fixture_repo
run "CHUG_PG_URL=postgres://fixture@$SILENT/ignored" CHUG_PG_READY_SECS=0
check "a database nothing answers could not run" 2 "$RC" "nothing answered at $SILENT"
spicedb_left
check "a spicedb started before a database nothing answers is stopped" 0 0 "the spicedb was stopped"

fixture_repo
FIRST_LOG="$WORK/.helper-first"
SECOND_LOG="$WORK/.helper-second"
: >"$FIRST_LOG"
: >"$SECOND_LOG"
run "CHUG_PG_HELPER_LOG=$FIRST_LOG" CHUG_PG_RUN_PID=4242
FIRST_RC="$RC"
run "CHUG_PG_HELPER_LOG=$SECOND_LOG" CHUG_PG_RUN_PID=4242
check "the second of two runs holding one pid is clean" 0 "$RC" "1 suite(s) ran clean"
OUT="$FIRST_LOG"
check "the first of two runs holding one pid prepares under it" 0 "$FIRST_RC" "prepare chuggy_spicedb_4242_"
names_shared "$FIRST_LOG" "$SECOND_LOG"
check "two runs holding one pid prepare and drop no database in common" 0 0 "the runs share no name"
names_unfit "$FIRST_LOG"
refute "and the database is one PostgreSQL keeps whole" 0 0 "truncated:"

: >"$FIRST_LOG"
: >"$SECOND_LOG"
run "CHUG_PG_HELPER_LOG=$FIRST_LOG" CHUG_PG_RUN_PID=4242
FIRST_RC="$RC"
run "CHUG_PG_HELPER_LOG=$SECOND_LOG" CHUG_PG_RUN_PID=4343
check "a run of another pid is clean" 0 "$RC" "1 suite(s) ran clean"
OUT="$FIRST_LOG"
check "a run of one pid prepares under it" 0 "$FIRST_RC" "prepare chuggy_spicedb_4242_"
names_shared "$FIRST_LOG" "$SECOND_LOG"
check "two runs of different pids prepare and drop no database in common" 0 0 "the runs share no name"

fixture_repo
run STANDIN_VALIDATION_RC=1
check "a finding of zed's and a green suite are one finding" 1 "$RC" "check-spicedb: 1 finding(s)"

fixture_repo
rm "$R/test/spicedb/endpoints.test.ts"
run
check "no test/spicedb suite could not run" 2 "$RC" "no test/spicedb suite; the glob matched nothing"

fixture_repo
run_on "$ZED_BIN:$BIN"
check "no spicedb on PATH could not run" 2 "$RC" "check-spicedb: LINTER ERROR — no spicedb on PATH"
check "no spicedb names the version the worker image pins, and where to get it" 2 "$RC" \
	"Install spicedb 1.2.3 from https://github.com/authzed/spicedb/releases"

fixture_repo
echo exits >"$SPICEDB_BIN/mode"
run
check "a spicedb that exits could not run" 2 "$RC" "exited with status 1 before both endpoints answered"
check "the message carries the last the spicedb said" 2 "$RC" "fixture spicedb: bind: address already in use"

fixture_repo
echo silent >"$SPICEDB_BIN/mode"
run CHUG_SPICEDB_READY_SECS=0
check "a spicedb that never answers could not run" 2 "$RC" \
	"spicedb v0.0.0-fixture from PATH did not answer on both endpoints within 0s"
spicedb_left
check "a spicedb that never answered is stopped" 0 0 "the spicedb was stopped"

fixture_repo
SPICEDB_READONLY_PORT="${ANSWERS##*:}"
SPICEDB_READONLY_PORT="${SPICEDB_READONLY_PORT%%/*}"
run
check "a port something already answers on could not run" 2 "$RC" \
	"something is already listening on port $SPICEDB_READONLY_PORT"
OUT="$SPICEDB_STARTED"
refute "no spicedb is started beside a port something holds" 0 0 "pid "

fixture_repo
run CHUG_KETO_WRITE_URL=
check "a Keto that cannot be had could not run" 2 "$RC" "no CHUG_KETO_WRITE_URL beside it"
spicedb_left
check "a spicedb started before a Keto that cannot be had is stopped" 0 0 "the spicedb was stopped"

fixture_repo
run CHUG_TEST_TIMEOUT_MS=0
check "a cap that is no cap could not run" 2 "$RC" "no test can be capped"

OUT="$WORK/.out"
set +e
(cd "$WORK" && env PATH="$ZED_BIN:$SPICEDB_BIN:$BIN" "$SUT") >"$OUT" 2>&1
RC=$?
set -e
check "outside a git checkout it could not run" 2 "$RC" "check-spicedb: LINTER ERROR — not a git checkout"

mkdir -p "$WORK/socketless/bin" "$WORK/socketless/tmp"
printf '#!/bin/sh\nexit 0\n' >"$WORK/socketless/bin/node"
chmod +x "$WORK/socketless/bin/node"
printf 'set -eu\n. "$1/_suite.sh"\n. "$1/_gate-fixture.sh"\necho "the fixture went on"\n' >"$WORK/socketless/suite.sh"
OUT="$WORK/.out"
set +e
env PATH="$WORK/socketless/bin:$PATH" TMPDIR="$WORK/socketless/tmp" \
	sh "$WORK/socketless/suite.sh" "$HERE" >"$OUT" 2>&1
RC=$?
set -e
check "a fixture socket that never opens could not run" 2 "$RC" "the fixture socket never opened"
ls -A "$WORK/socketless/tmp" >"$OUT"
refute "a fixture socket that never opens leaves no work directory" 0 0 "tmp"

done_ check-spicedb.test.sh

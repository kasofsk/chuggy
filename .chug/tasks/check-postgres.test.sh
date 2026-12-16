#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/check-postgres.sh"
R="$WORK/repo"

. "$HERE/_gate-fixture.sh"

fixture() {
	fresh_repo "$R"
	mkdir -p "$R/test/postgres"
	database_helper_double "$R"
}

blocking_suite() {
	cat >"$1" <<'TS'
import { test } from "node:test";
test("a fixture case that waits to be interrupted", async () => {
  await new Promise((resolve) => setTimeout(resolve, 30_000));
});
TS
}

recording_suite() {
	cat >"$1" <<'TS'
import { appendFileSync } from "node:fs";
import { basename } from "node:path";
import { test } from "node:test";
test("a fixture case that says it ran", () => {
  appendFileSync(String(process.env["FIXTURE_RECORD"]), `${basename(import.meta.filename)}\n`);
});
TS
}

outlasting_suite() {
	cat >"$1" <<'TS'
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
test("a fixture case that waits for the rest of the queue", async () => {
  for (let waits = 0; waits < 600; waits += 1) {
    let said = "";
    try {
      said = readFileSync(String(process.env["FIXTURE_RECORD"]), "utf8");
    } catch {
      said = "";
    }
    if (said.split("\n").filter(Boolean).length >= Number(process.env["FIXTURE_OTHERS"])) return;
    await delay(50);
  }
  throw new Error("the rest of the queue never ran");
});
TS
}

claiming_suite() {
	cat >"$1" <<'TS'
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
test("a fixture case that takes the last place from the workers", () => {
  const scratch = String(process.env["TMPDIR"]);
  const runs = readdirSync(scratch).filter((name) => name.startsWith("chuggy-postgres-"));
  if (runs.length !== 1) throw new Error(`expected one run directory, found ${runs.length}`);
  writeFileSync(join(scratch, String(runs[0]), "claimed.3"), "");
});
TS
}

suite_lives() {
	awk -v workers="$1" '
		($1 == "clone" && NF == 3) || ($1 == "drop" && NF == 2) {
			if (!match($2, "_s[0-9]+$")) next
			suite = substr($2, RSTART + 1)
			if ($1 == "clone") {
				cloned[suite]++
				live++
				if (live > most) most = live
			} else {
				if (!(suite in cloned)) early[suite] = 1
				dropped[suite]++
				live--
			}
		}
		END {
			for (suite in cloned)
				printf "%s cloned %d, dropped %d%s\n", suite, cloned[suite], dropped[suite] + 0, (suite in early) ? ", dropped before it was cloned" : ""
			for (suite in early)
				if (!(suite in cloned)) printf "%s dropped before it was cloned\n", suite
			if (most > workers) printf "%d live at once, more than %d worker(s)\n", most, workers
			else printf "never more live than %d worker(s)\n", workers
		}
	' "$CHUG_PG_HELPER_LOG"
}

fresh_repo "$R"
git -C "$R" add -A 2>/dev/null || true
run_gate "$R" "CHUG_PG_URL=$ANSWERS"
check "no test/postgres directory is a could-not-run" 2 "$RC" "the glob matched nothing"

fixture
passing_suite "$R/test/postgres/one.test.ts"
git -C "$R" add -A
run_gate "$R" "PATH=$BIN" HOME="$HOME" CHUG_PG_URL=
check "no docker and no URL is a could-not-run" 2 "$RC" "no docker"

fixture
passing_suite "$R/test/postgres/one.test.ts"
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=postgres://fixture@$SILENT/ignored" CHUG_PG_READY_SECS=0
check "a URL nothing answers is a could-not-run" 2 "$RC" "nothing answered at $SILENT"

fixture
passing_suite "$R/test/postgres/one.test.ts"
git -C "$R" add -A
run_gate "$R" CHUG_PG_URL=postgres:///ignored CHUG_PG_READY_SECS=0
check "a URL with no host to probe is still run against" 0 "$RC" "1 suite(s) clean"

fixture
passing_suite "$R/test/postgres/one.test.ts"
git -C "$R" add -A
run_gate "$R" CHUG_PG_URL=postgres://%2Fvar%2Frun%2Fpostgresql/ignored CHUG_PG_READY_SECS=0
check "a socket spelled in the authority is still run against" 0 "$RC" "1 suite(s) clean"

fixture
passing_suite "$R/test/postgres/one.test.ts"
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=postgres://fixture@$SILENT/ignored?host=/var/run/postgresql" CHUG_PG_READY_SECS=0
check "a socket named by the host parameter is still run against" 0 "$RC" "1 suite(s) clean"

fixture
passing_suite "$R/test/postgres/one.test.ts"
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=$ANSWERS?host=127.0.0.1&port=1" CHUG_PG_READY_SECS=0
check "a host parameter naming a machine is probed" 2 "$RC" "nothing answered at 127.0.0.1:1"

fixture
passing_suite "$R/test/postgres/one.test.ts"
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=postgres://fixture@$SILENT/ignored?host=" CHUG_PG_READY_SECS=0
check "an empty host parameter names nothing and the authority stands" 2 "$RC" "nothing answered at $SILENT"

fixture
failing_suite "$R/test/postgres/red.test.ts"
git -C "$R" add -A
HELPER_LOG="$WORK/.helper"
: >"$HELPER_LOG"
run_gate "$R" "CHUG_PG_URL=$ANSWERS" "CHUG_PG_HELPER_LOG=$HELPER_LOG"
check "a red worker is a finding" 1 "$RC" "a worker went red against the server CHUG_PG_URL names"
OUT="$HELPER_LOG"
check "a red worker still removes every database" 0 0 "drop ignored_"

fixture
blocking_suite "$R/test/postgres/slow.test.ts"
git -C "$R" add -A
run_gate "$R" "CHUG_PG_URL=$ANSWERS" CHUG_TEST_TIMEOUT_MS=500
check "a test past the cap turns its worker red" 1 "$RC" "timed out after 500ms"
run_gate "$R" "CHUG_PG_URL=$ANSWERS" CHUG_TEST_TIMEOUT_MS=0
check "a cap that is no cap is a could-not-run" 2 "$RC" "no test can be capped"

fixture
passing_suite "$R/test/postgres/one.test.ts"
git -C "$R" add -A
HELPER_LOG="$WORK/.helper"
: >"$HELPER_LOG"
run_gate "$R" "CHUG_PG_URL=$ANSWERS" "CHUG_PG_HELPER_LOG=$HELPER_LOG" CHUG_PG_HELPER_FAIL=clone
check "a suite database that cannot be cloned is a could-not-run" 2 "$RC" "could not clone a database for"
OUT="$HELPER_LOG"
check "a partial preparation removes its clone name and template" 0 0 "drop ignored_"

fixture
blocking_suite "$R/test/postgres/blocked.test.ts"
git -C "$R" add -A
OUT="$WORK/.out"
set +e
(cd "$R" && exec env CHUG_PG_URL="$ANSWERS" "$SUT") >"$OUT" 2>&1 &
GATE_PID=$!
waited=0
until grep -q "clone" "$CHUG_PG_HELPER_LOG"; do
	if [ "$waited" -ge 10 ]; then break; fi
	sleep 1
	waited=$((waited + 1))
done
kill -TERM "$GATE_PID"
wait "$GATE_PID"
RC=$?
set -e
check "an interrupted run is a could-not-run" 2 "$RC" "interrupted before the workers completed"
OUT="$CHUG_PG_HELPER_LOG"
check "an interrupted run removes its databases" 0 0 "drop ignored_"

fixture
passing_suite "$R/test/postgres/one.test.ts"
passing_suite "$R/test/postgres/two.test.ts"
git -C "$R" add -A
HELPER_LOG="$WORK/.helper"
: >"$HELPER_LOG"
run_gate "$R" "CHUG_PG_URL=$ANSWERS" "CHUG_PG_HELPER_LOG=$HELPER_LOG"
check "a green suite is clean" 0 "$RC" "clean against the server CHUG_PG_URL names"
check "the clean line counts the suites it ran" 0 "$RC" "2 suite(s) clean"
check "the active worker count is reported" 0 "$RC" "with 2 worker(s)"
OUT="$HELPER_LOG"
check "a green run prepares the schema once" 0 0 "prepare ignored_"
check "a green run removes its databases" 0 0 "drop ignored_"
check "every database it made is named inside the one it connected to" 0 0 "_t"

fixture
passing_suite "$R/test/postgres/one.test.ts"
passing_suite "$R/test/postgres/three.test.ts"
passing_suite "$R/test/postgres/two.test.ts"
git -C "$R" add -A
HELPER_LOG="$WORK/.helper"
: >"$HELPER_LOG"
run_gate "$R" "CHUG_PG_URL=$ANSWERS" "CHUG_PG_HELPER_LOG=$HELPER_LOG" CHUG_PG_WORKERS=2
check "a run sharing suites over workers is clean" 0 "$RC" "3 suite(s) clean"
check "the clean line reports the workers that ran them" 0 "$RC" "with 2 worker(s)"
LIVES="$WORK/.lives"
suite_lives 2 >"$LIVES"
OUT="$LIVES"
check "the first suite is cloned a database of its own and it is dropped" 0 0 "s1 cloned 1, dropped 1"
check "so is the second" 0 0 "s2 cloned 1, dropped 1"
check "and the third" 0 0 "s3 cloned 1, dropped 1"
refute "no suite's database is dropped before it is cloned" 0 0 "before it was cloned"
check "a worker drops one before it clones the next" 0 0 "never more live than 2 worker(s)"

fixture
recording_suite "$R/test/postgres/a.test.ts"
recording_suite "$R/test/postgres/b.test.ts"
recording_suite "$R/test/postgres/z.test.ts"
printf '/* %0400d */\n' 0 >>"$R/test/postgres/z.test.ts"
git -C "$R" add -A
RECORD="$WORK/.record"
: >"$RECORD"
run_gate "$R" "CHUG_PG_URL=$ANSWERS" "FIXTURE_RECORD=$RECORD" CHUG_PG_WORKERS=1
check "a run of one worker is clean" 0 "$RC" "3 suite(s) clean"
OUT="$WORK/.order"
tr '\n' ' ' <"$RECORD" >"$OUT"
check "the largest suite runs first and a tie runs in name order" 0 0 "z.test.ts a.test.ts b.test.ts"

fixture
outlasting_suite "$R/test/postgres/long.test.ts"
for suite in one two three four; do
	recording_suite "$R/test/postgres/$suite.test.ts"
done
git -C "$R" add -A
: >"$RECORD"
run_gate "$R" "CHUG_PG_URL=$ANSWERS" "FIXTURE_RECORD=$RECORD" FIXTURE_OTHERS=4 CHUG_PG_WORKERS=2
check "a worker free of the largest suite runs every other one" 0 "$RC" \
	"5 suite(s) clean against the server CHUG_PG_URL names with 2 worker(s)"

fixture
claiming_suite "$R/test/postgres/z.test.ts"
printf '/* %0400d */\n' 0 >>"$R/test/postgres/z.test.ts"
passing_suite "$R/test/postgres/a.test.ts"
passing_suite "$R/test/postgres/b.test.ts"
git -C "$R" add -A
TAKEN="$WORK/.taken"
mkdir -p "$TAKEN"
run_gate "$R" "CHUG_PG_URL=$ANSWERS" "TMPDIR=$TAKEN" CHUG_PG_WORKERS=1
check "a suite no worker took is a could-not-run" 2 "$RC" "2 of 3 suite(s) ran; no worker took the rest"

fixture
passing_suite "$R/test/postgres/one.test.ts"
passing_suite "$R/test/postgres/two.test.ts"
git -C "$R" add -A
FIRST_LOG="$WORK/.helper-first"
SECOND_LOG="$WORK/.helper-second"
: >"$FIRST_LOG"
: >"$SECOND_LOG"
run_gate "$R" "CHUG_PG_URL=$ANSWERS" "CHUG_PG_HELPER_LOG=$FIRST_LOG" CHUG_PG_RUN_PID=4242
check "the first of two runs holding one pid is clean" 0 "$RC" "2 suite(s) clean"
run_gate "$R" "CHUG_PG_URL=$ANSWERS" "CHUG_PG_HELPER_LOG=$SECOND_LOG" CHUG_PG_RUN_PID=4242
check "the second of two runs holding one pid is clean" 0 "$RC" "2 suite(s) clean"
OUT="$SECOND_LOG"
check "the pid the seam holds is the one the names carry" 0 0 "prepare ignored_4242_"
names_shared "$FIRST_LOG" "$SECOND_LOG"
check "two runs holding one pid make and drop no name in common" 0 0 "the runs share no name"

: >"$FIRST_LOG"
: >"$SECOND_LOG"
run_gate "$R" "CHUG_PG_URL=$ANSWERS" "CHUG_PG_HELPER_LOG=$FIRST_LOG" CHUG_PG_RUN_PID=4242
check "a run of one pid is clean" 0 "$RC" "2 suite(s) clean"
run_gate "$R" "CHUG_PG_URL=$ANSWERS" "CHUG_PG_HELPER_LOG=$SECOND_LOG" CHUG_PG_RUN_PID=4343
check "a run of another pid is clean" 0 "$RC" "2 suite(s) clean"
names_shared "$FIRST_LOG" "$SECOND_LOG"
check "two runs of different pids make and drop no name in common" 0 0 "the runs share no name"

LONG_DATABASE="a_connected_database_named_long_enough_that_the_gate_has_to_digest_it_whole"
LONG_URL="${ANSWERS%/ignored}/$LONG_DATABASE"
fixture
suite=1
while [ "$suite" -le 17 ]; do
	passing_suite "$R/test/postgres/s$suite.test.ts"
	suite=$((suite + 1))
done
git -C "$R" add -A
HELPER_LOG="$WORK/.helper"
: >"$HELPER_LOG"
run_gate "$R" "CHUG_PG_URL=$LONG_URL" "CHUG_PG_HELPER_LOG=$HELPER_LOG" CHUG_PG_WORKERS=16
check "a run at the most workers is clean" 0 "$RC" "17 suite(s) clean against the server CHUG_PG_URL names with 16 worker(s)"
OUT="$HELPER_LOG"
check "the last place in the queue clones a database" 0 0 "_s17 "
names_unfit "$HELPER_LOG"
check "every name the run made was checked" 0 0 "18 name(s) checked"
refute "and none is longer than PostgreSQL keeps whole" 0 0 "truncated:"

fixture
passing_suite "$R/test/postgres/one.test.ts"
git -C "$R" add -A
HELPER_LOG="$WORK/.helper"
: >"$HELPER_LOG"
run_gate "$R" "CHUG_PG_URL=$LONG_URL" "CHUG_PG_HELPER_LOG=$HELPER_LOG" \
	CHUG_PG_RUN_PID=4242424242424242424242424242
check "a name that would be truncated is a could-not-run" 2 "$RC" "longer than PostgreSQL keeps a name whole"
OUT="$HELPER_LOG"
refute "and nothing is made or dropped under it" 0 0 "_t"

done_ "check-postgres.test.sh"

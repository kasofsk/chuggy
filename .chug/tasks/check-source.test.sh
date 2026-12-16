#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/check-source.sh"
ROOT="$(cd "$HERE/../.." && pwd)"
trap 'rm -rf "$WORK"' EXIT

R="$WORK/repo"

run_in() {
	OUT="$WORK/.out"
	dir="$1"
	shift
	set +e
	(cd "$dir" && CHUG_SAFEQL_DATABASE_URL= "$SUT" "$@") >"$OUT" 2>&1
	RC=$?
	set -e
}

fixture() {
	rm -rf "$R"
	mkdir -p "$R/src/domain" "$R/src/contract" "$R/test/domain"
	for f in tsconfig.json tsconfig.contract.json eslint.config.js .prettierrc.json .prettierignore; do
		cp "$ROOT/$f" "$R/$f"
	done
	mkdir -p "$R/ui/chuggy-ui/lint"
	cp "$ROOT/ui/chuggy-ui/lint/houseRules.js" "$R/ui/chuggy-ui/lint/houseRules.js"
	{
		printf '%s\n' '{'
		printf '%s\n' '  "name": "fixture",'
		printf '%s\n' '  "private": true,'
		printf '%s\n' '  "type": "module"'
		printf '%s\n' '}'
	} > "$R/package.json"
	[ "${1:-}" = "--no-modules" ] || ln -s "$ROOT/node_modules" "$R/node_modules"
	git -C "$R" init -q -b main
	git -C "$R" config user.email t@example.com
	git -C "$R" config user.name t
}

clean_source() {
	printf '%s\n' 'export const answer = 42;' > "$R/src/domain/a.ts"
	printf '%s\n' 'export const wireVersion = 1;' > "$R/src/contract/wire.ts"
	{
		printf '%s\n' 'import { test } from "node:test";'
		printf '%s\n' 'import assert from "node:assert/strict";'
		printf '%s\n' 'import { answer } from "../../src/domain/a.ts";'
		printf '%s\n' ''
		printf '%s\n' 'test("the fixture holds", () => {'
		printf '%s\n' '  assert.equal(answer, 42);'
		printf '%s\n' '});'
	} > "$R/test/domain/a.test.ts"
}

failing_suite() {
	{
		printf '%s\n' 'import { test } from "node:test";'
		printf '%s\n' 'import assert from "node:assert/strict";'
		printf '%s\n' ''
		printf '%s\n' "test(\"$2\", () => {"
		printf '%s\n' '  assert.equal(1, 2);'
		printf '%s\n' '});'
	} > "$1"
}

seal() {
	git -C "$R" add -A
	run_in "$R"
}

run_in "$WORK"
check "outside a git checkout exits 2, not 0" 2 "$RC" "not a git checkout"

fixture
seal
check "no TypeScript exits 2, not 0" 2 "$RC" "the glob matched nothing"

fixture --no-modules
clean_source
seal
check "a missing toolchain exits 2, not 0" 2 "$RC" "Install with"

fixture
printf '%s\n' 'export const answer = 42;' > "$R/src/domain/a.ts"
seal
check "sources with no suite exits 2, not 0" 2 "$RC" "the suite glob matched nothing"

fixture
clean_source
mkdir -p "$R/src/adapters/postgres"
{
	printf '%s\n' 'import { sql } from "@ts-safeql/sql-tag";'
	printf '%s\n' 'import type pg from "pg";'
	printf '%s\n' 'export async function tagged(client: pg.PoolClient): Promise<void> {'
	printf '%s\n' '  await client.query<{ one: number }>(sql`SELECT 1 AS one`);'
	printf '%s\n' '}'
} > "$R/src/adapters/postgres/tagged.ts"
git -C "$R" add -A
OUT="$WORK/.out"
set +e
(cd "$R" && CHUG_SAFEQL_DATABASE_URL="postgres://fixture@127.0.0.1:1/void" "$SUT") >"$OUT" 2>&1
RC=$?
set -e
check "a clean tree passes every stage" 0 "$RC" "0 stage(s) failed"
check "the clean line counts the stages it ran" 0 "$RC" "0 stage(s) failed, 6 run"
check "an exported checker database does not reach the lint stage" 0 "$RC" "0 stage(s) failed, 6 run"

run_in "$R" --static
check "static mode runs only the five static stages" 0 "$RC" "0 stage(s) failed, 5 run"
check "static mode does not discover unit suites" 0 "$RC" "typecheck: clean"

run_in "$R" --unit
check "unit mode runs only the unit stage" 0 "$RC" "0 stage(s) failed, 1 run"
check "unit mode reports the suite partition" 0 "$RC" "unit ran 1 suite(s)"

fixture
clean_source
printf '%s
' 'export const answer = 41;' > "$R/src/domain/a.ts.orig"
seal
check "a tracked .orig under src is a finding" 1 "$RC" "tracked merge residue: src/domain/a.ts.orig"
check "and the residue stage is what names it" 1 "$RC" "residue  : FAILED"
check "while the checkers that select *.ts stay clean" 1 "$RC" "typecheck: clean"

fixture
clean_source
printf '%s
' 'export const answer = 41;' > "$R/test/domain/a.test.ts.rej"
seal
check "a tracked .rej under test is a finding too" 1 "$RC" "tracked merge residue: test/domain/a.test.ts.rej"

fixture
clean_source
seal
printf '%s
' 'export const answer = 41;' > "$R/src/domain/a.ts.orig"
run_in "$R"
check "an untracked one is not this gate's finding" 0 "$RC" "residue  : clean"

fixture
clean_source
mkdir -p "$R/.claude/worktrees/agent-x/src/domain"
cp "$ROOT/tsconfig.json" "$R/.claude/worktrees/agent-x/tsconfig.json"
{
	printf '%s\n' 'export async function work(): Promise<void> {'
	printf '%s\n' '  return Promise.resolve();'
	printf '%s\n' '}'
	printf '%s\n' 'export function caller(): void {'
	printf '%s\n' '  work();'
	printf '%s\n' '}'
} > "$R/.claude/worktrees/agent-x/src/domain/floating.ts"
seal
check "a checkout nested under .claude/ is not this tree's source" 0 "$RC" "0 stage(s) failed"

fixture
clean_source
mkdir -p "$R/ui/console"
printf '%s\n' 'export default [{ rules: { "no-debugger": "error" } }];' > "$R/ui/console/eslint.config.js"
printf '%s\n' 'debugger;' > "$R/ui/console/stray.js"
{
	printf '%s\n' 'export async function work(): Promise<void> {'
	printf '%s\n' '  return Promise.resolve();'
	printf '%s\n' '}'
	printf '%s\n' 'export function caller(): void {'
	printf '%s\n' '  work();'
	printf '%s\n' '}'
} > "$R/src/domain/floating.ts"
seal
check "the root's run still lints the root's sources" 1 "$RC" "no-floating-promises"
refute "and leaves a console's directory out" 1 "$RC" "ui/console/stray.js"
refute "so nothing there is reported" 1 "$RC" "no-debugger"

fixture
clean_source
mkdir -p "$R/test/conformance" "$R/test/random" "$R/test/postgres" "$R/test/keto" "$R/test/spicedb"
failing_suite "$R/test/conformance/replay.test.ts" "the corpus gate's own"
failing_suite "$R/test/random/walk.test.ts" "the walk gate's own"
failing_suite "$R/test/postgres/journal.test.ts" "the server gate's own"
failing_suite "$R/test/keto/access.test.ts" "the authority gate's own"
failing_suite "$R/test/spicedb/serve.test.ts" "the SpiceDB gate's own"
seal

check "the owning gates' suites are not this stage's" 0 "$RC" "0 stage(s) failed"
check "the clean line reports the split it ran" 0 "$RC" "unit ran 1 suite(s); 5 left to check-conformance, check-random, check-postgres, check-keto, check-spicedb and check-console"

fixture
clean_source
mkdir -p "$R/ui/built/test/deep"
{
	printf '%s\n' 'import { expect } from "a-runner-this-tree-does-not-have"'
	printf '%s\n' 'expect(1).toBe(1)'
} > "$R/ui/built/test/deep/console.test.ts"
git -C "$R" add -A
run_in "$R" --unit

check "a console's own suite is not this stage's, at any depth" 0 "$RC" "0 stage(s) failed"
check "and the split counts it as another gate's" 0 "$RC" "unit ran 1 suite(s); 1 left to"

fixture
clean_source
mkdir -p "$R/test/conformance"
failing_suite "$R/test/domain/red.test.ts" "this named one is meant to fail"
failing_suite "$R/test/conformance/replay.test.ts" "the corpus gate's own"
git -C "$R" add -A
run_in "$R" --unit test/domain/a.test.ts
check "a suite named is the one run" 0 "$RC" "unit ran 1 of 2 suite(s); 1 left to"
run_in "$R" --unit test/conformance/replay.test.ts
check "a suite another gate owns is not this stage's to run" 2 "$RC" "is not one of the unit suites"
run_in "$R" --static test/domain/a.test.ts
check "the static stages take no suites" 2 "$RC" "only --unit and --unit-outcome take suites"
RESULTS="$WORK/results"
rm -rf "$RESULTS"
CHUG_UNIT_RESULTS="$RESULTS"
export CHUG_UNIT_RESULTS
run_in "$R" --unit
check "a red suite beside a clean one is a finding" 1 "$RC" "this named one is meant to fail"
OUT="$WORK/.outcomes"
cat "$RESULTS/test/domain/a.test.ts.outcome" "$RESULTS/test/domain/red.test.ts.outcome" > "$OUT"
check "each suite's outcome is its own" 0 0 "pass
fail"
run_in "$R" --unit-outcome test/domain/a.test.ts
check "a clean suite's outcome replays as clean" 0 "$RC" "1 suite(s) passed, 0 failed, 0 did not run"
run_in "$R" --unit-outcome test/domain/a.test.ts test/domain/red.test.ts
check "a red suite's outcome replays as a finding" 1 "$RC" "this named one is meant to fail"
check "and counts it" 1 "$RC" "1 suite(s) passed, 1 failed, 0 did not run"
run_in "$R" --unit-outcome test/domain/a.test.ts test/domain/red.test.ts test/domain/unrun.test.ts
check "a suite with no outcome did not run, which is not a pass" 2 "$RC" \
	"test/domain/unrun.test.ts did not run"
unset CHUG_UNIT_RESULTS
run_in "$R" --unit-outcome test/domain/a.test.ts
check "with nowhere named to replay from, nothing replays" 2 "$RC" "CHUG_UNIT_RESULTS naming where they ran"

fixture
clean_source
{
	printf '%s\n' 'import { test } from "node:test";'
	printf '%s\n' ''
	printf '%s\n' 'test("this one never settles", () => {'
	printf '%s\n' '  setInterval(() => undefined, 1_000);'
	printf '%s\n' '  return new Promise(() => undefined);'
	printf '%s\n' '});'
} > "$R/test/domain/hangs.test.ts"
git -C "$R" add -A
CHUG_TEST_TIMEOUT_MS=500
export CHUG_TEST_TIMEOUT_MS
run_in "$R" --unit
check "a test that never settles is a finding once the cap passes" 1 "$RC" "timed out after 500ms"
check "and the finding names the test" 1 "$RC" "this one never settles"

CHUG_TEST_TIMEOUT_MS=0
run_in "$R" --unit
check "a cap of zero is no cap, and is a could-not-run" 2 "$RC" "no test can be capped"
CHUG_TEST_TIMEOUT_MS=soon
run_in "$R" --unit
check "a cap that is not a count is a could-not-run" 2 "$RC" "no test can be capped"
unset CHUG_TEST_TIMEOUT_MS

FAKES="$WORK/fakes"
mkdir -p "$FAKES"
printf '#!/bin/sh\necho "$FAKE_KERNEL"\n' > "$FAKES/uname"
{
	printf '%s\n' '#!/bin/sh'
	printf '%s\n' 'case "$1 ${2:-}" in'
	printf '%s\n' '"info "*) exit "$FAKE_DOCKER_INFO_RC" ;;'
	printf '%s\n' '"image inspect") exit "$FAKE_DOCKER_IMAGE_RC" ;;'
	printf '%s\n' '"pull "*) exit "$FAKE_DOCKER_PULL_RC" ;;'
	printf '%s\n' 'esac'
	printf '%s\n' 'case "$*" in *" test -r "*) exit "$FAKE_DOCKER_MOUNT_RC" ;; esac'
	printf '%s\n' "printf '%s\\n' \"\$*\" >> \"\$FAKE_DOCKER_LOG\""
} > "$FAKES/docker"
chmod +x "$FAKES/uname" "$FAKES/docker"
HOST_PATH="$PATH"
PATH="$FAKES:$PATH"
FAKE_DOCKER_LOG="$WORK/docker.log"
FAKE_DOCKER_INFO_RC=0
FAKE_DOCKER_IMAGE_RC=0
FAKE_DOCKER_PULL_RC=0
FAKE_DOCKER_MOUNT_RC=0
export FAKE_KERNEL FAKE_DOCKER_LOG FAKE_DOCKER_INFO_RC FAKE_DOCKER_IMAGE_RC FAKE_DOCKER_PULL_RC \
	FAKE_DOCKER_MOUNT_RC

fixture
clean_source
failing_suite "$R/test/domain/kernel.linux.test.ts" "this one holds only on Linux"
mkdir -p "$R/images/worker"
printf '%s\n' 'FROM node:0-fixture AS base' > "$R/images/worker/Dockerfile"
git -C "$R" add -A

FAKE_KERNEL=Darwin
rm -f "$FAKE_DOCKER_LOG"
run_in "$R" --unit
check "on another kernel a Linux suite is not the host's" 0 "$RC" "0 stage(s) failed, 2 run"
check "and the clean line says where it ran" 0 "$RC" "unit ran 2 suite(s), 1 of them in node:0-fixture;"
read -r mounted_from mounted_at worked_in <<EOF
$(sed -n 's/^run --rm --init -v \([^ :]*\):\([^ :]*\):ro -w \([^ ]*\) .*/\1 \2 \3/p' "$FAKE_DOCKER_LOG")
EOF
if [ -n "$mounted_from" ] && [ "$mounted_from" = "$mounted_at" ] && [ "$mounted_at" = "$worked_in" ]; then
	printf 'mounted read-only at its own path, and run there\n' >> "$FAKE_DOCKER_LOG"
fi
OUT="$FAKE_DOCKER_LOG"
check "the tree is mounted read-only at its own path, and run there" 0 "$RC" \
	"mounted read-only at its own path, and run there"
check "in the worker image's node" 0 "$RC" " node:0-fixture node --test "
check "and docker is handed that suite" 0 "$RC" "test/domain/kernel.linux.test.ts"
refute "and only that suite" 0 "$RC" "test/domain/a.test.ts"
OUT="$WORK/.out"

FAKE_DOCKER_INFO_RC=1
run_in "$R" --unit
check "with no docker answering, a Linux suite is a could-not-run" 2 "$RC" "need a running docker on Darwin"
FAKE_DOCKER_INFO_RC=0

FAKE_DOCKER_IMAGE_RC=1
run_in "$R" --unit
check "an image docker does not hold is pulled" 0 "$RC" "0 stage(s) failed, 2 run"
FAKE_DOCKER_PULL_RC=1
run_in "$R" --unit
check "an image neither held nor to be pulled is a could-not-run" 2 "$RC" \
	"node:0-fixture is neither held nor to be pulled"
FAKE_DOCKER_IMAGE_RC=0
FAKE_DOCKER_PULL_RC=0

FAKE_DOCKER_MOUNT_RC=1
run_in "$R" --unit
check "a tree docker cannot see at its own path is a could-not-run" 2 "$RC" "docker does not see"
FAKE_DOCKER_MOUNT_RC=0

FAKE_KERNEL=Linux
run_in "$R" --unit
check "on Linux a Linux suite is the host's" 1 "$RC" "this one holds only on Linux"
check "and runs in the one unit stage" 1 "$RC" "1 stage(s) failed, 1 run"

FAKE_KERNEL=Darwin
rm "$R/test/domain/a.test.ts"
git -C "$R" add -A
failing_suite "$R/test/domain/stray.test.ts" "the host runner discovered this on its own"
rm -f "$FAKE_DOCKER_LOG"
run_in "$R" --unit
check "with only Linux suites, only the Linux stage runs" 0 "$RC" "0 stage(s) failed, 1 run"
refute "and the host runner discovers nothing of its own" 0 "$RC" "discovered this on its own"
OUT="$FAKE_DOCKER_LOG"
check "the Linux stage is handed the one suite" 0 "$RC" "test/domain/kernel.linux.test.ts"
OUT="$WORK/.out"

printf '%s\n' 'FROM scratch AS base' > "$R/images/worker/Dockerfile"
run_in "$R" --unit
check "a worker image pinning no node is a could-not-run" 2 "$RC" "pins no node base"

PATH="$HOST_PATH"
unset FAKE_KERNEL FAKE_DOCKER_LOG FAKE_DOCKER_INFO_RC FAKE_DOCKER_IMAGE_RC FAKE_DOCKER_PULL_RC \
	FAKE_DOCKER_MOUNT_RC

fixture
clean_source
{
	printf '%s\n' 'import { randomUUID } from "node:crypto";'
	printf '%s\n' 'export const identity = (): string => randomUUID();'
} > "$R/src/contract/identity.ts"
seal
check "a platform import in the contract fails the browser stage" 1 "$RC" "1 stage(s) failed"
check "the first typecheck accepts what the browser stage refuses" 1 "$RC" "typecheck: clean"
check "the browser stage names the module it refused" 1 "$RC" "src/contract/identity.ts"

fixture
clean_source
{
	printf '%s\n' 'export const stamped = Date.now();'
	printf '%s\n' 'export const drawn = Math.random();'
	printf '%s\n' 'export const home = process.env.HOME;'
	printf '%s\n' 'export const later = setTimeout(() => undefined, 1);'
} > "$R/src/domain/ambient.ts"
{
	printf '%s\n' 'import { join } from "node:path";'
	printf '%s\n' 'export const p = join("a", "b");'
} > "$R/src/domain/imports.ts"
mkdir -p "$R/src/actor"
{
	printf '%s\n' 'export const stamped = Date.now();'
	printf '%s\n' 'export const drawn = Math.random();'
} > "$R/src/actor/ambient.ts"
mkdir -p "$R/src/interpreter"
{
	printf '%s\n' 'export const stamped = Date.now();'
	printf '%s\n' 'export const drawn = Math.random();'
} > "$R/src/interpreter/ambient.ts"
{
	printf '%s\n' 'export const stamped = Date.now();'
	printf '%s\n' 'export const drawn = Math.random();'
	printf '%s\n' 'export const identity = crypto.randomUUID();'
} > "$R/src/contract/ambient.ts"
{
	printf '%s\n' 'type Kind = { k: "a" } | { k: "b" };'
	printf '%s\n' 'export function pick(v: Kind): string {'
	printf '%s\n' '  switch (v.k) {'
	printf '%s\n' '    case "a":'
	printf '%s\n' '      return "a";'
	printf '%s\n' '  }'
	printf '%s\n' '  return "?";'
	printf '%s\n' '}'
} > "$R/src/domain/partial.ts"
{
	printf '%s\n' 'export async function work(): Promise<void> {'
	printf '%s\n' '  return Promise.resolve();'
	printf '%s\n' '}'
	printf '%s\n' 'export function caller(): void {'
	printf '%s\n' '  work();'
	printf '%s\n' '}'
} > "$R/src/domain/floating.ts"
{
	printf '%s\n' 'export function long(): number {'
	printf '%s\n' '  let n = 0;'
	i=0
	while [ "$i" -lt 71 ]; do
		printf '%s\n' "  n += 1;"
		i=$((i + 1))
	done
	printf '%s\n' '  return n;'
	printf '%s\n' '}'
} > "$R/src/domain/long.ts"
mkdir -p "$R/src/adapters/postgres"
{
	printf '%s\n' 'import { sql } from "@ts-safeql/sql-tag";'
	printf '%s\n' 'import type pg from "pg";'
	printf '%s\n' 'const other = String.raw;'
	printf '%s\n' 'export async function untagged('
	printf '%s\n' '  client: pg.PoolClient,'
	printf '%s\n' '  tx: pg.PoolClient,'
	printf '%s\n' '  statement: string,'
	printf '%s\n' '): Promise<void> {'
	printf '%s\n' '  await client.query(`SELECT 1`);'
	printf '%s\n' '  await client.query("SELECT 2");'
	printf '%s\n' '  await client.query(other`SELECT 3`);'
	printf '%s\n' '  await client.query<{ one: number }>(sql`SELECT ${1}::int AS one`, [2]);'
	printf '%s\n' '  await client.query(statement);'
	printf '%s\n' '  await tx.query(sql`SELECT 4`);'
	printf '%s\n' '}'
} > "$R/src/adapters/postgres/untagged.ts"
seal

check "house rule 2: the domain may not read a clock" 1 "$RC" "the domain takes time as an argument"
check "house rule 2: the domain may not draw randomness" 1 "$RC" "the domain takes its draws as arguments"
check "house rule 2: the domain may not read the environment" 1 "$RC" "the domain reads no environment"
check "house rule 2: the domain may not schedule" 1 "$RC" "the domain schedules nothing"
check "house rule 2: the domain may not import a platform module" 1 "$RC" "imports no platform module"
check "house rule 3: a non-total switch is a finding" 1 "$RC" "Switch is not exhaustive"
check "house rule 4: a floating promise is a finding" 1 "$RC" "Promises must be awaited"
check "house rule 5: a function over the cap is a finding" 1 "$RC" "Maximum allowed is 70"
check "the actor may not read a clock either" 1 "$RC" "the journaled actor takes time as an argument"
check "the actor may not draw randomness either" 1 "$RC" "the journaled actor takes its draws as arguments"
check "the interpreter may not read a clock either" 1 "$RC" "the interpreter takes time as an argument"
check "the interpreter may not draw randomness either" 1 "$RC" "the interpreter takes its draws as arguments"
check "the contract may not read a clock" 1 "$RC" "the public contract takes time"
check "the contract may not draw randomness" 1 "$RC" "the public contract takes its draws"
check "the contract may not draw an identifier" 1 "$RC" "the public contract takes identifiers"
check "an untagged query template is a finding" 1 "$RC" "an untagged template is invisible to check-queries"
check "a plain-string query is a finding" 1 "$RC" "a plain string is invisible to check-queries"
check "a query under another tag is a finding" 1 "$RC" "another tag is not checked"
check "separate values cannot replace a checked tag's values" 1 "$RC" "pg would replace the checked tag's values"
check "a runtime-assembled query is a finding" 1 "$RC" "assembled at runtime cannot be checked"
check "a query on an unnamed handle is a finding" 1 "$RC" "one on another handle is checked by nothing"

fixture
clean_source
mkdir -p "$R/src/interpreter"
{
	printf '%s\n' 'const fooCharsMax = 4;'
	printf '%s\n' 'export function tooLong(value: string): boolean {'
	printf '%s\n' '  return value.length > fooCharsMax;'
	printf '%s\n' '}'
} > "$R/src/interpreter/charsMax.ts"
seal
check "a *CharsMax bound compared to .length is a finding" 1 "$RC" "compare textCodePointsCount(value), not .length"

fixture
clean_source
mkdir -p "$R/src/interpreter"
{
	printf '%s\n' 'const fooCharsMax = 4;'
	printf '%s\n' 'export function tooLongReversed(value: string): boolean {'
	printf '%s\n' '  return fooCharsMax < value.length;'
	printf '%s\n' '}'
} > "$R/src/interpreter/charsMaxReversed.ts"
seal
check "the reversed operand order is a finding too" 1 "$RC" "compare textCodePointsCount(value), not .length"

fixture
clean_source
mkdir -p "$R/src/interpreter"
{
	printf '%s\n' 'export function f(value: string, charsMax: number): boolean {'
	printf '%s\n' '  return value.length > charsMax;'
	printf '%s\n' '}'
} > "$R/src/interpreter/charsMaxLowercase.ts"
seal
check "a bare lowercase charsMax parameter is a finding too" 1 "$RC" "compare textCodePointsCount(value), not .length"

fixture
clean_source
mkdir -p "$R/src/interpreter"
{
	printf '%s\n' 'export function textCodePointsCount(text: string): number {'
	printf '%s\n' '  return [...text].length;'
	printf '%s\n' '}'
} > "$R/src/contract/textCodePoints.ts"
{
	printf '%s\n' 'import { textCodePointsCount } from "../contract/textCodePoints.ts";'
	printf '%s\n' ''
	printf '%s\n' 'const fooCharsMax = 4;'
	printf '%s\n' 'export function tooLong(value: string): boolean {'
	printf '%s\n' '  return textCodePointsCount(value) > fooCharsMax;'
	printf '%s\n' '}'
} > "$R/src/interpreter/charsMax.ts"
seal
check "the same bound measured by textCodePointsCount is not a finding" 0 "$RC" "0 stage(s) failed"

fixture
clean_source
printf '%s\n' 'export const  spaced   =    1;' > "$R/src/domain/ugly.ts"
printf '%s\n' 'export const wrong: number = "a string";' > "$R/src/domain/mistyped.ts"
failing_suite "$R/test/domain/failing.test.ts" "this one is meant to fail"
mkdir -p "$R/test/golden"
failing_suite "$R/test/golden/coverage.test.ts" "this golden one is meant to fail"
mkdir -p "$R/src/actor"
failing_suite "$R/src/actor/stray.test.ts" "this stray one is meant to fail"
seal

check "house rule 6: unformatted source is a finding" 1 "$RC" "Code style issues found"
check "a type error is a finding" 1 "$RC" "not assignable"
check "a failing unit test is a finding" 1 "$RC" "this one is meant to fail"
check "a test/golden suite is this stage's own" 1 "$RC" "this golden one is meant to fail"
check "a suite outside test/ is this stage's own" 1 "$RC" "this stray one is meant to fail"
check "each stage reports independently of the others" 1 "$RC" "3 stage(s) failed"

done_ "check-source.test.sh"

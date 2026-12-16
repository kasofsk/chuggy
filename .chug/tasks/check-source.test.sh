#!/bin/sh
# Shell test for check-source.sh.
#
# THIS SUITE IS WHERE HOUSE RULES 2 THROUGH 6 ARE PROVED TO BITE. The rules
# live in `eslint.config.js` and `.prettierrc.json`, and a configuration cannot
# demonstrate anything about itself — a rule misspelled, scoped to a path that
# does not exist, or dropped by a preset reads exactly like a rule that works.
# So each gets a fixture carrying the violation it names.
#
# THE VIOLATIONS SHARE TWO FIXTURES. Every case here runs a typechecker, a
# linter, a formatter and a test runner over a miniature tree, and a fixture
# per rule multiplies that by the rule count — which put this suite over the
# sequencer cap once already.
#
# node_modules is symlinked rather than installed: the toolchain under test
# must be the one this tree pins, and an install per case costs the same cap.
#
# Run:  .chug/tasks/check-source.test.sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/check-source.sh"
ROOT="$(cd "$HERE/../.." && pwd)"
trap 'rm -rf "$WORK"' EXIT

R="$WORK/repo"

run_in() { # <dir> [mode]
	OUT="$WORK/.out"
	dir="$1"
	shift
	set +e
	# Emptied so a machine exporting it does not point the fixture's lint at
	# the exporter's database.
	(cd "$dir" && CHUG_SAFEQL_DATABASE_URL= "$SUT" "$@") >"$OUT" 2>&1
	RC=$?
	set -e
}

# A fixture carrying this repo's real configs. An invented config would pass
# while this tree's rules were broken.
fixture() { # [--no-modules]
	rm -rf "$R"
	mkdir -p "$R/src/domain" "$R/src/contract" "$R/test/domain"
	for f in tsconfig.json tsconfig.contract.json eslint.config.js .prettierrc.json .prettierignore; do
		cp "$ROOT/$f" "$R/$f"
	done
	mkdir -p "$R/ui/chuggy-ui/lint"
	cp "$ROOT/ui/chuggy-ui/lint/houseRules.js" "$R/ui/chuggy-ui/lint/houseRules.js"
	# Written in the formatter's own output shape, or the format stage fails in
	# every case and each becomes a test of the fixture.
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

# Every fixture needs one clean source, one clean contract module and one
# passing suite, so a case testing one stage is not silently also failing
# another. The contract module is what gives the browser stage an input: `tsc`
# over a program with no files is a failure of its own.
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

# A suite that fails on purpose, so a case can ask whether the stage ran it at
# all. Written in the formatter's output shape, like every fixture file here.
failing_suite() { # <path> <test name>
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

# --- The gate's own contract -------------------------------------------------

run_in "$WORK"
check "outside a git checkout exits 2, not 0" 2 "$RC" "not a git checkout"

fixture
seal
check "no TypeScript exits 2, not 0" 2 "$RC" "the glob matched nothing"

fixture --no-modules
clean_source
seal
check "a missing toolchain exits 2, not 0" 2 "$RC" "Install with"

# A tree with sources but no suite would run the other stages and report clean.
fixture
printf '%s\n' 'export const answer = 42;' > "$R/src/domain/a.ts"
seal
check "sources with no suite exits 2, not 0" 2 "$RC" "the suite glob matched nothing"

# The clean tree also carries a tagged adapter query, and the run sets
# CHUG_SAFEQL_DATABASE_URL to an address nothing answers, bypassing run_in's
# emptying: the gate empties the variable for its lint stage itself, so an
# operator who exports it shell-wide cannot make check-source need a
# database — without that emptying, the checker would activate, fail to
# connect, and turn this clean run red.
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
# The tally is asserted rather than trusted: it is what says the run measured
# something.
check "the clean line counts the stages it ran" 0 "$RC" "0 stage(s) failed, 6 run"
check "an exported checker database does not reach the lint stage" 0 "$RC" "0 stage(s) failed, 6 run"

run_in "$R" --static
check "static mode runs only the five static stages" 0 "$RC" "0 stage(s) failed, 5 run"
check "static mode does not discover unit suites" 0 "$RC" "typecheck: clean"

run_in "$R" --unit
check "unit mode runs only the unit stage" 0 "$RC" "0 stage(s) failed, 1 run"
check "unit mode reports the suite partition" 0 "$RC" "unit ran 1 suite(s)"

# A merge tool's leftovers under src/. Every checker selects `*.ts`, so a
# residue file is source-shaped, ships in the image and passes every one of
# them; a whole clean tree with one `.orig` in it is the case that says the
# stage sees what they cannot.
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

# An untracked one is the working tree's business: the gate reads what a clone
# would get, and .gitignore is what keeps one from being staged.
fixture
clean_source
seal
printf '%s
' 'export const answer = 41;' > "$R/src/domain/a.ts.orig"
run_in "$R"
check "an untracked one is not this gate's finding" 0 "$RC" "residue  : clean"

# A checkout nested inside the checkout. The parallel worktrees live under
# .claude/, each with a tsconfig of its own, so a linter that walks in lints
# every copy of the tree against a program of its own; eslint.config.js is
# where it is told not to. The nested tsconfig is what makes the copy a second
# program rather than a second file.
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

# A console under ui/ is left out of the root's run, whose configuration would
# report its stray `debugger` as well, and the root's own sources are still
# linted beside it. The console's own configuration is check-console's to run.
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

# --- What the unit stage runs ------------------------------------------------
#
# `check-conformance.sh`, `check-random.sh`, `check-postgres.sh`,
# `check-keto.sh` and `check-spicedb.sh` own their directories, and a suite of
# theirs failing here would mean this stage had discovered it anyway. So every
# one of them is made to fail and the gate is required to pass regardless. The
# last three also cannot run here at all — they need a server — which is the
# second reason their directories are subtracted.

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
# The split is asserted against a fixture whose suites this file wrote, so the
# line cannot report a scope the run did not have.
check "the clean line reports the split it ran" 0 "$RC" "unit ran 1 suite(s); 5 left to check-conformance, check-random, check-postgres, check-keto, check-spicedb and check-console"

# A console's own suite is written for the runner its manifest pins, so this
# runner is not merely a second one for it - it is the wrong one, and the
# fixture says so by importing a name only that runner provides. Nested a
# directory deeper than a console would put it, because the subtraction is the
# whole subtree rather than one level of it.
fixture
clean_source
mkdir -p "$R/ui/built/test/deep"
{
	printf '%s\n' 'import { expect } from "a-runner-this-tree-does-not-have"'
	printf '%s\n' 'expect(1).toBe(1)'
} > "$R/ui/built/test/deep/console.test.ts"
git -C "$R" add -A
# Unit mode alone: the static stages have their own opinion of a console that
# builds and it is not what this case is about.
run_in "$R" --unit

check "a console's own suite is not this stage's, at any depth" 0 "$RC" "0 stage(s) failed"
check "and the split counts it as another gate's" 0 "$RC" "unit ran 1 suite(s); 1 left to"

# Given suites, the stage runs those and no other, and refuses one that is not
# among them, as another gate's is not; under CHUG_UNIT_RESULTS each suite's
# outcome is kept apart from the rest of the run, and `--unit-outcome` replays
# it, a suite with none being one that did not run.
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

# --- What a unit test may take, and where it runs ------------------------------
#
# A test that never settles holds an interval open as well, so the case proves
# both halves of the cap: the test fails by name, and its suite's process ends
# though the interval would have kept it alive.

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

# The kernel and docker are stood in for, so each case says which kernel the
# gate runs on and what docker answers to each thing it is asked: whether it
# runs, whether it holds or can pull the image, and whether the tree is visible
# inside it. Only a run of suites is logged. The Linux suite fails wherever it
# is run, which is what lets a passing gate prove it was not run on the host.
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
# The tree's path is the one git reports, which may be the temporary
# directory's resolved through a link, so the mount is asserted to be one path
# three times rather than to be $R.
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

# With every unit suite a Linux one the host stage is not started: started
# with no suite, the runner would discover the whole tree on its own, and the
# untracked suite here is what it would find.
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

# --- What the browser stage sees that the first typecheck does not ------------
#
# A platform import inside the contract typechecks against `tsconfig.json`,
# which gives every source the platform's own types. Only the second program
# refuses it, so this case is what says the browser stage ran at all.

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

# --- The house rules ---------------------------------------------------------
#
# TWO FIXTURES, NOT ONE PER RULE. Every stage runs whatever the earlier ones
# did, so one tree carrying several violations reports all of them in a single
# pass and each case greps the output for its own rule name — a rule dropped
# from the config still fails its own case and no other.
#
# The split is by stage rather than by rule: the lint fixture must typecheck
# and must be formatted, or the case would pass on a finding it did not mean.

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
# The actor carries the same ambient ban under its own claim, so the same
# constructs must be findings one directory over and named for that layer.
mkdir -p "$R/src/actor"
{
	printf '%s\n' 'export const stamped = Date.now();'
	printf '%s\n' 'export const drawn = Math.random();'
} > "$R/src/actor/ambient.ts"
# And the interpreter, whose ports are its only capability: a scoped block that
# named a path nothing matches would read exactly like a working one.
mkdir -p "$R/src/interpreter"
{
	printf '%s\n' 'export const stamped = Date.now();'
	printf '%s\n' 'export const drawn = Math.random();'
} > "$R/src/interpreter/ambient.ts"
# And the contract, which neither of its own boundary halves can see here: a
# browser global names no module for the graph rule, and the browser stage
# accepts it because a browser is exactly what provides it.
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
# The adapter's query ratchet needs no server, and every one of its selectors
# is proved against the shape it forbids: an untagged template, a plain
# string, a foreign tag, a second values argument, a runtime-assembled
# argument, and a handle the checker's wrapper pattern does not name. The
# runtime argument is named `statement` on purpose, which pool.ts is exempted
# for and this file is not, so the case proves the exemption is scoped to that
# file rather than shared across the directory.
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

# The floating-promise exemption is narrow: node:test's own functions and
# nothing else. The clean fixture's suite calls `test` without awaiting it, so
# "a clean tree passes every stage" pins that the exemption exists and the case
# above pins its width.

# A *CharsMax bound is a count of code points, so a comparison against
# `.length` is a finding on either side of the operator, and the same
# comparison through `textCodePointsCount` is not. Placed in src/interpreter/
# rather than src/domain/, whose own rule refuses any relative import leaving
# it and would otherwise fail this fixture for an unrelated reason. Each case
# below carries only the one shape its selector names, so a case can pass only
# by that selector firing rather than by another one sharing the fixture.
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

# The regex's lowercase alternative exists because a bound is sometimes a bare
# parameter, not a `*CharsMax` constant, and the fixture above never names one.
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

# --- The stages that are not the linter's ------------------------------------

fixture
clean_source
printf '%s\n' 'export const  spaced   =    1;' > "$R/src/domain/ugly.ts"
printf '%s\n' 'export const wrong: number = "a string";' > "$R/src/domain/mistyped.ts"
failing_suite "$R/test/domain/failing.test.ts" "this one is meant to fail"
# test/golden carries the corpus's own coverage suite, which neither the corpus
# gate nor the walk gate discovers: a failure there surfaces in this stage or
# in none at all.
mkdir -p "$R/test/golden"
failing_suite "$R/test/golden/coverage.test.ts" "this golden one is meant to fail"
# The discovery is the whole tree, not test/: a suite beside its source runs
# here or nowhere.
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

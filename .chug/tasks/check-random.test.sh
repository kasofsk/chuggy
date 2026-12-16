#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/check-random.sh"
CONFORMANCE="$HERE/check-conformance.sh"
ROOT="$(cd "$HERE/../.." && pwd)"
trap 'rm -rf "$WORK"' EXIT

R="$WORK/repo"

SEED=0x3

run_gate() {
	OUT="$WORK/.out"
	set +e
	(cd "$1" && shift && env "$@" "$SUT") >"$OUT" 2>&1
	RC=$?
	set -e
}

fixture_tree() {
	fresh_repo "$R"
	cp "$ROOT/package.json" "$R/package.json"
	mkdir -p "$R/model"
	cp "$ROOT/model/domain.qnt" "$R/model/domain.qnt"
	cp -R "$ROOT/src" "$R/src"
	cp -R "$ROOT/test" "$R/test"
	ln -s "$ROOT/node_modules" "$R/node_modules"
	git -C "$R" add -A
	git -C "$R" -c commit.gpgsign=false commit -qm fixture
}

OUT="$WORK/.out"
set +e
(cd "$WORK" && "$SUT") >"$OUT" 2>&1
RC=$?
set -e
check "outside a git checkout exits 2, not 0" 2 "$RC" "not a git checkout"

fresh_repo "$WORK/bare"
OUT="$WORK/.out"
set +e
(cd "$WORK/bare" && "$SUT") >"$OUT" 2>&1
RC=$?
set -e
check "a tree with no walk suite exits 2, not 0" 2 "$RC" "the glob matched nothing"

OUT="$WORK/.out"
set +e
(cd "$ROOT" && CHUG_WALK_SAMPLES=2 "$SUT") >"$OUT" 2>&1
RC=$?
set -e
check "a clean walk exits 0" 0 "$RC" "walked clean"
check "the clean line counts the runs and steps the sweep consumed" 0 "$RC" \
	"1 instance(s), 2 run(s), 80 step(s) walked clean"

fixture_tree
node -e '
const fs = require("fs")
const path = process.argv[1]
const source = fs.readFileSync(path, "utf8")
const broken = source.replace(
  `{ type: "TicketRevoked", value: id },`,
  `{ type: "TicketFinalizationSucceeded", value: { ticket: id, workCycle: 0, generation: 0, evidence: 15 } },`,
)
if (broken === source) throw new Error("the mutant found nothing to break")
fs.writeFileSync(path, broken)
' "$R/src/domain/deciders.ts"

run_gate "$R" \
	CHUG_WALK_SEED="$SEED" \
	CHUG_WALK_INSTANCE=mc_chuggy \
	CHUG_WALK_DIR="$R/found"
check "a phantom completion is a finding" 1 "$RC" "completion(s) counted"
check "the finding names the seed that reproduces it" 1 "$RC" "$SEED"
check "the finding points at the written counterexample" 1 "$RC" "walk-mc_chuggy-$SEED"

OUT="$WORK/.out"
set +e
(cd "$R" && CHUG_GOLDEN_DIR="$R/found" "$CONFORMANCE") >"$OUT" 2>&1
RC=$?
set -e
check "the broken tree reproduces its own decisions, red only where they move nothing" 1 "$RC" \
	"came back false: eventsNeverIdentity"

git -C "$R" checkout -- src/domain/deciders.ts
OUT="$WORK/.out"
set +e
(cd "$R" && CHUG_GOLDEN_DIR="$R/found" "$CONFORMANCE") >"$OUT" 2>&1
RC=$?
set -e
check "the restored tree replays the counterexample red at the divergence" 1 "$RC" \
	"the decision diverged"

walk_processes() {
	pgrep -f -- 'test/random[/]' 2>/dev/null | sort || true
}

cat >"$R/test/random/walk.test.ts" <<'FIXTURE'
import { test } from "node:test"
test("a sweep that never ends", () => new Promise(() => setInterval(() => {}, 1000)))
FIXTURE
rm -f "$R/test/random/shrink.test.ts"
walk_processes >"$WORK/walkers-before"
OUT="$WORK/.out"
set +e
(cd "$R" && CHUG_RANDOM_TIMEOUT_SECS=2 timeout 60 "$SUT") >"$OUT" 2>&1
RC=$?
set -e
check "a walk that outruns its cap exits 2, not 0 or 1" 2 "$RC" "did not finish inside 2s"
check "the overrun names the knob that widens the cap" 2 "$RC" "CHUG_RANDOM_TIMEOUT_SECS"

WAITED=0
while [ "$WAITED" -lt 5 ]; do
	walk_processes | grep -vxF -f "$WORK/walkers-before" >"$WORK/strays" || true
	[ -s "$WORK/strays" ] || break
	WAITED=$((WAITED + 1))
	sleep 1
done
STRAYS="$(grep -c . "$WORK/strays" || true)"
OUT="$WORK/.out"
{
	echo "walk processes surviving the cap: $STRAYS"
	cat "$WORK/strays"
} >"$OUT"
check "the cap kills the runner's forked children, not just the runner" 0 "$STRAYS" \
	"walk processes surviving the cap: 0"

while IFS= read -r STRAY; do
	kill "$STRAY" 2>/dev/null || true
done <"$WORK/strays"
git -C "$R" checkout -- test/random

cat >"$R/test/random/walk.test.ts" <<'FIXTURE'
process.kill(process.pid, "SIGKILL")
FIXTURE
run_gate "$R"
check "a walk process killed by a signal exits 2, not 1" 2 "$RC" \
	"killed by SIGKILL"
check "a killed walk names the node it ran on" 2 "$RC" "under node $(node --version)"
git -C "$R" checkout -- test/random

run_gate "$ROOT" CHUG_WALK_SAMPLES=1 CHUG_RANDOM_TIMEOUT_SECS=abc
check "a cap that is not a count of seconds exits 2, not 1" 2 "$RC" \
	"CHUG_RANDOM_TIMEOUT_SECS=abc"

run_gate "$ROOT" CHUG_WALK_SAMPLES=1 CHUG_RANDOM_TIMEOUT_SECS=0
check "a cap of no seconds at all exits 2, not 0" 2 "$RC" \
	"CHUG_RANDOM_TIMEOUT_SECS=0"

mkdir -p "$WORK/bin"
cat >"$WORK/bin/timeout" <<'FAKE'
#!/bin/sh
# Answers the gate's probe, then refuses the command it is handed.
[ "$2" = "true" ] && exit 0
exit 127
FAKE
chmod +x "$WORK/bin/timeout"
OUT="$WORK/.out"
set +e
(cd "$ROOT" && timeout 60 env "PATH=$WORK/bin:$PATH" CHUG_WALK_SAMPLES=1 "$SUT") >"$OUT" 2>&1
RC=$?
set -e
check "a timer that cannot run the walk exits 2, not 1" 2 "$RC" "could not apply the cap"

cat >"$R/test/random/walk.test.ts" <<'FIXTURE'
process.stderr.write("the walk child died before it could report\n")
process.exit(1)
FIXTURE
rm -f "$R/test/random/shrink.test.ts"
run_gate "$R"
check "a child that dies outside a test still says what it printed" 1 "$RC" \
	"the walk child died before it could report"
git -C "$R" checkout -- test/random

done_ "check-random.test.sh"

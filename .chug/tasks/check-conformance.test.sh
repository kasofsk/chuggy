#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/check-conformance.sh"
ROOT="$(cd "$HERE/../.." && pwd)"

trap 'chmod -R u+w "$WORK" 2>/dev/null; rm -rf "$WORK"' EXIT

OUT="$WORK/.out"
GOLDEN="work-execution-unavailable"

run_gate() {
	set +e
	(cd "$ROOT" && CHUG_GOLDEN_DIR="$1" "$SUT") >"$OUT" 2>&1
	RC=$?
	set -e
}

fixture() {
	mkdir -p "$1"
	cp "$ROOT/test/golden/$GOLDEN.itf.json" "$1/$GOLDEN.itf.json"
	node -e '
const fs = require("fs")
const rows = JSON.parse(fs.readFileSync(process.argv[1], "utf8")).goldens
const row = rows.find((r) => r.name === process.argv[3])
if (!row) throw new Error("no such row: " + process.argv[3])
fs.writeFileSync(process.argv[2], JSON.stringify({ goldens: [row] }, null, 2) + "\n")
' "$ROOT/test/golden/manifest.json" "$1/manifest.json" "$GOLDEN"
}

steps_in() {
	node -e '
const rows = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).goldens
process.stdout.write(String(rows.reduce((n, r) => n + r.steps, 0)))
' "$1"
}

run_gate "$WORK/absent"
check "no corpus directory exits 2, not 0" 2 "$RC" "there is no corpus to replay"

mkdir -p "$WORK/bare"
run_gate "$WORK/bare"
check "no manifest exits 2, not 0" 2 "$RC" "says nothing about itself"

mkdir -p "$WORK/rowless"
printf '%s\n' '{ "goldens": [] }' > "$WORK/rowless/manifest.json"
run_gate "$WORK/rowless"
check "a manifest with no golden beside it exits 2, not 0" 2 "$RC" "the glob matched nothing"

fixture "$WORK/clean"
run_gate "$WORK/clean"
check "a golden that replays exits 0" 0 "$RC" "replayed clean"
check "the clean line counts what the replay consumed" 0 "$RC" \
	"1 golden(s), $(steps_in "$WORK/clean/manifest.json") step(s) replayed clean"

fixture "$WORK/orphaned"
cp "$ROOT"/test/golden/*.itf.json "$WORK/orphaned/"
run_gate "$WORK/orphaned"
check "a golden no manifest row names is a finding" 1 "$RC" "with no manifest row"

fixture "$WORK/readonly"
chmod -R a-w "$WORK/readonly"
run_gate "$WORK/readonly"
chmod -R u+w "$WORK/readonly"
check "a corpus it cannot write to still replays clean" 0 "$RC" "replayed clean"

fixture "$WORK/tampered"
TAMPERED="$(node -e '
const fs = require("fs")
const doc = JSON.parse(fs.readFileSync(process.argv[1], "utf8"))
const lastStep = doc.vars.find((v) => v.endsWith("::lastStep"))
const at = doc.states.findIndex(
	(s) => s[lastStep].tag === "Decided" && s[lastStep].value.event.tag === "TicketCreated",
)
if (at < 0) throw new Error("the golden decides no release")
doc.states[at][lastStep].value.event.value.content = { "#bigint": "999999" }
fs.writeFileSync(process.argv[1], JSON.stringify(doc, null, 2) + "\n")
process.stdout.write(String(at))
' "$WORK/tampered/$GOLDEN.itf.json")"
run_gate "$WORK/tampered"
check "a decision that is not the model's is a finding" 1 "$RC" "the decision diverged"
grep -qF "$GOLDEN state $TAMPERED" "$OUT" || {
	echo "FAIL - the finding did not name the golden and the state a reader has to open"
	fail=$((fail + 1))
}

fixture "$WORK/refused"
node -e '
const fs = require("fs")
const path = process.argv[1]
const doc = JSON.parse(fs.readFileSync(path, "utf8"))
const tickets = doc.vars.find((v) => v.endsWith("::tickets"))
const [[, ticket]] = doc.states.find((s) => s[tickets]["#map"].length > 0)[tickets]["#map"]
doc.states[0][tickets] = { "#map": [[{ "#bigint": "99" }, ticket]] }
fs.writeFileSync(path, JSON.stringify(doc, null, 2) + "\n")
' "$WORK/refused/$GOLDEN.itf.json"
run_gate "$WORK/refused"
check "an initial state the bundle refuses is a finding" 1 "$RC" "came back false"
grep -qF "ticketIdsWellFormed" "$OUT" || {
	echo "FAIL - the finding did not name the leaf that came back false"
	fail=$((fail + 1))
}

done_ "check-conformance.test.sh"

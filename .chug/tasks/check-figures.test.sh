#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/check-figures.sh"
BARE="$(mktemp -d)"
trap 'rm -rf "$WORK" "$BARE"' EXIT

R="$WORK/repo"

run_in() {
	_dir="$1"
	shift
	OUT="$WORK/.out"
	set +e
	(cd "$_dir" && "$SUT" "$@") >"$OUT" 2>&1
	RC=$?
	set -e
}

gate_saying() {
	fresh_repo "$R"
	{
		printf '%s\n' '#!/bin/sh'
		printf '# %s\n' "$@"
		printf '%s\n' 'exit 0'
	} > "$R/gate.sh"
	git -C "$R" add -A
	run_in "$R"
}

doc_saying() {
	fresh_repo "$R"
	printf '%s\n' "$@" > "$R/NOTES.md"
	git -C "$R" add -A
	run_in "$R"
}

gate_saying 'the model run is ~50s, so it goes last.'
check "a duration in a comment is a finding" 1 "$RC" "50s — a duration"

gate_saying 'this makes the convention a rule, in fifteen lines.'
check "a spelled quantity is a finding" 1 "$RC" "fifteen — a spelled quantity"

gate_saying 'the scan covers 39 tracked files.'
check "a numeral with its measure noun is a finding" 1 "$RC" "39 files — a measured count"

gate_saying 'asking git per token costs three seconds on this tree.'
check "a small spelled duration is a finding" 1 "$RC" "three seconds — a measured count"

doc_saying 'It enables the eight plugins listed elsewhere.'
check "a figure in markdown is a finding" 1 "$RC" "eight — a spelled quantity"

gate_saying 'quint 0.32.0 is pinned. jscpd v5, dash 0.5 and bash 5.2 diverge,' \
	'measured 2026-08-08. The per-suite cap defaults to 300.'
check "pins, dates and thresholds are silent" 0 "$RC" "0 finding(s)"

fresh_repo "$R"
printf '%s\n' '#!/bin/sh' 'msg="took fifty seconds, about 50s"' > "$R/gate.sh"
git -C "$R" add -A
run_in "$R"
check "a figure in code is not a claim" 0 "$RC" "0 finding(s)"

gate_saying 'a check helper, a temp dir, a trap, two counters. Three checks, one pass.'
check "a small enumeration is silent" 0 "$RC" "0 finding(s)"

doc_saying '2. Read the files it touches in full, not just the hunks.'
check "an ordered list marker is silent" 0 "$RC" "0 finding(s)"

doc_saying 'Before:' '```sh' '# the model run is ~50s and fifteen lines long' '```'
check "a fenced block is silent" 0 "$RC" "0 finding(s)"

gate_saying 'the two lines after it bind inside the if.'
check "a small count of a countable noun is silent" 0 "$RC" "0 finding(s)"

fresh_repo "$R"
mkdir -p "$R/model"
printf '%s\n' '#!/bin/sh' 'exit 0' > "$R/gate.sh"
printf '%s\n' '/// the eight witness modules' > "$R/model/domain.qnt"
git -C "$R" add -A
run_in "$R"
check "a model doc comment is in the default corpus" 1 "$RC" "eight — a spelled quantity"
fresh_repo "$R"
mkdir -p "$R/model"
printf '%s\n' 'val note = "eight witness modules"' > "$R/model/domain.qnt"
git -C "$R" add -A
run_in "$R"
check "a model line that is not a comment is not read" 0 "$RC" "0 finding(s)"

fresh_repo "$R"
printf '%s\n' '#!/bin/sh' 'exit 0' > "$R/gate.sh"
git -C "$R" add -A
printf '%s\n' 'Measured at fifty seconds, 2026-08-08.' > "$R/notes.md"
run_in "$R"
check "an untracked file is out of the default corpus" 0 "$RC" "0 finding(s)"
run_in "$R" notes.md
check "naming a file scans it though it is untracked" 1 "$RC" "fifty — a spelled quantity"

fresh_repo "$R"
printf '%s\n' 'It ran in fifteen lines.' > "$R/a note.md"
git -C "$R" add -A
run_in "$R"
check "a path with a space is scanned" 1 "$RC" "a note.md"

fresh_repo "$R"
printf '%s\n' '{}' > "$R/package.json"
git -C "$R" add -A
run_in "$R"
check "an empty corpus exits 2, not 0" 2 "$RC" "glob matched nothing"

run_in "$BARE"
check "outside a git checkout exits 2, not 0" 2 "$RC" "LINTER ERROR"

done_ "check-figures.test.sh"

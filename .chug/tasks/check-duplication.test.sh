#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/check-duplication.sh"
ROOT="$(cd "$HERE/../.." && pwd)"

R="$WORK/repo"
BIN="$WORK/bin"
mkdir -p "$BIN"
for t in git mktemp grep sed rm awk; do ln -sf "$(command -v "$t")" "$BIN/$t"; done

stub_repo() {
	fresh_repo "$R"
	mkdir -p "$R/node_modules/.bin"
	printf '#!/bin/sh\nprintf "%%b\\n" "%s"\nexit %s\n' "$2" "$1" \
		> "$R/node_modules/.bin/jscpd"
	chmod +x "$R/node_modules/.bin/jscpd"
	printf 'placeholder\n' > "$R/README.md"
	git -C "$R" add -A
}

run_in_repo() {
	set +e
	(cd "$R" && PATH="$BIN" "$SUT") > "$OUT" 2>&1
	RC=$?
	set -e
}

stub_repo 0 "Found 0 clones.\nTotal:            7      420     3600      0"
run_in_repo
check "no clones exits 0" 0 "$RC" "no clones (7 files)"

stub_repo 1 "Found 2 clones."
run_in_repo
check "clones exit 1" 1 "$RC" "clones found"
check "the finding's remedy is to extract the shared part" 1 "$RC" "Extract the shared part and call it from each place."
refute "the finding offers no way to mark a clone instead" 1 "$RC" "jscpd:ignore"

stub_repo 1 "npm ERR! network request failed"
run_in_repo
check "no verdict in the output exits 2, not 1" 2 "$RC" "produced no verdict"

stub_repo 0 "some unrelated chatter"
run_in_repo
check "a silent success exits 2, not 0" 2 "$RC" "produced no verdict"

stub_repo 0 "Found 0 clones.\nTotal:            0        0        0      0"
run_in_repo
check "a verdict over an empty scan exits 2, not 0" 2 "$RC" "the scan measured nothing"

stub_repo 0 "Found 0 clones.\nnothing that parses as a table"
run_in_repo
check "an unreadable table exits 2, not 0" 2 "$RC" "the scan measured nothing"

fresh_repo "$R"
printf 'placeholder\n' > "$R/README.md"
git -C "$R" add -A
run_in_repo
check "no local jscpd exits 2" 2 "$RC" "no local jscpd"

nested_repo() {
	fresh_repo "$1"
	mkdir -p "$1/.chug/tasks" "$1/.claude/worktrees/w/.chug/tasks" \
		"$1/node_modules/.bin"
	ln -s "$ROOT/node_modules/.bin/jscpd" "$1/node_modules/.bin/jscpd"
	p=1
	while [ "$p" -le "$2" ]; do
		i=0
		{
			printf '%s\n' '#!/bin/sh'
			while [ "$i" -lt 40 ]; do
				printf 'printf "%%s\\n" "harness %s, step %s"\n' "$p" "$i"
				i=$((i + 1))
			done
		} > "$1/.chug/tasks/thing$p.sh"
		cp "$1/.chug/tasks/thing$p.sh" \
			"$1/.claude/worktrees/w/.chug/tasks/thing$p.sh"
		p=$((p + 1))
	done
	git -C "$1" add .chug
}

run_unstubbed() {
	set +e
	(cd "$1" && "$SUT") > "$OUT" 2>&1
	RC=$?
	set -e
}

N="$WORK/nested"
nested_repo "$N" 3
run_unstubbed "$N"
check "the control: a nested copy is a clone when nothing excludes it" 1 "$RC" "clones found"

cp "$ROOT/.jscpd.json" "$N/.jscpd.json"
run_unstubbed "$N"
check "this tree's ignore list excludes a nested checkout" 0 "$RC" "no clones"
check "the clean line counts the scan, not the directory" 0 "$RC" "no clones (3 files)"

set +e
(cd "$WORK" && "$SUT") > "$OUT" 2>&1
RC=$?
set -e
check "outside a git checkout exits 2, not 0" 2 "$RC" "LINTER ERROR"

done_ "check-duplication.test.sh"

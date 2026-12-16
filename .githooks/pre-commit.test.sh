#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/../.chug/tasks/_suite.sh"
SUT="$HERE/pre-commit"

R="$WORK/repo"

hook_gates() { grep -o '\./\.chug/tasks/[a-z-]*\.sh' "$SUT" | sed 's|.*/||; s|\.sh$||'; }

if [ -z "$(hook_gates)" ]; then
	echo "pre-commit.test.sh: no gate calls found in $SUT; the fixture would stub nothing"
	exit 2
fi

stub_repo() {
	fresh_repo "$R"
	mkdir -p "$R/.chug/tasks"
	for gate in $(hook_gates); do
		printf '#!/bin/sh\nexit 0\n' > "$R/.chug/tasks/$gate.sh"
		chmod +x "$R/.chug/tasks/$gate.sh"
	done
	printf '#!/bin/sh\necho stub doc-lint spoke\nexit %s\n' "$1" > "$R/.chug/tasks/doc-lint.sh"
	chmod +x "$R/.chug/tasks/doc-lint.sh"
	git -C "$R" add -A
}

run_hook() {
	OUT="$WORK/.out"
	set +e
	(cd "$R" && "$SUT") >"$OUT" 2>&1
	RC=$?
	set -e
}

stub_repo 0
run_hook
check "clean gates allow the commit" 0 "$RC" "clean"

stub_repo 1
run_hook
check "a finding rejects the commit" 1 "$RC" "REJECTED by doc-lint"
check "the gate's output is shown to the author" 1 "$RC" "stub doc-lint spoke"

stub_repo 2
run_hook
check "could-not-run does not block the commit" 0 "$RC" "could not run"
check "could-not-run still names the full check" 0 "$RC" "just check"

stub_repo 1
: > "$R/.git/MERGE_HEAD"
run_hook
check "a merge in progress skips the hook" 0 "$RC" "MERGE_HEAD present"
rm -f "$R/.git/MERGE_HEAD"

stub_repo 0
rm -f "$R/.chug/tasks/check-gates.sh"
git -C "$R" add -A
run_hook
check "a missing named gate stops the commit" 2 "$RC" "check-gates.sh is missing"
check "the count of unrunnable gates is reported" 2 "$RC" "1 gate(s) named but not runnable"

stub_repo 0
chmod -x "$R/.chug/tasks/check-comments.sh"
git -C "$R" add -A
run_hook
check "a non-executable named gate stops the commit" 2 "$RC" "check-comments.sh is not executable"

stub_repo 1
rm -f "$R/.chug/tasks/check-gates.sh"
git -C "$R" add -A
run_hook
check "both conditions keep the stricter verdict" 2 "$RC" "1 gate(s) named but not runnable"
check "the rejection is still reported beside it" 2 "$RC" "1 gate(s) rejected this commit"

OUT="$WORK/.out"
set +e
(cd "$WORK" && "$SUT") >"$OUT" 2>&1
RC=$?
set -e
check "outside a checkout the hook fails open" 0 "$RC" "skipping"

done_ "pre-commit.test.sh"

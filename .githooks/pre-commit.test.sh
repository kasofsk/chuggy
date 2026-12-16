#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/../.chug/tasks/_suite.sh"
SUT="$HERE/pre-commit"
STRIPPER="$HERE/../.chug/tasks/strip-comments.sh"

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
	printf '#!/bin/sh\nexec "%s" "$@"\n' "$STRIPPER" > "$R/.chug/tasks/strip-comments.sh"
	chmod +x "$R/.chug/tasks/doc-lint.sh" "$R/.chug/tasks/strip-comments.sh"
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
chmod -x "$R/.chug/tasks/check-figures.sh"
git -C "$R" add -A
run_hook
check "a non-executable named gate stops the commit" 2 "$RC" "check-figures.sh is not executable"

stub_repo 1
rm -f "$R/.chug/tasks/check-gates.sh"
git -C "$R" add -A
run_hook
check "both conditions keep the stricter verdict" 2 "$RC" "1 gate(s) named but not runnable"
check "the rejection is still reported beside it" 2 "$RC" "1 gate(s) rejected this commit"

commit_hook() {
	OUT="$WORK/.out"
	set +e
	git -C "$R" -c core.hooksPath="$HERE" commit -q "$@" -m change >"$OUT" 2>&1
	RC=$?
	set -e
}

shown() { printf '%s\n' "$2" > "$WORK/.want"; cmp -s "$1" "$WORK/.want"; }

stub_repo 0
git -C "$R" commit -q --no-verify -m baseline
printf 'export const a = 1; // a note\n' > "$R/a.ts"
git -C "$R" add a.ts
commit_hook
check "a staged comment is stripped before the commit" 0 "$RC" "1 of 1 staged file(s) in scope stripped"
git -C "$R" show HEAD:a.ts > "$WORK/.shown"
if shown "$WORK/.shown" "export const a = 1;"; then RC=0; else RC=1; fi
check "the commit carries the file without its comment" 0 "$RC" "stripped"
if shown "$R/a.ts" "export const a = 1;" && [ -z "$(git -C "$R" status --porcelain)" ]; then RC=0; else RC=1; fi
check "a file with no unstaged changes is stripped in the working copy too" 0 "$RC" "stripped"

printf '/* staged */\nexport const a = 2;\n' > "$R/a.ts"
git -C "$R" add a.ts
printf '/* staged */\nexport const a = 3; // unstaged\n' > "$R/a.ts"
commit_hook
check "a file with unstaged changes is stripped in the index only" 0 "$RC" "a.ts: stripped in the index only"
git -C "$R" show HEAD:a.ts > "$WORK/.shown"
if shown "$WORK/.shown" "export const a = 2;" && shown "$R/a.ts" "/* staged */
export const a = 3; // unstaged"; then RC=0; else RC=1; fi
check "its working copy keeps the unstaged changes and their comments" 0 "$RC" "stripped in the index only"
git -C "$R" checkout -q -- a.ts

printf 'export const a = 4; // through -a\n' > "$R/a.ts"
commit_hook -a
git -C "$R" show HEAD:a.ts > "$WORK/.shown"
if shown "$WORK/.shown" "export const a = 4;" && shown "$R/a.ts" "export const a = 4;" &&
	[ -z "$(git -C "$R" status --porcelain)" ]; then RC=0; else RC=1; fi
check "a commit -a strips what it carries and leaves the status clean" 0 "$RC" "1 of 1 staged file(s) in scope stripped"

printf 'export const a = 5; // through a path\n' > "$R/a.ts"
commit_hook a.ts
check "a path-limited commit brings the index in line with what it committed" 0 "$RC" "1 committed file(s) brought into the index stripped"
git -C "$R" show HEAD:a.ts > "$WORK/.shown"
git -C "$R" show :a.ts > "$WORK/.index"
if shown "$WORK/.shown" "export const a = 5;" && shown "$WORK/.index" "export const a = 5;" &&
	shown "$R/a.ts" "export const a = 5;" && [ -z "$(git -C "$R" status --porcelain)" ]; then RC=0; else RC=1; fi
check "a path-limited commit leaves the index and status clean" 0 "$RC" "brought into the index stripped"

printf 'export const a = 6; // through a path\n' > "$R/a.ts"
printf 'export const d = 1; // staged, not carried\n' > "$R/d.ts"
git -C "$R" add d.ts
commit_hook a.ts
git -C "$R" show :d.ts > "$WORK/.index"
if shown "$WORK/.index" "export const d = 1; // staged, not carried" &&
	[ "$(git -C "$R" status --porcelain)" = "A  d.ts" ]; then RC=0; else RC=1; fi
check "a staged file a path-limited commit does not carry keeps what was staged" 0 "$RC" "1 committed file(s)"
git -C "$R" rm -q --cached d.ts
rm -f "$R/d.ts"

printf '// not carried\nexport const b = 1;\n' > "$R/b.ts"
commit_hook --allow-empty
check "a commit with nothing staged strips nothing" 0 "$RC" "0 of 0 staged file(s) in scope stripped"
if shown "$R/b.ts" "// not carried
export const b = 1;"; then RC=0; else RC=1; fi
check "a commented file the commit does not carry is left as it is" 0 "$RC" "0 of 0"
rm -f "$R/b.ts"

printf 'export const c = 1; // during a merge\n' > "$R/c.ts"
git -C "$R" add c.ts
: > "$R/.git/MERGE_HEAD"
run_hook
check "a merge in progress still strips" 0 "$RC" "1 of 1 staged file(s) in scope stripped"
rm -f "$R/.git/MERGE_HEAD"
git -C "$R" show :c.ts > "$WORK/.shown"
if shown "$WORK/.shown" "export const c = 1;"; then RC=0; else RC=1; fi
check "the merge's index carries the file stripped" 0 "$RC" "1 of 1"

stub_repo 0
printf 'if then\n' > "$R/broken.sh"
git -C "$R" add broken.sh
run_hook
check "a file the stripper cannot read refuses the commit" 2 "$RC" "COULD NOT READ broken.sh"
check "the refusal names its remedy" 2 "$RC" "make its parser accept the file and commit again"

stub_repo 0
printf '#!/bin/sh\necho "strip-comments: COULD NOT RUN — Install with npm ci."\nexit 2\n' > "$R/.chug/tasks/strip-comments.sh"
git -C "$R" add -A
run_hook
check "a stripper that could not run refuses the commit" 2 "$RC" "pre-commit: REFUSED"
check "the stripper's remedy is shown" 2 "$RC" "Install with npm ci."
refute "a refused strip runs no gate" 2 "$RC" "pre-commit: clean"

OUT="$WORK/.out"
set +e
(cd "$R" && "$HERE/post-commit") >"$OUT" 2>&1
RC=$?
set -e
check "after the commit, a stripper that could not run names its remedy" 0 "$RC" "strip-comments.sh --committed"

OUT="$WORK/.out"
set +e
(cd "$WORK" && "$SUT") >"$OUT" 2>&1
RC=$?
set -e
check "outside a checkout the hook fails open" 0 "$RC" "skipping"

done_ "pre-commit.test.sh"

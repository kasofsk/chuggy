#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/../tasks/_suite.sh"
SUT="$HERE/pre-commit"
STRIPPER="$HERE/../tasks/strip-comments.sh"

R="$WORK/repo"

stub_repo() {
	fresh_repo "$R"
	mkdir -p "$R/.chug/tasks"
	printf '#!/bin/sh\nexec "%s" "$@"\n' "$STRIPPER" > "$R/.chug/tasks/strip-comments.sh"
	printf '#!/bin/sh\necho stub doc-lint ran\nexit 1\n' > "$R/.chug/tasks/doc-lint.sh"
	chmod +x "$R/.chug/tasks/strip-comments.sh" "$R/.chug/tasks/doc-lint.sh"
	git -C "$R" add -A
	git -C "$R" commit -q --no-verify -m baseline
}

commit_hook() {
	OUT="$WORK/.out"
	set +e
	git -C "$R" -c core.hooksPath="$HERE" commit -q "$@" -m change >"$OUT" 2>&1
	RC=$?
	set -e
}

shown() { printf '%s\n' "$2" > "$WORK/.want"; cmp -s "$1" "$WORK/.want"; }

stub_repo
printf 'export const a = 1; // a note\n' > "$R/a.ts"
printf '# Notes\n\nA line  \n' > "$R/notes.md"
git -C "$R" add a.ts notes.md
commit_hook
check "a worker's commit strips what it carries" 0 "$RC" "1 of 1 staged file(s) in scope stripped"
refute "the hook runs no gate" 0 "$RC" "stub doc-lint ran"
git -C "$R" show HEAD:a.ts > "$WORK/.shown"
if shown "$WORK/.shown" "export const a = 1;" && [ -z "$(git -C "$R" status --porcelain)" ]; then RC=0; else RC=1; fi
check "the commit lands without the comment, and the working copy follows" 0 "$RC" "stripped"

printf 'export const a = 2; // through a path\n' > "$R/a.ts"
commit_hook a.ts
git -C "$R" show HEAD:a.ts > "$WORK/.shown"
git -C "$R" show :a.ts > "$WORK/.index"
if shown "$WORK/.shown" "export const a = 2;" && shown "$WORK/.index" "export const a = 2;" &&
	shown "$R/a.ts" "export const a = 2;" && [ -z "$(git -C "$R" status --porcelain)" ]; then RC=0; else RC=1; fi
check "a path-limited commit leaves the index and status clean" 0 "$RC" "1 committed file(s) brought into the index stripped"

printf '// not carried\nexport const b = 1;\n' > "$R/b.ts"
commit_hook --allow-empty
check "a commit with nothing staged strips nothing" 0 "$RC" "0 of 0 staged file(s) in scope stripped"
if shown "$R/b.ts" "// not carried
export const b = 1;"; then RC=0; else RC=1; fi
check "a commented file the commit does not carry is left as it is" 0 "$RC" "0 of 0"
rm -f "$R/b.ts"

printf '#!/bin/sh\necho "strip-comments: COULD NOT RUN — Install with npm ci."\nexit 2\n' > "$R/.chug/tasks/strip-comments.sh"
printf 'export const c = 1;\n' > "$R/c.ts"
git -C "$R" add -A
commit_hook
check "a stripper that could not run refuses the commit, naming its remedy" 1 "$RC" "Install with npm ci."

done_ "pre-commit.test.sh"

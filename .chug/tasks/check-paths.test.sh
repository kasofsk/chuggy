#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/check-paths.sh"
NOREPO="$(mktemp -d)"
trap 'rm -rf "$WORK" "$NOREPO"' EXIT

R="$WORK/repo"

run_in() {
	_dir="$1"
	shift
	OUT="$WORK/.out"
	set +e
	(cd "$_dir" && "$SUT" "$@") > "$OUT" 2>&1
	RC=$?
	set -e
}

seeded_repo() {
	fresh_repo "$R"
	mkdir -p "$R/.chug/tasks"
	printf '#!/bin/sh\n' > "$R/.chug/tasks/real.sh"
	printf '# chuggy\n' > "$R/README.md"
	git -C "$R" add -A
	git -C "$R" commit -qm seed
}

cite() {
	printf '%s\n' "$@" > "$R/notes.md"
	git -C "$R" add -A
}

seeded_repo
cite 'The gate is `.chug/tasks/real.sh` and it runs.'
run_in "$R"
check "a resolving path is clean" 0 "$RC" "0 finding(s)"

seeded_repo
cite 'See `.chug/tasks/missing.sh` for the details.'
run_in "$R"
check "a missing path under a tracked root is a finding" 1 "$RC" "notes.md:1: .chug/tasks/missing.sh"

seeded_repo
mkdir -p "$R/.chug/tasks/ui"
printf 'export const x = 1\n' > "$R/.chug/tasks/ui/Pill.tsx"
printf '%s\n' 'import { x } from "./ui/Pill.tsx"' > "$R/.chug/tasks/draw.tsx"
git -C "$R" add -A
run_in "$R"
check "a relative token resolves beside the file that writes it" 0 "$RC" "0 finding(s)"

seeded_repo
printf '%s\n' '# it runs ./.chug/tasks/real.sh' > "$R/.chug/tasks/caller.sh"
git -C "$R" add -A
run_in "$R"
check "a relative token still resolves against the root" 0 "$RC" "0 finding(s)"

seeded_repo
mkdir -p "$R/ui"
printf 'a console\n' > "$R/ui/README.md"
printf '%s\n' 'import { x } from "./ui/Missing.tsx"' > "$R/.chug/tasks/draw.tsx"
git -C "$R" add -A
run_in "$R"
check "a relative token that resolves nowhere is a finding" 1 "$RC" "ui/Missing.tsx"

seeded_repo
cite 'Gate scripts live in `.chug/tasks/`.'
run_in "$R"
check "a directory with a file beneath it resolves" 0 "$RC" "0 finding(s)"

seeded_repo
mkdir -p "$R/docs"
printf 'gone\n' > "$R/docs/policy.md"
git -C "$R" add -A
git -C "$R" commit -qm add-docs
git -C "$R" rm -q docs/policy.md
git -C "$R" commit -qm drop-docs
cite 'The policy is in `docs/policy.md`.'
run_in "$R"
check "a deleted path is a finding" 1 "$RC" "deleted from this tree"

cite 'Everything under `docs/reference/style.md` is gone.'
run_in "$R"
check "a path under a deleted directory is a finding" 1 "$RC" "which this tree deleted"

seeded_repo
cite 'Compare `src/main/java/App.java`, and the read/write split, and and/or.'
run_in "$R"
check "a path that was never ours is not judged" 0 "$RC" "0 finding(s)"

seeded_repo
cite 'Handled by `.chug/nope/*.sh` and `.chug/nope/{a,b}.sh`.'
run_in "$R"
check "a glob prefix is not a claim" 0 "$RC" "0 finding(s)"

seeded_repo
printf '%s\n' 'run .chug/tasks/fixture-only.sh' > "$R/.chug/tasks/real.test.sh"
git -C "$R" add -A
run_in "$R"
check "a suite's fixture paths are not claims" 0 "$RC" "0 finding(s)"

printf '%s\n' '# It replaces `.chug/tasks/vanished.sh`.' 'run docs/fixture/x.md' \
	> "$R/.chug/tasks/real.test.sh"
git -C "$R" add -A
run_in "$R"
check "a suite's comment IS a claim" 1 "$RC" "real.test.sh:1: .chug/tasks/vanished.sh"

seeded_repo
cite 'A finding lives here: `.chug/tasks/missing.sh`.'
run_in "$R" README.md
check "an argument scans only that file" 0 "$RC" "in 1 file(s)"

run_in "$NOREPO"
check "outside a git checkout exits 2, not 0" 2 "$RC" "LINTER ERROR"

fresh_repo "$R"
run_in "$R"
check "no tracked files exits 2, not 0" 2 "$RC" "LINTER ERROR"

done_ "check-paths.test.sh"

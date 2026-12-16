#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/doc-lint.sh"
BARE="$(mktemp -d)"
trap 'rm -rf "$WORK" "$BARE"' EXIT

git -C "$WORK" init -q -b main
git -C "$WORK" config user.email t@example.com
git -C "$WORK" config user.name t

run() {
	OUT="$WORK/.out"
	set +e
	(cd "$WORK" && "$SUT" "$@") >"$OUT" 2>&1
	RC=$?
	set -e
}

mkdir -p "$WORK/docs/guide" "$WORK/docs/reference"
printf '# Sibling\n\nContent.\n' > "$WORK/docs/guide/sibling.md"

cat > "$WORK/docs/guide/good.md" <<'EOF'
# Good doc

See [the sibling](sibling.md) for context.

```sh
echo "fenced hashes are ignored: #notaheading"
```
EOF
run docs/guide/good.md
check "clean doc passes" 0 "$RC" "0 error(s)"

run docs/guide/good.md
check "fenced content is not linted" 0 "$RC" "0 error(s)"

printf '# Trailing   \n\nBody.\n' > "$WORK/docs/reference/trailing.md"
run docs/reference/trailing.md
check "trailing whitespace warns, does not fail" 0 "$RC" "warn"

printf 'not markdown\n' > "$WORK/docs/reference/notes.txt"
run docs/reference/notes.txt
check "a non-markdown argument is skipped" 0 "$RC" "nothing to lint"

run docs/guide/good.md docs/guide/deleted.md
check "the tally counts the docs that were read" 0 "$RC" "across 1 file(s)"

printf '#Heading with no space\n\nBody.\n' > "$WORK/docs/reference/nospace.md"
run docs/reference/nospace.md
check "heading without a space fails" 1 "$RC" "heading needs a space after #"

printf '# Open\n\n```sh\necho unclosed\n' > "$WORK/docs/reference/unclosed.md"
run docs/reference/unclosed.md
check "unclosed fence fails" 1 "$RC" "unclosed code fence"

printf '# Broken\n\n[gone](./does-not-exist.md)\n' > "$WORK/docs/reference/broken.md"
run docs/reference/broken.md
check "broken relative link fails and names the target" 1 "$RC" "does-not-exist.md"

printf '# External\n\n[site](https://example.com) and [mail](mailto:a@b.c)\n' \
	> "$WORK/docs/reference/external.md"
run docs/reference/external.md
check "external and mailto links are skipped" 0 "$RC" "0 error(s)"

printf '# Anchor\n\n[up](#anchor-only)\n' > "$WORK/docs/reference/anchor.md"
run docs/reference/anchor.md
check "anchor-only link is skipped" 0 "$RC" "0 error(s)"

git -C "$WORK" add -A
run
check "whole-tree mode lints every tracked doc" 1 "$RC" "unclosed code fence"

OUT="$WORK/.out"
set +e
(cd "$WORK" && "$SUT" --emit-links docs/guide/good.md) >"$OUT" 2>&1
RC=$?
set -e
check "--emit-links normalizes to a repo-relative path" 0 "$RC" "docs/guide/sibling.md"

set +e
(cd "$WORK" && "$SUT" --emit-links docs/reference/broken.md) >"$OUT" 2>&1
RC=$?
set -e
check "--emit-links does not judge a dangling target" 0 "$RC" "does-not-exist.md"

OUT="$BARE/.out"
set +e
(cd "$BARE" && "$SUT") >"$OUT" 2>&1
RC=$?
set -e
check "outside a git checkout exits 2, not 0" 2 "$RC" "LINTER ERROR"

done_ "doc-lint.test.sh"

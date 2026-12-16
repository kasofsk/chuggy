#!/bin/sh
# Every comment in the tree's code, reported or removed, and a stripped copy of
# a tree proved to read as the tree does. `strip-comments.scope.json` is the
# scope and `strip-comments.ts` the logic, both beside this file.
#
# Usage:
#   .chug/tasks/strip-comments.sh --check [<file>...]
#   .chug/tasks/strip-comments.sh --write [<file>...]
#   .chug/tasks/strip-comments.sh --compare <tree> <stripped-tree>
#
# Exits 0 clean, 1 on a finding, 2 when it could not run. Two is not a pass.
set -eu
export LC_ALL=C

here="$(cd "$(dirname "$0")" && pwd)"
tools="$(cd "$here/../.." && pwd)"

if ! command -v node >/dev/null 2>&1; then
	echo "strip-comments: COULD NOT RUN — no node, so nothing can parse the tree"
	exit 2
fi
for package in typescript prettier sh-syntax yaml @fluent/syntax lightningcss; do
	if [ ! -f "$tools/node_modules/$package/package.json" ]; then
		echo "strip-comments: COULD NOT RUN — no $package in node_modules. Install with \`npm ci\`."
		exit 2
	fi
done

if [ "${1:-}" != "--compare" ]; then
	root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
	if [ -z "$root" ]; then
		echo "strip-comments: COULD NOT RUN — not a git checkout, so there is no scope to read"
		exit 2
	fi
	cd "$root"
fi

set +e
node "$here/strip-comments.ts" "$@"
rc=$?
set -e
case "$rc" in
0 | 1) exit "$rc" ;;
*) exit 2 ;;
esac

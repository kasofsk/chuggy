#!/bin/sh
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

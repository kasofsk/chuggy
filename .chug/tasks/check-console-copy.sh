#!/bin/sh
set -eu
export LC_ALL=C

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "check-console-copy: LINTER ERROR — not a git checkout" >&2
	exit 2
fi
cd "$root" || exit 2

if ! command -v node >/dev/null 2>&1; then
	echo "check-console-copy: LINTER ERROR — no node, so the catalog cannot be read"
	exit 2
fi
if [ ! -f node_modules/@fluent/syntax/package.json ]; then
	echo "check-console-copy: LINTER ERROR — no @fluent/syntax in node_modules. Install with \`npm ci\`."
	exit 2
fi

set +e
node ui/chuggy-ui/tools/copyCatalog.ts --check
rc=$?
set -e
case "$rc" in
0) ;;
1) exit 1 ;;
*) exit 2 ;;
esac

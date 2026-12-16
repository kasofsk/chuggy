#!/bin/sh
set -eu
export LC_ALL=C

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "check-console: LINTER ERROR — not a git checkout" >&2
	exit 2
fi
cd "$root" || exit 2

if ! tracked="$(git ls-files 'ui/*/package.json')"; then
	echo "check-console: LINTER ERROR — could not list what is tracked under ui/"
	exit 2
fi

manifests=""
set -f
IFS='
'
for candidate in $tracked; do
	case "$candidate" in
	ui/*/*/*) continue ;;
	ui/*/package.json)
		manifests="$manifests$candidate
"
		;;
	esac
done
unset IFS
set +f

if [ -z "$manifests" ]; then
	echo "check-console: no console under ui/ builds, so there is nothing to run"
	exit 0
fi

for tool in node npm; do
	if ! command -v "$tool" >/dev/null 2>&1; then
		echo "check-console: LINTER ERROR — no $tool, so no console can be built"
		exit 2
	fi
done

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

optional_first="format"
mandatory="typecheck lint test build"
optional_last="render"
required="$optional_first $mandatory $optional_last"

declared_scripts() {
	node -e '
const fs = require("fs")
let manifest
try {
  manifest = JSON.parse(fs.readFileSync(process.argv[1], "utf8"))
} catch {
  console.log("UNREADABLE")
  process.exit(0)
}
const scripts = (manifest && manifest.scripts) || {}
for (const name of process.argv.slice(2)) {
  if (typeof scripts[name] === "string" && scripts[name].trim() !== "") {
    console.log(name)
  }
}
' "$@" 2>/dev/null || echo UNREADABLE
}

unresolved_packages() {
	node -e '
const fs = require("fs")
const path = require("path")
const ancestorsMax = 64
function installed(from, name) {
  let at = path.resolve(from)
  for (let step = 0; step < ancestorsMax; step += 1) {
    if (fs.existsSync(path.join(at, "node_modules", name, "package.json")))
      return true
    const up = path.dirname(at)
    if (up === at) return false
    at = up
  }
  return false
}
let manifest
try {
  manifest = JSON.parse(fs.readFileSync(process.argv[1], "utf8"))
} catch {
  process.exit(0)
}
const declared = [
  ...Object.keys((manifest && manifest.dependencies) || {}),
  ...Object.keys((manifest && manifest.devDependencies) || {}),
]
for (const name of declared) {
  if (!installed(process.argv[2], name)) console.log(name)
}
' "$@" 2>/dev/null || true
}

set -f
IFS='
'
set -- $manifests
unset IFS
set +f

findings=0
clean=0
consoles=0
unrun=0

for manifest in "$@"; do
	consoles=$((consoles + 1))
	dir="${manifest%/package.json}"
	unresolved="$(unresolved_packages "$manifest" "$dir")"
	if [ -n "$unresolved" ]; then
		echo "check-console: LINTER ERROR — $dir has no installed packages: $(printf '%s' "$unresolved" | tr '\n' ' ')"
		echo "check-console: install them with: npm ci --prefix $dir, or npm ci at the root of the tree the console is a workspace of"
		exit 2
	fi
	declared="$(declared_scripts "$manifest" $required)"
	case "$declared" in
	*UNREADABLE*)
		echo "ERROR $manifest: not readable as JSON, so no command can be taken from it"
		findings=$((findings + 1))
		continue
		;;
	esac
	findings_before=$findings
	for script in $required; do
		if ! printf '%s\n' "$declared" | grep -qx "$script"; then
			case " $mandatory " in
			*" $script "*)
				echo "ERROR $manifest: declares no \`$script\` script, so nothing runs one"
				findings=$((findings + 1))
				;;
			esac
			continue
		fi
		if [ "$script" = "$optional_last" ] && [ "$findings" -gt "$findings_before" ]; then
			echo "check-console: $dir $script not run, because a script before it failed"
			continue
		fi
		started="$(date +%s)"
		status=0
		(cd "$dir" && npm run --silent "$script") >"$work/out" 2>&1 || status=$?
		if [ "$status" -eq 0 ]; then
			outcome=ok
		elif [ "$status" -eq 2 ] && [ "$script" = "$optional_last" ]; then
			outcome="could not run"
		else
			outcome=failed
		fi
		echo "check-console: $dir $script took $(($(date +%s) - started))s, $outcome"
		if [ "$outcome" = ok ]; then
			clean=$((clean + 1))
		elif [ "$outcome" = "could not run" ]; then
			echo "check-console: LINTER ERROR — $dir: \`npm run $script\` could not run"
			sed 's/^/    /' "$work/out"
			unrun=$((unrun + 1))
		else
			echo "ERROR $dir: \`npm run $script\` failed"
			sed 's/^/    /' "$work/out"
			findings=$((findings + 1))
		fi
	done
done

if [ "$findings" -gt 0 ]; then
	echo "check-console: $findings finding(s) across $consoles built console(s)"
	exit 1
fi
if [ "$unrun" -gt 0 ]; then
	echo "check-console: $unrun script(s) could not run across $consoles built console(s)"
	exit 2
fi
echo "check-console: $clean script(s) clean across $consoles built console(s)"

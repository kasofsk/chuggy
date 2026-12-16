#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/check-console.sh"
BARE="$(mktemp -d)"
trap 'rm -rf "$WORK" "$BARE"' EXIT

R="$WORK/repo"
BIN="$WORK/bin"

fixture() {
	rm -rf "$R"
	mkdir -p "$R"
	git -C "$R" init -q -b main
	git -C "$R" config user.email t@example.com
	git -C "$R" config user.name t
}

console() {
	mkdir -p "$R/ui/$1"
	printf '%s\n' "$2" > "$R/ui/$1/package.json"
}

installed_package() {
	mkdir -p "$1/node_modules/$2"
	printf '%s\n' '{ "name": "'"$2"'", "version": "0.0.0" }' > "$1/node_modules/$2/package.json"
}

WHOLE='{ "name": "c", "version": "0.0.0", "private": true, "scripts": {
	"typecheck": "true", "lint": "true", "test": "true", "build": "true" } }'

seal() {
	git -C "$R" add -A
	OUT="$WORK/.out"
	set +e
	(cd "$R" && "$SUT") >"$OUT" 2>&1
	RC=$?
	set -e
}

stub_git() {
	rm -rf "$BIN"
	mkdir -p "$BIN"
	{
		printf '#!/bin/sh\n'
		printf 'if [ "$1" = rev-parse ]; then printf %s %s\n' '%s\\n' "$R"
		printf '\texit 0\nfi\n'
		[ -z "$1" ] || printf 'if [ "$1" = ls-files ]; then echo %s\n\texit 0\nfi\n' "$1"
		printf 'exit 1\n'
	} > "$BIN/git"
	chmod +x "$BIN/git"
}

refute() {
	if grep -qF "$2" "$OUT"; then
		echo "FAIL - $1: output was not to contain: $2"
		echo "----- output -----"; cat "$OUT"; echo "------------------"
		fail=$((fail + 1))
	else
		echo "ok   - $1"
		pass=$((pass + 1))
	fi
}

OUT="$BARE/.out"
set +e
(cd "$BARE" && "$SUT") >"$OUT" 2>&1
RC=$?
set -e
check "outside a git checkout exits 2, not 0" 2 "$RC" "not a git checkout"

fixture
mkdir -p "$R/ui/plain/app"
printf '%s\n' 'export const decide = () => 1' > "$R/ui/plain/app/decide.js"
seal
check "a console with no manifest is not this gate's" 0 "$RC" "nothing to run"

fixture
console built "$WHOLE"
seal
check "a console whose every script passes is clean" 0 "$RC" "script(s) clean"
check "the clean line counts the scripts this console ran" 0 "$RC" "4 script(s) clean across 1 built console(s)"
refute "and does not also say there was nothing to run" "nothing to run"

fixture
console built "$WHOLE"
console other "$WHOLE"
seal
check "the count is the run's, not the script list's" 0 "$RC" "8 script(s) clean across 2 built console(s)"

fixture
console built "$WHOLE"
mkdir -p "$R/ui/built/packages/shared"
printf '%s\n' '{ "name": "shared", "version": "0.0.0", "private": true }' \
	> "$R/ui/built/packages/shared/package.json"
seal
check "a manifest nested inside a console is not a second console" 0 "$RC" "4 script(s) clean across 1 built console(s)"

fixture
console built "$WHOLE"
seal
refute "a console without \`format\` is not asked for it" "declares no \`format\` script"

WITH_FORMAT='{ "name": "c", "version": "0.0.0", "private": true, "scripts": {
	"format": "true", "typecheck": "true", "lint": "true", "test": "true",
	"build": "true" } }'

fixture
console built "$WITH_FORMAT"
seal
check "a console that declares \`format\` has it run" 0 "$RC" "5 script(s) clean across 1 built console(s)"

fixture
console built '{ "name": "c", "version": "0.0.0", "private": true, "scripts": {
	"format": "echo boom; exit 1", "typecheck": "true", "lint": "true",
	"test": "true", "build": "true" } }'
seal
check "a declared \`format\` that fails is a finding like any other" 1 "$RC" "npm run format\` failed"

fixture
console built "$WHOLE"
seal
refute "a console without \`render\` is not asked for it" "declares no \`render\` script"

WITH_RENDER='{ "name": "c", "version": "0.0.0", "private": true, "scripts": {
	"typecheck": "true", "lint": "true", "test": "true", "build": "true",
	"render": "true" } }'

fixture
console built "$WITH_RENDER"
seal
check "a console that declares \`render\` has it run" 0 "$RC" "5 script(s) clean across 1 built console(s)"

fixture
console built '{ "name": "c", "version": "0.0.0", "private": true, "scripts": {
	"typecheck": "true", "lint": "true", "test": "true", "build": "true",
	"render": "echo case-failed; exit 1" } }'
seal
check "a \`render\` that fails is a finding" 1 "$RC" "npm run render\` failed"
check "and its own output is shown" 1 "$RC" "case-failed"

fixture
console built '{ "name": "c", "version": "0.0.0", "private": true, "scripts": {
	"typecheck": "true", "lint": "true", "test": "true", "build": "true",
	"render": "echo no-browser-here; exit 2" } }'
seal
check "a \`render\` that exits 2 could not run, and is not a pass" 2 "$RC" "npm run render\` could not run"
check "and its remedy is shown" 2 "$RC" "no-browser-here"
check "the could-not-run line counts it" 2 "$RC" "1 script(s) could not run across 1 built console(s)"
refute "and no console is reported clean" "script(s) clean"

fixture
console built '{ "name": "c", "version": "0.0.0", "private": true, "scripts": {
	"typecheck": "exit 2", "lint": "true", "test": "true", "build": "true" } }'
seal
check "any other script's 2 is a finding" 1 "$RC" "npm run typecheck\` failed"

fixture
console built '{ "name": "c", "version": "0.0.0", "private": true, "scripts": {
	"typecheck": "true", "lint": "true", "test": "true",
	"build": "exit 1", "render": "echo drew-it" } }'
seal
check "a failed build leaves \`render\` unrun" 1 "$RC" "render not run, because a script before it failed"
refute "so nothing it would print is shown" "drew-it"

fixture
console built '{ "name": "c", "version": "0.0.0", "private": true, "scripts": {
	"typecheck": "true", "lint": "echo boom; exit 1", "test": "true",
	"build": "true" } }'
seal
check "a script that fails is a finding" 1 "$RC" "npm run lint\` failed"
check "the failing run's own output is shown" 1 "$RC" "boom"
check "the finding line counts what it found" 1 "$RC" "1 finding(s) across 1 built console(s)"

ESLINT="$(cd "$HERE/../.." && pwd)/node_modules/.bin/eslint"
fixture
console built '{ "name": "c", "version": "0.0.0", "private": true, "type": "module",
	"scripts": { "typecheck": "true", "lint": "\"'"$ESLINT"'\" .", "test": "true",
	"build": "true" } }'
printf '%s\n' 'export default [{ rules: { "no-debugger": "error" } }];' > "$R/ui/built/eslint.config.js"
printf '%s\n' 'debugger;' > "$R/ui/built/stray.js"
seal
check "a console's own configuration lints it" 1 "$RC" "npm run lint\` failed"
check "with the rule that configuration names" 1 "$RC" "no-debugger"
check "over the console's own files" 1 "$RC" "stray.js"

timed() {
	if grep -qxE "check-console: ui/built $2 took [0-9]+s, $3" "$OUT"; then
		echo "ok   - $1"
		pass=$((pass + 1))
	else
		echo "FAIL - $1: no timing line for $2 ending $3"
		echo "----- output -----"; cat "$OUT"; echo "------------------"
		fail=$((fail + 1))
	fi
}

fixture
console built '{ "name": "c", "version": "0.0.0", "private": true, "scripts": {
	"typecheck": "true", "lint": "echo boom; exit 1", "test": "true",
	"build": "true" } }'
seal
check "a run with a failed script still exits 1" 1 "$RC" "npm run lint\` failed"
timed "a passing script's time is printed" typecheck ok
timed "a failed script's time is printed too" lint failed
timed "the scripts after a failure are timed" test ok
timed "the last script is timed" build ok
refute "a script the console does not declare is not timed" "ui/built format took"

fixture
console built '{ "name": "c", "version": "0.0.0", "private": true, "scripts": {
	"typecheck": "true", "lint": "true", "test": "true" } }'
seal
check "a script the manifest omits is a finding" 1 "$RC" "declares no \`build\` script"

fixture
console built 'not json at all'
seal
check "a manifest that is not JSON is a finding" 1 "$RC" "not readable as JSON"

DECLARING='{ "name": "c", "version": "0.0.0", "private": true,
	"dependencies": { "a-package-nobody-installed": "^1.0.0" },
	"scripts": { "typecheck": "true", "lint": "true", "test": "true",
	"build": "true" } }'

fixture
console built "$DECLARING"
seal
check "a console with no packages installed exits 2, not 0" 2 "$RC" "has no installed packages"
check "the error names the package that did not resolve" 2 "$RC" "a-package-nobody-installed"
check "the remedy names the directory" 2 "$RC" "npm ci --prefix ui/built"
refute "and no console is reported clean" "script(s) clean"

fixture
console built "$DECLARING"
installed_package "$R" a-package-nobody-installed
seal
check "a console installed at the root of its workspace is checked" 0 "$RC" "4 script(s) clean across 1 built console(s)"

fixture
console built "$WHOLE"
git -C "$R" add -A
stub_git ""
OUT="$WORK/.out"
set +e
(cd "$R" && PATH="$BIN:$PATH" "$SUT") >"$OUT" 2>&1
RC=$?
set -e
check "a listing that fails exits 2, not 0" 2 "$RC" "could not list what is tracked"
refute "and is not reported as a tree with no console" "nothing to run"

fixture
console built "$WHOLE"
git -C "$R" add -A
stub_git ui/built/package.json
printf '#!/bin/sh\nexit 0\n' > "$BIN/node"
chmod +x "$BIN/node"
OUT="$WORK/.out"
set +e
(cd "$R" && PATH="$BIN" "$SUT") >"$OUT" 2>&1
RC=$?
set -e
check "no npm on PATH exits 2, not 0" 2 "$RC" "no npm, so no console can be built"

done_ "check-console.test.sh"

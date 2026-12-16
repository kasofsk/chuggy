#!/bin/sh
set -eu
export LC_ALL=C

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "check-agent-lag: LINTER ERROR — not a git checkout" >&2
	exit 2
fi
cd "$root" || exit 2

whole_number() {
	case "$2" in
	*[!0-9]*)
		echo "check-agent-lag: LINTER ERROR — $1 is $2, not a whole number"
		return 1
		;;
	esac
}
releases_max="${CHUG_AGENT_LAG_RELEASES_MAX:-5}"
whole_number CHUG_AGENT_LAG_RELEASES_MAX "$releases_max" || exit 2
timeout_seconds="${CHUG_AGENT_LAG_TIMEOUT_SECONDS:-60}"
whole_number CHUG_AGENT_LAG_TIMEOUT_SECONDS "$timeout_seconds" || exit 2
registry="${CHUG_AGENT_LAG_REGISTRY:-https://registry.npmjs.org}"

dockerfile="images/worker/Dockerfile"
if [ ! -r "$dockerfile" ]; then
	echo "check-agent-lag: LINTER ERROR — cannot read $dockerfile"
	exit 2
fi

pin() {
	if [ "$(grep -c "^ARG $1=" "$dockerfile")" != 1 ]; then
		echo "check-agent-lag: LINTER ERROR — $dockerfile sets ARG $1 other than once" >&2
		return 1
	fi
	sed -n "s/^ARG $1=//p" "$dockerfile"
}
claude_pin="$(pin CLAUDE_CODE_VERSION)" || exit 2
codex_pin="$(pin CODEX_VERSION)" || exit 2

if ! command -v node >/dev/null 2>&1; then
	echo "check-agent-lag: LINTER ERROR — no node, so the registry cannot be read"
	exit 2
fi

report_behind() {
	node --input-type=module -e '
const [pin, registry, timeoutSeconds, ceilingPath, ceilingField, packagePath] = process.argv.slice(1)
const refuse = (why) => { console.log(why); process.exit(3) }
const stable = /^\d+\.\d+\.\d+$/
if (!stable.test(pin)) refuse("the pin " + pin + " is not a release")
const read = async (path, accept) => {
  const url = registry + path
  try {
    const response = await fetch(url, { headers: { accept }, signal: AbortSignal.timeout(timeoutSeconds * 1000) })
    if (!response.ok) refuse(url + " answered " + response.status)
    return JSON.parse(await response.text())
  } catch (error) {
    refuse(url + (error instanceof SyntaxError ? " is not JSON" : " could not be read: " + (error.cause?.code ?? error.cause?.message ?? error.name)))
  }
}
const ceiling = (await read(ceilingPath, "application/json"))?.[ceilingField]
if (typeof ceiling !== "string" || !stable.test(ceiling)) refuse("npm names " + JSON.stringify(ceiling ?? null) + " as the newest a bump reaches, which is not a release")
const versions = (await read(packagePath, "application/vnd.npm.install-v1+json"))?.versions
if (versions === null || typeof versions !== "object" || Array.isArray(versions)) refuse("npm'"'"'s record of it lists no versions")
const released = Object.keys(versions)
// The pin and the ceiling are each a version npm published, so a list
// without either is not npm'"'"'s. A list missing what lies between them is not
// seen, since npm'"'"'s own skips versions.
const missing = [pin, ceiling].find((version) => !released.includes(version))
if (missing !== undefined) refuse("npm'"'"'s list of its versions does not hold " + missing)
const order = (left, right) => {
  const [leftParts, rightParts] = [left, right].map((version) => version.split(".").map(Number))
  return leftParts[0] - rightParts[0] || leftParts[1] - rightParts[1] || leftParts[2] - rightParts[2]
}
const after = released.filter((version) => stable.test(version) && order(version, pin) > 0 && order(version, ceiling) <= 0)
console.log(after.length + " " + ceiling)
' "$1" "$registry" "$timeout_seconds" "$2" "$3" "$4"
}

findings=0
report() {
	if ! result="$(report_behind "$2" "$3" "$4" "$5")"; then
		echo "check-agent-lag: LINTER ERROR — $1: ${result:-its releases could not be counted}"
		exit 2
	fi
	count="${result% *}"
	ceiling="${result#* }"
	case "$count" in
	'' | *[!0-9]*) unread=1 ;;
	*) unread=0 ;;
	esac
	case "$ceiling" in
	'' | *[!0-9.]*) unread=1 ;;
	esac
	if [ "$unread" = 1 ]; then
		echo "check-agent-lag: LINTER ERROR — $1: counted '$result', not a count and a version"
		exit 2
	fi
	if [ "$count" -gt "$releases_max" ]; then
		echo "ERROR $1 $2 is $count release(s) behind $ceiling: $6"
		findings=$((findings + 1))
	elif [ "$count" = 0 ]; then
		echo "check-agent-lag: $1 $2 is not behind $ceiling"
	else
		echo "check-agent-lag: $1 $2 is $count release(s) behind $ceiling"
	fi
}
report "Claude Code" "$claude_pin" /@anthropic-ai/claude-agent-sdk/latest claudeCodeVersion \
	/@anthropic-ai/claude-code "run \`just bump-claude-code\`"
report "Codex" "$codex_pin" /@openai/codex/latest version \
	/@openai/codex "move ARG CODEX_VERSION in $dockerfile to it"

if [ "$findings" -gt 0 ]; then
	echo "check-agent-lag: FAILED — more than $releases_max release(s) behind (CHUG_AGENT_LAG_RELEASES_MAX); the rig runs the new one once the worker image and its runtime are built from it and admitted"
	exit 1
fi
echo "check-agent-lag: both within $releases_max release(s) (CHUG_AGENT_LAG_RELEASES_MAX)"

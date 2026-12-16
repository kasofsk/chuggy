#!/bin/sh
set -eu
export LC_ALL=C

if [ "${1:-}" = "--entries" ]; then
	shift
	for path do
		shift
		case "$path" in .claude/*) continue ;; esac
		if [ -L "$path" ]; then
			printf '%s\0link\0%s\0' "$path" "$(readlink -- "$path")"
		elif [ -f "$path" ] && [ -r "$path" ]; then
			printf '%s\0file\0' "$path"
			set -- "$@" "$path"
		else
			printf '%s\0other\0' "$path"
		fi
	done
	if [ "$#" -gt 0 ]; then git hash-object --no-filters -- "$@"; fi
	exit 0
fi

workspaces="src/contract test/rig ui/chuggy-ui"
set -- "$@" ':(exclude)node_modules' ':(exclude).claude' ':(glob,exclude)ui/*/dist/**'
for workspace in $workspaces; do
	set -- "$@" ":(exclude)$workspace/node_modules"
done

listing="$(mktemp)"
trap 'rm -f "$listing"' EXIT
git ls-files -z --others --ignored --exclude-standard -- "$@" >"$listing"
xargs -0 -n 100 sh "$0" --entries <"$listing"

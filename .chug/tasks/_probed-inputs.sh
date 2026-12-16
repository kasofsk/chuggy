#!/bin/sh
set -eu
export LC_ALL=C

if [ "$#" -eq 0 ]; then
	echo "_probed-inputs: name a path" >&2
	exit 2
fi

listing="$(mktemp)"
trap 'rm -f "$listing"' EXIT
git ls-files -z --cached --others -- "$@" >"$listing"
xargs -0 -n 100 sh .chug/tasks/_ignored-inputs.sh --entries <"$listing"

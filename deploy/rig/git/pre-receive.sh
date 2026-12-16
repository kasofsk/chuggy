#!/bin/sh
set -eu

zero=0000000000000000000000000000000000000000

repository="$(pwd)"
repository="${repository##*/}"

case "${REMOTE_USER:-}" in
worker)
	while read -r old new ref; do
		if [ "$old" != "$zero" ] || [ "$new" = "$zero" ] \
			|| ! printf '%s\n' "$ref" | grep -Eq \
				'^refs/heads/chuggy/tickets/[0-9]+/attempts/[0-9a-f]{64}$'; then
			echo "worker may only create an attempt-scoped ticket branch" >&2
			exit 1
		fi
	done
	;;
mirror)
	if [ "$repository" = rig.git ]; then
		echo "mirror may not push to rig.git, which Flux deploys from" >&2
		exit 1
	fi
	while read -r old new ref; do
		if [ "$ref" != refs/heads/main ] || [ "$new" = "$zero" ]; then
			echo "mirror may only update main, and may not delete it" >&2
			exit 1
		fi
	done
	;;
esac

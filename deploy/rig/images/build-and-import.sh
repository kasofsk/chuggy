#!/bin/sh
set -eu
export LC_ALL=C

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "build-and-import: LINTER ERROR — not a git checkout, so there is no commit to tag with" >&2
	exit 2
fi
cd "$root" || exit 2

if [ "$#" -eq 0 ]; then
	echo "build-and-import: LINTER ERROR — name at least one image; each is a directory under images/"
	exit 2
fi

for name in "$@"; do
	if [ ! -f "images/$name/Dockerfile" ]; then
		echo "build-and-import: LINTER ERROR — images/$name/Dockerfile is not there, so $name is not an image this tree builds"
		exit 2
	fi
done

command -v docker >/dev/null 2>&1 || {
	echo "build-and-import: LINTER ERROR — no \`docker\` on PATH, so nothing was built"
	exit 2
}

tag="${CHUG_IMAGE_TAG:-}"
if [ -z "$tag" ]; then
	if [ -n "$(git status --porcelain)" ]; then
		echo "build-and-import: LINTER ERROR — the working tree is dirty, so a tag taken from HEAD would name a commit these images are not built from"
		echo "build-and-import:                Commit, or set CHUG_IMAGE_TAG to a name that claims nothing about a commit."
		exit 2
	fi
	tag="$(git rev-parse --short HEAD)"
fi
prefix="${CHUG_IMAGE_PREFIX:-chuggy.invalid}"
platform="${CHUG_IMAGE_PLATFORM:-linux/amd64}"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

on_node() {
	if [ -n "${CHUG_RIG_SSH:-}" ]; then
		ssh "$CHUG_RIG_SSH" "$@"
	else
		"$@"
	fi
}

failed=0
errored=0

for name in "$@"; do
	reference="$prefix/$name:$tag"
	archive="$work/$name.tar"
	echo "--- $reference"

	set +e
	docker build --platform "$platform" --provenance=false -f "images/$name/Dockerfile" -t "$reference" .
	built=$?
	set -e
	if [ "$built" -ne 0 ]; then
		echo "build-and-import: FAILED — $reference did not build"
		failed=$((failed + 1))
		continue
	fi

	set +e
	docker save -o "$archive" "$reference"
	saved=$?
	set -e
	if [ "$saved" -ne 0 ] || [ ! -s "$archive" ]; then
		echo "build-and-import: FAILED — $reference produced no archive, so there is nothing to import"
		failed=$((failed + 1))
		continue
	fi

	set +e
	on_node sudo k3s ctr --namespace k8s.io images import - <"$archive"
	imported=$?
	set -e

	set +e
	present="$(on_node sudo k3s ctr --namespace k8s.io images ls -q)"
	asked=$?
	set -e
	if [ "$asked" -ne 0 ]; then
		echo "build-and-import: LINTER ERROR — the node could not be asked what it holds, so whether $reference reached it is unknown; this is not a pass"
		errored=$((errored + 1))
		continue
	fi
	if printf '%s\n' "$present" | grep -Fqx "$reference"; then held=1; else held=0; fi

	if [ "$imported" -ne 0 ]; then
		if [ "$held" -eq 1 ]; then
			echo "build-and-import: FAILED — the import of $reference failed and the node lists that reference anyway, so what stands there is an earlier build"
		else
			echo "build-and-import: FAILED — the import of $reference failed"
		fi
		failed=$((failed + 1))
		continue
	fi
	if [ "$held" -eq 0 ]; then
		echo "build-and-import: FAILED — the node does not list $reference, whatever the import said"
		failed=$((failed + 1))
		continue
	fi
	echo "build-and-import: the node holds $reference"
done

if [ "$errored" -gt 0 ]; then
	echo "build-and-import: $errored image(s) could not be checked on the node"
	exit 2
fi
if [ "$failed" -gt 0 ]; then
	echo "build-and-import: $failed image(s) did not reach the node"
	exit 1
fi
echo "build-and-import: every image named on this run is on the node at tag $tag"

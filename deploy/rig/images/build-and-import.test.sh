#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/../../../.chug/tasks/_suite.sh"
SUT="$HERE/build-and-import.sh"

BIN="$WORK/bin"
NOBIN="$WORK/nobin"
REPO="$WORK/repo"
LOG="$WORK/calls.log"
PRESENT="$WORK/present"
mkdir -p "$BIN" "$NOBIN"

ln -s "$(command -v git)" "$NOBIN/git"
ln -s "$(command -v sh)" "$NOBIN/sh"

cat > "$BIN/docker" << 'STUB'
#!/bin/sh
set -u
{
	printf '%s' "$*" | tr '\n' ' '
	printf '\n'
} >> "$CHUG_STUB_LOG"
case "${1:-}" in
build) exit "${CHUG_STUB_BUILD_RC:-0}" ;;
save)
	out=""
	while [ "$#" -gt 0 ]; do
		case "$1" in
		-o)
			out="${2:-}"
			shift
			;;
		esac
		shift
	done
	[ -n "$out" ] || exit 1
	if [ "${CHUG_STUB_EMPTY_SAVE:-0}" = "1" ]; then
		: > "$out"
	else
		printf 'an archive\n' > "$out"
	fi
	;;
esac
exit 0
STUB

cat > "$BIN/k3s" << 'STUB'
#!/bin/sh
set -u
{
	printf '%s' "$*" | tr '\n' ' '
	printf '\n'
} >> "$CHUG_STUB_LOG"
case " $* " in
*' images import '*)
	cat > /dev/null
	exit "${CHUG_STUB_IMPORT_RC:-0}"
	;;
*' images ls '*)
	[ "${CHUG_STUB_LS_RC:-0}" = "0" ] || exit "$CHUG_STUB_LS_RC"
	cat "$CHUG_STUB_PRESENT"
	;;
esac
exit 0
STUB

cat > "$BIN/sudo" << 'STUB'
#!/bin/sh
set -u
printf 'sudo %s\n' "$*" >> "$CHUG_STUB_LOG"
exec "$@"
STUB

cat > "$BIN/ssh" << 'STUB'
#!/bin/sh
set -u
printf 'ssh to %s\n' "$1" >> "$CHUG_STUB_LOG"
shift
exec "$@"
STUB

chmod +x "$BIN/docker" "$BIN/k3s" "$BIN/sudo" "$BIN/ssh"

fresh_repo "$REPO"
mkdir -p "$REPO/images/api" "$REPO/images/chuggy-ui" "$REPO/deploy/rig/images"
: > "$REPO/images/api/Dockerfile"
: > "$REPO/images/chuggy-ui/Dockerfile"
cp "$SUT" "$REPO/deploy/rig/images/build-and-import.sh"
git -C "$REPO" add -A
git -C "$REPO" commit -qm fixture
HEAD_TAG="$(git -C "$REPO" rev-parse --short HEAD)"

fresh_case() {
	: > "$LOG"
	: > "$PRESENT"
	rm -f "$REPO/dirt"
	unset CHUG_IMAGE_TAG CHUG_IMAGE_PLATFORM CHUG_RIG_SSH
	unset CHUG_STUB_BUILD_RC CHUG_STUB_EMPTY_SAVE CHUG_STUB_IMPORT_RC CHUG_STUB_LS_RC
}

run() {
	OUT="$WORK/.out"
	set +e
	(
		cd "$REPO" || exit 2
		PATH="$BIN:$PATH" CHUG_STUB_LOG="$LOG" CHUG_STUB_PRESENT="$PRESENT" \
			sh "$REPO/deploy/rig/images/build-and-import.sh" "$@"
	) > "$OUT" 2>&1
	RC=$?
	set -e
	printf 'tools reached: %s\n' "$(wc -l < "$LOG" | tr -d ' ')" >> "$OUT"
	printf 'builds attempted: %s\n' "$(grep -c '^build ' "$LOG" || true)" >> "$OUT"
	printf 'saves attempted: %s\n' "$(grep -c '^save ' "$LOG" || true)" >> "$OUT"
	printf 'imports attempted: %s\n' "$(grep -c '^ctr .*images import' "$LOG" || true)" >> "$OUT"
	echo "--- the calls, in order" >> "$OUT"
	cat "$LOG" >> "$OUT"
}

untouched="tools reached: 0"

fresh_case
run
check "no image named is refused" 2 "$RC" "name at least one image"
check "no image named reaches no tool" 2 "$RC" "$untouched"

fresh_case
run scheduler
check "an image with no Dockerfile is refused" 2 "$RC" "is not an image this tree builds"
check "an unbuildable name reaches no tool" 2 "$RC" "$untouched"

fresh_case
run api scheduler
check "an unbuildable image refuses the whole run" 2 "$RC" "is not an image this tree builds"
check "an unbuildable image leaves its neighbour unbuilt" 2 "$RC" "$untouched"

fresh_case
printf 'dirt\n' > "$REPO/dirt"
run api
check "a dirty tree refuses to derive a tag" 2 "$RC" "the working tree is dirty"
check "a dirty tree reaches no tool" 2 "$RC" "$untouched"

fresh_case
printf 'dirt\n' > "$REPO/dirt"
export CHUG_IMAGE_TAG=named
printf 'chuggy.invalid/api:named\n' > "$PRESENT"
run api
check "a dirty tree builds under a tag that claims no commit" 0 "$RC" "chuggy.invalid/api:named"

fresh_case
printf '%s\n' "chuggy.invalid/api:$HEAD_TAG" > "$PRESENT"
run api
check "a clean tree derives the tag from HEAD" 0 "$RC" "chuggy.invalid/api:$HEAD_TAG"

fresh_case
export CHUG_IMAGE_PREFIX=example.test
printf 'example.test/api:%s\n' "$HEAD_TAG" > "$PRESENT"
run api
check "the prefix is the caller's to change" 0 "$RC" "example.test/api:$HEAD_TAG"
unset CHUG_IMAGE_PREFIX

fresh_case
printf '%s\n' "chuggy.invalid/api:$HEAD_TAG" > "$PRESENT"
run api
check "the build names the node's architecture" 0 "$RC" "platform linux/amd64"
check "the build asks for no attestation" 0 "$RC" "provenance=false"

fresh_case
export CHUG_IMAGE_PLATFORM=linux/arm64
printf '%s\n' "chuggy.invalid/api:$HEAD_TAG" > "$PRESENT"
run api
check "the platform is the caller's to change" 0 "$RC" "platform linux/arm64"
unset CHUG_IMAGE_PLATFORM

fresh_case
export CHUG_STUB_BUILD_RC=1
run api
check "a build that failed is a finding" 1 "$RC" "did not build"
check "a build that failed is not saved" 1 "$RC" "saves attempted: 0"

fresh_case
export CHUG_STUB_EMPTY_SAVE=1
run api
check "an empty archive is a finding" 1 "$RC" "produced no archive"
check "an empty archive is never imported" 1 "$RC" "imports attempted: 0"

fresh_case
export CHUG_IMAGE_TAG=fixed
run api
check "an import the node did not take is a finding" 1 "$RC" "the node does not list"
check "an import that took nothing was still attempted" 1 "$RC" "imports attempted: 1"

fresh_case
export CHUG_IMAGE_TAG=fixed
printf 'chuggy.invalid/api:fixed\n' > "$PRESENT"
run api
check "an import the node took is clean" 0 "$RC" "the node holds chuggy.invalid/api:fixed"

fresh_case
export CHUG_IMAGE_TAG=fixed
export CHUG_STUB_IMPORT_RC=1
printf 'chuggy.invalid/api:fixed\n' > "$PRESENT"
run api
check "an import that failed onto a tag the node already held is a finding" 1 "$RC" "an earlier build"

fresh_case
export CHUG_IMAGE_TAG=fixed
export CHUG_STUB_IMPORT_RC=1
run api
check "an import that failed onto a tag the node lacks is a finding" 1 "$RC" "the import of chuggy.invalid/api:fixed failed"

fresh_case
export CHUG_IMAGE_TAG=fixed
export CHUG_STUB_LS_RC=1
printf 'chuggy.invalid/api:fixed\n' > "$PRESENT"
run api
check "a node that cannot be asked could not run" 2 "$RC" "could not be asked"
check "a node that cannot be asked is not called clean" 2 "$RC" "this is not a pass"

fresh_case
export CHUG_IMAGE_TAG=fixed
printf 'chuggy.invalid/api:fixed-1\n' > "$PRESENT"
run api
check "a different tag on the same repository is not a match" 1 "$RC" "the node does not list"

fresh_case
export CHUG_IMAGE_TAG=fixed
printf 'chuggy.invalid/api:fixed\n' > "$PRESENT"
run api
check "with no ssh destination the import is this host's" 0 "$RC" "sudo k3s ctr --namespace k8s.io images import -"

fresh_case
export CHUG_IMAGE_TAG=fixed
export CHUG_RIG_SSH=nobody@no-such-host
printf 'chuggy.invalid/api:fixed\n' > "$PRESENT"
run api
check "an ssh destination is where the import goes" 0 "$RC" "ssh to nobody@no-such-host"

fresh_case
OUT="$WORK/.out"
set +e
(
	cd "$REPO" || exit 2
	PATH="$NOBIN" CHUG_STUB_LOG="$LOG" CHUG_STUB_PRESENT="$PRESENT" \
		sh "$REPO/deploy/rig/images/build-and-import.sh" api
) > "$OUT" 2>&1
RC=$?
set -e
check "no builder on PATH could not run" 2 "$RC" "no \`docker\` on PATH"

done_ "build-and-import.test.sh"

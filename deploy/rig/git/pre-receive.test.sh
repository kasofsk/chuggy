#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/../../../.chug/tasks/_suite.sh"
SUT="$HERE/pre-receive.sh"

SERVED="$WORK/git"
mkdir -p "$SERVED"

SRC="$WORK/src"
fresh_repo "$SRC"
: > "$SRC/one"
git -C "$SRC" add one
git -C "$SRC" commit -qm one
FIRST="$(git -C "$SRC" rev-parse HEAD)"
: > "$SRC/two"
git -C "$SRC" add two
git -C "$SRC" commit -qm two
SECOND="$(git -C "$SRC" rev-parse HEAD)"

REWRITE="$WORK/rewrite"
fresh_repo "$REWRITE"
: > "$REWRITE/rewritten"
git -C "$REWRITE" add rewritten
git -C "$REWRITE" commit -qm rewritten
REWRITTEN="$(git -C "$REWRITE" rev-parse HEAD)"
git -C "$SRC" fetch -q "$REWRITE" HEAD

ATTEMPT="$(printf '%s%s' "$FIRST" "$FIRST" | cut -c1-64)"
ATTEMPT_REF="refs/heads/chuggy/tickets/7/attempts/$ATTEMPT"

stand_up() {
	rm -rf "$SERVED/$1"
	git init --bare -q -b main "$SERVED/$1"
	cp "$SUT" "$SERVED/$1/hooks/pre-receive"
	chmod 0755 "$SERVED/$1/hooks/pre-receive"
	if [ "$#" -ge 2 ]; then
		git -C "$SRC" push -q "$SERVED/$1" "$2:refs/heads/main"
	fi
}

push() {
	OUT="$WORK/.out"
	_user="$1"
	_repo="$2"
	shift 2
	set +e
	if [ "$_user" = "-" ]; then
		(
			unset REMOTE_USER
			exec git -C "$SRC" push "$SERVED/$_repo" "$@"
		) > "$OUT" 2>&1
	else
		REMOTE_USER="$_user" git -C "$SRC" push "$SERVED/$_repo" "$@" > "$OUT" 2>&1
	fi
	RC=$?
	set -e
	_main="$(git -C "$SERVED/$_repo" rev-parse --verify --quiet refs/heads/main || true)"
	printf -- '--- %s afterwards: main is %s\n' "$_repo" "${_main:-absent}" >> "$OUT"
	git -C "$SERVED/$_repo" for-each-ref --format='%(refname) %(objectname)' >> "$OUT"
}

stand_up other.git "$FIRST"
push mirror other.git "$SECOND:refs/heads/main"
check "the mirror moves main" 0 "$RC" "other.git afterwards: main is $SECOND"

stand_up other.git
push mirror other.git "$SECOND:refs/heads/main"
check "the mirror creates main on an empty repository" 0 "$RC" \
	"other.git afterwards: main is $SECOND"

stand_up other.git "$FIRST"
push mirror other.git "+$REWRITTEN:refs/heads/main"
check "the mirror rewrites main onto unrelated history" 0 "$RC" \
	"other.git afterwards: main is $REWRITTEN"

stand_up other.git "$FIRST"
push mirror other.git "$SECOND:refs/heads/release"
check "the mirror may not create a branch beside main" 1 "$RC" \
	"mirror may only update main"
check "the branch beside main is not there" 1 "$RC" \
	"other.git afterwards: main is $FIRST"

stand_up other.git "$FIRST"
push mirror other.git ":refs/heads/main"
check "the mirror may not delete main" 1 "$RC" "mirror may only update main"
check "main survives the attempted delete" 1 "$RC" \
	"other.git afterwards: main is $FIRST"

stand_up other.git "$FIRST"
push mirror other.git "$SECOND:refs/tags/v1"
check "the mirror may not push a tag" 1 "$RC" "mirror may only update main"

stand_up other.git "$FIRST"
push mirror other.git "$SECOND:refs/heads/main" "$SECOND:refs/heads/release"
check "one refused ref refuses the push whole" 1 "$RC" \
	"other.git afterwards: main is $FIRST"

stand_up rig.git "$FIRST"
push mirror rig.git "$SECOND:refs/heads/main"
check "the mirror may not move rig.git's main" 1 "$RC" \
	"mirror may not push to rig.git"
check "rig.git's main is where it was" 1 "$RC" "rig.git afterwards: main is $FIRST"

stand_up rig.git "$FIRST"
push mirror rig.git "$SECOND:refs/heads/side"
check "the mirror may not push any ref to rig.git" 1 "$RC" \
	"mirror may not push to rig.git"

stand_up other.git "$FIRST"
push worker other.git "$SECOND:$ATTEMPT_REF"
check "the worker creates an attempt branch" 0 "$RC" "$ATTEMPT_REF $SECOND"

stand_up other.git "$FIRST"
push worker other.git "$SECOND:refs/heads/main"
check "the worker may not move main" 1 "$RC" \
	"worker may only create an attempt-scoped ticket branch"
check "main survives the worker's push" 1 "$RC" \
	"other.git afterwards: main is $FIRST"

stand_up rig.git "$FIRST"
push worker rig.git "$SECOND:$ATTEMPT_REF"
check "the worker's attempt branch is no rig.git exception" 0 "$RC" \
	"$ATTEMPT_REF $SECOND"

stand_up other.git "$FIRST"
git -C "$SRC" push -q "$SERVED/other.git" "$SECOND:$ATTEMPT_REF"
push worker other.git ":$ATTEMPT_REF"
check "the worker may not delete an attempt branch" 1 "$RC" \
	"worker may only create an attempt-scoped ticket branch"

stand_up other.git "$FIRST"
git -C "$SRC" push -q "$SERVED/other.git" "$FIRST:$ATTEMPT_REF"
push worker other.git "$SECOND:$ATTEMPT_REF"
check "the worker may not move an attempt branch it made" 1 "$RC" \
	"worker may only create an attempt-scoped ticket branch"
check "the attempt branch keeps what it was created at" 1 "$RC" \
	"$ATTEMPT_REF $FIRST"

stand_up other.git "$FIRST"
push worker other.git "$SECOND:refs/heads/chuggy/tickets/7/attempts/not-a-sha256"
check "the worker may not name an attempt something else" 1 "$RC" \
	"worker may only create an attempt-scoped ticket branch"

stand_up rig.git "$FIRST"
push operator rig.git "$SECOND:refs/heads/main"
check "a named user the hook says nothing about moves rig.git's main" 0 "$RC" \
	"rig.git afterwards: main is $SECOND"

stand_up rig.git "$FIRST"
push - rig.git "$SECOND:refs/heads/side"
check "an unnamed pusher makes the branch the mirror may not" 0 "$RC" \
	"refs/heads/side $SECOND"

done_ pre-receive.test.sh

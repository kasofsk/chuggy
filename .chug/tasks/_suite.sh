#!/bin/sh

export LC_ALL=C

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
OUT="$WORK/.out"

pass=0
fail=0

check() {
	_name="$1"; _want="$2"; _got="$3"; _needle="$4"
	if [ "$_got" = "$_want" ] && grep -qF -- "$_needle" "$OUT"; then
		echo "ok   - $_name (rc=$_got)"
		pass=$((pass + 1))
	else
		echo "FAIL - $_name: rc want=$_want got=$_got; expected output to contain: $_needle"
		echo "----- output -----"; cat "$OUT"; echo "------------------"
		fail=$((fail + 1))
	fi
}

refute() {
	_name="$1"; _want="$2"; _got="$3"; _needle="$4"
	if [ "$_got" = "$_want" ] && ! grep -qF -- "$_needle" "$OUT"; then
		echo "ok   - $_name (rc=$_got)"
		pass=$((pass + 1))
	else
		echo "FAIL - $_name: rc want=$_want got=$_got; expected output NOT to contain: $_needle"
		echo "----- output -----"; cat "$OUT"; echo "------------------"
		fail=$((fail + 1))
	fi
}

fresh_repo() {
	rm -rf "$1"
	mkdir -p "$1"
	git -C "$1" init -q -b main
	git -C "$1" config user.email t@example.com
	git -C "$1" config user.name t
}

done_() {
	echo "$1: $pass passed, $fail failed"
	[ "$fail" -eq 0 ]
}

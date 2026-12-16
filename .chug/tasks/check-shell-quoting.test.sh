#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/check-shell-quoting.sh"

run_sut() {
	OUT="$WORK/out"
	set +e
	"$SUT" "$@" > "$OUT" 2>&1
	RC=$?
	set -e
}

APOSTROPHE="'"
CLEAN="no quote-in-default"

{
	echo 'if [ "${CHUG_CI_SUITE_TIMEOUT_SECS:-}" != "300" ]; then'
	echo "  CAP=\"the cap is '\${CHUG_CI_SUITE_TIMEOUT_SECS:-<unset: the sequencer${APOSTROPHE}s own default>}'\""
	echo 'fi'
	echo 'PROBE="quint --version"'
	echo 'echo "$PROBE"'
} > "$WORK/broken.sh"
run_sut "$WORK/broken.sh"
check "an apostrophe in a \${VAR:-word} default is a finding" 1 "$RC" "broken.sh:2:"

echo "MSG=\"cap is '\${CHUG_CI_SUITE_TIMEOUT_SECS-<unset: the sequencer${APOSTROPHE}s own default>}'\"" > "$WORK/nocolon.sh"
run_sut "$WORK/nocolon.sh"
check "an apostrophe in a \${VAR-word} default is a finding" 1 "$RC" "nocolon.sh:1:"

echo "LABEL=\"stage \${1:-the caller${APOSTROPHE}s own}\"" > "$WORK/positional.sh"
run_sut "$WORK/positional.sh"
check "an apostrophe in a \${1:-word} default is a finding" 1 "$RC" "positional.sh:1:"

{
	echo 'cat <<EOF'
	echo "  cap: \${CHUG_CI_SUITE_TIMEOUT_SECS-<unset: the sequencer${APOSTROPHE}s own default>}"
	echo 'EOF'
} > "$WORK/heredoc.sh"
run_sut "$WORK/heredoc.sh"
check "an apostrophe in a heredoc body default is a finding" 1 "$RC" "heredoc.sh:2:"

sed "s/the sequencer${APOSTROPHE}s own default/the default the sequencer applies/" "$WORK/broken.sh" > "$WORK/fixed.sh"
run_sut "$WORK/fixed.sh"
check "the same message without the apostrophe passes" 0 "$RC" "$CLEAN"

{
	echo 'MODEL="${CHUG_MODEL_DIR:-$(cd "$(dirname "$0")/../.." && pwd)/model}"'
	echo 'echo "$MODEL"'
} > "$WORK/cmdsub.sh"
run_sut "$WORK/cmdsub.sh"
check "a \$(…) in a default is not a finding" 0 "$RC" "$CLEAN"

{
	echo 'env -i \'
	echo '  ${2:+QUINT_SEED="$2"} \'
	echo '  sh -c :'
} > "$WORK/unquoted.sh"
run_sut "$WORK/unquoted.sh"
check "an unquoted expansion is not a finding" 0 "$RC" "$CLEAN"

{
	echo "cat <<${APOSTROPHE}EOF${APOSTROPHE}"
	echo "  cap: \${CHUG_CI_SUITE_TIMEOUT_SECS-<unset: the sequencer${APOSTROPHE}s own default>}"
	echo 'EOF'
} > "$WORK/heredoc-quoted.sh"
run_sut "$WORK/heredoc-quoted.sh"
check "a quoted-delimiter heredoc is not a finding" 0 "$RC" "$CLEAN"

( cd "$HERE/../.." && "$SUT" > "$OUT" 2>&1 ) && RC=0 || RC=$?
check "the whole tree is clean" 0 "$RC" "$CLEAN"

mkdir -p "$WORK/bin"
OUT="$WORK/out"
set +e
env PATH="$WORK/bin" /bin/sh "$SUT" "$WORK/fixed.sh" > "$OUT" 2>&1
RC=$?
set -e
check "no awk is a broken gate, not a pass" 2 "$RC" "no \`awk\` on PATH"

POSIX_SH=""
for cand in dash /bin/dash busybox_sh; do
	if command -v "$cand" > /dev/null 2>&1; then POSIX_SH="$cand"; break; fi
done
if [ -z "$POSIX_SH" ]; then
	echo "skip - no dash on PATH, so the divergence went unmeasured (the gate's"
	echo "       own premise is untested here; install dash to check it)"
else
	"$POSIX_SH" -n "$WORK/broken.sh" 2> /dev/null \
		&& echo "ok   - $POSIX_SH -n accepts the broken fixture (no POSIX syntax check catches this)" \
		&& pass=$((pass + 1)) \
		|| { echo "FAIL - $POSIX_SH -n rejected the fixture; the premise no longer holds"; fail=$((fail + 1)); }
fi

disagree() {
	if [ "$("$POSIX_SH" "$2" 2>&1)" = "$(bash "$2" 2>&1)" ]; then got=no; else got=yes; fi
	if [ "$got" = "$3" ]; then
		echo "ok   - $1"
		pass=$((pass + 1))
	else
		echo "FAIL - $1: $POSIX_SH and bash disagree=$got, wanted $3"
		fail=$((fail + 1))
	fi
}

if command -v bash > /dev/null 2>&1 && [ -n "$POSIX_SH" ]; then
	disagree "$POSIX_SH and bash disagree about the flagged fixture, which is the whole class" "$WORK/broken.sh" yes
	disagree "and about the heredoc one, which carries no quotes of its own" "$WORK/heredoc.sh" yes
	disagree "but AGREE about the unquoted one, which is why case 3b is excluded" "$WORK/unquoted.sh" no
else
	echo "skip - no bash or no dash on PATH, so the disagreements went unmeasured"
fi

echo
echo "passed $pass, failed $fail"
[ "$fail" -eq 0 ]

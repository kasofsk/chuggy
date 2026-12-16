#!/bin/sh
set -eu
export LC_ALL=C

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "check-figures: LINTER ERROR — not a git checkout, so there is no corpus to read" >&2
	exit 2
fi
cd "$root" || exit 2

set -f
if [ "$#" -eq 0 ]; then
	corpus="$(git ls-files '*.md' '*.sh' '*.qnt' '.githooks/pre-commit' 'justfile' 2>/dev/null || true)"
	if [ -z "$corpus" ]; then
		echo "check-figures: LINTER ERROR — no prose files tracked; the glob matched nothing"
		exit 2
	fi
	IFS='
'
	set -- $corpus
	unset IFS
fi
files=""
for f in "$@"; do
	[ -f "$f" ] || continue
	files="$files$f
"
done
set +f

if [ -z "$files" ]; then
	echo "check-figures: no readable files to scan"
	exit 0
fi

set -f
IFS='
'
set -- $files
unset IFS
set +f

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

awk '
BEGIN {
	split("four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million", word, " ")
	for (i in word) spelled[word[i]] = 1
	split("second seconds minute minutes hour hours millisecond milliseconds", unit, " ")
	for (i in unit) duration[unit[i]] = 1
	split("line lines file files byte bytes token tokens character characters", noun, " ")
	for (i in noun) measure[noun[i]] = 1
	# Below the floor a number is enumeration in front of any noun but a time
	# unit, where it is a measurement at any size.
	split("one two three", low_word, " ")
	for (i in low_word) small[low_word[i]] = 1
	alnum = "0123456789abcdefghijklmnopqrstuvwxyz_"
}
FNR == 1 { md = (FILENAME ~ /\.md$/); fence = 0 }
md && /^[ \t]*(```|~~~)/ { fence = !fence; next }
md && fence { next }
!md && $0 !~ /^[ \t]*(#|\/\/)/ { next }
{
	low = tolower($0)

	# Q1, first half. A unit written onto the numeral. The character before
	# rejects an identifier (`R2`, `v5`) and a dotted version, the character
	# after rejects a longer word (`21st`, `50mm`).
	s = low
	while (match(s, /[0-9]+(ms|ns|us|s|m|h)/)) {
		tok = substr(s, RSTART, RLENGTH)
		before = (RSTART == 1) ? " " : substr(s, RSTART - 1, 1)
		after = substr(s, RSTART + RLENGTH, 1)
		s = substr(s, RSTART + RLENGTH)
		if (index(alnum ".", before) > 0) continue
		if (after != "" && index(alnum, after) > 0) continue
		print "ERROR " FILENAME ":" FNR ": " tok " — a duration a reader has to trust"
	}

	# The rest of the line reads as words. The leading whitespace and comment
	# marker go first, so an ordered list item is recognizable and its leading
	# numeral can be read as the label it is rather than as a count.
	body = low
	sub(/^[ \t]+/, "", body)
	sub(/^(#|\/\/)+[ \t]*/, "", body)
	marker = (body ~ /^[0-9]+[.)][ \t]/)
	n = split(body, w, /[ \t]+/)
	for (i = 1; i <= n; i++) {
		bare = w[i]
		sub(/^[^a-z0-9]+/, "", bare)
		sub(/[^a-z0-9]+$/, "", bare)

		# Q2 reads every alphabetic run inside the word, because a spelled
		# number is a number wherever it sits, and a hyphenated compound
		# spells a number in each half.
		m = split(bare, part, /[^a-z0-9]+/)
		said = 0
		for (k = 1; k <= m && said == 0; k++) {
			if (part[k] in spelled) {
				print "ERROR " FILENAME ":" FNR ": " part[k] " — a spelled quantity a reader has to trust"
				said = 1
			}
		}
		if (said) continue

		# Q1, second half. The number must be the whole word: a quantity is
		# its noun phrase, so `SUITES=0` is a value and `case 4` takes no
		# noun of its own. An adjective may sit between the two.
		if (bare ~ /^[0-9]+$/) counting = 1
		else if (bare in small) counting = 0
		else continue
		if (i == 1 && marker) continue
		for (j = i + 1; j <= i + 2 && j <= n; j++) {
			tail = w[j]
			sub(/^[^a-z0-9]+/, "", tail)
			sub(/[^a-z0-9]+$/, "", tail)
			if (tail in duration || (counting && tail in measure)) {
				print "ERROR " FILENAME ":" FNR ": " bare " " tail " — a measured count a reader has to trust"
				break
			}
		}
	}
}
' "$@" > "$work/findings"

cat "$work/findings"
found="$(grep -c . "$work/findings" || true)"
echo "check-figures: $found finding(s) across $(printf '%s' "$files" | grep -c .) file(s)"
[ "$found" -eq 0 ]

#!/bin/sh
set -eu
export LC_ALL=C

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "check-paths: LINTER ERROR — not a git checkout, so there is nothing to resolve against" >&2
	exit 2
fi
cd "$root" || exit 2

tracked="$(git ls-files 2>/dev/null || true)"
if [ -z "$tracked" ]; then
	echo "check-paths: LINTER ERROR — no tracked files, so the scan would judge nothing"
	exit 2
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
printf '%s\n' "$tracked" > "$work/tracked"

set -f
if [ "$#" -eq 0 ]; then
	IFS='
'
	set -- $tracked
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
	echo "check-paths: no readable files to scan"
	exit 0
fi

set -f
IFS='
'
set -- $files
unset IFS
set +f

awk '
function junk(t,   i, c) {
	c = "*?{}<>$()|\\`\"'"'"' "
	for (i = 1; i <= length(c); i++) if (index(t, substr(c, i, 1)) > 0) return 1
	if (index(t, "..") > 0) return 1
	if (index(t, "://") > 0) return 1
	if (index(t, "…") > 0) return 1
	c = substr(t, 1, 1)
	return (c == "~" || c == "-")
}
FNR == 1 {
	comments_only = (FILENAME ~ /\.test\.sh$/)
}
{
	# A line with no slash cannot carry a path, and most lines have none.
	if (index($0, "/") == 0) next
	if (comments_only && $0 !~ /^[ \t]*#/) next
	s = $0
	while (match(s, "[A-Za-z0-9_.@-]+/[A-Za-z0-9_.@/-]*")) {
		t = substr(s, RSTART, RLENGTH)
		after = substr(s, RSTART + RLENGTH, 1)
		s = substr(s, RSTART + RLENGTH)
		# A glob or a template immediately after the match means the match is
		# the leading literal of a pattern, not a path.
		if (index("*?{[<$", after) > 0 && after != "") continue
		# A leading `./` says the token is relative to something, and which is
		# not lexical: a module names its neighbour, a script that has changed
		# to the root names the root. The directory holding the file goes out
		# beside the token so the resolver can try both.
		here = ""
		if (substr(t, 1, 2) == "./") {
			here = FILENAME
			if (!sub(/\/[^\/]*$/, "", here)) here = "."
			sub(/^\.\//, "", t)
		}
		while (length(t) > 0 && index(".,;:)", substr(t, length(t), 1)) > 0) {
			t = substr(t, 1, length(t) - 1)
		}
		if (index(t, "/") == 0) continue
		if (junk(t)) continue
		print FILENAME ":" FNR ":" t ":" here
	}
}
' "$@" > "$work/candidates"

git log --diff-filter=D --name-only --format= 2>/dev/null | sort -u > "$work/deleted" || true

awk -F: -v tf="$work/tracked" -v df="$work/deleted" '
FILENAME == df {
	gone[$0] = 1
	n = split($0, part, "/")
	gonetop[part[1]] = 1
	next
}
FILENAME == tf {
	path[$0] = 1
	n = split($0, part, "/")
	top[part[1]] = 1
	acc = ""
	for (i = 1; i < n; i++) {
		acc = acc part[i] "/"
		dir[acc] = 1
	}
	next
}
{
	loc = $1 ":" $2
	tok = $3
	here = $4
	first = tok
	sub(/\/.*$/, "", first)
	bare = tok
	sub(/\/$/, "", bare)
	if (here != "" && here != ".") {
		near = here "/" bare
		if (near in path || (near "/") in dir) { print "OK"; next }
	}
	if (!(first in top)) {
		if (!(first in gonetop)) next
		print (bare in gone ? "GONE" : "UNDER") "\t" loc "\t" tok "\t" first
		next
	}
	if (tok in path || bare in path || (bare "/") in dir) { print "OK"; next }
	print "MISS\t" loc "\t" tok "\t" first
}
' "$work/deleted" "$work/tracked" "$work/candidates" > "$work/verdicts"

findings=0
claims=0
while IFS="$(printf '\t')" read -r kind loc tok seg; do
	case "$kind" in
	OK)
		claims=$((claims + 1))
		;;
	MISS)
		claims=$((claims + 1))
		echo "ERROR $loc: $tok — no such path; \`$seg\` is ours, so this names something here"
		findings=$((findings + 1))
		;;
	GONE)
		claims=$((claims + 1))
		echo "ERROR $loc: $tok — deleted from this tree, and this line still names it"
		findings=$((findings + 1))
		;;
	UNDER)
		claims=$((claims + 1))
		echo "ERROR $loc: $tok — under \`$seg\`, which this tree deleted"
		findings=$((findings + 1))
		;;
	esac
done < "$work/verdicts"

printf 'check-paths: %s finding(s) across %s path claim(s) in %s file(s)\n' \
	"$findings" "$claims" "$(printf '%s' "$files" | grep -c .)"
[ "$findings" -eq 0 ]

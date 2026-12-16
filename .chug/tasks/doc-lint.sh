#!/bin/sh
set -eu
export LC_ALL=C

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "doc-lint: LINTER ERROR — not a git checkout, so there is no tree to lint" >&2
	exit 2
fi
cd "$root" || exit 2

emit_links=0
if [ "${1:-}" = "--emit-links" ]; then
	emit_links=1
	shift
fi

files=""
if [ "$#" -gt 0 ]; then
	for f in "$@"; do
		case "$f" in
		*.md) files="$files$f
" ;;
		esac
	done
else
	files="$(git ls-files '*.md' 2>/dev/null || true)
"
fi

set -f
IFS='
'
readable=""
for f in $files; do
	[ -f "$f" ] || continue
	readable="$readable$f
"
done
unset IFS
set +f

files="$(printf '%s' "$readable" | grep -v '^$' || true)"
if [ -z "$files" ]; then
	[ "$emit_links" -eq 1 ] || echo "doc-lint: no tracked markdown — nothing to lint"
	exit 0
fi

extract() {
	awk '
	BEGIN { fence = 0 }
	{
		if ($0 ~ /^[[:space:]]*(```|~~~)/) { fence = !fence; next }
		if (fence) next
		if ($0 ~ /^#+[^ #]/) print "ERR:" NR ":heading needs a space after #"
		if ($0 ~ /[ \t]+$/)  print "WARN:" NR ":trailing whitespace"
		s = $0
		while (match(s, /\]\([^)]+\)/)) {
			print "LINK:" NR ":" substr(s, RSTART + 2, RLENGTH - 3)
			s = substr(s, RSTART + RLENGTH)
		}
	}
	END { if (fence) print "ERR:0:unclosed code fence" }
	' "$1"
}

if [ "$emit_links" -eq 1 ]; then
	IFS='
'
	for f in $files; do
		extract "$f" | awk -v f="$f" -v dir="$(dirname "$f")" '
			function norm(p,   a, n, i, k, o, r) {
				n = split(p, a, "/"); k = 0
				for (i = 1; i <= n; i++) {
					if (a[i] == "" || a[i] == ".") continue
					if (a[i] == "..") { if (k > 0) k--; continue }
					o[++k] = a[i]
				}
				for (i = 1; i <= k; i++) r = r (i > 1 ? "/" : "") o[i]
				return r
			}
			/^LINK:/ {
				rest = substr($0, 6)
				ln = rest; sub(/:.*$/, "", ln)
				t = substr(rest, length(ln) + 2)
				sub(/ .*$/, "", t)
				sub(/#.*$/, "", t)
				if (t == "" || t ~ /:\/\// || t ~ /^(mailto|tel):/ || t ~ /^\//) next
				out = norm(dir "/" t)
				if (out != "") print f "\t" ln "\t" out
			}
		'
	done
	unset IFS
	exit 0
fi

errors=0
warnings=0
report_err()  { echo "ERROR $1"; errors=$((errors + 1)); }
report_warn() { echo "warn  $1"; warnings=$((warnings + 1)); }

IFS='
'
for f in $files; do
	dir="$(dirname "$f")"
	out="$(extract "$f")"
	while IFS= read -r rec; do
		[ -n "$rec" ] || continue
		kind="${rec%%:*}"
		rest="${rec#*:}"
		ln="${rest%%:*}"
		val="${rest#*:}"
		case "$kind" in
		ERR) report_err "$f:$ln: $val" ;;
		WARN) report_warn "$f:$ln: $val" ;;
		LINK)
			target="${val%% *}"
			target="${target%%#*}"
			[ -n "$target" ] || continue
			case "$target" in
			http://* | https://* | ftp://* | mailto:* | tel:* | //* | \#*) continue ;;
			*"://"*) continue ;;
			esac
			[ -e "$dir/$target" ] || report_err "$f:$ln: broken relative link -> $target"
			;;
		esac
	done <<-RECORDS
		$out
	RECORDS
done
unset IFS

echo "doc-lint: $errors error(s), $warnings warning(s) across $(printf '%s\n' "$files" | grep -c .) file(s)"
[ "$errors" -eq 0 ]

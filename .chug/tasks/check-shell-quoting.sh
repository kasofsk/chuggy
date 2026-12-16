#!/bin/sh
set -eu

command -v awk > /dev/null 2>&1 || {
	echo "!!! check-shell-quoting: no \`awk\` on PATH, so nothing was scanned."
	echo "!!!     An unrun gate is not a clean tree."
	exit 2
}

if [ "$#" -gt 0 ]; then
	FILES="$*"
else
	cd "$(dirname "$0")/../.."
	FILES="$(git ls-files '*.sh' '.githooks/pre-commit' 2> /dev/null || true)"
	[ -n "$FILES" ] || {
		echo "!!! check-shell-quoting: \`git ls-files\` matched no shell files, so the"
		echo "!!!     scan measured nothing. Run this from inside the repository."
		exit 2
	}
fi

FOUND="$(
	awk -v SQ="'" -v DQ='"' '
		function expansion(rest,   token, word, before) {
			if (!match(rest, /^\$\{[A-Za-z_0-9@*#][A-Za-z_0-9]*:?[-=+?][^}]*\}/)) return 0
			token = substr(rest, 1, RLENGTH)
			word = token
			do { before = word; gsub(/\$\([^()]*\)/, "", word) } while (word != before)
			gsub(/`[^`]*`/, "", word)
			if (index(word, SQ) || index(word, DQ))
				printf "%s:%d: %s\n", FILENAME, FNR, token
			return RLENGTH
		}
		FNR == 1 { heredoc = ""; heredoc_quoted = 0; heredoc_dash = 0 }
		{
			line = $0
			n = length(line)
		}
		heredoc != "" {
			term = line
			if (heredoc_dash) sub(/^\t+/, "", term)
			if (term == heredoc) { heredoc = ""; next }
			if (heredoc_quoted) next
			i = 1
			while (i <= n) {
				if (substr(line, i, 2) == "${") {
					adv = expansion(substr(line, i))
					if (adv) { i += adv; continue }
				}
				i++
			}
			next
		}
		/^[[:space:]]*#/ { next }
		{
			single = 0; double = 0; depth = 0; i = 1
			while (i <= n) {
				c = substr(line, i, 1)
				if (single) { if (c == SQ) single = 0; i++; continue }
				if (c == "\\") { i += 2; continue }
				if (c == SQ) { if (!double) single = 1; i++; continue }
				if (c == DQ) { double = 1 - double; i++; continue }
				if (substr(line, i, 2) == "$(") {
					stack[depth] = double; depth++; double = 0; i += 2; continue
				}
				if (c == ")" && depth > 0) { depth--; double = stack[depth]; i++; continue }
				if (!single && !double && depth == 0 && substr(line, i, 2) == "<<" && substr(line, i, 3) != "<<<") {
					j = i + 2
					heredoc_dash = (substr(line, j, 1) == "-")
					if (heredoc_dash) j++
					while (substr(line, j, 1) == " " || substr(line, j, 1) == "\t") j++
					q = substr(line, j, 1)
					heredoc_quoted = (q == SQ || q == DQ || q == "\\")
					if (heredoc_quoted) j++
					if (q == SQ || q == DQ) {
						d = ""
						while (j <= n && substr(line, j, 1) != q) { d = d substr(line, j, 1); j++ }
					} else {
						d = ""
						while (j <= n && substr(line, j, 1) ~ /[A-Za-z_0-9.-]/) { d = d substr(line, j, 1); j++ }
					}
					if (d != "") heredoc = d
					i = j
					continue
				}
				if (double && substr(line, i, 2) == "${") {
					adv = expansion(substr(line, i))
					if (adv) { i += adv; continue }
				}
				i++
			}
		}
	' $FILES
)"

if [ -n "$FOUND" ]; then
	echo "$FOUND"
	echo "!!! check-shell-quoting: a quote inside the word of a \`\${VAR:-word}\` expansion,"
	echo "!!!     which bash and dash parse differently — bash reads the quote, dash does"
	echo "!!!     not, and both accept the file. CI runs dash; macOS /bin/sh is bash, so"
	echo "!!!     this binds different lines in CI than in production. Rewrite the default"
	echo "!!!     without the quote (plain prose), or move the quoted text outside the"
	echo "!!!     expansion. Escaping it is not the fix."
	exit 1
fi

echo "check-shell-quoting: no quote-in-default expansions"

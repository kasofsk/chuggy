#!/bin/sh
# Shell test for strip-comments.sh.
#
# Each kind in scope has a fixture holding every shape of comment beside what
# must survive it, and the exact text `--write` leaves of it.
#
# Run:  .chug/tasks/strip-comments.test.sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/strip-comments.sh"
ROOT="$(cd "$HERE/../.." && pwd)"
trap 'rm -rf "$WORK"' EXIT

R="$WORK/tree"
S="$WORK/stripped"

run_in() { # <dir> <arg>...
	_dir="$1"
	shift
	OUT="$WORK/.out"
	set +e
	(cd "$_dir" && "$SUT" "$@") >"$OUT" 2>&1
	RC=$?
	set -e
}

same_text() { # <name> <file>, the text it must hold on stdin
	cat >"$WORK/.want"
	if cmp -s "$WORK/.want" "$2"; then
		echo "ok   - $1"
		pass=$((pass + 1))
	else
		echo "FAIL - $1"
		echo "----- want / got -----"
		diff "$WORK/.want" "$2" || true
		echo "----------------------"
		fail=$((fail + 1))
	fi
}

fresh_repo "$R"
mkdir -p "$R/.githooks" "$R/test/fixtures" "$R/images/a"

cat >"$R/a.ts" <<'FIXTURE'
#!/usr/bin/env node
/**
 * A module header, which goes and leaves no blank first line.
 */

const s = "// not a comment /* nor this */";
const t = `a // b
/* c */ ${s /* inside a template's expression */} d`;
const r = /\/\/ not a comment either/g;
const sql = `SELECT 1 -- not a comment
/* nor this */ FROM t`;
const q = 1 / 2; // a trailing comment, which takes its whitespace

// alone on its line

// and another, whose removal would leave two blank lines in a row

export const u = q / 2 / 3 + t.length + r.lastIndex + sql.length;

export function call(a: number, b: number): number {
  return a + b;
}

call(
  // a comment that kept this call broken over lines
  1,
  2,
);

/** A type a printer must still see. */
export type Pair = { left: number /* inline */; right: number };
FIXTURE

cat >"$R/b.tsx" <<'FIXTURE'
export const A = () => (
  <div>
    {/* goes with its braces */}
    <p>text // stays /* stays */</p>
    <p>a{/* inline */}b</p>
  </div>
);
FIXTURE

cat >"$R/c.mjs" <<'FIXTURE'
const a = 4;
const b = 2;
const g = 1;
export const division = a / b / g; // a division, not a regex
export const regex = /\/* not a comment */g;
FIXTURE

cat >"$R/s.sh" <<'FIXTURE'
#!/bin/sh
# A header under the shebang.
# Its second line.

set -eu
echo "# not" '# not' $# ${#HOME} foo#bar # trailing
echo $((1 + 2)) # after arithmetic
cat <<EOF
# a here-document's body stays
EOF
echo one \
	# a comment a continued line runs into
	two

# alone

echo three
FIXTURE

cat >"$R/lib.sh" <<'FIXTURE'
# A header with no shebang above it.

lib() { :; }
FIXTURE

cat >"$R/.githooks/pre-commit" <<'FIXTURE'
#!/bin/sh
# A hook's header.
exit 0
FIXTURE

cat >"$R/tool" <<'FIXTURE'
#!/usr/bin/env bash
# An extensionless script whose shebang names bash.
echo tool
FIXTURE

cat >"$R/m.qnt" <<'FIXTURE'
// A header.
module m {
  /// A doc comment, which the IR keeps as `doc`.
  val s = "// not /* not */"
  pure def f(x: int): int = x + 1 // trailing
  /* before code */ val g = 2

  // alone

  val h = 3
}
FIXTURE

cat >"$R/st.css" <<'FIXTURE'
/* A header. */

.a {
  content: "/* not a comment */";
  color: red; /* trailing */
}

/* alone */

.b {
  color: blue;
}
FIXTURE

cat >"$R/f.ftl" <<'FIXTURE'
### A resource comment.

## A group comment.

# A comment attached to the message below it.
hello = Hello # not a comment

# A loose comment.

bye = Bye
FIXTURE

cat >"$R/y.yaml" <<'FIXTURE'
# A header.
a: 1 # trailing
b: "# not a comment"
c: |
  # not a comment either
  text
# alone

d: 2
FIXTURE

cat >"$R/images/a/Dockerfile" <<'FIXTURE'
# syntax=docker/dockerfile:1
# escape=\
# A header under the parser directives.

FROM alpine
RUN echo "# not" \
# inside a continued instruction
  && true
RUN <<EOF
# a here-document's body stays
EOF

# alone

CMD ["sh"]
FIXTURE

cat >"$R/justfile" <<'FIXTURE'
#!/usr/bin/env just --justfile
# A header.
set shell := ["sh", "-c"] # trailing

x := "# not" # trailing too

# A recipe's comment.
[doc("a # not")]
r:
    echo "# not" {{ x }} # gone
    # gone too
    echo done

s:
    #!/bin/sh
    # a body's comment
    cat <<EOF
    # a here-document's body stays
    EOF
FIXTURE

cat >"$R/q.sql" <<'FIXTURE'
-- A header.

SELECT '-- not', 'it''s /* not */', E'\' -- not', "col--x", $$ -- not $$, $t$ /* not */ $t$; -- trailing
/* a block
   over two lines */
SELECT 1 /* inline */ + 2;

-- alone

SELECT 3;
FIXTURE

cat >"$R/n.conf" <<'FIXTURE'
# A header.

server {
    listen 80; # trailing
    return 200 "# not";
    set $a foo#bar;
    # alone
}
FIXTURE

cat >"$R/.gitignore" <<'FIXTURE'
# A header.

node_modules
\#literal
# alone
dist/
FIXTURE

cat >"$R/.npmrc" <<'FIXTURE'
; A header.
# Another.
allow-git=root
  # indented
FIXTURE

printf '%s\n' '# A heading' >"$R/README.md"
printf '%s\n' '{ "a": "# not" }' >"$R/data.json"
printf '%s\n' '# a licence line' >"$R/LICENSE"
printf '%s\n' '# GET /' >"$R/req.http"
printf '%s\n' '#!/bin/sh' '# a fixture is data' >"$R/test/fixtures/x.sh"
git -C "$R" add -A
git -C "$R" commit -qm fixture
git clone -q "$R" "$S"

# --- --check -----------------------------------------------------------------

run_in "$R" --check
check "--check prints a comment as file:line" 1 "$RC" "a.ts:2"
check "--check reads a here-document as text" 1 "$RC" "s.sh:6"
check "--check counts what it printed" 1 "$RC" "comment(s) in 17 of 17 file(s)"
refute "--check never reads a shebang as a comment" 1 "$RC" ".githooks/pre-commit:1"
refute "--check never reads Markdown" 1 "$RC" "README.md"
refute "--check never reads a fixture" 1 "$RC" "test/fixtures"

run_in "$R" --check lib.sh README.md
check "--check with files reads only those in scope" 1 "$RC" "comment(s) in 1 of 1 file(s)"

# --- --write -----------------------------------------------------------------

run_in "$S" --write
check "--write succeeds" 0 "$RC" "strip-comments: sql: 1 of 1 file(s) rewritten, 6 line(s) removed"
check "--write counts each kind" 0 "$RC" "strip-comments: typescript: 3 of 3 file(s) rewritten"

same_text "typescript: strings, templates, SQL inside a template and regexes stay; lines, trailing space and blank runs go" "$S/a.ts" <<'FIXTURE'
#!/usr/bin/env node

const s = "// not a comment /* nor this */";
const t = `a // b
/* c */ ${s} d`;
const r = /\/\/ not a comment either/g;
const sql = `SELECT 1 -- not a comment
/* nor this */ FROM t`;
const q = 1 / 2;

export const u = q / 2 / 3 + t.length + r.lastIndex + sql.length;

export function call(a: number, b: number): number {
  return a + b;
}

call(1, 2);

export type Pair = { left: number; right: number };
FIXTURE

same_text "tsx: a comment goes with its braces; JSX text stays" "$S/b.tsx" <<'FIXTURE'
export const A = () => (
  <div>
    <p>text // stays /* stays */</p>
    <p>ab</p>
  </div>
);
FIXTURE

same_text "javascript: a division is not a regex, and a regex is not a comment" "$S/c.mjs" <<'FIXTURE'
const a = 4;
const b = 2;
const g = 1;
export const division = a / b / g;
export const regex = /\/* not a comment */g;
FIXTURE

same_text "shell: shebang, quoting, \$#, \${#v}, a # in a word and a here-document stay; a continued line keeps its end" "$S/s.sh" <<'FIXTURE'
#!/bin/sh

set -eu
echo "# not" '# not' $# ${#HOME} foo#bar
echo $((1 + 2))
cat <<EOF
# a here-document's body stays
EOF
echo one \

	two

echo three
FIXTURE

same_text "shell: a header leaves no blank first line" "$S/lib.sh" <<'FIXTURE'
lib() { :; }
FIXTURE

same_text "shell: a hook is shell" "$S/.githooks/pre-commit" <<'FIXTURE'
#!/bin/sh
exit 0
FIXTURE

same_text "shell: an extensionless file whose shebang names bash is shell" "$S/tool" <<'FIXTURE'
#!/usr/bin/env bash
echo tool
FIXTURE

same_text "quint: strings stay; doc, line, trailing and block comments go" "$S/m.qnt" <<'FIXTURE'
module m {
  val s = "// not /* not */"
  pure def f(x: int): int = x + 1
  val g = 2

  val h = 3
}
FIXTURE

same_text "css: strings stay; header, trailing and lone comments go" "$S/st.css" <<'FIXTURE'
.a {
  content: "/* not a comment */";
  color: red;
}

.b {
  color: blue;
}
FIXTURE

same_text "fluent: a # in a pattern stays; every kind of comment goes" "$S/f.ftl" <<'FIXTURE'
hello = Hello # not a comment

bye = Bye
FIXTURE

same_text "yaml: strings and block scalars stay" "$S/y.yaml" <<'FIXTURE'
a: 1
b: "# not a comment"
c: |
  # not a comment either
  text

d: 2
FIXTURE

same_text "dockerfile: directives and here-documents stay; a continued instruction loses the whole line" "$S/images/a/Dockerfile" <<'FIXTURE'
# syntax=docker/dockerfile:1
# escape=\

FROM alpine
RUN echo "# not" \
  && true
RUN <<EOF
# a here-document's body stays
EOF

CMD ["sh"]
FIXTURE

same_text "justfile: the file's and a recipe's #! stay, and strings and here-documents" "$S/justfile" <<'FIXTURE'
#!/usr/bin/env just --justfile
set shell := ["sh", "-c"]

x := "# not"

[doc("a # not")]
r:
    echo "# not" {{ x }}
    echo done

s:
    #!/bin/sh
    cat <<EOF
    # a here-document's body stays
    EOF
FIXTURE

same_text "sql: strings, identifiers and dollar quotes stay" "$S/q.sql" <<'FIXTURE'
SELECT '-- not', 'it''s /* not */', E'\' -- not', "col--x", $$ -- not $$, $t$ /* not */ $t$;
SELECT 1 + 2;

SELECT 3;
FIXTURE

same_text "conf: a quoted # and a # inside a word stay" "$S/n.conf" <<'FIXTURE'
server {
    listen 80;
    return 200 "# not";
    set $a foo#bar;
}
FIXTURE

same_text "ignore: an escaped # stays" "$S/.gitignore" <<'FIXTURE'
node_modules
\#literal
dist/
FIXTURE

same_text "npmrc: ; and # lines go, indented or not" "$S/.npmrc" <<'FIXTURE'
allow-git=root
FIXTURE

for out_of_scope in README.md data.json LICENSE req.http test/fixtures/x.sh; do
	if cmp -s "$R/$out_of_scope" "$S/$out_of_scope"; then RC=0; else RC=1; fi
	echo "compared $out_of_scope" >"$OUT"
	check "out of scope and untouched: $out_of_scope" 0 "$RC" "compared $out_of_scope"
done

set +e
(cd "$S" && "$ROOT/node_modules/.bin/prettier" --check a.ts b.tsx c.mjs st.css y.yaml) >"$OUT" 2>&1
RC=$?
set -e
check "every rewritten file Prettier formats passes prettier --check" 0 "$RC" "All matched files use Prettier code style"

git -C "$S" add -A
git -C "$S" -c user.email=t@example.com -c user.name=t commit -qm stripped
run_in "$S" --write
check "a second --write rewrites nothing" 0 "$RC" "typescript: 0 of 3 file(s) rewritten, 0 line(s) removed"
git -C "$S" status --porcelain >"$OUT"
if [ -s "$OUT" ]; then RC=1; else RC=0; fi
echo "status read" >>"$OUT"
check "a second --write changes no file" 0 "$RC" "status read"

run_in "$S" --check
check "--check finds nothing after --write" 0 "$RC" "0 comment(s) in 0 of 17 file(s)"

# --- --compare ---------------------------------------------------------------

run_in "$WORK" --compare "$R" "$S"
check "--compare holds every compared kind the same" 0 "$RC" "typescript: 3 file(s) the same, 0 differ"
check "--compare reads shell by its parser" 0 "$RC" "shell: 4 file(s) the same, 0 differ"
check "--compare reads quint by its IR" 0 "$RC" "quint: 1 file(s) the same, 0 differ"
check "--compare says which kinds the suite holds instead" 0 "$RC" "sql: 1 file(s) not compared; the suite's cases hold this kind"

D="$WORK/damaged"
cp -R "$S" "$D"
sed -i.bak '/^export type Pair/d' "$D/a.ts"
sed -i.bak '/^echo three$/d' "$D/s.sh"
sed -i.bak '/val h = 3/d' "$D/m.qnt"
sed -i.bak '/color: blue;/d' "$D/st.css"
sed -i.bak '/^bye = Bye$/d' "$D/f.ftl"
sed -i.bak '/^d: 2$/d' "$D/y.yaml"
run_in "$WORK" --compare "$R" "$D"
check "--compare names a deleted type declaration" 1 "$RC" "a.ts: differs"
check "--compare names a deleted shell command" 1 "$RC" "s.sh: differs"
check "--compare names a deleted quint declaration" 1 "$RC" "m.qnt: differs"
check "--compare names a deleted css declaration" 1 "$RC" "st.css: differs"
check "--compare names a deleted fluent message" 1 "$RC" "f.ftl: differs"
check "--compare names a deleted yaml entry" 1 "$RC" "y.yaml: differs"

# --- JSX text either side of a lone comment ------------------------------------

J="$WORK/jsx"
fresh_repo "$J"
cat >"$J/b.tsx" <<'FIXTURE'
export const A = () => (
  <p>
    text one
    {/* alone on its line, between two texts */}
    text two
  </p>
);
FIXTURE
git -C "$J" add -A
cp "$J/b.tsx" "$WORK/jsx-before.tsx"
run_in "$J" --write
check "JSX text either side of a removed comment renders as it did: a removal that would join them could not be made" 2 "$RC" "COULD NOT READ b.tsx: removing a JSX comment would change the text either side of it"
if cmp -s "$WORK/jsx-before.tsx" "$J/b.tsx"; then RC=0; else RC=1; fi
echo "compared b.tsx" >"$OUT"
check "JSX text either side of a removed comment renders as it did: the file is left as it was" 0 "$RC" "compared b.tsx"

JS="$WORK/jsx-joined"
cp "$WORK/jsx-before.tsx" "$J/b.tsx"
cp -R "$J" "$JS"
cat >"$JS/b.tsx" <<'FIXTURE'
export const A = () => (
  <p>
    text one
    text two
  </p>
);
FIXTURE
run_in "$WORK" --compare "$J" "$JS"
check "--compare names two JSX texts joined into one" 1 "$RC" "b.tsx: differs"

# --- could not run -------------------------------------------------------------

printf '%s\n' 'echo "unterminated' >"$S/broken.sh"
run_in "$S" --check broken.sh
check "a shell file its parser refuses could not be read" 2 "$RC" "COULD NOT READ broken.sh"

mkdir -p "$WORK/bare"
run_in "$WORK/bare" --check
check "outside a git checkout it could not run" 2 "$RC" "not a git checkout"

done_ "strip-comments.test"

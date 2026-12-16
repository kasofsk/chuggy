#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/check-console-sheets.sh"
BARE="$(mktemp -d)"
trap 'rm -rf "$WORK" "$BARE"' EXIT

R="$WORK/repo"
SHEETS="ui/chuggy-ui/app/browser/ui"
TOKENS="ui/chuggy-ui/app/styles/tokens.css"

run_in() {
	_dir="$1"
	shift
	OUT="$WORK/.out"
	set +e
	(cd "$_dir" && "$SUT" "$@") >"$OUT" 2>&1
	RC=$?
	set -e
}

sheet_saying() {
	fresh_repo "$R"
	mkdir -p "$R/$SHEETS" "$R/ui/chuggy-ui/app/styles"
	printf '%s\n' '@layer tokens { :root { --ink-1: light-dark(#151a17, #eef2ee); --space-2: 0.5rem; } }' \
		> "$R/$TOKENS"
	{
		printf '%s\n' '@layer ui {'
		printf '  %s\n' "$@"
		printf '%s\n' '}'
	} > "$R/$SHEETS/Pill.css"
	git -C "$R" add -A
	run_in "$R"
}

sheet_verbatim() {
	fresh_repo "$R"
	mkdir -p "$R/$SHEETS" "$R/ui/chuggy-ui/app/styles"
	printf '%s\n' '@layer tokens { :root { --ink-1: light-dark(#151a17, #eef2ee); } }' > "$R/$TOKENS"
	printf '%s\n' "$@" > "$R/$SHEETS/Pill.css"
	git -C "$R" add -A
	run_in "$R"
}

sheet_saying '.pill { color: #b3261e; }'
check "a hex is a finding" 1 "$RC" "#b3261e — a raw colour"

sheet_saying '.pill { background: rgb(20 30 20); }'
check "a colour function is a finding" 1 "$RC" "rgb() — a raw colour"

sheet_saying '.pill { background: oklch(0.7 0.1 150); }'
check "a colour function of the newer family is a finding" 1 "$RC" "oklch() — a raw colour"

sheet_saying '.pill { color: white; }'
check "a colour English has a name for is a finding" 1 "$RC" "white — a raw colour"

sheet_saying '.pill { color: lavender; }' '.pill-mark { background: peru; }' \
	'.pill-emphasis { border-color: rebeccapurple; }'
check "a colour outside the obvious names is a finding too" 1 "$RC" "lavender — a raw colour"
check "and so is each of the others in the same sheet" 1 "$RC" "rebeccapurple — a raw colour"

sheet_saying '.pill { padding: 0.75rem; }'
check "a rem is a finding" 1 "$RC" "0.75rem — a raw length"

sheet_saying '.pill { padding: 12px; }'
check "a px that is not a hairline is a finding" 1 "$RC" "12px — a raw length"

sheet_saying '.pill { margin-left: -8px; }'
check "a negative px is a finding" 1 "$RC" "-8px — a raw length"

sheet_saying '.pill { margin-top: -1.5rem; }'
check "a negative rem is a finding" 1 "$RC" "-1.5rem — a raw length"

sheet_saying '.pill { margin-bottom: -1px; }'
check "a negative hairline is not the hairline" 1 "$RC" "-1px — a raw length"

sheet_saying '.pill { margin: 0px; padding: 0rem; top: -0px; }'
check "a zero is exempt whatever unit it is written in" 0 "$RC" "0 finding(s)"

sheet_saying '@media (min-width: 52em) { .pill { padding: 0; } }'
check "a width no token names is a finding" 1 "$RC" "52em — a fourth breakpoint"

sheet_saying '.pill { white-space: nowrap; border: 1px solid currentColor; }' \
	'.pill-mark { width: 0.5em; height: 0.85em; border-radius: 50%; }' \
	'.pill-quiet { padding: 0; background: transparent; color: inherit; }'
check "a property name, a hairline, a zero and a ratio are silent" 0 "$RC" "0 finding(s)"

sheet_saying '.pill { rotate: calc(1rad * tan(0.5)); }'
check "a function whose name is a colour is silent" 0 "$RC" "0 finding(s)"

sheet_saying '.pill { color: var(--ink-1); padding: var(--space-2); }' \
	'@media (min-width: 60em) { .pill { padding: 0; } }'
check "a token and a named width are silent" 0 "$RC" "0 finding(s)"

sheet_saying '/* the wall is drawn in #b3261e until a token names it */' \
	'.pill { color: var(--ink-1); }'
check "a colour named in a comment is prose" 0 "$RC" "0 finding(s)"

sheet_saying '/* red, and' 'still 12px of comment */' '.pill { color: var(--ink-1); }'
check "a comment carries to the line after it" 0 "$RC" "0 finding(s)"

sheet_verbatim '@layer ui {' '  .pill {' '    color: var(--ink-1);' '  }' '}'
check "a sheet whose rules are inside its layer is clean" 0 "$RC" "0 finding(s)"

sheet_verbatim '@layer ui {' '  .pill {' '    color: var(--ink-1);' '  }' '}' \
	'' '.pill-inline.pill-live {' '  color: var(--ink-2);' '}'
check "a rule after the layer closes is a finding" 1 "$RC" ".pill-inline.pill-live — a rule outside the layer"

sheet_verbatim '.pill {' '  color: var(--ink-1);' '}'
check "a sheet with no layer at all is a finding" 1 "$RC" ".pill — a rule outside the layer"

sheet_verbatim '@media (min-width: 60em) {' '  .pill {' '    padding: 0;' '  }' '}'
check "an at-rule that is not a layer is a finding" 1 "$RC" "@media (min-width: 60em) — a rule outside the layer"

sheet_verbatim '@supports (display: grid) {' '  .pill {' '    padding: 0;' '  }' '}'
check "a supports block outside a layer is a finding" 1 "$RC" "@supports (display: grid) — a rule outside the layer"

sheet_verbatim '@container (min-width: 60em) {' '  .pill {' '    padding: 0;' '  }' '}'
check "a container query outside a layer is a finding" 1 "$RC" "@container (min-width: 60em) — a rule outside the layer"

sheet_verbatim '@keyframes pill-pulse {' '  0% {' '    opacity: 1;' '  }' '}'
check "keyframes outside a layer is a finding" 1 "$RC" "@keyframes pill-pulse — a rule outside the layer"

sheet_verbatim '@font-face {' '  font-family: Chuggy;' '}'
check "a font face outside a layer is a finding" 1 "$RC" "@font-face — a rule outside the layer"

sheet_verbatim '@theme inline reference {' '  --color-ink-1: var(--ink-1);' '}'
check "a theme block may sit at the top level" 0 "$RC" "0 finding(s)"

sheet_verbatim '@utility pill-inline {' '  color: var(--ink-1);' '}'
check "another tailwind at-rule is still a finding" 1 "$RC" "@utility pill-inline — a rule outside the layer"

sheet_verbatim '@charset "utf-8";' '@layer tokens, base, ui, page;' \
	'@layer ui {' '  .pill {' '    color: var(--ink-1);' '  }' '}'
check "a charset and a layer statement may lead a sheet" 0 "$RC" "0 finding(s)"

sheet_saying '.pill { color: var(--ink-1); }'
check "the clean line counts the sheets it read" 0 "$RC" "across 2 sheet(s)"

sheet_saying '.pill { color: var(--ink-1); }'
check "the token file's own values are not judged" 0 "$RC" "0 finding(s)"

fresh_repo "$R"
mkdir -p "$R/$SHEETS" "$R/ui/chuggy-ui/app/styles"
printf '%s\n' '.leaked { color: #151a17; }' > "$R/$TOKENS"
printf '%s\n' '@layer ui { .pill { color: var(--ink-1); } }' > "$R/$SHEETS/Pill.css"
git -C "$R" add -A
run_in "$R"
check "the token file's rules must still be in a layer" 1 "$RC" ".leaked — a rule outside the layer"

fresh_repo "$R"
mkdir -p "$R/$SHEETS" "$R/ui/chuggy-ui/app/styles"
printf '%s\n' '@layer tokens { :root { --ink-1: light-dark(#151a17, #eef2ee); } }' > "$R/$TOKENS"
printf '%s\n' '.badge { color: #e3b341; }' > "$R/ui/chuggy-ui/app/styles.css"
printf '%s\n' '@layer ui { .pill { color: var(--ink-1); } }' > "$R/$SHEETS/Pill.css"
git -C "$R" add -A
run_in "$R"
check "a sheet at the console's root is in the corpus" 1 "$RC" "across 3 sheet(s)"
check "a sheet at the console's root is held to both clauses" 1 "$RC" ".badge — a rule outside the layer"

fresh_repo "$R"
mkdir -p "$R/$SHEETS"
printf '%s\n' '@layer ui { .pill { color: var(--ink-1); } }' > "$R/$SHEETS/Pill.css"
git -C "$R" add -A
run_in "$R"
check "no token file exits 2, not 0" 2 "$RC" "no definition site"

fresh_repo "$R"
mkdir -p "$R/ui/chuggy-ui/app/styles" "$R/elsewhere"
printf '%s\n' '@layer tokens { :root { --ink-1: light-dark(#151a17, #eef2ee); } }' > "$R/$TOKENS"
printf '%s\n' '.badge { color: #e3b341; }' > "$R/elsewhere/stray.css"
git -C "$R" add -A
run_in "$R" elsewhere/stray.css
check "a named file is scanned wherever it lives" 1 "$RC" "#e3b341 — a raw colour"

run_in "$BARE"
check "outside a git checkout exits 2, not 0" 2 "$RC" "not a git checkout"

done_ "check-console-sheets.test.sh"

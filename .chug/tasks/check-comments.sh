#!/bin/sh
set -eu
export LC_ALL=C

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "check-comments: LINTER ERROR — not a git checkout, so there is no corpus to read" >&2
	exit 2
fi
cd "$root" || exit 2

set -f
if [ "$#" -eq 0 ]; then
	corpus="$(git ls-files '*.ts' '*.tsx' 2>/dev/null || true)"
	if [ -z "$corpus" ]; then
		echo "check-comments: LINTER ERROR — no tracked *.ts or *.tsx; the glob matched nothing"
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
	echo "check-comments: no readable files to scan"
	exit 0
fi

set -f
IFS='
'
set -- $files
unset IFS
set +f

if ! command -v node >/dev/null 2>&1; then
	echo "check-comments: LINTER ERROR — no node, so nothing can parse the corpus"
	exit 2
fi
if [ ! -f node_modules/typescript/package.json ]; then
	echo "check-comments: LINTER ERROR — no typescript in node_modules. Install with \`npm ci\`."
	exit 2
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

set +e
node -e '
const ts = require(process.cwd() + "/node_modules/typescript");
const fs = require("node:fs");

/* The rules that exist to be unsuppressible: the boundary, purity and
   exhaustiveness rules this tree states as house rules. */
const sealed = new Set([
	"@typescript-eslint/switch-exhaustiveness-check",
	"no-restricted-globals",
	"no-restricted-imports",
	"no-restricted-properties",
	"@typescript-eslint/no-floating-promises",
	"@typescript-eslint/no-misused-promises",
	"copy/no-literal-text",
]);

/* The console copy rule, named anywhere in a comment, as a mark excusing it. */
const copyRule = "copy/no-literal-text";
const copyRefused = copyRule + " is not suppressible: what a reader is shown is the copy catalog\x27s";

/* Every comment is trivia before some token, and JSX text is a token whose
   content is never trivia: so the parser tree, read leaf by leaf, finds each
   comment once and nothing that only looks like one. */
function commentsOf(file, text) {
	const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
	const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, kind);
	const found = new Map();
	const leaf = (node) => {
		if (node.kind === ts.SyntaxKind.JsxText || node.kind === ts.SyntaxKind.JsxTextAllWhiteSpaces) return;
		for (const read of [ts.getTrailingCommentRanges, ts.getLeadingCommentRanges])
			for (const range of read(text, node.pos) ?? []) found.set(range.pos, range);
	};
	const visit = (node) => {
		if (node.kind <= ts.SyntaxKind.LastToken) return leaf(node);
		for (const child of node.getChildren(sf)) if (!ts.isJSDoc(child)) visit(child);
	};
	visit(sf);
	const lineOf = (pos) => sf.getLineAndCharacterOfPosition(pos).line + 1;
	return [...found.values()]
		.sort((a, b) => a.pos - b.pos)
		.map((range) => ({ body: text.slice(range.pos, range.end), line: lineOf(range.pos) }));
}

function judgeDoc(body) {
	const prose = body
		.slice(3, -2)
		.replace(/\n/g, "")
		.replace(/\*/g, " ")
		.replace(/`[^`]*`/g, "X");
	const sentences = (prose.match(/[.!?]+([ \t\n]|$)/g) ?? []).length;
	if (sentences > 2) return "a doc comment of " + sentences + " sentences; the cap is two";
}

function judgeLine(rest) {
	const trimmed = rest.replace(/^[ \t]+/, "").replace(/[ \t]+$/, "");
	if (/^@ts-ignore/.test(trimmed))
		return "@ts-ignore suppresses without saying what it expected; use @ts-expect-error";
	if (/^@ts-expect-error/.test(trimmed)) {
		if (trimmed.length - "@ts-expect-error".length < 10)
			return "@ts-expect-error needs a description of what is expected";
		return;
	}
	if (/^prettier-ignore$/.test(trimmed)) return;
	if (/^jscpd:ignore-(start|end)/.test(trimmed)) {
		if (/^jscpd:ignore-(start|end)$/.test(trimmed))
			return "a jscpd directive states its reason on the directive line";
		return;
	}
	if (/^eslint-disable-next-line[ \t]/.test(trimmed)) {
		const rules = trimmed
			.replace(/^eslint-disable-next-line[ \t]+/, "")
			.replace(/[ \t]*--.*$/, "")
			.split(",")
			.map((rule) => rule.trim());
		if (rules.every((rule) => rule === "")) return "eslint-disable-next-line names the rule it disables";
		const rule = rules.find((named) => sealed.has(named));
		if (rule === copyRule) return copyRefused;
		if (rule !== undefined)
			return rule + " is a boundary, purity or exhaustiveness rule and is not suppressible";
		return;
	}
	if (/^eslint-/.test(trimmed) && trimmed.includes(copyRule)) return copyRefused;
	return "a line comment; /** */ is the only prose a source file carries";
}

for (const file of process.argv.slice(1)) {
	let seenHeader = false;
	for (const { body, line } of commentsOf(file, fs.readFileSync(file, "utf8"))) {
		let finding;
		if (body.startsWith("//")) finding = judgeLine(body.slice(2));
		else if (body.length < 4 || !body.endsWith("*/")) finding = "unterminated comment";
		else if (!body.startsWith("/**") && body.includes(copyRule)) finding = copyRefused;
		else if (!body.startsWith("/**") || body === "/**/") finding = "a block comment that is not a doc comment";
		/* The first doc comment in a file is the module header and carries no cap. */
		else if (!seenHeader) seenHeader = true;
		else finding = judgeDoc(body);
		if (finding) console.log("ERROR " + file + ":" + line + ": " + finding);
	}
}
' -- "$@" >"$work/findings" 2>"$work/err"
rc=$?
set -e
if [ "$rc" -ne 0 ]; then
	echo "check-comments: LINTER ERROR — the parser could not read the corpus (rc=$rc)"
	sed 's/^/    /' "$work/err"
	exit 2
fi

cat "$work/findings"
found="$(grep -c . "$work/findings" || true)"
echo "check-comments: $found finding(s) across $(printf '%s' "$files" | grep -c .) file(s)"
[ "$found" -eq 0 ]

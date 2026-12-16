#!/bin/sh
# Shell test for check-spicedb.sh.
#
# THE ZED ON PATH IS A STAND-IN, because these suites run on machines without
# zed. It reports itself as `STANDIN_VERSION`, or the version the fixture
# Dockerfile pins, logs what it was asked to validate, and answers each file as
# the environment tells it: the validation file with the exit
# `STANDIN_VALIDATION_RC` names, a fixture `STANDIN_ACCEPTS` names with 0, one
# `STANDIN_OTHER` names with 1 and an error naming its relationship for another
# reason, one `STANDIN_CRASH` names with an exit zed has no use for, and any
# other fixture with 1 and the error zed gives a subject the relation does not
# allow. The schema itself is never read here; the
# gate proves it against the real zed.
#
# Run:  .chug/tasks/check-spicedb.test.sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/check-spicedb.sh"
R="$WORK/repo"
LOG="$WORK/.zed-log"

# The shell's own tools and no zed, and beside it the same with the stand-in.
BIN="$WORK/bin"
ZED_BIN="$WORK/zedbin"
mkdir -p "$BIN" "$ZED_BIN"
for tool in git sed find sort grep head mktemp cat rm basename; do
	ln -sf "$(command -v "$tool")" "$BIN/$tool"
	ln -sf "$(command -v "$tool")" "$ZED_BIN/$tool"
done
cat >"$ZED_BIN/zed" <<'SH'
#!/bin/sh
if [ "$1" = version ]; then
	echo "zed v${STANDIN_VERSION:-9.8.7}"
	exit 0
fi
echo "$*" >>"$STANDIN_LOG"
file="$3"
name="$(basename "$file")"
if [ "$name" = schema.test.yaml ]; then
	echo "stand-in validated $file"
	exit "${STANDIN_VALIDATION_RC:-0}"
fi
case "$name" in
"${STANDIN_ACCEPTS:-}") echo "Success!"; exit 0 ;;
"${STANDIN_OTHER:-}") echo "error: parse error in \`$(sed -n 's/^relationships: *//p' "$file")\`: relation not found"; exit 1 ;;
"${STANDIN_CRASH:-}") echo "panic"; exit 3 ;;
esac
echo "error: parse error in \`$(sed -n 's/^relationships: *//p' "$file")\`: subjects of type \`user\` are not allowed on relation \`user#x\`"
exit 1
SH
chmod +x "$ZED_BIN/zed"

fixture_repo() {
	fresh_repo "$R"
	mkdir -p "$R/src/adapters/spicedb/refused" "$R/images/worker"
	printf 'definition user {}\n' >"$R/src/adapters/spicedb/schema.zed"
	printf 'schemaFile: ./schema.zed\n' >"$R/src/adapters/spicedb/schema.test.yaml"
	printf 'schemaFile: ../schema.zed\nrelationships: user:a#x@user:b\n' >"$R/src/adapters/spicedb/refused/one.yaml"
	printf 'schemaFile: ../schema.zed\nrelationships: user:c#y@user:d#z\n' >"$R/src/adapters/spicedb/refused/two.yaml"
	printf 'FROM scratch\nARG ZED_VERSION=9.8.7\n' >"$R/images/worker/Dockerfile"
}

run() { # [VAR=value...]
	OUT="$WORK/.out"
	: >"$LOG"
	set +e
	(cd "$R" && env PATH="$ZED_BIN" STANDIN_LOG="$LOG" "$@" "$SUT") >"$OUT" 2>&1
	RC=$?
	set -e
}

fixture_repo
run
check "a schema that validates and refuses every fixture is clean" 0 "$RC" \
	"check-spicedb: clean — src/adapters/spicedb/schema.test.yaml validated, and the schema refused each of 2 fixture(s)"
OUT="$LOG"
check "the validation file is validated with warnings as errors" 0 "$RC" \
	"validate --fail-on-warn src/adapters/spicedb/schema.test.yaml"
check "each fixture is validated with warnings as errors" 0 "$RC" \
	"validate --fail-on-warn src/adapters/spicedb/refused/two.yaml"

run STANDIN_VALIDATION_RC=1
check "a validation file zed fails is a finding" 1 "$RC" \
	"check-spicedb: FAILED — src/adapters/spicedb/schema.test.yaml does not validate"

run STANDIN_ACCEPTS=two.yaml
check "a fixture the schema accepts is a finding" 1 "$RC" \
	"check-spicedb: FAILED — the schema accepts user:c#y@user:d#z (src/adapters/spicedb/refused/two.yaml)"

run STANDIN_OTHER=one.yaml
check "a fixture refused for another reason than its subject is a finding" 1 "$RC" \
	"check-spicedb: FAILED — zed refused src/adapters/spicedb/refused/one.yaml other than for user:a#x@user:b's subject"

run STANDIN_VALIDATION_RC=1 STANDIN_ACCEPTS=one.yaml
check "every finding is counted, not only the first" 1 "$RC" "check-spicedb: 2 finding(s)"

run STANDIN_VALIDATION_RC=4
check "an exit zed has no use for on the validation file could not run" 2 "$RC" \
	"check-spicedb: LINTER ERROR — zed exited 4 on src/adapters/spicedb/schema.test.yaml"

run STANDIN_CRASH=two.yaml
check "an exit zed has no use for on a fixture could not run" 2 "$RC" \
	"check-spicedb: LINTER ERROR — zed exited 3 on src/adapters/spicedb/refused/two.yaml"

OUT="$WORK/.out"
set +e
(cd "$R" && env PATH="$BIN" "$SUT") >"$OUT" 2>&1
RC=$?
set -e
check "no zed on PATH could not run" 2 "$RC" "check-spicedb: LINTER ERROR — no zed on PATH."
check "no zed names the version the worker image pins, and where to get it" 2 "$RC" \
	"install zed 9.8.7 from https://github.com/authzed/zed/releases"

run STANDIN_VERSION=9.8.6
check "a zed at another version than the pin could not run" 2 "$RC" \
	"check-spicedb: LINTER ERROR — zed on PATH reports 'zed v9.8.6', not zed v9.8.7."
check "another zed names the pinned version, and where to get it" 2 "$RC" \
	"install zed 9.8.7 from https://github.com/authzed/zed/releases"
OUT="$LOG"
refute "another zed validates nothing" 2 "$RC" "validate"

printf 'FROM scratch\n' >"$R/images/worker/Dockerfile"
run
check "a worker image that pins no zed could not run" 2 "$RC" \
	"check-spicedb: LINTER ERROR — images/worker/Dockerfile pins no ZED_VERSION"

for input in schema.zed schema.test.yaml; do
	fixture_repo
	rm "$R/src/adapters/spicedb/$input"
	run
	check "no $input could not run" 2 "$RC" "check-spicedb: LINTER ERROR — no src/adapters/spicedb/$input"
	OUT="$LOG"
	refute "no $input asks zed nothing" 2 "$RC" "validate"
done

fixture_repo
rm "$R/src/adapters/spicedb/refused/"*.yaml
run
check "no refused fixture could not run" 2 "$RC" "no fixture under src/adapters/spicedb/refused"

fixture_repo
printf 'schemaFile: ../schema.zed\nrelationships: |-\n  user:a#x@user:b\n' >"$R/src/adapters/spicedb/refused/two.yaml"
run
check "a fixture without its relationship on one line could not run" 2 "$RC" \
	"src/adapters/spicedb/refused/two.yaml holds no single relationship"
OUT="$LOG"
refute "a malformed fixture asks zed nothing" 2 "$RC" "validate"

OUT="$WORK/.out"
set +e
(cd "$WORK" && env PATH="$ZED_BIN" "$SUT") >"$OUT" 2>&1
RC=$?
set -e
check "outside a git checkout it could not run" 2 "$RC" "check-spicedb: LINTER ERROR — not a git checkout"

done_ check-spicedb.test.sh

#!/bin/sh
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/_suite.sh"
SUT="$HERE/emit-goldens.sh"
ROOT="$(cd "$HERE/../.." && pwd)"
trap 'rm -rf "$WORK"' EXIT

OUT="$WORK/.out"

run_emit() {
	_dir="$1"
	shift
	set +e
	(cd "$ROOT" && CHUG_GOLDEN_DIR="$_dir" "$SUT" "$@") >"$OUT" 2>&1
	RC=$?
	set -e
}

one_row_manifest() {
	mkdir -p "$1"
	cat > "$1/manifest.json" <<-JSON
	{
	  "goldens": [
	    {
	      "name": "probe",
	      "instance": "mc_chuggy",
	      "module": "mc_chuggy",
	      "source": "model/mc/mc_chuggy.qnt",
	      "step": "step",
	      "seed": "0x1",
	      "maxSamples": 1,
	      "maxSteps": 6,
	      "invariant": "",
	      "steps": 6,
	      "quintVersion": "0.33.1",
	      "purpose": "a suite fixture"
	    }
	  ]
	}
	JSON
}

run_emit "$WORK/absent"
check "no manifest exits 2, not 0" 2 "$RC" "there is nothing to regenerate"

mkdir -p "$WORK/empty"
printf '%s\n' '{ "goldens": [] }' > "$WORK/empty/manifest.json"
run_emit "$WORK/empty"
check "a manifest listing nothing exits 2, not 0" 2 "$RC" "lists no goldens"

mkdir -p "$WORK/broken"
printf '%s\n' 'not json at all' > "$WORK/broken/manifest.json"
run_emit "$WORK/broken"
check "an unreadable manifest exits 2, not 0" 2 "$RC" "could not be read"

one_row_manifest "$WORK/named"
run_emit "$WORK/named" no-such-row
check "a name matching no row exits 2, not 0" 2 "$RC" "no manifest row matched"

one_row_manifest "$WORK/det"
run_emit "$WORK/det"
check "a row regenerates" 0 "$RC" "1 golden(s) written"

cp "$WORK/det/probe.itf.json" "$WORK/first.json"
run_emit "$WORK/det"
if cmp -s "$WORK/first.json" "$WORK/det/probe.itf.json"; then
	echo "ok   - two regenerations are byte-identical"
	pass=$((pass + 1))
else
	echo "FAIL - two regenerations differ:"
	diff "$WORK/first.json" "$WORK/det/probe.itf.json" | head -20
	fail=$((fail + 1))
fi

if grep -q '"timestamp"' "$WORK/det/probe.itf.json"; then
	echo "FAIL - the wall clock survived normalisation"
	fail=$((fail + 1))
else
	echo "ok   - the wall clock is normalised out"
	pass=$((pass + 1))
fi

if grep -q '"description"' "$WORK/det/probe.itf.json"; then
	echo "FAIL - the dated description survived normalisation"
	fail=$((fail + 1))
else
	echo "ok   - the dated description is normalised out"
	pass=$((pass + 1))
fi

for keeper in '"format"' '"source"' '"status"'; do
	if grep -q "$keeper" "$WORK/det/probe.itf.json"; then
		echo "ok   - $keeper is kept"
		pass=$((pass + 1))
	else
		echo "FAIL - $keeper was dropped by normalisation"
		fail=$((fail + 1))
	fi
done

if grep -q '"#meta"' "$WORK/det/probe.itf.json"; then
	echo "ok   - the per-state index is kept"
	pass=$((pass + 1))
else
	echo "FAIL - the per-state index was dropped"
	fail=$((fail + 1))
fi

if (cd "$ROOT" && ./node_modules/.bin/prettier --check --log-level warn "$WORK/det/probe.itf.json") > /dev/null 2>&1; then
	echo "ok   - a regenerated golden is already in the formatter's shape"
	pass=$((pass + 1))
else
	echo "FAIL - a regenerated golden does not survive the format stage"
	fail=$((fail + 1))
fi

mkdir -p "$WORK/aimed"
cat > "$WORK/aimed/manifest.json" <<'JSON'
{
  "goldens": [
    {
      "name": "unhittable",
      "instance": "mc_chuggy",
      "module": "mc_chuggy",
      "source": "model/mc/mc_chuggy.qnt",
      "step": "step",
      "seed": "0x1",
      "maxSamples": 30,
      "maxSteps": 4,
      "invariant": "lastEvent != \"no-such-event-exists\"",
      "steps": 0,
      "quintVersion": "0.33.1",
      "purpose": "an aim that cannot be met"
    }
  ]
}
JSON
run_emit "$WORK/aimed"
check "an aim that is never met is a failure, not a shorter corpus" 1 "$RC" "the invariant was not refuted"

done_ "emit-goldens.test.sh"

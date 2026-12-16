unit_suites_list() {
	unit_suites=""
	unit_owned=""
	unit_tracked="$(git -c core.quotePath=false ls-files '*.test.ts' 2>/dev/null)" || return 2
	[ -n "$unit_tracked" ] || return 1
	unit_suites="$(printf '%s\n' "$unit_tracked" | grep -Ev "$unit_suites_owned" || true)"
	unit_owned="$(printf '%s\n' "$unit_tracked" | grep -E "$unit_suites_owned" || true)"
}
unit_suites_owned='^test/conformance/[^/]*\.test\.ts$|^test/random/[^/]*\.test\.ts$|^test/postgres/[^/]*\.test\.ts$|^test/keto/[^/]*\.test\.ts$|^test/spicedb/[^/]*\.test\.ts$|^ui/'

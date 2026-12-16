test_timeout_read() {
	test_timeout_ms="${CHUG_TEST_TIMEOUT_MS:-60000}"
	case "$test_timeout_ms" in
	'' | *[!0-9]* | 0*)
		echo "$1: LINTER ERROR — CHUG_TEST_TIMEOUT_MS=$test_timeout_ms is not a whole number of milliseconds above zero, so no test can be capped"
		exit 2
		;;
	esac
}

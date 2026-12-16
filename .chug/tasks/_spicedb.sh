# A SpiceDB for a gate to run against: the `spicedb` on PATH, started for the
# run as `serve-testing` and stopped by `spicedb_release`.
#
# Contract for a sourcing gate (source as "$here/_spicedb.sh" via a $here
# resolved from $0 before any cd, as `_postgres.sh` prescribes; the sourcing
# gate sets its own shell options):
#   call      spicedb_acquire <message prefix>
#   provides  $spicedb_endpoint           the gRPC endpoint that writes
#             $spicedb_readonly_endpoint  the read-only gRPC endpoint
#             $spicedb_subject            what the verdict line should name
#             spicedb_release             for the caller's EXIT trap, set
#                                         before the call
#   exits     2 through the caller's shell when no server can be had
#   claims    its working names — $spicedb_port, $spicedb_readonly_port,
#             $spicedb_ready_secs, $spicedb_log_lines, $spicedb_prefix,
#             $spicedb_binary, $spicedb_version, $spicedb_pinned,
#             $spicedb_port_asked, $spicedb_waited, $spicedb_exit,
#             $spicedb_pid, $spicedb_log — in the sourcing gate's namespace
#
# `serve-testing` holds everything in memory and keeps a datastore per token,
# so a suite under a token of its own sees nothing another wrote.
#
# BOTH ENDPOINTS ARE BOUND TO LOOPBACK, because `serve-testing` binds every
# interface unless told otherwise, and each has a port of its own below the
# range the kernel hands to outgoing connections, for the reason `_keto.sh`
# gives. It is started in an environment holding nothing, since SpiceDB reads
# a flag from a `SPICEDB_` variable as readily as from its command line.
#
# A PORT SOMETHING ALREADY ANSWERS ON IS A COULD-NOT-RUN, SAID BEFORE THE
# START, because the wait would be answered by whoever holds it. A port
# SpiceDB cannot bind ends the process, and the wait reports its exit.
#
# Env:
#   CHUG_SPICEDB_PORT          the port of the writing endpoint
#   CHUG_SPICEDB_READONLY_PORT the port of the read-only endpoint
#   CHUG_SPICEDB_READY_SECS    how long to wait for both to answer

spicedb_port="${CHUG_SPICEDB_PORT:-25051}"
spicedb_readonly_port="${CHUG_SPICEDB_READONLY_PORT:-25052}"
spicedb_ready_secs="${CHUG_SPICEDB_READY_SECS:-30}"
# How much of what the process said is printed when it never answers.
spicedb_log_lines=5
spicedb_pid=""
spicedb_log=""

# Whether something accepts a connection on a loopback port.
spicedb_answers() { # <port>
	node -e '
const socket = require("node:net").connect(Number(process.argv[1]), "127.0.0.1");
socket.setTimeout(2000, () => process.exit(1));
socket.on("connect", () => process.exit(0));
socket.on("error", () => process.exit(1));
' "$1" 2>/dev/null
}

# Stops the process this run started and removes its log; told `said`, prints
# the end of that log first, which is complete only once the process is gone.
spicedb_release() { # [said]
	[ -n "$spicedb_pid" ] || return 0
	kill "$spicedb_pid" 2>/dev/null || true
	wait "$spicedb_pid" 2>/dev/null || true
	if [ "${1:-}" = said ] && [ -s "$spicedb_log" ]; then
		echo "$spicedb_prefix:                The last it said:"
		tail -n "$spicedb_log_lines" "$spicedb_log"
	fi
	rm -f "$spicedb_log"
	spicedb_pid=""
}

spicedb_fail() { # <reason>
	echo "$spicedb_prefix: LINTER ERROR — $1"
	spicedb_release said
	exit 2
}

spicedb_acquire() { # <message prefix>
	spicedb_prefix="$1"

	if ! command -v node >/dev/null 2>&1; then
		echo "$spicedb_prefix: LINTER ERROR — no node, so nothing can run"
		exit 2
	fi
	spicedb_binary="$(command -v spicedb || true)"
	if [ -z "$spicedb_binary" ]; then
		spicedb_pinned="$(sed -n 's/^ARG SPICEDB_VERSION=//p' "$(git rev-parse --show-toplevel)/images/worker/Dockerfile" 2>/dev/null | head -n 1)"
		echo "$spicedb_prefix: LINTER ERROR — no spicedb on PATH, so no SpiceDB can be started."
		echo "$spicedb_prefix:                Install spicedb ${spicedb_pinned:-at the version images/worker/Dockerfile pins as SPICEDB_VERSION}" \
			"from https://github.com/authzed/spicedb/releases, or run in the worker image, which ships it."
		exit 2
	fi
	spicedb_version="$("$spicedb_binary" version 2>/dev/null | sed -n 's/^spicedb //p' | head -n 1)"
	spicedb_subject="spicedb${spicedb_version:+ $spicedb_version} from PATH"
	spicedb_endpoint="127.0.0.1:$spicedb_port"
	spicedb_readonly_endpoint="127.0.0.1:$spicedb_readonly_port"

	for spicedb_port_asked in "$spicedb_port" "$spicedb_readonly_port"; do
		if spicedb_answers "$spicedb_port_asked"; then
			echo "$spicedb_prefix: LINTER ERROR — something is already listening on port $spicedb_port_asked, and this run did not start it."
			echo "$spicedb_prefix:                Stop what holds it, or set CHUG_SPICEDB_PORT and CHUG_SPICEDB_READONLY_PORT."
			exit 2
		fi
	done

	if ! spicedb_log="$(mktemp 2>/dev/null)"; then
		echo "$spicedb_prefix: LINTER ERROR — no temporary file for the log of $spicedb_binary"
		exit 2
	fi
	env -i "$spicedb_binary" serve-testing --skip-release-check \
		--grpc-addr "$spicedb_endpoint" --readonly-grpc-addr "$spicedb_readonly_endpoint" \
		>"$spicedb_log" 2>&1 </dev/null &
	spicedb_pid=$!
	echo "$spicedb_prefix: started $spicedb_subject on ports $spicedb_port and $spicedb_readonly_port"

	spicedb_waited=0
	until spicedb_answers "$spicedb_port" && spicedb_answers "$spicedb_readonly_port"; do
		if ! kill -0 "$spicedb_pid" 2>/dev/null; then
			spicedb_exit=0
			wait "$spicedb_pid" 2>/dev/null || spicedb_exit=$?
			spicedb_fail "$spicedb_subject exited with status $spicedb_exit before both endpoints answered"
		fi
		if [ "$spicedb_waited" -ge "$spicedb_ready_secs" ]; then
			spicedb_fail "$spicedb_subject did not answer on both endpoints within ${spicedb_ready_secs}s"
		fi
		sleep 1
		spicedb_waited=$((spicedb_waited + 1))
	done
}

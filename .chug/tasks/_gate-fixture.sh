# What a suite driving a server-acquiring gate needs of the world: a PATH with
# no docker on it, a socket that answers like a server, a Keto stand-in, and
# the fixtures those cases write into a throwaway checkout.
#
# THE SERVERS ARE NEVER REAL HERE. What is under test in such a suite is the
# gate's sequencing and its verdict; the adapters are tested against real
# servers by the gates themselves. A fixture that needed a database to say
# anything about a script would leave a machine without one unable to check the
# script either.
#
# Contract for a sourcing suite (source after `_suite.sh`, whose $WORK this
# uses and whose EXIT trap this replaces to also kill the socket):
#   provides  $BIN      a directory holding node and the shell's own tools and
#                       no docker, for a case that runs the gate with PATH=$BIN
#             $ANSWERS  a postgres:// URL naming a socket that accepts and
#                       says nothing — enough for the reachability probe, and
#                       not a database
#             $SILENT   a loopback address nothing listens on
#             run_gate  run $SUT in a directory under named variables, into
#                       $OUT and $RC
#             passing_suite / failing_suite   a fixture suite at a path
#             database_helper_double          a stand-in for
#                       `postgres-databases.ts` in a fixture checkout, logging
#                       every call to $CHUG_PG_HELPER_LOG
#             names_shared / names_unfit   what two runs' helper logs, or one
#                       run's, say about the names they made, into $OUT
#             keto_double / keto_double_stop   a Keto stand-in admitting the
#                       namespaces named, at $KETO_ANSWERS, run by $AUTHORITY
#             port_written   wait for a background fixture's port, as $KETO_PORT
#             free_port      a loopback port nothing holds
#   expects   $SUT      the gate under test, for run_gate
#   exits     2 through the sourcing suite when the socket never opens

NODE_DIR="$(dirname "$(command -v node)")"
BIN="$WORK/bin"
mkdir -p "$BIN"
ln -sf "$NODE_DIR/node" "$BIN/node"
for tool in git find grep sort dirname mktemp sed; do
	if command -v "$tool" >/dev/null 2>&1; then
		ln -sf "$(command -v "$tool")" "$BIN/$tool"
	fi
done

PORT_FILE="$WORK/.port"
node -e '
const fs = require("node:fs");
const net = require("node:net");
const server = net.createServer((socket) => socket.destroy());
server.listen(0, "127.0.0.1", () => {
  fs.writeFileSync(process.argv[1], String(server.address().port));
});
' "$PORT_FILE" &
SOCKET=$!

keto_double_stop() {
	[ -n "${KETO_DOUBLE:-}" ] || return 0
	kill "$KETO_DOUBLE" 2>/dev/null || true
	wait "$KETO_DOUBLE" 2>/dev/null || true
	KETO_DOUBLE=""
}

# The harness removes $WORK on exit; this adds the socket and any Keto double
# to what goes with it.
trap 'kill "$SOCKET" 2>/dev/null || true; keto_double_stop; rm -rf "$WORK"' EXIT

SOCKET_WAIT_SECS=10
waited=0
until [ -s "$PORT_FILE" ]; do
	if [ "$waited" -ge "$SOCKET_WAIT_SECS" ] || ! kill -0 "$SOCKET" 2>/dev/null; then
		echo "${0##*/}: LINTER ERROR — the fixture socket never opened"
		exit 2
	fi
	sleep 1
	waited=$((waited + 1))
done
ANSWERS="postgres://fixture@127.0.0.1:$(cat "$PORT_FILE")/ignored"

# An address on the loopback that nothing is listening on, which is the shape
# of a URL naming a server that is not running.
SILENT="127.0.0.1:1"

run_gate() { # <dir> [env=value...]
	OUT="$WORK/.out"
	set +e
	(cd "$1" && shift && env "$@" "$SUT") >"$OUT" 2>&1
	RC=$?
	set -e
}

passing_suite() { # <path>
	cat >"$1" <<'TS'
import { test } from "node:test";
test("a fixture case that needs no server", () => undefined);
TS
}

failing_suite() { # <path>
	cat >"$1" <<'TS'
import assert from "node:assert/strict";
import { test } from "node:test";
test("a fixture case that fails on purpose", () => assert.fail("as designed"));
TS
}

# A stand-in for the database helper a gate shells out to, which records what
# it was asked and can be made to refuse one command. It is what lets a case
# assert the names a run made and the ones it removed without a server.
database_helper_double() { # <fixture repo>
	mkdir -p "$1/.chug/tasks"
	export CHUG_PG_HELPER_LOG="$WORK/.helper"
	: >"$CHUG_PG_HELPER_LOG"
	cat >"$1/.chug/tasks/postgres-databases.ts" <<'TS'
import { appendFileSync } from "node:fs";
const [command, , ...databases] = process.argv.slice(2);
appendFileSync(process.env.CHUG_PG_HELPER_LOG, `${command} ${databases.join(" ")}\n`);
if (process.env.CHUG_PG_HELPER_FAIL === command) process.exitCode = 1;
TS
}

helper_names() { # <helper log> — every database name it was handed, one to a line
	awk '{ for (field = 2; field <= NF; field++) print $field }' "$1" | sort -u
}

# Whether two runs made or dropped a name in common, as a line in $OUT. A run
# that made none shares none trivially, and says so instead.
names_shared() { # <helper log> <helper log>
	helper_names "$1" >"$WORK/.names-first"
	helper_names "$2" >"$WORK/.names-second"
	OUT="$WORK/.shared"
	if [ ! -s "$WORK/.names-first" ] || [ ! -s "$WORK/.names-second" ]; then
		echo "a run made no name" >"$OUT"
	elif comm -12 "$WORK/.names-first" "$WORK/.names-second" | grep -q ''; then
		comm -12 "$WORK/.names-first" "$WORK/.names-second" | sed 's/^/both runs named /' >"$OUT"
	else
		echo "the runs share no name" >"$OUT"
	fi
}

# Every name a run handed the helper that PostgreSQL would truncate, as lines in
# $OUT, beside the count it checked.
names_unfit() { # <helper log>
	OUT="$WORK/.unfit"
	helper_names "$1" | awk '
		length($0) > 63 { print "truncated: " $0 }
		END { print NR " name(s) checked" }
	' >"$OUT"
}

KETO_PORT_FILE="$WORK/.keto-port"
# An authority answering the two paths `_keto.sh` waits on, and nothing else.
# The namespaces it admits are its argument, so a case can produce a server
# that is ready and carries some other model. Told a port something else holds,
# or told with `refused=<port>` that it could not have another, it stays up and
# silent and says why only as it is stopped, which is what Keto does.
AUTHORITY="$WORK/authority.cjs"
cat >"$AUTHORITY" <<'JS'
const fs = require("node:fs");
const http = require("node:http");
const [portFile, port, ...namespaces] = process.argv.slice(2);
const known = new Set(namespaces);
const refuse = (at) => `unable to listen on "127.0.0.1:${at}": address already in use`;
const told = namespaces.find((name) => name.startsWith("refused="));
let refusal = told ? refuse(told.slice("refused=".length)) : "";
process.on("SIGTERM", () => {
  if (refusal) console.error(refusal);
  process.exit(refusal ? 1 : 0);
});
const server = http.createServer((request, response) => {
  const at = new URL(request.url, "http://127.0.0.1");
  if (at.pathname === "/health/ready") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ status: "ok" }));
    return;
  }
  if (at.pathname === "/relation-tuples") {
    const namespace = at.searchParams.get("namespace") ?? "";
    response.writeHead(known.has(namespace) ? 200 : 404, {
      "content-type": "application/json",
    });
    response.end(JSON.stringify(known.has(namespace) ? { relation_tuples: [] } : {}));
    return;
  }
  response.writeHead(404);
  response.end("{}");
});
server.on("error", () => {
  refusal = refuse(port);
  setInterval(() => undefined, 1000);
});
server.listen(Number(port), "127.0.0.1", () => {
  fs.writeFileSync(portFile, String(server.address().port));
});
JS

# The port a fixture started in the background wrote to that file, as $KETO_PORT.
port_written() { # <what the fixture is>
	waited=0
	until [ -s "$KETO_PORT_FILE" ]; do
		if [ "$waited" -ge 10 ]; then
			echo "${0##*/}: LINTER ERROR — the fixture $1 never opened"
			exit 2
		fi
		sleep 1
		waited=$((waited + 1))
	done
	KETO_PORT="$(cat "$KETO_PORT_FILE")"
}

keto_double() { # <namespace>...
	rm -f "$KETO_PORT_FILE"
	node "$AUTHORITY" "$KETO_PORT_FILE" 0 "$@" &
	KETO_DOUBLE=$!
	port_written authority
	KETO_ANSWERS="http://127.0.0.1:$KETO_PORT/"
}

# A loopback port nothing holds.
free_port() {
	node -e '
const server = require("node:net").createServer();
server.listen(0, "127.0.0.1", () => {
  console.log(server.address().port);
  server.close();
});
'
}


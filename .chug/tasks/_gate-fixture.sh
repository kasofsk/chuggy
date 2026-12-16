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

SILENT="127.0.0.1:1"

run_gate() {
	OUT="$WORK/.out"
	set +e
	(cd "$1" && shift && env "$@" "$SUT") >"$OUT" 2>&1
	RC=$?
	set -e
}

passing_suite() {
	cat >"$1" <<'TS'
import { test } from "node:test";
test("a fixture case that needs no server", () => undefined);
TS
}

failing_suite() {
	cat >"$1" <<'TS'
import assert from "node:assert/strict";
import { test } from "node:test";
test("a fixture case that fails on purpose", () => assert.fail("as designed"));
TS
}

database_helper_double() {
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

helper_names() {
	awk '{ for (field = 2; field <= NF; field++) print $field }' "$1" | sort -u
}

names_shared() {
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

names_unfit() {
	OUT="$WORK/.unfit"
	helper_names "$1" | awk '
		length($0) > 63 { print "truncated: " $0 }
		END { print NR " name(s) checked" }
	' >"$OUT"
}

KETO_PORT_FILE="$WORK/.keto-port"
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

port_written() {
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

keto_double() {
	rm -f "$KETO_PORT_FILE"
	node "$AUTHORITY" "$KETO_PORT_FILE" 0 "$@" &
	KETO_DOUBLE=$!
	port_written authority
	KETO_ANSWERS="http://127.0.0.1:$KETO_PORT/"
}

free_port() {
	node -e '
const server = require("node:net").createServer();
server.listen(0, "127.0.0.1", () => {
  console.log(server.address().port);
  server.close();
});
'
}


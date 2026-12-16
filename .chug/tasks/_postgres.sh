image="${CHUG_PG_IMAGE:-postgres:18-alpine}"
port="${CHUG_PG_PORT:-55432}"
ready_secs="${CHUG_PG_READY_SECS:-30}"
container="chuggy-check-postgres"
password="chuggy-check"
scratch=""
probe_attempt_ms=1000
identifier_bytes_max=63

postgres_probe() {
	node -e '
const net = require("node:net");
let at;
try {
  at = new URL(process.argv[1]);
} catch {
  process.exit(0);
}
let named = at.searchParams.get("host");
if (!named) {
  try {
    named = decodeURIComponent(at.hostname);
  } catch {
    named = at.hostname;
  }
}
const host = named.replace(/^\[|\]$/g, "");
if (host === "" || host.charAt(0) === "/") process.exit(0);
const port = Number(
  at.searchParams.get("port") || at.port || process.env.PGPORT || 5432,
);
process.stdout.write(host + ":" + String(port));
process.exitCode = 1;
const socket = net.connect(port, host);
socket.setTimeout(Number(process.argv[2]));
socket.on("connect", () => {
  process.exitCode = 0;
  socket.destroy();
});
socket.on("timeout", () => socket.destroy());
socket.on("error", () => socket.destroy());
' "$1" "$2"
}

postgres_acquire() {
	pg_prefix="$1"

	if ! command -v node >/dev/null 2>&1; then
		echo "$pg_prefix: LINTER ERROR — no node, so nothing can run"
		exit 2
	fi

	run_id="$(node -e '
const { randomBytes } = require("node:crypto");
process.stdout.write(`${process.argv[1].replace(/[^0-9]/gu, "")}_${randomBytes(6).toString("hex")}`);
' "${CHUG_PG_RUN_PID:-$$}")"
	case "$run_id" in
		[0-9]*_????????????) ;;
		*)
			echo "$pg_prefix: LINTER ERROR — could not draw a name for this run"
			exit 2
			;;
	esac

	if [ -n "${CHUG_PG_URL:-}" ]; then
		base_url="$CHUG_PG_URL"
		scratch=""
		subject="the server CHUG_PG_URL names"

		waited=0
		until endpoint="$(postgres_probe "$base_url" "$probe_attempt_ms")"; do
			if [ "$waited" -ge "$ready_secs" ]; then
				echo "$pg_prefix: LINTER ERROR — nothing answered at ${endpoint:-the address CHUG_PG_URL names} within ${ready_secs}s"
				echo "$pg_prefix:                Point CHUG_PG_URL at a server that is running, or unset it to use a container."
				exit 2
			fi
			sleep 1
			waited=$((waited + 1))
		done
	else
		if ! command -v docker >/dev/null 2>&1; then
			echo "$pg_prefix: LINTER ERROR — no docker, so no server can be started."
			echo "$pg_prefix:                Set CHUG_PG_URL to test against one you have."
			exit 2
		fi
		if ! docker info >/dev/null 2>&1; then
			echo "$pg_prefix: LINTER ERROR — docker is installed but not running."
			echo "$pg_prefix:                Set CHUG_PG_URL to test against a server you have."
			exit 2
		fi

		if [ "$(docker inspect -f '{{.State.Running}}' "$container" 2>/dev/null || echo false)" != "true" ]; then
			docker rm -f -v "$container" >/dev/null 2>&1 || true
			if ! docker run -d --name "$container" \
				--tmpfs /var/lib/postgresql:rw,size=4g \
				-e POSTGRES_PASSWORD="$password" \
				-p "$port:5432" "$image" \
				postgres -c fsync=off -c synchronous_commit=off -c full_page_writes=off \
				>/dev/null 2>&1; then
				echo "$pg_prefix: LINTER ERROR — could not start $image as $container"
				exit 2
			fi
			echo "$pg_prefix: started $container on port $port"
		else
			echo "$pg_prefix: reusing $container on port $port"
		fi
		subject="$(docker inspect -f '{{.Config.Image}}' "$container" 2>/dev/null || echo "$image")"

		waited=0
		until docker exec "$container" pg_isready -q -U postgres >/dev/null 2>&1; do
			if [ "$waited" -ge "$ready_secs" ]; then
				echo "$pg_prefix: LINTER ERROR — $container did not answer within ${ready_secs}s"
				exit 2
			fi
			sleep 1
			waited=$((waited + 1))
		done

		base_url="postgres://postgres:$password@127.0.0.1:$port/postgres"
		postgres_name_check "chuggy_check_${run_id}"
		scratch="chuggy_check_${run_id}"
		if ! docker exec "$container" psql -q -U postgres -c "CREATE DATABASE $scratch" >/dev/null 2>&1; then
			echo "$pg_prefix: LINTER ERROR — could not create the scratch database"
			exit 2
		fi
		base_url="postgres://postgres:$password@127.0.0.1:$port/$scratch"
	fi
}

postgres_name_check() {
	for pg_name in "$@"; do
		if [ "${#pg_name}" -gt "$identifier_bytes_max" ]; then
			echo "$pg_prefix: LINTER ERROR — $pg_name is longer than PostgreSQL keeps a name whole"
			exit 2
		fi
	done
}

postgres_drop_scratch() {
	[ -n "$scratch" ] || return 0
	docker exec "$container" psql -q -U postgres \
		-c "DROP DATABASE IF EXISTS $scratch WITH (FORCE)" >/dev/null 2>&1 || true
}

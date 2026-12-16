#!/bin/sh
set -eu
export LC_ALL=C

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
	echo "session-resume-drill: not a git checkout, so there is no tree to drive" >&2
	exit 2
fi
cd "$root" || exit 2

container="chuggy-session-resume-drill"
image="${CHUG_PG_IMAGE:-postgres:18-alpine}"
pg_port="${CHUG_DRILL_PG_PORT:-55492}"
plane_port="${CHUG_DRILL_PLANE_PORT:-3491}"
password="chuggy-drill"
database="chuggy_drill"
model="${CHUG_SESSION_MODEL:-claude-haiku-4-5-20251001}"
nonce="kestrel"
ready_secs=60
turn_secs=240

scratch=""
plane_pid=""
pod_pid=""

drill_clean() {
	[ -z "$pod_pid" ] || kill -9 "$pod_pid" 2>/dev/null || true
	[ -z "$plane_pid" ] || kill "$plane_pid" 2>/dev/null || true
	if [ -n "${CHUG_DRILL_KEEP:-}" ]; then
		echo "session-resume-drill: kept $container and $scratch"
		return
	fi
	docker rm -f -v "$container" >/dev/null 2>&1 || true
	[ -z "$scratch" ] || rm -rf "$scratch"
}
trap drill_clean EXIT INT TERM

say() { echo "session-resume-drill: $*"; }

fail() {
	echo "session-resume-drill: FAILED — $*" >&2
	exit 1
}

psql_as() {
	docker exec -e PGPASSWORD="$password" "$container" \
		psql -qtAX -U postgres -d "$database" \
		-c "SET ROLE $1" -c "$2"
}

command -v docker >/dev/null 2>&1 || fail "no docker, so no server can be had"
docker rm -f -v "$container" >/dev/null 2>&1 || true
docker run -d --name "$container" -e POSTGRES_PASSWORD="$password" \
	--tmpfs /var/lib/postgresql:rw,size=4g \
	-p "127.0.0.1:$pg_port:5432" "$image" \
	postgres -c fsync=off -c synchronous_commit=off -c full_page_writes=off >/dev/null ||
	fail "could not start $image as $container"
waited=0
until docker exec "$container" pg_isready -q 2>/dev/null; do
	waited=$((waited + 1))
	[ "$waited" -lt "$ready_secs" ] || fail "$container never answered"
	sleep 1
done
say "started $container on port $pg_port"

base="postgres://postgres:$password@127.0.0.1:$pg_port/postgres"
node --experimental-strip-types .chug/tasks/postgres-databases.ts \
	prepare "$base" "$database" >/dev/null ||
	fail "the migration this tree carries did not apply"
applied="$(psql_as postgres "SELECT max(version) FROM schema_migration")"
say "migrated $database, through version $applied"

scratch="$(mktemp -d "${TMPDIR:-/tmp}/chuggy-drill-XXXXXX")"
mkdir -p "$scratch/artifacts" "$scratch/workspace"
: >"$scratch/credential"

core="$(cd "$scratch" && pwd -P)/core"
images/worker/core.sh fetch "$core" || fail "the pinned worker core could not be fetched"
npm ci --silent --no-audit --no-fund --omit=dev --ignore-scripts --prefix "$core" >/dev/null 2>&1 ||
	fail "the core's lock did not install"
sdk="@anthropic-ai/claude-agent-sdk"
sdk_version="$(sed -n 's/^ARG AGENT_SDK_VERSION=//p' images/worker/Dockerfile)"
[ -n "$sdk_version" ] || fail "images/worker/Dockerfile pins no agent SDK version"
say "fetching $sdk@$sdk_version, which the core does not depend on"
npm install --silent --no-audit --no-fund --prefix "$scratch/sdk" \
	"$sdk@$sdk_version" >/dev/null 2>&1 ||
	fail "could not fetch $sdk@$sdk_version"
ln -s "$scratch/sdk/node_modules/@anthropic-ai" "$core/node_modules/@anthropic-ai"

plane_url="postgres://postgres:$password@127.0.0.1:$pg_port/$database?options=-c%20role%3Dchuggy_worker_plane"
CHUG_WORKER_PLANE_DATABASE_URL="$plane_url" \
	CHUG_WORKER_PLANE_ARTIFACT_ROOT="$scratch/artifacts" \
	CHUG_WORKER_PLANE_PORT="$plane_port" \
	node --experimental-strip-types src/roots/workerPlane.ts \
	>"$scratch/plane.log" 2>&1 &
plane_pid=$!
plane="http://127.0.0.1:$plane_port"
waited=0
until [ "$(curl -s -o /dev/null -w '%{http_code}' "$plane/health/ready")" = "200" ]; do
	waited=$((waited + 1))
	[ "$waited" -lt "$ready_secs" ] || {
		cat "$scratch/plane.log" >&2
		fail "the worker plane never became ready"
	}
	sleep 1
done
say "the worker plane is ready on $plane, as the role it deploys under"

session="session-drill-$(date +%s)"
provision() {
	action="$1"
	shift
	env CHUG_PROVISION_SESSION_DATABASE_URL="postgres://postgres:$password@127.0.0.1:$pg_port/$database" \
		CHUG_PROVISION_SESSION_ACTION="$action" \
		CHUG_PROVISION_SESSION_TENANT=drill \
		CHUG_PROVISION_SESSION_PROJECT=drill \
		CHUG_PROVISION_SESSION_SESSION="$session" \
		CHUG_PROVISION_SESSION_KIND=Thread \
		CHUG_API_OIDC_ISSUER="https://auth.invalid" \
		CHUG_PROVISION_SESSION_SUBJECT=drill \
		CHUG_PROVISION_SESSION_CAPABILITIES=RepositoryRead \
		CHUG_PROVISION_SESSION_CREDENTIAL_SLOT=claude-code \
		"$@" node --experimental-strip-types src/roots/provisionAgentSession.ts
}

psql_as postgres "INSERT INTO recovery_epoch (epoch) VALUES ('epoch-drill')
  ON CONFLICT DO NOTHING" >/dev/null
psql_as postgres "INSERT INTO tenant (tenant) VALUES ('drill')
  ON CONFLICT DO NOTHING" >/dev/null
psql_as postgres "INSERT INTO project (tenant,project,lifecycle)
  VALUES ('drill','drill','Active') ON CONFLICT DO NOTHING" >/dev/null
provision open || fail "the session could not be opened"

turn() {
	provision enqueue \
		CHUG_PROVISION_SESSION_TURN="turn-$1-$session" \
		CHUG_PROVISION_SESSION_INPUT_KIND=UserMessage \
		CHUG_PROVISION_SESSION_INPUT="$2"
}
turn one "Remember the word $nonce. Reply with just: ok." ||
	fail "the first turn was not enqueued"

bearer=""
attempt=""

capabilities='["RepositoryRead"]'
authority='{"tools":[],"credentials":["claude-code"],"network":true,"filesystem":"WriteWorkspace","mayCompleteTask":false}'

open_attempt() {
	attempt="attempt-$1-$session"
	bearer="chgs_$(cat /proc/sys/kernel/random/uuid)$(cat /proc/sys/kernel/random/uuid)"
	digest="$(printf '%s' "$bearer" | sha256sum | cut -d' ' -f1)"
	opened="$(psql_as chuggy_scheduler "SELECT opened FROM open_session_attempt(
	  'drill','drill','$session',
	  (SELECT epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1),
	  '$attempt','bearer-$1-$session','$digest',600,0,16,16,
	  '{\"capabilities\":$capabilities,\"authority\":$authority}'::jsonb)")"
	[ "$opened" = "Opened" ] || fail "opening attempt $1 answered $opened"
	placed="$(psql_as chuggy_scheduler \
		"SELECT place_session_attempt('$attempt',1,'pod-$1')")"
	[ "$placed" = "t" ] || fail "placing attempt $1 answered $placed"
	printf '%s' "$bearer" >"$scratch/bearer"
}

pod_task() {
	cat <<JSON
{"tenant":"drill","project":"drill","session":"$session","kind":"Thread",
 "attempt":"$attempt","generation":1,"capabilities":$capabilities,
 "credentialSlot":"claude-code","authority":$authority,
 "workerPlane":{"url":"$plane","capabilityFile":"$scratch/bearer"},
 "bounds":{"mailboxPollMs":1000,"idleMs":120000,"resultDrainMs":3000,
           "loadTimeoutMs":120000,"turnsMax":20,"budgetUsd":1}}
JSON
}

run_pod() {
	env -u CHUG_WORKER_TASK \
		CHUG_SESSION_TASK="$(pod_task "$1")" \
		CHUG_WORKER_CREDENTIAL_FILES="{\"claude-code\":\"$scratch/credential\"}" \
		CHUG_WORKER_WORKSPACE="$scratch/workspace" \
		CLAUDE_CONFIG_DIR="$HOME/.claude" \
		CHUG_SESSION_MODEL="$model" \
		node "$core/entrypoint.mjs" >>"$scratch/pod-$1.log" 2>&1 &
	pod_pid=$!
}

await_turn() {
	waited=0
	until [ "$(psql_as postgres "SELECT state FROM session_turn
	  WHERE session='$session' AND ordinal=$1")" = "Answered" ]; do
		waited=$((waited + 1))
		[ "$waited" -lt "$turn_secs" ] || {
			tail -20 "$scratch"/pod-*.log >&2
			fail "turn $1 was never answered"
		}
		sleep 1
	done
}

store_digests() {
	psql_as postgres "SELECT stream||' '||batch||' '||digest FROM session_store_batch
	  WHERE session='$session' ORDER BY stream,batch"
}

open_attempt one
run_pod one
say "attempt one is running as pid $pod_pid; waiting for the first turn"
await_turn 1
first_attempt="$attempt"
reference_one="$(psql_as postgres \
	"SELECT coalesce(agent_reference,'') FROM agent_session WHERE session='$session'")"
store_one="$(store_digests)"
say "turn one answered under $first_attempt, runtime session $reference_one"

kill -9 "$pod_pid"
wait "$pod_pid" 2>/dev/null || true
pod_pid=""
ended="$(psql_as chuggy_scheduler "SELECT end_session_attempt('$first_attempt',1,'Vanished')")"
[ "$ended" = "t" ] || fail "ending the first attempt answered $ended"
say "the first pod was killed and its attempt ended Vanished"

turn two "What word did I ask you to remember? Reply with just that word." ||
	fail "the second turn was not enqueued"
open_attempt two
run_pod two
say "attempt two is running as pid $pod_pid; waiting for the second turn"
await_turn 2
second_attempt="$attempt"
reference_two="$(psql_as postgres \
	"SELECT coalesce(agent_reference,'') FROM agent_session WHERE session='$session'")"
store_two="$(store_digests)"
answer="$(psql_as postgres \
	"SELECT result FROM session_turn WHERE session='$session' AND ordinal=2")"
kill -9 "$pod_pid" 2>/dev/null || true
pod_pid=""

held=0
check() {
	if [ "$1" = "yes" ]; then
		echo "  HELD  $2"
	else
		echo "  BROKE $2"
		held=1
	fi
}

echo "session-resume-drill: the assertions"

attempts="$(psql_as postgres "SELECT attempt_number||' '||attempt||' '||state
  FROM session_attempt WHERE session='$session' ORDER BY attempt_number" | tr '\n' ';')"
expected="1 $first_attempt Lost;2 $second_attempt Running;"
[ "$attempts" = "$expected" ] && one=yes || one=no
check "$one" "a second attempt exists: $attempts"

[ -n "$reference_one" ] && [ "$reference_one" = "$reference_two" ] && two=yes || two=no
check "$two" "the runtime session is the same one: $reference_one"

grew=$(printf '%s\n' "$store_two" | grep -c . || true)
was=$(printf '%s\n' "$store_one" | grep -c . || true)
kept=yes
printf '%s\n' "$store_one" | while IFS= read -r batch; do
	[ -z "$batch" ] && continue
	printf '%s\n' "$store_two" | grep -qxF "$batch" || exit 1
done || kept=no
contiguous="$(printf '%s\n' "$store_two" | awk '{print $1}' | uniq -c |
	awk '{print $1}' | tr '\n' ' ')"
numbering="$(printf '%s\n' "$store_two" | awk '{print $1" "$2}' | sort -u -k1,1 -k2,2n |
	awk '{if ($2 != ++seen[$1]) bad = 1} END {print bad ? "gapped" : "contiguous"}')"
[ "$grew" -gt "$was" ] && [ "$kept" = yes ] && [ "$numbering" = contiguous ] &&
	three=yes || three=no
check "$three" "the store grew and lost nothing: $was then $grew batches, $numbering, per stream $contiguous"

case "$answer" in
*"$nonce"*) four=yes ;;
*) four=no ;;
esac
check "$four" "the memory survived: turn two answered $answer"

[ "$held" -eq 0 ] || fail "an assertion above did not hold"
say "every assertion held; the session outlived the pod that learned the word"

#!/bin/sh
set -eu
export LC_ALL=C

context="${CHUG_RIG_CONTEXT:-chuggy-fabric}"
namespace="${CHUG_RIG_NAMESPACE:-chuggy}"
database="${CHUG_RIG_DATABASE:-chuggy}"
archive="${CHUG_RIG_ARCHIVE:-}"

client=durability-rehearsal
scratch="${database}_restore_check"
service="postgres.$namespace.svc.cluster.local"

say() { echo "rehearsal: $*"; }
die() {
	echo "rehearsal: $*" >&2
	exit 1
}

refused_status=97
cannot() {
	echo "rehearsal: $*" >&2
	exit "$refused_status"
}
leave() {
	rc=$?
	trap - EXIT
	case "$rc" in
	0) exit 0 ;;
	"$refused_status") exit 2 ;;
	*) exit 1 ;;
	esac
}
trap leave EXIT

kube() { kubectl --context "$context" -n "$namespace" "$@"; }

command -v kubectl > /dev/null 2>&1 || cannot "no kubectl on PATH, so nothing ran"
[ -n "$archive" ] || cannot "CHUG_RIG_ARCHIVE is unset, and this script will not choose where the only copy of a database lives"

umask 077
mkdir -p "$archive" || cannot "$archive could not be created"
archive_mode="$(
	stat -c '%a' "$archive" 2> /dev/null ||
		stat -f '%Lp' "$archive" 2> /dev/null || true
)"
[ -n "$archive_mode" ] || cannot "the mode of $archive could not be read, so nothing here can say who else may read the dump"
[ "$archive_mode" = "700" ] || cannot "$archive is mode $archive_mode, and what goes into it carries every login role's verifier"
: > "$archive/.writable" 2> /dev/null || cannot "$archive is not writable"
rm -f "$archive/.writable"

dump_file="$archive/$database.dump"
globals_file="$archive/globals.sql"
receipt_file="$archive/sha256.txt"
verified_file="$archive/verified.txt"
live_inventory="$archive/inventory-live.txt"
scratch_inventory="$archive/inventory-scratch.txt"
restored_inventory="$archive/inventory-restored.txt"
epoched_inventory="$archive/inventory-after-epoch.txt"
expected_inventory="$archive/inventory-expected-after-epoch.txt"
witness_partition_file="$archive/witness-partition.txt"
witness_before_file="$archive/witness-before.txt"
witness_restored_file="$archive/witness-restored.txt"
witness_fenced_file="$archive/witness-fenced.txt"
witness_standing_file="$archive/witness-standing.txt"
installation_before_file="$archive/installation-before.txt"
installation_scratch_file="$archive/installation-scratch.txt"
installation_restored_file="$archive/installation-restored.txt"

client_psql() {
	kube exec -i "$client" -- env CHUG_ROLE="$1" CHUG_DB="$2" CHUG_HOST="$service" sh -c '
		set -eu
		case "$CHUG_ROLE" in
		postgres) PGPASSWORD="$PGSUPERPASSWORD" ;;
		chuggy_owner) PGPASSWORD="$PGOWNERPASSWORD" ;;
		chuggy_ticket_service_login) PGPASSWORD="$PGTICKETSERVICEPASSWORD" ;;
		*)
			echo "no password is issued to $CHUG_ROLE" >&2
			exit 2
			;;
		esac
		export PGPASSWORD
		exec psql -X -A -t -q -v ON_ERROR_STOP=1 \
			"postgres://$CHUG_ROLE@$CHUG_HOST:5432/$CHUG_DB?connect_timeout=10"
	'
}

client_psql_refusable() {
	client_psql "$1" "$2" 2>&1 || true
}

inventory() {
	client_psql postgres "$1" << 'SQL'
SELECT line FROM (
  SELECT format('relation|%s|%s', c.relkind, c.relname) AS line
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace
  UNION ALL
  SELECT format('owner|%s|%s', c.relname, pg_get_userbyid(c.relowner))
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace
  UNION ALL
  SELECT format('routine|%s|security_definer=%s', p.proname, p.prosecdef)
    FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace
  UNION ALL
  SELECT format('trigger|%s|%s', c.relname, t.tgname)
    FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
   WHERE NOT t.tgisinternal
  UNION ALL
  SELECT format('constraint|%s|%s|%s', c.relname, k.conname, k.contype)
    FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
   WHERE k.connamespace = 'public'::regnamespace
  UNION ALL
  SELECT format('grant|%s|%s|%s|%s', g.table_name, g.column_name, g.grantee, g.privilege_type)
    FROM information_schema.column_privileges g
   WHERE g.table_schema = 'public'
  UNION ALL
  SELECT format('rows|%s|%s', c.relname,
                (xpath('/row/n/text()',
                       query_to_xml(format('SELECT count(*) AS n FROM public.%I', c.relname),
                                    false, true, '')))[1]::text)
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
) inventory ORDER BY line
SQL
}

installation_identity() {
	echo "SELECT installation_id FROM installation_authority WHERE singleton=true" \
		| client_psql postgres "$1"
}

latest_epoch="SELECT epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1"

digest=""
read_digest() {
	[ -s "$1" ] || cannot "$1 is missing or empty, and nothing has a digest of nothing"
	digest="$(sha256sum "$1")" || cannot "sha256sum could not read $1"
	digest="${digest%% *}"
	case "$digest" in
	"" | *[!0-9a-f]*) cannot "sha256sum printed no digest for $1" ;;
	esac
}

witness_tenant=""
witness_project=""
read_witness_partition() {
	[ -s "$witness_partition_file" ] \
		|| cannot "there is no witness recorded in $archive; run snapshot first"
	witness_tenant=""
	witness_project=""
	while read -r field value; do
		case "$field" in
		tenant) witness_tenant="$value" ;;
		project) witness_project="$value" ;;
		esac
	done < "$witness_partition_file"
	{ [ -n "$witness_tenant" ] && [ -n "$witness_project" ]; } \
		|| cannot "the witness recorded in $archive names no partition"
}

witness_row() {
	client_psql chuggy_owner "$database" << SQL
SELECT u FROM project p, LATERAL unnest(ARRAY[
  'tenant ' || p.tenant::text,
  'project ' || p.project::text,
  'owner ' || coalesce(p.owner::text, '(none)'),
  'lifecycle ' || p.lifecycle::text,
  'lifecycle_generation ' || p.lifecycle_generation::text,
  'fencing_epoch ' || p.fencing_epoch::text,
  'head ' || p.head::text,
  'recovery_epoch ' || coalesce(p.recovery_epoch::text, '(none)'),
  'lease_expires_at ' || coalesce(p.lease_expires_at::text, '(none)')
]) AS u
 WHERE p.tenant = '$1' AND p.project = '$2'
 ORDER BY u
SQL
}

stage_client() {
	kube apply -f - << 'YAML'
apiVersion: v1
kind: Pod
metadata:
  name: durability-rehearsal
spec:
  restartPolicy: Never
  containers:
    - name: client
      image: postgres:18.3-trixie
      command: ["sleep", "7200"]
      env:
        - name: PGSUPERPASSWORD
          valueFrom:
            secretKeyRef:
              name: postgres-superuser
              key: password
        - name: PGOWNERPASSWORD
          valueFrom:
            secretKeyRef:
              name: chuggy-postgres-credentials
              key: owner-password
        - name: PGTICKETSERVICEPASSWORD
          valueFrom:
            secretKeyRef:
              name: chuggy-postgres-credentials
              key: ticket-service-password
YAML
	kube wait --for=condition=Ready "pod/$client" --timeout=180s
	kube label --overwrite "pod/$client" chuggy.dev/postgres-client=true

	waited=0
	until admitted="$(echo "SELECT current_user, inet_client_addr()" | client_psql postgres "$database" 2> /dev/null)"; do
		[ "$waited" -lt 40 ] || die "the labelled client never reached the server"
		waited=$((waited + 1))
		sleep 2
	done

	case "$admitted" in
	*"|127.0.0.1") die "the server sees the loopback address, so this session is a forward's and says nothing about the role's password" ;;
	*"|") cannot "the server reported no client address, so nothing here can tell a pod's session from a forward's" ;;
	*"|"*) say "the client is admitted as $admitted, an address that is a pod's and not the loopback a forward would have shown" ;;
	*) cannot "the server answered in a shape this script cannot read: $admitted" ;;
	esac
}

stage_snapshot() {
	inventory "$database" > "$live_inventory"
	installation_identity "$database" > "$installation_before_file"
	[ -s "$installation_before_file" ] || cannot "the database carries no installation authority"
	echo "SELECT ordinal, epoch FROM recovery_epoch ORDER BY ordinal" \
		| client_psql chuggy_owner "$database" > "$archive/epochs-before.txt"
	echo "SELECT tenant, project, lifecycle, lifecycle_generation, fencing_epoch, head, owner, lease_expires_at, recovery_epoch FROM project WHERE owner IS NOT NULL ORDER BY tenant, project" \
		| client_psql chuggy_owner "$database" > "$archive/leases-before.txt"
	held="$(grep -c '' < "$archive/leases-before.txt" || true)"
	[ "$held" -gt 0 ] || cannot "no project is under lease, so a restore here would fence nobody and prove nothing"

	client_psql chuggy_owner "$database" > "$witness_partition_file" << SQL
SELECT unnest(ARRAY['tenant ' || w.tenant::text, 'project ' || w.project::text])
  FROM (SELECT tenant, project
          FROM project
         WHERE owner IS NOT NULL
           AND lease_expires_at > now()
           AND recovery_epoch = ($latest_epoch)
         ORDER BY lease_expires_at DESC
         LIMIT 1) w
SQL
	[ -s "$witness_partition_file" ] \
		|| cannot "no project holds an unexpired lease under the current recovery epoch, so this rehearsal would fence nobody who was live when it began; arm one and run snapshot again"
	read_witness_partition
	witness_row "$witness_tenant" "$witness_project" > "$witness_before_file"
	[ -s "$witness_before_file" ] || cannot "the witness partition names no row"

	say "the inventory, the epochs and the $held held lease(s) are recorded in $archive"
	say "the witness is the lease this rehearsal has to fence:"
	cat "$witness_before_file"
}

stage_dump() {
	kube exec "$client" -- env CHUG_HOST="$service" sh -c '
		set -eu
		export PGPASSWORD="$PGSUPERPASSWORD"
		exec pg_dumpall --globals-only -h "$CHUG_HOST" -U postgres
	' > "$globals_file"
	kube exec "$client" -- env CHUG_HOST="$service" CHUG_DB="$database" sh -c '
		set -eu
		export PGPASSWORD="$PGSUPERPASSWORD"
		exec pg_dump --format=custom --create -h "$CHUG_HOST" -U postgres -d "$CHUG_DB"
	' > "$dump_file"
	[ -s "$dump_file" ] || die "the dump is empty"
	[ -s "$globals_file" ] || die "the globals dump is empty"
	sha256sum "$dump_file" "$globals_file" > "$receipt_file"
	say "the dump is off the box, in $archive, and $receipt_file is its receipt"
	cat "$receipt_file"
}

stage_verify() {
	[ -s "$dump_file" ] || cannot "there is no dump in $archive to verify"
	[ -s "$live_inventory" ] || cannot "there is no live inventory to compare against; run snapshot first"
	[ -s "$installation_before_file" ] || cannot "there is no installation authority recorded; run snapshot first"
	rm -f "$verified_file"

	echo "DROP DATABASE IF EXISTS $scratch WITH (FORCE)" | client_psql postgres postgres
	echo "CREATE DATABASE $scratch" | client_psql postgres postgres
	kube cp "$dump_file" "$namespace/$client:/tmp/verify.dump"
	kube exec "$client" -- env CHUG_HOST="$service" CHUG_DB="$scratch" sh -c '
		set -eu
		export PGPASSWORD="$PGSUPERPASSWORD"
		exec pg_restore --exit-on-error --dbname="$CHUG_DB" -h "$CHUG_HOST" -U postgres /tmp/verify.dump
	'
	inventory "$scratch" > "$scratch_inventory"
	if ! diff -u "$live_inventory" "$scratch_inventory"; then
		die "the dump restored into something the live database is not, and NOTHING HAS BEEN DESTROYED"
	fi
	installation_identity "$scratch" > "$installation_scratch_file"
	[ -s "$installation_scratch_file" ] || die "the scratch restore carries no installation authority"
	diff -u "$installation_before_file" "$installation_scratch_file" \
		|| die "the scratch restore carries a different installation authority"
	echo "DROP DATABASE $scratch WITH (FORCE)" | client_psql postgres postgres

	read_digest "$dump_file"
	{
		echo "this dump restored into a scratch database whose inventory matched the live one"
		date -u +%Y-%m-%dT%H:%M:%SZ
		echo "dump-sha256 $digest"
		cat "$receipt_file"
	} > "$verified_file"
	say "the dump is restorable, and $verified_file says so"
}

stage_destroy() {
	[ -s "$verified_file" ] || cannot "no receipt in $archive; a dump nobody has restored is not a backup"

	read_digest "$dump_file"
	recorded=""
	while read -r field value; do
		[ "$field" = "dump-sha256" ] || continue
		recorded="$value"
	done < "$verified_file"
	[ -n "$recorded" ] || cannot "the receipt in $archive names no digest; run verify again"
	[ "$recorded" = "$digest" ] || cannot "the receipt in $archive was written for a different dump"

	echo "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$database' AND pid <> pg_backend_pid()" \
		| client_psql postgres postgres > /dev/null
	echo "DROP DATABASE $database WITH (FORCE)" | client_psql postgres postgres
	survivor="$(echo "SELECT datname FROM pg_database WHERE datname = '$database'" | client_psql postgres postgres)"
	if [ -n "$survivor" ]; then
		die "the database is still there"
	fi
	say "the database is gone, and the dump in $archive is now the only copy of it"

	refusal="$(echo "SELECT 1" | client_psql_refusable postgres "$database")"
	case "$refusal" in
	*"does not exist"*) say "and a connection to it is refused: $refusal" ;;
	*) die "the database is out of pg_database and a connection asking for it by name was not refused" ;;
	esac
}

stage_restore() {
	[ -s "$dump_file" ] || cannot "there is no dump in $archive to restore"
	[ -s "$live_inventory" ] || cannot "there is no live inventory to compare against; run snapshot first"
	[ -s "$witness_before_file" ] || cannot "there is no witness recorded in $archive; run snapshot first"
	[ -s "$installation_before_file" ] || cannot "there is no installation authority recorded; run snapshot first"
	read_witness_partition
	kube cp "$dump_file" "$namespace/$client:/tmp/restore.dump"
	kube exec "$client" -- env CHUG_HOST="$service" sh -c '
		set -eu
		export PGPASSWORD="$PGSUPERPASSWORD"
		exec pg_restore --exit-on-error --create --dbname=postgres -h "$CHUG_HOST" -U postgres /tmp/restore.dump
	'
	inventory "$database" > "$restored_inventory"
	diff -u "$live_inventory" "$restored_inventory" || die "what came back is not what was dumped"
	installation_identity "$database" > "$installation_restored_file"
	[ -s "$installation_restored_file" ] || die "the restored database carries no installation authority"
	diff -u "$installation_before_file" "$installation_restored_file" \
		|| die "the restored database carries a different installation authority"

	witness_row "$witness_tenant" "$witness_project" > "$witness_restored_file"
	[ -s "$witness_restored_file" ] || die "the witness lease did not come back at all"
	diff -u "$witness_before_file" "$witness_restored_file" \
		|| die "the witness lease came back as something the dump did not hold"

	say "the database is back with the same installation authority and inventory, and the witness lease came out of the dump unchanged"
}

stage_epoch() {
	[ -s "$restored_inventory" ] || cannot "there is no post-restore inventory, so nothing can say what moved before the epoch"

	grep -q '^rows|recovery_epoch|' "$restored_inventory" \
		|| cannot "the post-restore inventory carries no recovery_epoch row count, so nothing here can say what the establish added"
	awk -F'|' 'BEGIN { OFS = "|" } $1 == "rows" && $2 == "recovery_epoch" { $3 = $3 + 1 } { print }' \
		"$restored_inventory" > "$expected_inventory"

	identifier="$(cat /proc/sys/kernel/random/uuid 2> /dev/null || uuidgen 2> /dev/null || true)"
	[ -n "$identifier" ] || cannot "no source of an unpredictable epoch on this host"
	minted="epoch-$identifier"

	standing="$(head -n 1 "$archive/epochs-before.txt" | cut -d'|' -f2)"
	[ -n "$standing" ] || cannot "the snapshot recorded no epoch, so non-reuse cannot be put to the server"
	refusal="$(echo "INSERT INTO recovery_epoch (epoch) VALUES ('$standing')" | client_psql_refusable chuggy_owner "$database")"
	case "$refusal" in
	*duplicate*) say "an epoch already on record comes back refused: $refusal" ;;
	*) die "the server accepted an epoch it had already issued authority under" ;;
	esac

	echo "INSERT INTO recovery_epoch (epoch) VALUES ('$minted') RETURNING ordinal, epoch, established_at" \
		| client_psql chuggy_owner "$database" > "$archive/epoch-established.txt"
	cat "$archive/epoch-established.txt"

	inventory "$database" > "$epoched_inventory"

	say "everything the database did between coming back and the epoch being established:"
	diff -u "$restored_inventory" "$epoched_inventory" || true
	diff -u "$expected_inventory" "$epoched_inventory" \
		|| die "recording the epoch is not all the database did between the restore and now"
	say "the fresh epoch is $minted"
}

stage_fence() {
	[ -s "$witness_before_file" ] || cannot "there is no witness recorded in $archive; run snapshot first"
	[ -s "$restored_inventory" ] || cannot "there is no post-restore inventory, so no restore has been shown to have happened for this to be about"
	read_witness_partition

	say "what each restored lease carries, read as the runtime role reads it:"
	echo "SELECT p.tenant, p.project, p.owner, p.fencing_epoch, p.recovery_epoch, e.epoch, (p.recovery_epoch = e.epoch), (p.lease_expires_at > now()) FROM project p CROSS JOIN ($latest_epoch) e (epoch) WHERE p.owner IS NOT NULL ORDER BY p.tenant, p.project" \
		| client_psql chuggy_ticket_service_login "$database"

	held="$(echo "SELECT count(*) FROM project WHERE owner IS NOT NULL" | client_psql chuggy_ticket_service_login "$database")"
	[ "$held" -gt 0 ] || cannot "the restored database holds no lease, so this stage would agree with itself"
	current="$(echo "SELECT count(*) FROM project WHERE owner IS NOT NULL AND recovery_epoch = ($latest_epoch)" | client_psql chuggy_ticket_service_login "$database")"
	[ "$current" = "0" ] || die "$current of the $held restored lease(s) still carry the current epoch, so the restore fenced nobody"
	say "none of the $held restored lease(s) carries the current epoch"

	witness_row "$witness_tenant" "$witness_project" > "$witness_fenced_file"
	[ -s "$witness_fenced_file" ] || die "the witness lease is gone from the restored database"
	diff -u "$witness_before_file" "$witness_fenced_file" \
		|| die "the witness lease is no longer the row the dump held, so something wrote to it after the restore"

	client_psql chuggy_ticket_service_login "$database" > "$witness_standing_file" << SQL
SELECT unnest(ARRAY[
  'superseded ' || CASE WHEN p.recovery_epoch IS DISTINCT FROM e.epoch THEN 'yes' ELSE 'no' END,
  'unexpired ' || CASE WHEN p.lease_expires_at > now() THEN 'yes' ELSE 'no' END,
  'carries ' || coalesce(p.recovery_epoch::text, '(none)'),
  'issued_under ' || e.epoch::text])
  FROM project p CROSS JOIN ($latest_epoch) e (epoch)
 WHERE p.tenant = '$witness_tenant' AND p.project = '$witness_project'
SQL
	cat "$witness_standing_file"
	superseded=""
	unexpired=""
	while read -r field value; do
		case "$field" in
		superseded) superseded="$value" ;;
		unexpired) unexpired="$value" ;;
		esac
	done < "$witness_standing_file"
	case "$superseded" in
	yes) : ;;
	no) die "the witness lease still carries the epoch authority is issued under, so the one writer that was live is not fenced" ;;
	*) cannot "the server did not say whether the witness lease is superseded" ;;
	esac
	case "$unexpired" in
	yes) : ;;
	no) die "the witness lease ran out during the rehearsal, so what is fenced here is a term nobody was still holding" ;;
	*) cannot "the server did not say whether the witness lease has run out" ;;
	esac
	say "the witness came back from the dump holding an epoch no longer issued, and its term has still not run out"

	refusal="$(echo "INSERT INTO recovery_epoch (epoch) VALUES ('epoch-minted-by-the-runtime')" | client_psql_refusable chuggy_ticket_service_login "$database")"
	case "$refusal" in
	*"permission denied"*) say "the runtime role cannot unfence itself: $refusal" ;;
	*) die "the runtime role was allowed to establish a recovery epoch" ;;
	esac
}

stage_teardown() {
	dropped=no
	if echo "DROP DATABASE IF EXISTS $scratch WITH (FORCE)" | client_psql postgres postgres; then
		survivor="$(echo "SELECT datname FROM pg_database WHERE datname = '$scratch'" | client_psql postgres postgres)"
		[ -z "$survivor" ] || die "$scratch survived the drop and it is a copy of the record; the client pod is left up, so it can be dropped from there"
		dropped=yes
	fi
	kube delete "pod/$client" --ignore-not-found
	if [ "$dropped" = yes ]; then
		say "the scratch database is dropped and gone from pg_database, the client pod is gone with it, and the archive in $archive is untouched"
	else
		say "the client pod is gone and the archive in $archive is untouched; no session could be opened to drop $scratch, so drop it by hand if it is there"
	fi
}

case "${1:-}" in
client) stage_client ;;
snapshot) stage_snapshot ;;
dump) stage_dump ;;
verify) stage_verify ;;
destroy) stage_destroy ;;
restore) stage_restore ;;
epoch) stage_epoch ;;
fence) stage_fence ;;
teardown) stage_teardown ;;
*) cannot "name a stage: client, snapshot, dump, verify, destroy, restore, epoch, fence, teardown" ;;
esac

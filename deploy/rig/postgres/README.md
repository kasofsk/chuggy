# The rig's PostgreSQL

Two files and the order to apply them in. `postgres-roles.sql` creates the
identities a deployment owns and the migration cannot create for itself;
`postgres-network-policy.yaml` decides who on the cluster network may open a
connection to the server, and where the server may open one. This is the
procedure.

The migration is a command now: `npm run migrate` applies the schema this
checkout declares to the database `CHUG_MIGRATE_DATABASE_URL` names, and what
this procedure owes it is an identity to run as.

**A DATABASE WITH ANY OF 5, 12 AND 13 STILL PENDING CANNOT BE MIGRATED BY THAT
IDENTITY.** Each of those restates `NOSUPERUSER`, `NOREPLICATION` and
`NOBYPASSRLS` on a role, which `ALTER ROLE` refuses to a `CREATEROLE` role
however it holds that role, so the chain stops at the first of them still to
apply — see kasofsk/chuggy#241 for the two refusals and what has to be decided.
A database already carrying all three advances normally, and that is what the
Migrate step below is written for.

## Before you start

A server, and a database in it for chuggy to own. On the rig that is the
`postgres` StatefulSet in namespace `chuggy` and the `chuggy_rehearsal`
database inside it — the one `chuggy-api`'s `CHUG_API_DATABASE_URL` names, and
the one every step below names. The rig's `chuggy` database stopped at
migration 2 and is not it: pointing this procedure there runs the chain from 3
and stops on the refusal above.

You will need the superuser's password, and one password for each login role
`postgres-roles.sql` issues.

## Issue the credentials

Where a deployment keeps these is the secret source's question. The rig keeps
them in a Secret beside the server. The generated values reach it on stdin
rather than through `kubectl`'s argument list, for the reason `The pod` below
gives:

```sh
kubectl -n chuggy create secret generic chuggy-postgres-credentials \
  --from-env-file=/dev/stdin <<EOF
owner-password=$(head -c 32 /dev/urandom | base64 | tr -d '=+/')
ticket-service-password=$(head -c 32 /dev/urandom | base64 | tr -d '=+/')
api-password=$(head -c 32 /dev/urandom | base64 | tr -d '=+/')
scheduler-password=$(head -c 32 /dev/urandom | base64 | tr -d '=+/')
finalizer-password=$(head -c 32 /dev/urandom | base64 | tr -d '=+/')
worker-plane-password=$(head -c 32 /dev/urandom | base64 | tr -d '=+/')
configuration-importer-password=$(head -c 32 /dev/urandom | base64 | tr -d '=+/')
pool-plane-password=$(head -c 32 /dev/urandom | base64 | tr -d '=+/')
access-plane-password=$(head -c 32 /dev/urandom | base64 | tr -d '=+/')
metrics-plane-password=$(head -c 32 /dev/urandom | base64 | tr -d '=+/')
agreement-plane-password=$(head -c 32 /dev/urandom | base64 | tr -d '=+/')
EOF
```

One per control-plane process, because every serving command under `src/roots/`
asserts at start-up that `current_user` is its own group role and refuses to
serve otherwise. A shared credential does not widen one process's reach; it
stops every process the credential does not belong to from starting. The
administrative commands — the migration and `provision:project-access` — are
outside that rule: the migration asserts nothing about the role it connected
as, and `provision:project-access` connects to no database at all.

## Create the roles

Through a forwarded port rather than `kubectl exec`, so that the passwords stay
in this host's environment instead of appearing in the server pod's argument
list, where anyone with a shell in that pod can read them. That shell is an
unauthenticated superuser on the server whatever this step does — this image's
`pg_hba.conf` matches the Unix socket with `local all all trust`, ahead of its
`scram-sha-256` catch-all — so what the choice keeps out of reach is the
passwords, not the server.

```sh
kubectl -n chuggy port-forward svc/postgres 55440:5432 & forward=$!

secret() { kubectl -n chuggy get secret "$1" -o jsonpath="{.data.$2}" | base64 -d; }
export PGPASSWORD="$(secret postgres-superuser password)"
export CHUG_PG_OWNER_PASSWORD="$(secret chuggy-postgres-credentials owner-password)"
export CHUG_PG_TICKET_SERVICE_PASSWORD="$(secret chuggy-postgres-credentials ticket-service-password)"
export CHUG_PG_API_PASSWORD="$(secret chuggy-postgres-credentials api-password)"
export CHUG_PG_SCHEDULER_PASSWORD="$(secret chuggy-postgres-credentials scheduler-password)"
export CHUG_PG_FINALIZER_PASSWORD="$(secret chuggy-postgres-credentials finalizer-password)"
export CHUG_PG_WORKER_PLANE_PASSWORD="$(secret chuggy-postgres-credentials worker-plane-password)"
export CHUG_PG_CONFIGURATION_IMPORTER_PASSWORD="$(secret chuggy-postgres-credentials configuration-importer-password)"
export CHUG_PG_POOL_PLANE_PASSWORD="$(secret chuggy-postgres-credentials pool-plane-password)"
export CHUG_PG_ACCESS_PLANE_PASSWORD="$(secret chuggy-postgres-credentials access-plane-password)"
export CHUG_PG_METRICS_PLANE_PASSWORD="$(secret chuggy-postgres-credentials metrics-plane-password)"
export CHUG_PG_AGREEMENT_PLANE_PASSWORD="$(secret chuggy-postgres-credentials agreement-plane-password)"

: "${PGPASSWORD:?the superuser password did not read back}" \
  "${CHUG_PG_OWNER_PASSWORD:?owner-password did not read back}" \
  "${CHUG_PG_TICKET_SERVICE_PASSWORD:?ticket-service-password did not read back}" \
  "${CHUG_PG_API_PASSWORD:?api-password did not read back}" \
  "${CHUG_PG_SCHEDULER_PASSWORD:?scheduler-password did not read back}" \
  "${CHUG_PG_FINALIZER_PASSWORD:?finalizer-password did not read back}" \
  "${CHUG_PG_WORKER_PLANE_PASSWORD:?worker-plane-password did not read back}" \
  "${CHUG_PG_CONFIGURATION_IMPORTER_PASSWORD:?configuration-importer-password did not read back}" \
  "${CHUG_PG_POOL_PLANE_PASSWORD:?pool-plane-password did not read back}" \
  "${CHUG_PG_ACCESS_PLANE_PASSWORD:?access-plane-password did not read back}" \
  "${CHUG_PG_METRICS_PLANE_PASSWORD:?metrics-plane-password did not read back}" \
  "${CHUG_PG_AGREEMENT_PLANE_PASSWORD:?agreement-plane-password did not read back}" &&
psql -h 127.0.0.1 -p 55440 -U postgres -d chuggy_rehearsal -f deploy/rig/postgres/postgres-roles.sql
```

It is one transaction: it lands whole or not at all, and re-running it rotates
the passwords.

A lookup that fails reaches psql as an empty password rather than as a failure:
a pipeline's status is its last command's, `base64 -d` exits 0 on the empty
stdin a failed `kubectl get` leaves, and `export` discards a command
substitution's status besides. `postgres-roles.sql` clears a role's password
when handed an empty one, so that transaction lands whole as well, over roles
that can then authenticate with nothing — and the step after it still connects,
because it reaches the server over this forwarded port, which `Prove it` shows
is trust-matched. So the emptiness is the failure, and the `:?` expansions
refuse it while psql is still unreached and the operator can still see which
lookup came back empty.

## Migrate

**MIGRATE AND ROLL OUT IN ONE WINDOW.** An image's contract sets `required` and
`compatible` both to the migrations its own source declares, and
`schemaContractAccepts` refuses an applied list longer than `compatible` — so a
database *ahead* of an image refuses it exactly as one behind it does. The
moment this step lands a version the serving image does not declare, that
image's `schema-compatible` precondition fails; on the rig `chuggy-api` re-runs
it on every readiness probe and leaves service until an image declaring that
version is Ready. A control-plane process already running is unaffected,
because its readiness is derived from state it holds, but it would refuse to
start again. So the images that declare the new version go out with this step
and not after it. kasofsk/chuggy#240 is where that contract shape is being
decided.

As `chuggy_owner` and as nobody else, over the same forwarded port:

```sh
owner_url="postgres://chuggy_owner:$CHUG_PG_OWNER_PASSWORD@127.0.0.1:55440/chuggy_rehearsal"
CHUG_MIGRATE_DATABASE_URL="$owner_url" npm run migrate
```

It prints the versions it applied, or says the schema was already current, and
running it twice is how you see the difference.

Version 1 is the baseline: it installs the whole schema into an empty
database, which receives a new installation identity. The versions after it
that the baseline replaced change nothing, so a database whose ledger already
holds every version this checkout declares is reported current and has nothing
run against it. Future migrations extend the baseline normally.

Both migration runners check the ledger before applying statements, and each
refusal leaves the database as it was:

- A ledger this checkout does not declare — a version it has never heard of,
  one under another name, or a ledger from before the first baseline — is a
  **could-not-run** that applies nothing and exits 2. Recreating that database
  discards its data and requires explicit operator approval.
- A ledger that stops partway through the versions the baseline replaced is
  refused and exits 1. Its message names the remedy: migrate the database
  first with a build that still carries the migration chain, at the commit the
  message names, then run this step again.

## Grant a project access

Not here any more. Access is a relation tuple in the authority rather than a
row in this database, and `deploy/rig/spicedb/README.md` is that procedure. The
access plane keeps a tenant's invite links here, as `chuggy_access_plane`, but
a link grants nothing until it is redeemed, and redeeming it writes tuples
there.

## Open an agent session

`src/roots/provisionAgentSession.ts` opens a session, gives it a turn and closes
one, and runs as the same owner for the same reason: a session is an authority
to act as a principal, so minting one is provisioning rather than work.

Name the principal the way the membership above names it — from the issuer and
the subject, and from the same `CHUG_API_OIDC_ISSUER` the membership above
reads — so both sides derive the same string. The encoded form is still
accepted for a session that has no membership to match, and naming both is
refused rather than resolved by a precedence.

```sh
export CHUG_PROVISION_SESSION_DATABASE_URL="$owner_url"
export CHUG_PROVISION_SESSION_TENANT="tenant" CHUG_PROVISION_SESSION_PROJECT="project"
export CHUG_PROVISION_SESSION_SESSION="an opaque session identity"
export CHUG_PROVISION_SESSION_KIND=Thread
export CHUG_API_OIDC_ISSUER="https://accounts.example.test"
export CHUG_PROVISION_SESSION_SUBJECT="the sub claim the provider issues"
export CHUG_PROVISION_SESSION_CAPABILITIES="RepositoryRead,ProjectRead,DraftAuthor"
export CHUG_PROVISION_SESSION_CREDENTIAL_SLOT=claude-code
CHUG_PROVISION_SESSION_ACTION=open npm run provision:session
```

`CHUG_PROVISION_SESSION_SYSTEM_PROMPT` is the objectives the session is opened
with, which the pod reads as its system prompt. It is optional, and a session
opened without it is told no objectives.

## Apply the policies

```sh
kubectl apply -f deploy/rig/postgres/postgres-network-policy.yaml
```

Two of them. A workload that needs the server carries
`chuggy.dev/postgres-client: "true"` and lives in namespace `chuggy`, no other
pod-network client may connect, and the server opens no connection to anywhere.
What still reaches it without the ingress policy being touched is what that
policy never gets to decide — a shell in its own containers, a forwarded port,
the node and anything sharing the node's network namespace — which no
NetworkPolicy on this CNI can change. Who can remove the policy outright is in
**The grant that removes the policy** below.

## Prove it

### What the forwarded port is not evidence of

Every step above that reached the database ran through `kubectl port-forward` —
issuing the credentials never touched it — and two things follow from where the
kubelet serves it, inside the server pod's own network namespace.

It never crosses the boundary the ingress policy draws, so it witnesses nothing
about that policy. And PostgreSQL sees the connection arrive from `127.0.0.1`,
which this image's `pg_hba.conf` matches with `host all all 127.0.0.1/32 trust`
*ahead* of its `scram-sha-256` catch-all — so over that port every role is
admitted with any password, or none. Running the role script there is fine, and
the statements land; what it cannot do is tell you a password this procedure
issued is the password the role has.

So the two halves below that authenticate run from a pod instead, over the
cluster network, where the catch-all is the line that matches.

### The pod

One pod for both of them, and one rather than two: the policy controller learns
a *new* pod's labels on its own schedule, so a freshly created pod connecting
the instant it starts is refused whatever its label says, and the run reads as
a policy that admits nobody. Relabelling a pod the controller already knows
takes effect between one call and the next — and it holds the address, the
route and the credentials still, so the label is the only thing that changed.

```sh
kubectl -n chuggy apply -f - <<'YAML'
apiVersion: v1
kind: Pod
metadata:
  name: probe
  namespace: chuggy
spec:
  restartPolicy: Never
  containers:
    - name: probe
      image: postgres:18.3-trixie
      command: [sleep, "900"]
      env:
        - name: CHUG_PG_OWNER_PASSWORD
          valueFrom:
            secretKeyRef: { name: chuggy-postgres-credentials, key: owner-password }
        - name: CHUG_PG_TICKET_SERVICE_PASSWORD
          valueFrom:
            secretKeyRef: { name: chuggy-postgres-credentials, key: ticket-service-password }
        - name: CHUG_PG_API_PASSWORD
          valueFrom:
            secretKeyRef: { name: chuggy-postgres-credentials, key: api-password }
        - name: CHUG_PG_SCHEDULER_PASSWORD
          valueFrom:
            secretKeyRef: { name: chuggy-postgres-credentials, key: scheduler-password }
        - name: CHUG_PG_FINALIZER_PASSWORD
          valueFrom:
            secretKeyRef: { name: chuggy-postgres-credentials, key: finalizer-password }
        - name: CHUG_PG_WORKER_PLANE_PASSWORD
          valueFrom:
            secretKeyRef: { name: chuggy-postgres-credentials, key: worker-plane-password }
        - name: CHUG_PG_CONFIGURATION_IMPORTER_PASSWORD
          valueFrom:
            secretKeyRef: { name: chuggy-postgres-credentials, key: configuration-importer-password }
        - name: CHUG_PG_POOL_PLANE_PASSWORD
          valueFrom:
            secretKeyRef: { name: chuggy-postgres-credentials, key: pool-plane-password }
        - name: CHUG_PG_ACCESS_PLANE_PASSWORD
          valueFrom:
            secretKeyRef: { name: chuggy-postgres-credentials, key: access-plane-password }
        - name: CHUG_PG_METRICS_PLANE_PASSWORD
          valueFrom:
            secretKeyRef: { name: chuggy-postgres-credentials, key: metrics-plane-password }
        - name: CHUG_PG_AGREEMENT_PLANE_PASSWORD
          valueFrom:
            secretKeyRef: { name: chuggy-postgres-credentials, key: agreement-plane-password }
YAML
kubectl -n chuggy wait --for=condition=Ready pod/probe

as() {
  kubectl -n chuggy exec -i probe -- sh -c '
    PGPASSWORD="$(printenv "$2")" psql \
      "postgres://$1@postgres.chuggy.svc.cluster.local:5432/chuggy_rehearsal?connect_timeout=5" -At -f -
  ' _ "$1" "$2" <<SQL
SELECT 'admitted as ' || current_user
    || ' from ' || inet_client_addr()
    || ', in $3: ' || pg_has_role(current_user, '$3', 'USAGE')
SQL
}
```

The pod reads the Secret and the second argument names the variable to read
rather than carrying its value, because `postgres-roles.sql`'s rule about
argument lists is this host's rule too: an argument to `kubectl` is in this
host's process table for anyone to read, and in the exec request's query string
besides. The Secret's own key names are hyphenated and `sh` will not import
those, so the pod renames them one by one instead of taking them `envFrom`.

The third argument is the group the call asserts membership in, and it is there
because the rest of the line does not need one: `current_user` and
`inet_client_addr()` are executable by PUBLIC, and `CONNECT` is held directly,
so a call without `pg_has_role` prints the same text with every membership
revoked.

### The network half

```sh
as chuggy_ticket_service_login CHUG_PG_TICKET_SERVICE_PASSWORD chuggy_ticket_service  # refused
kubectl -n chuggy label pod probe chuggy.dev/postgres-client=true
as chuggy_ticket_service_login CHUG_PG_TICKET_SERVICE_PASSWORD chuggy_ticket_service  # admitted
kubectl -n chuggy label pod probe chuggy.dev/postgres-client-
as chuggy_ticket_service_login CHUG_PG_TICKET_SERVICE_PASSWORD chuggy_ticket_service  # refused
```

### The grant that removes the policy

The ingress policy has a bypass that is another repo's to change: chuggy-fabric
binds a ServiceAccount `dev2` in this namespace to the built-in `edit` role. So
it is the one claim in these two files that can go stale without this tree
moving. `auth can-i` asks the API server and applies nothing:

```sh
kubectl -n chuggy auth can-i delete networkpolicies \
  --as=system:serviceaccount:chuggy:dev2
kubectl -n chuggy auth can-i get secrets \
  --as=system:serviceaccount:chuggy:dev2
```

```
yes
yes
```

The first says an identity the rig declares can delete
`postgres-admits-labelled-clients`, after which nothing selects the server for
ingress and every pod-network client is admitted — `postgres-denies-egress`
names Egress alone, so it does not isolate the pod in this direction. The second
says the same identity reads both Secrets beside the server. A `no` on either
means chuggy-fabric moved the binding, and this section is what to re-read.

### The credentials

With the label back on, every login role with the password this procedure
issued it:

```sh
kubectl -n chuggy label pod probe chuggy.dev/postgres-client=true

as chuggy_owner CHUG_PG_OWNER_PASSWORD chuggy_boundary_owner
as chuggy_ticket_service_login CHUG_PG_TICKET_SERVICE_PASSWORD chuggy_ticket_service
as chuggy_api_login CHUG_PG_API_PASSWORD chuggy_api
as chuggy_scheduler_login CHUG_PG_SCHEDULER_PASSWORD chuggy_scheduler
as chuggy_finalizer_login CHUG_PG_FINALIZER_PASSWORD chuggy_finalizer
as chuggy_worker_plane_login CHUG_PG_WORKER_PLANE_PASSWORD chuggy_worker_plane
as chuggy_configuration_importer_login CHUG_PG_CONFIGURATION_IMPORTER_PASSWORD chuggy_configuration_importer
as chuggy_pool_plane_login CHUG_PG_POOL_PLANE_PASSWORD chuggy_pool_plane
as chuggy_access_plane_login CHUG_PG_ACCESS_PLANE_PASSWORD chuggy_access_plane
as chuggy_metrics_plane_login CHUG_PG_METRICS_PLANE_PASSWORD chuggy_metrics_plane
as chuggy_agreement_plane_login CHUG_PG_AGREEMENT_PLANE_PASSWORD chuggy_agreement_plane
```

The owner's line asks about `chuggy_boundary_owner` rather than a service
group, because that is the membership a `GRANT` on a `SECURITY DEFINER`
function needs and the one whose absence a migration reports as applied.

Each names the role it authenticated as and a client address that is the
probe's rather than `127.0.0.1`, which is what makes it a password check rather
than a trust match; nothing else in this procedure is one, because the gates
below connect as the superuser and reach the group roles with `SET LOCAL ROLE`
on that connection, never authenticating as a login role at all. And each ends
in `true` for a group the role holds only through the grant
`postgres-roles.sql` made: revoke that grant and the same call prints `false`
with every other field unchanged. Without these calls the passwords, the LOGIN
attribute and the membership are exercised by nothing.

### The egress half

The second policy is proved on a pod that never restarts either — the server
itself. `Apply the policies` put it in force, so the state change starts by
taking it off again:

```sh
kubectl -n chuggy delete networkpolicy postgres-denies-egress
```

The verdict and the timing come from a TCP connect, and a connect that runs out
its own clock is reported as its own verdict rather than folded into either of
the other two:

```sh
kubectl -n chuggy exec postgres-0 -- bash -c '
  for t in 10.43.0.1:443 10.43.0.10:53 1.1.1.1:443 169.254.169.254:80; do
    h="${t%%:*}"; p="${t##*:}"; s="$(date +%s)"
    r="$(timeout 3 bash -c "exec 3<>/dev/tcp/$h/$p" 2>&1)" && rc=0 || rc=$?
    e="$(date +%s)"
    case "$rc" in 0) v=open;; 124) v=TIMEOUT;; *) v=REFUSED;; esac
    printf "tcp  %-20s %-8s %ss  %s\n" "$t" "$v" "$((e - s))" "${r##*: }"
  done
  s="$(date +%s)"
  d="$(timeout 3 getent hosts kubernetes.default.svc.cluster.local 2>&1)" || d="no answer"
  e="$(date +%s)"
  printf "dns  %-20s %-8s %ss  %s\n" kubernetes.default - "$((e - s))" "$d"'
```

Without the policy, the database reaches the API server, the cluster's DNS and
the open internet:

```
tcp  10.43.0.1:443        open     0s
tcp  10.43.0.10:53        open     0s
tcp  1.1.1.1:443          open     0s
tcp  169.254.169.254:80   TIMEOUT  3s
dns  kubernetes.default   -        0s  10.43.0.1       kubernetes.default.svc.cluster.local
```

Run the credentials block here too, then put the policy back — same pod, no
restart between them:

```sh
kubectl apply -f deploy/rig/postgres/postgres-network-policy.yaml
```

```
tcp  10.43.0.1:443        REFUSED  1s  Connection refused
tcp  10.43.0.10:53        REFUSED  1s  Connection refused
tcp  1.1.1.1:443          REFUSED  1s  Connection refused
tcp  169.254.169.254:80   REFUSED  1s  Connection refused
dns  kubernetes.default   -        3s  no answer
```

Nothing began or stopped listening at any of those addresses; the policy is
what changed. The metadata address is the one not to over-read — **this rig has
no metadata service**, so nothing answers there in either state. Its two lines
show the rule is destination-blind, not that a metadata service would have been
refused.

Then rerun the credentials block: every call is admitted, exactly as it was in
the window above with this policy absent. A connection the ingress policy
admits is answered whichever way this one stands, because the pod's chain
accepts an established flow before it consults either.

### The database half

Two gates read `CHUG_PG_URL`, and neither can be given the control plane's own
identity. `.chug/tasks/check-queries.sh` migrates the database it names and
leaves the schema behind; `.chug/tasks/check-postgres.sh` migrates a template
database beside it and clones one per suite, which is why the role must be able
to create and drop sibling databases. `chuggy_owner` can do
neither: it is `NOCREATEDB`, and the rig's `chuggy` — the other database this
file names — is at migration 2, which the top of this file says that identity
cannot advance. So the gates get the superuser and a database made for the run,
which is nobody's control plane:

```sh
psql -h 127.0.0.1 -p 55440 -U postgres -d postgres -c 'CREATE DATABASE chuggy_gate'
export CHUG_PG_URL="postgres://postgres:$(node -p 'encodeURIComponent(process.env.PGPASSWORD)')@127.0.0.1:55440/chuggy_gate"
.chug/tasks/check-queries.sh
.chug/tasks/check-postgres.sh
```

This is the one URL in this file whose password nothing here generated: every
other one interpolates a value `Issue the credentials` made and stripped `=+/`
from, and the superuser's comes from a Secret this procedure only reads. A `@`,
a `/`, a `:` or a `#` in it would silently make that line a different URL, so it
is percent-encoded rather than interpolated — with `node`, which
`.chug/tasks/_postgres.sh` requires of the two gates on the next lines anyway.

Between them they ask the server whether every tagged query and row type is
true, and replay every claim the adapter makes about what the server does —
including the one that matters here: what each group role is refused. What they
leave behind is a migrated schema and its partitions, which is why the database
is one made for the run and dropped with the rest.

### Done with them

The probe carries the Secret, so it does not outlive the proofs, and the gates'
database is a rehearsal's residue; the forwarded port is this host's rather than
the cluster's, so nothing below reverses it.

`chuggy_gate` is not the only database a run can leave in this cluster.
`check-postgres.sh` names every database it makes inside the one it connects
to, so a run against this URL migrates `chuggy_gate_<pid>_t` and clones a
`chuggy_gate_<pid>_w<n>_s<m>` per suite, and drops them on the way out — its
trap covers an interrupt, so what survives is a signal the trap cannot catch,
and that same signal leaves a connection an unforced drop refuses over. So the
drop is forced, and it drops what the run left rather than the one name this
file chose:

```sh
psql -h 127.0.0.1 -p 55440 -U postgres -d postgres <<'SQL'
SELECT format('DROP DATABASE %I WITH (FORCE)', datname)
  FROM pg_database
 WHERE datname = 'chuggy_gate'
    OR datname LIKE 'chuggy\_gate\_%'
\gexec
SQL
kubectl -n chuggy delete pod probe
kill "$forward"
```

`chuggy` and `chuggy_rehearsal` match neither of those, which is what keeps
this from being a command that drops the deployment.

## The workers' database

**A server per attempt, beside the worker, and no role for it here.** Work runs
agent-authored code and needs PostgreSQL to run a repository's own gates
against, and those gates migrate whatever server they are pointed at: they make
and alter cluster-wide roles, which is an authority over the whole server that
nothing agent-authored can be given on a server shared with this deployment.
So the rig names the server as a sidecar of every attempt's pod, one that
listens on the pod's loopback alone, trusts what connects there, holds nothing
before the attempt and is gone with it. This server keeps no login for workers,
no worker namespace needs a route to it, and nothing below runs against it.

**The rig names the sidecar, and names its address to the worker.**
`CHUG_SCHEDULER_WORKER_SIDECARS` is the list of containers the scheduler places
beside every worker, and nothing in chuggy knows what they run. The rig's is
this one:

```json
[
  {
    "name": "postgres",
    "image": "docker.io/library/postgres:18-alpine@sha256:d3e1620b530c944afa6e887d22eb899824da68e19c52024bf98f5220c88a65b2",
    "args": [
      "-c", "listen_addresses=127.0.0.1",
      "-c", "fsync=off",
      "-c", "synchronous_commit=off",
      "-c", "full_page_writes=off"
    ],
    "environment": { "POSTGRES_HOST_AUTH_METHOD": "trust" },
    "startupProbe": {
      "exec": { "command": ["pg_isready", "-h", "127.0.0.1", "-U", "postgres"] },
      "periodSeconds": 1,
      "failureThreshold": 120
    },
    "resources": {
      "cpuRequest": "250m", "cpuLimit": "2",
      "memoryRequest": "256Mi", "memoryLimit": "1Gi",
      "ephemeralStorageLimit": "4Gi"
    },
    "scratch": { "mountPath": "/var/lib/postgresql" }
  }
]
```

It does not flush to disk, since nothing in it outlives the pod. The gates
reach it through `CHUG_PG_URL`, which the rig's
`CHUG_SCHEDULER_WORKER_ENVIRONMENT` sets to
`postgres://postgres@127.0.0.1:5432/postgres`, the sidecar's superuser on
loopback. A site that names no sidecar places workers with none, and work that
then needs a server fails in the container. A pool's site document takes the
same list as its `sidecars`, and every workload the pool places gets the same
sidecars.

**The worker never waits for it.** The sidecar carries a startup probe, and the
pod starts the worker container only once that probe has seen the server
accept a connection.

## Reversing it

```sh
kubectl -n chuggy delete networkpolicy postgres-admits-labelled-clients postgres-denies-egress
kubectl -n chuggy delete secret chuggy-postgres-credentials
```

The roles are deliberately not reversed by a command here. Dropping a role that
owns relations drops nothing and fails until the relations are reassigned, and
a runbook that offered a one-line undo for that would be offering to lose the
database. So the Secret goes and the roles stay, and deleting it discards the
only copy of every password the login roles still have — recoverable only by
re-running `Issue the credentials` and `Create the roles`, which issues
different ones.

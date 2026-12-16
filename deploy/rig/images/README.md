# The rig's container images

Two images. `images/api/Dockerfile` is the native HTTP API;
`images/chuggy-ui/Dockerfile` bundles the console and serves the bundle from an
nginx that does nothing else. Each argues itself in its own header.

A release is not made here. The fabric's trigger starts one, which is built
from these Dockerfiles and applied by Flux; the README of
`gdoteof/chuggy-fabric` is where that is written, and the manifests live there
too.

This is the procedure for an image built by hand. The kubelet reads the node's
own containerd, so an archive imported there is an image already present, and
`deploy/rig/images/build-and-import.sh` is the build and that import, end to
end.

## Before you start

`docker` on the host you build from, and a k3s node you can reach with an
account that may `sudo`. For the API you also need the database this procedure
does not create: `deploy/rig/postgres/README.md` is that one.

## Build and import

```sh
deploy/rig/images/build-and-import.sh api
```

The tag is the short commit of HEAD, and a dirty working tree is refused rather
than tagged with a commit the image is not built from. `CHUG_IMAGE_TAG` names
one explicitly, which is how a build says out loud that it is naming something
else. `CHUG_RIG_SSH` sends the import to a node over ssh instead of this host's
own containerd.

The console image installs and bundles inside the build, so what it serves is a
function of the commit rather than of this host's Node:

```sh
deploy/rig/images/build-and-import.sh chuggy-ui
```

The bundle becomes the document root. `images/chuggy-ui/nginx.conf` states the
whole of what the image then answers, and the two paths a deployment has to act
on are these:

- **`/config.json` is mounted, never baked.** The image serves it from
  `/etc/chuggy/web/config.json`, outside the document root, with `no-store`. A
  copy of it inside the site is unreachable rather than merely overridden.
  Unmounted, it is a 404 and not the index, so a UI cannot mistake markup for
  its configuration.
- **`/api/v1/` and `/access/v1/` are not proxied here.** The API and the access
  plane are reached same-origin through the Ingress, which routes each prefix
  and the console on one host. Nothing in this image proxies, and nobody should
  look for it in the nginx configuration.

`/chuggy-setup.mjs` is the setup program, a file of the bundle, and a 404 where
a build has none. Every other unresolved path answers with the document root's
`index.html`, because the routes belong to the client.

## What a manifest of an imported image must reference

| Image | Reference | Serves on | Liveness | Readiness |
|---|---|---|---|---|
| API | `chuggy.invalid/api:<tag>` | 3000 | `GET /health/live` | `GET /health/ready` |
| Console | `chuggy.invalid/chuggy-ui:<tag>` | 8080 | `GET /healthz` | `GET /healthz` |

Both probe paths are unauthenticated. `/health/ready` asks the database whether
this process is connected as the role it must be and may call what it must
call, so a pod that cannot reach PostgreSQL leaves the endpoints rather than
serving errors from them.

`imagePullPolicy: IfNotPresent` is what makes the import matter. `chuggy.invalid`
is a name no resolver will ever answer, so a pod scheduled where the image is
absent fails loudly instead of pulling whatever stands at that name on a public
registry.

## What the pod spec must carry

Neither image needs to write to its own filesystem, so both run with:

```yaml
securityContext:
  runAsNonRoot: true
  readOnlyRootFilesystem: true
  allowPrivilegeEscalation: false
  capabilities: { drop: [ALL] }
  seccompProfile: { type: RuntimeDefault }
```

The console image's nginx writes its pid and every temporary path under `/tmp`, so
it needs an `emptyDir` mounted there. Its other mount is the deployment's
`/config.json`, read-only at `/etc/chuggy/web/config.json`; neither the fallback
nor that file needs anything writable. The API deployment supplies writable
artifact and Git scratch roots, plus read-only repository credential files;
their locations are named by the variables below.

## Configuring the API

Every variable here is read by `src/roots/nativeHttp.ts` and the process refuses
to start without the required ones.

| Variable | | |
|---|---|---|
| `CHUG_API_DATABASE_URL` | required | the PostgreSQL the API serves, connecting as `chuggy_api_login` with the group named as `?options=-c%20role%3Dchuggy_api`, which the login role holds by grant rather than by default; the API refuses to start unless `current_user` is `chuggy_api` |
| `CHUG_API_IDEMPOTENCY_KEYING` | required | JSON: a `current` version and the `versions` that may still be verified |
| `CHUG_API_OIDC_ISSUER` | required | an HTTPS URL with no credentials, query or fragment |
| `CHUG_API_OIDC_AUDIENCE` | required | |
| `CHUG_API_OIDC_ALGORITHMS` | required | comma-separated, surrounding spaces trimmed; every entry must be one `oidcVerifiableAlgorithms` in `src/adapters/http/oidc.ts` admits, and anything else — a shared-secret algorithm, `none`, an empty entry, a name with a typo — refuses to start, naming what it refused |
| `CHUG_API_ACCESS_AUTHORITY` | `keto` | `keto` or `spicedb`, the authority that answers project access and where a created project's grants are written, or the process refuses to start naming the variable; under `spicedb` no `CHUG_API_KETO_` variable below is read but `CHUG_API_KETO_TIMEOUT_MS`, which still bounds the issuer's admin calls |
| `CHUG_API_ACCESS_SHADOW` | unset | `keto` or `spicedb`, the server the authority is not, written after it and asked beside it, each disagreement and shadow fault logged on stderr and none reaching a caller; it is read from the variables its own selection reads, on every side the authority composes, and anything else, or a shadow where no authority is composed, refuses to start naming the variable |
| `CHUG_API_SPICEDB_ENDPOINT` | with `spicedb` | the SpiceDB that authority is, as a host and port reached in plaintext, answering reads and writes alike |
| `CHUG_API_SPICEDB_KEY_FILE` | with `spicedb` | a file holding its preshared key, read once at start less its final newline; an empty or unreadable one refuses to start naming the variable |
| `CHUG_API_SPICEDB_TIMEOUT_MS` | `projectAccessTimeoutMsDefault` in `src/interpreter/projectAccess.ts` | how long one question of it may take before it is undecided |
| `CHUG_API_KETO_READ_URL` | required | the read API of the authority that answers project access, HTTP or HTTPS and carrying no credentials |
| `CHUG_API_KETO_WRITE_URL` | optional | the write API of that authority, where a created project's grants are written; without it, creating a project answers `ProjectCreationNotConfigured` |
| `CHUG_API_AGREEMENT_PLANE_URL` | optional | the agreement plane's second listener, the one `CHUG_AGREEMENT_PLANE_SERVICE_PORT` opens, HTTP or HTTPS and carrying no credentials, or the API refuses to start naming the variable; that listener takes no bearer, so the deployment admits the API to it and nothing else. Named, every request under the issuer's bearer asks it whether its person has agreed to every current policy and is answered 403 `AgreementRequired` where they have not; while the plane does not answer, such a request is answered 503 `AuthorityUnavailable` with `retry-after` and the API stays ready. Unset or empty, nobody is asked |
| `CHUG_API_HYDRA_ADMIN_URL` | optional | the issuer's admin API, where a registered runner's OAuth2 client, a member's personal runner's or chat host's, is minted; without it no runner registers |
| `CHUG_API_POOL_TOKEN_URL` | with the admin URL | the token endpoint a registered runner's client asks for its bearer, written into the file a redemption answers; https, or http on the loopback, with no credentials in it, or the API refuses to start |
| `CHUG_API_POOL_PLANE_URL` | with the admin URL | the pool plane's address, written into that file; https, or http on the loopback, with no credentials in it, or the API refuses to start |
| `CHUG_API_POOL_REGISTRY_HOST` | optional | the registry a runner pulls worker images from, written into that file only where it is named; a lowercase host and an optional port, or the API refuses to start |
| `CHUG_POOL_PLANE_MEMORY_MIB` | the pool plane's own default | the memory an execution naming none is sized at, read under the pool plane's name as the scheduler reads it, so a member's count of what waits for their runners sizes it as their claim does; set it here wherever the pool plane is given its own |
| `CHUG_API_ARTIFACT_ROOT` | required | see below |
| `CHUG_API_PROJECT_ARTIFACT_UPLOAD_BYTES_MAX` | the worker plane's own upload bound | the largest body a project-owned artifact upload carries, which the artifact store's own write ceiling is set to as well so the two never diverge |
| `CHUG_API_GIT_SCRATCH_ROOT` | required | writable scratch for exact-commit configuration reads and for whether one commit holds another, which a ticket's action reach is read from; a scratch that has filled or been damaged shows as actions that stay `Unknown` on landed tickets of one repository, and is repaired by removing that repository's directory under the root and starting the process again, never by hand inside it |
| `CHUG_API_THREAD_CREDENTIAL_SLOT` | required | the named credential mount a member's thread speaks through |
| `CHUG_API_REPOSITORY_CREDENTIAL_SOURCES` | optional | JSON repository-to-credential-file mappings; a deployment that mints every credential it presents names none |
| `CHUG_API_FORGE_APP_ID` | with the key file, or neither | the GitHub App this deployment mints installation tokens under |
| `CHUG_API_FORGE_APP_KEY_FILE` | with the app id, or neither | a file holding that app's RSA private key, in either PEM encoding; the process refuses to start unless it can be read and used |
| `CHUG_API_FORGE_APP_CLIENT_SECRET_FILE` | optional | a file holding the portal App's client secret, which redeems a person's authorization; absent or empty answers `ForgeNotConfigured`, unreadable or named without the app id refuses to start, and it is read per authorization and trimmed |
| `CHUG_API_FORGE_WORKER_APP_ID` | with the worker key file, or neither | the GitHub App the worker plane mints under, held here only so an authorization can find and claim its installation on a proven account |
| `CHUG_API_FORGE_WORKER_APP_KEY_FILE` | with the worker app id, or neither | a file holding that app's RSA private key; the process refuses to start unless it can be read and used, and no worker installation is claimed without it |
| `CHUG_API_FORGE_API_URL` | `https://api.github.com` | where the mint request is sent |
| `CHUG_API_FORGE_TIMEOUT_MS` | | how long one mint request may take before it is an outage |
| `CHUG_API_FORGE_REPOSITORIES_MAX` | 500 | how many repositories one installation listing pages for before it answers `truncated`; it may not exceed what the response schema answers |
| `CHUG_API_BOOTSTRAP_WORKER_IMAGE` | | the image a bootstrap configuration commands, which `deploy/rig/forge/README.md` describes; a deployment naming none authors no bootstrap and the bind reports its configuration step deferred |
| `CHUG_API_PUBLIC_ORIGIN` | optional | the origin this API is publicly reached at, such as `https://chuggy.example`, which a bootstrap configuration names the configuration schema's URL under; a deployment naming none tells the bootstrap's worker the route alone, and one naming anything but an http or https origin with nothing after it, or one too long for a briefing line, refuses to start |
| `CHUG_API_ACTION_REPORTERS` | optional | a JSON list of who may report what a declared action did: each a `reporter`, a `scheme` (`BearerSecret`, a secret presented as a bearer with this tree's report document, or `FluxSignature`, a Flux `generic-hmac` provider's events signed with the secret), a `secretFile`, a `tenant`, a `project` and its `actions`; a list that cannot be read, names an action twice, names a `FluxSignature` reporter for other than one action or names its `secretFile` for another reporter refuses to start, a secret's file is read per report and one that is absent, empty or not a regular file verifies nothing, a signed event that is neither a Kustomization reconciled nor a Kustomization's error is answered 200 `Ignored` and records nothing, and a deployment naming none answers every report 404 |
| `CHUG_API_HOST` | `0.0.0.0` in the image | the source default is loopback, which no kubelet can reach |
| `CHUG_API_PORT` | 3000 | |
| `CHUG_API_SHUTDOWN_DRAIN_MS` | | how long a drain runs before open connections are closed |
| `CHUG_API_OIDC_DISCOVERY_TIMEOUT_MS` | | |
| `CHUG_API_OIDC_JWKS_TIMEOUT_MS` | | |
| `CHUG_API_KETO_TIMEOUT_MS` | | how long one project access question may take before it is undecided |
| `CHUG_API_AGREEMENT_PLANE_TIMEOUT_MS` | | how long one ask of the agreement plane may take before it is undecided |
| `CHUG_API_STREAM_CONNECTIONS_MAX` | | how many project event streams one process holds open at once |
| `CHUG_API_STREAM_MAX_AGE_MS` | | how long one stream lives before the client is made to reconnect |
| `CHUG_API_STREAM_HEARTBEAT_MS` | | keeps a quiet stream from reading as idle to the Cloudflare edge in front of the rig, whose cutoff was measured by holding `curl -N` on the route until the edge closed it |
| `CHUG_API_STREAM_SWEEP_MS` | | how often the API trims the change log, which is also how often it reads the log without being rung |
| `CHUG_API_STREAM_SWEEP_ROWS_MAX` | | how many rows one trim may remove; this and the interval above are the whole of the log's retention, because the API is the only process that trims it, so their quotient must outpace the installation's appends — a sweeper that falls behind grows the log rather than resetting a consumer, which is the direction to fall behind in |
| `CHUG_API_THREAD_LIVE_CONNECTIONS_MAX` | | how many thread live streams one process holds open at once |
| `CHUG_API_THREAD_LIVE_SESSION_READERS_MAX` | | how many of those may read one thread, which is how many sockets one live event is written to |
| `CHUG_API_THREAD_LIVE_MAX_AGE_MS` | | how long one lives before its connection is reset, which is what makes the client reconnect; a stream is ended rather than reset only by a process that is stopping |
| `CHUG_API_THREAD_LIVE_HEARTBEAT_MS` | | how often a quiet one is written to, which is also how often the sessions gone quiet are dropped and each reader's access to its thread is asked again |
| `CHUG_API_THREAD_LIVE_SLOW_CLIENT_WAIT_MS` | | how long a reader that stopped reading is waited for before its connection is reset |
| `CHUG_API_THREAD_LIVE_PENDING_BYTES_MAX` | | how much the readers that stopped reading may leave unwritten between them, past which the one that just fell behind is reset at once |
| `CHUG_API_THREAD_LIVE_SENT_BYTES_MAX` | | how much the open streams may have been written between them since each opened, past which the one written the most is reset and reconnects; nothing tells the process how much of it a reader has read, so this is what bounds what the kernel holds unread for them |
| `CHUG_API_THREAD_LIVE_SESSIONS_HELD_MAX` | | how many sessions' messages in flight one process holds, past which the session heard from longest ago is dropped |
| `CHUG_API_THREAD_LIVE_HELD_BYTES_MAX` | | how much memory those messages are counted as holding between them, past which the same session is dropped |
| `CHUG_API_THREAD_LIVE_SESSION_TEXT_BYTES_MAX` | | how much text one session's message may hold, counted at two bytes a UTF-16 unit, past which the block being written is left gapped, and every block of the message when it is passed again within one `CHUG_API_THREAD_LIVE_WINDOW_MS` with no turn ended between; it is what bounds one snapshot |
| `CHUG_API_THREAD_LIVE_SESSION_IDLE_MS` | | how long a session may report nothing before what is held of its message is dropped |
| `CHUG_API_THREAD_LIVE_WINDOW_MS` | | the span the live events arriving from every session are counted over |
| `CHUG_API_THREAD_LIVE_WINDOW_EVENTS_MAX` | | how many of them are read in one such span, past which the rest are left unread and everything held is dropped |
| `CHUG_SCHEDULER_PASS_BOUNDS` | | the scheduler's own pass bounds, of which `attemptRetriesMax` and `attemptRateLimitsMax` are read, so that an escalation the API says the scheduler resumes once its usage pauses end is one the scheduler does; set it to what the scheduler is given |

**The app id and the key file are named together or not at all.** A deployment
naming neither mints nothing: every repository credential is read from
`CHUG_API_REPOSITORY_CREDENTIAL_SOURCES` as before, and the credential route
answers nothing. A deployment naming one of the two meant to mint and cannot, so
it refuses to start rather than reporting an outage at every mint for as long as
it runs. Where both are named, repositories on the forge the app is installed on
are minted for and every other repository is still read from the files.

**The artifact root is data, not image content.** It is a filesystem path the
API reads artifacts from and writes a member's uploads under — the web
composition holds the store's write beside its read — so the deployment mounts
the artifact volume there writable. A root the API cannot write still serves
what is in it and answers every upload `ArtifactUnavailable`. A path that is not
there reads as an artifact that is missing rather than as a failure.

The ticket service reads the same store and never writes it. Its
`CHUG_TICKET_SERVICE_CONFIG` requires `.artifacts.root` and the service refuses
to start without it: a dispatch reads each image a brief names back from there
to pin the digest its bundle carries. The deployment may mount it read-only.

## Configuring the access plane

Every variable here is read by `src/roots/accessPlane.ts`, and the process
refuses to start without the required ones. Every role it answers is a tuple
the authority holds; its database, where it names one, keeps invite links and
nothing else. With a directory named it also asks
`https://api.github.com` for the account each invitation names, with no
credential.

| Variable | | |
|---|---|---|
| `CHUG_ACCESS_PLANE_OIDC_ISSUER` | required | the issuer the API verifies tokens of; every subject a request names is derived as a principal under it |
| `CHUG_ACCESS_PLANE_OIDC_AUDIENCE` | required | |
| `CHUG_ACCESS_PLANE_OIDC_ALGORITHMS` | required | comma-separated, read as `CHUG_API_OIDC_ALGORITHMS` is |
| `CHUG_ACCESS_PLANE_ACCESS_AUTHORITY` | `keto` | `keto` or `spicedb`, the authority every permit is asked of and every role written to, or the process refuses to start naming the variable; under `spicedb` no `CHUG_ACCESS_PLANE_KETO_` variable below is read |
| `CHUG_ACCESS_PLANE_ACCESS_SHADOW` | unset | `keto` or `spicedb`, the server the authority is not, written after it and asked beside it, each disagreement and shadow fault logged on stderr and none reaching a caller; it is read from the variables its own selection reads, on every side the authority composes, and anything else, or a shadow where no authority is composed, refuses to start naming the variable |
| `CHUG_ACCESS_PLANE_SPICEDB_ENDPOINT` | with `spicedb` | the SpiceDB that authority is, as a host and port reached in plaintext, answering reads and writes alike |
| `CHUG_ACCESS_PLANE_SPICEDB_KEY_FILE` | with `spicedb` | a file holding its preshared key, read once at start less its final newline; an empty or unreadable one refuses to start naming the variable |
| `CHUG_ACCESS_PLANE_SPICEDB_TIMEOUT_MS` | `projectAccessTimeoutMsDefault` in `src/interpreter/projectAccess.ts` | how long one question of it may take before it is undecided |
| `CHUG_ACCESS_PLANE_KETO_READ_URL` | required | the read API of the authority, which every permit is asked of and every list read from |
| `CHUG_ACCESS_PLANE_KETO_WRITE_URL` | required | the write API beside it, where a role granted or removed is written |
| `CHUG_ACCESS_PLANE_KETO_TIMEOUT_MS` | | how long one question of either API may take before it is undecided |
| `CHUG_ACCESS_PLANE_KRATOS_ADMIN_URL` | | the admin API of the directory, where an invited person's account is found or created and every listed subject is named; unset, every invitation answers `InvitationNotConfigured` and a list names subjects alone |
| `CHUG_ACCESS_PLANE_KRATOS_TIMEOUT_MS` | | how long one question of the directory may take before it is undecided |
| `CHUG_ACCESS_PLANE_DATABASE_URL` | | the PostgreSQL where invite links are kept, connecting as a login of `chuggy_access_plane`; the plane is ready only when it is that role. Unset, every invite link route answers `InviteLinksNotConfigured` and everything else is served as before |
| `CHUG_ACCESS_PLANE_OIDC_DISCOVERY_TIMEOUT_MS` | | |
| `CHUG_ACCESS_PLANE_OIDC_JWKS_TIMEOUT_MS` | | |
| `CHUG_ACCESS_PLANE_HOST` | | the default is loopback |
| `CHUG_ACCESS_PLANE_PORT` | 3003 | |

## Configuring the pool plane

The variables here are read by `src/roots/poolPlane.ts` beside the rest of the
plane's own. `CHUG_POOL_PLANE_IMAGE_HOSTS` is in
[`deploy/rig/pools/README.md`](../pools/README.md).

A runner whose configuration turns reporting on posts a report of its machine
and its work to `/v1/runner-report` under its own bearer. The plane holds each
runner's latest report in memory, and nothing is written to its database. With
a metrics port named, a second listener serves `GET /metrics` in the Prometheus
text format: every `chuggy_runner_` series of each runner whose report it
holds, beside what that runner's latest poll named. A report older than
`workerPoolReportAgeMsMax` in `src/interpreter/workerPoolReports.ts` is
dropped, and its runner's series with it.

Every series carries `tenant`, `host`, `owner`, the runner's owner's subject
under `CHUG_POOL_PLANE_OIDC_ISSUER`, and `personal_runner`, its client id;
`project` and `pool` are empty.

| Variable | | |
|---|---|---|
| `CHUG_POOL_PLANE_OIDC_FORMER_AUDIENCES` | | comma-separated audiences a token is accepted for beside `CHUG_POOL_PLANE_OIDC_AUDIENCE`, because a runner or chat host registered before the audience changed still asks for the old one; unset once every such client has registered again, and unset, only the current audience is accepted |
| `CHUG_POOL_PLANE_FORMER_IMAGE_HOSTS` | | `CHUG_POOL_PLANE_IMAGE_HOSTS`'s form, naming the images a caller whose token names only a former audience is answered with, because such a client sends its registry credential only to the host its registration answered; set exactly when `CHUG_POOL_PLANE_OIDC_FORMER_AUDIENCES` is, or the plane does not start, and unset with it |
| `CHUG_POOL_PLANE_METRICS_PORT` | | the port the reports are served on, apart from the plane's own so a NetworkPolicy may admit a scraper to it alone; unset, no listener is opened and everything else is served as before |
| `CHUG_POOL_PLANE_METRICS_HOST` | | the default is loopback |
| `CHUG_POOL_PLANE_METRICS_RUNNERS_MAX` | 1000 | the most runners whose reports and polls are held; past it the one heard from least recently is dropped |

## Configuring the metrics plane

Every variable here is read by `src/roots/metricsPlane.ts`, and the process
refuses to start without the required ones. It serves `GET /metrics` in the
Prometheus text format, read afresh from the database on every scrape, and
answers 503 to a scrape it cannot answer whole.

| Variable | | |
|---|---|---|
| `CHUG_METRICS_PLANE_DATABASE_URL` | required | the PostgreSQL the runs are recorded in, connecting as a login of `chuggy_metrics_plane` with the group named as `?options=-c%20role%3Dchuggy_metrics_plane`; the plane is ready only when it is that role |
| `CHUG_METRICS_PLANE_OIDC_ISSUER` | required | the issuer people sign in through; a series' `owner` is the subject a principal carries under it, and empty for any other |
| `CHUG_METRICS_PLANE_READ_TIMEOUT_MS` | 10000 | how long one scrape's reads may take, all of its statements together, before the scrape is refused |
| `CHUG_METRICS_PLANE_SERIES_MAX` | 25000 | the most series one page carries; a scrape past it is refused |
| `CHUG_METRICS_PLANE_HOST` | | the default is loopback |
| `CHUG_METRICS_PLANE_PORT` | 3004 | |

## Configuring the agreement plane

Every variable here is read by `src/roots/agreementPlane.ts`, and the process
refuses to start without the required ones. It records who agreed to which
version of the policies the deployment names, and reaches PostgreSQL and its
issuer's discovery and nothing else.

The second listener takes no bearer: it answers any principal's standing to
whoever reaches it, so a deployment admits to it only its own processes that
may ask.

| Variable | | |
|---|---|---|
| `CHUG_AGREEMENT_PLANE_DATABASE_URL` | required | the PostgreSQL agreements are kept in, connecting as `chuggy_agreement_plane_login` with the group named as `?options=-c%20role%3Dchuggy_agreement_plane`; the plane is ready only when it is that role |
| `CHUG_AGREEMENT_PLANE_OIDC_ISSUER` | required | the issuer people sign in through; a caller whose principal is under any other is answered `NotFound` |
| `CHUG_AGREEMENT_PLANE_OIDC_AUDIENCE` | required | |
| `CHUG_AGREEMENT_PLANE_OIDC_ALGORITHMS` | required | comma-separated, read as `CHUG_API_OIDC_ALGORITHMS` is |
| `CHUG_AGREEMENT_PLANE_OIDC_DISCOVERY_TIMEOUT_MS` | | as the access plane's |
| `CHUG_AGREEMENT_PLANE_OIDC_JWKS_TIMEOUT_MS` | | as the access plane's |
| `CHUG_AGREEMENT_PLANE_POLICIES` | | a JSON array of `{policy, title, version, url, digest}`, one entry per `policy` and each its current version, `url` the https address its text is published at and `digest` that text's `sha256:` digest as pinned; at most `agreementPoliciesMax` of `src/contract/agreementPlane.ts`. Neither is fetched or checked. Unset or `[]`, nobody is asked for anything; malformed, the start is refused. Re-pinning a version's digest asks everyone again |
| `CHUG_AGREEMENT_PLANE_HOST` | | both listeners' host; the default is loopback |
| `CHUG_AGREEMENT_PLANE_PORT` | 3006 | |
| `CHUG_AGREEMENT_PLANE_SERVICE_PORT` | | the second listener's port, serving `GET /agreements/v1/people/:principal/standing` and nothing else; unset, there is no second listener and nothing serves that route |
| `CHUG_AGREEMENT_PLANE_CLIENT_ADDRESS_HEADER` | | the one request header an agreement's client address is taken from, named only behind a proxy the deployment trusts to set it; unset, it is the socket's peer. A value that is not one IP address records none |

## Configuring the tool server

Every variable here is read by `src/roots/toolServer.ts`, started by
`npm run start:tool-server`, and the process refuses to start without the
required ones. It serves chuggy's tools to a remote MCP client at
`<origin>/mcp`, calling the API under each caller's own bearer, and holds no
database. It is ready once it listens: the issuer is discovered at the first
request that needs it, and while it cannot be, that request is answered 503.

| Variable | | |
|---|---|---|
| `CHUG_TOOL_SERVER_PUBLIC_ORIGIN` | required | the HTTPS origin the server is publicly reached at, with nothing after it; the resource a bearer must carry as its audience is `<origin>/mcp` |
| `CHUG_TOOL_SERVER_API_URL` | required | the API the tools call, HTTP or HTTPS and carrying no credentials, which is also the website the server names to its clients |
| `CHUG_TOOL_SERVER_API_AUDIENCE` | required | the audience the API verifies its bearers against, which an authorization request is sent to the issuer naming beside the resource |
| `CHUG_TOOL_SERVER_OIDC_ISSUER` | required | read as `CHUG_API_OIDC_ISSUER` is; its discovery must name an authorization, a token and a revocation endpoint |
| `CHUG_TOOL_SERVER_OIDC_ALGORITHMS` | required | comma-separated, read as `CHUG_API_OIDC_ALGORITHMS` is |
| `CHUG_TOOL_SERVER_CLIENTS` | required | comma-separated, surrounding spaces trimmed: the OAuth clients `/authorize` answers, every other answered 400 and never sent to the issuer |
| `CHUG_TOOL_SERVER_OIDC_DISCOVERY_TIMEOUT_MS` | | |
| `CHUG_TOOL_SERVER_OIDC_JWKS_TIMEOUT_MS` | | |
| `CHUG_TOOL_SERVER_HOST` | | the default is loopback |
| `CHUG_TOOL_SERVER_PORT` | 3007 | |

## Configuring the worker plane

Every variable here is read by `src/roots/workerPlane.ts`, and the process
refuses to start without the required ones, or with a bound that is not a
positive whole number.

| Variable | | |
|---|---|---|
| `CHUG_WORKER_PLANE_DATABASE_URL` | required | the PostgreSQL the plane serves, connecting as a login of `chuggy_worker_plane`; the plane is ready only when `current_user` is that role |
| `CHUG_WORKER_PLANE_ARTIFACT_ROOT` | required | the artifact store's root, which every upload is written under |
| `CHUG_WORKER_PLANE_UPLOAD_BYTES_MAX` | `workerPlaneUploadBytesMax` in `src/contract/http.ts` | the largest body one upload carries, which the artifact store's own write ceiling is set to as well |
| `CHUG_WORKER_PLANE_HEARTBEAT_LEASE_SECS` | 300 | how long one work attempt's heartbeat holds its lease |
| `CHUG_WORKER_PLANE_ACCESS_AUTHORITY` | `keto` | `keto` or `spicedb`, the authority a wake's project access is asked of, or the process refuses to start naming the variable; under `spicedb` no `CHUG_WORKER_PLANE_KETO_` variable below is read; without the endpoint, wakes answer as without the read URL |
| `CHUG_WORKER_PLANE_ACCESS_SHADOW` | unset | `keto` or `spicedb`, the server the authority is not, written after it and asked beside it, each disagreement and shadow fault logged on stderr and none reaching a caller; it is read from the variables its own selection reads, on every side the authority composes, and anything else, or a shadow where no authority is composed, refuses to start naming the variable |
| `CHUG_WORKER_PLANE_SPICEDB_ENDPOINT` | optional | the SpiceDB that authority is, as a host and port reached in plaintext, answering the reads a wake asks |
| `CHUG_WORKER_PLANE_SPICEDB_KEY_FILE` | with the endpoint | a file holding its preshared key, read once at start less its final newline; an empty or unreadable one refuses to start naming the variable |
| `CHUG_WORKER_PLANE_SPICEDB_TIMEOUT_MS` | `projectAccessTimeoutMsDefault` in `src/interpreter/projectAccess.ts` | how long one question of it may take before it is undecided |
| `CHUG_WORKER_PLANE_KETO_READ_URL` | optional | the read API of the authority that answers project access, HTTP or HTTPS and carrying no credentials, or the plane refuses to start; without it, every wake a chat host offers for one of its threads — a job exited, a watch matched, a timer due, an attempt ended — is answered 404 `NotConfigured` and becomes no turn |
| `CHUG_WORKER_PLANE_KETO_TIMEOUT_MS` | `projectAccessTimeoutMsDefault` in `src/interpreter/projectAccess.ts` | how long one project access question a wake asks may take before it is undecided, which the wake is answered 503 to retry; read only where the read URL is named |
| `CHUG_WORKER_PLANE_SESSION_HEARTBEAT_LEASE_SECS` | `sessionSchedulerDefaults.attemptLeaseSecs` in `src/interpreter/sessionScheduler.ts` | how long one session's heartbeat holds its lease; the default is what the scheduler opens a session attempt's lease under, so a deployment that moves one moves both |
| `CHUG_WORKER_PLANE_SESSION_TURN_POLL_INTERVAL_MS` | 1000 | how often a waiting mailbox or a watch on a turn asks again |
| `CHUG_WORKER_PLANE_SESSION_TURN_POLL_SECS_MAX` | 25 | how long one such request waits |
| `CHUG_WORKER_PLANE_SESSION_POLLS_MAX` | 64 | how many of those waits are held at once, above which a caller is answered empty |
| `CHUG_WORKER_PLANE_SESSION_LIVE_EVENTS_PER_SEC_MAX` | `sessionLiveAllowanceLimitsDefault` in `src/interpreter/sessionLiveAllowance.ts`, as are the two below | the live events a session's allowance regains each second |
| `CHUG_WORKER_PLANE_SESSION_LIVE_EVENTS_BURST_MAX` | | the live events a session that has said nothing for a while may publish at once; one smaller than the events of one post refuses the start |
| `CHUG_WORKER_PLANE_SESSION_LIVE_SESSIONS_TRACKED_MAX` | | the sessions whose allowances are remembered, the least recently seen forgotten first |
| `CHUG_WORKER_PLANE_FORGE_APP_ID` | with the key file, or neither | the id of the worker App, which is the one a pod's git credential and its workflow runs credential are minted under |
| `CHUG_WORKER_PLANE_FORGE_APP_KEY_FILE` | with the app id, or neither | a file holding the worker App's RSA private key, in either PEM encoding; the plane refuses to start unless it can be read and used |
| `CHUG_WORKER_PLANE_FORGE_API_URL` | `https://api.github.com` | where the mint request is sent |
| `CHUG_WORKER_PLANE_FORGE_TIMEOUT_MS` | | how long one mint request may take before it is an outage |
| `CHUG_WORKER_PLANE_HELD_CREDENTIALS` | none held | a JSON list of `{credential, tenant, project, variable, file}`, the credentials this deployment holds as files; the plane refuses to start unless the list is well formed, names no credential starting `chuggy.`, and each file can be read |
| `CHUG_WORKER_PLANE_IDENTITY_ISSUER` | with the key files, or neither | the identity issuer's base URL, `https` with no port, query, fragment, credentials or trailing slash and read exactly; each tenant's issuer is it, `/` and the tenant, and the plane serves that issuer's `/.well-known/openid-configuration` and `/jwks` without a bearer under the base URL's path; the plane refuses to start on one breaking a rule |
| `CHUG_WORKER_PLANE_IDENTITY_KEY_FILES` | with the issuer, or neither | a JSON list of files each holding an RSA private key in PEM, the first signing and every one published in the key set; each is read once at start, and the plane refuses to start unless each can be read and used |
| `CHUG_WORKER_PLANE_HOST` | | the default is loopback |
| `CHUG_WORKER_PLANE_PORT` | 3001 | |

**A plane naming neither the app id nor the key file mints nothing, and no
pod stops working.** Both credential routes answer not found, and a pod resolves `CHUG_WORKER_REPOSITORIES`
and `CHUG_WORKER_CREDENTIAL_FILES` exactly as it did before the plane minted
anything. The same not-found is what a pod gets for a repository whose owner this
pod's own tenant has not claimed — a claim by some other tenant is a not-found
too — so a deployment can mint for some of its repositories and mount the rest.
A plane naming one of the two meant to mint and cannot, so it refuses to start.

**A held credential is served to an attempt that asks for it by name**, where
its configuration listed that name, the grant the scheduler recorded for it
names it, and the roster holds it for the attempt's project. It is served as a
bundle of one file, `secret`, whose path `variable` names. Its file is read
again on every request, so a rotated Secret needs no restart, and one that
cannot be read is a 503 to retry. `variable` is what a job's environment names
the file by: it ends `_FILE` and starts with none of `CHUG_`, `CLAUDE_` and
`GIT_`. A pod whose release reads bundles is also told why each listed name it
asked for is not served: not granted, not held, not enabled, or refused by its
issuer. A pod of an older release is served each credential as the one secret
it reads, never one that is more than that, and told nothing of the rest.

**A plane naming the forge app also issues `chuggy.github-workflow-runs`**: a
token that starts and reads workflow runs in the one repository the attempt's
input bundle pins, minted fresh for every ask and served as a bundle of one
file, `token`, whose path `GH_TOKEN_FILE` names. It is not enabled unless the
project binds that repository live with its "Workflow runs" setting on, and
refused where the bundle pins no one repository or the forge refuses the mint.
A plane naming no forge app holds no such credential.

**The key is the worker App's, and deliberately not the one the API mints
with.** The branch ruleset admits the portal App to update protected `main`, so
a work attempt's write token minted under it would let an agent-executed pod
push there; the worker App is the one the ruleset refuses. Mounting the portal
App's key here does not widen anything, because which app a claim is looked up
under is the code's and not this variable's: the claim row found is the worker
App's installation, and GitHub refuses a token for it to a request the portal
App signed. It is a deployment that meant to mint and does not.

**A minted token never rests on a node's disk.** The scheduler gives every
worker and session pod a memory-backed volume at `/var/run/chuggy/minted`, which
is where the image writes the password it is answered with, at mode `0600`. That
volume is the pod document's, so nothing about it is configured here; a
deployment that mints nothing simply never writes to it.

## Configuring the control plane's minting

The finalizer, the ticket service and the importer each hold the portal App key
and mint for themselves, exactly as the API does. Each still reads whatever
credential files it is given, and the host in a repository's own address is what
selects between the two: a repository on the forge the key covers is minted for,
and every other repository is read from a file as before.

| Variable | | |
|---|---|---|
| `CHUG_FINALIZER_FORGE_APP_ID` | with the key file, or neither | the portal App the finalizer pushes and proposes under |
| `CHUG_FINALIZER_FORGE_APP_KEY_FILE` | with the app id, or neither | a file holding that app's RSA private key, in either PEM encoding; the finalizer refuses to start unless it can be read and used |
| `CHUG_FINALIZER_FORGE_API_URL` | `https://api.github.com` | where the mint request is sent |
| `CHUG_FINALIZER_FORGE_TIMEOUT_MS` | | how long one mint request may take before it is an outage |
| `CHUG_FINALIZER_CREDENTIAL_SOURCES` | with the app key, or either | JSON repository-to-credential-file mappings; absent or `[]` is a finalizer that mounts nothing |
| `CHUG_FINALIZER_FORGE_BINDINGS` | | JSON forge bindings; an entry's `path` is named where the forge credential is mounted and left out where it is minted |
| `CHUG_TICKET_SERVICE_CONFIG` `.forge` | with `source.sources`, or either | `{appId, keyFile, apiUrl?, timeoutMs?}`, the portal App the ticket service observes a source under |
| `CHUG_TICKET_SERVICE_CONFIG` `.source.sources` | with `.forge`, or either | absent or `[]` is a ticket service that mounts nothing |
| `CHUG_CONFIGURATION_IMPORT_CONFIG` `.forge` | with `git.credentialSources`, or either | the same block, the portal App the importer reads a snapshot under |
| `CHUG_CONFIGURATION_IMPORT_CONFIG` `.git.credentialSources` | with `.forge`, or either | `[]` is an importer that mounts nothing |

**A service naming neither a key nor a file list is refused at start-up**, in
each case by the configuration rather than at the first act: it could resolve no
credential for any repository, which is not an outage that might clear.

**Each service mints only what it does.** The ticket service mints `read`, the
importer `read`, and the finalizer `write` for its git promotion and `propose`
for its pull-request path. All three mint under the portal App, which the branch
ruleset admits to protected `main` — a promotion and a proposal both need that,
and `deploy/rig/forge/README.md` says which pods now hold that key.

**The importer names no repository at all.** `CHUG_CONFIGURATION_IMPORT_CONFIG`
no longer carries `repository`, `commit` or `partitions`: the run reads every
binding in the database and imports each at its own default-branch head. A
repository holding no commit, or none at its head's configuration directory, is
skipped; one binding's failure does not stop the others, a port that raised
included. A failed binding is reported, and the run adds a line counting them
but still exits zero, so a binding to a repository the App lost cannot fail
every run. One run reads a bounded listing, oldest binding first: a run whose
listing came back at that bound imported a prefix of the estate and exits
non-zero naming the bound, so only a run that exits zero attempted every binding
there is.

**A worker or session pod needs no roster.** `CHUG_WORKER_REPOSITORIES` is
optional for both pods: on the minted arm a repository the map does not name is
cloned at its own identity, which on this deployment is its clone URL. The map
still overrides where it names one, which is how a mirror is configured. The
mounted arm is unchanged and still refuses a repository the map leaves out.
`CHUG_WORKER_CREDENTIAL_FILES` stays required as a variable, and `{}` is an
admissible value: a pod that mints every credential it presents reads nothing
out of it.

## Prove it

### The image, before any cluster is involved

Run the API image against a database and an issuer, and ask it the two probe
paths. A container's loopback is its own, so this is also where the `0.0.0.0`
in the image is either right or the whole thing is unreachable:

```sh
docker run --rm -d --name api-probe -p 13000:3000 \
  --read-only --cap-drop ALL --security-opt no-new-privileges \
  --env-file <your env file> chuggy.invalid/api:<tag>
curl -s -w ' %{http_code}\n' http://127.0.0.1:13000/health/live
curl -s -w ' %{http_code}\n' http://127.0.0.1:13000/health/ready
```

```
{"status":"live"} 200
{"status":"ready"} 200
```

`--read-only` is the claim that the image needs no writable root, and it is
made here rather than asserted in the manifest, where a wrong answer is a
CrashLoopBackOff on the rig instead of a failure on a desk.

Then stop it. `docker stop` sends SIGTERM, which the process handles by
draining, so it exits promptly and with a zero status rather than being killed
when the client's patience runs out:

```sh
docker stop api-probe; docker inspect -f '{{.State.ExitCode}}' api-probe
```

### The node holds it

`build-and-import.sh` asks after every import, because an import's exit status
is not the claim being made — and it keeps the status too, because a reference
the node lists under a tag you chose yourself may be the build that was already
there. A node it could not ask at all exits 2 rather than reporting an absence
it never established. By hand:

```sh
sudo k3s ctr --namespace k8s.io images ls -q | grep chuggy.invalid
```

### What none of that is evidence of

- **One node.** The import reaches no registry, so nothing replicates the image.
  A second node would not have it, and neither would this one after the node's
  image store is reset.
- **One architecture, named rather than checked.** The build says
  `--platform linux/amd64`, which is the rig node's, because `docker save`
  writes the build host's platform alone and `ctr images import` takes a
  foreign-arch archive without complaint — after which the read-back passes and
  the kubelet fails at exec. A node of another architecture wants
  `CHUG_IMAGE_PLATFORM`; nothing here reads the node to find out.
- **The read-back is containerd's, not the kubelet's.** It says the reference is
  there to be found; it says nothing about a pod starting, a probe passing, or a
  secret being mounted.
- **The base digests pin what the build started from, and only that.** Two
  builds of the same commit install the same dependency versions, because the
  lockfile decides them, but they are not bit-identical images and no step here
  claims they are.
- **The probes above ran against whatever database and issuer the env file
  named.** A green `/health/ready` on a desk says the process and its
  configuration agree; it says nothing about the rig's PostgreSQL or the rig's
  issuer.

## Reversing it

```sh
sudo k3s ctr --namespace k8s.io images rm chuggy.invalid/api:<tag>
```

Removing a tag the node is still running a pod from removes the reference and
not the layers, and the pod keeps running. Deleting the workload first is what
makes the removal mean anything. Nothing else on the node was created or
altered: no namespace, no configuration, no service.

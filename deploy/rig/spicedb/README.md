# The rig's SpiceDB

Who may address a project is a relationship in SpiceDB, not a row in the rig's
PostgreSQL. `deploy/rig/postgres/README.md` is the procedure for the database;
this is the procedure for the authority beside it. The schema every image asks
about is `src/adapters/spicedb/schema.zed`, written as under
[Write the SpiceDB schema](#write-the-spicedb-schema).

## Before migration 26

Link every project a person was granted on before
`src/roots/provisionProjectAccess.ts` wrote the link, then apply the migration
and roll out the images that declare it, which go out in one window
(`deploy/rig/postgres/README.md`, Migrate). From then the
API serves `POST /api/v1/projects`, and a project with neither a link nor a
row holds nothing: the first principal the site permits `CreateTenant` to ask
for its tenant is given the tenant, then creates that project and administers
it. Each project with no `tenant` relationship is linked once, with the
command below and SpiceDB's endpoint and key file exported as under
[Grant a project access](#grant-a-project-access). The command writes whatever
it is named, so a wrong tenant links some other project, holding its tenant,
and leaves this one unlinked; that link is revoked as under
[Reversing it](#reversing-it).

```sh
CHUG_PROVISION_TENANT="tenant" CHUG_PROVISION_PROJECT="project" \
  CHUG_PROVISION_RELATION=tenant CHUG_PROVISION_ACTION=grant \
  npm run provision:project-access
```

## Default authority holders

Who may grant each role, make an account, make a tenant or change any of them
is held as tuples beside the roles. A creation writes its own: a new tenant's,
and each new project's. So does the access plane's invitation of a person into
a tenant of their own, `POST /access/v1/site/workspaces`, for the tenant it
names; `GET` at the same path lists to whoever may make one every tenant an
`admins` tuple or its `site` link holds, with its administrators. Either making
of a tenant also writes its first administrator into its `personal_runners`,
which no role carries, so an administrator added later holds personal runners
only when given them. The site, and every tenant and project that existed
before, are given theirs by an operator, in this order. Until the site has an
administrator and its defaults, nobody holds `CreateAccount` or `CreateTenant`.
A site already holding an authority tuple is given nothing, so on a site whose
defaults predate `tenant_creators` its holders are added through the access
plane by whoever may change the site's authorities. A project already holding
one is given nothing likewise, so on a project whose defaults predate
`viewer_granters` its holders are added by whoever may change the project's
authorities. A tenant holds its `site` link and is given nothing either, so on
a tenant whose defaults predate `personal_runners_granters` nobody gives
personal runners, and on one whose defaults predate `unscoped_chat_granters`
nobody takes or gives back unscoped chat, until whoever may change the
tenant's authorities adds its holders. Unscoped chat itself needs no tuple: a
tenant's administrators and members hold it until `unscoped_chat_revoked`
names them.

Once given, the holders are a request's to change: the access plane adds and
removes a holder of each authority for a caller who may manage it. A project,
or the site, that every holder of every authority is removed from is given its
defaults again by the next run of the command below.

**Name the site's first administrator.** The site is asked for by
`CHUG_PROVISION_LEVEL=site`, which writes only the site's `admins` and is
refused beside a tenant, a project or any other relation:

```sh
export CHUG_PROVISION_SPICEDB_ENDPOINT="$spicedb_write_endpoint"
export CHUG_PROVISION_SPICEDB_KEY_FILE="$spicedb_key_file"
CHUG_API_OIDC_ISSUER="https://accounts.example.test" \
  CHUG_PROVISION_SUBJECT="the sub claim the provider issues" \
  CHUG_PROVISION_LEVEL=site CHUG_PROVISION_RELATION=admins \
  CHUG_PROVISION_ACTION=grant npm run provision:project-access
```

`CHUG_PROVISION_ACTION=revoke` takes it back.

**Give defaults to what exists.** `src/roots/provisionAccessDefaults.ts`
reads and writes SpiceDB and nothing else. It considers the site, and with
`CHUG_PROVISION_TENANT` that tenant and the projects linked to it, or without it
every tenant and project holding a tuple. Run it first without
`CHUG_PROVISION_APPLY`, which writes nothing, and read what it reports; then
with `CHUG_PROVISION_APPLY=1`, which writes and reports the same lines:

```sh
export CHUG_PROVISION_SPICEDB_ENDPOINT="$spicedb_write_endpoint"
export CHUG_PROVISION_SPICEDB_KEY_FILE="$spicedb_key_file"
npm run provision:access-defaults
CHUG_PROVISION_APPLY=1 npm run provision:access-defaults
```

One line an object, naming it and no person:

- `defaults` — it holds no authority tuple and is given its defaults, all of
  them in one request.
- `left` — it holds an authority tuple and is left exactly as it is. This is
  what a second run says of everything the first gave defaults, and it never
  puts back a holder a person has since removed.
- `skipped …: no administrator holds it` — a tenant with no `admins`, written
  nothing because a tuple there would hold it while nobody administers it.
  Grant it an administrator, then run again.
- `skipped …: no tenant link names its own tenant` — a project its tenant's
  administrators do not reach. Link it as under
  [Before migration 26](#before-migration-26), then run again.
- `skipped …: its name is no tenant's or project's this tree writes` — an object
  nothing here reads. It is left for the operator to remove or keep.

Two cases a run does not tell from an object never given defaults, and gives
them again: a project, or the site, from which every holder of every authority
was removed.

A listing of a namespace, or of a tenant's projects, longer than its bound in
pages fails the run before anything is written, and
`CHUG_PROVISION_LISTING_PAGES_MAX` raises the bound.

## Write the SpiceDB schema

`src/roots/provisionSpicedbSchema.ts` writes `src/adapters/spicedb/schema.zed`
into SpiceDB. Run it against the writing endpoint only, and one run at a time: its comparison and its write are not one transaction.

```sh
export CHUG_PROVISION_SPICEDB_ENDPOINT="$spicedb_write_endpoint"
export CHUG_PROVISION_SPICEDB_KEY_FILE="$spicedb_key_file"
npm run provision:spicedb-schema
CHUG_PROVISION_SCHEMA_FORCE=1 npm run provision:spicedb-schema
```

It compares the running schema with `schema.zed` first, and writes nothing
where they match. Without `CHUG_PROVISION_SCHEMA_FORCE=1` it writes only a
definition, relation, permission or caveat the running schema lacks, or a
comment, since the release before's pods still run and turn unready when a
member they ask about is removed or changed. Any other difference refuses the
whole write, so a release that adds one member and drops another writes nothing
until forced. `CHUG_PROVISION_SCHEMA_FORCE=1` admits changes as well as
removals:

- The release that drops a member needs it for that one run.
- A change makes running pods unready even when forced, so ship one as expand
  then contract: the new name first, the old one dropped a release later.
- A rollback's run sees the newer release's additions as removals and is
  refused; forcing it removes what the newer pods ask about.

It prints a line per difference it attempted or refused, naming its kind,
definition and member, then the outcome. It exits 0 when the schema was
written and is ready or was unchanged, 1 when a difference was refused, the
write failed, or readiness fails after it, and 2 when it could not run.

## Grant a project access

The API writes the tuples its own routes create — a new tenant's `admins` and
defaults and a created project's `tenant` and defaults — through the
endpoint `CHUG_API_SPICEDB_ENDPOINT` names. The access plane,
`src/roots/accessPlane.ts`, grants and removes a person's `admins` and
`members` on a tenant and `admins`, `developers`, `dispatchers` and `viewers`
on a project, gives and takes a person's `hosted_execution` and
`personal_runners`, takes and gives back their unscoped chat by writing and
removing their `unscoped_chat_revoked`, and adds and removes the holders of
each authority beside
them, each for a caller holding the kind that grants it. Redeeming an invite
link writes the tenant role and project roles the link carries, for whoever
presents its token signed in and whatever kind they hold, since its maker held
the kinds when they made it. Its invitation of a person into a tenant of their
own writes that tenant's first `admins` and its defaults, and, where asked, its
administrators among the site's `account_creators`, for a caller the site
permits `CreateTenant`. Every other grant is the operator's, through
`src/roots/provisionProjectAccess.ts`, which reaches SpiceDB and nothing else
and needs no database at all.

Supply the issuer and the subject the token carries; the command derives the
principal with the same function the API derives it from, so neither side has
an encoding to get wrong.

```sh
export CHUG_PROVISION_SPICEDB_ENDPOINT="$spicedb_write_endpoint"
export CHUG_PROVISION_SPICEDB_KEY_FILE="$spicedb_key_file"
export CHUG_API_OIDC_ISSUER="https://accounts.example.test"
export CHUG_PROVISION_SUBJECT="the sub claim the provider issues"
export CHUG_PROVISION_TENANT="tenant" CHUG_PROVISION_PROJECT="project"
export CHUG_PROVISION_RELATION="developers"
CHUG_PROVISION_ACTION=grant npm run provision:project-access
```

`CHUG_PROVISION_RELATION` names one relation, and the model is what turns it
into the permits a route asks for: `admins`, `developers`, `dispatchers`,
`viewers` and `agents` are the project's, and `admins`, `members`,
`hosted_execution`, `personal_runners` and `unscoped_chat_revoked` are the
tenant's. A grant with
`CHUG_PROVISION_PROJECT` absent is a tenant grant, and one whose relation is `tenant` names the tenant
the project inherits from rather than a person — the one arm that reads no
issuer or subject. A person's project grant writes that `tenant` link beside
it, so the tenant's administrators administer the project, as they do every
project the API creates.

A grant is a touch, so re-running it changes no answer and granting a second
relation adds to what the principal holds rather than replacing it. Narrowing
access is a revocation of the relation to be taken back.

**The project need not exist.** A tuple names an object rather than referencing
a row, so access written before the project is created starts answering when
the project does — which is what lets an operator write every member's access
before the release that reads it.

**Tuples hold a tenant.** The creation route gives a tenant only to a principal
that administers it once anything holds it: its row, a tuple on the tenant, or
a project whose `tenant` it is. A project granted to a person before the
command wrote the link holds nothing, and is linked under
[Before migration 26](#before-migration-26).

**The `chuggy-selector` subject holds grants nothing uses.** The API no
longer knows a selector principal, but what was written for one stays until it
is revoked: `developers` on each project created while the API named it, and
`hosted_execution` on each tenant an operator granted it. With the endpoint and
key file exported as above, each is revoked under [Reversing it](#reversing-it), naming
issuer `https://auth.chug.gy` and subject `chuggy-selector`; for tenant
`vteng` and one of its projects:

```sh
export CHUG_API_OIDC_ISSUER=https://auth.chug.gy CHUG_PROVISION_SUBJECT=chuggy-selector
CHUG_PROVISION_TENANT=vteng CHUG_PROVISION_PROJECT= \
  CHUG_PROVISION_RELATION=hosted_execution CHUG_PROVISION_ACTION=revoke \
  npm run provision:project-access
CHUG_PROVISION_TENANT=vteng CHUG_PROVISION_PROJECT=project \
  CHUG_PROVISION_RELATION=developers CHUG_PROVISION_ACTION=revoke \
  npm run provision:project-access
```

### Reversing it

```sh
CHUG_PROVISION_ACTION=revoke npm run provision:project-access
```

One relation, taken back. A revocation names the same tuple as the grant and
is idempotent: a tuple that was never there is not an error. Revoking a
person's project grant leaves the project's `tenant` link; a link written by
mistake is revoked on its own, once every person's grant on the project is
revoked, with `CHUG_PROVISION_TENANT` and `CHUG_PROVISION_PROJECT` naming the
project:

```sh
CHUG_PROVISION_RELATION=tenant CHUG_PROVISION_ACTION=revoke \
  npm run provision:project-access
```

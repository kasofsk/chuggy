# PostgreSQL schema invariants

The relations the PostgreSQL foundation owns, as the migrations that create
them. Version 1, the baseline, installs the current schema directly into an
empty database. Each version after it that the baseline replaced changes
nothing: it refuses a database whose ledger stopped before the last of them,
and a database whose ledger holds them all is already current. Ledgers from
before the first baseline are incompatible. Future migrations follow the
baseline in version order.

issue #180 requires 5 things of every
new mutable relation, so each one states them here rather than in a doc that
would drift from the DDL beside it.

`recovery_epoch` — the global, unpredictable, never-reused epoch a restore
advances before it permits any mutation. Owned by the control plane; the
ticket-service role may read it and may not write it, because a runtime that
could mint an epoch could unfence itself. It has no project key by design:
it is global authority, and a per-project counter restored from the past is
exactly what it exists to defeat. Identity is the epoch text, unique, so a
replayed establish is refused rather than absorbed. It is changed by
`establishRecoveryEpoch` alone, appending one row. Unfinished work after a
restore is found by comparing the current epoch to the one every live lease
and journal entry carries.

`tenant` — one row per tenant name, which is what makes a name first-come,
and the tenant's display name. Owned by the boundary owner, which
`create_project` runs as, and the control plane for insertion; the access
plane inserts a row naming its display name and changes that column alone. Its
key and identity are the tenant name, it is the parent `project` points at, a
row inserted naming no display name is given its name, and
`tenant_is_immutable` refuses every change but the display name's and the
delete of a tenant any project names, so `delete_unrun_tenant` is its only
deletion.
It has no unfinished work.

`project` — one authoritative lifecycle and ownership row per partition.
Owned by the control plane and `create_project` for insertion and by the
ticket-service role for the ownership columns, which is why the runtime is
granted UPDATE and not INSERT: provisioning is not a decision. Its composite key is
`(tenant, project)` and it is the parent every other relation here points
at; a project identity never begins `@`, which names a member's own partition
in the relations that hold one. Ownership is changed by `acquire`, `renew`, `release` and `fence`, each
locking this row; the head is changed only by the decision transaction, in
the same transaction as the entry it counts. Unfinished work is found by selecting
active projects whose lease has expired by database time. Its `name` is what
the creation that made it called it, written by `create_project`,
and absent where no creation named it, which reads as its
identity. It is deleted by
`delete_unrun_project` alone, with every relation keyed by it, under its row
lock and after moving it to `Deleting`, and only while it holds no journal
entry and no execution, session or action observation.

`project_vacancy` — one row per name a deleted project vacated, so a project
later made under it is not granted on before the authority's tuples left on the
object are erased. Owned by the boundary owner, and the API role reaches it
through `delete_unrun_project`, which inserts it, `project_vacated`, which
reads it, and `fill_project_vacancy`, which deletes it only while a project
stands under the name. Its key and identity are `(tenant, project)`, and it
points at no row, because it outlives the project and its tenant. Its
unfinished work is a row whose project stands, which the creator's next
request for that tenant and project finishes before it writes the grants.

`journal_entry` — the append-only decision log, partitioned by the composite
key it carries into its own primary key `(tenant, project, seq)`. The
ticket-service role is granted INSERT and SELECT and deliberately not UPDATE or
DELETE: a runtime that could rewrite history would make replay an opinion.
Its identity is that primary key, and `seq` is the project's head plus one,
so the identity and the concurrency control are the same value. It is
changed by the decision transaction and by nothing else, and
`journal_entry_is_an_event` refuses on insert a row that is not its sequence
and one ticket event. Unfinished work
does not exist for it — an entry is committed or it was rolled back — which
is the whole point of putting the head in the same transaction.

WHY THE FENCE COLUMNS RIDE ON THE ENTRY. An entry records the owner, fencing
epoch and recovery epoch that authorized it, so a takeover or a restore can
be audited from the log rather than reconstructed from process memory. They
are not read back during replay: the domain event is the entry text, and
these are the envelope 006 keeps outside the pure event.

THE DIGEST CHAIN IS STRUCTURAL AND ARRIVES NOW rather than when integrity
containment does, because 006 makes this the production format version one
and a chain added later is a migration over authoritative history.

`project.ingress_next` — the per-project ingress counter, a column on the
lifecycle row rather than a relation of its own because 006 has acceptance
lock that row and allocate the ordinal in the same statement, and two rows
would be two locks with an order to get wrong. Owned by the API role, which
is granted UPDATE on this column and no other: allocating an ordinal is not
a licence to move the head, the owner or the lifecycle. It is changed by
acceptance alone, whose conditional UPDATE also decides admission, so a
lifecycle transition committing first leaves the counter untouched.

`operation` — one accepted mutation, its authority, its idempotency scope
and its terminal state. Owned by the API role for insertion and, from the
decision transaction onward, by the project ticket writer for its outcome. Its
composite key is `(tenant, project)` and it points at
`project`; its identity is `(tenant, project, operation)` with the opaque
operation identity unique globally, because 006 mints those outside any
partition and a reused one would answer another project's poll. Its
idempotency key is `(tenant, project, authority_kind, key_digest)`, unique
and permanent, which is what makes a retry find its original rather than
create a second. It is changed by acceptance, by cancellation and by the
decision transaction, and a trigger refuses any later change at all to a row
already terminal. Unfinished work is found by selecting `Pending` operations
for a partition. `via_session`, and `via_token` with `via_token_name`, record
the session or the access token a command came through, never both and outside
the idempotency scope; the token columns point at nothing, so a deleted
token's operations keep its identity and name.

WHY NO ROLE MAY WRITE A SETTLEMENT, BY EITHER VERB, AND CANCELLATION IS A
FUNCTION. 006 lets the API insert authorized operations and decide none of
them, and allows one narrowly constrained transaction to move a
still-pending operation to cancelled. A grant on the column is not that
constraint, and the hole has two halves. `UPDATE operation SET state =
'Succeeded'` on a pending row satisfies every column-level grant a
cancellation needs, and the terminality trigger cannot refuse it because the
row it fires on is not yet terminal. A table-level `INSERT` is the same hole
spelled the other way: the settlement columns are columns like any other, no
CHECK refuses a row born `Succeeded`, and a `BEFORE UPDATE` trigger never
runs on an insert. So the API role holds no `UPDATE` on this relation at
all, its `INSERT` names the columns acceptance writes and not one more, and
cancellation is a `SECURITY DEFINER` function it is granted `EXECUTE` on — which also makes the transition, the settlement
columns and the inbox flag one call rather than three grants that only
together add up to a cancellation. A role-aware trigger would be the other
shape and it is broken in deployment: a service connects as a login role
that inherits `chuggy_api`, so `current_user` names the login role and the
check never fires.

WHY THE IDEMPOTENCY TOMBSTONE IS THIS ROW AND NOT A SECOND ONE. The scope,
the key digest and the payload digest belong to exactly one operation, and
standing rule 3 rejects the copy a second relation would keep. 006 compacts
a terminal operation's command body while the tombstone survives, which is a
change to this row rather than a row that outlives its parent — and
`command` is `NOT NULL` until the slice that compacts one makes it nullable,
because weakening a constraint for a caller that does not exist yet is
reaching forward into that slice.

`inbox_item` — the project's durable inbox, in the ordinal order acceptance
allocated. Owned by the API role for insertion and, through the cancellation
function alone, for making an item non-consumable, and by the ticket writer
role for the acknowledgement that does the same on the way out. Its composite key is `(tenant, project)`, its
identity is
`(tenant, project, ordinal)`, and its source key `(tenant, project,
operation)` is unique, which is the deduplication 006 requires before
ordinal allocation — every item I1 admits is an accepted operation's, and
a second source kind arrives with the slice that has one. It is changed by
acceptance, by cancellation and by the decision transaction. Unfinished work
is found by selecting
consumable items for a partition in ordinal order, which is also what
activation verifies the inbox with.

`project_readiness` — the discovery index over that inbox, and the only
thing fleet discovery reads. Owned by the API role, whose grant covers
`ready` and `generation`, and by the ticket-service role, whose grant covers
`ready` alone — so the separation the server holds is by column, and which
direction either role may move a column it holds is this adapter's. Its
composite key and identity are both `(tenant, project)`. It is changed by
acceptance, which raises readiness and advances the generation, and by an
idle owner clearing it. Unfinished work is found by selecting the ready rows
across the fleet.

WHY THE ROW IS NEVER DELETED AND THE GENERATION IS ONLY ADVANCED. Clearing
lowers a flag rather than removing the row, because a generation that
restarted at one would let an owner holding a stale one erase the wake-up
that reused it — the stale observation the generation exists to refuse. That
is a discipline every writer here keeps rather than a rule the server
applies, and the note beside `inboxGrants` says what the grant permits
instead.

`journal_entry.cause_operation` — the one durable cause an entry names, with
its uniqueness over the partition. 006 lets a cause authorize at most one
effective journal decision, and that constraint is what prevents a second
entry when a commit whose result the writer never learned is retried. Every
cause this tree admits yet is an accepted operation's, so the column names the
operation rather than a kind and an identity; the typed cause kind arrives
with the slice that has a second one.

`operation.outcome_code`, `operation.decided_seq`,
`operation.refused_head`, `operation.refused_lifecycle_generation` — what a
terminal operation says besides its state, and the columns the earlier
tranche deferred to the transaction that produces them. They are written by
the project ticket writer alone, in the decision transaction, and neither is a
duplicate of anything derivable: a client reads the sequence to read its own
write, and a writer resolving an ambiguous commit reads whichever of them
the recorded outcome carries. `decision_input.refusal` is the refusal a
machine-decided code was refused with, in the codec's spelling, and is present
exactly for those codes.

`ticket_projection` — the project-primary projection, one row per ticket,
carrying the sequence that produced it and the revision the ticket is at. Owned by the ticket-service role, which
is granted INSERT and UPDATE on the phase and the sequence and not on the
key. Its composite key is `(tenant, project)` and its identity is
`(tenant, project, ticket)`. It is changed by the decision transaction and
by nothing else, and it has no unfinished work of its own: it commits with
the entry that moved it, and it is rebuilt from the journal rather than
repaired.

WHY A PROJECTION AT ALL, WHEN STANDING RULE 3 REJECTS A STORED DUPLICATE.
Because the fact it duplicates is derivable only by replaying a project
partition into memory, and 006 requires normal reads to use PostgreSQL
rather than enter the in-memory actor. It is explicitly not a second
semantic authority: nothing decides from it, and a disagreement between it
and a replay is the projection being wrong.

`ticket_definition` — the material a released ticket's references name: the
image, the requirement per kind and stage, the blocks a briefing composes and
the finalization binding, resolved in the transaction that journals the release
or an update so every cycle runs the revision the latest of them pinned; and
the brief that revision was taken from, held to the digest its content
reference folds, because a Pending ticket's draft is revised in place and is
not what the ticket runs. Owned by the ticket-service role, which is granted
INSERT and SELECT, and UPDATE on the definition, its digest and the brief
because an update re-resolves them; the boundary owner reads it, the scheduler
reads it for the requirement each execution is created at, and the finalizer
reads the brief a landing is bound by. Neither of the last two reads the draft's
brief. The API reads the brief and the key and nothing else, so a ticket's page
shows the brief the ticket runs. Its `repository` is generated from the brief, and the
metrics plane reads that and the key, and not the brief. Its composite key is `(tenant, project)` and its identity is `(tenant, project,
ticket)`. It is written by the release and by each update, in the transaction
that journals it, so unfinished work does not exist for it.

WHY IT IS NOT A SECOND COPY OF THE REFERENCES. The references are in the entry
the release journalled and are read back from there; this relation holds only
what they name, which no row derives once the configuration revision behind it
moves.

`ticket_source` — one row per source a ticket has run at: the dispatch's
observation and each accepted work result's commit, keyed by the reference the
source folds to. Owned by the ticket-service role and the boundary owner, both
granted INSERT and SELECT and neither UPDATE, because a source a ticket has run
at is not edited; the scheduler reads it for the commit a pod is placed at, and
the API reads its columns. Its composite key is `(tenant, project)` and its
identity is `(tenant, project, ticket, source)`. It is changed by the dispatch
and by `submit_task_completion`, each under the project lock in the transaction
that journals the decision the source belongs to, so unfinished work does not
exist for it either. A ticket whose brief names no repository has a source and
no commit, which is what its wholeness CHECK admits.

WHY THE TICKET WRITER READS `operation` AT ALL. It decides one, so it reads the
command it carries and the state it is in; the read is table-wide because a
column-level SELECT makes every query name its columns and the row it may
not read is one this partition's own writer already holds the journal for.

WHY THE TICKET WRITER MAY WRITE A SETTLEMENT WHERE THE API MAY NOT. The API
accepts work and decides none, so a grant that let it settle an operation
would be a grant to decide one — which is why cancellation is a function.
The `ProjectTicketWriter` is the single writer: settling an operation is its own
authority rather than a boundary it would be crossing, and a domain refusal
settles one with no journal entry to pair the write against, so there is no
pairing a constraint could enforce.

WHY A TENURE CANNOT BE REINSTATED BY HAND. The ticket-service role needs UPDATE
on `owner`, `fencing_epoch` and `lease_expires_at` because any replica may
acquire a partition, and those columns are also what it takes
to write a fenced owner back into an active project (kasofsk/chuggy#115). A
grant cannot say which values a column may take, so the rule is the server's
own: the fencing epoch never moves backwards, and any update leaving a live
lease that is not the continuation of the live tenure already there must
advance it. Acquisition advances it, renewal continues one, release and
fencing leave none — so the adapter is unchanged and the composed statement
is refused.

`ReportFinalizationResult` IS NOT A COMMAND THE MAILBOX TAKES FROM A CALLER.
The public grammar keeps it out of a `Decide` the way it keeps `CreateTicket`
out, and `submit_finalization_result` writes its own envelope
naming the request, its generation and the epoch instead — so the command a
writer decides is one it derives from durable rows rather than one anybody
supplied. `public_ticket_command_is_valid` carries that public grammar under
its own name, and the validator of that name is now the wrapper around it
that both rules live in.

WHICH LOCKS THIS FILE'S BODIES TAKE. `submit_finalization_result` takes two —
the finalization request it is answering, then the project whose mailbox it
writes into — and `record_finalization_hold` takes the first of those alone,
all in the global order `src/interpreter/finalizer.ts` declares.

A QUESTION AND ITS ANSWERS ARE ONE ROSTER, AND THE SERVER HOLDS THEM TO IT.
`src/interpreter/projectCommand.ts` pairs each action kind with the answers it
admits, and `native_action_resolution_pairs_with_its_kind` refuses a row
offering the other kind's answer — which a CHECK cannot see, because the kind
is on the action and the answer is on a row of its own.

AN ANSWERED OPERATION IS TERMINAL WITH NO ENTRY BEHIND IT. An evaluation
approval's `Approve` and `Reject` name no domain command, so the input that
carried one settles
`Answered`: the state a decision input reaches without a decided sequence, and
the one public operation state that carries no sequence for a client to read.

`agent_session` — one agent session: what it is for, whose authorization it acts
under, what it may do and whether it still takes turns. Owned by the boundary
owner alone, which is what `open_agent_session`, `close_agent_session` and
`enqueue_session_turn` run as; no runtime role holds a privilege on it, because
a role that could open one could mint an authority to act as a principal. Its
composite key is `(tenant, project)` and its identity is `(tenant, project,
session)`, with the opaque session unique globally so a reused one cannot answer
another project's mailbox. It is changed by those three doors, by
`open_member_thread` and `close_member_thread`, by the
scheduler taking an attempt number, by the worker plane binding the runtime's
session id once, by `set_session_capabilities` reconfiguring one session's roster
and by `rename_member_thread` and `hide_member_thread` writing the member's own
name for a thread and their own way of putting it away, and by a chat host's
thread attempt reporting whether its thread is standing through
`report_session_standing`, which `close_agent_session` clears; a trigger refuses every
other change, which is what makes the transcript the row points at singular.
Every session is a `Thread`: migration 208 deleted every lead and inquiry with
the rows under it, and dropped `parent_session`, `auto_compact_window` and
`system_prompt_own`, which only they used.
`close_agent_session`, which abandons a session's queued
and claimed turns, no runtime role may execute.
A member holds any number of open threads up to `member_thread_limit`, which
is a count rather than an index: `open_member_thread` and `open_agent_session`
each take an advisory lock on the member before counting, and a thread the API
opens carries `open_key`, the key its client minted, unique per member, which
makes the open idempotent. `read_project_threads` takes its reader and lists
their open threads first, so a page holds every thread they count against.
Closing a thread is
`close_member_thread`'s, the API's door, which admits a thread alone and
performs that close. The objectives and the roster are the two columns a later
write may move — a project whose North Star changed must be able to tell the
next session that opens, and a thread's roster is reconfigured by the
provisioning identity rather than reopened — and everything that decides who the
session acts as stays frozen, its `scope` among it. A session is a project's or,
where `scope` is `Member`, its principal's own: a thread kept in the partition
`member_scope_project` names for them, which `project` refuses to hold since it
begins `@`, so the project key is `project_ref`, the partition for a project's
session and nothing for a member's, beside a key of the tenant's own. A
member's session draws no account and no cluster, holds `MemberRead` and
nothing else, which no project's session may hold, and is opened by
`open_unscoped_thread` alone under the same per-member lock, limit and key as
`open_member_thread`'s; `session_route` answers `Pool` for its partition and
`enqueue_session_turn` refuses it any other route, so only its owner's chat host
claims it. `read_member_threads` lists a member's own threads across the
tenant, wherever each is kept, as the project listing pages its own: their open
threads of their own partition first, which their limit bounds, then their
other open threads, then the most recent of the rest, cut at the page's bound
with no cursor beyond it. Unfinished work is found by selecting open
sessions with a queued turn and no live attempt, which is exactly what
`sessions_awaiting_placement` answers for the cluster and the chat host's
awaiting reads for theirs.

`thread_wake_cursor` — how far the wake pass has read the installation's change
log. It is a single row, keyed `singleton` and held to it by a CHECK, because
the pass is installation-wide like the log it reads. The wake pass reads it and
moves it forward through `advance_thread_wake_cursor`, which never moves it
back, past the rows a read covered whether or not any woke a thread. `horizon`
is how far a read may reach: no row at or below it can still commit.
`thread_wake_horizon` raises it without waiting, to the log's head when no
transaction holds `project_change` open for writing, or else to the head named
by the fence, `fence_sequence`, once every transaction in `fence_holders` has
ended; `thread_wake_candidates` reads no further than the horizon it is
given.

`session_attempt` — one physical run of a session, its lease, its bearer digest
and how it ended. It is a sibling of `execution_attempt` rather than a widening
of it: that relation's key and every function over it hang off `execution`,
whose pins are `NOT NULL` and whose uniqueness the proved capacity ledger rests
on, and a session has none of them. Owned by the boundary owner, which is what the
scheduler's boundaries and the worker plane's run as; its composite key is
`(tenant, project, session)` and its identity `(tenant, project, session,
attempt_number)`, with the attempt, the bearer and the bearer's digest each
unique globally. `holder_kind` names what holds a runner's attempt, `Pool`,
`ChatHost` or, on an attempt that has ended, `Personal`, which
`session_attempt_personal_is_finished` holds it to, and is NULL exactly where
`pool` is, the cluster's; `idle_secs` is the idle bound a chat host declared
for its own attempt. It is changed by opening, placing, ending, the two
reapers and the fences of the epoch and a chat host, and
`session_attempt_is_fenced` refuses a finished attempt any change but its
cleanup acknowledgement. Unfinished work is found by selecting live attempts
whose lease has expired by database time, whose epoch is not the current one,
or which have been idle longer than their own `idle_secs` where they have one
and the window the caller names otherwise.

`session_turn` — one exchange in a session's mailbox: what was asked, which
attempt is holding it, what came back and which store batches it produced.
Owned by the boundary owner; its composite key is `(tenant, project, session)`
and its identity `(tenant, project, session, ordinal)`, the ordinal allocated
from the session's own counter and the turn identity unique globally. It is
changed by enqueuing, by a claim, by an answer or a failure, by an ending
attempt returning it, by a close abandoning it, and by `stop_thread_turn`, the
API's door, abandoning the one turn a member stops; a partial unique index
admits one claimed turn per session, which is what makes the claim a lease
rather than a convention. Each turn is a `UserMessage`, a `Wake` or an
`OfferReply`, and carries the route it was admitted on, fixed at the enqueue. Unfinished work is found by selecting queued turns for a
session in ordinal order, which is what a claim takes the lowest of, and only
where that turn's route is the attempt's own; a queued `Pool` turn older than
the dwell the scheduler names is withdrawn by `withdraw_unserved_pool_turns`,
oldest first.

`session_store_batch` — one batch of one stream of a session's transcript,
pointing at bytes that live on the artifacts volume. Owned by the boundary
owner and written only through `record_session_store_batch`; its composite key
is `(tenant, project, session)` and its identity `(tenant, project, session,
stream, batch)`, batch numbers per stream contiguous from one. It is changed by
nothing: `session_store_batch_is_written_once` refuses both later verbs,
because a transcript that could be edited is not a memory, and only migration
208 set it aside, to delete the leads' batches. It has no unfinished
work — a batch is committed or it was rolled back — and it carries no path,
because a store object's path is a total function of the key above and a stored
one would be a duplicate of a derivable fact.

`project_creation_operation` — one accepted project creation, the authority it
was made under and whether it made the tenant; the tenant's creator is read
here, and at most one row per tenant says it made it. Owned by the boundary
owner, and the API role reaches it only through `create_project`. Its key and
identity are the operation, it is written by that door alone, and
`project_creation_operation_is_immutable` refuses every change and every
delete but of a project standing `Deleting`. It
has no unfinished work: a refusal writes no row, so a retry is decided again.

`project_creation_grant` — that an accepted creation's grants were written to
the authority, so a replay stops re-asserting them. Owned by the boundary
owner, and the API role reaches it through `create_project`, which reads it,
and `record_project_creation_grants`, which inserts it once. Its key and
identity are the operation, and `project_creation_grant_is_immutable` refuses
every change and every delete but of a project standing `Deleting`. Its unfinished work is an operation row with no row
here, which the creator's next request for that tenant and project finishes
under any identity.

`forge_installation` — one forge app installed on one account, the tenant that
claimed it and the audited authority of the claim. Owned by the boundary owner,
which is what `record_forge_installation` runs as and which is the only role
that may write; the API role is granted SELECT on the relation and EXECUTE on
that door, so a claim is made only through the outcome the door decides. Its
key and its identity are both `(tenant, forge, app, account)`: the API
records a claim only where a person proved they own the account, so each tenant
holds its own row and no tenant's claim excludes another's. It is changed by
that door alone, which moves a standing claim onto a new installation identity
when an app is removed and installed again, and
`forge_installation_keeps_its_claim` refuses
every change to the forge, the app, the account or the tenant, and the delete
of a claim whose tenant any project names, so a claim is released only with its
tenant, by `delete_unrun_tenant`.
It has no unfinished work: a claim is committed or it was rolled back, and a
repository whose owner carries no row has no credential rather than a partial
one.

`project_execution_placement` — where one project's work and evaluations run,
and who set it. Owned by the boundary owner, which is what
`set_project_execution_placement` runs as; the API role reaches it through that
door alone, and it and the scheduler read it. Its key and identity are
`(tenant, project)` and it points at `project`. It is changed by that door
alone, which answers `Unchanged` and keeps the setter where nothing moved; a
row backfilled for a project that ran before it names no setter. It has no
unfinished work: a project with no row runs where the deployment's default
sends it.

`execution_routing` — the routing the scheduler registers executions under, as
it last published it: the default per kind and each project's override. It is
a single row, keyed `singleton` and held to it by a CHECK, owned by the
scheduler, which writes it at boot, and read by the API, which answers a
project's placement from it. It has no unfinished work: the scheduler decides
from its own routing, so a row older than the process only misreports.

`member_thread_limit` — how many threads one member may hold open in one
project, and who set it. Owned by the boundary owner, which is what
`set_member_thread_limit` runs as; the API role writes it through that door
alone and reads it through `member_thread_limit`, the function of the same name,
which answers the default for a member with no row. Its key and identity are
`(tenant, project, principal)` and it points at `project`. It is changed by that
door alone, which answers `Unchanged` where nothing moved. It has no unfinished
work: a limit lowered below what a member holds closes nothing, and refuses
their next open until they are under it.

`project_session_placement` — where one project's threads run, and who set
it. Owned by the boundary owner, which is what `set_project_session_placement`
runs as; the API role writes it through that door alone, and every reader
reaches it through `session_route`. Its key and identity are
`(tenant, project)` and it points at `project`. It is changed by that door
alone, which answers `Unchanged` and keeps the setter where nothing moved; a
row backfilled for a project that ran before it names no setter. It has no
unfinished work: a project with no row runs where the published routing's
default sends it.

`session_routing` — the session routing the scheduler last published: the
thread's default and each project's override. It is a single row, keyed
`singleton` and held to it by a CHECK, written by the scheduler at boot and
read through `session_route`, which resolves a thread against it and
`project_session_placement` and answers in cluster where no row was ever
published. It has no unfinished work: the resolution is read when a turn is
admitted and stamped on it, so a newer publish moves what is admitted after
it.

`service_lease` — which copy of the scheduler, and which of the finalizer, may
act, and until when in database time. The scheduler and the finalizer each
read and insert it and update its holder and expiry, and a row-level policy
holds each to the row its service names. Its key and identity are `service`,
and it points at no row. It is changed by `postgresServiceLease` alone: a
holder takes a free or lapsed row or extends its own, and gives it back by
ending its expiry now. It has no unfinished work: a lease nobody renews
lapses, and the next copy to ask takes it. It is no ticket's, and the wipe
keeps it.

`personal_runner` — one of a member's own runners in one tenant: its principal,
the issuer client it is removed by, what it declares it can run, when it
registered, last polled and last polled as one that could take an execution,
the runner package and version its newest poll named, whether that poll's
release names among its capabilities exactly the agents it takes, and the
credentials that poll named, per agent, which a poll naming none clears and
its claims and the scheduler's resume of a job a usage limit stopped read.
Written by the API
role, which registers and removes it whole, and by the pool plane, which
stamps its polls and what they name; the pool plane, the scheduler and the
boundary owner read it. Its key and identity are `(tenant, owner, client_id)`,
so a member holds as many in a tenant as the API's bound admits, and it names
no project; it points at `tenant`, and its principal and client id are each
unique. Its runners claim and hold no session. It is changed by a
registration, by a poll's stamps and by its removal, which fences, in the same
transaction, every live execution attempt it claimed and nothing another
runner of its owner's holds. It has no unfinished work: a registration is
committed or it was rolled back.

`personal_runner_project` — a project a member's personal runners may serve.
Written by the API role alone, for the runners' owner; the pool plane, the
scheduler and the boundary owner read it. Its key and identity are `(tenant,
owner, project)`, and it points at `project` through the same `tenant`, so a
runner serves only its own tenant's projects. Its `priority`, `High`, `Normal`
or `Low`, orders a personal runner's claim among the projects, and the pool
plane reads it. It is changed by its owner adding and removing a project and
writing its priority, which the API does only while they hold a runner, and
the API deletes it with their last runner. It has no unfinished work: an owner
with no row has runners that serve nothing.

`personal_runner_registration_token` — a single-use token a member mints to
register their runner or their chat host in a tenant: its digest, the minter,
its expiry and its `kind`, `Runner` or `ChatHost`, which is what redeeming it
registers. Written and read by the API role alone. Its identity is the digest, and it
points at `tenant`. It is changed by a mint, which first deletes the minter's
expired tokens and is refused past a bound on their live ones, and by a
redemption, which marks it redeemed once and unmarks it where the registration
it paid for was lost. It has no unfinished work: an unredeemed token expires,
and the minter's next mint removes it.

`access_token` — a token a member makes to reach one project through the API:
its name, its access, `Read` or `Write`, its maker, the digest of its secret,
when it was made and expires, and the newest recovery epoch at its making.
Written and read by the API role alone; the boundary owner reads and deletes
it only in the project's deletion. Its identity is the project and a drawn
token, its name is its maker's once in the project, and its digest is unique.
It points at `project` and `recovery_epoch`. It is changed by a mint, which
counts and inserts under one lock and is refused past a bound on the maker's
tokens and on the project's, and by a delete, its maker's or an
administrator's; nothing updates it in place. It has no unfinished work: an
expired token stays listed until it is deleted, and the project's deletion
empties it.

`chat_host` — a member's chat host in one tenant: its principal, the issuer
client it is removed by, when it registered and last polled, the runner
package and version its newest poll named, and the credentials that poll
named, per agent, which a poll naming none clears and its session claims read.
Written by the API role, which
registers and removes it whole, and by the pool plane, which stamps its polls
and what they name; the pool plane and the boundary owner read it. Its key and
identity are `(tenant, owner)`, so a member holds one in a tenant, and it names
no project; it points at `tenant`, and its principal and client id are each
unique. It is changed by a registration, which replaces the row and fences, in
the same transaction, every live attempt the replaced one held, by a poll's
stamps, and by its removal, which fences what it held. It has no unfinished
work: a registration is committed or it was rolled back.

`repository_action` — the actions each bound repository's newest imported head
declares, each with its name and the commit it was read at. Owned by the
boundary owner, which is what `import_repository_actions` runs as; the
configuration importer reaches it through that door alone, and the API role
reads it. Its key and identity are `(tenant, project, action)`, the action
compared as written, so a project holds an identity once whichever of its
repositories declares it, and it points at `project_repository`. It is changed
by that door alone, which replaces one repository's rows whole under an
advisory lock on the project, refuses a set naming an identity another live
repository of the project holds, and lets a repository take an identity only a
retired binding still holds. It has no unfinished work: an import
replaced the set or changed nothing, and a repository whose head is not
imported yet declares what its last imported head did.

`action_observation` — what each declared action was reported to have done at
a commit, a row to a report, in the order the reports were weighed. Owned by
the boundary owner, which is what `record_action_observation` runs as; the API
role writes it through that door alone, and reads what was reported and not
who reported it, which its column grant leaves out. Its key and identity are
`(tenant, project, action, ordinal)`, the ordinal counting an action's rows
from one, and `action_observation_newest_success` indexes an action's
successes alone, so its newest is read without passing the failures after it.
It points at `project` and not at `repository_action`, whose rows an import
removes and inserts. It is changed by that door alone, which takes an advisory
lock on the action, records nothing for an action no repository the project
still binds declares, and nothing for a report repeating the commit and outcome
of the action's newest row; a row once written is neither changed nor removed,
which `action_observation_is_written_once` refuses. It has no unfinished work:
a report is a row or it is nothing, and no later step completes one.

`repository_configuration_import` — the configuration import of each binding
that finished last: when it was recorded, the commit it was read at where one
was, and how it came out. Owned by the boundary owner, which is what
`record_repository_configuration_import` runs as; the API role and the
configuration importer write it through that door alone, and the API role
reads it. Its key and identity are `(tenant, project, repository)`, one row a
binding, and it points at `project_repository`. It is changed by that door
alone, which every writer calls once an import has come out, so each attempt
replaces the row unless the one kept was recorded later. It has no unfinished
work: an attempt is kept once it has come out, and one that raised first keeps
nothing.

`invite_link` — a tenant's invite links and the site's workspace links, a row
to a link, each keeping the digest of its token and never the token. The
access plane's role holds what its routes need on it and nothing else in the
schema: it inserts and deletes rows, and updates only `used_by`, `used_at`,
`revoked_at` and `workspace`. `delete_unrun_project` deletes every link naming
its project, and `delete_unrun_tenant` a tenant's links and the workspace link
that made it. Its key is `link`, a text the insert draws, and
`tenant` points at no row, because a tenant the plane makes has none until its
first project. A workspace link names no tenant, role or projects, and keeps
whether its workspace's administrators may make accounts and its maker's note;
`invite_link_is_one_kind` holds each row to one kind. The workspace its use
made is `workspace`, never `tenant`, written by the spend and cleared by a
give-back, and `invite_link_workspace_once` holds a name to one used link. A
role is kept as the contract spells it and no constraint names the roster. No
state is stored: a link is used, revoked or expired as those three columns and
the database's own clock say, in the statement that asks. A spend and a
revocation are each one conditional update on an open link, and a used link is
read again only for the subject that used it, whatever the clock says; a mint
takes an advisory lock on the tenant, or for a workspace link on the site,
drops that set's ended links past the most recently ended it keeps, and counts
its open ones before it inserts. A link is not a ticket, and the wipe keeps it.

`policy_agreement` — who agreed to which version of the deployment's policies,
a row to a person's agreement to one version as its text was pinned. The
agreement plane's role reads it and inserts every column but `agreed_at`, which
is `now()` by its default, and holds no UPDATE, DELETE or TRUNCATE on it, so
the process that writes the record cannot alter or remove it. Its key and
identity are `(principal, policy, version, digest)`, and it points at no row:
a row copies the url and digest it was agreed under rather than naming the
configuration, which lives in the deployment's environment. It is changed by
an insert alone, which skips a key already held, so the first row stands with
its time and evidence. It has no unfinished work: a request's rows are one
statement. It is a person's record, not a ticket's, and the wipe keeps it.

`agent_account_usage` — the latest reading of each window of each credential
of an agent account: how much of the window was used, when it reopens, when it
was observed, and the attempt whose run reported it. Owned by the boundary
owner, which is what `record_worker_run_usage` runs as; the worker plane writes
it through that door alone. The API reads one person's rows through
`agent_account_standing`, which answers each window's newest reading across the
account's credentials, and `agent_account_credential_standing`, which answers
each credential's own by its name, and the metrics plane reads the principal
and agent of every row and nothing else. Its key and identity are
`(principal, agent, credential, usage_window)`, the principal being the account
an attempt spent as `execution_attempt_agent_account` derives it from the
attempt's own claim, the agent the one its invocation names, and the credential
the one the run named, or its agent's default name where it named none, so a
window appears once per credential. It departs from #180's composite project
key because one login serves every workspace its owner works in: a key carrying
a tenant and a project would hold one account's readings apart, as
`capacity_account` and `recovery_epoch` are keyed by what they are rather than
by a project. It points at the attempt its reading came from. It is written by
that door alone, in the transaction that stores the run's totals or finds them
already stored, and a reading replaces the one kept of its credential only where
it was observed later. The credentials kept of one account's agent, across this
relation and `agent_account_limit`, are bounded by
`agentAccountCredentialsKeptMaxAt163`: one arriving at the bound drops every row
of the credential observed least recently, through
`agent_account_credential_kept`. The API drops one person's rows of one
credential through `retire_agent_account_credential`, under the same lock,
refused while a live runner of theirs names it, and the credential is kept
again where a run reports it after. It has no unfinished work: a reading is kept
with its totals or not at all, and the latest of each window is the row itself.

`agent_account_limit` — the latest hard limit a provider stopped each credential
of an agent account at: the window and the instant it reopens where the run
named them, when the plane received it, and the attempt it stopped. Owned by the
boundary owner, which is what `record_worker_run_limit` runs as; the worker
plane writes it through that door alone. The API reads one person's newest
limit across the account's credentials through `agent_account_standing`, and
which credentials hold one through `agent_account_credential_standing`, and
the metrics plane reads the principal and agent of every row and nothing else.
Its key and identity are `(principal, agent, credential)`, derived as
`agent_account_usage`'s are and bounded with it, and it departs from #180's
composite project key for the same reason. It points at the attempt it stopped.
It is written by that door alone, in the transaction that withdraws that attempt
`RunRateLimited`, and a limit replaces the one kept of its credential unless
that one was received later; it is dropped with its credential's readings
through `retire_agent_account_credential`. It has no unfinished work: the limit
is kept with its attempt's ending or not at all.

`agent_account_setting` — what a person set of how an agent account of theirs
pauses: the threshold of each window, as a whole percentage, and whether their
threads pause with it. The API writes one person's row whole through `write_agent_account_setting`, and no
runtime role reads it: `agent_account_settings` answers it with the defaults
where it holds no row, and `agent_account_pause`, which the pool plane, the API
and the metrics plane may call, reads it through that, as
`agent_account_standing` does for the API: `agent_account_named_pause` of the
credentials the account's live runners name of the agent, and paused while any
credential is where they name none;
`agent_account_credential_standing` answers the API each credential's own
pause, `agent_account_named_pause` of its one name.
`agent_account_named_pause`, which the pool plane and the API may call, answers
`agent_account_pause`'s columns for the credentials a runner or a chat host
named:
paused only while every one of them is, until the earliest of those ends, a
name that never reported being free. A credential in
`agent_account_credential_off` is paused by `off` alone, whatever its readings
and limit say, until `agentAccountCredentialOffSecsAt191` past each read, so it
never ends by itself and ranks after every real end; where no live runner names
a credential of the agent, an off credential pauses it by its own readings and
limit alone. A pause held by `off` alone also holds a thread, whatever the
setting says. `agent_account_named_credential_pauses`
answers the pool plane each of them that is paused, and until when.
`ticket_rate_limit_resumable` asks for the scheduler, and `ticket_usage_resume`
for the API, `agent_account_pause` of the agent a limited task spent, and
`agent_account_named_pause` of the credentials each runner of that account
names, so the task is free where either would let that runner's claim through.
`agent_account_session_paused`, which no role may call, answers the chat
host's session claims whether a session waits on its account:
`agent_account_named_pause` of the Claude credentials the caller's runner named,
and `agent_account_pause` where it named none.
Its key and identity are `(principal, agent)`, and it departs from #180's
composite project key as `agent_account_usage` does. It points at nothing. It
is changed by that door alone. It has no unfinished work: a pause is derived
from it at each claim, each scheduler pass and each read, so a changed row is
the answer at the next.

`agent_account_credential_off` — each credential of an agent account its owner
turned off by name, so every runner of theirs is held off it. Owned by the
boundary owner, the only role granted it, which
`turn_off_agent_account_credential` and `turn_on_agent_account_credential` run
as; the API turns one person's credential off and on through those doors alone,
under the lock `agent_account_credential_kept` takes, and reads it only through
the pause functions and `agent_account_credential_standing`, which lists every
off name among the person's credentials. Its key and identity are
`(principal, agent, credential)`, held to `agent_account_usage`'s account key
and name pattern, and it departs from #180's composite project key as that
relation does. It points at nothing: a name needs no reading or limit to be
turned off, and `retire_agent_account_credential` leaves its row. The names
off of one account's agent are bounded by `agentAccountCredentialsOffMaxAt191`,
apart from the credentials `agentAccountCredentialsKeptMaxAt163` bounds, so no
reading evicts one. It has no unfinished work: a credential is off or it is
not, and the pause is derived from it at each read.

`agent_account_press` — a person's latest press to try an agent account again
after a provider refused it, and when the claim it let through spent it. The API
records one person's press through `press_agent_account`, which writes it only
while a limit is among the reasons the agent is paused and moves an earlier one
to now; the pool plane reads whether one is spent and spends
it, in the statement of the claim it lets through, by an update conditional on
its being unspent, so two claims cannot spend one. Its key and identity are
`(principal, agent)`, as `agent_account_setting`'s are. It points at nothing. A
press lets a claim through only a limit received before it. It has no
unfinished work: a press is spent or it is not.

`owned_theme` — a theme document one person made for the console. Owned by the
boundary owner, which its doors run as; the API reads one person's through
`owned_themes` and writes them through `create_owned_theme`,
`write_owned_theme` and `delete_owned_theme` alone, and no other role reaches
it. Its key and identity are `theme`, a number never given twice, and
`(principal, theme)` is unique so a choice can point at a person's own; it
departs from #180's composite project key as `agent_account_setting` does,
because a person's appearance follows them into every workspace. It points at
nothing. A creation locks the person's principal and is refused at the bound
the API hands it. It has no unfinished work.

`theme_choice` — the one theme a person chose for every console they sign in
to: a built-in by its id or a theme of their own, never both. Owned by the
boundary owner; the API reads it through `read_theme_choice` and writes or
clears it through `write_theme_choice` alone, which refuses a theme of
another person's. Its key and identity are `principal`, and it points at
`owned_theme` by `(principal, owned)`, so deleting the theme deletes the choice
and the person reads none. It has no unfinished work.

`project_theme` — one project's default theme, the document itself rather than
a reference to a person's, and who set it. Owned by the boundary owner, which
is what `set_project_theme` runs as; the API role writes it through that door
alone and reads it. Its key and identity are `(tenant, project)` and it points
at `project`, cascading from it, so `delete_unrun_project` takes it with the
project row. It is changed by that door alone, which answers `Unchanged` where
nothing moved; a row naming no document is a project that cleared it. It has
no unfinished work.

`project_theme_override` — the theme one person chose for one project: a
built-in by its id or a theme of their own, never both. Owned by the boundary
owner; the API reads it through `read_project_theme_override` and writes or
clears it through `write_project_theme_override` alone, which refuses a theme
of another person's. Its key and identity are `(tenant, project, principal)`;
it points at `project`, cascading from it as `project_theme` does, and at
`owned_theme` by `(principal, owned)`, so deleting the theme deletes the
override and the person reads none. It has no unfinished work.

`project_image` — the artifact one project names in one role, its icon or its
banner, by identity, and who named it. Owned by the boundary owner, which is
what `set_project_image` runs as; the API role writes it through that door
alone and reads it, for the project and for each project the inventory lists.
Its key and identity are `(tenant, project, role)` and it points at `project`,
cascading from it as `project_theme` does. It is changed by that door alone,
which answers `Unchanged` where nothing moved; a row naming no artifact is a
role that was cleared. It has no unfinished work.

`epic` — a project's epic as it stands: its number, its revision and its
content. Owned by the boundary owner, which `save_epic` runs as and which is the
only role that may write it; the API role is granted SELECT and EXECUTE on that
door. Its composite key is `(tenant, project, number)` and it points
at `project`; numbers run from 1 without a gap because a creation takes the
project row's lock and allocates `max(number) + 1`, so no counter is kept. It
is changed by `save_epic`, `create_draft_in_epic` and `delete_draft` alone, in
the transaction that appends that revision's `epic_change`. It has no unfinished work: a save is committed or it
was rolled back.

`epic_ticket` — the members of an epic, as it stands. Owned by the boundary
owner and read by the API. Its identity is `(tenant, project, epic, ticket)` and it points at
`epic`; it points at no ticket, because a ticket lives in the journal and the
decision that saves an epic has already refused a member the project did not
hold. `save_epic` replaces it whole with the epic's revision,
`create_draft_in_epic` adds the draft it creates and `delete_draft` removes the
draft it deletes, and `epic_ticket_by_ticket` serves the read of a ticket's
epics. It has no
unfinished work.

`epic_change` — every revision an epic has had, with the whole content it
saved, which is what history is read from. Owned by the boundary owner, granted
INSERT and SELECT, read by the API, and `epic_change_is_immutable` refuses every change and
every delete but of a project standing `Deleting`. Its identity is `(tenant, project, epic, revision)` and it points at
`project`. Its newest row per epic is the content `epic` holds, which is why a
save writes both in one transaction. It has no unfinished work.

`ticket_take` — every take and return of a released ticket: who acted, under
which authority, and when. Owned by the boundary owner, which `take_ticket` runs
as and which is granted INSERT and SELECT; the API and the scheduler are granted
SELECT, and `ticket_take_is_immutable` refuses every change and every delete but
of a project standing `Deleting`. Its identity is `(tenant, project, ticket,
number)` and it points at `project`; numbers run from 1 per ticket without a gap
because the door takes the project row's lock and allocates `max(number) + 1`.
The taker is its newest row where that row is a take, and `ticket_taker` and
`ticket_owner` derive it and the owner from it, so neither is stored. It is
changed by `take_ticket` alone. It has no unfinished work: a take is committed
or it was rolled back.

`evaluation_stack` — the stack one ticket's work cycle was first evaluated over:
the tip of its reference, and the commit and tree of the stack. Owned by the
migration owner and granted SELECT and INSERT to the finalizer, which writes it
before the cycle's first evaluation spawns, and SELECT to the ticket service, with
`evaluation_stack_is_immutable` refusing every change and delete of every role.
Its identity is `(tenant, project, ticket, work_cycle)` and it points at
`project`. A cycle with no row was evaluated unstacked. Whether a stack still
stands is derived from the landings since its tip and the tickets still
beneath it, and stored nowhere. It has no unfinished work.

`evaluation_stack_beneath` — the tickets beneath one stack, bottom first by
depth, each with the accepted commit it must land. Granted and refused as
`evaluation_stack` is. Its identity is `(tenant, project, ticket, work_cycle,
depth)`, a ticket is beneath a stack once, and it points at `evaluation_stack`.
It has no unfinished work.

`evaluation_stack_removal` — that a stack's commit was taken down from the
reference it was published on, once, or that the reference of a cycle decided
unstacked as `Unpublished` was. Granted and refused as `evaluation_stack` is, to
the finalizer alone. Its identity is that of the cycle it names, which holds a
stack or a decision. It has no unfinished work.

`evaluation_stack_none` — that the finalizer decided a work cycle is evaluated
unstacked, and why. Granted and refused as `evaluation_stack` is, and a cycle is
left this or a stack, never both. The API reads it and the stack only through
`read_ticket_evaluation_stacks`, which runs as the boundary owner. Its identity
is `(tenant, project, ticket, work_cycle)` and it points at `project`. It has no unfinished work.

`evaluation_stack_dead` — that a stack stopped standing under an evaluation
that was running over it, and the journal position it was found at. Written
only by `submit_stack_invalidation`, in the transaction that files the
invalidation, and never changed. The finalizer and the ticket service read it,
the second to take a failing verdict of that cycle as no rework. Its identity is
that of the stack it points at. It has no unfinished work.

`execution_verdict_carry` — that an evaluation was settled on the passing
verdict an earlier execution of its ticket earned rather than run, and which.
Written by the scheduler in the transaction that settles it, and
`execution_verdict_carry_is_immutable` refuses every change and delete of every
role. The API reads it, to name the source on an execution's read. Its
identity is the execution it settled, and it points at that execution and at
the one it carried from. Whether a stack beneath that verdict landed is
read through `ticket_cycle_beneath_landed`, which calls the same
`evaluation_stack_landings` the finalizer does. It has no unfinished work.

## The baseline

`migrations/001-baseline.ts` is the schema as `pg_dump -s` states it, not the
statements of the chain it replaced. It is made from an empty database built
the way a deployment builds one — `deploy/rig/postgres/postgres-roles.sql` as a
superuser, then migrate as `chuggy_owner` — dumped, restored and dumped again.
Version 1 is that second dump's statements, less the dump's session `SET`
lines, the ledger table the runner makes itself, and `OWNER TO` the migrating
identity; ownership the chain assigned by name stays. Around them come the
group roles first, the seed rows the chain inserted, and last the
transaction-local setting the replaced versions read. The chain itself is at
the commit `001-baseline.ts` names.

A baseline is proved against that chain, outside the suites, with the
`pg_dump` of the server's own major version:

- a database migrated by the new list and one migrated by the chain, both the
  deployment's way and the suites' way, dump byte-equal after one round trip,
  and their catalogs agree read directly. Before the round trip they differ only
  in the parentheses of some CHECK constraints, which a restore flattens;
- roles, memberships, database settings, sequences, the ledger and every row
  are equal, but for the installation's random identity and the timestamps;
- a database at the last replaced version is reported current, with its schema,
  rows and ledger as they were;
- a ledger stopped at the first replaced version, at the last but one or
  between is refused with nothing changed, and the remedy its message names
  then works;
- each comparison is first shown failing on an altered copy.

What the suites hold of it afterwards: `test/postgres/migration.test.ts` the
refusal and the current ledger, and `test/postgres/baselineFigures.test.ts`
each bound and roster `migrations/figures.ts` names that the literal text still
states.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import {
  apiRole,
  configurationImporterRole,
  finalizerRole,
  projectThreadsReadFunction,
  schedulerRole,
  selectorServiceRole,
  sessionCloseFunction,
  sessionStoreBatchesReadFunction,
  sessionStoreStreamListFunction,
  ticketServiceRole,
  threadCloseFunction,
  threadHideFunction,
  threadRenameFunction,
  threadMessageEnqueueFunction,
  threadLimitFunction,
  threadLimitSetFunction,
  threadOpenFunction,
  threadStandingReadFunction,
  threadWakeCandidatesFunction,
  threadWakeCursorAdvanceFunction,
  threadWakeFunction,
  threadWakeHorizonFunction,
  workerPlaneRole,
} from "../../src/adapters/postgres/schema.ts";
import {
  postgresSessionStoreRows,
  sessionStoreStreamRows,
} from "../../src/adapters/postgres/sessionStoreReads.ts";
import { sessionChangeResourceSchema } from "../../src/contract/events.ts";
import {
  threadNorthStarHeading,
  threadStandingHeading,
  threadTurnRecordedLastLine,
} from "../../src/contract/threadSeeding.ts";
import {
  agentSessionPromptCharsMax,
  sessionStorePageBatchesMax,
  sessionStoreStreamsAnswered,
  threadBacklogMax,
  threadTitleCharsMax,
  threadTurnsAnsweredMax,
  threadsAnsweredMax,
  threadsOpenMax,
  threadsOpenDefault,
  threadWakesPerPassMax,
} from "../../src/contract/http.ts";
import {
  asConfigurationRevisionId,
  type ConfigurationRevisionId,
} from "../../src/interpreter/authoring.ts";
import {
  asSessionId,
  asSessionStoreStream,
  asSessionTurnId,
  type SessionId,
} from "../../src/interpreter/agentSession.ts";
import type { TicketId } from "../../src/domain/ids.ts";
import {
  asAuthorityKind,
  asAuthoritySubject,
} from "../../src/interpreter/operationInbox.ts";
import { asPrincipal } from "../../src/interpreter/principal.ts";
import { memberAuthorities } from "../../src/interpreter/projectAccess.ts";
import type { Partition } from "../../src/interpreter/projectStore.ts";
import {
  allThreadStandings,
  allThreadTicketWakeReasons,
  threadCapabilitiesDefault,
  threadStanding,
  threadSystemPromptCharsMax,
  threadTurnInput,
  threadWakeDocument,
  threadWakeText,
  type ThreadWakeReason,
} from "../../src/interpreter/thread.ts";
import { threadEntry } from "../../src/interpreter/threadRead.ts";
import { plainAuthoring } from "../actor/harness.ts";
import {
  postgresHarnessBrief,
  postgresHarnessConfiguration,
  postgresHarnessDenial,
} from "./harness.ts";
import { sessionRigProvision } from "./sessionHarness.ts";
import {
  threadRigKey,
  threadRigLimit,
  threadRigMember,
  threadRigOpen,
  threadRigProject,
  threadRigPrompt,
  threadRigRevoke,
  threadRigSlot,
  threadRigThread,
  threadRigTicketPhase,
  threadRigTurnId,
  type ThreadRig,
  type ThreadRigMember,
} from "./threadHarness.ts";

const onlooker = asPrincipal("onlooker");

let rig: ThreadRig;

before(async () => {
  rig = await threadRigOpen();
});

after(async () => {
  await rig.close();
});

function project(label: string): Promise<Partition> {
  return threadRigProject(rig, label);
}

async function threadConfiguration(
  partition: Partition,
): Promise<ConfigurationRevisionId> {
  const revision = asConfigurationRevisionId(
    `config-thread-${partition.project}`,
  );
  const created = await rig.sessions.harness.authoring.createConfiguration({
    partition,
    authority: {
      kind: asAuthorityKind("System"),
      subject: asAuthoritySubject("thread durable suite"),
    },
    revision,
    canonical: postgresHarnessConfiguration,
  });
  if (created.created !== "Created")
    throw new Error(
      `thread durable: configuration answered ${created.created}`,
    );
  return revision;
}

async function threadDraft(
  partition: Partition,
  revision: ConfigurationRevisionId,
  member: ThreadRigMember,
  origin: SessionId | undefined,
): Promise<TicketId> {
  const { authoring } = rig.sessions.harness;
  const initialized = await authoring.initializeDraft(partition, revision, 100);
  if (initialized === undefined || initialized === "PolicyUnavailable")
    throw new Error("thread durable: the draft was not initialized");
  const created = await authoring.createDraft({
    partition,
    authority: member.authority,
    configurationRevision: revision,
    configurationDigest: initialized.configuration.digest,
    expectedProjectSequence: initialized.projectSequence,
    authoring: plainAuthoring,
    brief: postgresHarnessBrief,
    ...(origin === undefined ? {} : { originSession: origin }),
  });
  if (created.created !== "Created")
    throw new Error(`thread durable: the draft answered ${created.created}`);
  return created.draft.ticket;
}

const everyRuntimeRole = [
  apiRole,
  selectorServiceRole,
  schedulerRole,
  workerPlaneRole,
  ticketServiceRole,
  finalizerRole,
  configurationImporterRole,
];

async function onlyTheseRolesMay(
  granted: readonly string[],
  what: string,
  statement: string,
): Promise<void> {
  for (const role of everyRuntimeRole) {
    const refusal = await rig.sessions.harness.attemptAs(role, statement);
    if (granted.includes(role)) continue;
    assert.match(
      refusal ?? "",
      postgresHarnessDenial(what),
      `${role} may reach ${what}, and the narrowing is the whole control`,
    );
  }
}

async function waitForABlockedStatement(): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const rows = await rig.sessions.harness.query(
      `SELECT count(*)::text AS waiting FROM pg_stat_activity
        WHERE wait_event_type='Lock' AND state='active'`,
    );
    if (Number(rows[0]?.["waiting"]) > 0) return;
    await new Promise((resume) => setTimeout(resume, 25));
  }
  throw new Error("thread durable: nothing ever blocked on the thread index");
}

test("a thread opens once per key and answers the session that key already has", async () => {
  const partition = await project("open");
  const one = threadRigMember(rig, partition, "one");
  const two = threadRigMember(rig, partition, "two");
  const key = threadRigKey();

  const first = await threadRigThread(rig, partition, one, "Opened", key);
  const again = await threadRigThread(rig, partition, one, "AlreadyOpen", key);
  assert.equal(again.session, first.session);
  assert.equal(first.principal, one.principal);
  assert.equal(first.state, "Open");
  assert.equal(first.turns, 0);

  const sibling = await threadRigThread(rig, partition, one);
  assert.notEqual(sibling.session, first.session);
  const other = await threadRigThread(rig, partition, two, "Opened", key);
  assert.notEqual(other.session, first.session);
});

test("a key answers its thread once it is closed, rather than opening another", async () => {
  const partition = await project("keyclosed");
  const member = threadRigMember(rig, partition, "keyclosed");
  const key = threadRigKey();
  const first = await threadRigThread(rig, partition, member, "Opened", key);
  const closed = await rig.threads.close({ partition, session: first.session });
  assert.equal(closed.closed, "Closed");
  const again = await threadRigThread(
    rig,
    partition,
    member,
    "AlreadyOpen",
    key,
  );
  assert.equal(again.session, first.session);
  assert.equal(again.state, "Closed");
});

test("the roster a thread is opened with is the installation's own and no argument's", async () => {
  const partition = await project("roster");
  const member = threadRigMember(rig, partition, "roster");
  const thread = await threadRigThread(rig, partition, member);

  const rows = await rig.sessions.harness.query(
    `SELECT capabilities,credential_slot,system_prompt,kind,principal
       FROM agent_session WHERE session=$1`,
    [thread.session],
  );
  assert.deepEqual(rows[0]?.["capabilities"], [...threadCapabilitiesDefault]);
  assert.equal(rows[0]?.["credential_slot"], threadRigSlot);
  assert.equal(rows[0]?.["system_prompt"], threadRigPrompt);
  assert.equal(rows[0]?.["kind"], "Thread");
  assert.equal(rows[0]?.["principal"], member.principal);

  const arguments_ = await rig.sessions.harness.query(
    `SELECT pg_get_function_arguments(p.oid) AS declared
       FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname=$1`,
    [threadOpenFunction],
  );
  assert.equal(arguments_.length, 1);
  assert.doesNotMatch(
    String(arguments_[0]?.["declared"]),
    /text\[\]/u,
    "a door that took a roster could be talked into a wider thread",
  );
});

test("a member holds as many open threads as their limit, and a closed one frees its place", async () => {
  const partition = await project("limit");
  const member = threadRigMember(rig, partition, "limit");
  const other = threadRigMember(rig, partition, "limitother");
  await threadRigLimit(rig, partition, member, 2);

  const first = await threadRigThread(rig, partition, member);
  await threadRigThread(rig, partition, member);
  const refused = await rig.threads.open({
    partition,
    principal: member.principal,
    session: rig.minting.session(),
    key: threadRigKey(),
    systemPrompt: threadRigPrompt,
    credentialSlot: threadRigSlot,
  });
  assert.deepEqual(refused, { opened: "ThreadLimitReached", threadsMax: 2 });
  await threadRigThread(rig, partition, other);

  const closed = await rig.threads.close({ partition, session: first.session });
  assert.equal(closed.closed, "Closed");
  await threadRigThread(rig, partition, member);
});

test("a member nobody set a limit for holds the default", async () => {
  const partition = await project("default");
  const member = threadRigMember(rig, partition, "default");
  assert.equal(
    await rig.limits.limit(partition, member.principal),
    threadsOpenDefault,
  );
  for (let opened = 0; opened < threadsOpenDefault; opened += 1)
    await threadRigThread(rig, partition, member);
  const refused = await rig.threads.open({
    partition,
    principal: member.principal,
    session: rig.minting.session(),
    key: threadRigKey(),
    systemPrompt: threadRigPrompt,
    credentialSlot: threadRigSlot,
  });
  assert.equal(refused.opened, "ThreadLimitReached");
});

test("a lowered limit closes nothing and refuses the next open", async () => {
  const partition = await project("lowered");
  const member = threadRigMember(rig, partition, "lowered");
  await threadRigThread(rig, partition, member);
  await threadRigThread(rig, partition, member);
  await threadRigLimit(rig, partition, member, 1);

  const listed = await rig.threads.threads(
    partition,
    onlooker,
    threadsAnsweredMax,
  );
  assert.deepEqual(
    listed.map((record) => record.state),
    ["Open", "Open"],
  );
  const refused = await rig.threads.open({
    partition,
    principal: member.principal,
    session: rig.minting.session(),
    key: threadRigKey(),
    systemPrompt: threadRigPrompt,
    credentialSlot: threadRigSlot,
  });
  assert.deepEqual(refused, { opened: "ThreadLimitReached", threadsMax: 1 });
});

test("a thread closes through the API's door, its waiting turns abandoned, and stays readable", async () => {
  const partition = await project("close");
  const member = threadRigMember(rig, partition, "close");
  const thread = await threadRigThread(rig, partition, member);
  for (const each of ["first", "second"])
    await rig.threads.enqueueMessage({
      partition,
      principal: member.principal,
      session: thread.session,
      turn: asSessionTurnId(threadRigTurnId(`close-${each}`)),
      input: each,
      route: "InCluster",
    });

  const closed = await rig.threads.close({
    partition,
    session: thread.session,
  });

  assert.equal(closed.closed, "Closed");
  assert.equal(closed.closed === "Closed" ? closed.thread.state : "", "Closed");
  assert.equal(closed.closed === "Closed" ? closed.thread.turns : 0, 2);
  const standing = await rig.threads.standing({
    partition,
    session: thread.session,
    query: { limit: threadTurnsAnsweredMax },
  });
  assert.deepEqual(
    standing?.turns.map((turn) => [turn.input, turn.state, turn.failure]),
    [
      ["first", "Abandoned", "SessionClosed"],
      ["second", "Abandoned", "SessionClosed"],
    ],
    "a closed thread's mailbox is readable and every turn it held is ended",
  );
  assert.deepEqual(
    await rig.threads.close({ partition, session: thread.session }),
    { closed: "AlreadyClosed", thread: standing?.thread },
  );
  assert.equal(
    (
      await rig.threads.enqueueMessage({
        partition,
        principal: member.principal,
        session: thread.session,
        turn: asSessionTurnId(threadRigTurnId("close-after")),
        input: "after the close",
        route: "InCluster",
      })
    ).enqueued,
    "Closed",
  );
  const next = await threadRigThread(rig, partition, member);
  assert.notEqual(next.session, thread.session, "a close is not a reopen");
});

test("the close door answers a session nobody opened as no thread", async () => {
  const partition = await project("close-kind");
  assert.deepEqual(
    await rig.threads.close({
      partition,
      session: asSessionId("session-nobody-opened"),
    }),
    { closed: "NoThread" },
  );
});

test("a closed thread displaces no live one from the listing", async () => {
  const partition = await project("listing-order");
  const first = threadRigMember(rig, partition, "listing-first");
  const second = threadRigMember(rig, partition, "listing-second");
  const ended = await threadRigThread(rig, partition, first);
  await rig.threads.close({ partition, session: ended.session });
  const live = await threadRigThread(rig, partition, first);
  const later = await threadRigThread(rig, partition, second);
  await rig.threads.close({ partition, session: later.session });

  const smallest = await rig.threads.threads(partition, onlooker, 1);
  assert.deepEqual(
    smallest.map((record) => record.session),
    [live.session],
    "the page of one holds a closed thread over the live one",
  );
  const whole = await rig.threads.threads(
    partition,
    onlooker,
    threadsAnsweredMax,
  );
  assert.deepEqual(
    whole.map((record) => record.session),
    [live.session, later.session, ended.session],
  );
});

test("another member's open threads filling the page push none of the reader's own off it", async () => {
  const partition = await project("listing-own");
  const reader = threadRigMember(rig, partition, "listing-reader");
  const busy = threadRigMember(rig, partition, "listing-busy");
  const held = [
    await threadRigThread(rig, partition, reader),
    await threadRigThread(rig, partition, reader),
  ].map((thread) => thread.session);
  await threadRigLimit(rig, partition, busy, threadsOpenMax);
  for (let opened = 0; opened < threadsAnsweredMax; opened += 1)
    await threadRigThread(rig, partition, busy);

  const seen = await rig.threads.threads(
    partition,
    onlooker,
    threadsAnsweredMax,
  );
  assert.equal(seen.length, threadsAnsweredMax);
  assert.deepEqual(
    seen.filter((record) => held.includes(record.session)),
    [],
    "the case did not fill the page past the reader's threads",
  );
  const own = await rig.threads.threads(
    partition,
    reader.principal,
    threadsAnsweredMax,
  );
  assert.equal(own.length, threadsAnsweredMax);
  assert.deepEqual(
    own
      .slice(0, held.length)
      .map((record) => record.session)
      .toSorted(),
    held.toSorted(),
    "the reader's own open threads fell off their page",
  );
});

test("a close is a Session frame naming the state, even with nothing waiting", async () => {
  const partition = await project("close-frame");
  const member = threadRigMember(rig, partition, "close-frame");
  const thread = await threadRigThread(rig, partition, member);

  await rig.threads.close({ partition, session: thread.session });

  const rows = await rig.sessions.harness.query(
    `SELECT resource FROM project_change
      WHERE tenant=$1 AND project=$2 AND kind='Session' ORDER BY sequence`,
    [partition.tenant, partition.project],
  );
  const parsed = rows.map((row) =>
    sessionChangeResourceSchema.parse(JSON.parse(String(row["resource"]))),
  );
  assert.deepEqual(parsed, [
    { session: thread.session, kind: "Thread", state: "Closed" },
  ]);
});

test("a member names their own thread, and clearing the name gives the message back", async () => {
  const partition = await project("rename");
  const member = threadRigMember(rig, partition, "rename");
  const thread = await threadRigThread(rig, partition, member);
  await rig.threads.enqueueMessage({
    partition,
    principal: member.principal,
    session: thread.session,
    turn: asSessionTurnId(threadRigTurnId("rename")),
    input: "why is 42 blocked?",
    route: "InCluster",
  });

  const named = await rig.threads.rename({
    partition,
    session: thread.session,
    title: "the footer",
  });
  assert.equal(named.renamed, "Renamed");
  assert.equal(
    threadEntry(
      named.renamed === "Renamed" ? named.thread : thread,
      member.principal,
      member.authority.subject,
    ).title,
    "the footer",
  );

  const cleared = await rig.threads.rename({
    partition,
    session: thread.session,
    title: "",
  });
  assert.equal(
    threadEntry(
      cleared.renamed === "Renamed" ? cleared.thread : thread,
      member.principal,
      member.authority.subject,
    ).title,
    "why is 42 blocked?",
  );
});

test("a whitespace-only title clears the override rather than storing it", async () => {
  const partition = await project("rename-blank");
  const member = threadRigMember(rig, partition, "rename-blank");
  const thread = await threadRigThread(rig, partition, member);
  await rig.threads.enqueueMessage({
    partition,
    principal: member.principal,
    session: thread.session,
    turn: asSessionTurnId(threadRigTurnId("rename-blank")),
    input: "why is 42 blocked?",
    route: "InCluster",
  });

  for (const title of ["\n\n", "\r", "\r\n", " \t\r\n "]) {
    const named = await rig.threads.rename({
      partition,
      session: thread.session,
      title,
    });
    assert.equal(named.renamed, "Renamed");
    assert.equal(
      threadEntry(
        named.renamed === "Renamed" ? named.thread : thread,
        member.principal,
        member.authority.subject,
      ).title,
      "why is 42 blocked?",
    );
  }
});

test("a member title past its bound is refused by the column that holds it", async () => {
  const partition = await project("rename-bound");
  const member = threadRigMember(rig, partition, "rename-bound");
  const thread = await threadRigThread(rig, partition, member);

  await assert.rejects(
    rig.threads.rename({
      partition,
      session: thread.session,
      title: "a".repeat(threadTitleCharsMax + 1),
    }),
    /agent_session_member_title_is_bounded/u,
  );
  assert.equal(
    (
      await rig.threads.rename({
        partition,
        session: thread.session,
        title: "a".repeat(threadTitleCharsMax),
      })
    ).renamed,
    "Renamed",
  );
});

test("hiding a thread toggles and is idempotent on the side it is asked for", async () => {
  const partition = await project("hide");
  const member = threadRigMember(rig, partition, "hide");
  const thread = await threadRigThread(rig, partition, member);
  const hiddenAt = async () =>
    (
      await rig.sessions.harness.query(
        `SELECT hidden_at::text AS at FROM agent_session
          WHERE tenant=$1 AND project=$2 AND session=$3`,
        [partition.tenant, partition.project, thread.session],
      )
    )[0]?.["at"];

  const hid = await rig.threads.hide({
    partition,
    session: thread.session,
    hidden: true,
  });
  assert.equal(hid.hidden, "Hidden");
  assert.equal(hid.hidden === "Hidden" ? hid.thread.hidden : false, true);
  const first = await hiddenAt();
  assert.equal(
    (
      await rig.threads.hide({
        partition,
        session: thread.session,
        hidden: true,
      })
    ).hidden,
    "Hidden",
  );
  assert.equal(await hiddenAt(), first, "a second press moved the instant");

  const shown = await rig.threads.hide({
    partition,
    session: thread.session,
    hidden: false,
  });
  assert.equal(shown.hidden, "Shown");
  assert.equal(shown.hidden === "Shown" ? shown.thread.hidden : true, false);
});

test("neither view door admits a session nobody opened", async () => {
  const partition = await project("view-no-thread");
  const nobody = asSessionId("session-nobody-opened");

  assert.deepEqual(
    await rig.threads.rename({ partition, session: nobody, title: "x" }),
    { renamed: "NoThread" },
  );
  assert.deepEqual(
    await rig.threads.hide({ partition, session: nobody, hidden: true }),
    { hidden: "NoThread" },
  );
});

test("naming and hiding each raise the Session frame a listing re-reads on", async () => {
  const partition = await project("view-frame");
  const member = threadRigMember(rig, partition, "view-frame");
  const thread = await threadRigThread(rig, partition, member);

  await rig.threads.rename({
    partition,
    session: thread.session,
    title: "the footer",
  });
  await rig.threads.hide({
    partition,
    session: thread.session,
    hidden: true,
  });
  await rig.threads.rename({
    partition,
    session: thread.session,
    title: "the footer",
  });

  const rows = await rig.sessions.harness.query(
    `SELECT resource FROM project_change
      WHERE tenant=$1 AND project=$2 AND kind='Session' ORDER BY sequence`,
    [partition.tenant, partition.project],
  );
  assert.deepEqual(
    rows.map((row) =>
      sessionChangeResourceSchema.parse(JSON.parse(String(row["resource"]))),
    ),
    [
      { session: thread.session, kind: "Thread", state: "Open" },
      { session: thread.session, kind: "Thread", state: "Open" },
    ],
    "a write that changed nothing raised a frame, or a write that changed something did not",
  );
});

test("the listing orders open threads by when they last moved", async () => {
  const partition = await project("view-order");
  const first = threadRigMember(rig, partition, "order-first");
  const second = threadRigMember(rig, partition, "order-second");
  const older = await threadRigThread(rig, partition, first);
  const newer = await threadRigThread(rig, partition, second);

  assert.deepEqual(
    (await rig.threads.threads(partition, onlooker, threadsAnsweredMax)).map(
      (record) => record.session,
    ),
    [newer.session, older.session],
    "a thread opened later is not first before anything else moves",
  );

  await rig.threads.enqueueMessage({
    partition,
    principal: first.principal,
    session: older.session,
    turn: asSessionTurnId(threadRigTurnId("order")),
    input: "why is 42 blocked?",
    route: "InCluster",
  });

  assert.deepEqual(
    (await rig.threads.threads(partition, onlooker, threadsAnsweredMax)).map(
      (record) => record.session,
    ),
    [older.session, newer.session],
  );
});

async function threadListedActivity(partition: Partition): Promise<number> {
  const listed = await rig.threads.threads(
    partition,
    onlooker,
    threadsAnsweredMax,
  );
  return Date.parse(String(listed[0]?.lastActivityAt));
}

const threadClockReadsMax = 1000;

async function threadListedActivityPassed(activity: number): Promise<void> {
  for (let read = 0; read < threadClockReadsMax; read += 1) {
    const [row] = await rig.sessions.harness.query(
      "SELECT clock_timestamp()::text AS now",
      [],
    );
    if (Date.parse(String(row?.["now"])) > activity) return;
  }
  assert.fail("the server's clock never read past the thread's activity");
}

async function threadRowClosedAt(
  partition: Partition,
  session: string,
): Promise<number> {
  const rows = await rig.sessions.harness.query(
    `SELECT closed_at::text AS at FROM agent_session
      WHERE tenant=$1 AND project=$2 AND session=$3`,
    [partition.tenant, partition.project, session],
  );
  return Date.parse(String(rows[0]?.["at"]));
}

test("a thread's activity is its opening, its turns and its close", async () => {
  const partition = await project("view-activity");
  const member = threadRigMember(rig, partition, "activity");
  const thread = await threadRigThread(rig, partition, member);

  const listed = (
    await rig.threads.threads(partition, onlooker, threadsAnsweredMax)
  )[0];
  assert.equal(listed?.lastActivityAt, listed?.openedAt);
  const opened = await threadListedActivity(partition);
  await threadListedActivityPassed(opened);

  await rig.threads.enqueueMessage({
    partition,
    principal: member.principal,
    session: thread.session,
    turn: asSessionTurnId(threadRigTurnId("activity")),
    input: "why is 42 blocked?",
    route: "InCluster",
  });
  assert.ok(
    (await threadListedActivity(partition)) > opened,
    "a turn did not move the thread's activity",
  );

  await rig.threads.close({ partition, session: thread.session });
  assert.equal(
    await threadListedActivity(partition),
    await threadRowClosedAt(partition, thread.session),
  );
});

test("a thread with no turns still last moved when it closed", async () => {
  const partition = await project("view-closed-empty");
  const member = threadRigMember(rig, partition, "closed-empty");
  const thread = await threadRigThread(rig, partition, member);
  const opened = await threadListedActivity(partition);
  await threadListedActivityPassed(opened);

  await rig.threads.close({ partition, session: thread.session });

  const closed = await threadListedActivity(partition);
  assert.equal(closed, await threadRowClosedAt(partition, thread.session));
  assert.ok(
    closed > opened,
    "a closed thread still says it last moved when it opened",
  );
});

test("the two view doors are the API's alone", async () => {
  const partition = await project("view-grants");

  await onlyTheseRolesMay(
    [apiRole],
    threadRenameFunction,
    `SELECT ${threadRenameFunction}('${partition.tenant}','${partition.project}','session-grants','x')`,
  );
  await onlyTheseRolesMay(
    [apiRole],
    threadHideFunction,
    `SELECT ${threadHideFunction}('${partition.tenant}','${partition.project}','session-grants',true)`,
  );
});

test("the close door is the API's, and the door it performs is no runtime role's", async () => {
  const partition = await project("close-grants");

  await onlyTheseRolesMay(
    [apiRole],
    threadCloseFunction,
    `SELECT ${threadCloseFunction}('${partition.tenant}','${partition.project}','session-grants')`,
  );
  await onlyTheseRolesMay(
    [],
    sessionCloseFunction,
    `SELECT ${sessionCloseFunction}('${partition.tenant}','${partition.project}','session-grants')`,
  );
});

test("a closed thread does not block a new one", async () => {
  const partition = await project("reopen");
  const member = threadRigMember(rig, partition, "reopen");
  const first = await threadRigThread(rig, partition, member);

  assert.equal(
    await rig.sessions.sessions.close(partition, first.session),
    true,
  );
  const second = await threadRigThread(rig, partition, member);
  assert.notEqual(second.session, first.session);

  const listed = await rig.threads.threads(
    partition,
    onlooker,
    threadsAnsweredMax,
  );
  assert.deepEqual(
    listed.map((record) => [record.session, record.state]).sort(),
    [
      [first.session, "Closed"],
      [second.session, "Open"],
    ].sort(),
  );

  assert.deepEqual(
    await rig.threads.enqueueMessage({
      partition,
      principal: member.principal,
      session: second.session,
      turn: asSessionTurnId(threadRigTurnId("reopened")),
      input: "into the one that is open",
      route: "InCluster",
    }),
    { enqueued: "Enqueued", ordinal: 1 },
    "a member with an open thread and a closed one is heard by the open one",
  );
});

test("two opens racing for the last place never take the member past their limit", async () => {
  const partition = await project("race");
  const member = threadRigMember(rig, partition, "race");
  await threadRigLimit(rig, partition, member, 1);
  const winner = `thread-race-winner-${partition.project}`;
  const loser = `thread-race-loser-${partition.project}`;
  const values = (session: string, key: string) => [
    partition.tenant,
    partition.project,
    member.principal,
    session,
    key,
    threadRigSlot,
    threadRigPrompt,
  ];

  const held = await rig.sessions.harness.begin();
  try {
    await held.query(
      `SELECT opened,session FROM open_member_thread($1,$2,$3,$4,$5,$6,$7,NULL,NULL)`,
      values(winner, threadRigKey()),
    );
    const racing = rig.apiPool.query<{
      opened: string;
      threads_max: string;
    }>(
      `SELECT opened,threads_max::text AS threads_max
         FROM open_member_thread($1,$2,$3,$4,$5,$6,$7,NULL,NULL)`,
      values(loser, threadRigKey()),
    );
    await waitForABlockedStatement();
    await held.commit();
    const answered = await racing;
    assert.equal(answered.rows[0]?.opened, "ThreadLimitReached");
    assert.equal(answered.rows[0]?.threads_max, "1");
  } finally {
    await held.rollback().catch(() => undefined);
  }

  const listed = await rig.threads.threads(
    partition,
    onlooker,
    threadsAnsweredMax,
  );
  assert.deepEqual(
    listed.map((record) => record.session),
    [winner],
    "the loser wrote no second thread for the member",
  );
});

test("two opens racing under one key answer the one thread the winner opened", async () => {
  const partition = await project("keyrace");
  const member = threadRigMember(rig, partition, "keyrace");
  const key = threadRigKey();
  const winner = `thread-keyrace-winner-${partition.project}`;
  const values = (session: string) => [
    partition.tenant,
    partition.project,
    member.principal,
    session,
    key,
    threadRigSlot,
    threadRigPrompt,
  ];

  const held = await rig.sessions.harness.begin();
  try {
    await held.query(
      `SELECT opened FROM open_member_thread($1,$2,$3,$4,$5,$6,$7,NULL,NULL)`,
      values(winner),
    );
    const racing = rig.apiPool.query<{ opened: string; session: string }>(
      `SELECT opened,session FROM open_member_thread($1,$2,$3,$4,$5,$6,$7,NULL,NULL)`,
      values(`thread-keyrace-loser-${partition.project}`),
    );
    await waitForABlockedStatement();
    await held.commit();
    const answered = await racing;
    assert.equal(answered.rows[0]?.opened, "AlreadyOpen");
    assert.equal(answered.rows[0]?.session, winner);
  } finally {
    await held.rollback().catch(() => undefined);
  }
});

test("the widest objectives a thread composes are objectives the column takes", async () => {
  const partition = await project("prompt");
  const wide = threadRigMember(rig, partition, "wide");
  const over = threadRigMember(rig, partition, "over");

  assert.ok(threadSystemPromptCharsMax <= agentSessionPromptCharsMax);
  const opened = await rig.threads.open({
    partition,
    principal: wide.principal,
    session: rig.minting.session(),
    key: threadRigKey(),
    systemPrompt: "p".repeat(threadSystemPromptCharsMax),
    credentialSlot: threadRigSlot,
  });
  assert.equal(opened.opened, "Opened");

  await assert.rejects(
    () =>
      rig.threads.open({
        partition,
        principal: over.principal,
        session: rig.minting.session(),
        key: threadRigKey(),
        systemPrompt: "p".repeat(agentSessionPromptCharsMax + 1),
        credentialSlot: threadRigSlot,
      }),
    /agent_session_prompt_is_bounded/u,
  );
});

test("a principal with no thread of its own is told there is none", async () => {
  const partition = await project("nothread");
  const member = threadRigMember(rig, partition, "nothread");

  assert.deepEqual(
    await rig.threads.enqueueMessage({
      partition,
      principal: member.principal,
      session: rig.minting.session(),
      turn: asSessionTurnId(threadRigTurnId("nothread")),
      input: "anyone there",
      route: "InCluster",
    }),
    { enqueued: "NoThread" },
  );
});

test("the same turn twice is the same ordinal, and one past the backlog is refused", async () => {
  const partition = await project("backlog");
  const member = threadRigMember(rig, partition, "backlog");
  const thread = await threadRigThread(rig, partition, member);

  const message = (turn: string, input: string) =>
    rig.threads.enqueueMessage({
      partition,
      principal: member.principal,
      session: thread.session,
      turn: asSessionTurnId(turn),
      input,
      route: "InCluster",
    });

  const repeated = threadRigTurnId("repeat");
  const first = await message(repeated, "the first thing");
  assert.deepEqual(first, {
    enqueued: "Enqueued",
    ordinal: 1,
  });
  assert.deepEqual(await message(repeated, "the first thing"), {
    enqueued: "AlreadyEnqueued",
    ordinal: 1,
  });

  for (let queued = 2; queued <= threadBacklogMax; queued += 1) {
    const enqueued = await message(
      threadRigTurnId(`fill-${String(queued)}`),
      `thing ${String(queued)}`,
    );
    assert.equal(enqueued.enqueued, "Enqueued");
  }
  assert.deepEqual(await message(threadRigTurnId("over"), "one too many"), {
    enqueued: "Backlogged",
  });

  const standing = await rig.threads.standing({
    partition,
    session: thread.session,
    query: { limit: threadTurnsAnsweredMax },
  });
  assert.equal(standing?.turns.length, threadBacklogMax);
  assert.equal(standing?.thread.turns, threadBacklogMax);
});

test("the same offer reply twice is the turn the first one enqueued", async () => {
  const partition = await project("reply");
  const member = threadRigMember(rig, partition, "reply");
  const thread = await threadRigThread(rig, partition, member);
  const turn = asSessionTurnId(threadRigTurnId("reply"));

  const reply = () =>
    rig.threads.enqueueOfferReply({
      partition,
      principal: member.principal,
      session: thread.session,
      turn,
      input: "declined",
      route: "InCluster",
    });
  assert.deepEqual(await reply(), { enqueued: "Enqueued", ordinal: 1 });
  assert.deepEqual(await reply(), { enqueued: "AlreadyEnqueued", ordinal: 1 });

  const standing = await rig.threads.standing({
    partition,
    session: thread.session,
    query: { limit: threadTurnsAnsweredMax },
  });
  assert.equal(standing?.turns.length, 1);
});

test("a message naming a session the caller does not own is refused by the door", async () => {
  const partition = await project("named");
  const mine = threadRigMember(rig, partition, "named-mine");
  const other = threadRigMember(rig, partition, "named-other");
  const ours = await threadRigThread(rig, partition, mine);
  const theirs = await threadRigThread(rig, partition, other);

  assert.deepEqual(
    await rig.threads.enqueueMessage({
      partition,
      principal: mine.principal,
      session: theirs.session,
      turn: asSessionTurnId(threadRigTurnId("named-other")),
      input: "into someone else's",
      route: "InCluster",
    }),
    { enqueued: "NotYourThread" },
  );

  await rig.sessions.sessions.close(partition, ours.session);
  const reopened = await threadRigThread(rig, partition, mine);
  assert.deepEqual(
    await rig.threads.enqueueMessage({
      partition,
      principal: mine.principal,
      session: ours.session,
      turn: asSessionTurnId(threadRigTurnId("named-stale")),
      input: "into the one I read about",
      route: "InCluster",
    }),
    { enqueued: "Closed" },
    "a stale listing must not enqueue a first turn into a thread opened since",
  );

  const standing = await rig.threads.standing({
    partition,
    session: reopened.session,
    query: { limit: threadTurnsAnsweredMax },
  });
  assert.deepEqual(standing?.turns, []);
});

test("two open threads of one member each hold the messages sent to them", async () => {
  const partition = await project("several");
  const member = threadRigMember(rig, partition, "several");
  const one = await threadRigThread(rig, partition, member);
  const two = await threadRigThread(rig, partition, member);
  const send = (session: SessionId, label: string) =>
    rig.threads.enqueueMessage({
      partition,
      principal: member.principal,
      session,
      turn: asSessionTurnId(threadRigTurnId(label)),
      input: label,
      route: "InCluster",
    });

  assert.deepEqual(await send(one.session, "to-one"), {
    enqueued: "Enqueued",
    ordinal: 1,
  });
  assert.deepEqual(await send(two.session, "to-two"), {
    enqueued: "Enqueued",
    ordinal: 1,
  });
  assert.deepEqual(await send(two.session, "to-two-again"), {
    enqueued: "Enqueued",
    ordinal: 2,
  });

  const inputs = async (session: SessionId) =>
    (
      await rig.threads.standing({
        partition,
        session,
        query: { limit: threadTurnsAnsweredMax },
      })
    )?.turns.map((turn) => turn.input);
  assert.deepEqual(await inputs(one.session), ["to-one"]);
  assert.deepEqual(await inputs(two.session), ["to-two", "to-two-again"]);
});

test("a retried turn keeps the input it was enqueued with", async () => {
  const partition = await project("retried");
  const member = threadRigMember(rig, partition, "retried");
  const thread = await threadRigThread(rig, partition, member);
  const turn = asSessionTurnId(threadRigTurnId("retried"));
  const message = (input: string) =>
    rig.threads.enqueueMessage({
      partition,
      principal: member.principal,
      session: thread.session,
      turn,
      input,
      route: "InCluster",
    });

  assert.equal((await message("what I asked")).enqueued, "Enqueued");
  assert.equal((await message("what I meant")).enqueued, "AlreadyEnqueued");
  const standing = await rig.threads.standing({
    partition,
    session: thread.session,
    query: { limit: threadTurnsAnsweredMax },
  });
  assert.deepEqual(
    standing?.turns.map((each) => each.input),
    ["what I asked"],
  );
});

test("a retried turn is already enqueued before it is backlogged", async () => {
  const partition = await project("retryfull");
  const member = threadRigMember(rig, partition, "retryfull");
  const thread = await threadRigThread(rig, partition, member);
  const message = (turn: string) =>
    rig.threads.enqueueMessage({
      partition,
      principal: member.principal,
      session: thread.session,
      turn: asSessionTurnId(turn),
      input: "the first thing",
      route: "InCluster",
    });

  const repeated = threadRigTurnId("retryfull-first");
  assert.equal((await message(repeated)).enqueued, "Enqueued");
  for (let queued = 2; queued <= threadBacklogMax; queued += 1)
    assert.equal(
      (await message(threadRigTurnId(`retryfull-${String(queued)}`))).enqueued,
      "Enqueued",
    );
  assert.equal(
    (await message(threadRigTurnId("retryfull-over"))).enqueued,
    "Backlogged",
  );

  assert.deepEqual(await message(repeated), {
    enqueued: "AlreadyEnqueued",
    ordinal: 1,
  });
});

test("a closed thread takes no message", async () => {
  const partition = await project("closed");
  const member = threadRigMember(rig, partition, "closed");
  const thread = await threadRigThread(rig, partition, member);
  await rig.sessions.sessions.close(partition, thread.session);

  assert.deepEqual(
    await rig.threads.enqueueMessage({
      partition,
      principal: member.principal,
      session: thread.session,
      turn: asSessionTurnId(threadRigTurnId("closed")),
      input: "still there",
      route: "InCluster",
    }),
    { enqueued: "Closed" },
  );
});

test("a thread the project no longer admits its owner to is listed unchanged", async () => {
  const partition = await project("orphan");
  const member = threadRigMember(rig, partition, "orphan");
  const thread = await threadRigThread(rig, partition, member);
  threadRigRevoke(rig, partition, member);

  assert.deepEqual(
    await rig.threads.enqueueMessage({
      partition,
      principal: member.principal,
      session: thread.session,
      turn: asSessionTurnId(threadRigTurnId("orphan")),
      input: "am I still here",
      route: "InCluster",
    }),
    { enqueued: "Enqueued", ordinal: 1 },
  );

  const listed = await rig.threads.threads(
    partition,
    onlooker,
    threadsAnsweredMax,
  );
  assert.equal(listed.length, 1);
  const only = listed[0];
  assert.ok(only !== undefined);
  assert.equal(only.principal, member.principal);
  assert.equal(
    threadStanding({ state: only.state, owner: undefined }),
    "Orphaned",
  );
});

test("the three standings a listing can name are the roster's own", async () => {
  const partition = await project("standings");
  const open = threadRigMember(rig, partition, "standing-open");
  const closed = threadRigMember(rig, partition, "standing-closed");
  const orphan = threadRigMember(rig, partition, "standing-orphan");

  await threadRigThread(rig, partition, open);
  const ended = await threadRigThread(rig, partition, closed);
  await rig.sessions.sessions.close(partition, ended.session);
  await threadRigThread(rig, partition, orphan);
  threadRigRevoke(rig, partition, orphan);

  const listed = await rig.threads.threads(
    partition,
    onlooker,
    threadsAnsweredMax,
  );
  const owners = await memberAuthorities(
    rig.sessions.harness.access,
    partition,
    listed.map((record) => record.principal),
    threadsAnsweredMax,
  );
  assert.deepEqual(
    [
      ...new Set(
        listed.map(
          (record) =>
            threadEntry(
              record,
              asPrincipal("nobody"),
              owners.get(record.principal)?.subject,
            ).state,
        ),
      ),
    ].sort(),
    [...allThreadStandings].sort(),
  );
});

test("the two mailbox doors write the two input kinds and no other", async () => {
  const partition = await project("kinds");
  const member = threadRigMember(rig, partition, "kinds");
  const thread = await threadRigThread(rig, partition, member);

  await rig.threads.enqueueMessage({
    partition,
    principal: member.principal,
    session: thread.session,
    turn: asSessionTurnId(threadRigTurnId("typed")),
    input: "typed by a member",
    route: "InCluster",
  });
  const woken = await rig.wakes.wake({
    partition,
    session: thread.session,
    turn: asSessionTurnId(threadRigTurnId("woken")),
    input: threadWakeText(
      threadWakeDocument({
        wake: "TicketRefused",
        resource: "1",
        at: "2026-09-02T12:00:00.000Z",
      }),
    ),
    route: "InCluster",
  });
  assert.deepEqual(woken, { woken: "Woken", ordinal: 2 });

  const standing = await rig.threads.standing({
    partition,
    session: thread.session,
    query: { limit: threadTurnsAnsweredMax },
  });
  assert.deepEqual(
    standing?.turns.map((turn) => turn.inputKind),
    ["UserMessage", "Wake"],
  );
});

test("a wake offered twice is the same ordinal and no second turn", async () => {
  const partition = await project("rewake");
  const member = threadRigMember(rig, partition, "rewake");
  const thread = await threadRigThread(rig, partition, member);
  const turn = asSessionTurnId(threadRigTurnId("rewake"));
  const document = threadWakeText(
    threadWakeDocument({
      wake: "TicketCompleted",
      resource: "7",
      at: "2026-09-02T12:00:00.000Z",
    }),
  );

  const offering = () =>
    rig.wakes.wake({
      partition,
      session: thread.session,
      turn,
      input: document,
      route: "InCluster",
    });
  assert.deepEqual(await offering(), { woken: "Woken", ordinal: 1 });
  assert.deepEqual(await offering(), { woken: "AlreadyWoken", ordinal: 1 });

  const standing = await rig.threads.standing({
    partition,
    session: thread.session,
    query: { limit: threadTurnsAnsweredMax },
  });
  assert.equal(standing?.turns.length, 1);
});

test("a thread turn's change frame names the session the console must re-read", async () => {
  const partition = await project("frame");
  const member = threadRigMember(rig, partition, "frame");
  const thread = await threadRigThread(rig, partition, member);
  const turn = threadRigTurnId("frame");
  await rig.threads.enqueueMessage({
    partition,
    principal: member.principal,
    session: thread.session,
    turn: asSessionTurnId(turn),
    input: "watch this land",
    route: "InCluster",
  });

  const rows = await rig.sessions.harness.query(
    `SELECT resource FROM project_change
      WHERE tenant=$1 AND project=$2 AND kind='Session' ORDER BY sequence`,
    [partition.tenant, partition.project],
  );
  const parsed = rows.map((row) =>
    sessionChangeResourceSchema.parse(JSON.parse(String(row["resource"]))),
  );
  assert.deepEqual(parsed, [{ session: thread.session, kind: "Thread", turn }]);
});

test("the mailbox is paged backwards and answers the cursor of the older page", async () => {
  const partition = await project("page");
  const member = threadRigMember(rig, partition, "page");
  const thread = await threadRigThread(rig, partition, member);
  for (const each of ["one", "two", "three"])
    await rig.threads.enqueueMessage({
      partition,
      principal: member.principal,
      session: thread.session,
      turn: asSessionTurnId(threadRigTurnId(each)),
      input: each,
      route: "InCluster",
    });

  const newest = await rig.threads.standing({
    partition,
    session: thread.session,
    query: { limit: 2 },
  });
  assert.deepEqual(
    newest?.turns.map((turn) => turn.ordinal),
    [2, 3],
  );
  assert.equal(newest?.nextBefore, 2);
  assert.equal(newest?.thread.turns, 3);

  const older = await rig.threads.standing({
    partition,
    session: thread.session,
    query: { before: 2, limit: 2 },
  });
  assert.deepEqual(
    older?.turns.map((turn) => turn.ordinal),
    [1],
  );
  assert.equal(older?.nextBefore, undefined);
});

test("a thread that has taken no turn still reads, and a turn carries what was said", async () => {
  const partition = await project("empty");
  const member = threadRigMember(rig, partition, "empty");
  const thread = await threadRigThread(rig, partition, member);

  const empty = await rig.threads.standing({
    partition,
    session: thread.session,
    query: { limit: threadTurnsAnsweredMax },
  });
  assert.deepEqual(empty?.turns, []);
  assert.deepEqual(empty?.streams, []);
  assert.equal(empty?.nextBefore, undefined);
  assert.equal(empty?.thread.session, thread.session);

  await rig.threads.enqueueMessage({
    partition,
    principal: member.principal,
    session: thread.session,
    turn: asSessionTurnId(threadRigTurnId("said")),
    input: "what a member typed",
    route: "InCluster",
  });
  const said = await rig.threads.standing({
    partition,
    session: thread.session,
    query: { limit: threadTurnsAnsweredMax },
  });
  assert.equal(said?.turns[0]?.input, "what a member typed");
  assert.equal(said?.turns[0]?.state, "Queued");
  assert.equal(said?.turns[0]?.result, undefined);
});

test("both reads answer the first member message, seeding shed and bounded", async () => {
  const partition = await project("firstsaid");
  const member = threadRigMember(rig, partition, "firstsaid");
  const thread = await threadRigThread(rig, partition, member);
  const listed = async () =>
    (await rig.threads.threads(partition, onlooker, threadsAnsweredMax)).find(
      (held) => held.session === thread.session,
    );
  const read = () =>
    rig.threads.standing({
      partition,
      session: thread.session,
      query: { limit: threadTurnsAnsweredMax },
    });

  assert.equal((await listed())?.firstMessage, undefined);
  assert.equal((await read())?.thread.firstMessage, undefined);

  await rig.wakes.wake({
    partition,
    session: thread.session,
    turn: asSessionTurnId(threadRigTurnId("firstsaid-wake")),
    input: threadWakeText(
      threadWakeDocument({
        wake: "TicketRefused",
        resource: "1",
        at: "2026-09-02T12:00:00.000Z",
      }),
    ),
    route: "InCluster",
  });
  assert.equal(
    (await listed())?.firstMessage,
    undefined,
    "a wake is a notice and not a member's message",
  );

  const said = `why is 42 blocked ${"and 43 ".repeat(threadTitleCharsMax)}`;
  await rig.threads.enqueueMessage({
    partition,
    principal: member.principal,
    session: thread.session,
    turn: asSessionTurnId(threadRigTurnId("firstsaid-one")),
    input: threadTurnInput(said, {
      northStar: "Ship the console.",
      standingRules: "- You draft, and nothing else.",
      drafts: [],
    }),
    route: "InCluster",
  });
  await rig.threads.enqueueMessage({
    partition,
    principal: member.principal,
    session: thread.session,
    turn: asSessionTurnId(threadRigTurnId("firstsaid-two")),
    input: "a later message names nothing",
    route: "InCluster",
  });

  const head = said.slice(0, threadTitleCharsMax);
  assert.equal((await listed())?.firstMessage, head);
  assert.equal((await read())?.thread.firstMessage, head);
});

test("a first message is found after the older marker and after none", async () => {
  const partition = await project("olderfirst");
  const older = threadRigMember(rig, partition, "olderfirst-older");
  const bare = threadRigMember(rig, partition, "olderfirst-bare");
  const olderThread = await threadRigThread(rig, partition, older);
  const bareThread = await threadRigThread(rig, partition, bare);
  const said = "why is 42 blocked";

  await rig.threads.enqueueMessage({
    partition,
    principal: older.principal,
    session: olderThread.session,
    turn: asSessionTurnId(threadRigTurnId("olderfirst-older")),
    input: [
      `${threadNorthStarHeading}\n\nShip the console.`,
      `${threadStandingHeading}\n\n- You draft, and nothing else.\n${threadTurnRecordedLastLine}`,
      said,
    ].join("\n\n"),
    route: "InCluster",
  });
  await rig.threads.enqueueMessage({
    partition,
    principal: bare.principal,
    session: bareThread.session,
    turn: asSessionTurnId(threadRigTurnId("olderfirst-bare")),
    input: said,
    route: "InCluster",
  });

  const listing = await rig.threads.threads(
    partition,
    onlooker,
    threadsAnsweredMax,
  );
  const named = (session: string) =>
    listing.find((held) => held.session === session)?.firstMessage;
  assert.equal(named(olderThread.session), said);
  assert.equal(named(bareThread.session), said);
});

test("the standing read admits this project's thread and no other project's", async () => {
  const partition = await project("kindfilter");
  const member = threadRigMember(rig, partition, "kindfilter");
  const thread = await threadRigThread(rig, partition, member);
  const elsewhere = await project("kindfilter-other");

  assert.equal(
    await rig.threads.standing({
      partition: elsewhere,
      session: thread.session,
      query: { limit: threadTurnsAnsweredMax },
    }),
    undefined,
    "another project's thread is not this project's to read",
  );
  assert.notEqual(
    await rig.threads.standing({
      partition,
      session: thread.session,
      query: { limit: threadTurnsAnsweredMax },
    }),
    undefined,
  );
});

test("the store reads answer the session they were asked about and no sibling", async () => {
  const partition = await project("store");
  const member = threadRigMember(rig, partition, "store");
  const thread = await threadRigThread(rig, partition, member);
  const sibling = await threadRigThread(
    rig,
    partition,
    threadRigMember(rig, partition, "store-sibling"),
  );
  for (const [session, stream] of [
    [thread.session, "thread-stream"],
    [sibling.session, "sibling-stream"],
  ] as const)
    await rig.sessions.harness.query(
      `INSERT INTO session_store_batch
         (tenant,project,session,stream,batch,digest,bytes,events)
       VALUES ($1,$2,$3,$4,1,$5,12,3)`,
      [partition.tenant, partition.project, session, stream, "c".repeat(64)],
    );

  assert.deepEqual(
    await sessionStoreStreamRows(
      rig.apiPool,
      partition,
      thread.session,
      sessionStoreStreamsAnswered,
    ),
    [{ stream: "thread-stream", batches: 1 }],
  );
  assert.deepEqual(
    await postgresSessionStoreRows(rig.apiPool).batches({
      partition,
      session: thread.session,
      stream: asSessionStoreStream("thread-stream"),
      after: 0,
      limit: sessionStorePageBatchesMax,
    }),
    [{ batch: 1, digest: "c".repeat(64), bytes: 12 }],
  );
  assert.deepEqual(
    await postgresSessionStoreRows(rig.apiPool).batches({
      partition,
      session: thread.session,
      stream: asSessionStoreStream("sibling-stream"),
      after: 0,
      limit: sessionStorePageBatchesMax,
    }),
    [],
  );
});

async function changeLogHead(): Promise<number> {
  const rows = await rig.sessions.harness.query(
    "SELECT coalesce(max(sequence),0)::text AS head FROM project_change",
  );
  return Number(rows[0]?.["head"]);
}

function wakeTicketPhase(
  partition: Partition,
  ticket: TicketId,
  phase: string,
): Promise<void> {
  return threadRigTicketPhase(rig, partition, ticket, phase);
}

async function wakeFixture(label: string): Promise<{
  readonly partition: Partition;
  readonly member: ThreadRigMember;
  readonly thread: string;
  readonly reasons: readonly (readonly [ThreadWakeReason, TicketId])[];
  readonly after: number;
}> {
  const partition = await project(label);
  const after = await changeLogHead();
  const member = threadRigMember(rig, partition, label);
  const thread = await threadRigThread(rig, partition, member);
  const revision = await threadConfiguration(partition);

  const filed = () => threadDraft(partition, revision, member, thread.session);
  const deleted = await filed();
  const escalated = await filed();
  const done = await filed();
  const revoked = await filed();

  const gone = await rig.sessions.harness.authoring.deleteDraft({
    partition,
    authority: member.authority,
    ticket: deleted,
    expectedVersion: 1,
  });
  if (gone.deleted !== "Deleted")
    throw new Error(`thread durable: the draft answered ${gone.deleted}`);
  for (const [ticket, phase] of [
    [escalated, "Escalated"],
    [done, "Done"],
    [revoked, "Revoked"],
  ] as const)
    await wakeTicketPhase(partition, ticket, phase);

  return {
    partition,
    member,
    thread: thread.session,
    after,
    reasons: [
      ["DraftDeleted", deleted],
      ["TicketEscalated", escalated],
      ["TicketCompleted", done],
      ["TicketAbandoned", revoked],
    ],
  };
}

const wakeReasonsRetired: readonly ThreadWakeReason[] = [
  "TicketRefused",
  "RefusalLifted",
];

test("every reason a change still carries is a reason the join derives", async () => {
  const fixture = await wakeFixture("reasons");
  const candidates = (
    await rig.wakes.candidates(fixture.after, threadWakesPerPassMax)
  ).page;
  const mine = candidates.filter(
    (candidate) => candidate.partition.project === fixture.partition.project,
  );

  assert.deepEqual(
    [...new Set(mine.map((candidate) => candidate.reason))].sort(),
    allThreadTicketWakeReasons
      .filter((reason) => !wakeReasonsRetired.includes(reason))
      .sort(),
  );
  assert.deepEqual(
    [...new Set(mine.map((candidate) => candidate.session))],
    [fixture.thread],
  );
  for (const [reason, ticket] of fixture.reasons)
    assert.ok(
      mine.some(
        (candidate) =>
          candidate.reason === reason && candidate.resource === String(ticket),
      ),
      `${reason} names ticket ${String(ticket)}, which is a ticket it is about`,
    );
});

test("a ticket's earlier moves keep their own reasons after it is revoked", async () => {
  const partition = await project("ticketreasons");
  const after = await changeLogHead();
  const member = threadRigMember(rig, partition, "ticketreasons");
  const thread = await threadRigThread(rig, partition, member);
  const revision = await threadConfiguration(partition);
  const ticket = await threadDraft(partition, revision, member, thread.session);

  for (const phase of ["Escalated", "Done", "Revoked"])
    await wakeTicketPhase(partition, ticket, phase);

  const mine = (
    await rig.wakes.candidates(after, threadWakesPerPassMax)
  ).page.filter(
    (candidate) => candidate.partition.project === partition.project,
  );
  assert.deepEqual(
    mine.map((candidate) => candidate.reason),
    ["TicketEscalated", "TicketCompleted", "TicketAbandoned"],
    "a revoked ticket's whole history reads as the revoke, so the reason is still the projection's",
  );
});

test("a deleted draft's earlier changes are not deletions", async () => {
  const partition = await project("draftreasons");
  const after = await changeLogHead();
  const member = threadRigMember(rig, partition, "draftreasons");
  const thread = await threadRigThread(rig, partition, member);
  const revision = await threadConfiguration(partition);
  const ticket = await threadDraft(partition, revision, member, thread.session);

  const revised = await rig.sessions.harness.authoring.reviseDraft({
    partition,
    authority: member.authority,
    ticket,
    expectedVersion: 1,
    configurationRevision: revision,
    authoring: plainAuthoring,
    brief: postgresHarnessBrief,
  });
  if (revised.revised !== "Revised")
    throw new Error(`thread durable: revising answered ${revised.revised}`);
  const gone = await rig.sessions.harness.authoring.deleteDraft({
    partition,
    authority: member.authority,
    ticket,
    expectedVersion: 2,
  });
  if (gone.deleted !== "Deleted")
    throw new Error(`thread durable: the draft answered ${gone.deleted}`);

  const mine = (
    await rig.wakes.candidates(after, threadWakesPerPassMax)
  ).page.filter(
    (candidate) => candidate.partition.project === partition.project,
  );
  assert.deepEqual(
    mine.map((candidate) => candidate.reason),
    ["DraftDeleted"],
    "the changes that authored the draft read as its deletion",
  );
});

test("a wake follows the thread the draft was filed from, once, and no other", async () => {
  const partition = await project("authorship");
  const after = await changeLogHead();
  const author = threadRigMember(rig, partition, "author");
  const bystander = threadRigMember(rig, partition, "bystander");
  const origin = await threadRigThread(rig, partition, author);
  const sibling = await threadRigThread(rig, partition, author);
  const theirs = await threadRigThread(rig, partition, bystander);
  const revision = await threadConfiguration(partition);
  const ticket = await threadDraft(partition, revision, author, origin.session);
  await threadDraft(partition, revision, bystander, theirs.session);

  const revised = await rig.sessions.harness.authoring.reviseDraft({
    partition,
    authority: author.authority,
    ticket,
    expectedVersion: 1,
    configurationRevision: revision,
    authoring: plainAuthoring,
    brief: postgresHarnessBrief,
  });
  if (revised.revised !== "Revised")
    throw new Error(`thread durable: revising answered ${revised.revised}`);

  await wakeTicketPhase(partition, ticket, "Done");

  const mine = (
    await rig.wakes.candidates(after, threadWakesPerPassMax)
  ).page.filter(
    (candidate) => candidate.partition.project === partition.project,
  );
  assert.deepEqual(
    mine.map((candidate) => [candidate.session, candidate.reason]),
    [[origin.session, "TicketCompleted"]],
    "a ticket wakes the one thread it was filed from, and neither its author's other thread nor another member's",
  );
  assert.ok(!mine.some((candidate) => candidate.session === sibling.session));
});

test("a draft created through no session wakes nobody", async () => {
  const partition = await project("console");
  const after = await changeLogHead();
  const member = threadRigMember(rig, partition, "console");
  await threadRigThread(rig, partition, member);
  const revision = await threadConfiguration(partition);
  const ticket = await threadDraft(partition, revision, member, undefined);
  await wakeTicketPhase(partition, ticket, "Done");

  const mine = (
    await rig.wakes.candidates(after, threadWakesPerPassMax)
  ).page.filter(
    (candidate) => candidate.partition.project === partition.project,
  );
  assert.deepEqual(mine, []);
});

test("a revision made through another thread leaves the draft's origin where it was", async () => {
  const partition = await project("originstays");
  const member = threadRigMember(rig, partition, "originstays");
  const origin = await threadRigThread(rig, partition, member);
  const other = await threadRigThread(rig, partition, member);
  const revision = await threadConfiguration(partition);
  const ticket = await threadDraft(partition, revision, member, origin.session);

  const revised = await rig.sessions.harness.authoring.reviseDraft({
    partition,
    authority: member.authority,
    ticket,
    expectedVersion: 1,
    configurationRevision: revision,
    authoring: plainAuthoring,
    brief: postgresHarnessBrief,
  });
  if (revised.revised !== "Revised")
    throw new Error(`thread durable: revising answered ${revised.revised}`);

  const rows = await rig.sessions.harness.query(
    `SELECT origin_session FROM draft
      WHERE tenant=$1 AND project=$2 AND ticket=$3`,
    [partition.tenant, partition.project, Number(ticket)],
  );
  assert.deepEqual(rows, [{ origin_session: origin.session }]);
  assert.notEqual(other.session, origin.session);
});

test("a closed thread is a thread nothing wakes, nor any sibling in its place", async () => {
  const partition = await project("closedwake");
  const after = await changeLogHead();
  const member = threadRigMember(rig, partition, "closedwake");
  const thread = await threadRigThread(rig, partition, member);
  await threadRigThread(rig, partition, member);
  const revision = await threadConfiguration(partition);
  const ticket = await threadDraft(partition, revision, member, thread.session);
  await wakeTicketPhase(partition, ticket, "Done");

  const before = (
    await rig.wakes.candidates(after, threadWakesPerPassMax)
  ).page.filter(
    (candidate) => candidate.partition.project === partition.project,
  );
  assert.deepEqual(
    before.map((candidate) => candidate.session),
    [thread.session],
  );

  await rig.sessions.sessions.close(partition, thread.session);
  const closed = (
    await rig.wakes.candidates(after, threadWakesPerPassMax)
  ).page.filter(
    (candidate) => candidate.partition.project === partition.project,
  );
  assert.deepEqual(closed, []);
});

test("a change whose resource is not a ticket number is no candidate and no error", async () => {
  const partition = await project("nonnumeric");
  const after = await changeLogHead();
  const member = threadRigMember(rig, partition, "nonnumeric");
  const thread = await threadRigThread(rig, partition, member);
  const revision = await threadConfiguration(partition);
  await threadDraft(partition, revision, member, thread.session);

  await rig.sessions.harness.query(
    `SELECT append_project_change($1,$2,'Draft','not-a-ticket')`,
    [partition.tenant, partition.project],
  );
  const mine = (
    await rig.wakes.candidates(after, threadWakesPerPassMax)
  ).page.filter(
    (candidate) => candidate.partition.project === partition.project,
  );
  assert.deepEqual(mine, []);
});

test("an append whose resource is not a ticket number derives no reason and raises nothing", async () => {
  const partition = await project("appendnonnumeric");
  const member = threadRigMember(rig, partition, "appendnonnumeric");
  const thread = await threadRigThread(rig, partition, member);
  const revision = await threadConfiguration(partition);
  const ticket = await threadDraft(partition, revision, member, thread.session);
  await wakeTicketPhase(partition, ticket, "Escalated");

  for (const kind of ["Draft", "Ticket"])
    for (const resource of [
      "not-a-ticket",
      `0${String(ticket)}`,
      `${String(ticket)} `,
      "9223372036854775808",
      "99999999999999999999",
    ]) {
      const [sequence] = await rig.sessions.harness.query(
        "SELECT append_project_change($1,$2,$3,$4)::text AS appended",
        [partition.tenant, partition.project, kind, resource],
      );
      const [appended] = await rig.sessions.harness.query(
        "SELECT wake_reason FROM project_change WHERE sequence=$1",
        [sequence?.["appended"]],
      );
      assert.deepEqual(appended, { wake_reason: null }, `${kind} ${resource}`);
    }
});

async function wakeIndexCost(
  index: string,
  statement: string,
  values: readonly unknown[],
): Promise<{ scans: number; tuples: number }> {
  const client = await rig.sessions.harness.pool.connect();
  try {
    await client.query("BEGIN");
    for (const plan of ["seqscan", "hashjoin", "mergejoin"])
      await client.query(`SET LOCAL enable_${plan}=off`);
    await client.query("SET LOCAL join_collapse_limit=1");
    const counted = async (): Promise<{ scans: number; tuples: number }> => {
      const found = await client.query<{ scans: string; tuples: string }>(
        `SELECT pg_stat_get_xact_numscans(i.oid)::text AS scans,
                pg_stat_get_xact_tuples_returned(i.oid)::text AS tuples
           FROM pg_class i JOIN pg_namespace n ON n.oid=i.relnamespace
          WHERE n.nspname='public' AND i.relname=$1 AND i.relkind='i'`,
        [index],
      );
      const row = found.rows[0];
      if (row === undefined)
        throw new Error(`thread durable: there is no index ${index}`);
      return { scans: Number(row.scans), tuples: Number(row.tuples) };
    };
    const before = await counted();
    await client.query(statement, [...values]);
    const after = await counted();
    return {
      scans: after.scans - before.scans,
      tuples: after.tuples - before.tuples,
    };
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

async function wakeCrowdedProject(label: string): Promise<{
  readonly partition: Partition;
  readonly tickets: readonly TicketId[];
}> {
  const partition = await project(label);
  const member = threadRigMember(rig, partition, label);
  const thread = await threadRigThread(rig, partition, member);
  const revision = await threadConfiguration(partition);
  const tickets: TicketId[] = [];
  for (let filed = 0; filed < 12; filed += 1)
    tickets.push(
      await threadDraft(partition, revision, member, thread.session),
    );
  for (const ticket of tickets)
    await wakeTicketPhase(partition, ticket, "Pending");
  await rig.sessions.harness.query("ANALYZE draft");
  await rig.sessions.harness.query("ANALYZE ticket_projection");
  return { partition, tickets };
}

test("the candidate read finds each change's draft by its whole key", async () => {
  const { partition, tickets } = await wakeCrowdedProject("draftkey");
  const after = await changeLogHead();
  for (const ticket of tickets.slice(0, 3))
    await wakeTicketPhase(partition, ticket, "Escalated");
  const head = await changeLogHead();
  const [reasoned] = await rig.sessions.harness.query(
    `SELECT count(*)::int AS rows FROM project_change
      WHERE sequence>$1 AND sequence<=$2 AND wake_reason IS NOT NULL`,
    [after, head],
  );
  const rows = Number(reasoned?.["rows"]);
  assert.equal(rows, 3);

  const cost = await wakeIndexCost(
    "draft_pkey",
    "SELECT * FROM thread_wake_candidates($1,$2,$3)",
    [after, head, threadWakesPerPassMax],
  );
  assert.ok(cost.scans >= 1, "the read found no draft through its key");
  assert.ok(
    cost.tuples <= rows,
    `${String(rows)} changes read ${String(cost.tuples)} drafts out of the key, so each read its project's`,
  );
});

test("an append finds the draft or ticket its reason is derived from by its whole key", async () => {
  const { partition, tickets } = await wakeCrowdedProject("appendkey");
  const ticket = String(tickets[0]);
  for (const [kind, index] of [
    ["Draft", "draft_pkey"],
    ["Ticket", "ticket_projection_pkey"],
  ] as const) {
    const cost = await wakeIndexCost(
      index,
      "SELECT append_project_change($1,$2,$3,$4)",
      [partition.tenant, partition.project, kind, ticket],
    );
    assert.ok(
      cost.scans >= 1,
      `the ${kind} reason found no row through its key`,
    );
    assert.ok(
      cost.tuples <= 1,
      `the ${kind} reason read ${String(cost.tuples)} rows out of the key, so it read its project's`,
    );
  }
});

test("a candidate page is the page it was asked for, from the cursor it was given", async () => {
  const fixture = await wakeFixture("paged");
  const all = (
    await rig.wakes.candidates(fixture.after, threadWakesPerPassMax)
  ).page.filter(
    (candidate) => candidate.partition.project === fixture.partition.project,
  );
  assert.ok(all.length >= 2);

  const first = all[0];
  assert.ok(first !== undefined);
  const page = (await rig.wakes.candidates(fixture.after, 1)).page;
  assert.equal(page.length, 1);

  const past = (
    await rig.wakes.candidates(first.sequence, threadWakesPerPassMax)
  ).page;
  assert.ok(
    past.every((candidate) => candidate.sequence > first.sequence),
    "a cursor is exclusive, or a pass re-offers what it has already offered",
  );
});

test("the wake cursor moves forward and never backwards", async () => {
  const started = await rig.wakes.cursor();
  const ahead = started + 10;
  assert.equal(await rig.wakes.advance(ahead), ahead);
  assert.equal(await rig.wakes.advance(started), ahead);
  assert.equal(await rig.wakes.cursor(), ahead);
});

test("the wake cursor is one row and never a negative one", async () => {
  await assert.rejects(
    () =>
      rig.sessions.harness.query(
        "INSERT INTO thread_wake_cursor (singleton) VALUES (true)",
      ),
    /thread_wake_cursor_pkey/u,
  );
  await assert.rejects(
    () =>
      rig.sessions.harness.query(
        "INSERT INTO thread_wake_cursor (singleton) VALUES (false)",
      ),
    /thread_wake_cursor_is_one_row/u,
  );
  await assert.rejects(
    () =>
      rig.sessions.harness.query(
        "UPDATE thread_wake_cursor SET sequence=-1 WHERE singleton",
      ),
    /thread_wake_cursor_is_not_negative/u,
  );
});

test("a session's roster is reconfigured by the boundary's own identity alone", async () => {
  const partition = await project("reconfigure");
  const member = threadRigMember(rig, partition, "reconfigure");
  const thread = await threadRigThread(rig, partition, member);
  const narrowed = ["ProjectRead"] as const;

  assert.equal(
    await rig.sessions.sessions.setCapabilities(
      partition,
      thread.session,
      narrowed,
    ),
    "Set",
  );
  assert.equal(
    await rig.sessions.sessions.setCapabilities(
      partition,
      thread.session,
      narrowed,
    ),
    "Unchanged",
  );
  const rows = await rig.sessions.harness.query(
    "SELECT capabilities FROM agent_session WHERE session=$1",
    [thread.session],
  );
  assert.deepEqual(rows[0]?.["capabilities"], [...narrowed]);

  assert.equal(
    await rig.sessions.sessions.setCapabilities(
      partition,
      asSessionId(`absent-${thread.session}`),
      narrowed,
    ),
    "NoSession",
  );
  await assert.rejects(
    () =>
      rig.sessions.sessions.setCapabilities(partition, thread.session, [
        "Nowhere" as never,
      ]),
    /agent_session_capabilities_are_known/u,
  );
});

test("what a session was opened as is still what it is", async () => {
  const partition = await project("frozen");
  const member = threadRigMember(rig, partition, "frozen");
  const thread = await threadRigThread(rig, partition, member);

  for (const [column, value] of [
    ["principal", "someone-else"],
    ["kind", "Lead"],
    ["credential_slot", "another-slot"],
  ] as const)
    await assert.rejects(
      () =>
        rig.sessions.harness.query(
          `UPDATE agent_session SET ${column}=$2 WHERE session=$1`,
          [thread.session, value],
        ),
      /would change what it was opened as/u,
      `${column} is what the session IS`,
    );
});

test("a member's thread limit is read and written by the API's role alone", async () => {
  const partition = await project("limitgrants");
  const member = threadRigMember(rig, partition, "limitgrants");
  const named = [partition.tenant, partition.project, member.principal]
    .map((value) => `'${value}'`)
    .join(",");
  await onlyTheseRolesMay(
    [apiRole],
    threadLimitFunction,
    `SELECT ${threadLimitFunction}(${named})`,
  );
  await onlyTheseRolesMay(
    [apiRole],
    threadLimitSetFunction,
    `SELECT ${threadLimitSetFunction}(${named},3,'Member','grants')`,
  );
});

test("each door a thread passes through is the role's it was granted to and no other's", async () => {
  const partition = await project("grants");
  const member = threadRigMember(rig, partition, "grants");
  await threadRigThread(rig, partition, member);
  const named = [partition.tenant, partition.project, member.principal]
    .map((value) => `'${value}'`)
    .join(",");

  await onlyTheseRolesMay(
    [apiRole],
    threadOpenFunction,
    `SELECT ${threadOpenFunction}(${named},'session-grants','key-grants','slot','prompt',NULL,NULL)`,
  );
  await onlyTheseRolesMay(
    [apiRole],
    threadMessageEnqueueFunction,
    `SELECT ${threadMessageEnqueueFunction}(${named},'session-grants','turn-grants','hello','InCluster')`,
  );
  await onlyTheseRolesMay(
    [apiRole],
    projectThreadsReadFunction,
    `SELECT ${projectThreadsReadFunction}('${partition.tenant}','${partition.project}','onlooker',1)`,
  );
  await onlyTheseRolesMay(
    [apiRole],
    threadStandingReadFunction,
    `SELECT ${threadStandingReadFunction}('${partition.tenant}','${partition.project}','session-grants',NULL,1)`,
  );
  await onlyTheseRolesMay(
    [apiRole],
    sessionStoreBatchesReadFunction,
    `SELECT ${sessionStoreBatchesReadFunction}('${partition.tenant}','${partition.project}','session-grants','stream',0,1)`,
  );
  await onlyTheseRolesMay(
    [apiRole],
    sessionStoreStreamListFunction,
    `SELECT ${sessionStoreStreamListFunction}('${partition.tenant}','${partition.project}','session-grants',1)`,
  );
  await onlyTheseRolesMay(
    [schedulerRole],
    threadWakeFunction,
    `SELECT ${threadWakeFunction}('${partition.tenant}','${partition.project}','session-grants','turn-wake-grants','{}','InCluster')`,
  );
  await onlyTheseRolesMay(
    [schedulerRole],
    threadWakeCandidatesFunction,
    `SELECT ${threadWakeCandidatesFunction}(0,0,1)`,
  );
  await onlyTheseRolesMay(
    [schedulerRole],
    threadWakeCursorAdvanceFunction,
    `SELECT ${threadWakeCursorAdvanceFunction}(0)`,
  );
  await onlyTheseRolesMay(
    [],
    "set_session_capabilities",
    `SELECT set_session_capabilities('${partition.tenant}','${partition.project}','session-grants',ARRAY['ProjectRead']::text[])`,
  );
  await onlyTheseRolesMay(
    [schedulerRole],
    "thread_wake_cursor",
    "SELECT sequence FROM thread_wake_cursor",
  );
  await onlyTheseRolesMay(
    [],
    "agent_session",
    "UPDATE agent_session SET capabilities=ARRAY['ProjectRead']::text[] WHERE false",
  );
});

test("the wake horizon is raised by the scheduler's role and no other", async () => {
  await onlyTheseRolesMay(
    [schedulerRole],
    threadWakeHorizonFunction,
    `SELECT ${threadWakeHorizonFunction}()`,
  );
});

test("a thread's roster is reconfigured by the provisioning command and no route", async () => {
  const partition = await project("provisioned");
  const member = threadRigMember(rig, partition, "provisioned");
  const thread = await threadRigThread(rig, partition, member);

  const set = await sessionRigProvision({
    CHUG_PROVISION_SESSION_ACTION: "capabilities",
    CHUG_PROVISION_SESSION_TENANT: partition.tenant,
    CHUG_PROVISION_SESSION_PROJECT: partition.project,
    CHUG_PROVISION_SESSION_SESSION: thread.session,
    CHUG_PROVISION_SESSION_CAPABILITIES: "ProjectRead,RepositoryRead",
  });
  assert.equal(set.code, 0, set.output);
  assert.match(set.output, /^Set: /u);
  assert.deepEqual(
    await rig.sessions.harness.query(
      "SELECT capabilities FROM agent_session WHERE session=$1",
      [thread.session],
    ),
    [{ capabilities: ["ProjectRead", "RepositoryRead"] }],
  );

  const again = await sessionRigProvision({
    CHUG_PROVISION_SESSION_ACTION: "capabilities",
    CHUG_PROVISION_SESSION_TENANT: partition.tenant,
    CHUG_PROVISION_SESSION_PROJECT: partition.project,
    CHUG_PROVISION_SESSION_SESSION: thread.session,
    CHUG_PROVISION_SESSION_CAPABILITIES: "ProjectRead,RepositoryRead",
  });
  assert.equal(again.code, 0, again.output);
  assert.match(again.output, /^Unchanged: /u);

  const absent = await sessionRigProvision({
    CHUG_PROVISION_SESSION_ACTION: "capabilities",
    CHUG_PROVISION_SESSION_TENANT: partition.tenant,
    CHUG_PROVISION_SESSION_PROJECT: partition.project,
    CHUG_PROVISION_SESSION_SESSION: `absent-${thread.session}`,
    CHUG_PROVISION_SESSION_CAPABILITIES: "ProjectRead",
  });
  assert.equal(absent.code, 1);
  assert.match(absent.output, /NoSession/u);
});

import assert from "node:assert/strict";
import test from "node:test";

import {
  nativeHttpBodyBytesMax,
  nativeHttpPathSegmentCharsMax,
  nativeHttpRoutes,
  partitionPath,
  repositoryIdentityCharsMax,
  selectorSettingsTextCharsMax,
  sessionTurnBacklogMax,
  sessionTurnResultCharsMax,
  sessionTurnSeriesMax,
  threadBacklogMax,
  threadMessageCharsMax,
  threadMessageImagesMax,
  threadSeedingCharsMax,
  threadWakeCharsMax,
  threadSeedingFixedCharsMax,
  threadTitleCharsMax,
  threadTurnRecordedCharsMax,
  threadTurnsAnsweredMax,
  threadsAnsweredMax,
} from "../../src/contract/http.ts";
import { leadObservationTokensPerDecisionAt011 } from "../../src/adapters/postgres/schema/migrations/figures.ts";
import {
  threadHideRequestSchema,
  threadMessageSchema,
  chatThreadMessageSchema,
  threadRenameRequestSchema,
} from "../../src/contract/requests.ts";
import {
  sessionTranscriptResponseSchema,
  threadEntryResponseSchema,
  threadMessageAcceptedSchema,
  threadResponseSchema,
  threadTranscriptResponseSchema,
  threadTurnResponseSchema,
  threadTurnStopResponseSchema,
  threadsResponseSchema,
} from "../../src/contract/responses.ts";
import {
  agentReportedTurnFailures,
  threadTurnStops,
} from "../../src/contract/rosters.ts";
import { sessionTurnFailureSchema } from "../../src/contract/sessionPlane.ts";

const partition = partitionPath({ tenant: "acme", project: "atlas" });

const entry = {
  session: "thread-geoff",
  owner: "geoff",
  state: "Open",
  mine: true,
  turns: 3,
  agentReference: "1a2b",
  openedAt: "2026-09-05T09:00:00Z",
  lastActivityAt: "2026-09-05T10:00:00Z",
  hidden: false,
} as const;

const turn = {
  turn: "thread-turn-1",
  ordinal: 1,
  inputKind: "UserMessage",
  state: "Answered",
  input: "what is blocking 42?",
  result: "the dependency is still failing",
} as const;

test("every thread route hangs from the project it is scoped to", () => {
  const routes = [
    nativeHttpRoutes.threads,
    nativeHttpRoutes.thread,
    nativeHttpRoutes.threadTranscript,
    nativeHttpRoutes.threadMessages,
    nativeHttpRoutes.threadClose,
    nativeHttpRoutes.threadRename,
    nativeHttpRoutes.threadHide,
    nativeHttpRoutes.threadTurnStop,
  ];

  assert.equal(new Set(routes).size, routes.length);
  for (const route of routes)
    assert.ok(route.startsWith("/api/v1/tenants/:tenant/projects/:project/"));
  assert.equal(
    nativeHttpRoutes.threads
      .replace(":tenant", "acme")
      .replace(":project", "atlas"),
    `${partition}/threads`,
  );
  for (const route of [
    nativeHttpRoutes.thread,
    nativeHttpRoutes.threadTranscript,
    nativeHttpRoutes.threadMessages,
    nativeHttpRoutes.threadClose,
    nativeHttpRoutes.threadRename,
    nativeHttpRoutes.threadHide,
    nativeHttpRoutes.threadTurnStop,
  ])
    assert.ok(route.startsWith(`${nativeHttpRoutes.threads}/:session`), route);
  assert.equal(
    nativeHttpRoutes.threadTurnStop,
    `${nativeHttpRoutes.thread}/turns/:turn/stop`,
  );
});

test("the seeding ceiling is derived from the two texts it must carry", () => {
  assert.equal(
    threadSeedingCharsMax,
    selectorSettingsTextCharsMax * 2 + threadSeedingFixedCharsMax,
  );
});

test("the recorded ceiling admits both doors", () => {
  assert.ok(
    threadMessageCharsMax + threadSeedingCharsMax <= threadTurnRecordedCharsMax,
  );
  assert.ok(threadWakeCharsMax <= threadTurnRecordedCharsMax);
});

test("the mailbox column admits the recorded ceiling", () => {
  assert.ok(
    threadTurnRecordedCharsMax <= leadObservationTokensPerDecisionAt011,
  );
});

test("a thread's backlog and its answered tail are inside the mailbox's own", () => {
  assert.ok(threadBacklogMax <= sessionTurnBacklogMax);
  assert.ok(threadTurnsAnsweredMax <= sessionTurnSeriesMax);
});

test("a full page of threads fits one wire body", () => {
  assert.ok(
    threadsAnsweredMax * nativeHttpPathSegmentCharsMax * 3 +
      threadsAnsweredMax * threadTitleCharsMax <=
      nativeHttpBodyBytesMax,
  );
});

test("a thread entry names its owner, whether it is mine, and how much it holds", () => {
  const parsed = threadEntryResponseSchema.parse(entry);

  assert.equal(parsed.owner, "geoff");
  assert.equal(parsed.mine, true);
  assert.throws(() =>
    threadEntryResponseSchema.parse({ ...entry, mine: undefined }),
  );
  assert.throws(() =>
    threadEntryResponseSchema.parse({ ...entry, state: "Reaped" }),
  );
});

test("a thread entry carries when it moved and whether it is off the rail", () => {
  const parsed = threadEntryResponseSchema.parse(entry);

  assert.equal(parsed.lastActivityAt, "2026-09-05T10:00:00Z");
  assert.equal(parsed.hidden, false);
  for (const missing of ["openedAt", "lastActivityAt", "hidden"])
    assert.throws(() =>
      threadEntryResponseSchema.parse({ ...entry, [missing]: undefined }),
    );
});

test("a rename is bounded by the title column and clears on an empty string", () => {
  assert.equal(threadRenameRequestSchema.parse({ title: "" }).title, "");
  assert.equal(
    threadRenameRequestSchema.parse({ title: "a".repeat(threadTitleCharsMax) })
      .title,
    "a".repeat(threadTitleCharsMax),
  );
  assert.throws(() =>
    threadRenameRequestSchema.parse({
      title: "a".repeat(threadTitleCharsMax + 1),
    }),
  );
  assert.throws(() => threadRenameRequestSchema.parse({ title: "x", who: 1 }));
});

test("hiding a thread says which side of the rail it is on and nothing else", () => {
  assert.equal(threadHideRequestSchema.parse({ hidden: true }).hidden, true);
  assert.throws(() => threadHideRequestSchema.parse({ hidden: "yes" }));
  assert.throws(() =>
    threadHideRequestSchema.parse({ hidden: true, session: "s" }),
  );
});

test("a thread whose owner is gone is named on the wire, not folded away", () => {
  assert.equal(
    threadEntryResponseSchema.parse({
      ...entry,
      owner: undefined,
      state: "Orphaned",
    }).state,
    "Orphaned",
  );
});

test("a thread whose owner's membership is gone still parses", () => {
  const parsed = threadEntryResponseSchema.parse({
    ...entry,
    owner: undefined,
  });

  assert.equal(parsed.owner, undefined);
});

test("a title is carried to its bound and refused past it, by code points", () => {
  const title = "\u{1F9F5}".repeat(threadTitleCharsMax);
  const read = {
    session: "thread-geoff",
    owner: "geoff",
    state: "Open",
    mine: false,
    openedAt: "2026-09-05T09:00:00Z",
    lastActivityAt: "2026-09-05T10:00:00Z",
    hidden: false,
    turns: [turn],
    streams: [],
  };

  assert.equal(
    threadEntryResponseSchema.parse({ ...entry, title }).title,
    title,
  );
  assert.equal(threadResponseSchema.parse({ ...read, title }).title, title);
  assert.equal(threadEntryResponseSchema.parse(entry).title, undefined);
  assert.throws(() =>
    threadEntryResponseSchema.parse({ ...entry, title: `${title}\u{1F9F5}` }),
  );
  assert.throws(() =>
    threadResponseSchema.parse({ ...read, title: `${title}\u{1F9F5}` }),
  );
});

test("a listing longer than one answers with is refused", () => {
  assert.equal(
    threadsResponseSchema.parse({
      threads: Array.from({ length: threadsAnsweredMax }, () => entry),
    }).threads.length,
    threadsAnsweredMax,
  );
  assert.throws(() =>
    threadsResponseSchema.parse({
      threads: Array.from({ length: threadsAnsweredMax + 1 }, () => entry),
    }),
  );
});

test("a turn carries what the member typed and what came back, each inside its column", () => {
  const parsed = threadTurnResponseSchema.parse(turn);

  assert.equal(parsed.input, "what is blocking 42?");
  assert.equal(parsed.result, "the dependency is still failing");
  assert.throws(() =>
    threadTurnResponseSchema.parse({
      ...turn,
      input: "x".repeat(threadTurnRecordedCharsMax + 1),
    }),
  );
  assert.throws(() =>
    threadTurnResponseSchema.parse({
      ...turn,
      result: "x".repeat(sessionTurnResultCharsMax + 1),
    }),
  );
  assert.throws(() =>
    threadTurnResponseSchema.parse({ ...turn, input: undefined }),
  );
});

test("a turn's measurement carries exactly the fields a pod reports", () => {
  const measured = [
    "batchFirst",
    "batchLast",
    "costMicros",
    "durationMs",
    "model",
    "tokens",
    "tools",
  ];

  assert.deepEqual(
    Object.keys(threadTurnResponseSchema.shape).sort(),
    [
      ...measured,
      "failure",
      "input",
      "inputKind",
      "ordinal",
      "result",
      "state",
      "turn",
    ].sort(),
  );
});

test("a thread read carries its mailbox tail and no more of it", () => {
  const read = {
    session: "thread-geoff",
    owner: "geoff",
    state: "Open",
    mine: false,
    openedAt: "2026-09-05T09:00:00Z",
    lastActivityAt: "2026-09-05T10:00:00Z",
    hidden: false,
    turns: [turn],
    streams: [{ stream: "1a2b", batches: 4 }],
  };

  assert.equal(threadResponseSchema.parse(read).turns.length, 1);
  assert.throws(() =>
    threadResponseSchema.parse({
      ...read,
      turns: Array.from({ length: threadTurnsAnsweredMax + 1 }, () => turn),
    }),
  );
  assert.throws(() => threadResponseSchema.parse({ ...read, mine: undefined }));
});

test("a mailbox page names the cursor an older page is asked for with", () => {
  const read = {
    session: "thread-geoff",
    owner: "geoff",
    state: "Open",
    mine: true,
    openedAt: "2026-09-05T09:00:00Z",
    lastActivityAt: "2026-09-05T10:00:00Z",
    hidden: false,
    turns: [turn],
    nextBefore: 1,
    streams: [],
  };

  assert.equal(threadResponseSchema.parse(read).nextBefore, 1);
  assert.equal(
    threadResponseSchema.parse({ ...read, nextBefore: undefined }).nextBefore,
    undefined,
  );
  assert.throws(() => threadResponseSchema.parse({ ...read, nextBefore: -1 }));
});

test("a mailbox answers the page asked for, however long the conversation is", () => {
  assert.equal(
    threadResponseSchema.parse({
      session: "thread-geoff",
      state: "Open",
      mine: true,
      openedAt: "2026-09-05T09:00:00Z",
      lastActivityAt: "2026-09-05T10:00:00Z",
      hidden: false,
      turns: [],
      streams: [],
    }).turns.length,
    0,
  );
  assert.ok(
    threadMessageCharsMax + sessionTurnResultCharsMax > nativeHttpBodyBytesMax,
  );
});

test("a thread's transcript is the session transcript's schema and not a second copy", () => {
  assert.equal(threadTranscriptResponseSchema, sessionTranscriptResponseSchema);
});

test("the message door takes a minted turn and a message inside its bound", () => {
  const message = { turn: "thread-turn-2", message: "why is 42 refused?" };

  assert.equal(threadMessageSchema.parse(message).turn, "thread-turn-2");
  assert.throws(() => threadMessageSchema.parse({ ...message, message: "" }));
  assert.throws(() =>
    threadMessageSchema.parse({
      ...message,
      message: "x".repeat(threadMessageCharsMax + 1),
    }),
  );
  assert.throws(() =>
    threadMessageSchema.parse({ ...message, seeding: "mine" }),
  );
  assert.equal(
    threadMessageAcceptedSchema.parse({ turn: "thread-turn-2", ordinal: 12 })
      .ordinal,
    12,
  );
});

test("a message may name the images it carries, bounded, and none is still a message alone", () => {
  const message = { turn: "thread-turn-2", message: "look at this" };
  const atBound = Array.from(
    { length: threadMessageImagesMax },
    (_unused, index) => `image/png:token-${String(index + 1)}`,
  );

  assert.deepEqual(
    threadMessageSchema.parse({ ...message, images: atBound }).images,
    atBound,
  );
  assert.deepEqual(threadMessageSchema.parse(message).images, undefined);
  assert.throws(() =>
    threadMessageSchema.parse({
      ...message,
      images: [...atBound, "image/png:token-overflow"],
    }),
  );
  assert.throws(() => threadMessageSchema.parse({ ...message, images: [""] }));
  assert.throws(() => threadMessageSchema.parse({ ...message, images: [1] }));
});

test("a message may name the console page it was sent from, and only a page the vocabulary names", () => {
  const message = { turn: "thread-turn-2", message: "what is blocking it?" };

  for (const page of [
    { page: "Tickets" },
    { page: "TicketEdit", ticket: 41 },
    { page: "TicketNew" },
    { page: "TicketNew", from: 12 },
    { page: "TicketNew", draft: 41 },
    { page: "Repository", repository: "github.com/acme/atlas" },
    { page: "Settings", section: "ProjectPlacement" },
    { page: "Settings" },
  ])
    assert.deepEqual(
      threadMessageSchema.parse({ ...message, page }).page,
      page,
    );
  assert.equal(threadMessageSchema.parse(message).page, undefined);
  for (const page of [
    { page: "Thread" },
    { page: "Ticket" },
    { page: "Ticket", ticket: 0 },
    { page: "Ticket", ticket: 41, repository: "github.com/acme/atlas" },
    { page: "TicketNew", from: 12, draft: 41 },
    {
      page: "Repository",
      repository: "github.com/acme\n# What your owner says",
    },
    {
      page: "Repository",
      repository: "r".repeat(repositoryIdentityCharsMax + 1),
    },
    { page: "Settings", section: "Lead" },
  ])
    assert.equal(
      threadMessageSchema.safeParse({ ...message, page }).success,
      false,
      JSON.stringify(page),
    );
});

test("a chat message is a project thread's message less the page, and refuses one", () => {
  const message = {
    turn: "thread-turn-2",
    message: "what is blocking it?",
    images: ["image-1"],
  };
  const page = { page: "TicketEdit", ticket: 41 };
  assert.deepEqual(chatThreadMessageSchema.parse(message), message);
  assert.equal(
    chatThreadMessageSchema.safeParse({ ...message, page }).success,
    false,
  );
  assert.deepEqual(threadMessageSchema.parse({ ...message, page }).page, page);
  assert.equal(
    threadMessageSchema.safeParse({ ...message, seeding: "mine" }).success,
    false,
  );
});

test("a stopped turn is a turn a thread read carries, held or waiting, and no pod can name either ending", () => {
  assert.ok(
    sessionTurnFailureSchema.safeParse({
      turn: turn.turn,
      failure: agentReportedTurnFailures[0],
    }).success,
  );
  for (const failure of ["TurnStopped", "TurnStoppedQueued"]) {
    const stopped = {
      turn: turn.turn,
      ordinal: turn.ordinal,
      inputKind: turn.inputKind,
      input: turn.input,
      state: "Abandoned",
      failure,
    };

    assert.deepEqual(threadTurnResponseSchema.parse(stopped), stopped);
    assert.ok(
      !sessionTurnFailureSchema.safeParse({ turn: turn.turn, failure }).success,
      failure,
    );
  }
});

test("the stop door answers which of its endings this call met, and no other word", () => {
  for (const stopped of threadTurnStops)
    assert.deepEqual(threadTurnStopResponseSchema.parse({ stopped }), {
      stopped,
    });
  assert.deepEqual(threadTurnStops, ["Stopped", "AlreadyEnded"]);
  for (const body of [{}, { stopped: "Ended" }, { stopped: true }])
    assert.throws(() => threadTurnStopResponseSchema.parse(body));
});

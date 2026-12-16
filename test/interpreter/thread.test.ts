import assert from "node:assert/strict";
import test from "node:test";

import {
  nativeHttpPageItemsMax,
  nativeHttpPathSegmentCharsMax,
  repositoryIdentityCharsMax,
  selectorSettingsTextCharsMax,
  sessionTurnInputCharsMax,
  threadMessageCharsMax,
  threadSeedingCharsMax,
  threadSeedingFixedCharsMax,
  threadWakeCharsMax,
} from "../../src/contract/http.ts";
import { allSessionCapabilities } from "../../src/interpreter/agentSession.ts";
import type { Partition } from "../../src/interpreter/projectStore.ts";
import {
  allThreadStandings,
  allThreadJobWakeReasons,
  allThreadTicketWakeReasons,
  allThreadWakeReasons,
  parseThreadWake,
  threadCapabilitiesDefault,
  threadConfigurationStanding,
  memberThreadSystemPrompt,
  threadImagesSection,
  threadNavigateStanding,
  threadOfferStanding,
  threadPurposeStanding,
  threadStoppedStanding,
  threadSeedingText,
  threadStanding,
  threadSystemPrompt,
  threadSystemPromptCharsMax,
  threadTurnInput,
  threadTurnInputCharsMax,
  threadWakeDocument,
  threadWakeText,
  threadWakeVersion,
  type ThreadSeededImage,
} from "../../src/interpreter/thread.ts";
import {
  resolvedThreadStandingRules,
  threadImagesHeading,
  threadImagesRead,
  threadPageHeading,
  threadPageRead,
  threadPageSection,
  threadStandingRulesDefault,
  threadTurnBoundaryHeading,
} from "../../src/contract/threadSeeding.ts";
import {
  ticketReferenceInstruction,
  ticketReferenceSplit,
} from "../../src/contract/ticketReference.ts";

const projectStandingRules = "- You draft, and you do nothing else.";

const partition = { tenant: "acme", project: "atlas" } as unknown as Partition;
const instant = "2026-09-02T12:00:00.000Z";

const wake = () =>
  threadWakeDocument({ wake: "TicketRefused", resource: "42", at: instant });

test("the default roster is capabilities the tree knows, and holds neither of the two withheld", () => {
  for (const capability of threadCapabilitiesDefault)
    assert.ok(
      (allSessionCapabilities as readonly string[]).includes(capability),
      capability,
    );
  const held: readonly string[] = threadCapabilitiesDefault;
  assert.ok(!held.includes("LeadDecision"));
  assert.ok(!held.includes("RepositoryWrite"));
  assert.ok(held.includes("DraftOriginate"));
  assert.ok(held.includes("TicketDispatch"));
  assert.ok(held.includes("ThreadOffer"));
});

test("the wake roster holds exactly the reasons the wake runtime joins and the job host's", () => {
  assert.deepEqual(allThreadTicketWakeReasons, [
    "TicketRefused",
    "RefusalLifted",
    "DraftDeleted",
    "TicketEscalated",
    "TicketCompleted",
    "TicketAbandoned",
  ]);
  assert.deepEqual(allThreadJobWakeReasons, [
    "JobExited",
    "WatchMatched",
    "TimerDue",
    "AttemptEnded",
  ]);
  assert.deepEqual(allThreadWakeReasons, [
    ...allThreadTicketWakeReasons,
    ...allThreadJobWakeReasons,
  ]);
  assert.deepEqual(allThreadStandings, ["Open", "Closed", "Orphaned"]);
});

test("the default standing lets a woken thread act only as far as its owner's instruction reaches", () => {
  assert.match(
    threadStandingRulesDefault,
    /Otherwise originate, revise, release, dispatch or run nothing because of it\./u,
  );
  assert.match(
    threadStandingRulesDefault,
    /A wake is a notice: say what happened, and act on it only as far as an instruction your owner already gave reaches/u,
  );
  assert.match(
    threadStandingRulesDefault,
    /You act through the same commands your owner has in the console, recorded as their act\./u,
  );
});

test("a project's own standing is what stands, and the default stands for the rest", () => {
  assert.equal(
    resolvedThreadStandingRules(projectStandingRules),
    projectStandingRules,
  );
  assert.equal(
    resolvedThreadStandingRules(undefined),
    threadStandingRulesDefault,
  );
});

test("a thread with no membership left stands apart from one that is closed", () => {
  assert.equal(threadStanding({ state: "Open", owner: "geoff" }), "Open");
  assert.equal(threadStanding({ state: "Open", owner: undefined }), "Orphaned");
  assert.equal(threadStanding({ state: "Closed", owner: undefined }), "Closed");
  assert.equal(threadStanding({ state: "Closed", owner: "geoff" }), "Closed");
});

test("a wake document carries the standing rule rather than taking one", () => {
  const document = wake();

  assert.equal(document.version, threadWakeVersion);
  assert.equal(document.wake, "TicketRefused");
  assert.equal(document.resource, "42");
  assert.equal(document.standing, threadStandingRulesDefault);
  assert.deepEqual(parseThreadWake(threadWakeText(document)), document);
});

test("a wake carries the project's own standing where the candidate named one", () => {
  const document = threadWakeDocument({
    wake: "TicketRefused",
    resource: "42",
    at: instant,
    standingRules: projectStandingRules,
  });

  assert.equal(document.standing, projectStandingRules);
  assert.equal(
    parseThreadWake(threadWakeText(document)).standing,
    projectStandingRules,
  );
});

test("every reason in the roster is one a document round-trips", () => {
  for (const reason of allThreadWakeReasons) {
    const document = threadWakeDocument({
      wake: reason,
      resource: "7",
      at: instant,
    });

    assert.equal(parseThreadWake(threadWakeText(document)).wake, reason);
  }
});

test("a wake document with an empty resource or instant is not written at all", () => {
  assert.throws(() =>
    threadWakeDocument({ wake: "DraftDeleted", resource: "", at: instant }),
  );
  assert.throws(() =>
    threadWakeDocument({ wake: "DraftDeleted", resource: "9", at: "" }),
  );
});

test("reading a wake refuses rather than repairs", () => {
  const document = wake();
  const refused = [
    "not json at all",
    JSON.stringify([document]),
    JSON.stringify("a string"),
    JSON.stringify({ ...document, version: threadWakeVersion + 1 }),
    JSON.stringify({ ...document, wake: "TicketInvented" }),
    JSON.stringify({ ...document, resource: "" }),
    JSON.stringify({ ...document, resource: 42 }),
    JSON.stringify({ ...document, at: undefined }),
    JSON.stringify({ ...document, standing: undefined }),
  ];

  for (const text of refused)
    assert.throws(() => parseThreadWake(text), new RegExp("wake"), text);
});

test("a wake larger than the column holds is refused at both ends", () => {
  const past = JSON.stringify({
    ...wake(),
    resource: "4".repeat(threadWakeCharsMax),
  });

  assert.ok(past.length > threadWakeCharsMax);
  assert.throws(() => parseThreadWake(past));
  assert.throws(() =>
    threadWakeText({ ...wake(), resource: "4".repeat(threadWakeCharsMax) }),
  );
});

test("the widest wake a change row can name fits the document bound", () => {
  for (const reason of allThreadWakeReasons) {
    const text = threadWakeText(
      threadWakeDocument({
        wake: reason,
        resource: "r".repeat(nativeHttpPathSegmentCharsMax),
        at: instant,
        standingRules: "\u0001".repeat(selectorSettingsTextCharsMax),
      }),
    );

    assert.ok(text.length <= threadWakeCharsMax, reason);
  }
});

test("the objectives state whose the thread is, what it is for, then its standing rules", () => {
  const prompt = threadSystemPrompt({
    partition,
    owner: "geoff",
    standingRules: threadStandingRulesDefault,
  });

  assert.ok(prompt.includes("geoff"));
  assert.ok(prompt.includes("acme/atlas"));
  assert.ok(prompt.includes(threadPurposeStanding));
  assert.ok(prompt.includes(threadStandingRulesDefault));
  assert.ok(
    prompt.indexOf("geoff") < prompt.indexOf(threadPurposeStanding),
    "the owner is named before the purpose",
  );
  assert.ok(
    prompt.indexOf(threadPurposeStanding) <
      prompt.indexOf(threadStandingRulesDefault),
    "the purpose stands before the rules",
  );
});

test("the objectives carry the project's own standing rules and not the default", () => {
  const prompt = threadSystemPrompt({
    partition,
    owner: "geoff",
    standingRules: projectStandingRules,
  });

  assert.ok(prompt.includes(projectStandingRules));
  assert.ok(!prompt.includes(threadStandingRulesDefault));
});

test("one set of rules composes the same into the objectives and the wake", () => {
  for (const standingRules of [undefined, projectStandingRules]) {
    const carried = parseThreadWake(
      threadWakeText(
        threadWakeDocument({
          wake: "TicketRefused",
          resource: "42",
          at: instant,
          ...(standingRules === undefined ? {} : { standingRules }),
        }),
      ),
    ).standing;

    assert.ok(
      threadSystemPrompt({
        partition,
        owner: "geoff",
        standingRules: resolvedThreadStandingRules(standingRules),
      }).includes(carried),
      "the prompt does not carry the rules the wake does",
    );
  }
});

test("the purpose says the draft is the job and the checkout is for reading", () => {
  assert.match(threadPurposeStanding, /into tickets/u);
  assert.match(threadPurposeStanding, /draft tools/u);
  assert.match(threadPurposeStanding, /never do the work yourself/u);
  assert.match(threadPurposeStanding, /change nothing/u);
  assert.match(threadPurposeStanding, /what you filed/u);
});

test("the purpose lets a thread dispatch, revoke, take or return a ticket on its owner's word and on nothing else", () => {
  assert.match(
    threadPurposeStanding,
    /You dispatch, revoke, take or return a ticket only on your owner's word: their instruction, or their yes to one line from you naming the tickets\./u,
  );
});

test("the purpose lets an instruction to dispatch reach tickets not yet ready, and says which a thread hears of", () => {
  assert.match(
    threadPurposeStanding,
    /An instruction to dispatch can reach tickets not yet ready, as when they ask you to carry an epic through, but you are woken only for tickets filed from this thread, so say so when it reaches others\./u,
  );
});

test("the purpose says releasing starts nothing until someone who may dispatch does, and names no lead", () => {
  assert.match(
    threadPurposeStanding,
    /Releasing starts nothing: a released ticket runs only once someone who may dispatch dispatches it, so say so when you release, and dispatch only on your owner's word\./u,
  );
  assert.doesNotMatch(threadPurposeStanding, /lead/u);
  assert.doesNotMatch(threadStandingRulesDefault, /lead/u);
});

test("the purpose offers a filed draft by default and releases it only on its owner's explicit word", () => {
  assert.match(
    threadPurposeStanding,
    /put it in front of your owner with `offer_release` rather than releasing it/u,
  );
  assert.match(
    threadPurposeStanding,
    /release it yourself only on their explicit word/u,
  );
  assert.doesNotMatch(
    threadPurposeStanding,
    /unless your owner asked to see it first/u,
  );
  assert.match(threadOfferStanding, /A draft you file is offered by default/u);
  assert.match(
    threadOfferStanding,
    /a revocation is offered wherever your owner has not yet said yes/u,
  );
});

test("the objectives tell a thread a configuration is who does the work, and to choose one for each ticket", () => {
  const prompt = threadSystemPrompt({
    partition,
    owner: "geoff",
    standingRules: threadStandingRulesDefault,
  });

  for (const said of [
    /A configuration is also who does the work/u,
    /read each and choose for every ticket/u,
    /the strongest agent for work that needs design judgement/u,
    /a cheaper one for work that is mechanical and fully specified/u,
    /the stronger when unsure/u,
    /names the configuration beside each ticket/u,
    /before anything is released\.$/u,
  ])
    assert.match(threadConfigurationStanding, said);
  assert.ok(prompt.includes(threadConfigurationStanding));
  assert.ok(
    prompt.indexOf(threadPurposeStanding) <
      prompt.indexOf(threadConfigurationStanding),
    "the purpose stands before who does the work",
  );
  assert.ok(
    prompt.indexOf(threadConfigurationStanding) <
      prompt.indexOf(threadStandingRulesDefault),
    "who does the work stands before the rules",
  );
});

test("the objectives tell a thread to say nothing of a turn its owner stopped", () => {
  const prompt = threadSystemPrompt({
    partition,
    owner: "geoff",
    standingRules: threadStandingRulesDefault,
  });

  assert.match(threadStoppedStanding, /A stopped turn is over/u);
  assert.match(threadStoppedStanding, /say nothing of it/u);
  assert.match(threadStoppedStanding, /unless your owner asks/u);
  assert.ok(prompt.includes(threadStoppedStanding));
  assert.ok(
    prompt.indexOf(threadPurposeStanding) <
      prompt.indexOf(threadStoppedStanding),
    "the purpose stands before what is said of a stop",
  );
  assert.ok(
    prompt.indexOf(threadStoppedStanding) <
      prompt.indexOf(threadStandingRulesDefault),
    "what is said of a stop stands before the rules",
  );
});

test("the objectives tell a thread what navigate does and when, and to act on an OfferReply", () => {
  const prompt = threadSystemPrompt({
    partition,
    owner: "geoff",
    standingRules: threadStandingRulesDefault,
  });

  assert.match(
    threadNavigateStanding,
    /`navigate` moves your owner's console/u,
  );
  assert.match(threadNavigateStanding, /call it when/u);
  assert.match(threadNavigateStanding, /still on the page they wrote from/u);
  assert.match(threadOfferStanding, /`offer_release` and `offer_revoke`/u);
  assert.match(threadOfferStanding, /An `OfferReply` turn is their answer/u);
  assert.match(threadOfferStanding, /act on it as their word/u);
  assert.ok(prompt.includes(threadNavigateStanding));
  assert.ok(prompt.includes(threadOfferStanding));
  assert.ok(
    prompt.indexOf(threadPurposeStanding) <
      prompt.indexOf(threadNavigateStanding),
    "the purpose stands before what is said of the offers",
  );
  const member = memberThreadSystemPrompt({ tenant: "acme", owner: "geoff" });
  assert.ok(!member.includes(threadNavigateStanding));
  assert.ok(!member.includes(threadOfferStanding));
});

test("the purpose asks a turn that was asked for a change what it filed, and a question for its answer and an offer only where it shows a want", () => {
  assert.match(
    threadPurposeStanding,
    /A turn asked for a change ends by saying what you filed, or why you filed nothing\.$/u,
  );
  assert.match(
    threadPurposeStanding,
    /A question is answered from what you read, and that answer says nothing about filing: no line that nothing was filed, and no offer to file, unless the question itself shows your owner wants the thing changed, when the answer ends with one line offering to file it\./u,
  );
  assert.doesNotMatch(threadPurposeStanding, /every turn/iu);
});

test("every thread is told the form the console draws a ticket from", () => {
  const objectives = threadSystemPrompt({
    partition,
    owner: "geoff",
    standingRules: threadStandingRulesDefault,
  });

  assert.ok(objectives.includes(ticketReferenceInstruction));
  assert.deepEqual(
    ticketReferenceSplit(objectives).filter(
      (segment) => segment.kind === "Ticket",
    ),
    [{ kind: "Ticket", ticket: 15 }],
  );
});

test("a North Star is named where there is one and no heading where there is none", () => {
  const without = threadSystemPrompt({
    partition,
    owner: "geoff",
    standingRules: threadStandingRulesDefault,
  });
  const with_ = threadSystemPrompt({
    partition,
    owner: "geoff",
    northStar: "ship the console",
    standingRules: threadStandingRulesDefault,
  });

  assert.ok(!without.includes("North Star"));
  assert.ok(with_.includes("ship the console"));
});

test("an owner nobody could have been is refused, and the widest prompt fits", () => {
  assert.throws(() =>
    threadSystemPrompt({
      partition,
      owner: "",
      standingRules: threadStandingRulesDefault,
    }),
  );
  const widest = threadSystemPrompt({
    partition: {
      tenant: "t".repeat(256),
      project: "p".repeat(256),
    } as unknown as Partition,
    owner: "o".repeat(256),
    northStar: "n".repeat(selectorSettingsTextCharsMax),
    standingRules: "s".repeat(selectorSettingsTextCharsMax),
  });

  assert.ok(widest.length <= threadSystemPromptCharsMax);
});

const seededDrafts = (count: number) =>
  Array.from({ length: count }, (_unused, index) => ({
    ticket: index + 1,
    summary: `draft ${String(index + 1)}`,
  }));

const seededImages = (count: number): ThreadSeededImage[] =>
  Array.from({ length: count }, (_unused, index) => ({
    artifact: `image/png:token-${String(index + 1)}`,
    mediaType: "image/png",
  }));

test("the images section names each one's identity and media type, and the tool that reads it", () => {
  const section = threadImagesSection(seededImages(2));

  assert.equal(
    section,
    `${threadImagesHeading}

- image/png:token-1 — image/png — read it with fetch_image
- image/png:token-2 — image/png — read it with fetch_image`,
  );
});

test("a turn with no seeding is the message alone", () => {
  assert.equal(threadTurnInput("what is blocking 42?"), "what is blocking 42?");
  assert.throws(() => threadTurnInput("x".repeat(threadTurnInputCharsMax + 1)));
});

test("a turn naming no image is byte for byte what it was", () => {
  assert.equal(
    threadTurnInput("what is blocking 42?", undefined, []),
    "what is blocking 42?",
  );
  assert.equal(
    threadTurnInput("what is blocking 42?", {
      standingRules: projectStandingRules,
      drafts: [],
    }),
    threadTurnInput(
      "what is blocking 42?",
      { standingRules: projectStandingRules, drafts: [] },
      [],
    ),
  );
});

test("a later turn naming an image opens with the images section and the boundary", () => {
  const images = seededImages(1);

  const input = threadTurnInput("what is blocking 42?", undefined, images);

  assert.equal(
    input,
    `${threadImagesSection(images)}\n\n${threadTurnBoundaryHeading}\n\nwhat is blocking 42?`,
  );
});

test("a first turn naming an image carries the seeding block, then the images section, then the boundary", () => {
  const images = seededImages(1);
  const seeding = {
    standingRules: projectStandingRules,
    drafts: [],
  };

  const input = threadTurnInput("what is blocking 42?", seeding, images);

  assert.equal(
    input,
    `${threadSeedingText(seeding)}\n\n${threadImagesSection(images)}\n\n${threadTurnBoundaryHeading}\n\nwhat is blocking 42?`,
  );
});

test("what a turn's images section names, the contract's reader reads back, with what stood before it", () => {
  const images = seededImages(2);
  const seeding = {
    standingRules: projectStandingRules,
    drafts: [],
  };
  const block = `${threadSeedingText(seeding)}\n\n${threadImagesSection(images)}`;

  assert.deepEqual(threadImagesRead(block), {
    before: threadSeedingText(seeding),
    artifacts: images.map((image) => image.artifact),
  });
  assert.deepEqual(threadImagesRead(threadImagesSection(images)), {
    before: "",
    artifacts: images.map((image) => image.artifact),
  });
  assert.deepEqual(threadImagesRead(threadSeedingText(seeding)), {
    before: threadSeedingText(seeding),
    artifacts: [],
  });
});

test("a turn whose images section names a fetch path is read back the same", () => {
  const seeding = {
    standingRules: projectStandingRules,
    drafts: [],
  };
  const recorded = `${threadImagesHeading}

- image/png:token-1 — image/png — fetch at /api/v1/tenants/acme/projects/atlas/artifacts/image%2Fpng%3Atoken-1
- image/gif:token-2 — image/gif — fetch at /api/v1/tenants/acme/projects/atlas/artifacts/image%2Fgif%3Atoken-2`;

  assert.deepEqual(
    threadImagesRead(`${threadSeedingText(seeding)}\n\n${recorded}`),
    {
      before: threadSeedingText(seeding),
      artifacts: ["image/png:token-1", "image/gif:token-2"],
    },
  );
  assert.deepEqual(threadImagesRead(recorded), {
    before: "",
    artifacts: ["image/png:token-1", "image/gif:token-2"],
  });
});

test("the images section is never shed", () => {
  const images = seededImages(1);

  const input = threadTurnInput(
    "x".repeat(threadMessageCharsMax),
    {
      northStar: "ship the console",
      standingRules: projectStandingRules,
      drafts: seededDrafts(nativeHttpPageItemsMax),
    },
    images,
  );

  assert.ok(input.includes(threadImagesSection(images)));
});

test("an input that cannot fit the images section once everything sheddable is shed is refused", () => {
  assert.throws(() =>
    threadTurnInput(
      "x".repeat(threadTurnInputCharsMax),
      undefined,
      seededImages(1),
    ),
  );
});

const widestPage = {
  page: "Repository",
  repository: "r".repeat(repositoryIdentityCharsMax),
} as const;

test("the page section names the page, then each thing on it, a line each", () => {
  assert.equal(
    threadPageSection({ page: "TicketEdit", ticket: 41 }),
    `${threadPageHeading}\n\n- page: TicketEdit\n- ticket: 41`,
  );
  assert.equal(
    threadPageSection({ page: "TicketNew", draft: 7 }),
    `${threadPageHeading}\n\n- page: TicketNew\n- draft: 7`,
  );
  assert.equal(
    threadPageSection({ page: "TicketNew", from: undefined }),
    `${threadPageHeading}\n\n- page: TicketNew`,
  );
  assert.equal(
    threadPageSection({ page: "Tickets" }),
    `${threadPageHeading}\n\n- page: Tickets`,
  );
});

test("the page line comes first however the page was built", () => {
  assert.equal(
    threadPageSection({ ticket: 41, page: "Ticket" }),
    `${threadPageHeading}\n\n- page: Ticket\n- ticket: 41`,
  );
  assert.equal(
    threadPageSection({ section: "WorkspaceRunners", page: "Settings" }),
    `${threadPageHeading}\n\n- page: Settings\n- section: WorkspaceRunners`,
  );
});

test("a later turn sent from a page opens with the page section and the boundary", () => {
  const page = { page: "Ticket", ticket: 41 } as const;

  assert.equal(
    threadTurnInput("what is blocking it?", undefined, undefined, page),
    `${threadPageSection(page)}\n\n${threadTurnBoundaryHeading}\n\nwhat is blocking it?`,
  );
});

test("a first turn sent from a page carries the seeding block, the page, the images, then the boundary", () => {
  const page = { page: "Ticket", ticket: 41 } as const;
  const images = seededImages(1);
  const seeding = {
    standingRules: projectStandingRules,
    drafts: [],
  };

  const input = threadTurnInput("what is blocking it?", seeding, images, page);
  const block = input.slice(
    0,
    input.lastIndexOf(`\n\n${threadTurnBoundaryHeading}`),
  );

  assert.equal(
    input,
    `${threadSeedingText(seeding)}\n\n${threadPageSection(page)}\n\n${threadImagesSection(images)}\n\n${threadTurnBoundaryHeading}\n\nwhat is blocking it?`,
  );
  const read = threadImagesRead(block);
  assert.deepEqual(read, {
    before: `${threadSeedingText(seeding)}\n\n${threadPageSection(page)}`,
    artifacts: images.map((image) => image.artifact),
  });
  assert.deepEqual(threadPageRead(read.before), {
    before: threadSeedingText(seeding),
    page,
  });
});

test("the page section is never shed, and one that cannot fit is refused", () => {
  const input = threadTurnInput(
    "x".repeat(threadMessageCharsMax),
    {
      northStar: "ship the console",
      standingRules: projectStandingRules,
      drafts: seededDrafts(nativeHttpPageItemsMax),
    },
    undefined,
    widestPage,
  );

  assert.ok(input.includes(threadPageSection(widestPage)));
  assert.throws(() =>
    threadTurnInput(
      "x".repeat(threadTurnInputCharsMax),
      undefined,
      undefined,
      widestPage,
    ),
  );
});

test("a first turn puts the seeding block in front of the message", () => {
  const input = threadTurnInput("what is blocking 42?", {
    northStar: "ship the console",
    standingRules: threadStandingRulesDefault,
    drafts: seededDrafts(2),
  });

  assert.ok(input.endsWith("what is blocking 42?"));
  assert.ok(input.indexOf("ship the console") < input.indexOf("draft 1"));
  assert.ok(input.includes(threadStandingRulesDefault));
});

test("a first turn writes the boundary between the block and the message", () => {
  const input = threadTurnInput("what is blocking 42?", {
    standingRules: projectStandingRules,
    drafts: [],
  });

  assert.equal(
    input,
    `${threadSeedingText({
      standingRules: projectStandingRules,
      drafts: [],
    })}\n\n${threadTurnBoundaryHeading}\n\nwhat is blocking 42?`,
  );
  assert.equal(input.split(threadTurnBoundaryHeading).length, 2);
});

test("the drafts shed oldest first", () => {
  const filler = "d".repeat(Math.ceil(threadTurnInputCharsMax / 8));
  const drafts = Array.from({ length: 32 }, (_unused, index) => ({
    ticket: index + 1,
    summary: `[${String(index + 1)}]${filler}`,
  }));
  const message = "x".repeat(threadMessageCharsMax);

  const input = threadTurnInput(message, {
    standingRules: threadStandingRulesDefault,
    drafts,
  });

  assert.ok(input.length <= threadTurnInputCharsMax);
  assert.ok(!input.includes(`[1]${filler}`), "the oldest draft survived");
  assert.ok(input.includes(`[32]${filler}`), "the newest draft was shed");
});

test("the North Star and the standing rules are never shed", () => {
  const input = threadTurnInput("x".repeat(threadMessageCharsMax), {
    northStar: "ship the console",
    standingRules: projectStandingRules,
    drafts: seededDrafts(nativeHttpPageItemsMax),
  });

  assert.ok(input.includes("ship the console"));
  assert.ok(input.includes(projectStandingRules));
});

test("an input that cannot fit with everything sheddable shed is refused", () => {
  assert.throws(() =>
    threadTurnInput("x".repeat(threadTurnInputCharsMax), {
      northStar: "n".repeat(selectorSettingsTextCharsMax),
      standingRules: threadStandingRulesDefault,
      drafts: [],
    }),
  );
});

test("both settings texts at the bound the route accepts still compose", () => {
  const northStar = "n".repeat(selectorSettingsTextCharsMax);
  const standingRules = "s".repeat(selectorSettingsTextCharsMax);

  const input = threadTurnInput(
    "x".repeat(threadMessageCharsMax),
    {
      northStar,
      standingRules,
      drafts: seededDrafts(nativeHttpPageItemsMax),
    },
    undefined,
    widestPage,
  );

  assert.ok(input.includes(northStar));
  assert.ok(input.includes(standingRules));
  assert.ok(input.includes(threadPageSection(widestPage)));
  assert.ok(input.length <= threadTurnInputCharsMax);
  assert.ok(
    input.length <= sessionTurnInputCharsMax,
    "the widest first turn is a turn the session plane will not hand a pod",
  );
});

test("what the seeding weighs beyond its two texts is inside the named ceiling", () => {
  const headings = `${threadSeedingText({
    northStar: "",
    standingRules: "",
    drafts: [{ ticket: 1, summary: "" }],
  })}\n\n${threadPageSection(widestPage)}\n\n${threadTurnBoundaryHeading}\n\n`;

  assert.ok(headings.includes("open drafts"));
  assert.ok(headings.length <= threadSeedingFixedCharsMax);
  assert.equal(
    threadSeedingCharsMax,
    selectorSettingsTextCharsMax * 2 + threadSeedingFixedCharsMax,
  );
});

test("the seeding block omits the sections it has nothing for", () => {
  const bare = threadSeedingText({
    standingRules: projectStandingRules,
    drafts: [],
  });

  assert.ok(!bare.includes("North Star"));
  assert.ok(!bare.includes("open drafts"));
  assert.ok(!bare.includes("Standing against"));
  assert.ok(bare.includes(projectStandingRules));
});

test("the composed block is character for character what it was", () => {
  const composed = threadSeedingText({
    northStar: "Ship the console.",
    standingRules: threadStandingRulesDefault,
    drafts: [{ ticket: 7, summary: "the rail" }],
  });

  assert.equal(
    composed,
    `# North Star

Ship the console.

# Your open drafts

- 7 — the rail

# How you act on this project

${threadStandingRulesDefault}`,
  );
});

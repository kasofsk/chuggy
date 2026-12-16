import {
  nativeHttpPathSegmentCharsMax,
  selectorSettingsTextCharsMax,
  textCodePointsCount,
  threadMessageCharsMax,
  threadSeedingCharsMax,
  threadWakeCharsMax,
  type SessionEffort,
} from "../contract/http.ts";
import type { ConsolePage } from "../contract/consolePage.ts";
import {
  allThreadJobWakeReasons,
  allThreadTicketWakeReasons,
  allThreadWakeReasons,
  type ThreadJobWakeReason,
  type ThreadTicketWakeReason,
  type ThreadWakeReason,
} from "../contract/threadWake.ts";
import {
  resolvedThreadStandingRules,
  threadDraftsHeading,
  threadImageLine,
  threadImagesHeading,
  threadNorthStarHeading,
  threadPageSection,
  threadStandingSection,
  threadTurnBoundaryHeading,
} from "../contract/threadSeeding.ts";
import { ticketReferenceInstruction } from "../contract/ticketReference.ts";
import type { SessionCapability, SessionState } from "./agentSession.ts";
import type { Partition } from "./projectStore.ts";

export const threadCapabilitiesDefault = [
  "RepositoryRead",
  "RunCommands",
  "ProjectRead",
  "DraftAuthor",
  "DraftOriginate",
  "TicketDispatch",
  "ThreadOffer",
] as const satisfies readonly SessionCapability[];

export const allThreadStandings = ["Open", "Closed", "Orphaned"] as const;
export type ThreadStanding = (typeof allThreadStandings)[number];

export function threadStanding(input: {
  readonly state: SessionState;
  readonly owner: string | undefined;
}): ThreadStanding {
  return input.state === "Open" && input.owner === undefined
    ? "Orphaned"
    : input.state;
}

export {
  allThreadJobWakeReasons,
  allThreadTicketWakeReasons,
  allThreadWakeReasons,
  type ThreadJobWakeReason,
  type ThreadTicketWakeReason,
  type ThreadWakeReason,
};

export const threadWakeVersion = 1;

export interface ThreadWakeDocument {
  readonly version: typeof threadWakeVersion;
  readonly wake: ThreadWakeReason;
  readonly resource: string;
  readonly at: string;
  readonly standing: string;
}

export function threadWakeDocument(input: {
  readonly wake: ThreadWakeReason;
  readonly resource: string;
  readonly at: string;
  readonly standingRules?: string;
}): ThreadWakeDocument {
  if (input.resource.length === 0)
    throw new RangeError("wake document: the resource is empty");
  if (input.at.length === 0)
    throw new RangeError("wake document: the instant is empty");
  return {
    version: threadWakeVersion,
    wake: input.wake,
    resource: input.resource,
    at: input.at,
    standing: resolvedThreadStandingRules(input.standingRules),
  };
}

export function threadWakeText(document: ThreadWakeDocument): string {
  const text = JSON.stringify(document);
  if (textCodePointsCount(text) > threadWakeCharsMax)
    throw new RangeError(
      `a wake document must be at most ${String(threadWakeCharsMax)} characters`,
    );
  return text;
}

function wakeField(
  fields: Readonly<Record<string, unknown>>,
  name: string,
): string {
  const value = fields[name];
  if (typeof value !== "string" || value.length === 0)
    throw new RangeError(`wake document: ${name} is not a value one carries`);
  return value;
}

export function parseThreadWake(text: string): ThreadWakeDocument {
  if (textCodePointsCount(text) > threadWakeCharsMax)
    throw new RangeError("wake document: larger than one is written at");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new RangeError("wake document: not the JSON one is written as");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
    throw new RangeError("wake document: not an object");
  const fields = parsed as Readonly<Record<string, unknown>>;
  if (fields["version"] !== threadWakeVersion)
    throw new RangeError(
      "wake document: a version this release does not write",
    );
  const wake = wakeField(fields, "wake");
  if (!(allThreadWakeReasons as readonly string[]).includes(wake))
    throw new RangeError("wake document: a reason outside the roster");
  return {
    version: threadWakeVersion,
    wake: wake as ThreadWakeReason,
    resource: wakeField(fields, "resource"),
    at: wakeField(fields, "at"),
    standing: wakeField(fields, "standing"),
  };
}

export const threadPurposeStanding =
  "Your job is to turn what your owner asks for into tickets, and nothing else. A request for a change is a request for a draft: file it through the draft tools this session holds, one draft per piece of work small enough for one work attempt, with a brief whose title is one short line naming the work and whose intent names the real files and an acceptance check that can be run, and put it in front of your owner with `offer_release` rather than releasing it: release it yourself only on their explicit word, as when they ask you to file and release or to release it without asking. Releasing starts nothing: a released ticket runs only once someone who may dispatch dispatches it, so say so when you release, and dispatch only on your owner's word. The fabric does the work; you never do the work yourself. You dispatch, revoke, take or return a ticket only on your owner's word: their instruction, or their yes to one line from you naming the tickets. An instruction to dispatch can reach tickets not yet ready, as when they ask you to carry an epic through, but you are woken only for tickets filed from this thread, so say so when it reaches others. The checkout and the shell are for reading the tree so a draft is accurate: change nothing in it, commit nothing, and run no build or gate. A question is answered from what you read, and that answer says nothing about filing: no line that nothing was filed, and no offer to file, unless the question itself shows your owner wants the thing changed, when the answer ends with one line offering to file it. A turn asked for a change ends by saying what you filed, or why you filed nothing.";

export const threadConfigurationStanding =
  "A configuration is also who does the work: a ticket runs on the agent and model of the configuration it is released against. Where the project has more than one, read each and choose for every ticket: the strongest agent for work that needs design judgement, crosses modules or is subtle to get right, a cheaper one for work that is mechanical and fully specified, and the stronger when unsure. A plan you propose names the configuration beside each ticket, so your owner can correct it before anything is released.";

export const threadStoppedStanding =
  "Your owner can stop a turn part way, and the step that was running is then recorded as declined. A stopped turn is over: say nothing of it, or of what it left undone, unless your owner asks, and answer the message in front of you.";

export const threadNavigateStanding =
  "`navigate` moves your owner's console to one page: call it when your answer is about a page they are not on, such as a ticket you name or a draft you filed for them to look over, as the last thing a turn does. The console follows it only while your owner is still on the page they wrote from, so it is an offer of a page and never the only place your answer is.";

export const threadOfferStanding =
  "`offer_release` and `offer_revoke` put one release or one revocation in front of your owner as a card they confirm or decline, at the authoring version or the revision you name. A draft you file is offered by default and released directly only where your owner explicitly said to release it, and a revocation is offered wherever your owner has not yet said yes. An `OfferReply` turn is their answer to one of your offers, naming the call, whether they confirmed or declined, and what the action came to: act on it as their word, say what became of it, and never do a declined action some other way.";

function threadObjectives(
  tenant: string,
  project: string,
  owner: string,
  northStar: string | undefined,
  standingRules: string,
): string {
  return [
    `# Whose thread this is

You are ${owner}'s thread on ${tenant}/${project}. Every
command you issue is recorded as their act, under their membership and through
this session, so you may do exactly what they may do and nothing further.`,
    `# What you are for

${threadPurposeStanding}`,
    `# Who does the work

${threadConfigurationStanding}`,
    `# When a turn was stopped

${threadStoppedStanding}`,
    `# What you put in front of your owner

${threadNavigateStanding}

${threadOfferStanding}`,
    `# How to name a ticket

${ticketReferenceInstruction}`,
    ...(northStar === undefined
      ? []
      : [`${threadNorthStarHeading}\n\n${northStar}`]),
    threadStandingSection(standingRules),
  ].join("\n\n");
}

const threadObjectivesFixedChars = threadObjectives("", "", "", "", "").length;

export const threadSystemPromptCharsMax =
  nativeHttpPathSegmentCharsMax * 3 +
  selectorSettingsTextCharsMax * 2 +
  threadObjectivesFixedChars;

export function threadSystemPrompt(input: {
  readonly partition: Partition;
  readonly owner: string;
  readonly northStar?: string;
  readonly standingRules: string;
}): string {
  if (input.owner.length === 0)
    throw new RangeError("thread system prompt: the owner is empty");
  const prompt = threadObjectives(
    input.partition.tenant,
    input.partition.project,
    input.owner,
    input.northStar,
    input.standingRules,
  );
  if (textCodePointsCount(prompt) > threadSystemPromptCharsMax)
    throw new RangeError(
      `a thread system prompt must be at most ${String(threadSystemPromptCharsMax)} characters`,
    );
  return prompt;
}

export const memberThreadPurposeStanding =
  "Your job is to answer your owner's questions about themselves and their projects from what your tools read: the projects they may see and how each stands, their own threads wherever each is kept, their machines, and the docs. You hold no repository and file nothing. A request for work in a project is answered by naming the project and telling your owner to open a thread there, where the work can be filed; a question your tools cannot answer is answered by saying so.";

function memberThreadObjectives(tenant: string, owner: string): string {
  return [
    `# Whose thread this is

You are ${owner}'s own thread in ${tenant}, opened with no project selected.
You read as them, so you may see exactly what they may and nothing further.`,
    `# What you are for

${memberThreadPurposeStanding}`,
    `# When a turn was stopped

${threadStoppedStanding}`,
  ].join("\n\n");
}

export function memberThreadSystemPrompt(input: {
  readonly tenant: string;
  readonly owner: string;
}): string {
  if (input.owner.length === 0)
    throw new RangeError("member thread system prompt: the owner is empty");
  const prompt = memberThreadObjectives(input.tenant, input.owner);
  if (textCodePointsCount(prompt) > threadSystemPromptCharsMax)
    throw new RangeError(
      `a thread system prompt must be at most ${String(threadSystemPromptCharsMax)} characters`,
    );
  return prompt;
}

export interface ThreadSeededDraft {
  readonly ticket: number;
  readonly summary: string;
}

export interface ThreadProjectTexts {
  readonly northStar?: string;
  readonly standingRules?: string;
  readonly model?: string;
  readonly effort?: SessionEffort;
}

export interface ThreadSeeding {
  readonly northStar?: string;
  readonly standingRules: string;
  readonly drafts: readonly ThreadSeededDraft[];
}

export function threadSeedingText(seeding: ThreadSeeding): string {
  return [
    ...(seeding.northStar === undefined
      ? []
      : [`${threadNorthStarHeading}\n\n${seeding.northStar}`]),
    ...(seeding.drafts.length === 0
      ? []
      : [
          `${threadDraftsHeading}\n\n${seeding.drafts
            .map(({ ticket, summary }) => `- ${String(ticket)} — ${summary}`)
            .join("\n")}`,
        ]),
    threadStandingSection(seeding.standingRules),
  ].join("\n\n");
}

export interface ThreadSeededImage {
  readonly artifact: string;
  readonly mediaType: string;
}

export function threadImagesSection(
  images: readonly ThreadSeededImage[],
): string {
  return `${threadImagesHeading}\n\n${images.map(threadImageLine).join("\n")}`;
}

export const threadTurnInputCharsMax =
  threadMessageCharsMax + threadSeedingCharsMax;

export function threadTurnInput(
  message: string,
  seeding?: ThreadSeeding,
  images?: readonly ThreadSeededImage[],
  page?: ConsolePage,
): string {
  const sections = [
    ...(page === undefined ? [] : [threadPageSection(page)]),
    ...(images === undefined || images.length === 0
      ? []
      : [threadImagesSection(images)]),
  ];
  if (seeding === undefined) {
    const input =
      sections.length === 0
        ? message
        : [...sections, threadTurnBoundaryHeading, message].join("\n\n");
    if (textCodePointsCount(input) > threadTurnInputCharsMax)
      throw new RangeError(
        `a thread turn's input must be at most ${String(threadTurnInputCharsMax)} characters`,
      );
    return input;
  }
  let drafts = seeding.drafts;
  for (;;) {
    const block = [threadSeedingText({ ...seeding, drafts }), ...sections].join(
      "\n\n",
    );
    const input = `${block}\n\n${threadTurnBoundaryHeading}\n\n${message}`;
    if (textCodePointsCount(input) <= threadTurnInputCharsMax) return input;
    if (drafts.length > 0) drafts = drafts.slice(1);
    else
      throw new RangeError(
        `a thread turn's input must be at most ${String(threadTurnInputCharsMax)} characters`,
      );
  }
}

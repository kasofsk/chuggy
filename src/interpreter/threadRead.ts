import {
  nativeHttpPageItemsMax,
  textCodePointsCount,
  threadMessageCharsMax,
  threadMessageImagesMax,
  threadOpenKeyCharsMax,
  threadOpenKeyPattern,
  threadTitleCharsMax,
  threadTurnsAnsweredMax,
  threadsAnsweredMax,
  type SessionEffort,
} from "../contract/http.ts";
import { consolePageSchema } from "../contract/consolePage.ts";
import type { ConsolePage } from "../contract/consolePage.ts";
import { threadOfferReplySchema } from "../contract/threadOffers.ts";
import type { ThreadOfferReply } from "../contract/threadOffers.ts";
import type { PlacementRoute } from "../contract/rosters.ts";
import { resolvedThreadStandingRules } from "../contract/threadSeeding.ts";
import type {
  SessionCapability,
  SessionId,
  SessionScope,
  SessionState,
  SessionTurnFailure,
  SessionTurnId,
  SessionTurnInputKind,
  SessionTurnMeasured,
  SessionTurnState,
} from "./agentSession.ts";
import {
  asProjectArtifactId,
  type ProjectArtifactPort,
} from "./finalizerPreparation.ts";
import type { Authority } from "./operationInbox.ts";
import type { Principal } from "./principal.ts";
import type { Partition, ProjectId, TenantId } from "./projectStore.ts";
import { projectArtifactFetched } from "./projectArtifact.ts";
import type { PublicInstant } from "./publicResource.ts";
import type { SessionStoreStreamRow } from "./sessionPlane.ts";
import {
  threadStanding,
  type ThreadProjectTexts,
  type ThreadSeededDraft,
  type ThreadSeededImage,
  type ThreadSeeding,
  type ThreadStanding,
} from "./thread.ts";

export interface ThreadRecord {
  readonly session: SessionId;
  readonly principal: Principal;
  readonly state: SessionState;
  readonly turns: number;
  readonly agentReference?: string;
  readonly firstMessage?: string;
  readonly memberTitle?: string;
  readonly openedAt: PublicInstant;
  readonly lastActivityAt: PublicInstant;
  readonly hidden: boolean;
}

export interface MemberThreadRecord extends ThreadRecord {
  readonly project: ProjectId;
  readonly scope: SessionScope;
}

export interface ThreadTurnRecord {
  readonly turn: SessionTurnId;
  readonly ordinal: number;
  readonly inputKind: SessionTurnInputKind;
  readonly state: SessionTurnState;
  readonly input: string;
  readonly result?: string;
  readonly failure?: SessionTurnFailure;
  readonly measured?: SessionTurnMeasured;
  readonly batchFirst?: number;
  readonly batchLast?: number;
}

export interface ThreadMailboxQuery {
  readonly before?: number;
  readonly limit: number;
}

export interface ThreadStandingRecord {
  readonly thread: ThreadRecord;
  readonly turns: readonly ThreadTurnRecord[];
  readonly nextBefore?: number;
  readonly streams: readonly SessionStoreStreamRow[];
  readonly jobsStanding: boolean;
  readonly chatHostCapabilities?: readonly SessionCapability[];
}

declare const threadOpenKeyBrand: unique symbol;

export type ThreadOpenKey = string & { readonly [threadOpenKeyBrand]: true };

export function asThreadOpenKey(value: string): ThreadOpenKey {
  if (
    value.length === 0 ||
    textCodePointsCount(value) > threadOpenKeyCharsMax ||
    !threadOpenKeyPattern.test(value)
  )
    throw new RangeError(
      `a thread open key is between 1 and ${String(threadOpenKeyCharsMax)} letters, digits, hyphens and underscores`,
    );
  return value as ThreadOpenKey;
}

export type ThreadOpened =
  | {
      readonly opened: "Opened" | "AlreadyOpen";
      readonly thread: ThreadRecord;
    }
  | { readonly opened: "ThreadLimitReached"; readonly threadsMax: number };

export type ThreadClosed =
  | {
      readonly closed: "Closed" | "AlreadyClosed";
      readonly thread: ThreadRecord;
    }
  | { readonly closed: "NoThread" };

export type ThreadRenamed =
  | { readonly renamed: "Renamed"; readonly thread: ThreadRecord }
  | { readonly renamed: "NoThread" };

export type ThreadHidden =
  | { readonly hidden: "Hidden" | "Shown"; readonly thread: ThreadRecord }
  | { readonly hidden: "NoThread" };

export type ThreadTurnStopped =
  | "Stopped"
  | "AlreadyEnded"
  | "NoThread"
  | "NotYourThread"
  | "Closed"
  | "NoTurn";

export type ThreadMessageEnqueued =
  | {
      readonly enqueued: "Enqueued" | "AlreadyEnqueued";
      readonly ordinal: number;
    }
  | {
      readonly enqueued: "NoThread" | "NotYourThread" | "Closed" | "Backlogged";
    };

export interface ThreadStore {
  threads(
    partition: Partition,
    reader: Principal,
    limit: number,
  ): Promise<readonly ThreadRecord[]>;
  open(input: {
    readonly partition: Partition;
    readonly principal: Principal;
    readonly session: SessionId;
    readonly key: ThreadOpenKey;
    readonly systemPrompt: string;
    readonly credentialSlot: string;
    readonly model?: string;
    readonly effort?: SessionEffort;
  }): Promise<ThreadOpened>;
  openUnscoped(input: {
    readonly partition: Partition;
    readonly principal: Principal;
    readonly session: SessionId;
    readonly key: ThreadOpenKey;
    readonly systemPrompt: string;
    readonly credentialSlot: string;
  }): Promise<ThreadOpened>;
  memberThreads(input: {
    readonly tenant: TenantId;
    readonly principal: Principal;
    readonly limit: number;
  }): Promise<readonly MemberThreadRecord[]>;
  standing(input: {
    readonly partition: Partition;
    readonly session: SessionId;
    readonly query: ThreadMailboxQuery;
  }): Promise<ThreadStandingRecord | undefined>;
  enqueueMessage(input: {
    readonly partition: Partition;
    readonly principal: Principal;
    readonly session: SessionId;
    readonly turn: SessionTurnId;
    readonly input: string;
    readonly route: PlacementRoute;
  }): Promise<ThreadMessageEnqueued>;
  enqueueOfferReply(input: {
    readonly partition: Partition;
    readonly principal: Principal;
    readonly session: SessionId;
    readonly turn: SessionTurnId;
    readonly input: string;
    readonly route: PlacementRoute;
  }): Promise<ThreadMessageEnqueued>;
  stopTurn(input: {
    readonly partition: Partition;
    readonly principal: Principal;
    readonly session: SessionId;
    readonly turn: SessionTurnId;
  }): Promise<ThreadTurnStopped>;
  close(input: {
    readonly partition: Partition;
    readonly session: SessionId;
  }): Promise<ThreadClosed>;
  rename(input: {
    readonly partition: Partition;
    readonly session: SessionId;
    readonly title: string;
  }): Promise<ThreadRenamed>;
  hide(input: {
    readonly partition: Partition;
    readonly session: SessionId;
    readonly hidden: boolean;
  }): Promise<ThreadHidden>;
}

export interface ThreadSessionMint {
  session(): SessionId;
}

export interface ThreadSeedingRead {
  projectTexts(partition: Partition): Promise<ThreadProjectTexts>;
  drafts(
    partition: Partition,
    author: Authority,
    limit: number,
  ): Promise<readonly ThreadSeededDraft[]>;
}

export interface ThreadEntry {
  readonly session: SessionId;
  readonly owner?: string;
  readonly state: ThreadStanding;
  readonly mine: boolean;
  readonly turns: number;
  readonly agentReference?: string;
  readonly title?: string;
  readonly openedAt: PublicInstant;
  readonly lastActivityAt: PublicInstant;
  readonly hidden: boolean;
}

export type ThreadsRead =
  | { readonly result: "NotFound" }
  | { readonly result: "Found"; readonly threads: readonly ThreadEntry[] };

export type ThreadRead =
  | { readonly result: "NotFound" }
  | {
      readonly result: "Found";
      readonly thread: ThreadEntry;
      readonly turns: readonly ThreadTurnRecord[];
      readonly nextBefore?: number;
      readonly streams: readonly SessionStoreStreamRow[];
      readonly jobsStanding: boolean;
      readonly chatHostCapabilities?: readonly SessionCapability[];
    };

export type ThreadOpening =
  | { readonly result: "NotFound" }
  | { readonly result: "HostedRunsNotGranted" }
  | { readonly result: "NoRunner" }
  | { readonly result: "ThreadLimitReached"; readonly threadsMax: number }
  | {
      readonly result: "Opened" | "AlreadyOpen";
      readonly thread: ThreadEntry;
    };

export type ThreadClosing =
  | { readonly result: "NotFound" }
  | {
      readonly result: "Closed" | "AlreadyClosed";
      readonly thread: ThreadEntry;
    };

export type ThreadRenaming =
  | { readonly result: "NotFound" }
  | { readonly result: "NotYourThread" }
  | { readonly result: "Renamed"; readonly thread: ThreadEntry };

export type ThreadHiding =
  | { readonly result: "NotFound" }
  | { readonly result: "NotYourThread" }
  | { readonly result: "Hidden" | "Shown"; readonly thread: ThreadEntry };

export type ThreadMessageSent =
  | { readonly result: "NotFound" }
  | { readonly result: "NotYourThread" }
  | { readonly result: "Closed" }
  | { readonly result: "HostedRunsNotGranted" }
  | { readonly result: "NoRunner" }
  | { readonly result: "TooLarge"; readonly charsMax: number }
  | { readonly result: "Backlogged"; readonly retryAfterSeconds: number }
  | { readonly result: "ImageUnknown" }
  | { readonly result: "ImagesUnavailable"; readonly retryAfterSeconds: number }
  | {
      readonly result: "Sent" | "AlreadySent";
      readonly turn: SessionTurnId;
      readonly ordinal: number;
    };

export type ThreadOfferReplied = Exclude<
  ThreadMessageSent,
  { readonly result: "TooLarge" | "ImageUnknown" | "ImagesUnavailable" }
>;

export type ThreadTurnStopping =
  | { readonly result: "NotFound" }
  | { readonly result: "NotYourThread" }
  | { readonly result: "Closed" }
  | { readonly result: "Stopped" | "AlreadyEnded" };

export function threadTurnStopping(
  stopped: ThreadTurnStopped,
): ThreadTurnStopping {
  return stopped === "NoThread" || stopped === "NoTurn"
    ? { result: "NotFound" }
    : { result: stopped };
}

export function threadMessageSent(
  enqueued: ThreadMessageEnqueued,
  turn: SessionTurnId,
): ThreadOfferReplied {
  switch (enqueued.enqueued) {
    case "NoThread":
      return { result: "NotFound" };
    case "NotYourThread":
      return { result: "NotYourThread" };
    case "Closed":
      return { result: enqueued.enqueued };
    case "Backlogged":
      return {
        result: "Backlogged",
        retryAfterSeconds: threadBacklogRetrySeconds,
      };
    case "Enqueued":
    case "AlreadyEnqueued":
      return {
        result: enqueued.enqueued === "Enqueued" ? "Sent" : "AlreadySent",
        turn,
        ordinal: enqueued.ordinal,
      };
  }
}

export const threadBacklogRetrySeconds = 60;

export const threadSeededDraftsMax = nativeHttpPageItemsMax;

function threadTitleDerived(firstMessage: string): string | undefined {
  const line = firstMessage
    .split("\n")
    .map((each) => each.trim())
    .find((each) => each.length > 0);
  if (line === undefined) return undefined;
  const collapsed = line.replace(/\s+/gu, " ");
  const title = [...collapsed].slice(0, threadTitleCharsMax).join("").trimEnd();
  if (textCodePointsCount(title) > threadTitleCharsMax)
    throw new RangeError("a thread title is cut to its bound");
  return title;
}

export function threadTitle(named: {
  readonly memberTitle?: string;
  readonly firstMessage?: string;
}): string | undefined {
  if (named.memberTitle !== undefined) return named.memberTitle;
  return named.firstMessage === undefined
    ? undefined
    : threadTitleDerived(named.firstMessage);
}

export function threadEntry(
  record: ThreadRecord,
  principal: Principal,
  owner: string | undefined,
): ThreadEntry {
  const title = threadTitle(record);
  return {
    session: record.session,
    ...(owner === undefined ? {} : { owner }),
    state: threadStanding({ state: record.state, owner }),
    mine: record.principal === principal,
    turns: record.turns,
    ...(record.agentReference === undefined
      ? {}
      : { agentReference: record.agentReference }),
    ...(title === undefined ? {} : { title }),
    openedAt: record.openedAt,
    lastActivityAt: record.lastActivityAt,
    hidden: record.hidden,
  };
}

export function checkedThreadsLimit(limit: number): number {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > threadsAnsweredMax)
    throw new RangeError(
      `a thread listing answers between 1 and ${String(threadsAnsweredMax)} threads`,
    );
  return limit;
}

export function checkedThreadMailboxQuery(
  query: ThreadMailboxQuery,
): ThreadMailboxQuery {
  if (
    !Number.isSafeInteger(query.limit) ||
    query.limit < 1 ||
    query.limit > threadTurnsAnsweredMax
  )
    throw new RangeError(
      `a mailbox page holds between 1 and ${String(threadTurnsAnsweredMax)} turns`,
    );
  if (
    query.before !== undefined &&
    (!Number.isSafeInteger(query.before) || query.before < 1)
  )
    throw new RangeError("a mailbox cursor must be a turn ordinal");
  return query;
}

export function checkedThreadMessage(message: string): string {
  if (message.length === 0)
    throw new RangeError("a thread message must not be empty");
  if (textCodePointsCount(message) > threadMessageCharsMax)
    throw new RangeError(
      `a thread message must be at most ${String(threadMessageCharsMax)} characters`,
    );
  return message;
}

export function checkedThreadMessageImages(
  images: readonly string[],
): readonly string[] {
  if (images.length > threadMessageImagesMax)
    throw new RangeError(
      `a thread message names at most ${String(threadMessageImagesMax)} images`,
    );
  return images;
}

export function checkedThreadMessagePage(
  page: ConsolePage | undefined,
): ConsolePage | undefined {
  if (page !== undefined && !consolePageSchema.safeParse(page).success)
    throw new RangeError("a thread message names a page the console does not");
  return page;
}

export function checkedThreadOfferReply(
  reply: ThreadOfferReply,
): ThreadOfferReply {
  if (!threadOfferReplySchema.safeParse(reply).success)
    throw new RangeError("an offer reply is not one the contract reads");
  return reply;
}

export type ThreadMessageImagesChecked =
  | {
      readonly checked: "Images";
      readonly images: readonly ThreadSeededImage[];
    }
  | { readonly checked: "Unknown" }
  | { readonly checked: "Unavailable"; readonly retryAfterSeconds: number };

export async function threadMessageImages(
  store: ProjectArtifactPort,
  partition: Partition,
  images: readonly string[],
): Promise<ThreadMessageImagesChecked> {
  const named: ThreadSeededImage[] = [];
  for (const raw of images) {
    const artifact = asProjectArtifactId(raw);
    const fetched = await projectArtifactFetched(store, partition, artifact);
    if (fetched.fetched === "NotFound") return { checked: "Unknown" };
    if (fetched.fetched === "Unavailable")
      return {
        checked: "Unavailable",
        retryAfterSeconds: fetched.retryAfterSeconds,
      };
    named.push({ artifact, mediaType: fetched.mediaType });
  }
  return { checked: "Images", images: named };
}

export async function threadSeeding(
  seeding: ThreadSeedingRead,
  partition: Partition,
  author: Authority,
): Promise<ThreadSeeding> {
  const texts = await seeding.projectTexts(partition);
  const drafts = await seeding.drafts(partition, author, threadSeededDraftsMax);
  return {
    ...(texts.northStar === undefined ? {} : { northStar: texts.northStar }),
    standingRules: resolvedThreadStandingRules(texts.standingRules),
    drafts,
  };
}

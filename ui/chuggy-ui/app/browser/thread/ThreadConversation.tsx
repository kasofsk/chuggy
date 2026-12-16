import { useMemo, useState } from "react";
import type { ReactNode } from "react";

import type { ConsolePage } from "../../../../../src/contract/consolePage.ts";
import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type { ThreadResponse } from "../../../../../src/contract/responses.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import {
  conversationExchanges,
  conversationExchangeSent,
  conversationExchangesStood,
  conversationExchangesStopped,
  conversationExchangesWaiting,
  conversationExchangesWithSent,
  conversationSeenNothing,
  conversationSeenWith,
  conversationWatchedNothing,
  conversationWatchedWith,
} from "../../core/conversation.ts";
import type {
  ConversationExchange,
  ConversationItem,
  ConversationRecord,
  ConversationTurn,
} from "../../core/conversation.ts";
import {
  conversationExchangesLive,
  conversationItemsHeard,
  conversationLiveHeardUnder,
  conversationLiveNothing,
  conversationLiveStoppedHeard,
  conversationLiveTurns,
  conversationLiveTurnsHeard,
  conversationStoredBlocks,
} from "../../core/conversationLive.ts";
import type { ConversationLiveHeld } from "../../core/conversationLive.ts";
import {
  sessionStreamBatches,
  sessionStreamListed,
  sessionStreamReplaced,
  sessionTranscriptReached,
} from "../../core/sessionTranscript.ts";
import type { SessionTranscriptHeld } from "../../core/sessionTranscript.ts";
import {
  sessionConversationItems,
  sessionConversationTurns,
} from "../../core/sessionConversation.ts";
import { threadHomeOf } from "../../core/threadHome.ts";
import type { ThreadHome } from "../../core/threadHome.ts";
import {
  threadStoreDue,
  threadTakesMessages,
  threadTurnsEnded,
  threadTurnsWait,
  threadWriting,
} from "../../core/threads.ts";
import type { ThreadDoor } from "../../core/threads.ts";
import { projectAbilityRefused } from "../../core/projectAbilities.ts";
import type { ThreadCleared } from "../../core/threadCommands.ts";
import type { ProjectAbilities } from "../../core/projectAbilities.ts";
import { Conversation } from "../conversation/Conversation.tsx";
import type { ConversationProps } from "../conversation/Conversation.tsx";
import type { ConversationComposerProps } from "../conversation/ConversationComposer.tsx";
import { useSessionTranscript } from "./useSessionTranscript.ts";
import type { SessionTranscriptWalk } from "./useSessionTranscript.ts";
import { useProjectAbilities, ViewOnlyNotice } from "../projectAbilities.tsx";
import { useThreadImage } from "./threadImage.tsx";
import { ThreadNavigateFollowed } from "./ThreadNavigate.tsx";
import { useThreadOfferDrawn } from "./ThreadOfferCard.tsx";
import { useThreadCommands } from "./threadCommands.tsx";
import { useThreadLive } from "./threadLive.ts";
import { useConversationMentions } from "./threadMentions.ts";
import {
  useMemberThreadDoor,
  useMemberThreadSend,
  useThreadDoor,
  useThreadSend,
} from "./threadSend.tsx";
import type { ThreadSendHeld, ThreadSendInput } from "./threadSend.tsx";

function useTurnsNamed(turns: readonly string[]): ReadonlySet<string> {
  const named = JSON.stringify(turns);
  return useMemo(
    () => new Set(JSON.parse(named) as readonly string[]),
    [named],
  );
}

function useHeardUnder(
  heard: readonly (readonly [message: string, turn: string])[],
): ReadonlyMap<string, string> {
  const named = JSON.stringify(heard);
  return useMemo(
    () => new Map(JSON.parse(named) as readonly [string, string][]),
    [named],
  );
}

function useItemsHeard(
  items: readonly ConversationItem[],
  heard: ConversationLiveHeld,
  stopping: ReadonlySet<string>,
): readonly ConversationItem[] {
  const written = heard.written;
  const stopped =
    heard.writing.turn !== undefined && stopping.has(heard.writing.turn);
  const writing = stopped ? heard.writing : conversationLiveNothing.writing;
  const longer = useMemo(
    () => conversationLiveStoppedHeard({ writing, written }, stopping),
    [writing, written, stopping],
  );
  return useMemo(() => conversationItemsHeard(items, longer), [items, longer]);
}

function useThreadRecord(
  thread: ThreadResponse,
  items: readonly ConversationItem[],
  turns: readonly ConversationTurn[],
  reached: boolean,
): ConversationRecord {
  const [seen, setSeen] = useState(conversationSeenNothing);
  const next = useMemo(
    () => conversationSeenWith(seen, items, turns, reached),
    [seen, items, turns, reached],
  );
  if (next !== seen) setSeen(next);
  const replaced = sessionStreamReplaced(thread);
  return useMemo(() => ({ seen: next, replaced }), [next, replaced]);
}

interface ThreadExchanges {
  readonly exchanges: readonly ConversationExchange[];
  readonly joined: readonly string[];
}

const threadJoinedNone: readonly string[] = [];

function useThreadExchanges(
  home: ThreadHome,
  thread: ThreadResponse,
  walked: SessionTranscriptWalk,
  stops: Pick<ThreadSendHeld, "stopping" | "takenBack">,
): ThreadExchanges {
  const held = walked.held;
  const stream = thread.agentReference;
  const listed = sessionStreamListed(thread);
  const turned = threadStoreDue(thread);
  const kept = useMemo(
    () => sessionConversationItems({ held, stream, listed, turned }),
    [held, stream, listed, turned],
  );
  const turns = useMemo(
    () => sessionConversationTurns(thread.turns),
    [thread.turns],
  );
  const stored = useMemo(() => conversationStoredBlocks(kept), [kept]);
  const reached =
    !walked.reading &&
    sessionTranscriptReached(held, sessionStreamBatches(thread));
  const heard = useThreadLive({
    home,
    session: thread.session,
    open: threadWriting(thread),
    turns,
    reached,
    known: reached ? stored.messages.length : undefined,
    stopping: stops.stopping,
    takenBack: stops.takenBack,
  });
  const items = useItemsHeard(kept, heard, stops.stopping);
  const live = conversationLiveTurns(heard, stored);
  const heardTurns = useTurnsNamed(conversationLiveTurnsHeard(live));
  const heardUnder = useHeardUnder(conversationLiveHeardUnder(heard));
  const record = useThreadRecord(thread, items, turns, reached);
  const exchanges = useMemo(
    () => conversationExchanges(items, turns, heardTurns, heardUnder, record),
    [items, turns, heardTurns, heardUnder, record],
  );
  return {
    exchanges: conversationExchangesLive(exchanges, live),
    joined: heard.rejoined ?? threadJoinedNone,
  };
}

function useThreadStood(
  exchanges: readonly ConversationExchange[],
  reading: boolean,
  joined: readonly string[],
): readonly ConversationExchange[] {
  const [watched, setWatched] = useState(conversationWatchedNothing);
  const next = conversationWatchedWith(
    watched,
    exchanges,
    !reading && document.visibilityState !== "hidden",
    joined,
  );
  if (next !== watched) setWatched(next);
  return conversationExchangesStood(exchanges, next);
}

function threadFoot(
  abilities: ProjectAbilities,
  composer: ConversationComposerProps,
): Pick<ConversationProps, "composer" | "unsendable"> {
  return projectAbilityRefused(abilities, "mutate")
    ? { unsendable: <ViewOnlyNotice /> }
    : { composer };
}

interface ThreadConversationProps {
  readonly thread: ThreadResponse;
  readonly named?: boolean;
  readonly beside?: ((held: SessionTranscriptHeld) => ReactNode) | undefined;
  readonly unavailable?: ReactNode;
}

function threadSendMade(
  props: ThreadConversationProps,
): Omit<ThreadSendInput, "partition" | "page"> {
  const { thread } = props;
  return {
    session: thread.session,
    takes: threadTakesMessages(thread),
    listed: thread.turns.map((turn) => turn.turn),
    ended: threadTurnsEnded(thread),
  };
}

export function ThreadConversation(
  props: ThreadConversationProps & {
    readonly partition: PartitionIdentity;
    readonly page?: ConsolePage | undefined;
    readonly clear?: ((session: string) => Promise<ThreadCleared>) | undefined;
    readonly navigates?: boolean | undefined;
  },
): ReactNode {
  const sends = useThreadSend({
    ...threadSendMade(props),
    partition: props.partition,
    page: props.page,
  });
  const mentions = useConversationMentions(props.partition);
  const commands = useThreadCommands({
    partition: props.partition,
    thread: props.thread,
    sending: sends.sending.length,
    clear: props.clear,
  });
  const image = useThreadImage(props.partition);
  const offer = useThreadOfferDrawn(props.partition, props.thread);
  const door = useThreadDoor(props.partition);
  const abilities = useProjectAbilities(props.partition);
  return (
    <ThreadConversationAt
      {...props}
      home={threadHomeOf(props.partition)}
      sends={sends}
      door={door}
      foot={(composer) =>
        threadFoot(abilities, { ...composer, mentions, commands })
      }
      image={image}
      offer={offer}
      navigates={props.navigates === true}
    />
  );
}

export function MemberThreadConversation(
  props: ThreadConversationProps & { readonly tenant: string },
): ReactNode {
  const sends = useMemberThreadSend({
    ...threadSendMade(props),
    tenant: props.tenant,
  });
  const door = useMemberThreadDoor(props.tenant);
  return (
    <ThreadConversationAt
      {...props}
      home={{ scope: "Member", tenant: props.tenant }}
      sends={sends}
      door={door}
      foot={(composer) => ({ composer })}
    />
  );
}

function threadFootDrawn(
  foot: Pick<ConversationProps, "composer" | "unsendable">,
  unavailable: ReactNode,
): Pick<ConversationProps, "composer" | "unsendable"> {
  return unavailable === undefined || foot.composer?.holds === true
    ? foot
    : { unsendable: unavailable };
}

function useThreadSent(
  home: ThreadHome,
  thread: ThreadResponse,
  walked: SessionTranscriptWalk,
  sends: ThreadSendHeld,
): {
  readonly exchanges: readonly ConversationExchange[];
  readonly reading: boolean;
} {
  const sent = useMemo(
    () => sends.sending.map(conversationExchangeSent),
    [sends.sending],
  );
  const drawn = useThreadExchanges(home, thread, walked, sends);
  const [read, setRead] = useState(false);
  if (!walked.reading && !read) setRead(true);
  const exchanges = useThreadStood(
    conversationExchangesStopped(
      conversationExchangesWithSent(drawn.exchanges, sent),
      sends.stopping,
    ),
    walked.reading && !read,
    drawn.joined,
  );
  return { exchanges, reading: walked.reading && !read };
}

function ThreadConversationAt(
  props: ThreadConversationProps & {
    readonly home: ThreadHome;
    readonly sends: ThreadSendHeld;
    readonly door: ThreadDoor;
    readonly foot: (
      composer: ConversationComposerProps,
    ) => Pick<ConversationProps, "composer" | "unsendable">;
    readonly image?: (artifact: string) => ReactNode;
    readonly offer?: ConversationProps["offer"];
    readonly navigates?: boolean;
  },
): ReactNode {
  const text = useCopyText();
  const { thread, home, sends, door } = props;
  const walked = useSessionTranscript({
    of: { thread: thread.session, home },
    stream: thread.agentReference,
    highWaterBatch: sessionStreamBatches(thread),
  });
  const { exchanges, reading } = useThreadSent(home, thread, walked, sends);
  return (
    <>
      <div
        role="region"
        aria-label={text({ id: "chat-conversation" })}
        data-fills-page
        className="min-h-0 min-w-0 flex-1"
      >
        {props.navigates === true ? (
          <ThreadNavigateFollowed
            home={home}
            thread={thread}
            exchanges={exchanges}
          />
        ) : null}
        <Conversation
          exchanges={
            thread.mine && threadTurnsWait(door)
              ? conversationExchangesWaiting(exchanges)
              : exchanges
          }
          {...threadFootDrawn(
            thread.mine
              ? props.foot({
                  ...sends.composer,
                  focusOnMount: props.named === true,
                })
              : {},
            props.unavailable,
          )}
          reading={reading}
          {...(props.image === undefined ? {} : { image: props.image })}
          {...(props.offer === undefined ? {} : { offer: props.offer })}
          paced
          pane
        />
      </div>
      {props.beside?.(walked.held)}
    </>
  );
}

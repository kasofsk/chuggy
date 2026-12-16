import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { partitionPath } from "../../../../../src/contract/http.ts";
import type { ConsolePage } from "../../../../../src/contract/consolePage.ts";
import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type { ThreadEntryResponse } from "../../../../../src/contract/responses.ts";
import {
  chatPaneDefaulted,
  chatPaneHeaderDoor,
  chatPaneHolding,
  chatPaneStripped,
  chatPaneToggled,
  chatPaneUnhosted,
} from "../../core/chatPane.ts";
import type { ChatPaneHeaderDoor, ChatPaneState } from "../../core/chatPane.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import {
  conversationExchangeSent,
  conversationExchangesStopped,
} from "../../core/conversation.ts";
import { projectAbilityRefused } from "../../core/projectAbilities.ts";
import { threadTurnsEnded } from "../../core/threads.ts";
import type { ThreadDoor, ThreadSend } from "../../core/threads.ts";
import { threadsQuery } from "../../core/sessionQueries.ts";
import type { ThreadCleared } from "../../core/threadCommands.ts";
import { threadHomeOf } from "../../core/threadHome.ts";
import { usePanelState } from "../api.ts";
import { ConsoleWriteRefusedWords } from "../consoleWrite.tsx";
import { PanelUnready } from "../DataPanel.tsx";
import { Conversation } from "../conversation/Conversation.tsx";
import { useProjectAbilities, ViewOnlyNotice } from "../projectAbilities.tsx";
import { ThreadConversation } from "../thread/ThreadConversation.tsx";
import { SessionRunnerNotice } from "../sessionPlacement.tsx";
import { useThreadCommands } from "../thread/threadCommands.tsx";
import {
  ThreadUnhostedNotice,
  useThreadDoor,
  useThreadSend,
} from "../thread/threadSend.tsx";
import { threadSendKeptListed } from "../thread/threadSends.ts";
import { useThread } from "../thread/threadRead.ts";
import { Button } from "../ui/Button.tsx";
import { Notice } from "../ui/Notice.tsx";
import { useConsoleDispatch, useConsoleSelector } from "../store.ts";
import type { ChatPanePlacement } from "../../core/chatPane.ts";
import { useChatPane } from "./chatPaneHeld.ts";
import { useChatPaneStart } from "./chatPaneStart.ts";
import type { ChatPaneStarting } from "./chatPaneStart.ts";
import {
  chatPaneDefaultHeldAt,
  chatPanePickedAt,
  chatPaneReadAt,
  chatPaneRecordAt,
  chatPaneStayedAt,
} from "./chatPanes.ts";
import {
  ChatPaneHeaderRow,
  ChatPaneIcon,
  ChatPaneIconButton,
} from "./chatPaneIcons.tsx";
import { ChatPaneHeader } from "./ChatPaneHeader.tsx";

function useChatPaneThreads(
  partition: PartitionIdentity,
): readonly ThreadEntryResponse[] | undefined {
  const state = usePanelState(threadsQuery(partition));
  return state.state === "Ready" ? state.value.threads : undefined;
}

function ChatPaneStartDoor(props: {
  readonly partition: PartitionIdentity;
  readonly header: ChatPaneHeaderDoor;
}): ReactNode {
  return (
    <>
      {props.header.runner === undefined ? null : (
        <ChatPaneHeaderRow>
          <SessionRunnerNotice
            partition={props.partition}
            short={props.header.runner}
          />
        </ChatPaneHeaderRow>
      )}
      {props.header.unhosted ? (
        <ChatPaneHeaderRow>
          <ThreadUnhostedNotice />
        </ChatPaneHeaderRow>
      ) : null}
    </>
  );
}

function ChatPaneStartControl(props: {
  readonly starting: ChatPaneStarting;
}): ReactNode {
  const text = useCopyText();
  const { busy, started } = props.starting;
  return (
    <ChatPaneIconButton
      glyph="new"
      label={text({ id: "chat-start" })}
      busy={busy}
      disabled={busy}
      onClick={started}
    />
  );
}

function ChatPaneStartSaid(props: {
  readonly partition: PartitionIdentity;
  readonly starting: ChatPaneStarting;
  readonly header: ChatPaneHeaderDoor;
}): ReactNode {
  const { refused } = props.starting;
  return (
    <>
      {refused === null ? null : (
        <ChatPaneHeaderRow>
          <Notice tone="danger" inline>
            <ConsoleWriteRefusedWords refused={refused} />
          </Notice>
        </ChatPaneHeaderRow>
      )}
      <ChatPaneStartDoor partition={props.partition} header={props.header} />
    </>
  );
}

type ChatPaneClear = ((session: string) => Promise<ThreadCleared>) | undefined;

function ChatPaneThread(props: {
  readonly partition: PartitionIdentity;
  readonly session: string;
  readonly named: boolean;
  readonly page: ConsolePage | undefined;
  readonly clear: ChatPaneClear;
}): ReactNode {
  const state = useThread(props.partition, props.session);
  if (state.state !== "Ready") return <PanelUnready state={state} />;
  return (
    <ThreadConversation
      partition={props.partition}
      thread={state.value}
      named={props.named}
      page={props.page}
      clear={props.clear}
      navigates
    />
  );
}

function ChatPaneConversation(props: {
  readonly className: string;
  readonly children: ReactNode;
}): ReactNode {
  const text = useCopyText();
  return (
    <div
      role="region"
      aria-label={text({ id: "chat-conversation" })}
      className={props.className}
    >
      {props.children}
    </div>
  );
}

function ChatPaneUnsendable(props: {
  readonly children: ReactNode;
}): ReactNode {
  return (
    <ChatPaneConversation className="grid min-h-0 min-w-0 flex-1 content-end px-4 pb-4">
      {props.children}
    </ChatPaneConversation>
  );
}

function ChatPaneOpening(props: {
  readonly partition: PartitionIdentity;
  readonly session: string;
  readonly stopping: ReadonlySet<string>;
  readonly unsettled: boolean;
  readonly onRead: () => void;
}): ReactNode {
  const state = useThread(props.partition, props.session);
  const ended = state.state === "Ready" ? threadTurnsEnded(state.value) : [];
  const awaited = [...props.stopping].some((turn) => !ended.includes(turn));
  const read = state.state !== "Pending" && !awaited && !props.unsettled;
  const onRead = props.onRead;
  useEffect(() => {
    if (read) onRead();
  }, [read, onRead]);
  return null;
}

function ChatPaneFirst(props: {
  readonly partition: PartitionIdentity;
  readonly unhosted: boolean;
  readonly opening: string | undefined;
  readonly onStarted: () => void;
  readonly onRead: () => void;
  readonly page: ConsolePage | undefined;
  readonly clear: ChatPaneClear;
}): ReactNode {
  const [typed, setTyped] = useState(false);
  const sends = useThreadSend({
    partition: props.partition,
    session: undefined,
    takes: true,
    onStarted: props.onStarted,
    page: props.page,
  });
  const commands = useThreadCommands({
    partition: props.partition,
    thread: undefined,
    sending: sends.sending.length,
    clear: props.clear,
  });
  const composer = sends.composer;
  if (composer.back !== undefined && !typed) setTyped(true);
  const sent = useMemo(
    () => sends.sending.map(conversationExchangeSent),
    [sends.sending],
  );
  const opening =
    props.opening === undefined ? null : (
      <ChatPaneOpening
        partition={props.partition}
        session={props.opening}
        stopping={sends.stopping}
        unsettled={sends.unsettled}
        onRead={props.onRead}
      />
    );
  if (props.unhosted && !typed)
    return (
      <>
        {opening}
        <ChatPaneUnsendable>
          <ThreadUnhostedNotice />
        </ChatPaneUnsendable>
      </>
    );
  return (
    <ChatPaneConversation className="min-h-0 min-w-0 flex-1">
      {opening}
      <Conversation
        exchanges={conversationExchangesStopped(sent, sends.stopping)}
        composer={{
          ...composer,
          onEdit: (text) => {
            setTyped(text !== "");
            composer.onEdit?.(text);
          },
          commands,
        }}
        pane
      />
    </ChatPaneConversation>
  );
}

function ChatPaneStrip(props: {
  readonly placement: ChatPanePlacement;
}): ReactNode {
  const text = useCopyText();
  const held = useChatPane();
  return (
    <div
      className="chat-strip bg-surface-1"
      data-placement={props.placement.toLowerCase()}
    >
      <Button
        variant="quiet"
        size="sm"
        expanded={false}
        onClick={() => {
          held.moveTo(chatPaneToggled(held.state));
        }}
      >
        <ChatPaneIcon
          glyph={`expand${props.placement}`}
          label={text({ id: "chat-expand" })}
        />
        <span aria-hidden="true" className="chat-strip-name">
          {text({ id: "chat-strip" })}
        </span>
      </Button>
    </div>
  );
}

function chatPaneThreadDrawn(
  session: string | undefined,
  starting: boolean,
): session is string {
  return session !== undefined && !starting;
}

function ChatPaneBody(props: {
  readonly partition: PartitionIdentity;
  readonly session: string | undefined;
  readonly named: boolean;
  readonly starting: boolean;
  readonly viewOnly: boolean;
  readonly unhosted: boolean;
  readonly opening: string | undefined;
  readonly onStarted: () => void;
  readonly onRead: () => void;
  readonly page: ConsolePage | undefined;
  readonly clear: ChatPaneClear;
}): ReactNode {
  if (chatPaneThreadDrawn(props.session, props.starting))
    return (
      <ChatPaneThread
        key={props.session}
        partition={props.partition}
        session={props.session}
        named={props.named}
        page={props.page}
        clear={props.clear}
      />
    );
  if (props.viewOnly)
    return (
      <ChatPaneUnsendable>
        <ViewOnlyNotice />
      </ChatPaneUnsendable>
    );
  return (
    <ChatPaneFirst
      key={partitionPath(props.partition)}
      partition={props.partition}
      unhosted={props.unhosted}
      opening={props.opening}
      onStarted={props.onStarted}
      onRead={props.onRead}
      page={props.page}
      clear={props.clear}
    />
  );
}

function useChatPaneDoor(partition: PartitionIdentity): {
  readonly door: ThreadDoor;
  readonly refusal: ThreadSend;
  readonly met: (refusal: ThreadSend) => void;
} {
  const door = useThreadDoor(partition);
  const [refusal, setRefusal] = useState<ThreadSend>({ send: "Idle" });
  return { door, refusal, met: setRefusal };
}

function useChatPaneOpenHeld(partition: PartitionIdentity): {
  readonly threads: readonly ThreadEntryResponse[] | undefined;
  readonly holding: string | undefined;
  readonly named: boolean;
  readonly starting: boolean;
  readonly opening: string | undefined;
  readonly chose: (session: string) => void;
  readonly stayed: () => void;
  readonly read: () => void;
} {
  const threads = useChatPaneThreads(partition);
  const [named, setNamed] = useState(false);
  const dispatch = useConsoleDispatch();
  const record = useConsoleSelector((state) =>
    chatPaneRecordAt(state, partition),
  );
  if (record.opening !== undefined && !named) setNamed(true);
  const { tenant, project } = partition;
  useEffect(() => {
    if (threads === undefined) return;
    const home = threadHomeOf({ tenant, project });
    dispatch(threadSendKeptListed(home, threads));
  }, [threads, dispatch, tenant, project]);
  const held = record.defaulted;
  const defaulted = chatPaneDefaulted(threads, held);
  useEffect(() => {
    if (defaulted === held) return;
    dispatch(chatPaneDefaultHeldAt({ partition, session: defaulted }));
  }, [defaulted, held, dispatch, partition]);
  const read = useCallback(() => {
    dispatch(chatPaneReadAt({ tenant, project }));
  }, [dispatch, tenant, project]);
  return {
    threads,
    holding: chatPaneHolding(threads, record.picked, held),
    named,
    starting: record.starting,
    opening: record.opening,
    chose: (session) => {
      dispatch(chatPanePickedAt({ partition, session }));
      setNamed(true);
    },
    stayed: () => {
      dispatch(chatPaneStayedAt(partition));
    },
    read,
  };
}

interface ChatPaneOpenProps {
  readonly partition: PartitionIdentity;
  readonly chat: ChatPaneState;
  readonly page: ConsolePage | undefined;
}

function ChatPaneSection(props: {
  readonly reading: boolean;
  readonly children: ReactNode;
}): ReactNode {
  const text = useCopyText();
  return (
    <aside
      aria-label={text({ id: "chat-region" })}
      className={`chat-open bg-surface-1 relative grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] overflow-hidden ${props.reading ? "chat-reading" : ""}`}
    >
      {props.children}
    </aside>
  );
}

function ChatPaneOpen(props: ChatPaneOpenProps): ReactNode {
  const pane = useChatPaneOpenHeld(props.partition);
  const door = useChatPaneDoor(props.partition);
  const { threads, holding } = pane;
  const held = threads?.find((thread) => thread.session === holding);
  const drawn = chatPaneThreadDrawn(holding, pane.starting);
  const viewOnly = projectAbilityRefused(
    useProjectAbilities(props.partition),
    "mutate",
  );
  const starting = useChatPaneStart({
    partition: props.partition,
    drawn: !viewOnly,
    onOpened: (session) => {
      pane.chose(session);
      door.met({ send: "Idle" });
    },
    onRefused: (refusal) => {
      door.met(refusal);
      pane.stayed();
    },
  });
  return (
    <ChatPaneSection reading={props.chat.presentation === "Full"}>
      <ChatPaneHeader
        partition={props.partition}
        thread={held}
        viewOnly={viewOnly}
        placement={props.chat.placement}
        start={viewOnly ? null : <ChatPaneStartControl starting={starting} />}
        said={
          viewOnly ? null : (
            <ChatPaneStartSaid
              partition={props.partition}
              starting={starting}
              header={chatPaneHeaderDoor(door.door, drawn, held, door.refusal)}
            />
          )
        }
        history={{ threads, session: holding, onChoose: pane.chose }}
      />
      <div className="bg-surface-0 grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]">
        <ChatPaneBody
          partition={props.partition}
          session={holding}
          named={pane.named}
          starting={pane.starting}
          viewOnly={viewOnly}
          unhosted={chatPaneUnhosted(door.door, door.refusal)}
          opening={pane.opening}
          onStarted={() => {
            door.met({ send: "Idle" });
          }}
          onRead={pane.read}
          page={props.page}
          clear={viewOnly ? undefined : starting.cleared}
        />
      </div>
    </ChatPaneSection>
  );
}

export function ChatPane(props: {
  readonly partition: PartitionIdentity;
  readonly chat: ChatPaneState;
  readonly page?: ConsolePage | undefined;
}): ReactNode {
  return chatPaneStripped(props.chat) ? (
    <ChatPaneStrip placement={props.chat.placement} />
  ) : (
    <ChatPaneOpen
      key={partitionPath(props.partition)}
      partition={props.partition}
      chat={props.chat}
      page={props.page}
    />
  );
}

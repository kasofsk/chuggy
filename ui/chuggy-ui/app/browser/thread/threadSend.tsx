import { useCallback, useEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";

import {
  imageMediaTypes,
  threadMessageCharsMax,
  threadMessageImagesMax,
} from "../../../../../src/contract/http.ts";
import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type { ConsolePage } from "../../../../../src/contract/consolePage.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import { copyOrDataText } from "../../core/copy.ts";
import { memberChatDoor } from "../../core/memberChat.ts";
import { hostedRunsQuery } from "../../core/projectQueries.ts";
import { chatHostQuery } from "../../core/tenantQueries.ts";
import { threadHomeOf } from "../../core/threadHome.ts";
import type { ThreadHome } from "../../core/threadHome.ts";
import {
  threadKeptClosed,
  threadRefusalLine,
  threadSendingWithout,
  threadSendRecordName,
  threadSendShown,
  threadSendStanding,
} from "../../core/threads.ts";
import type {
  ThreadDoor,
  ThreadKept,
  ThreadSend,
  ThreadSending,
} from "../../core/threads.ts";
import type { SessionRunnerShort } from "../../core/sessionRunners.ts";
import { usePanelAnswers, usePanelState } from "../api.ts";
import type {
  ConversationComposerProps,
  ConversationSent,
} from "../conversation/Conversation.tsx";
import {
  ChatHostNotice,
  SessionRunnerNotice,
  useSessionPlacement,
  useSessionPlacementReads,
} from "../sessionPlacement.tsx";
import { useDraftSavedBeforeSend } from "../editor/draftSaveBeforeSend.tsx";
import { useChatHost } from "../settings/MyChatHost.tsx";
import { useConsoleDispatch, useConsoleSelector } from "../store.ts";
import { Notice } from "../ui/Notice.tsx";
import {
  threadSendAt,
  threadSendIdledAt,
  threadSendKeptAttached,
  threadSendKeptClosed,
  threadSendKeptTaken,
  threadSendListedAt,
  threadSendPressed,
  threadStopPressed,
} from "./threadSends.ts";

export function useThreadDoor(partition: PartitionIdentity): ThreadDoor {
  const hosted = usePanelState(hostedRunsQuery(partition));
  const placement = useSessionPlacement(partition);
  const reads = useSessionPlacementReads(partition);
  const read = placement.state === "Ready" ? placement.value : undefined;
  return {
    route: read?.thread.route,
    granted: hosted.state === "Ready" ? hosted.value.granted : undefined,
    runner: read?.runners.mine,
    reads,
  };
}

export function useMemberThreadDoor(tenant: string): ThreadDoor {
  const host = useChatHost(tenant);
  const reads = usePanelAnswers(chatHostQuery(tenant).queryKey);
  return memberChatDoor(host, reads);
}

export function ThreadUnhostedNotice(): ReactNode {
  const text = useCopyText();
  return (
    <Notice tone="parked" inline detail={text({ id: "chat-unhosted" })}>
      <span className="text-ink-3">
        {" · "}
        {text({ id: "chat-unhosted-granted" })}
      </span>
    </Notice>
  );
}

export function ThreadRunnerNotice(props: {
  readonly home: ThreadHome;
  readonly short: SessionRunnerShort;
}): ReactNode {
  const { home } = props;
  return home.scope === "Project" ? (
    <SessionRunnerNotice partition={home.partition} short={props.short} />
  ) : (
    <ChatHostNotice tenant={home.tenant} short={props.short} />
  );
}

function ThreadSendNote(props: {
  readonly home: ThreadHome;
  readonly send: ThreadSend;
}): ReactNode {
  const text = useCopyText();
  const send = props.send;
  switch (send.send) {
    case "Idle":
    case "Sending":
    case "Sent":
      return null;
    case "Unhosted":
      return <ThreadUnhostedNotice />;
    case "NoRunner":
    case "RunnerOffline":
      return <ThreadRunnerNotice home={props.home} short={send.send} />;
    case "Waiting":
    case "Ended":
      return (
        <Notice tone="parked" inline detail={copyOrDataText(text, send.why)} />
      );
    case "Refused":
      return (
        <Notice tone="danger" inline detail={text(threadRefusalLine(send))} />
      );
  }
}

export interface ThreadSendHeld {
  readonly composer: ConversationComposerProps;
  readonly sending: readonly ThreadSending[];
  readonly stopping: ReadonlySet<string>;
  readonly takenBack: number;
  readonly unsettled: boolean;
}

const threadSendAttaches = {
  countMax: threadMessageImagesMax,
  mediaTypes: imageMediaTypes,
};

interface ThreadSendMade {
  readonly session: string | undefined;
  readonly takes: boolean;
  readonly listed?: readonly string[];
  readonly ended?: readonly string[];
  readonly onStarted?: (session: string) => void;
}

export interface ThreadSendInput extends ThreadSendMade {
  readonly partition: PartitionIdentity;
  readonly page?: ConsolePage | undefined;
}

export interface MemberThreadSendInput extends ThreadSendMade {
  readonly tenant: string;
}

export function useThreadSend(input: ThreadSendInput): ThreadSendHeld {
  return useThreadSendAt(
    input,
    threadHomeOf(input.partition),
    useThreadDoor(input.partition),
    input.page,
  );
}

export function useMemberThreadSend(
  input: MemberThreadSendInput,
): ThreadSendHeld {
  return useThreadSendAt(
    input,
    { scope: "Member", tenant: input.tenant },
    useMemberThreadDoor(input.tenant),
    undefined,
  );
}

const threadSendNothingListed: readonly string[] = [];

const threadSendNothingEnded: readonly string[] = [];

function useThreadSendDrawn(): () => boolean {
  const drawn = useRef(false);
  useEffect(() => {
    drawn.current = true;
    return () => {
      drawn.current = false;
    };
  }, []);
  return useCallback(() => drawn.current, []);
}

function useThreadSendLetGo(
  name: string,
  made: {
    readonly unlisted: boolean;
    readonly listed: readonly string[];
    readonly closed: boolean;
  },
): void {
  const dispatch = useConsoleDispatch();
  const { unlisted, listed, closed } = made;
  useEffect(() => {
    if (unlisted) dispatch(threadSendListedAt({ name, listed }));
  }, [unlisted, listed, name, dispatch]);
  useEffect(() => {
    if (closed) dispatch(threadSendKeptClosed(name));
  }, [closed, name, dispatch]);
}

function threadSendBack(
  name: string,
  kept: ThreadKept | undefined,
  dispatch: ReturnType<typeof useConsoleDispatch>,
): ConversationComposerProps["back"] {
  if (kept === undefined) return undefined;
  return {
    text: kept.text,
    get attached() {
      return dispatch(threadSendKeptAttached(kept.turns));
    },
    taken: () => {
      dispatch(threadSendKeptTaken(name));
    },
  };
}

function useThreadSendAt(
  input: ThreadSendMade,
  home: ThreadHome,
  door: ThreadDoor,
  page: ConsolePage | undefined,
): ThreadSendHeld {
  const dispatch = useConsoleDispatch();
  const name = threadSendRecordName(home, input.session);
  const record = useConsoleSelector((state) => threadSendAt(state, name));
  const drawn = useThreadSendDrawn();
  const listed = input.listed ?? threadSendNothingListed;
  const sending = threadSendingWithout(record.sending, listed);
  const closed = threadKeptClosed(record, input.takes);
  const unlisted = sending !== record.sending;
  useThreadSendLetGo(name, { unlisted, listed, closed });
  const stopping = useMemo(() => new Set(record.stopping), [record.stopping]);
  const send = threadSendShown(
    record.send,
    input.ended ?? threadSendNothingEnded,
  );
  const standing = threadSendStanding(send, input.takes, door);
  const idled = () => dispatch(threadSendIdledAt({ name }));
  const savedBeforeSend = useDraftSavedBeforeSend();
  const back = closed ? undefined : threadSendBack(name, record.kept, dispatch);
  const { onStarted } = input;
  const composer: ConversationComposerProps = {
    takes:
      input.takes && standing.send !== "Ended" && standing.send !== "Unhosted",
    charsMax: threadMessageCharsMax,
    ...(home.scope === "Project" ? { attaches: threadSendAttaches } : {}),
    onSend: async (text, attached): Promise<ConversationSent> => {
      const saved = home.scope === "Project" ? savedBeforeSend() : true;
      if (saved !== true && !(await saved)) return "Kept";
      const ended = await dispatch(
        threadSendPressed({
          home,
          session: input.session,
          text,
          attached,
          page,
          drawn,
        }),
      );
      if (ended.started !== undefined && drawn()) onStarted?.(ended.started);
      return ended.back ? "Kept" : "Sent";
    },
    onStop: (turn) => {
      if (send.send === "Refused") idled();
      return dispatch(
        threadStopPressed({ home, session: input.session, turn }),
      );
    },
    onEdit: () => {
      if (
        send.send === "Waiting" ||
        send.send === "Refused" ||
        send.send === "NoRunner"
      )
        idled();
    },
    note: <ThreadSendNote home={home} send={standing} />,
    holds: standing.send === "Unhosted",
    ...(back === undefined ? {} : { back }),
  };
  const { takenBack } = record;
  const unsettled = record.pressesOut > 0 || record.held !== undefined;
  return { composer, sending, stopping, takenBack, unsettled };
}

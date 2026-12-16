import type { QueryClient } from "@tanstack/react-query";
import { useRef } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type { ApiFailure, ApiPorts, ApiResult } from "../../core/apiRequest.ts";
import { apiOpenThread } from "../../core/apiRoutes.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import { consoleWriteKey } from "../../core/consoleWrite.ts";
import type {
  ConsoleWrite,
  ConsoleWriteRefused,
} from "../../core/consoleWrite.ts";
import type { CopyText } from "../../core/copy.ts";
import { failureWords } from "../../core/failureWords.ts";
import { sessionPlacementQuery } from "../../core/projectQueries.ts";
import { sessionRefusedNoRunner } from "../../core/sessionRunners.ts";
import { threadClearedThenOpened } from "../../core/threadCommands.ts";
import type { ThreadCleared } from "../../core/threadCommands.ts";
import { apiCloseThreadAt, threadHomeOf } from "../../core/threadHome.ts";
import { threadOpenAtLimit, threadUnhosted } from "../../core/threads.ts";
import type { ThreadSend } from "../../core/threads.ts";
import { useConsoleWrite } from "../consoleWrite.tsx";
import { useConsoleDispatch } from "../store.ts";
import type { ConsoleDispatch } from "../store.ts";
import { threadDoorGranted, threadDoorOpened } from "../thread/threadSends.ts";
import { chatPaneOpenedAt, chatPaneOpenPressed } from "./chatPanes.ts";

interface ChatPaneOpenPress {
  readonly key: string;
  readonly closing?: string;
}

type ChatPaneOpened =
  | { readonly opened: "Opened"; readonly session: string }
  | { readonly opened: "Unhosted"; readonly readsAt: number }
  | { readonly opened: "NoRunner" }
  | { readonly opened: "CloseRefused"; readonly failure: ApiFailure };

async function chatPaneOpenLanded(
  client: QueryClient,
  partition: PartitionIdentity,
  opened: ChatPaneOpened,
): Promise<void> {
  const placement = sessionPlacementQuery(partition).queryKey;
  switch (opened.opened) {
    case "Opened":
      threadDoorOpened(client, partition);
      return;
    case "Unhosted":
      threadDoorGranted(client, partition, false);
      await client.invalidateQueries({ queryKey: placement });
      return;
    case "NoRunner":
      await client.invalidateQueries({ queryKey: placement });
      return;
    case "CloseRefused":
      return;
  }
}

async function chatPaneOpenAnswered(
  ports: ApiPorts,
  partition: PartitionIdentity,
  key: string,
  client: QueryClient,
): Promise<ApiResult<ChatPaneOpened>> {
  const answer = await apiOpenThread(ports, partition, key);
  if (threadUnhosted(answer)) {
    const placement = sessionPlacementQuery(partition).queryKey;
    const readsAt = client.getQueryState(placement)?.dataUpdateCount ?? 0;
    return { outcome: "Ok", value: { opened: "Unhosted", readsAt } };
  }
  if (sessionRefusedNoRunner(answer))
    return { outcome: "Ok", value: { opened: "NoRunner" } };
  if (answer.outcome !== "Ok") return answer;
  return {
    outcome: "Ok",
    value: { opened: "Opened", session: answer.value.session },
  };
}

function chatPaneOpenWrite(
  partition: PartitionIdentity,
  dispatch: ConsoleDispatch,
  text: CopyText,
): ConsoleWrite<ChatPaneOpenPress, ChatPaneOpened> {
  return {
    mutationKey: consoleWriteKey(
      "thread-open",
      partition.tenant,
      partition.project,
    ),
    write: async (ports, press, client) => {
      const open = () =>
        chatPaneOpenAnswered(ports, partition, press.key, client);
      const { closing } = press;
      if (closing === undefined) return open();
      const cleared = await threadClearedThenOpened(
        () => apiCloseThreadAt(ports, threadHomeOf(partition), closing),
        open,
      );
      if (cleared.cleared === "Closed") return cleared.opened;
      return {
        outcome: "Ok",
        value: { opened: "CloseRefused", failure: cleared.failure },
      };
    },
    refusal: (failure) =>
      threadOpenAtLimit(failure)
        ? text({ id: "chat-start-refused-limit" })
        : failureWords(failure).word,
    landed: (client, opened) => {
      if (opened.opened === "Opened")
        dispatch(chatPaneOpenedAt({ partition, session: opened.session }));
      return chatPaneOpenLanded(client, partition, opened);
    },
  };
}

export interface ChatPaneStarting {
  readonly busy: boolean;
  readonly refused: ConsoleWriteRefused | null;
  readonly started: () => void;
  readonly cleared: (session: string) => Promise<ThreadCleared>;
}

export function useChatPaneStart(props: {
  readonly partition: PartitionIdentity;
  readonly drawn: boolean;
  readonly onOpened: (session: string) => void;
  readonly onRefused: (refusal: ThreadSend) => void;
}): ChatPaneStarting {
  const { partition } = props;
  const dispatch = useConsoleDispatch();
  const text = useCopyText();
  const opening = useConsoleWrite(
    chatPaneOpenWrite(partition, dispatch, text),
    {
      drawn: props.drawn,
    },
  );
  const pressing = useRef(false);
  const answered = (opened: ChatPaneOpened): void => {
    switch (opened.opened) {
      case "Opened":
        props.onOpened(opened.session);
        return;
      case "Unhosted":
        props.onRefused({ send: "Unhosted", readsAt: opened.readsAt });
        return;
      case "NoRunner":
        props.onRefused({ send: "Idle" });
        return;
      case "CloseRefused":
        return;
    }
  };
  const pressed = (
    closing: string | undefined,
  ): Promise<ChatPaneOpened | undefined> | undefined => {
    if (pressing.current || opening.isPending) return undefined;
    pressing.current = true;
    const key = dispatch(chatPaneOpenPressed(partition));
    return new Promise((resolve) => {
      opening.mutate(closing === undefined ? { key } : { key, closing }, {
        onSuccess: (opened) => {
          answered(opened);
          resolve(opened);
        },
        onError: () => {
          resolve(undefined);
        },
        onSettled: () => {
          pressing.current = false;
        },
      });
    });
  };
  return {
    busy: opening.isPending,
    refused: opening.error,
    started: () => {
      void pressed(undefined);
    },
    cleared: async (session) => {
      const press = pressed(session);
      if (press === undefined) return { cleared: "Busy" };
      const opened = await press;
      return opened?.opened === "CloseRefused"
        ? { cleared: "Refused", failure: opened.failure }
        : { cleared: "Closed" };
    },
  };
}

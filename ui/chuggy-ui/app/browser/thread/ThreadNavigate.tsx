import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import type { ReactNode } from "react";

import type { ThreadResponse } from "../../../../../src/contract/responses.ts";
import type { ConversationExchange } from "../../core/conversation.ts";
import { consolePageHref } from "../../core/consolePage.ts";
import type { ThreadHome } from "../../core/threadHome.ts";
import {
  threadNavigateAppliedRead,
  threadNavigateAppliedWith,
  threadNavigateAppliedWrite,
  threadNavigateDue,
} from "../../core/threadOffers.ts";
import { useConsolePageNow } from "../consolePageNow.ts";
import { persistentStore } from "../ports.ts";

function useThreadNavigateFollowed(
  home: ThreadHome,
  thread: ThreadResponse,
  exchanges: readonly ConversationExchange[],
): void {
  const page = useConsolePageNow();
  const navigate = useNavigate();
  const due =
    home.scope === "Project"
      ? threadNavigateDue({
          mine: thread.mine,
          exchanges,
          page,
          applied: threadNavigateAppliedRead(persistentStore),
        })
      : undefined;
  const call = due?.call;
  const href =
    due === undefined || home.scope !== "Project"
      ? undefined
      : consolePageHref(home.partition, due.page);
  useEffect(() => {
    if (call === undefined || href === undefined) return;
    const applied = threadNavigateAppliedRead(persistentStore);
    if (applied.includes(call)) return;
    threadNavigateAppliedWrite(
      persistentStore,
      threadNavigateAppliedWith(applied, call),
    );
    void navigate({ href });
  }, [call, href, navigate]);
}

export function ThreadNavigateFollowed(props: {
  readonly home: ThreadHome;
  readonly thread: ThreadResponse;
  readonly exchanges: readonly ConversationExchange[];
}): ReactNode {
  useThreadNavigateFollowed(props.home, props.thread, props.exchanges);
  return null;
}

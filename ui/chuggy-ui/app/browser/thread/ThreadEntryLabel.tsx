import { useState } from "react";
import type { ReactNode } from "react";

import { threadTitleCharsMax } from "../../../../../src/contract/http.ts";
import type { ThreadEntryResponse } from "../../../../../src/contract/responses.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import { consoleWriteKey } from "../../core/consoleWrite.ts";
import type {
  ConsoleWrite,
  ConsoleWriteRefused,
} from "../../core/consoleWrite.ts";
import { failureWords } from "../../core/failureWords.ts";
import {
  apiCloseThreadAt,
  apiRenameThreadAt,
  threadHomeNamed,
} from "../../core/threadHome.ts";
import type { ThreadHome } from "../../core/threadHome.ts";
import { memberChatReread } from "../../core/tenantQueries.ts";
import { threadActions } from "../../core/threads.ts";
import { useConsoleWrite } from "../consoleWrite.tsx";

export interface ThreadEntryActions {
  readonly renaming: boolean;
  readonly busy: boolean;
  readonly refused: ConsoleWriteRefused | undefined;
  readonly closable: boolean;
  readonly renameable: boolean;
  readonly startRename: () => void;
  readonly submitRename: (title: string) => void;
  readonly cancelRename: () => void;
  readonly close: () => void;
}

function threadEntryWrite<V>(
  named: string,
  home: ThreadHome,
  session: string,
  write: ConsoleWrite<V, unknown>["write"],
): ConsoleWrite<V, unknown> {
  return {
    mutationKey: consoleWriteKey(named, threadHomeNamed(home), session),
    write,
    refusal: (failure) => failureWords(failure).word,
    landed: async (client) => {
      if (home.scope === "Member")
        await memberChatReread(client, home.tenant, session);
    },
  };
}

function threadRenameWrite(
  home: ThreadHome,
  session: string,
): ConsoleWrite<string, unknown> {
  return threadEntryWrite("thread-rename", home, session, (ports, title) =>
    apiRenameThreadAt(ports, home, session, title),
  );
}

function threadCloseWrite(
  home: ThreadHome,
  session: string,
): ConsoleWrite<undefined, unknown> {
  return threadEntryWrite("thread-close", home, session, (ports) =>
    apiCloseThreadAt(ports, home, session),
  );
}

export function useThreadEntryActions(
  home: ThreadHome,
  thread: Pick<ThreadEntryResponse, "session" | "mine" | "state">,
): ThreadEntryActions {
  const [renaming, setRenaming] = useState(false);
  const renames = useConsoleWrite(threadRenameWrite(home, thread.session), {
    drawn: true,
  });
  const closes = useConsoleWrite(threadCloseWrite(home, thread.session), {
    drawn: true,
  });
  const offered = threadActions(thread);

  return {
    renaming,
    busy: renames.isPending || closes.isPending,
    refused: renames.error ?? closes.error ?? undefined,
    closable: offered.includes("Close"),
    renameable: offered.includes("Rename"),
    startRename: () => {
      setRenaming(true);
    },
    cancelRename: () => {
      setRenaming(false);
    },
    submitRename: (title: string) => {
      closes.reset();
      renames.mutate(title, {
        onSuccess: () => {
          setRenaming(false);
        },
      });
    },
    close: () => {
      renames.reset();
      closes.mutate(undefined);
    },
  };
}

export function ThreadEntryRename(props: {
  readonly initial: string;
  readonly actions: ThreadEntryActions;
}): ReactNode {
  const text = useCopyText();
  const [title, setTitle] = useState(props.initial);
  return (
    <input
      className="bg-surface-1 border-edge-control rounded-2 min-w-0 flex-1 border px-2 py-1 text-md"
      value={title}
      aria-label={text({ id: "chat-title" })}
      maxLength={threadTitleCharsMax}
      disabled={props.actions.busy}
      autoFocus
      onChange={(event) => {
        setTitle(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") props.actions.submitRename(title);
        if (event.key === "Escape") props.actions.cancelRename();
      }}
      onBlur={() => {
        if (!props.actions.busy) props.actions.cancelRename();
      }}
    />
  );
}

import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type { ThreadEntryResponse } from "../../../../../src/contract/responses.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import {
  chatPaneFilled,
  chatPaneRestored,
  chatPaneToggled,
} from "../../core/chatPane.ts";
import type { ChatPanePlacement } from "../../core/chatPane.ts";
import { copyOrDataText } from "../../core/copy.ts";
import { memberChatRoutes } from "../../core/memberChat.ts";
import { navRoutes } from "../../core/shellNav.ts";
import { threadHomeOf } from "../../core/threadHome.ts";
import type { ThreadHome } from "../../core/threadHome.ts";
import { threadLabel } from "../../core/threads.ts";
import { ConsoleWriteRefusedWords } from "../consoleWrite.tsx";
import { currentOrigin } from "../ports.ts";
import { Button } from "../ui/Button.tsx";
import { CopySaid, useCopyPress } from "../ui/CopyButton.tsx";
import { MoreMenu } from "../ui/MoreMenu.tsx";
import type { MoreMenuAnchor, MoreMenuItem } from "../ui/MoreMenu.tsx";
import { Notice } from "../ui/Notice.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import {
  ThreadEntryRename,
  useThreadEntryActions,
} from "../thread/ThreadEntryLabel.tsx";
import type { ThreadEntryActions } from "../thread/ThreadEntryLabel.tsx";
import { useChatPane } from "./chatPaneHeld.ts";
import {
  ChatPaneHeaderRow,
  ChatPaneIconButton,
  ChatPaneMark,
} from "./chatPaneIcons.tsx";
import {
  ChatPaneCloseConfirm,
  ChatPaneHistoryDialog,
  useThreadPageHref,
} from "./ChatPaneHistory.tsx";

export interface ChatPaneHeaderHistory {
  readonly threads: readonly ThreadEntryResponse[] | undefined;
  readonly session: string | undefined;
  readonly onChoose: (session: string) => void;
}

interface ChatPaneHeaderProps {
  readonly partition: PartitionIdentity;
  readonly thread: ThreadEntryResponse | undefined;
  readonly viewOnly: boolean;
  readonly placement: ChatPanePlacement;
  readonly start: ReactNode;
  readonly said: ReactNode;
  readonly history: ChatPaneHeaderHistory;
}

function ChatPaneHeaderTitle(props: {
  readonly thread: ThreadEntryResponse | undefined;
}): ReactNode {
  const text = useCopyText();
  return (
    <h2 className="text-ink-2 font-strong min-w-0 flex-1 truncate px-2 text-sm">
      {props.thread === undefined
        ? text({ id: "chat-new" })
        : copyOrDataText(text, threadLabel(props.thread))}
    </h2>
  );
}

function ChatPaneBack(): ReactNode {
  const text = useCopyText();
  const held = useChatPane();
  return (
    <span className="chat-back flex shrink-0">
      <Button
        variant="quiet"
        size="sm"
        onClick={() => {
          held.moveTo(chatPaneToggled(held.state));
        }}
      >
        <ChatPaneMark glyph="back" />
        {text({ id: "chat-back" })}
      </Button>
    </span>
  );
}

function ChatPaneCollapse(props: {
  readonly placement: ChatPanePlacement;
}): ReactNode {
  const text = useCopyText();
  const held = useChatPane();
  return (
    <ChatPaneIconButton
      glyph={`collapse${props.placement}`}
      label={text({ id: "chat-collapse" })}
      onClick={() => {
        held.moveTo(chatPaneToggled(held.state));
      }}
    />
  );
}

function chatPaneOpenItem(
  label: string,
  home: ThreadHome,
  session: string,
): MoreMenuItem {
  return {
    kind: "link",
    label,
    link: (anchor: MoreMenuAnchor) =>
      home.scope === "Project" ? (
        <Link
          to={navRoutes.thread}
          params={{ ...home.partition, session }}
          {...anchor}
        />
      ) : (
        <Link
          to={memberChatRoutes.thread}
          params={{ tenant: home.tenant, session }}
          {...anchor}
        />
      ),
  };
}

function useChatPaneMenuItems(onHistory: () => void): {
  readonly history: MoreMenuItem;
  readonly frame: readonly MoreMenuItem[];
} {
  const text = useCopyText();
  const held = useChatPane();
  const state = held.state;
  const full = state.presentation === "Full";
  return {
    history: {
      kind: "action",
      label: text({ id: "chat-history" }),
      onSelect: onHistory,
    },
    frame: held.twoColumn
      ? [
          {
            kind: "action",
            label: text({ id: full ? "chat-restore" : "chat-fill" }),
            onSelect: () => {
              held.moveTo(
                full ? chatPaneRestored(state) : chatPaneFilled(state),
              );
            },
          },
        ]
      : [],
  };
}

export function ChatPaneMenu(props: {
  readonly items: readonly MoreMenuItem[];
}): ReactNode {
  const text = useCopyText();
  const label = text({ id: "chat-more" });
  return (
    <Tooltip trigger="control" text={label}>
      <span className="flex">
        <MoreMenu label={label} items={props.items} />
      </span>
    </Tooltip>
  );
}

function ChatPaneHeaderDrawn(props: {
  readonly title: ReactNode;
  readonly start: ReactNode;
  readonly placement: ChatPanePlacement;
  readonly items: readonly MoreMenuItem[] | undefined;
  readonly children: ReactNode;
}): ReactNode {
  const held = useChatPane();
  return (
    <header className="border-edge flex min-w-0 flex-wrap items-center border-b px-1 py-1">
      {held.twoColumn ? null : <ChatPaneBack />}
      {props.title}
      <div className="chat-icons flex shrink-0 items-center">
        {props.start}
        {held.twoColumn ? (
          <ChatPaneCollapse placement={props.placement} />
        ) : null}
        {props.items === undefined ? null : (
          <ChatPaneMenu items={props.items} />
        )}
      </div>
      {props.children}
    </header>
  );
}

function useChatPaneCopyItem(
  home: ThreadHome,
  session: string,
): {
  readonly items: readonly MoreMenuItem[];
  readonly said: ReactNode;
} {
  const text = useCopyText();
  const copy = useCopyPress();
  const pageHref = useThreadPageHref(home, session);
  if (copy === undefined) return { items: [], said: null };
  return {
    items: [
      {
        kind: "action",
        label: text({ id: copy.copied ? "chat-copied" : "chat-copy-link" }),
        onSelect: (event) => {
          event.preventDefault();
          copy.press(new URL(pageHref(), currentOrigin()).href);
        },
      },
    ],
    said: <CopySaid copied={copy.copied} />,
  };
}

function ChatPaneThreadSaid(props: {
  readonly thread: ChatThreadMenuNamed;
  readonly actions: ThreadEntryActions;
  readonly confirming: boolean;
  readonly onConfirming: (confirming: boolean) => void;
}): ReactNode {
  const { actions } = props;
  return (
    <>
      {props.confirming && !actions.renaming ? (
        <ChatPaneHeaderRow>
          <ChatPaneCloseConfirm
            mine={props.thread.mine}
            busy={actions.busy}
            onConfirm={() => {
              props.onConfirming(false);
              actions.close();
            }}
            onCancel={() => {
              props.onConfirming(false);
            }}
          />
        </ChatPaneHeaderRow>
      ) : null}
      {actions.refused === undefined ? null : (
        <ChatPaneHeaderRow>
          <Notice tone="danger" inline>
            <ConsoleWriteRefusedWords refused={actions.refused} />
          </Notice>
        </ChatPaneHeaderRow>
      )}
    </>
  );
}

export type ChatThreadMenuNamed = Pick<
  ThreadEntryResponse,
  "session" | "title" | "mine" | "state"
>;

export interface ChatThreadMenu {
  readonly actions: ThreadEntryActions;
  readonly copy: readonly MoreMenuItem[];
  readonly rename: readonly MoreMenuItem[];
  readonly close: readonly MoreMenuItem[];
  readonly said: ReactNode;
}

export function useChatThreadMenu(
  home: ThreadHome,
  thread: ChatThreadMenuNamed,
  viewOnly: boolean,
): ChatThreadMenu {
  const text = useCopyText();
  const actions = useThreadEntryActions(home, thread);
  const [confirming, setConfirming] = useState(false);
  const copy = useChatPaneCopyItem(home, thread.session);
  const changes = !viewOnly;
  return {
    actions,
    copy: copy.items,
    rename:
      actions.renameable && changes
        ? [
            {
              kind: "action",
              label: text({ id: "chat-rename" }),
              onSelect: actions.startRename,
            },
          ]
        : [],
    close:
      actions.closable && changes
        ? [
            {
              kind: "destructive",
              label: text({ id: "chat-close" }),
              onSelect: () => {
                setConfirming(true);
              },
            },
          ]
        : [],
    said: (
      <>
        <ChatPaneThreadSaid
          thread={thread}
          actions={actions}
          confirming={confirming}
          onConfirming={setConfirming}
        />
        {copy.said}
      </>
    ),
  };
}

function ChatPaneHeaderThread(
  props: ChatPaneHeaderProps & {
    readonly thread: ThreadEntryResponse;
    readonly onHistory: () => void;
  },
): ReactNode {
  const text = useCopyText();
  const home = threadHomeOf(props.partition);
  const { thread } = props;
  const menu = useChatThreadMenu(home, thread, props.viewOnly);
  const pane = useChatPaneMenuItems(props.onHistory);
  const items: readonly MoreMenuItem[] = [
    pane.history,
    chatPaneOpenItem(text({ id: "chat-open" }), home, thread.session),
    ...menu.copy,
    ...menu.rename,
    ...pane.frame,
    ...menu.close,
  ];
  return (
    <ChatPaneHeaderDrawn
      title={
        menu.actions.renaming ? (
          <ThreadEntryRename
            initial={thread.title ?? ""}
            actions={menu.actions}
          />
        ) : (
          <ChatPaneHeaderTitle thread={thread} />
        )
      }
      start={props.start}
      placement={props.placement}
      items={menu.actions.renaming ? undefined : items}
    >
      {props.said}
      {menu.said}
    </ChatPaneHeaderDrawn>
  );
}

function ChatPaneHeaderIdle(
  props: ChatPaneHeaderProps & { readonly onHistory: () => void },
): ReactNode {
  const pane = useChatPaneMenuItems(props.onHistory);
  return (
    <ChatPaneHeaderDrawn
      title={<ChatPaneHeaderTitle thread={undefined} />}
      start={props.start}
      placement={props.placement}
      items={[pane.history, ...pane.frame]}
    >
      {props.said}
    </ChatPaneHeaderDrawn>
  );
}

export function ChatPaneHeader(props: ChatPaneHeaderProps): ReactNode {
  const [history, setHistory] = useState(false);
  const opened = (): void => {
    setHistory(true);
  };
  return (
    <>
      {props.thread === undefined ? (
        <ChatPaneHeaderIdle {...props} onHistory={opened} />
      ) : (
        <ChatPaneHeaderThread
          {...props}
          thread={props.thread}
          onHistory={opened}
        />
      )}
      <ChatPaneHistoryDialog
        threads={props.history.threads}
        session={props.history.session}
        onChoose={props.history.onChoose}
        open={history}
        onOpenChange={setHistory}
      />
    </>
  );
}

import { useState } from "react";
import type { ReactNode } from "react";

import type { ThreadResponse } from "../../../../../src/contract/responses.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import { copyOrDataText } from "../../core/copy.ts";
import type { SessionTranscriptHeld } from "../../core/sessionTranscript.ts";
import { sessionCapabilitiesSaid } from "../../core/sessionCapabilities.ts";
import type { ThreadHome } from "../../core/threadHome.ts";
import {
  threadPageUnavailable,
  threadPageUnavailableLine,
} from "../../core/threadPage.ts";
import type { ThreadPageUnavailable } from "../../core/threadPage.ts";
import { threadLabel, threadStandingLabel } from "../../core/threads.ts";
import { threadStandingTone } from "../../core/tones.ts";
import {
  ContextToggle,
  ThreadContextPanel,
} from "../context/SessionContext.tsx";
import { ChatPaneMenu, useChatThreadMenu } from "../shell/ChatPaneHeader.tsx";
import { PageHeader } from "../ui/PageHeader.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { WordDetail } from "../ui/WordDetail.tsx";
import { ThreadEntryRename } from "./ThreadEntryLabel.tsx";

function ThreadPageStandingBadge(props: {
  readonly thread: ThreadResponse;
}): ReactNode {
  const text = useCopyText();
  return (
    <StatusBadge tone={threadStandingTone(props.thread.state)} size="regular">
      {text(threadStandingLabel(props.thread.state))}
    </StatusBadge>
  );
}

function ThreadPageStanding(props: {
  readonly thread: ThreadResponse;
}): ReactNode {
  const text = useCopyText();
  const { thread } = props;
  return (
    <>
      <ThreadPageStandingBadge thread={thread} />
      {thread.jobsStanding === true ? (
        <StatusBadge tone="live" size="small">
          {text({ id: "chat-kept-running" })}
        </StatusBadge>
      ) : null}
      {thread.chatHostCapabilities === undefined ? null : (
        <span>
          <WordDetail
            word={
              <StatusBadge tone="neutral" size="small">
                {text({ id: "chat-host-capabilities" })}
              </StatusBadge>
            }
            detail={sessionCapabilitiesSaid(text, thread.chatHostCapabilities)}
          />
        </span>
      )}
    </>
  );
}

export function ThreadPageHeader(props: {
  readonly home: ThreadHome;
  readonly thread: ThreadResponse;
  readonly viewOnly?: boolean;
  readonly meta: ReactNode;
  readonly context: boolean;
  readonly onContext: (open: boolean) => void;
  readonly offers?: ReactNode;
}): ReactNode {
  const text = useCopyText();
  const { thread } = props;
  const menu = useChatThreadMenu(props.home, thread, props.viewOnly === true);
  const items = [...menu.copy, ...menu.rename, ...menu.close];
  return (
    <PageHeader
      title={copyOrDataText(text, threadLabel(thread))}
      meta={props.meta}
      status={<ThreadPageStanding thread={thread} />}
      statusCondensed={<ThreadPageStandingBadge thread={thread} />}
      overflow={
        <>
          <ContextToggle open={props.context} onToggle={props.onContext} />
          {props.offers}
          {menu.actions.renaming || items.length === 0 ? null : (
            <ChatPaneMenu items={items} />
          )}
        </>
      }
    >
      {menu.actions.renaming ? (
        <ThreadEntryRename
          initial={thread.title ?? ""}
          actions={menu.actions}
        />
      ) : null}
      {thread.jobsStanding === true ? (
        <p className="text-ink-3 max-w-measure m-0 text-sm">
          {text({ id: "chat-kept-running-detail" })}
        </p>
      ) : null}
      {menu.said}
    </PageHeader>
  );
}

function ThreadPageUnavailableLine(props: {
  readonly unavailable: ThreadPageUnavailable;
  readonly forward: ReactNode;
}): ReactNode {
  const text = useCopyText();
  return (
    <p className="text-ink-3 m-0 flex flex-wrap justify-center gap-3 text-center">
      <span>{text(threadPageUnavailableLine(props.unavailable))}</span>
      {props.forward}
    </p>
  );
}

export interface ThreadPageConversation {
  readonly unavailable: ReactNode;
  readonly beside: ((held: SessionTranscriptHeld) => ReactNode) | undefined;
}

export function ThreadPageDrawn(props: {
  readonly home: ThreadHome;
  readonly thread: ThreadResponse;
  readonly viewOnly?: boolean;
  readonly meta: ReactNode;
  readonly offers?: ReactNode;
  readonly forward: ReactNode;
  readonly conversation: (drawn: ThreadPageConversation) => ReactNode;
}): ReactNode {
  const { home, thread } = props;
  const [context, setContext] = useState(false);
  const unavailable = threadPageUnavailable(thread);
  return (
    <>
      <div className="chat-page-head">
        <ThreadPageHeader
          home={home}
          thread={thread}
          viewOnly={props.viewOnly === true}
          meta={props.meta}
          context={context}
          onContext={setContext}
          offers={props.offers}
        />
      </div>
      <div
        className="chat-reading context-beside flex min-h-0 min-w-0 flex-1"
        data-open={context}
      >
        {props.conversation({
          unavailable:
            unavailable === undefined ? undefined : (
              <ThreadPageUnavailableLine
                unavailable={unavailable}
                forward={props.forward}
              />
            ),
          beside: context
            ? (held) => (
                <ThreadContextPanel
                  home={home}
                  thread={thread}
                  held={held}
                  onClose={() => {
                    setContext(false);
                  }}
                />
              )
            : undefined,
        })}
      </div>
    </>
  );
}

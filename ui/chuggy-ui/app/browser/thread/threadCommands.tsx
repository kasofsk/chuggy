import { Fragment, useState } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type { ThreadResponse } from "../../../../../src/contract/responses.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import {
  conversationCommandLabel,
  conversationCommandNames,
} from "../../core/conversationCommand.ts";
import type { ConversationCommandName } from "../../core/conversationCommand.ts";
import {
  threadClearedWord,
  threadClearWithheld,
  threadStatusFacts,
  threadUsageFigures,
  threadUsageSummed,
  threadUsageTurnsText,
} from "../../core/threadCommands.ts";
import type {
  ThreadCleared,
  ThreadClearedWords,
  ThreadUsage,
} from "../../core/threadCommands.ts";
import { copyOrDataText } from "../../core/copy.ts";
import { readFailedLine } from "../../core/failureWords.ts";
import { threadUsageQuery } from "../../core/sessionQueries.ts";
import { usePanelState } from "../api.ts";
import type { ConversationCommands } from "../conversation/ConversationComposer.tsx";
import { useSessionPlacement } from "../sessionPlacement.tsx";
import { Figure } from "../ui/Figure.tsx";
import { WordDetail } from "../ui/WordDetail.tsx";

const threadCommandsEvery: readonly ConversationCommandName[] =
  conversationCommandNames;

const threadCommandsReading: readonly ConversationCommandName[] =
  conversationCommandNames.filter((name) => name !== "clear");

type ThreadCommandSaying =
  | { readonly saying: "status" | "usage" }
  | { readonly saying: "clear"; readonly why: ThreadClearedWords };

function ThreadCommandLine(props: {
  readonly name: ConversationCommandName;
  readonly children: readonly ReactNode[];
}): ReactNode {
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <span className="num text-ink-1">
        {conversationCommandLabel(props.name)}
      </span>
      {props.children.map((said, at) => (
        <Fragment key={at}>
          <span aria-hidden="true">·</span>
          {said}
        </Fragment>
      ))}
    </p>
  );
}

function ThreadStatusSaid(props: {
  readonly partition: PartitionIdentity;
  readonly thread: ThreadResponse | undefined;
}): ReactNode {
  const text = useCopyText();
  const placement = useSessionPlacement(props.partition);
  return (
    <ThreadCommandLine name="status">
      {threadStatusFacts(props.thread, placement).map((fact) => (
        <span key={fact.term.id}>
          <span className="text-ink-3">{text(fact.term)}</span>{" "}
          {copyOrDataText(text, fact.said)}
        </span>
      ))}
    </ThreadCommandLine>
  );
}

function ThreadUsageLine(props: { readonly usage: ThreadUsage }): ReactNode {
  const text = useCopyText();
  return (
    <ThreadCommandLine name="usage">
      {[
        <span key="turns">{text(threadUsageTurnsText(props.usage))}</span>,
        ...threadUsageFigures(props.usage).map((figure) => (
          <Figure key={figure.kind} figure={figure} />
        )),
      ]}
    </ThreadCommandLine>
  );
}

function ThreadUsageSaid(props: {
  readonly partition: PartitionIdentity;
  readonly session: string;
}): ReactNode {
  const text = useCopyText();
  const state = usePanelState(threadUsageQuery(props.partition, props.session));
  switch (state.state) {
    case "Pending":
      return (
        <ThreadCommandLine name="usage">
          {[<span key="reading">{text({ id: "chat-status-loading" })}</span>]}
        </ThreadCommandLine>
      );
    case "Absent":
      return (
        <ThreadCommandLine name="usage">
          {[<span key="refused">{text({ id: "chat-status-absent" })}</span>]}
        </ThreadCommandLine>
      );
    case "Failed":
      return (
        <ThreadCommandLine name="usage">
          {[
            <span key="refused">
              {text(readFailedLine(undefined, state.failure))}
            </span>,
          ]}
        </ThreadCommandLine>
      );
    case "Ready":
      return <ThreadUsageLine usage={state.value} />;
  }
}

function ThreadCommandSaid(props: {
  readonly partition: PartitionIdentity;
  readonly thread: ThreadResponse | undefined;
  readonly saying: ThreadCommandSaying;
}): ReactNode {
  const text = useCopyText();
  const saying = props.saying;
  switch (saying.saying) {
    case "status":
      return (
        <ThreadStatusSaid partition={props.partition} thread={props.thread} />
      );
    case "usage":
      return props.thread === undefined ? (
        <ThreadUsageLine usage={threadUsageSummed([], true)} />
      ) : (
        <ThreadUsageSaid
          partition={props.partition}
          session={props.thread.session}
        />
      );
    case "clear":
      return (
        <ThreadCommandLine name="clear">
          {[
            <span key="why">
              <WordDetail
                word={copyOrDataText(text, saying.why.word)}
                detail={saying.why.detail}
              />
            </span>,
          ]}
        </ThreadCommandLine>
      );
  }
}

export function useThreadCommands(props: {
  readonly partition: PartitionIdentity;
  readonly thread: ThreadResponse | undefined;
  readonly sending: number;
  readonly clear: ((session: string) => Promise<ThreadCleared>) | undefined;
}): ConversationCommands {
  const [saying, setSaying] = useState<ThreadCommandSaying | undefined>(
    undefined,
  );
  const { thread, clear } = props;
  const said = (cleared: Parameters<typeof threadClearedWord>[0]): void => {
    const why = threadClearedWord(cleared);
    setSaying(why === undefined ? undefined : { saying: "clear", why });
  };
  return {
    offered: clear === undefined ? threadCommandsReading : threadCommandsEvery,
    onCommand: (name) => {
      if (name !== "clear") {
        setSaying({ saying: name });
        return;
      }
      if (clear === undefined) return;
      if (thread === undefined) {
        said("Unopened");
        return;
      }
      const withheld = threadClearWithheld(thread, props.sending);
      if (withheld !== undefined) {
        said(withheld);
        return;
      }
      setSaying(undefined);
      void clear(thread.session).then(said);
    },
    said:
      saying === undefined ? undefined : (
        <ThreadCommandSaid
          partition={props.partition}
          thread={thread}
          saying={saying}
        />
      ),
    onDismiss: () => {
      setSaying(undefined);
    },
  };
}

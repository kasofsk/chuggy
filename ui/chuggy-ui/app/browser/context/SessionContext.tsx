import { keepPreviousData } from "@tanstack/react-query";
import type { ReactNode } from "react";

import type {
  SessionContextResponse,
  ThreadResponse,
} from "../../../../../src/contract/responses.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import { threadContextQuery } from "../../core/contextQueries.ts";
import {
  contextSessionInputsOf,
  contextSessionMarkOf,
  contextSessionOf,
  contextThreadSeedOf,
} from "../../core/contextSession.ts";
import type { PanelState } from "../../core/freshness.ts";
import type { SessionTranscriptHeld } from "../../core/sessionTranscript.ts";
import type { ThreadHome } from "../../core/threadHome.ts";
import { usePanelState } from "../api.ts";
import { PanelUnready } from "../DataPanel.tsx";
import { ChatPaneIconButton } from "../shell/chatPaneIcons.tsx";
import { Button } from "../ui/Button.tsx";
import { ContextSessionView } from "./ContextView.tsx";

function SessionContextDrawn(props: {
  readonly context: SessionContextResponse | undefined;
  readonly held: SessionTranscriptHeld;
  readonly seed: string | undefined;
}): ReactNode {
  const view = contextSessionOf({
    context: props.context,
    entries: props.held.entries,
    cuts: props.held.compactions,
  });
  return (
    <ContextSessionView
      drawn={{
        ...view,
        inputs: contextSessionInputsOf(props.context, props.seed, view.window),
      }}
    />
  );
}

function ThreadContextBody(props: {
  readonly state: PanelState<SessionContextResponse>;
  readonly held: SessionTranscriptHeld;
  readonly seed: string | undefined;
}): ReactNode {
  const { state } = props;
  if (state.state === "Pending") return <PanelUnready state={state} />;
  return (
    <SessionContextDrawn
      context={state.state === "Ready" ? state.value : undefined}
      held={props.held}
      seed={props.seed}
    />
  );
}

export function ContextToggle(props: {
  readonly open: boolean;
  readonly onToggle: (open: boolean) => void;
}): ReactNode {
  const text = useCopyText();
  return (
    <Button
      size="sm"
      variant={props.open ? "primary" : "default"}
      pressed={props.open}
      onClick={() => {
        props.onToggle(!props.open);
      }}
    >
      {text({ id: "context-open" })}
    </Button>
  );
}

export function ThreadContextPanel(props: {
  readonly home: ThreadHome;
  readonly thread: ThreadResponse;
  readonly held: SessionTranscriptHeld;
  readonly onClose: () => void;
}): ReactNode {
  const text = useCopyText();
  const { thread } = props;
  const state = usePanelState({
    ...threadContextQuery(
      props.home,
      thread.session,
      contextSessionMarkOf(thread.turns),
    ),
    placeholderData: keepPreviousData,
  });
  return (
    <aside className="context-panel" aria-label={text({ id: "context-title" })}>
      <header className="context-panel-head">
        <h2 className="context-panel-title">{text({ id: "context-title" })}</h2>
        <ChatPaneIconButton
          glyph="close"
          label={text({ id: "context-close" })}
          onClick={props.onClose}
        />
      </header>
      <div className="context-panel-body">
        <ThreadContextBody
          state={state}
          held={props.held}
          seed={contextThreadSeedOf(thread.turns)}
        />
      </div>
    </aside>
  );
}

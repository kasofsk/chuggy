import type { ReactNode } from "react";

import { useCopyText } from "../copy/CopyProvider.tsx";
import { copyOrDataText } from "../core/copy.ts";
import type { ApiFailure } from "../core/apiRequest.ts";
import { failureWords, readFailedLead } from "../core/failureWords.ts";
import type { PanelState } from "../core/freshness.ts";
import { Freshness } from "./Freshness.tsx";
import { Button } from "./ui/Button.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Panel } from "./ui/Panel.tsx";
import { Skeleton, type SkeletonShape } from "./ui/Skeleton.tsx";
import { WordDetail } from "./ui/WordDetail.tsx";
import "./Freshness.css";

function PanelRetry(props: {
  readonly retry: (() => void) | undefined;
}): ReactNode {
  const text = useCopyText();
  if (props.retry === undefined) return null;
  return (
    <Button size="sm" variant="quiet" onClick={props.retry}>
      {text({ id: "panel-retry" })}
    </Button>
  );
}

export function ReadFailed(props: {
  readonly subject?: string | undefined;
  readonly failure: ApiFailure;
  readonly retry?: (() => void) | undefined;
}): ReactNode {
  const text = useCopyText();
  const words = failureWords(props.failure);
  const lead = readFailedLead(props.subject, props.failure);
  return (
    <div className="read-failed flex flex-wrap items-center gap-2">
      <Notice
        tone={props.failure.outcome === "Absent" ? "parked" : "danger"}
        inline
      >
        {lead.map((part) => `${copyOrDataText(text, part)} · `).join("")}
        <WordDetail word={text(words.word)} detail={words.detail} />
      </Notice>
      <PanelRetry retry={props.retry} />
    </div>
  );
}

export function PanelUnready<T>(props: {
  readonly state: PanelState<T>;
  readonly skeleton?: SkeletonShape;
}): ReactNode {
  const text = useCopyText();
  const state = props.state;
  switch (state.state) {
    case "Pending":
      return props.skeleton === undefined ? (
        <Notice tone="info" inline detail={text({ id: "panel-loading" })} />
      ) : (
        <Skeleton
          shape={props.skeleton}
          label={text({ id: "panel-loading" })}
        />
      );
    case "Absent":
      return <ReadFailed failure={{ outcome: "Absent" }} />;
    case "Failed":
      return <ReadFailed failure={state.failure} retry={state.retry} />;
    case "Ready":
      return null;
  }
}

function PanelFreshness(props: {
  readonly observedAtMs: number | undefined;
  readonly rereadFailed: boolean | undefined;
  readonly retry: (() => void) | undefined;
}): ReactNode {
  const text = useCopyText();
  if (props.rereadFailed !== true)
    return <Freshness observedAtMs={props.observedAtMs} />;
  return (
    <span className="inline-flex items-center gap-2">
      <span className="freshness freshness-stale">
        {text({ id: "panel-not-updated" })}
      </span>
      <PanelRetry retry={props.retry} />
    </span>
  );
}

export function DataPanel<T>(props: {
  readonly title: string;
  readonly state: PanelState<T>;
  readonly children: (value: T) => ReactNode;
}): ReactNode {
  const state = props.state;
  return (
    <Panel
      title={props.title}
      meta={
        state.state === "Ready" ? (
          <PanelFreshness
            observedAtMs={state.observedAtMs}
            rereadFailed={state.rereadFailed}
            retry={state.retry}
          />
        ) : undefined
      }
    >
      <PanelUnready state={state} />
      {state.state === "Ready" ? props.children(state.value) : null}
    </Panel>
  );
}

export function DataSection<T>(props: {
  readonly state: PanelState<T>;
  readonly children: (value: T) => ReactNode;
}): ReactNode {
  const state = props.state;
  return (
    <div className="grid gap-3">
      <PanelUnready state={state} />
      {state.state === "Ready" ? (
        <>
          <div className="flex justify-end">
            <PanelFreshness
              observedAtMs={state.observedAtMs}
              rereadFailed={state.rereadFailed}
              retry={state.retry}
            />
          </div>
          {props.children(state.value)}
        </>
      ) : null}
    </div>
  );
}

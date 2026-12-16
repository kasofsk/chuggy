import { Collapsible } from "radix-ui";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import {
  conversationStepIsCall,
  conversationArgumentLine,
  conversationArgumentSummary,
  conversationArgumentText,
  conversationResultCut,
  conversationWorkLabel,
} from "../../core/conversation.ts";
import type {
  ConversationWorkActivity,
  ConversationWorkStep,
} from "../../core/conversation.ts";
import { copyOrDataText } from "../../core/copy.ts";
import type { CopyText } from "../../core/copy.ts";
import { durationText } from "../../core/figures.ts";
import {
  ConversationChevron,
  ConversationGlyph,
  conversationTriggerClassName,
} from "./ConversationCard.tsx";

import "./conversation.css";

type ConversationToolCallStep = Extract<
  ConversationWorkStep,
  { step: "ToolCall" }
>;

export const ConversationCallAsked = createContext<string | undefined>(
  undefined,
);

const conversationResultClassName =
  "bg-surface-2 rounded-2 max-h-(--height-clip) overflow-auto p-2 text-xs";

function ConversationToolCallNamed(props: {
  readonly call: ConversationToolCallStep;
}): ReactNode {
  const text = useCopyText();
  const call = props.call;
  return (
    <>
      <code
        className={
          call.result?.isError === true ? "text-tone-fail" : "text-ink-1"
        }
      >
        {call.name ?? text({ id: "conversation-call-unnamed" })}
      </code>
      <span className="text-ink-3 wrap-anywhere min-w-0 grow text-sm">
        {copyOrDataText(
          text,
          conversationArgumentLine(conversationArgumentSummary(call.input)),
        )}
      </span>
    </>
  );
}

function ConversationToolCall(props: {
  readonly call: ConversationToolCallStep;
}): ReactNode {
  const text = useCopyText();
  const call = props.call;
  const asked = useContext(ConversationCallAsked) === call.id;
  const [open, setOpen] = useState(asked);
  const at = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (asked) at.current?.scrollIntoView({ block: "center" });
  }, [asked]);
  const result = call.result;
  const current = asked ? "location" : undefined;
  if (call.input === undefined && result === undefined)
    return (
      <div
        ref={at}
        className="conversation-call flex min-w-0 items-center gap-2"
        aria-current={current}
      >
        <ConversationToolCallNamed call={call} />
      </div>
    );
  return (
    <Collapsible.Root
      ref={at}
      className="conversation-call flex flex-col gap-2"
      aria-current={current}
      open={open}
      onOpenChange={setOpen}
    >
      <Collapsible.Trigger className={conversationTriggerClassName}>
        <ConversationToolCallNamed call={call} />
        <ConversationChevron />
      </Collapsible.Trigger>
      <Collapsible.Content className="flex flex-col gap-2">
        <pre className={conversationResultClassName}>
          {conversationArgumentText(call.input)}
        </pre>
        {result === undefined ? null : (
          <pre
            className={
              result.isError
                ? `${conversationResultClassName} text-tone-fail`
                : conversationResultClassName
            }
          >
            {result.text}
            {result.cut === undefined
              ? null
              : `\n${text(conversationResultCut(result.cut))}`}
          </pre>
        )}
      </Collapsible.Content>
    </Collapsible.Root>
  );
}

function ConversationWorkStepDrawn(props: {
  readonly step: ConversationWorkStep;
}): ReactNode {
  const text = useCopyText();
  const step = props.step;
  switch (step.step) {
    case "Thinking":
      return <p className="text-ink-3 whitespace-pre-wrap">{step.text}</p>;
    case "ToolCall":
      return <ConversationToolCall call={step} />;
    case "Other":
      return (
        <p className="text-ink-3 text-xs">
          {step.kind ?? text({ id: "conversation-block-unreadable" })}
        </p>
      );
  }
}

function conversationWorkStepSays(step: ConversationWorkStep): boolean {
  return step.step !== "Thinking" || step.text.length > 0;
}

function conversationActivityLabel(
  text: CopyText,
  activity: ConversationWorkActivity | undefined,
): ReactNode {
  if (activity?.activity === "Thinking")
    return text({ id: "conversation-work-thinking" });
  if (activity !== undefined && activity.name.length > 0)
    return <code className="text-ink-1 leading-tight">{activity.name}</code>;
  return text({ id: "conversation-work-working" });
}

const conversationSecondMs = 1000;

function useConversationStepTimed(
  step: number | undefined,
  joined: boolean,
): number | undefined {
  const [first, setFirst] = useState({ step, heard: !joined });
  if (first.step !== step) setFirst({ step, heard: !joined });
  const heard = first.step === step ? first.heard : !joined;
  return heard ? step : undefined;
}

function useConversationStepElapsedMs(step: number | undefined): number {
  const [elapsed, setElapsed] = useState<
    { readonly step: number; readonly ms: number } | undefined
  >(undefined);
  useEffect(() => {
    if (step === undefined) return undefined;
    const beganMs = Date.now();
    const ticking = setInterval(() => {
      setElapsed({ step, ms: Date.now() - beganMs });
    }, conversationSecondMs);
    return () => {
      clearInterval(ticking);
    };
  }, [step]);
  return elapsed !== undefined && elapsed.step === step ? elapsed.ms : 0;
}

export interface ConversationWorkUnderWay {
  readonly activity: ConversationWorkActivity | undefined;
}

function conversationWorkWords(
  text: CopyText,
  steps: readonly ConversationWorkStep[],
  underWay: ConversationWorkUnderWay | undefined,
  elapsedMs: number,
): ReactNode {
  if (underWay === undefined)
    return (
      <span className="min-w-0">{text(conversationWorkLabel(steps))}</span>
    );
  return (
    <>
      <span className="min-w-0">
        {conversationActivityLabel(text, underWay.activity)}
      </span>
      {elapsedMs < conversationSecondMs ? null : (
        <span className="num">{durationText(elapsedMs)}</span>
      )}
    </>
  );
}

const conversationWorkLineClassName =
  "conversation-work-line text-ink-3 flex w-full min-w-0 items-center gap-2 text-sm";

export function ConversationWorkCard(props: {
  readonly steps: readonly ConversationWorkStep[];
  readonly underWay?: ConversationWorkUnderWay | undefined;
  readonly live?: boolean;
  readonly open?: boolean;
}): ReactNode {
  const text = useCopyText();
  const asked = useContext(ConversationCallAsked);
  const holdsAsked =
    asked !== undefined &&
    props.steps.some((step) => conversationStepIsCall(step, asked));
  const [open, setOpen] = useState(props.open === true || holdsAsked);
  const [held, setHeld] = useState(holdsAsked);
  if (held !== holdsAsked) {
    setHeld(holdsAsked);
    if (holdsAsked) setOpen(true);
  }
  const said = props.steps.filter(conversationWorkStepSays);
  const glyph = (
    <ConversationGlyph
      filled={props.underWay !== undefined}
      live={props.underWay !== undefined && props.live === true}
    />
  );
  const activity = props.underWay?.activity;
  const elapsedMs = useConversationStepElapsedMs(
    useConversationStepTimed(
      activity === undefined ? undefined : props.steps.length,
      activity?.joined === true,
    ),
  );
  const words = conversationWorkWords(
    text,
    props.steps,
    props.underWay,
    elapsedMs,
  );
  if (said.length === 0)
    return (
      <div className={conversationWorkLineClassName}>
        {glyph}
        {words}
      </div>
    );
  return (
    <Collapsible.Root
      className="flex flex-col gap-3 text-sm"
      open={open}
      onOpenChange={setOpen}
    >
      <Collapsible.Trigger
        className={`conversation-trigger ${conversationWorkLineClassName}`}
      >
        {glyph}
        {words}
        <ConversationChevron />
      </Collapsible.Trigger>
      <Collapsible.Content>
        <ol className="conversation-steps border-edge flex flex-col border-l pl-4">
          {said.map((step, at) => (
            <li key={at} className="flex flex-col gap-1">
              <ConversationWorkStepDrawn step={step} />
            </li>
          ))}
        </ol>
      </Collapsible.Content>
    </Collapsible.Root>
  );
}

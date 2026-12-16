import { Fragment, useEffect, useState } from "react";
import type { ReactNode } from "react";

import {
  conversationExchangeBegun,
  conversationExchangeDoing,
  conversationExchangeSaid,
} from "../../core/conversation.ts";
import type {
  ConversationDoing,
  ConversationExchange,
  ConversationMarker,
  ConversationMeasures,
  ConversationStanding,
} from "../../core/conversation.ts";
import { copyOrDataText } from "../../core/copy.ts";
import type { CopyOrData } from "../../core/copy.ts";
import { failureWords, readFailedLine } from "../../core/failureWords.ts";
import type { Figure as FigureValue } from "../../core/figures.ts";
import {
  costAmountFigure,
  durationFigure,
  tokenCountUnitFigure,
} from "../../core/figures.ts";
import { runCountLabel } from "../../core/runTotals.ts";
import { conversationStandingArm } from "../../core/tones.ts";
import { CopyButton } from "../ui/CopyButton.tsx";
import { useCopyHeld } from "../ui/copyHeld.tsx";
import { Figure } from "../ui/Figure.tsx";
import { WordDetail } from "../ui/WordDetail.tsx";
import { ConversationGlyph } from "./ConversationCard.tsx";
import { useCopyText } from "../../copy/CopyProvider.tsx";

import "./conversation.css";

export type ConversationStandingDrawn = Exclude<
  ConversationStanding,
  { readonly standing: "Markers" }
>;

export function ConversationSystemLine(props: {
  readonly words: CopyOrData;
  readonly detail?: CopyOrData | undefined;
  readonly ruled?: boolean;
}): ReactNode {
  const text = useCopyText();
  const rule =
    props.ruled === true ? (
      <span className="border-edge grow border-t" aria-hidden="true" />
    ) : null;
  return (
    <p className="text-ink-3 flex items-center justify-center gap-3 text-xs">
      {rule}
      <span>
        <WordDetail
          word={copyOrDataText(text, props.words)}
          detail={props.detail}
        />
      </span>
      {rule}
    </p>
  );
}

export function conversationMarkerWords(
  marker: ConversationMarker,
): CopyOrData {
  switch (marker.marker) {
    case "Compaction":
      return { id: "conversation-marker-compaction" };
    case "Elision":
      return {
        id: "conversation-marker-elided",
        args: { bytes: runCountLabel(marker.bytes) },
      };
    case "Capped":
      return marker.sentence;
    case "Unreadable":
      return { id: "conversation-marker-unreadable" };
    case "Failure":
      return readFailedLine(undefined, marker.failure);
    case "Truncated":
      return { id: "conversation-marker-truncated" };
    case "Dropped":
      return {
        id: "conversation-marker-dropped",
        args: { count: runCountLabel(marker.count) },
      };
    case "Unreached":
      return { id: "conversation-marker-unreached" };
    case "Unlisted":
      return { id: "conversation-marker-unlisted" };
    case "NoStore":
      return { id: "conversation-marker-no-store" };
  }
}

export function conversationMarkerDetail(
  marker: ConversationMarker,
): CopyOrData | undefined {
  return marker.marker === "Failure"
    ? failureWords(marker.failure).detail
    : undefined;
}

function conversationStandingInk(standing: ConversationStandingDrawn): string {
  switch (standing.standing) {
    case "Failed":
      return "text-tone-fail";
    case "Running":
      return standing.state === "Waiting"
        ? "text-tone-parked"
        : "text-tone-live";
    case "Open":
      return "text-tone-live";
    case "Answered":
    case "Abandoned":
    case "Stopped":
      return "text-ink-3";
  }
}

function conversationMetaFigures(
  measures: ConversationMeasures | undefined,
): readonly FigureValue[] {
  if (measures === undefined) return [];
  return [
    ...(measures.tokens === undefined
      ? []
      : [tokenCountUnitFigure(measures.tokens)]),
    ...(measures.costMicros === undefined
      ? []
      : [costAmountFigure(measures.costMicros)]),
    ...(measures.durationMs === undefined
      ? []
      : [durationFigure(measures.durationMs)]),
  ];
}

export const conversationWaitWordAfterMs = 3000;

function useConversationWaitLasted(word: string | undefined): boolean {
  const [lasted, setLasted] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (word === undefined) return undefined;
    const waiting = setTimeout(() => {
      setLasted(word);
    }, conversationWaitWordAfterMs);
    return () => {
      clearTimeout(waiting);
      setLasted(undefined);
    };
  }, [word]);
  return word !== undefined && lasted === word;
}

type ConversationMetaLead = "Copy" | "Live" | "Still" | "Kept";

interface ConversationMetaDrawn {
  readonly lead: ConversationMetaLead;
  readonly word: string | undefined;
  readonly worded: boolean;
}

function conversationMetaRunning(
  doing: Exclude<ConversationDoing, { readonly doing: "Settled" }>,
  word: string,
  shown: {
    readonly live: boolean;
    readonly marked: boolean;
    readonly engine: boolean;
    readonly lasted: boolean;
    readonly copies: boolean;
  },
): ConversationMetaDrawn {
  const unsaid = { word: undefined, worded: false };
  switch (doing.doing) {
    case "Whole":
      return {
        lead: shown.copies && !shown.marked ? "Copy" : "Kept",
        ...unsaid,
      };
    case "Unbegun": {
      const said = shown.lasted ? { word, worded: true } : unsaid;
      if (shown.live && !shown.engine) return { lead: "Live", ...said };
      return { lead: shown.lasted ? "Still" : "Kept", ...said };
    }
    case "Work":
    case "Text":
      return { lead: "Kept", word, worded: false };
    case "Unnamed":
      if (shown.marked) return { lead: "Kept", word, worded: false };
      return { lead: shown.live ? "Live" : "Still", word, worded: true };
  }
}

function ConversationMetaLeadDrawn(props: {
  readonly lead: ConversationMetaLead;
  readonly said: string | undefined;
  readonly running: boolean;
}): ReactNode {
  const text = useCopyText();
  if (props.lead === "Copy" && props.said !== undefined)
    return (
      <CopyButton
        text={props.said}
        label={text({ id: "conversation-copy-answer" })}
      />
    );
  return (
    <ConversationGlyph filled={props.running} live={props.lead === "Live"} />
  );
}

const conversationMetaThere = "conversation-meta text-ink-3 text-xs";

const conversationMetaWaited =
  "conversation-meta conversation-meta-waited text-ink-3 text-xs";

export function ConversationMetaLine(props: {
  readonly exchange: ConversationExchange;
  readonly standing: ConversationStandingDrawn;
  readonly live: boolean;
  readonly marked: boolean;
  readonly engine: boolean;
}): ReactNode {
  const { exchange, standing } = props;
  const doing = conversationExchangeDoing(exchange);
  const said = conversationExchangeSaid(exchange);
  const copies = useCopyHeld() !== undefined && said !== undefined;
  const text = useCopyText();
  const arm = conversationStandingArm(
    standing,
    conversationExchangeBegun(exchange),
  );
  const word = text(arm.word);
  const parked =
    standing.standing === "Running" && standing.state === "Waiting";
  const waited = useConversationWaitLasted(
    doing.doing === "Unbegun" && !parked ? word : undefined,
  );
  const lasted = waited || parked;
  const drawn: ConversationMetaDrawn =
    doing.doing === "Settled"
      ? { lead: copies ? "Copy" : "Still", word, worded: true }
      : conversationMetaRunning(doing, word, {
          live: props.live,
          marked: props.marked,
          engine: props.engine,
          lasted,
          copies,
        });
  return (
    <div className={waited ? conversationMetaWaited : conversationMetaThere}>
      <span
        className={
          drawn.lead === "Kept"
            ? "conversation-meta-lead invisible"
            : "conversation-meta-lead"
        }
      >
        <ConversationMetaLeadDrawn
          lead={drawn.lead}
          said={said}
          running={standing.standing === "Running"}
        />
      </span>
      <p className="flex flex-wrap items-baseline gap-2">
        <span
          data-word
          className={
            drawn.worded ? conversationStandingInk(standing) : "visually-hidden"
          }
        >
          {drawn.word ?? null}
        </span>
        {conversationMetaFigures(exchange.measures).map((figure, at) => (
          <Fragment key={at}>
            <span aria-hidden="true">·</span>
            <Figure figure={figure} />
          </Fragment>
        ))}
      </p>
    </div>
  );
}

import { MessagePrimitive, useAuiState, useSmooth } from "@assistant-ui/react";
import type {
  MessagePartStatus,
  TextMessagePartComponent,
} from "@assistant-ui/react";
import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useLayoutEffect,
  useReducer,
  useState,
} from "react";
import type { ReactNode } from "react";

import { ticketReferenceSplit } from "../../../../../src/contract/ticketReference.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import {
  conversationExchangeDoing,
  conversationFailureLabel,
  conversationExchangeNamed,
  conversationExchangeParts,
} from "../../core/conversation.ts";
import type {
  ConversationAsk,
  ConversationDoing,
  ConversationExchange,
  ConversationWorkStep,
} from "../../core/conversation.ts";
import { consolePageLabel } from "../../core/consolePage.ts";
import { threadTurnKindWord, threadWakeLine } from "../../core/threads.ts";
import { Chip } from "../ui/Chip.tsx";
import { TicketReference } from "../ui/TicketReference.tsx";
import { MarkdownReport } from "../ui/MarkdownReport.tsx";
import { Notice } from "../ui/Notice.tsx";
import { ConversationCard } from "./ConversationCard.tsx";
import {
  ConversationMetaLine,
  ConversationSystemLine,
  conversationMarkerDetail,
  conversationMarkerWords,
} from "./ConversationLines.tsx";
import type { ConversationStandingDrawn } from "./ConversationLines.tsx";
import { ConversationWaiting } from "./ConversationWaiting.tsx";
import { ConversationWorkCard } from "./ConversationWorkCard.tsx";

import "./conversation.css";

export const ConversationWorkOpen = createContext(false);

export const ConversationPaced = createContext(false);

export const ConversationImage = createContext<
  ((artifact: string) => ReactNode) | undefined
>(undefined);

export const ConversationOffer = createContext<
  | ((step: ConversationWorkStep, exchange: ConversationExchange) => ReactNode)
  | undefined
>(undefined);

export interface ConversationIndicatedHeld {
  readonly named: string | undefined;
  readonly engine: boolean;
}

export const ConversationIndicated = createContext<ConversationIndicatedHeld>({
  named: undefined,
  engine: false,
});

const ConversationMarked = createContext(false);

const ConversationMarkedSaid = createContext<(by: number) => void>(
  () => undefined,
);

const ConversationLetting = createContext(false);

const ConversationLettingSaid = createContext<(by: number) => void>(
  () => undefined,
);

function conversationMarksCounted(held: number, by: number): number {
  return held + by;
}

export function ConversationLettingHeld(props: {
  readonly children: ReactNode;
}): ReactNode {
  const [marks, marked] = useReducer(conversationMarksCounted, 0);
  return (
    <ConversationLettingSaid.Provider value={marked}>
      <ConversationLetting.Provider value={marks > 0}>
        {props.children}
      </ConversationLetting.Provider>
    </ConversationLettingSaid.Provider>
  );
}

type ConversationTextPlace = "Closed" | "Cut" | "Last" | "UnderWay";

const ConversationTextPlaced = createContext<ConversationTextPlace>("Last");

function ConversationMarkHeld(props: {
  readonly children: ReactNode;
}): ReactNode {
  const [marks, counted] = useReducer(conversationMarksCounted, 0);
  const surface = useContext(ConversationLettingSaid);
  const marked = useCallback(
    (by: number): void => {
      counted(by);
      surface(by);
    },
    [surface],
  );
  return (
    <ConversationMarkedSaid.Provider value={marked}>
      <ConversationMarked.Provider value={marks > 0}>
        {props.children}
      </ConversationMarked.Provider>
    </ConversationMarkedSaid.Provider>
  );
}

export interface ConversationCustom {
  readonly exchange: ConversationExchange;
  readonly side: "Ask" | "Answer";
}

function conversationHeld(custom: unknown): ConversationExchange | undefined {
  if (custom === null || typeof custom !== "object") return undefined;
  return (custom as Partial<ConversationCustom>).exchange;
}

function useConversationExchange(): ConversationExchange | undefined {
  return useAuiState((state) =>
    conversationHeld(state.message.metadata.custom),
  );
}

const ConversationSaid: TextMessagePartComponent = (props) => (
  <>
    {ticketReferenceSplit(props.text).map((segment, at) =>
      segment.kind === "Text" ? (
        <Fragment key={at}>{segment.text}</Fragment>
      ) : (
        <TicketReference key={at} ticket={segment.ticket} />
      ),
    )}
  </>
);

const conversationPartWhole: MessagePartStatus = { type: "complete" };

const ConversationReport: TextMessagePartComponent = (props) => {
  const paced = useContext(ConversationPaced);
  const place = useContext(ConversationTextPlaced);
  const [closed, setClosed] = useState(false);
  if ((place === "Closed" || place === "Cut") && !closed) setClosed(true);
  const shown = useSmooth(
    { ...props, status: conversationPartWhole },
    paced && !closed,
  );
  const writing = place === "UnderWay" || shown.text.length < props.text.length;
  const marked = useContext(ConversationMarkedSaid);
  useLayoutEffect(() => {
    if (!writing) return undefined;
    marked(1);
    return () => {
      marked(-1);
    };
  }, [marked, writing]);
  return (
    <div className={writing ? "conversation-writing" : undefined}>
      <MarkdownReport
        text={shown.text}
        bare
        writing={writing}
        cut={place === "Cut"}
      />
    </div>
  );
};

const conversationReportComponents = { Text: ConversationReport };

function ConversationBubble(props: {
  readonly message: Extract<ConversationAsk, { readonly ask: "Message" }>;
}): ReactNode {
  const text = useCopyText();
  const image = useContext(ConversationImage);
  const { context, page, images } = props.message;
  return (
    <div className="flex flex-col items-end gap-2">
      {context === undefined ? null : (
        <ConversationCard label={text({ id: "conversation-context" })}>
          <MarkdownReport text={context} bare />
        </ConversationCard>
      )}
      {page === undefined ? null : (
        <Chip>
          <span className="visually-hidden">
            {text({ id: "conversation-sent-from" })}{" "}
          </span>
          {text(consolePageLabel(page))}
        </Chip>
      )}
      {images === undefined || image === undefined ? null : (
        <ul
          aria-label={text({ id: "conversation-images" })}
          className="flex max-w-[85%] flex-wrap justify-end gap-2"
        >
          {images.map((artifact, at) => (
            <li key={at}>{image(artifact)}</li>
          ))}
        </ul>
      )}
      <div className="bg-bubble rounded-3 max-w-[85%] px-4 py-3 wrap-anywhere whitespace-pre-wrap">
        <MessagePrimitive.Parts components={{ Text: ConversationSaid }} />
      </div>
    </div>
  );
}

function ConversationObservation(props: { readonly text: string }): ReactNode {
  const text = useCopyText();
  const observation = text({ id: "conversation-observation" });
  return (
    <>
      <ConversationSystemLine words={observation} />
      <ConversationCard label={observation}>
        <pre className="max-h-(--height-clip) overflow-auto">{props.text}</pre>
      </ConversationCard>
    </>
  );
}

function ConversationAskBody(props: {
  readonly exchange: ConversationExchange;
}): ReactNode {
  const ask = props.exchange.ask;
  if (ask === undefined) return null;
  switch (ask.ask) {
    case "Message":
      return <ConversationBubble message={ask} />;
    case "Wake":
      return <ConversationSystemLine words={threadWakeLine(ask)} />;
    case "Document":
      return <ConversationSystemLine words={threadTurnKindWord(ask.kind)} />;
    case "Observation":
      return <ConversationObservation text={ask.text} />;
  }
}

export function ConversationAskMessage(): ReactNode {
  const exchange = useConversationExchange();
  if (exchange === undefined) return null;
  return (
    <MessagePrimitive.Root className="flex flex-col gap-3">
      {exchange.before.map((marker, at) => (
        <ConversationSystemLine
          key={at}
          words={conversationMarkerWords(marker)}
          detail={conversationMarkerDetail(marker)}
          ruled
        />
      ))}
      <ConversationAskBody exchange={exchange} />
    </MessagePrimitive.Root>
  );
}

function conversationTextPlace(
  last: boolean,
  underWay: boolean,
  stopped: boolean,
): ConversationTextPlace {
  if (stopped) return last ? "Cut" : "Closed";
  if (!last) return "Closed";
  return underWay ? "UnderWay" : "Last";
}

function conversationPartsDrawn(
  exchange: ConversationExchange,
  doing: ConversationDoing,
  shown: {
    readonly open: boolean;
    readonly mine: boolean;
    readonly stopped: boolean;
    readonly offer:
      | ((
          step: ConversationWorkStep,
          exchange: ConversationExchange,
        ) => ReactNode)
      | undefined;
  },
): readonly ReactNode[] {
  const parts = conversationExchangeParts(exchange);
  const drawn: ReactNode[] = [];
  let texts = 0;
  parts.forEach((part, at) => {
    const last = at === parts.length - 1;
    if (part.part === "Work") {
      drawn.push(
        <ConversationWorkCard
          key={`work-${String(texts)}`}
          steps={part.steps}
          underWay={last && doing.doing === "Work" ? doing : undefined}
          live={shown.mine}
          open={shown.open}
        />,
      );
      const { offer } = shown;
      if (offer !== undefined)
        for (const step of part.steps) {
          const offered = offer(step, exchange);
          if (offered !== null && offered !== undefined)
            drawn.push(
              <Fragment
                key={`offer-${String(texts)}-${conversationStepKey(step)}`}
              >
                {offered}
              </Fragment>,
            );
        }
      return;
    }
    drawn.push(
      <ConversationTextPlaced.Provider
        key={`text-${String(texts)}`}
        value={conversationTextPlace(
          last,
          shown.mine && doing.doing === "Text",
          shown.stopped,
        )}
      >
        <MessagePrimitive.PartByIndex
          index={texts}
          components={conversationReportComponents}
        />
      </ConversationTextPlaced.Provider>,
    );
    texts += 1;
  });
  return drawn;
}

function conversationStepKey(step: ConversationWorkStep): string {
  return step.step === "ToolCall" ? step.id : step.step;
}

function ConversationEngine(props: { readonly mine: boolean }): ReactNode {
  const letting = useContext(ConversationLetting);
  return props.mine && !letting ? (
    <ConversationWaiting />
  ) : (
    <div className="conversation-waiting-kept" aria-hidden="true" />
  );
}

function ConversationAnswerBody(props: {
  readonly exchange: ConversationExchange;
  readonly standing: ConversationStandingDrawn;
}): ReactNode {
  const text = useCopyText();
  const { exchange, standing } = props;
  const indicated = useContext(ConversationIndicated);
  const marked = useContext(ConversationMarked);
  const open = useContext(ConversationWorkOpen);
  const offer = useContext(ConversationOffer);
  const doing = conversationExchangeDoing(exchange);
  const mine = indicated.named === conversationExchangeNamed(exchange);
  return (
    <>
      {conversationPartsDrawn(exchange, doing, {
        open,
        mine,
        stopped: standing.standing === "Stopped",
        offer,
      })}
      {doing.doing === "Unbegun" && indicated.engine ? (
        <ConversationEngine mine={mine} />
      ) : null}
      {standing.standing === "Failed" && standing.failure !== undefined ? (
        <Notice
          tone="danger"
          detail={text(conversationFailureLabel(standing.failure))}
        />
      ) : null}
      <ConversationMetaLine
        exchange={exchange}
        standing={standing}
        live={mine}
        marked={marked}
        engine={indicated.engine}
      />
    </>
  );
}

export function ConversationAnswerMessage(): ReactNode {
  const exchange = useConversationExchange();
  if (exchange === undefined) return null;
  const standing = exchange.standing;
  if (standing.standing === "Markers") return null;
  return (
    <MessagePrimitive.Root
      className="conversation-answer flex flex-col gap-3"
      aria-busy={standing.standing === "Running"}
    >
      <ConversationMarkHeld>
        <ConversationAnswerBody exchange={exchange} standing={standing} />
      </ConversationMarkHeld>
    </MessagePrimitive.Root>
  );
}

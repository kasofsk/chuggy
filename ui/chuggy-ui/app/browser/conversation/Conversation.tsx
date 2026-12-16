import {
  AssistantRuntimeProvider,
  ThreadPrimitive,
  useExternalStoreRuntime,
  useThreadViewport,
} from "@assistant-ui/react";
import type {
  AppendMessage,
  AssistantRuntime,
  ExternalThreadQueueAdapter,
  MessageState,
  MessageStatus,
  ThreadMessageLike,
} from "@assistant-ui/react";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import {
  conversationAttachedWith,
  conversationAttachmentsRestored,
} from "../../core/conversationAttachments.ts";
import type {
  ConversationAttaches,
  ConversationAttachment,
  ConversationAttachRefusal,
} from "../../core/conversationAttachments.ts";
import { conversationCommandTyped } from "../../core/conversationCommand.ts";
import { conversationAnnounced } from "../../core/conversationAnnounced.ts";
import type { ConversationAnnouncement } from "../../core/conversationAnnounced.ts";
import { copyOrDataText } from "../../core/copy.ts";
import {
  conversationExchangeNamed,
  conversationExchangeParts,
  conversationIndicatedNamed,
  conversationIndicator,
  conversationBoxRestored,
  conversationTurnStoppable,
} from "../../core/conversation.ts";
import type {
  ConversationExchange,
  ConversationWorkStep,
} from "../../core/conversation.ts";
import type { RunPrompt } from "../../core/runConfiguration.ts";
import { ConversationComposer } from "./ConversationComposer.tsx";
import type {
  ConversationComposerAttached,
  ConversationComposerProps,
} from "./ConversationComposer.tsx";
import {
  ConversationAnswerMessage,
  ConversationAskMessage,
  ConversationImage,
  ConversationOffer,
  ConversationIndicated,
  ConversationLettingHeld,
  ConversationPaced,
  ConversationWorkOpen,
} from "./ConversationExchange.tsx";
import {
  ConversationEarlier,
  ConversationPrompt,
} from "./ConversationPrompt.tsx";
import type { ConversationEarlierProps } from "./ConversationPrompt.tsx";
import { ConversationWaiting } from "./ConversationWaiting.tsx";
import { ConversationCallAsked } from "./ConversationWorkCard.tsx";
import { Notice } from "../ui/Notice.tsx";

export type {
  ConversationComposerProps,
  ConversationSent,
} from "./ConversationComposer.tsx";
export type { ConversationEarlierProps } from "./ConversationPrompt.tsx";

function conversationStatus(exchange: ConversationExchange): MessageStatus {
  const standing = exchange.standing;
  switch (standing.standing) {
    case "Running":
      return { type: "running" };
    case "Answered":
      return { type: "complete", reason: "stop" };
    case "Failed":
      return {
        type: "incomplete",
        reason: "error",
        error: standing.failure ?? null,
      };
    case "Abandoned":
    case "Stopped":
      return { type: "incomplete", reason: "cancelled" };
    case "Open":
    case "Markers":
      return { type: "incomplete", reason: "other" };
  }
}

function conversationExchangeMessages(
  exchange: ConversationExchange,
): readonly ThreadMessageLike[] {
  const named = conversationExchangeNamed(exchange);
  return [
    {
      id: `${named}-ask`,
      role: exchange.ask?.ask === "Message" ? "user" : "system",
      content: [
        {
          type: "text",
          text: exchange.ask?.ask === "Message" ? exchange.ask.text : "",
        },
      ],
      metadata: { custom: { exchange, side: "Ask" } },
    },
    {
      id: `${named}-answer`,
      role: "assistant",
      content: conversationExchangeParts(exchange).flatMap((part) =>
        part.part === "Text"
          ? [{ type: "text" as const, text: part.text }]
          : [],
      ),
      status: conversationStatus(exchange),
      metadata: { custom: { exchange, side: "Answer" } },
    },
  ];
}

const conversationMessagesMade = new WeakMap<
  ConversationExchange,
  readonly ThreadMessageLike[]
>();

function conversationMessages(
  exchanges: readonly ConversationExchange[],
): readonly ThreadMessageLike[] {
  return exchanges.flatMap((exchange) => {
    const made =
      conversationMessagesMade.get(exchange) ??
      conversationExchangeMessages(exchange);
    conversationMessagesMade.set(exchange, made);
    return made;
  });
}

function conversationMessageKept(
  message: ThreadMessageLike,
): ThreadMessageLike {
  return message;
}

function conversationRunning(
  exchanges: readonly ConversationExchange[],
): boolean {
  return exchanges.some((exchange) => exchange.standing.standing === "Running");
}

function conversationAppendedText(message: AppendMessage): string {
  return message.content
    .flatMap((part) => (part.type === "text" ? [part.text] : []))
    .join("");
}

export const conversationStopBeatMs = 300;

interface ConversationStopPress {
  readonly atMs: number;
  answered: boolean;
}

interface ConversationStopBeat {
  readonly ignores: () => boolean;
  readonly rests: boolean;
  readonly pressed: (stop: Promise<void>) => void;
}

interface ConversationStopResting {
  readonly beat: boolean;
  readonly unanswered: boolean;
}

function useConversationStopBeat(): ConversationStopBeat {
  const last = useRef<ConversationStopPress | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [resting, setResting] = useState<ConversationStopResting>({
    beat: false,
    unanswered: false,
  });
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  const ignores = useCallback(() => {
    const press = last.current;
    if (press === undefined) return false;
    if (performance.now() - press.atMs < conversationStopBeatMs) return true;
    return !press.answered;
  }, []);
  const pressed = useCallback((stop: Promise<void>) => {
    const press = { atMs: performance.now(), answered: false };
    last.current = press;
    const over = (): void => {
      const leftMs = conversationStopBeatMs - (performance.now() - press.atMs);
      if (leftMs > 0) timer.current = setTimeout(over, leftMs);
      else setResting((was) => ({ ...was, beat: false }));
    };
    clearTimeout(timer.current);
    timer.current = setTimeout(over, conversationStopBeatMs);
    setResting({ beat: true, unanswered: true });
    const answered = (): void => {
      press.answered = true;
      setResting((was) => ({ ...was, unanswered: false }));
    };
    stop.then(answered, answered);
  }, []);
  const rests = resting.beat || resting.unanswered;
  return useMemo(
    () => ({ ignores, rests, pressed }),
    [ignores, rests, pressed],
  );
}

interface ConversationAttachmentsHeld extends ConversationComposerAttached {
  readonly taken: () => readonly ConversationAttachment[];
  readonly restored: (back: readonly ConversationAttachment[]) => void;
}

async function conversationFileAttachment(
  file: File,
): Promise<ConversationAttachment> {
  return {
    mediaType: file.type,
    content: new Uint8Array(await file.arrayBuffer()),
  };
}

function useConversationAttachments(
  attaches: ConversationAttaches | undefined,
): ConversationAttachmentsHeld {
  const held = useRef<readonly ConversationAttachment[]>([]);
  const [attached, setAttached] = useState<readonly ConversationAttachment[]>(
    [],
  );
  const [attachRefused, setAttachRefused] = useState<
    ConversationAttachRefusal | undefined
  >(undefined);
  const put = (next: readonly ConversationAttachment[]): void => {
    held.current = next;
    setAttached(next);
  };
  const attach = async (files: readonly File[]): Promise<void> => {
    if (attaches === undefined) return;
    const pasted = await Promise.all(files.map(conversationFileAttachment));
    const next = conversationAttachedWith(held.current, pasted, attaches);
    put(next.attached);
    setAttachRefused(next.refused);
  };
  return {
    attached,
    attachRefused,
    onAttach: (files) => {
      void attach(files);
    },
    onDetach: (attachment) => {
      put(held.current.filter((kept) => kept !== attachment));
      setAttachRefused(undefined);
    },
    taken: () => {
      const taken = held.current;
      put([]);
      setAttachRefused(undefined);
      return taken;
    },
    restored: (back) => {
      const next = conversationAttachmentsRestored(held.current, back);
      put(next);
      if (attaches !== undefined && next.length > attaches.countMax)
        setAttachRefused("Bound");
    },
  };
}

async function conversationDispatched(
  message: AppendMessage,
  composer: ConversationComposerProps | undefined,
  held: {
    readonly attachments: ConversationAttachmentsHeld;
    readonly setSending: (sending: boolean) => void;
    readonly restore: ConversationRestore;
  },
): Promise<void> {
  if (composer === undefined) return;
  const text = conversationAppendedText(message);
  const commands = composer.commands;
  const command =
    commands === undefined
      ? undefined
      : conversationCommandTyped(commands.offered, text);
  if (commands !== undefined && command !== undefined) {
    commands.onCommand(command);
    return;
  }
  const attached = held.attachments.taken();
  if (attached.length > (composer.attaches?.countMax ?? 0)) {
    held.restore(text, attached);
    return;
  }
  held.setSending(true);
  const sent = await composer.onSend(text, attached);
  held.setSending(false);
  if (sent === "Kept") held.restore(text, attached);
}

function useConversationRuntime(props: {
  readonly exchanges: readonly ConversationExchange[];
  readonly composer: ConversationComposerProps | undefined;
  readonly stoppable: string | undefined;
  readonly beat: ConversationStopBeat;
  readonly onSending: (sending: boolean) => void;
  readonly attachments: ConversationAttachmentsHeld;
}): AssistantRuntime {
  const setSending = props.onSending;
  const dispatchRef = useRef<(message: AppendMessage) => Promise<void>>(() =>
    Promise.resolve(),
  );
  const restoreRef = useRef<ConversationRestore>(() => undefined);
  const queue = useMemo<ExternalThreadQueueAdapter>(
    () => ({
      items: [],
      steerItems: [],
      enqueue: (message) => void dispatchRef.current(message),
      steer: (message) => void dispatchRef.current(message),
      move: () => undefined,
      edit: () => undefined,
      remove: () => undefined,
    }),
    [],
  );
  const dispatch = (message: AppendMessage): Promise<void> =>
    conversationDispatched(message, props.composer, {
      attachments: props.attachments,
      setSending,
      restore: (text, attached) => {
        restoreRef.current(text, attached);
      },
    });
  const onStop = props.composer?.onStop;
  const { stoppable, beat } = props;
  const runtime = useExternalStoreRuntime<ThreadMessageLike>({
    queue,
    messages: conversationMessages(props.exchanges),
    isRunning: conversationRunning(props.exchanges),
    isSendDisabled: props.composer === undefined || !props.composer.takes,
    convertMessage: conversationMessageKept,
    onNew: dispatch,
    ...(onStop === undefined
      ? {}
      : {
          onCancel: () => {
            if (stoppable !== undefined) beat.pressed(onStop(stoppable));
            return Promise.resolve();
          },
        }),
  });
  const led = useRef<string | undefined>(undefined);
  useEffect(() => {
    dispatchRef.current = dispatch;
    restoreRef.current = (text, attached) => {
      const box = runtime.thread.composer;
      const restored = conversationBoxRestored(
        { text: box.getState().text, back: led.current },
        text,
      );
      led.current = restored.back;
      box.setText(restored.text);
      props.attachments.restored(attached);
    };
  });
  useConversationBack(props.composer?.back, restoreRef);
  return runtime;
}

type ConversationRestore = (
  text: string,
  attached: readonly ConversationAttachment[],
) => void;

function useConversationBack(
  back: ConversationComposerProps["back"],
  restore: { readonly current: ConversationRestore },
): void {
  const put = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (back === undefined || put.current === back.text) {
      put.current = back?.text;
      return;
    }
    put.current = back.text;
    restore.current(back.text, back.attached ?? []);
    back.taken();
  });
}

function conversationMessageDrawn(value: {
  readonly message: MessageState;
}): ReactNode {
  return value.message.role === "assistant" ? (
    <ConversationAnswerMessage />
  ) : (
    <ConversationAskMessage />
  );
}

function ConversationBottom(): ReactNode {
  const text = useCopyText();
  const atBottom = useThreadViewport((viewport) => viewport.isAtBottom);
  if (atBottom) return null;
  return (
    <div className="conversation-bottom-band">
      <ThreadPrimitive.ScrollToBottom
        className="conversation-bottom"
        aria-label={text({ id: "conversation-bottom" })}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3">
          <path
            d="M8 3 L8 13 M4 9 L8 13 L12 9"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </ThreadPrimitive.ScrollToBottom>
    </div>
  );
}

const conversationAnnouncementsMax = 8;

interface ConversationAnnouncementHeld {
  readonly key: number;
  readonly lines: ConversationAnnouncement;
}

interface ConversationAnnouncementsSeen {
  readonly exchanges: readonly ConversationExchange[] | undefined;
  readonly said: readonly ConversationAnnouncementHeld[];
  readonly count: number;
}

function useConversationAnnouncements(
  exchanges: readonly ConversationExchange[] | undefined,
): readonly ConversationAnnouncementHeld[] {
  const [seen, setSeen] = useState<ConversationAnnouncementsSeen>({
    exchanges,
    said: [],
    count: 0,
  });
  if (seen.exchanges !== exchanges) {
    const lines = conversationAnnounced(seen.exchanges, exchanges ?? []);
    setSeen(
      lines === undefined
        ? { ...seen, exchanges }
        : {
            exchanges,
            said: [...seen.said, { key: seen.count, lines }].slice(
              -conversationAnnouncementsMax,
            ),
            count: seen.count + 1,
          },
    );
  }
  return seen.said;
}

function ConversationAnnouncements(props: {
  readonly exchanges: readonly ConversationExchange[] | undefined;
}): ReactNode {
  const text = useCopyText();
  const said = useConversationAnnouncements(props.exchanges);
  return (
    <div
      role="log"
      aria-live="polite"
      aria-label={text({ id: "conversation-region" })}
      className="visually-hidden"
    >
      {said.map((held) => (
        <p key={held.key}>
          {held.lines.map((line) => copyOrDataText(text, line)).join("\n")}
        </p>
      ))}
    </div>
  );
}

function ConversationEmpty(props: {
  readonly title: string | undefined;
  readonly sentence: string;
}): ReactNode {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-2 text-center">
      {props.title === undefined ? null : <h2>{props.title}</h2>}
      <p className="text-ink-3">{props.sentence}</p>
    </div>
  );
}

function ConversationBody(props: {
  readonly reading: boolean;
  readonly empty: boolean;
  readonly emptyTitle: string | undefined;
  readonly sentence: string | undefined;
}): ReactNode {
  const text = useCopyText();
  if (props.reading)
    return (
      <Notice
        tone="info"
        inline
        detail={text({ id: "conversation-loading" })}
      />
    );
  if (props.empty)
    return props.sentence === undefined ? null : (
      <ConversationEmpty title={props.emptyTitle} sentence={props.sentence} />
    );
  return (
    <ThreadPrimitive.Messages>
      {conversationMessageDrawn}
    </ThreadPrimitive.Messages>
  );
}

function ConversationDrawn(props: {
  readonly workOpen: boolean;
  readonly paced: boolean;
  readonly named: string | undefined;
  readonly engine: boolean;
  readonly image: ConversationProps["image"];
  readonly offer: ConversationProps["offer"];
  readonly children: ReactNode;
}): ReactNode {
  const { named, engine } = props;
  const indicated = useMemo(() => ({ named, engine }), [named, engine]);
  return (
    <ConversationWorkOpen.Provider value={props.workOpen}>
      <ConversationPaced.Provider value={props.paced}>
        <ConversationIndicated.Provider value={indicated}>
          <ConversationImage.Provider value={props.image}>
            <ConversationOffer.Provider value={props.offer}>
              <ConversationLettingHeld>
                {props.children}
              </ConversationLettingHeld>
            </ConversationOffer.Provider>
          </ConversationImage.Provider>
        </ConversationIndicated.Provider>
      </ConversationPaced.Provider>
    </ConversationWorkOpen.Provider>
  );
}

export interface ConversationProps {
  readonly exchanges: readonly ConversationExchange[];
  readonly composer?: ConversationComposerProps;
  readonly unsendable?: ReactNode;
  readonly empty?: string;
  readonly emptyTitle?: string;
  readonly reading?: boolean;
  readonly pane?: boolean;
  readonly prompt?: RunPrompt;
  readonly earlier?: ConversationEarlierProps;
  readonly workOpen?: boolean;
  readonly paced?: boolean;
  readonly image?: (artifact: string) => ReactNode;
  readonly offer?: (
    step: ConversationWorkStep,
    exchange: ConversationExchange,
  ) => ReactNode;
}

function ConversationFoot(props: {
  readonly composer: ConversationComposerProps | undefined;
  readonly unsendable: ReactNode;
  readonly pane: boolean;
  readonly sending: boolean;
  readonly stoppable: string | undefined;
  readonly beat: ConversationStopBeat;
  readonly attachments: ConversationComposerAttached;
}): ReactNode {
  const { beat, attachments, composer } = props;
  if (composer === undefined && props.unsendable === undefined) return null;
  return (
    <div
      className={`conversation-column mx-auto w-full ${props.pane ? "conversation-foot" : "pt-4"}`}
    >
      {composer === undefined ? (
        props.unsendable
      ) : (
        <ConversationComposer
          {...composer}
          busy={props.sending}
          stops={props.stoppable !== undefined}
          stopIgnores={beat.ignores}
          stopRests={beat.rests}
          attached={attachments.attached}
          attachRefused={attachments.attachRefused}
          onAttach={attachments.onAttach}
          onDetach={attachments.onDetach}
        />
      )}
    </div>
  );
}

function ConversationViewport(props: {
  readonly children: ReactNode;
}): ReactNode {
  const asked = useContext(ConversationCallAsked);
  return (
    <ThreadPrimitive.Viewport
      className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
      {...(asked === undefined
        ? {}
        : { autoScroll: false, scrollToBottomOnInitialize: false })}
    >
      {props.children}
    </ThreadPrimitive.Viewport>
  );
}

export function Conversation(props: ConversationProps): ReactNode {
  const reading = props.reading === true;
  const activeExchanges = reading ? [] : props.exchanges;
  const [sending, setSending] = useState(false);
  const indicator = conversationIndicator(activeExchanges, {
    drawn: props.composer !== undefined,
    sending,
  });
  const stoppable =
    props.composer?.onStop === undefined
      ? undefined
      : conversationTurnStoppable(activeExchanges, indicator);
  const beat = useConversationStopBeat();
  const attachments = useConversationAttachments(props.composer?.attaches);
  const runtime = useConversationRuntime({
    exchanges: activeExchanges,
    composer: props.composer,
    stoppable,
    beat,
    onSending: setSending,
    attachments,
  });
  const heard = reading ? undefined : props.exchanges;
  const inset = props.pane === true ? "px-4 py-4" : "";
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <ThreadPrimitive.Root className="conversation flex h-full min-h-0 flex-col">
        <ConversationAnnouncements exchanges={heard} />
        <ConversationViewport>
          <div
            className={`conversation-column mx-auto flex w-full flex-col gap-6 ${inset}`}
          >
            {props.prompt === undefined ? null : (
              <ConversationPrompt prompt={props.prompt} />
            )}
            {props.earlier === undefined ? null : (
              <ConversationEarlier {...props.earlier} />
            )}
            <ConversationDrawn
              workOpen={props.workOpen === true}
              paced={props.paced === true}
              named={conversationIndicatedNamed(activeExchanges, indicator)}
              engine={props.composer !== undefined}
              image={props.image}
              offer={props.offer}
            >
              <ConversationBody
                reading={reading}
                empty={props.exchanges.length === 0}
                emptyTitle={props.emptyTitle}
                sentence={props.empty}
              />
            </ConversationDrawn>
            {indicator.indicator === "Engine" ? <ConversationWaiting /> : null}
          </div>
        </ConversationViewport>
        <ConversationBottom />
        <ConversationFoot
          composer={props.composer}
          unsendable={props.unsendable}
          pane={props.pane === true}
          sending={sending}
          stoppable={stoppable}
          beat={beat}
          attachments={attachments}
        />
      </ThreadPrimitive.Root>
    </AssistantRuntimeProvider>
  );
}

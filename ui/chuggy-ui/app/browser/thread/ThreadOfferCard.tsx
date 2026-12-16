import { useQueries } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type { PublicMutation } from "../../../../../src/contract/requests.ts";
import type {
  DraftResponse,
  ThreadResponse,
} from "../../../../../src/contract/responses.ts";
import type { ThreadOfferReply } from "../../../../../src/contract/threadOffers.ts";
import { apiReplyThreadOffer } from "../../core/apiRoutes.ts";
import { base64urlFromBytes } from "../../core/base64url.ts";
import { operationFailureSentence } from "../../core/codeSentences.ts";
import type { ApiPorts } from "../../core/apiRequest.ts";
import { consoleWriteKey } from "../../core/consoleWrite.ts";
import type {
  ConversationExchange,
  ConversationWorkStep,
} from "../../core/conversation.ts";
import type { ConsoleWrite } from "../../core/consoleWrite.ts";
import {
  followOperation,
  operationIdBytesCount,
} from "../../core/operationFollow.ts";
import { draftQuery, ticketQuery } from "../../core/ticketQueries.ts";
import {
  threadOfferAnswerOf,
  threadOfferConfirmed,
  threadOfferOf,
  threadOfferReplies,
  threadOfferReleaseMutation,
  threadOfferReleaseStanding,
  threadOfferRevokeMutation,
  threadOfferRevokeStanding,
  threadOfferSentence,
  threadOfferSettledSentence,
  threadOfferSupersededSentence,
  threadOfferUnreadSentence,
  threadOfferUnsentKept,
  threadOfferUnsentLetGo,
  threadOfferUnsentOf,
  threadOfferWaitingSentence,
} from "../../core/threadOffers.ts";
import type {
  ThreadOfferAnswer,
  ThreadOfferCall,
  ThreadOfferStanding,
} from "../../core/threadOffers.ts";
import {
  panelQueryState,
  usePanelQueryOptions,
  usePanelState,
} from "../api.ts";
import { useConsoleWrite } from "../consoleWrite.tsx";
import type { ConsoleWriting } from "../consoleWrite.tsx";
import { PanelUnready } from "../DataPanel.tsx";
import { drawBytes, persistentStore } from "../ports.ts";
import { Button } from "../ui/Button.tsx";
import { Notice } from "../ui/Notice.tsx";
import { TicketReference } from "../ui/TicketReference.tsx";
import {
  ThreadOfferDraftSubject,
  ThreadOfferTicketSubject,
} from "./ThreadOfferSubject.tsx";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { CopyText } from "../../core/copy.ts";

type ThreadOfferPressed =
  | { readonly decision: "Declined" }
  | {
      readonly decision: "Confirmed";
      readonly mutation: PublicMutation;
      readonly operation: string;
    }
  | { readonly decision: "Resent"; readonly reply: ThreadOfferReply };

type ThreadOfferWriting = ConsoleWriting<ThreadOfferPressed, ThreadOfferReply>;

export function threadOfferReplyTurn(call: string): string {
  return `offer-reply-${call}`;
}

async function threadOfferWriteReply(
  ports: ApiPorts,
  partition: PartitionIdentity,
  session: string,
  offer: ThreadOfferCall,
  pressed: ThreadOfferPressed,
): Promise<ThreadOfferReply> {
  if (pressed.decision === "Resent") return pressed.reply;
  if (pressed.decision === "Declined")
    return { call: offer.call, decision: "Declined" };
  threadOfferUnsentKept(persistentStore, session, {
    call: offer.call,
    decision: "Confirmed",
    outcome: "Unsettled",
  });
  const followed = await followOperation(
    ports,
    partition,
    { operation: pressed.operation, mutation: pressed.mutation },
    offer.ticket,
    () => undefined,
  );
  return threadOfferConfirmed(offer.call, followed.step);
}

function threadOfferWrite(
  partition: PartitionIdentity,
  session: string,
  offer: ThreadOfferCall,
  text: CopyText,
): ConsoleWrite<ThreadOfferPressed, ThreadOfferReply> {
  return {
    mutationKey: consoleWriteKey(
      "thread-offer",
      partition.tenant,
      partition.project,
      session,
      offer.call,
    ),
    write: async (ports, pressed) => {
      const reply = await threadOfferWriteReply(
        ports,
        partition,
        session,
        offer,
        pressed,
      );
      threadOfferUnsentKept(persistentStore, session, reply);
      const sent = await apiReplyThreadOffer(ports, partition, session, {
        turn: threadOfferReplyTurn(offer.call),
        reply,
      });
      if (sent.outcome !== "Ok") return sent;
      threadOfferUnsentLetGo(persistentStore, session, offer.call);
      return { outcome: "Ok", value: reply };
    },
    refusal: (failure) => text(operationFailureSentence(failure)),
  };
}

function ThreadOfferShell(props: {
  readonly offer: ThreadOfferCall;
  readonly children: ReactNode;
}): ReactNode {
  const text = useCopyText();
  return (
    <section
      aria-label={text({ id: "chat-offer" })}
      className="bg-surface-1 border-edge rounded-3 flex flex-col gap-2 border p-3"
    >
      <p className="text-sm font-medium">
        {text(threadOfferSentence(props.offer))}
      </p>
      {props.children}
    </section>
  );
}

function ThreadOfferRefused(props: {
  readonly writing: ThreadOfferWriting;
}): ReactNode {
  const { error } = props.writing;
  return error === null ? null : (
    <Notice tone="danger" inline detail={error.message} />
  );
}

function ThreadOfferResend(props: {
  readonly offer: ThreadOfferCall;
  readonly reply: ThreadOfferReply;
  readonly writing: ThreadOfferWriting;
}): ReactNode {
  const text = useCopyText();
  const { offer, reply, writing } = props;
  return (
    <>
      <p className="text-ink-3 text-sm">
        {text({
          id: "chat-offer-unsent",
          args: { settled: threadOfferSettledSentence(offer, reply) },
        })}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="primary"
          busy={writing.isPending}
          disabled={writing.isPending}
          onClick={() => {
            writing.mutate({ decision: "Resent", reply });
          }}
        >
          {text({ id: "chat-offer-resend" })}
        </Button>
      </div>
      <ThreadOfferRefused writing={writing} />
    </>
  );
}

function ThreadOfferWaiting(props: {
  readonly tickets: readonly number[];
}): ReactNode {
  const text = useCopyText();
  return (
    <p className="text-ink-3 flex flex-wrap items-center gap-1 text-sm">
      {text(threadOfferWaitingSentence)}
      {props.tickets.map((ticket) => (
        <TicketReference key={ticket} ticket={ticket} />
      ))}
    </p>
  );
}

function ThreadOfferDecline(props: {
  readonly writing: ThreadOfferWriting;
}): ReactNode {
  const text = useCopyText();
  const { writing } = props;
  return (
    <Button
      size="sm"
      disabled={writing.isPending}
      onClick={() => {
        writing.mutate({ decision: "Declined" });
      }}
    >
      {text({ id: "chat-offer-decline" })}
    </Button>
  );
}

function ThreadOfferOpen(props: {
  readonly writing: ThreadOfferWriting;
  readonly standing: ThreadOfferStanding;
  readonly mutation: PublicMutation | undefined;
}): ReactNode {
  const text = useCopyText();
  const { writing, standing, mutation } = props;
  if (standing.standing === "Superseded")
    return (
      <p className="text-ink-3 text-sm">
        {text(threadOfferSupersededSentence)}
      </p>
    );
  if (standing.standing === "Closed")
    return <p className="text-ink-3 text-sm">{text(standing.why)}</p>;
  if (standing.standing === "Unread")
    return <PanelUnready state={standing.read} />;
  if (standing.standing === "Waiting")
    return (
      <>
        <ThreadOfferWaiting tickets={standing.tickets} />
        <div className="flex flex-wrap gap-2">
          <ThreadOfferDecline writing={writing} />
        </div>
        <ThreadOfferRefused writing={writing} />
      </>
    );
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="primary"
          busy={writing.isPending}
          disabled={writing.isPending || mutation === undefined}
          onClick={() => {
            if (mutation === undefined) return;
            writing.mutate({
              decision: "Confirmed",
              mutation,
              operation: base64urlFromBytes(drawBytes(operationIdBytesCount)),
            });
          }}
        >
          {text({ id: "chat-offer-confirm" })}
        </Button>
        <ThreadOfferDecline writing={writing} />
      </div>
      <ThreadOfferRefused writing={writing} />
    </>
  );
}

function ThreadOfferReleaseOpen(props: {
  readonly partition: PartitionIdentity;
  readonly offer: Extract<ThreadOfferCall, { readonly offer: "Release" }>;
  readonly draft: DraftResponse;
  readonly writing: ThreadOfferWriting;
}): ReactNode {
  const { partition, offer, draft } = props;
  const options = usePanelQueryOptions();
  const dependencies = useQueries({
    queries: draft.authoring.dependencies.map((dependency) =>
      options(draftQuery(partition, dependency, "Streamed")),
    ),
    combine: (answers) => answers.map((answer) => panelQueryState(answer)),
  });
  return (
    <ThreadOfferOpen
      writing={props.writing}
      standing={threadOfferReleaseStanding(offer, draft, dependencies)}
      mutation={threadOfferReleaseMutation(offer, draft)}
    />
  );
}

function ThreadOfferRelease(props: {
  readonly partition: PartitionIdentity;
  readonly offer: Extract<ThreadOfferCall, { readonly offer: "Release" }>;
  readonly writing: ThreadOfferWriting;
  readonly settled: ReactNode;
}): ReactNode {
  const { partition, offer } = props;
  const state = usePanelState(draftQuery(partition, offer.ticket, "Streamed"));
  if (state.state !== "Ready")
    return props.settled ?? <PanelUnready state={state} />;
  return (
    <>
      <ThreadOfferDraftSubject partition={partition} draft={state.value} />
      {props.settled ?? (
        <ThreadOfferReleaseOpen
          partition={partition}
          offer={offer}
          draft={state.value}
          writing={props.writing}
        />
      )}
    </>
  );
}

function ThreadOfferRevoke(props: {
  readonly partition: PartitionIdentity;
  readonly offer: Extract<ThreadOfferCall, { readonly offer: "Revoke" }>;
  readonly writing: ThreadOfferWriting;
  readonly settled: ReactNode;
}): ReactNode {
  const { partition, offer } = props;
  const state = usePanelState(ticketQuery(partition, offer.ticket, "Streamed"));
  if (state.state !== "Ready")
    return props.settled ?? <PanelUnready state={state} />;
  return (
    <>
      <ThreadOfferTicketSubject ticket={state.value} />
      {props.settled ?? (
        <ThreadOfferOpen
          writing={props.writing}
          standing={threadOfferRevokeStanding(offer, state.value)}
          mutation={threadOfferRevokeMutation(offer)}
        />
      )}
    </>
  );
}

function ThreadOfferUnanswered(props: {
  readonly partition: PartitionIdentity;
  readonly session: string;
  readonly offer: ThreadOfferCall;
}): ReactNode {
  const { partition, session, offer } = props;
  const text = useCopyText();
  const writing = useConsoleWrite(
    threadOfferWrite(partition, session, offer, text),
    {
      drawn: true,
    },
  );
  const settled =
    writing.isSuccess && writing.data !== undefined ? (
      <p className="text-ink-3 text-sm" role="status">
        {text(threadOfferSettledSentence(offer, writing.data))}
      </p>
    ) : undefined;
  const unsent =
    writing.isPending || settled !== undefined
      ? undefined
      : threadOfferUnsentOf(persistentStore, session, offer.call);
  if (unsent !== undefined)
    return <ThreadOfferResend offer={offer} reply={unsent} writing={writing} />;
  return offer.offer === "Release" ? (
    <ThreadOfferRelease
      partition={partition}
      offer={offer}
      writing={writing}
      settled={settled}
    />
  ) : (
    <ThreadOfferRevoke
      partition={partition}
      offer={offer}
      writing={writing}
      settled={settled}
    />
  );
}

export function ThreadOfferCard(props: {
  readonly partition: PartitionIdentity;
  readonly session: string;
  readonly offer: ThreadOfferCall;
  readonly answer: ThreadOfferAnswer;
}): ReactNode {
  const text = useCopyText();
  const { offer, answer } = props;
  return (
    <ThreadOfferShell offer={offer}>
      {answer.answer === "Replied" ? (
        <p className="text-ink-3 text-sm">
          {text(threadOfferSettledSentence(offer, answer.reply))}
        </p>
      ) : answer.answer === "Unread" ? (
        <p className="text-ink-3 text-sm">{text(threadOfferUnreadSentence)}</p>
      ) : (
        <ThreadOfferUnanswered
          partition={props.partition}
          session={props.session}
          offer={offer}
        />
      )}
    </ThreadOfferShell>
  );
}

export function useThreadOfferDrawn(
  partition: PartitionIdentity,
  thread: ThreadResponse,
):
  | ((step: ConversationWorkStep, exchange: ConversationExchange) => ReactNode)
  | undefined {
  const { mine, session, turns, nextBefore } = thread;
  const replies = useMemo(() => threadOfferReplies(turns), [turns]);
  const drawn = useCallback(
    (step: ConversationWorkStep, exchange: ConversationExchange): ReactNode => {
      const offer = threadOfferOf(step);
      return offer === undefined ? null : (
        <ThreadOfferCard
          partition={partition}
          session={session}
          offer={offer}
          answer={threadOfferAnswerOf({ turns, nextBefore }, replies, {
            call: offer.call,
            turn: exchange.turn,
          })}
        />
      );
    },
    [partition, session, turns, nextBefore, replies],
  );
  return mine ? drawn : undefined;
}

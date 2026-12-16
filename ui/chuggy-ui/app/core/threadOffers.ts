import { z } from "zod";

import { consolePageSchema } from "../../../../src/contract/consolePage.ts";
import type { ConsolePage } from "../../../../src/contract/consolePage.ts";
import type { PublicMutation } from "../../../../src/contract/requests.ts";
import type {
  DraftResponse,
  TicketResponse,
} from "../../../../src/contract/responses.ts";
import { operationRefusalCodes } from "../../../../src/contract/rosters.ts";
import type { SessionTurnInputKind } from "../../../../src/contract/rosters.ts";
import { chuggyToolPrefix } from "../../../../src/contract/sessionTools.ts";
import {
  threadOfferReleaseSchema,
  threadOfferReplyRead,
  threadOfferReplySchema,
  threadOfferRevokeSchema,
} from "../../../../src/contract/threadOffers.ts";
import type { ThreadOfferReply } from "../../../../src/contract/threadOffers.ts";

import { operationRefusalLabel, phaseLabel } from "./codeLabels.ts";
import type { ConversationExchange, ConversationStep } from "./conversation.ts";
import type { Copy, CopyOrData } from "./copy.ts";
import type { PanelState } from "./freshness.ts";
import type { OperationStep } from "./operationFollow.ts";
import type { KeyValuePort } from "./sessionHolder.ts";
import { ticketRevocable } from "./ticketActions.ts";

export type ThreadOfferCall =
  | {
      readonly offer: "Release";
      readonly call: string;
      readonly ticket: number;
      readonly authoringVersion: number;
    }
  | {
      readonly offer: "Revoke";
      readonly call: string;
      readonly ticket: number;
      readonly revision: number;
    };

function threadOfferCallTaken(
  step: ConversationStep,
): Extract<ConversationStep, { readonly step: "ToolCall" }> | undefined {
  if (step.step !== "ToolCall") return undefined;
  return step.result?.isError === true ? undefined : step;
}

export function threadOfferOf(
  step: ConversationStep,
): ThreadOfferCall | undefined {
  const taken = threadOfferCallTaken(step);
  if (taken === undefined) return undefined;
  if (taken.name === `${chuggyToolPrefix}offer_release`) {
    const read = threadOfferReleaseSchema.safeParse(taken.input);
    return read.success
      ? { offer: "Release", call: taken.id, ...read.data }
      : undefined;
  }
  if (taken.name === `${chuggyToolPrefix}offer_revoke`) {
    const read = threadOfferRevokeSchema.safeParse(taken.input);
    return read.success
      ? { offer: "Revoke", call: taken.id, ...read.data }
      : undefined;
  }
  return undefined;
}

export function threadNavigateOf(
  step: ConversationStep,
): { readonly call: string; readonly page: ConsolePage } | undefined {
  const taken = threadOfferCallTaken(step);
  if (
    taken === undefined ||
    taken.result === undefined ||
    taken.name !== `${chuggyToolPrefix}navigate`
  )
    return undefined;
  const read = consolePageSchema.safeParse(taken.input);
  return read.success ? { call: taken.id, page: read.data } : undefined;
}

export function threadOfferReplies(
  turns: readonly {
    readonly inputKind: SessionTurnInputKind;
    readonly input?: string | undefined;
  }[],
): ReadonlyMap<string, ThreadOfferReply> {
  const replies = new Map<string, ThreadOfferReply>();
  for (const turn of turns) {
    if (turn.inputKind !== "OfferReply" || turn.input === undefined) continue;
    const reply = threadOfferReplyRead(turn.input);
    if (reply !== undefined && !replies.has(reply.call))
      replies.set(reply.call, reply);
  }
  return replies;
}

export type ThreadOfferAnswer =
  | { readonly answer: "Replied"; readonly reply: ThreadOfferReply }
  | { readonly answer: "Unreplied" }
  | { readonly answer: "Unread" };

export function threadOfferAnswerOf(
  page: {
    readonly turns: readonly { readonly turn: string }[];
    readonly nextBefore?: number | undefined;
  },
  replies: ReadonlyMap<string, ThreadOfferReply>,
  offered: { readonly call: string; readonly turn?: string | undefined },
): ThreadOfferAnswer {
  const reply = replies.get(offered.call);
  if (reply !== undefined) return { answer: "Replied", reply };
  if (page.nextBefore === undefined) return { answer: "Unreplied" };
  return page.turns.some((turn) => turn.turn === offered.turn)
    ? { answer: "Unreplied" }
    : { answer: "Unread" };
}

export type ThreadOfferStanding =
  | { readonly standing: "Superseded" }
  | { readonly standing: "Closed"; readonly why: Copy }
  | { readonly standing: "Waiting"; readonly tickets: readonly number[] }
  | {
      readonly standing: "Unread";
      readonly read: Extract<
        PanelState<DraftResponse>,
        { readonly state: "Pending" | "Failed" }
      >;
    }
  | { readonly standing: "Open" };

export function threadOfferReleaseStanding(
  offer: Extract<ThreadOfferCall, { readonly offer: "Release" }>,
  draft: DraftResponse,
  dependencies: readonly PanelState<DraftResponse>[],
): ThreadOfferStanding {
  if (dependencies.length !== draft.authoring.dependencies.length)
    throw new RangeError("a release reads each dependency its draft names");
  if (draft.state !== "Draft")
    return {
      standing: "Closed",
      why: {
        id:
          draft.state === "Released"
            ? "chat-offer-draft-released"
            : "chat-offer-draft-deleted",
        args: { ticket: String(draft.ticket) },
      },
    };
  if (draft.authoringVersion !== offer.authoringVersion)
    return { standing: "Superseded" };
  for (const read of dependencies)
    if (read.state === "Pending" || read.state === "Failed")
      return { standing: "Unread", read };
  const tickets = draft.authoring.dependencies.filter((_, index) => {
    const read = dependencies[index];
    return read?.state === "Ready" && read.value.state === "Draft";
  });
  return tickets.length === 0
    ? { standing: "Open" }
    : { standing: "Waiting", tickets };
}

export function threadOfferRevokeStanding(
  offer: Extract<ThreadOfferCall, { readonly offer: "Revoke" }>,
  ticket: TicketResponse,
): ThreadOfferStanding {
  if (!ticketRevocable(ticket.phase))
    return {
      standing: "Closed",
      why: {
        id: "chat-offer-ticket-phase",
        args: {
          ticket: String(ticket.ticket),
          phase: phaseLabel(ticket.phase),
        },
      },
    };
  return ticket.revision === offer.revision
    ? { standing: "Open" }
    : { standing: "Superseded" };
}

export function threadOfferReleaseMutation(
  offer: Extract<ThreadOfferCall, { readonly offer: "Release" }>,
  draft: DraftResponse,
): PublicMutation {
  if (draft.ticket !== offer.ticket)
    throw new RangeError("an offer is released from its own draft");
  return {
    mutation: "ReleaseDraft",
    ticket: offer.ticket,
    authoringVersion: offer.authoringVersion,
    configurationRevision: draft.configurationRevision,
  };
}

export function threadOfferRevokeMutation(
  offer: Extract<ThreadOfferCall, { readonly offer: "Revoke" }>,
): PublicMutation {
  return {
    mutation: "RevokeTicket",
    ticket: offer.ticket,
    expectedRevision: offer.revision,
  };
}

function threadOfferRefusalCode(code: string | undefined): string | undefined {
  return code !== undefined && /^[A-Za-z]{1,64}$/u.test(code)
    ? code
    : undefined;
}

export function threadOfferConfirmed(
  call: string,
  step: OperationStep,
): ThreadOfferReply {
  if (step.step === "Settled") {
    if (step.state === "Succeeded")
      return { call, decision: "Confirmed", outcome: "Succeeded" };
    const refusal = threadOfferRefusalCode(step.refusal?.type);
    return {
      call,
      decision: "Confirmed",
      outcome: "Refused",
      ...(refusal === undefined ? {} : { refusal }),
    };
  }
  if (step.step === "Abandoned" && step.refused) {
    const failure =
      step.cause.type === "Failed" ? step.cause.failure : undefined;
    const refusal = threadOfferRefusalCode(
      failure !== undefined && "code" in failure ? failure.code : undefined,
    );
    return {
      call,
      decision: "Confirmed",
      outcome: "Refused",
      ...(refusal === undefined ? {} : { refusal }),
    };
  }
  return { call, decision: "Confirmed", outcome: "Unsettled" };
}

export function threadOfferSentence(offer: ThreadOfferCall): Copy {
  const ticket = String(offer.ticket);
  return offer.offer === "Release"
    ? {
        id: "chat-offer-release",
        args: { ticket, version: String(offer.authoringVersion) },
      }
    : {
        id: "chat-offer-revoke",
        args: { ticket, revision: String(offer.revision) },
      };
}

function threadOfferRefusalWord(code: string | undefined): CopyOrData {
  if (code === undefined) return { id: "chat-offer-refused" };
  const known = operationRefusalCodes.find((held) => held === code);
  return known === undefined ? code : operationRefusalLabel(known);
}

export function threadOfferSettledSentence(
  offer: ThreadOfferCall,
  reply: ThreadOfferReply,
): Copy {
  if (reply.decision === "Declined") return { id: "chat-offer-declined" };
  const released = offer.offer === "Release";
  switch (reply.outcome) {
    case "Succeeded":
      return released
        ? { id: "chat-offer-released" }
        : { id: "chat-offer-revoked" };
    case "Refused": {
      const args = { refusal: threadOfferRefusalWord(reply.refusal) };
      return released
        ? { id: "chat-offer-not-released", args }
        : { id: "chat-offer-not-revoked", args };
    }
    case "Unsettled":
      return released
        ? { id: "chat-offer-unseen-released" }
        : { id: "chat-offer-unseen-revoked" };
  }
}

export const threadOfferSupersededSentence: Copy = {
  id: "chat-offer-superseded",
};

export const threadOfferUnreadSentence: Copy = { id: "chat-offer-unread" };

export const threadOfferWaitingSentence: Copy = { id: "chat-offer-waiting" };

function threadNavigatePagesAgree(a: ConsolePage, b: ConsolePage): boolean {
  return (
    JSON.stringify(a, Object.keys(a).sort()) ===
    JSON.stringify(b, Object.keys(b).sort())
  );
}

export const threadNavigateAppliedMax = 64;

export function threadNavigateDue(input: {
  readonly mine: boolean;
  readonly exchanges: readonly ConversationExchange[];
  readonly page: ConsolePage | undefined;
  readonly applied: readonly string[];
}): { readonly call: string; readonly page: ConsolePage } | undefined {
  const { page } = input;
  if (!input.mine || page === undefined) return undefined;
  const newest = input.exchanges.at(-1);
  const ask = newest?.ask;
  if (newest === undefined || ask?.ask !== "Message" || ask.page === undefined)
    return undefined;
  if (!threadNavigatePagesAgree(ask.page, page)) return undefined;
  const asked = newest.work.flatMap((step) => {
    const navigate = threadNavigateOf(step);
    return navigate === undefined ? [] : [navigate];
  });
  const last = asked.at(-1);
  if (last === undefined || input.applied.includes(last.call)) return undefined;
  return threadNavigatePagesAgree(last.page, page) ? undefined : last;
}

export function threadNavigateAppliedWith(
  applied: readonly string[],
  call: string,
): readonly string[] {
  const kept = [...applied.filter((held) => held !== call), call];
  return kept.slice(-threadNavigateAppliedMax);
}

export const threadNavigateAppliedKey = "chuggy.threadNavigateApplied";

export function threadNavigateAppliedRead(
  store: KeyValuePort,
): readonly string[] {
  const kept = store.read(threadNavigateAppliedKey);
  if (kept === null) return [];
  try {
    const parsed: unknown = JSON.parse(kept);
    return Array.isArray(parsed)
      ? parsed
          .filter((call): call is string => typeof call === "string")
          .slice(-threadNavigateAppliedMax)
      : [];
  } catch {
    return [];
  }
}

export function threadNavigateAppliedWrite(
  store: KeyValuePort,
  applied: readonly string[],
): void {
  store.write(threadNavigateAppliedKey, JSON.stringify(applied));
}

export interface ThreadOfferUnsent {
  readonly session: string;
  readonly reply: ThreadOfferReply;
}

export const threadOfferUnsentMax = 32;

export const threadOfferUnsentKey = "chuggy.threadOfferUnsent";

const threadOfferUnsentSchema = z.array(
  z.strictObject({ session: z.string().min(1), reply: threadOfferReplySchema }),
);

export function threadOfferUnsentRead(
  store: KeyValuePort,
): readonly ThreadOfferUnsent[] {
  const kept = store.read(threadOfferUnsentKey);
  if (kept === null) return [];
  try {
    const read = threadOfferUnsentSchema.safeParse(JSON.parse(kept));
    return read.success ? read.data.slice(-threadOfferUnsentMax) : [];
  } catch {
    return [];
  }
}

export function threadOfferUnsentOf(
  store: KeyValuePort,
  session: string,
  call: string,
): ThreadOfferReply | undefined {
  return threadOfferUnsentRead(store).find(
    (held) => held.session === session && held.reply.call === call,
  )?.reply;
}

export function threadOfferUnsentKept(
  store: KeyValuePort,
  session: string,
  reply: ThreadOfferReply,
): void {
  const kept = [
    ...threadOfferUnsentRead(store).filter(
      (held) => held.session !== session || held.reply.call !== reply.call,
    ),
    { session, reply },
  ];
  store.write(
    threadOfferUnsentKey,
    JSON.stringify(kept.slice(-threadOfferUnsentMax)),
  );
}

export function threadOfferUnsentLetGo(
  store: KeyValuePort,
  session: string,
  call: string,
): void {
  store.write(
    threadOfferUnsentKey,
    JSON.stringify(
      threadOfferUnsentRead(store).filter(
        (held) => held.session !== session || held.reply.call !== call,
      ),
    ),
  );
}

import { createSlice } from "@reduxjs/toolkit";
import type {
  PayloadAction,
  ThunkAction,
  UnknownAction,
} from "@reduxjs/toolkit";

import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { base64urlFromBytes } from "../core/base64url.ts";
import {
  operationFollowing,
  operationIdBytesCount,
  operationSubmitting,
} from "../core/operationFollow.ts";
import type { OperationStep } from "../core/operationFollow.ts";
import {
  ticketAttemptOf,
  ticketAttemptWith,
  ticketAttemptWithout,
} from "../core/ticketActions.ts";
import type {
  TicketAction,
  TicketAttempt,
  TicketAttempts,
} from "../core/ticketActions.ts";
import { drawBytes } from "./ports.ts";

interface TicketAttemptAt {
  readonly partition: PartitionIdentity;
  readonly ticket: number;
}

const ticketAttemptsEmpty: TicketAttempts = {};

export const ticketAttempts = createSlice({
  name: "ticketAttempts",
  initialState: ticketAttemptsEmpty,
  reducers: {
    ticketAttemptHeldAt: (
      attempts,
      action: PayloadAction<
        TicketAttemptAt & { readonly attempt: TicketAttempt }
      >,
    ) =>
      ticketAttemptWith(
        attempts,
        action.payload.partition,
        action.payload.ticket,
        action.payload.attempt,
      ),
    ticketAttemptDroppedAt: (
      attempts,
      action: PayloadAction<TicketAttemptAt>,
    ) =>
      ticketAttemptWithout(
        attempts,
        action.payload.partition,
        action.payload.ticket,
      ),
  },
  selectors: {
    ticketAttemptAt: (attempts, partition: PartitionIdentity, ticket: number) =>
      ticketAttemptOf(attempts, partition, ticket),
  },
});

export const { ticketAttemptHeldAt, ticketAttemptDroppedAt } =
  ticketAttempts.actions;

export const { ticketAttemptAt } = ticketAttempts.selectors;

export interface TicketAttemptPress {
  readonly held: TicketAttempt;
  readonly startedFrom: OperationStep;
}

export function ticketAttemptPressed(
  partition: PartitionIdentity,
  ticket: number,
  action: TicketAction,
): ThunkAction<
  TicketAttemptPress,
  { readonly ticketAttempts: TicketAttempts },
  unknown,
  UnknownAction
> {
  return (dispatch, getState) => {
    const standing = ticketAttemptAt(getState(), partition, ticket);
    if (standing !== undefined)
      return {
        held: standing,
        startedFrom: operationFollowing(standing.operation),
      };
    const held = {
      action,
      operation: base64urlFromBytes(drawBytes(operationIdBytesCount)),
    };
    dispatch(ticketAttemptHeldAt({ partition, ticket, attempt: held }));
    return { held, startedFrom: operationSubmitting() };
  };
}
